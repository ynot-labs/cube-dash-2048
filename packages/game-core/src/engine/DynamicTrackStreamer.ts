import { LevelSpec, ObstacleType } from '../config/GameConfigTypes.js';
import { getCubeTierByValue, getCubeTierIndex } from '../config/LevelConfig.js';
import { ObjectPool } from './ObjectPool.js';

export type TrackSegmentKind = 'normal' | 'narrow' | 'gap' | 'finish_ramp';

export interface TrackSegment {
  readonly index: number;
  readonly zStart: number;
  readonly zEnd: number;
  readonly halfWidth: number;
  readonly kind: TrackSegmentKind;
  readonly rampMultiplier: number;
  readonly elevationY: number;
}

/**
 * Pooled track cube entity.
 * IRON RULE #1 COMPLIANCE:
 * `value` and `tierIndex` are initialized ONLY at spawn time inside the far-end fog
 * boundary (74m ~ 90m ahead of the player) and MUST NEVER be altered while active.
 */
export interface TrackCubeEntity {
  id: number;
  /** Row identifier used to enforce strict max-1-merge-per-row exclusivity. */
  rowId: number;
  active: boolean;
  value: number;
  tierIndex: number;
  massWeight: number;
  spawnedAtPlayerZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  hitFlash: number;
  knocked: boolean;
  smashedAwarded: boolean;
  magnetPulled: boolean;
}

export interface ObstacleEntity {
  id: number;
  active: boolean;
  type: ObstacleType;
  x: number;
  y: number;
  z: number;
  baseX: number;
  width: number;
  height: number;
  depth: number;
  phase: number;
  speed: number;
  triggered: boolean;
  nearMissChecked: boolean;
  laserActive: boolean;
}

export interface FinishGateEntity {
  id: number;
  gateIndex: number;
  multiplier: number;
  /** Exact minimum player cube value required to shatter this gate and earn its multiplier! */
  requiredValue: number;
  z: number;
  elevationY: number;
  shattered: boolean;
  blocked: boolean;
  shatterProgress: number;
}

export const NORMAL_TRACK_HALF_WIDTH = 3.6;
export const NARROW_TRACK_HALF_WIDTH = 2.25;
export const SEGMENT_LENGTH = 10.0;
export const GAP_LENGTH = 6.2;
export const FINISH_STEP_LENGTH = 9.5;
export const FINISH_STEP_RISE = 0.58;

/**
 * Far-End Fog Dynamic Track Streamer with Authored Arcade Setpieces.
 *
 * STRICT IRON RULE #1:
 * - Cubes already generated on the track in front of the player are NEVER altered in value,
 *   number, or color.
 * - New cube rows are ONLY spawned at the far-end fog boundary (`level.streamDistance`,
 *   strictly 74m ~ 90m ahead of `playerZ`) based on the player's CURRENT active `playerNum`.
 */
export class DynamicTrackStreamer {
  public static readonly MIN_FOG_STREAM_DIST = 74;
  public static readonly MAX_FOG_STREAM_DIST = 90;

  private level!: LevelSpec;
  private rngState = 1337;
  private nextEntityId = 1;

  public readonly segments: TrackSegment[] = [];
  public readonly finishGates: FinishGateEntity[] = [];
  public readonly activeCubes: TrackCubeEntity[] = [];
  public readonly activeObstacles: ObstacleEntity[] = [];

  private readonly cubePool: ObjectPool<TrackCubeEntity>;
  private readonly obstaclePool: ObjectPool<ObstacleEntity>;

  private nextCubeRowZ = 18;
  private nextObstacleZ = 46;
  private rowCounter = 0;

  constructor(maxCubes = 240, maxObstacles = 96) {
    this.cubePool = new ObjectPool<TrackCubeEntity>(
      () => ({
        id: 0,
        rowId: -1,
        active: false,
        value: 2,
        tierIndex: 0,
        massWeight: 1,
        spawnedAtPlayerZ: 0,
        x: 0,
        y: 0.55,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        hitFlash: 0,
        knocked: false,
        smashedAwarded: false,
        magnetPulled: false,
      }),
      maxCubes,
      (c) => {
        c.active = false;
        c.vx = 0;
        c.vy = 0;
        c.vz = 0;
        c.scaleX = 1;
        c.scaleY = 1;
        c.scaleZ = 1;
        c.hitFlash = 0;
        c.knocked = false;
        c.smashedAwarded = false;
        c.magnetPulled = false;
      },
    );

    this.obstaclePool = new ObjectPool<ObstacleEntity>(
      () => ({
        id: 0,
        active: false,
        type: 'sawblade',
        x: 0,
        y: 0,
        z: 0,
        baseX: 0,
        width: 1.4,
        height: 1.2,
        depth: 0.8,
        phase: 0,
        speed: 1,
        triggered: false,
        nearMissChecked: false,
        laserActive: true,
      }),
      maxObstacles,
      (o) => {
        o.active = false;
        o.triggered = false;
        o.nearMissChecked = false;
        o.laserActive = true;
      },
    );
  }

  public initLevel(level: LevelSpec, initialPlayerNum: number, seed?: number): void {
    this.level = level;
    this.rngState = seed ?? (level.stageId * 7919 + 424242);
    this.clearActiveEntities();
    this.segments.length = 0;
    this.finishGates.length = 0;
    this.rowCounter = 0;

    this.buildTrackGeometry(level);

    // Pre-roll opening runway strictly BEFORE gameplay starts; live gameplay streams strictly at 74m~90m fog edge!
    this.nextCubeRowZ = 16;
    this.nextObstacleZ = 48;
    const streamDist = this.getClampedStreamDistance();
    this.streamAhead(0, initialPlayerNum, true, streamDist);
  }

  public getClampedStreamDistance(): number {
    return Math.min(
      DynamicTrackStreamer.MAX_FOG_STREAM_DIST,
      Math.max(DynamicTrackStreamer.MIN_FOG_STREAM_DIST, this.level.streamDistance),
    );
  }

  public clearActiveEntities(): void {
    for (let i = 0; i < this.activeCubes.length; i++) {
      this.cubePool.release(this.activeCubes[i]!);
    }
    this.activeCubes.length = 0;

    for (let i = 0; i < this.activeObstacles.length; i++) {
      this.obstaclePool.release(this.activeObstacles[i]!);
    }
    this.activeObstacles.length = 0;
  }

  private nextRand(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rngState ^ (this.rngState >>> 15), 1 | this.rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private buildTrackGeometry(level: LevelSpec): void {
    let z = -15;
    let segIdx = 0;
    const narrowStartZ = 65;
    const safeEndZ = level.trackLength - 22;
    let gapCooldown = 0;

    while (z < level.trackLength) {
      const remaining = level.trackLength - z;
      let kind: TrackSegmentKind = 'normal';
      let length = Math.min(SEGMENT_LENGTH, remaining);

      if (z >= narrowStartZ && z < safeEndZ && gapCooldown <= 0) {
        const roll = this.nextRand();
        if (level.hasGaps && roll < 0.14 && remaining > GAP_LENGTH + 16) {
          kind = 'gap';
          length = GAP_LENGTH;
          gapCooldown = 3;
        } else if (roll < 0.14 + level.narrowRatio) {
          kind = 'narrow';
        }
      } else if (gapCooldown > 0) {
        gapCooldown--;
      }

      const halfWidth = kind === 'narrow' ? NARROW_TRACK_HALF_WIDTH : NORMAL_TRACK_HALF_WIDTH;
      this.segments.push({
        index: segIdx++,
        zStart: z,
        zEnd: z + length,
        halfWidth,
        kind,
        rampMultiplier: 0,
        elevationY: 0,
      });

      if (kind === 'gap') {
        this.spawnObstacleAt('jumppad', 0, z - 2.6, NORMAL_TRACK_HALF_WIDTH);
      }

      z += length;
    }

    // Build Finish Line Staircase Ramp with explicit Multiplier + Required Cube Value thresholds!
    const multipliers = this.buildFinishMultiplierSteps(level.maxFinishMultiplier);
    const gateCount = multipliers.length;
    const targetExp = Math.max(4, Math.round(Math.log2(level.recommendedNum)));

    let rampZ = level.trackLength;
    for (let i = 0; i < gateCount; i++) {
      const mult = multipliers[i]!;
      const elevationY = (i + 1) * FINISH_STEP_RISE;
      // Scale required cube value smoothly in powers of 2 so final gate equals level.recommendedNum!
      const stepsFromTop = gateCount - 1 - i;
      const reqExp = Math.max(3, targetExp - stepsFromTop);
      const requiredValue = Math.min(16_777_216, Math.pow(2, reqExp));

      this.segments.push({
        index: segIdx++,
        zStart: rampZ,
        zEnd: rampZ + FINISH_STEP_LENGTH,
        halfWidth: NORMAL_TRACK_HALF_WIDTH,
        kind: 'finish_ramp',
        rampMultiplier: mult,
        elevationY,
      });
      this.finishGates.push({
        id: i + 1,
        gateIndex: i,
        multiplier: mult,
        requiredValue,
        z: rampZ + FINISH_STEP_LENGTH * 0.5,
        elevationY,
        shattered: false,
        blocked: false,
        shatterProgress: 0,
      });
      rampZ += FINISH_STEP_LENGTH;
    }
  }

  private buildFinishMultiplierSteps(maxMult: number): number[] {
    const candidates = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25];
    const result: number[] = [];
    for (const m of candidates) {
      if (m <= maxMult) {
        result.push(m);
      }
    }
    if (result.length === 0 || result[result.length - 1] !== maxMult) {
      result.push(maxMult);
    }
    return result;
  }

  public streamAhead(
    playerZ: number,
    currentPlayerNum: number,
    initialPreload = false,
    overrideHorizonDist?: number,
  ): void {
    const horizonDist = overrideHorizonDist ?? this.getClampedStreamDistance();
    const horizonZ = Math.min(this.level.trackLength - 14, playerZ + horizonDist);

    // Iron Rule #1 safety guard: during live gameplay, never spawn rows inside the player's foreground
    if (!initialPreload && this.nextCubeRowZ < horizonZ - 14) {
      this.nextCubeRowZ = horizonZ;
    }

    while (this.nextCubeRowZ <= horizonZ) {
      const rowZ = this.nextCubeRowZ;
      const seg = this.getSegmentAtZ(rowZ);
      if (seg && seg.kind !== 'gap' && seg.kind !== 'finish_ramp') {
        this.spawnAuthoredCubeSetpieceRow(rowZ, seg.halfWidth, currentPlayerNum, playerZ, initialPreload);
      }
      // Snappy musical rhythm spacing: opening 5 rows are slightly tighter for instant Overdrive/Fever rush!
      const spacing = this.rowCounter < 6 ? 9.6 : 11.2 + (this.rowCounter % 3 === 0 ? 2.2 : 0);
      this.nextCubeRowZ += spacing;
      this.rowCounter++;
    }

    while (this.nextObstacleZ <= horizonZ) {
      const obsZ = this.nextObstacleZ;
      const seg = this.getSegmentAtZ(obsZ);
      const nextSeg = this.getSegmentAtZ(obsZ + 6);
      if (
        seg &&
        seg.kind !== 'gap' &&
        seg.kind !== 'finish_ramp' &&
        (!nextSeg || nextSeg.kind !== 'gap')
      ) {
        this.spawnDynamicObstacle(obsZ, seg.halfWidth);
      }
      const gapBetweenObs = Math.max(18, 29 - this.level.stageId * 0.45);
      this.nextObstacleZ += gapBetweenObs + this.nextRand() * 6.5;
    }

    const cullZ = playerZ - 16;
    for (let i = this.activeCubes.length - 1; i >= 0; i--) {
      const cube = this.activeCubes[i]!;
      if (!cube.active || cube.z < cullZ || cube.y < -14) {
        this.cubePool.release(cube);
        const last = this.activeCubes.pop()!;
        if (i < this.activeCubes.length) {
          this.activeCubes[i] = last;
        }
      }
    }

    for (let i = this.activeObstacles.length - 1; i >= 0; i--) {
      const obs = this.activeObstacles[i]!;
      if (!obs.active || obs.z < cullZ) {
        this.obstaclePool.release(obs);
        const last = this.activeObstacles.pop()!;
        if (i < this.activeObstacles.length) {
          this.activeObstacles[i] = last;
        }
      }
    }
  }

  /**
   * Authored Track Setpieces streamed strictly at the far-end fog horizon:
   * - Rows 0..5: Guaranteed Opening 6-Chain S-Slalom (instant Overdrive -> Fever within first 8 seconds!)
   * - Repeating Setpieces: Edge Domino Smash Alley, S-Curve Merge Chain, & Tactical Split
   */
  private spawnAuthoredCubeSetpieceRow(
    z: number,
    halfWidth: number,
    currentPlayerNum: number,
    playerZ: number,
    initialPreload: boolean,
  ): void {
    const isNarrow = halfWidth < 2.6;
    const laneCount = isNarrow ? 2 : 3;
    // Generous lane spacing guarantees a clear gap > cube width (1.06m) even on narrow bridges
    const laneSpacing = isNarrow ? 2.28 : 2.3;
    const startX = -((laneCount - 1) * laneSpacing) * 0.5;

    // Opening 6 rows form an effortless, exhilarating S-curve merge ladder (2 -> 4 -> 8 -> 16 -> 32 -> 64)
    // so CrazyGames players experience Overdrive + Fever within the first 8 seconds!
    const isOpeningChain = initialPreload && this.rowCounter < 6;
    const slalomOrder = [1, 1, 2, 1, 0, 1];
    const mergeLane = isOpeningChain
      ? Math.min(laneCount - 1, slalomOrder[this.rowCounter]!)
      : this.rowCounter % 6 === 2 || this.rowCounter % 6 === 3
        ? // S-curve wave pattern
          Math.min(laneCount - 1, (this.rowCounter + 1) % laneCount)
        : Math.floor(this.nextRand() * laneCount);

    const targetVal = isOpeningChain
      ? Math.min(16_777_216, currentPlayerNum * Math.pow(2, this.rowCounter))
      : !initialPreload && this.rowCounter % 4 === 2
        ? Math.min(16_777_216, currentPlayerNum * 2)
        : Math.max(2, Math.min(16_777_216, currentPlayerNum));

    // Domino Alley setpiece every 5th row on wide track: places lightweight cubes near edge for multi-SMASH!
    const isDominoAlley = !isNarrow && !isOpeningChain && this.rowCounter % 5 === 4;

    for (let lane = 0; lane < laneCount; lane++) {
      const x = startX + lane * laneSpacing;
      let val: number;
      if (lane === mergeLane) {
        val = targetVal;
      } else if (isDominoAlley) {
        // 2 tiers below targetVal so it's lightweight/smashable and NEVER forms an adjacent 2x chain pair!
        val = targetVal >= 8 ? Math.floor(targetVal / 4) : Math.min(16_777_216, targetVal * 4);
      } else {
        // NEVER place adjacent powers of 2 (`targetVal / 2` or `targetVal * 2`) on the same horizontal row!
        // Ensures zero same-row double-merge chains (e.g. 256 -> 512 -> 1024) and crisp visual readability.
        const r = this.nextRand();
        if (r < 0.62 && targetVal >= 8) {
          val = Math.floor(targetVal / 4);
        } else if (r < 0.86) {
          val = Math.min(16_777_216, targetVal * 4);
        } else {
          val = targetVal >= 16 ? Math.floor(targetVal / 8) : Math.min(16_777_216, targetVal * 8);
        }
        if (val === targetVal || val === targetVal * 2 || val * 2 === targetVal) {
          val = Math.min(16_777_216, targetVal * 4);
        }
      }

      const tier = getCubeTierByValue(val);
      const cube = this.cubePool.acquire();
      cube.id = this.nextEntityId++;
      cube.rowId = this.rowCounter;
      cube.active = true;
      cube.value = tier.value;
      cube.tierIndex = getCubeTierIndex(tier.value);
      cube.massWeight = tier.massWeight;
      cube.spawnedAtPlayerZ = playerZ;
      cube.x = isDominoAlley && lane !== mergeLane ? x * 1.12 : x;
      cube.y = 0.55;
      cube.z = z + (lane === mergeLane ? 0 : (this.nextRand() - 0.5) * 0.75);
      cube.vx = 0;
      cube.vy = 0;
      cube.vz = 0;
      cube.scaleX = 1;
      cube.scaleY = 1;
      cube.scaleZ = 1;
      cube.hitFlash = 0;
      cube.knocked = false;
      cube.smashedAwarded = false;
      cube.magnetPulled = false;

      this.activeCubes.push(cube);
    }
  }

  private spawnDynamicObstacle(z: number, halfWidth: number): void {
    const pool = this.level.obstacles.filter((t) => t !== 'jumppad');
    if (pool.length === 0) return;
    const type = pool[Math.floor(this.nextRand() * pool.length)]!;
    const laneRange = Math.max(0.8, halfWidth - 1.15);
    const laneX =
      type === 'spinner' || type === 'hammer'
        ? 0
        : type === 'laser'
          ? (this.nextRand() < 0.5 ? -1 : 1) * (halfWidth * 0.48)
          : (this.nextRand() * 2 - 1) * laneRange;
    this.spawnObstacleAt(type, laneX, z, halfWidth);
  }

  private spawnObstacleAt(
    type: ObstacleType,
    x: number,
    z: number,
    halfWidth: number,
  ): void {
    const obs = this.obstaclePool.acquire();
    obs.id = this.nextEntityId++;
    obs.active = true;
    obs.type = type;
    obs.baseX = x;
    obs.x = x;
    obs.z = z;
    obs.phase = this.nextRand() * Math.PI * 2;
    obs.triggered = false;
    obs.nearMissChecked = false;
    obs.laserActive = true;

    switch (type) {
      case 'sawblade':
        obs.y = 0.65;
        obs.width = 1.65;
        obs.height = 1.25;
        obs.depth = 0.45;
        obs.speed = 6.5;
        break;
      case 'spikes':
        obs.y = 0.35;
        obs.width = 1.7;
        obs.height = 0.7;
        obs.depth = 1.3;
        obs.speed = 2.4;
        break;
      case 'slider':
        obs.y = 0.7;
        obs.width = Math.min(1.85, halfWidth * 0.56);
        obs.height = 1.3;
        obs.depth = 0.9;
        obs.speed = 1.9 + this.level.stageId * 0.06;
        break;
      case 'spinner':
        obs.y = 0.65;
        obs.width = halfWidth * 1.12;
        obs.height = 0.75;
        obs.depth = 0.6;
        obs.speed = 1.8 + this.level.stageId * 0.05;
        break;
      case 'hammer':
        obs.y = 1.2;
        obs.width = 1.45;
        obs.height = 1.4;
        obs.depth = 0.9;
        obs.speed = 2.1 + this.level.stageId * 0.05;
        break;
      case 'laser':
        // Half-track laser gate: ALWAYS leaves >50% of track width open so skilled players can steer around!
        obs.y = 0.7;
        obs.width = halfWidth * 0.88;
        obs.height = 0.85;
        obs.depth = 0.35;
        obs.speed = 1.5;
        break;
      case 'jumppad':
        obs.y = 0.12;
        obs.width = halfWidth * 1.55;
        obs.height = 0.25;
        obs.depth = 2.2;
        obs.speed = 0;
        break;
      case 'boostpad':
        obs.y = 0.06;
        obs.width = 1.9;
        obs.height = 0.12;
        obs.depth = 3.2;
        obs.speed = 0;
        break;
    }

    this.activeObstacles.push(obs);
  }

  public getSegmentAtZ(z: number): TrackSegment | null {
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const seg = this.segments[mid]!;
      if (z < seg.zStart) {
        hi = mid - 1;
      } else if (z >= seg.zEnd) {
        lo = mid + 1;
      } else {
        return seg;
      }
    }
    return null;
  }

  public getFloorElevationAtZ(z: number): number {
    const seg = this.getSegmentAtZ(z);
    if (!seg) return 0;
    return seg.kind === 'finish_ramp' ? seg.elevationY : 0;
  }

  public getFinishRampEndZ(): number {
    if (this.segments.length === 0) return this.level.trackLength;
    return this.segments[this.segments.length - 1]!.zEnd;
  }
}
