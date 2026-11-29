import { AudioEngine } from '../audio/AudioEngine.js';
import {
  CloudSaveData,
  ComboPhaseId,
  DEFAULT_REMOTE_CONFIG,
  LevelSpec,
  MetaUpgradeTreeId,
  RemoteConfigPayload,
  RunTelemetrySummary,
  SkinId,
} from '../config/GameConfigTypes.js';
import {
  formatCubeNumber,
  getCubeTierByValue,
  getCubeTierIndex,
  getLevelConfig,
  getNextUpgradeSpec,
  getUpgradeSpec,
} from '../config/LevelConfig.js';
import { SKIN_CONFIGS } from '../config/SkinConfig.js';
import { IPlatformAdapter } from '../platform/IPlatformAdapter.js';
import { ComboManager } from './ComboManager.js';
import {
  DynamicTrackStreamer,
  NORMAL_TRACK_HALF_WIDTH,
  TrackCubeEntity,
} from './DynamicTrackStreamer.js';
import { MathPool } from './ObjectPool.js';
import { SpringPhysics } from './SpringPhysics.js';
import { RenderTelemetry, TrackRenderer } from './TrackRenderer.js';

export type GamePhaseState =
  | 'lobby'
  | 'playing'
  | 'paused'
  | 'finish_ramp'
  | 'victory'
  | 'failed';

export type PopupKind = 'smash' | 'merge' | 'close' | 'overdrive' | 'fever' | 'hazard' | 'milestone' | 'ramp';

export interface FloatingPopupEvent {
  readonly id: number;
  readonly kind: PopupKind;
  readonly text: string;
  readonly colorHex: string;
}

export interface HudSnapshot {
  readonly state: GamePhaseState;
  readonly stageId: number;
  readonly biomeNameEn: string;
  readonly biomeNameZh: string;
  readonly playerNum: number;
  readonly playerNumLabel: string;
  readonly recommendedNum: number;
  readonly progressPct: number;
  readonly combo: number;
  readonly comboDecayPct: number;
  readonly comboPhase: ComboPhaseId;
  readonly crownMultiplier: number;
  readonly score: number;
  readonly runCrowns: number;
  readonly shieldRemainingSec: number;
  readonly startMagnetRemainingSec: number;
  readonly finishMultiplierReached: number;
  readonly telemetry: RenderTelemetry;
}

export interface GameEngineCallbacks {
  onHudUpdate?: (snapshot: HudSnapshot) => void;
  onPopup?: (popup: FloatingPopupEvent) => void;
  onRunFinished?: (summary: RunTelemetrySummary, canRevive: boolean) => void;
  onSaveChanged?: (save: CloudSaveData) => void;
}

/**
 * Production 3D Core Game Engine for "Cube Dash 2048: Smash & Merge Runner".
 * Strictly enforces:
 * 1. Far-End Fog Dynamic Streaming Rule (never mutates in-sight track cubes)
 * 2. Zero-Tumble Clear Readability Rule (upright cubes, 3-axis spring squash/stretch, 18~30ms hit-stop)
 * 3. Full Combo x2/x4/x6 Fever mechanics, mass-differential knock-away + domino SMASH! +15, and Finish Ramp x2~x25
 */
export class GameEngine {
  public readonly audio: AudioEngine;
  public readonly renderer: TrackRenderer;
  public readonly streamer: DynamicTrackStreamer;
  public readonly spring: SpringPhysics;
  public readonly combo: ComboManager;

  private readonly mathPool: MathPool;
  private readonly platform: IPlatformAdapter;
  private readonly callbacks: GameEngineCallbacks;

  private save: CloudSaveData;
  private remoteConfig: RemoteConfigPayload = DEFAULT_REMOTE_CONFIG;
  private level: LevelSpec;
  private state: GamePhaseState = 'lobby';

  // Player physical state
  private playerX = 0;
  private targetPlayerX = 0;
  private playerY = 0.55;
  private playerZ = 0;
  private playerVy = 0;
  private lateralVel = 0;
  private forwardSpeed = 13.5;
  private isGrounded = true;
  private playerNum = 2;
  private startNum = 2;
  private maxCubeReached = 2;

  // Run counters & buffs
  private runScore = 0;
  private runCrowns = 0;
  private mergeCount = 0;
  private smashCount = 0;
  private finishMultiplierReached = 1;
  private runStartMs = 0;
  private shieldRemainingSec = 0;
  private boostRemainingSec = 0;
  private startMagnetRemainingSec = 0;
  private activeTrialSkin: SkinId | null = null;
  private start2xArmed = false;
  private revivesUsedThisRun = 0;
  private lastMergedRowId = -1;
  private mergeLockSec = 0;
  private failReason: 'none' | 'fall' | 'hazard' = 'none';
  private finishMomentum = 0;

  // Input & loop
  private keyLeft = false;
  private keyRight = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private trailTimer = 0;
  private hudEmitTimer = 0;
  private popupSeq = 1;
  private elapsedRunSec = 0;

  constructor(
    canvas: HTMLCanvasElement,
    platform: IPlatformAdapter,
    initialSave: CloudSaveData,
    callbacks: GameEngineCallbacks = {},
  ) {
    this.platform = platform;
    this.save = initialSave;
    this.callbacks = callbacks;

    this.mathPool = new MathPool();
    this.audio = new AudioEngine();
    this.audio.setMuted(initialSave.muted);
    this.renderer = new TrackRenderer(canvas, this.mathPool);
    this.streamer = new DynamicTrackStreamer();
    this.spring = new SpringPhysics(320, 18);
    this.combo = new ComboManager();

    this.level = getLevelConfig(initialSave.currentStage);
    this.renderer.applySkin(initialSave.selectedSkin);
    this.prepareStagePreview(initialSave.currentStage);
  }

  public setRemoteConfig(config: RemoteConfigPayload): void {
    this.remoteConfig = config;
  }

  public getSaveData(): CloudSaveData {
    return this.save;
  }

  public replaceSaveData(save: CloudSaveData): void {
    this.save = save;
    this.audio.setMuted(save.muted);
    this.renderer.applySkin(save.selectedSkin);
    if (this.state === 'lobby') {
      this.prepareStagePreview(save.currentStage);
    }
    this.callbacks.onSaveChanged?.(this.save);
  }

  public getState(): GamePhaseState {
    return this.state;
  }

  public setStart2xArmed(armed: boolean): void {
    this.start2xArmed = armed;
    if (this.state === 'lobby') {
      this.prepareStagePreview(this.save.currentStage);
    }
  }

  public isStart2xArmed(): boolean {
    return this.start2xArmed;
  }

  public setTrialSkin(skinId: SkinId | null): void {
    this.activeTrialSkin = skinId;
    this.renderer.applySkin(skinId ?? this.save.selectedSkin);
  }

  public equipSkin(skinId: SkinId): boolean {
    if (!this.save.unlockedSkins.includes(skinId)) {
      const spec = SKIN_CONFIGS[skinId];
      if (spec.unlockMinScore && spec.unlockMinScore > 0) {
        // High-score prestige skin unlocks automatically once Best Score >= unlockMinScore!
        if (this.save.bestScore < spec.unlockMinScore) {
          return false;
        }
        this.save.unlockedSkins = [...this.save.unlockedSkins, skinId];
        this.audio.playMilestoneJingle();
      } else {
        if (this.save.crowns < spec.unlockCostCrowns) {
          return false;
        }
        this.save.crowns -= spec.unlockCostCrowns;
        this.save.unlockedSkins = [...this.save.unlockedSkins, skinId];
        this.audio.playUpgradeCoin();
      }
    }
    this.save.selectedSkin = skinId;
    this.save.updatedAt = Date.now();
    this.save.version += 1;
    this.activeTrialSkin = null;
    this.renderer.applySkin(skinId);
    if (this.state === 'lobby') {
      this.spring.triggerMergePop(1.05);
      this.renderer.spawnStarburst(this.playerX, this.playerY, this.playerZ, 0xffd166, 12);
    }
    this.callbacks.onSaveChanged?.(this.save);
    return true;
  }

  public purchaseUpgrade(tree: MetaUpgradeTreeId): boolean {
    const currentLv = this.save.upgrades[tree];
    const nextSpec = getNextUpgradeSpec(tree, currentLv);
    if (!nextSpec || this.save.crowns < nextSpec.costCrowns) {
      return false;
    }
    this.save.crowns -= nextSpec.costCrowns;
    this.save.upgrades[tree] = nextSpec.level;
    this.save.updatedAt = Date.now();
    this.save.version += 1;
    this.audio.playUpgradeCoin();
    this.platform.triggerHaptic('success');
    this.platform.trackEvent?.('meta_upgrade', {
      upgrade_type: tree,
      new_lv: nextSpec.level,
      cost_crowns: nextSpec.costCrowns,
    });
    if (this.state === 'lobby') {
      this.prepareStagePreview(this.save.currentStage);
      this.spring.triggerMergePop(1.25);
      this.renderer.spawnConfettiBurst(this.playerX, this.playerY + 0.5, this.playerZ, 16);
    }
    this.callbacks.onSaveChanged?.(this.save);
    return true;
  }

  public prepareStagePreview(stageId: number): void {
    this.level = getLevelConfig(stageId);
    const baseStart = getUpgradeSpec('startNum', this.save.upgrades.startNum).effectValue;
    this.playerNum = this.start2xArmed ? baseStart * 2 : baseStart;
    this.startNum = this.playerNum;
    this.maxCubeReached = this.playerNum;
    this.playerX = 0;
    this.targetPlayerX = 0;
    this.playerY = 0.55;
    this.playerZ = 0;
    this.playerVy = 0;
    this.lateralVel = 0;
    this.isGrounded = true;
    this.shieldRemainingSec = 0;
    this.boostRemainingSec = 0;
    this.startMagnetRemainingSec = 0;
    this.finishMultiplierReached = 1;
    this.spring.reset();
    this.combo.reset();
    this.streamer.initLevel(this.level, this.playerNum);
    this.renderer.applyBiomeAndTrack(
      this.level.biomeId,
      this.streamer.getClampedStreamDistance(),
      this.streamer,
    );
    this.emitHudSnapshot();
  }

  public startRun(stageId = this.save.currentStage): void {
    this.audio.unlock();
    this.audio.startBgm();
    this.audio.setComboPhase('base');

    this.level = getLevelConfig(stageId);
    const baseStart = getUpgradeSpec('startNum', this.save.upgrades.startNum).effectValue;
    const usedRvStart = this.start2xArmed;
    this.playerNum = usedRvStart ? baseStart * 2 : baseStart;
    this.startNum = this.playerNum;
    this.maxCubeReached = this.playerNum;
    this.start2xArmed = false;

    this.playerX = 0;
    this.targetPlayerX = 0;
    this.playerY = 0.55;
    this.playerZ = 0;
    this.playerVy = 0;
    this.lateralVel = 0;
    this.forwardSpeed = this.level.baseSpeed;
    this.isGrounded = true;

    this.runScore = 0;
    this.runCrowns = 0;
    this.mergeCount = 0;
    this.smashCount = 0;
    this.finishMultiplierReached = 1;
    this.revivesUsedThisRun = 0;
    this.lastMergedRowId = -1;
    this.mergeLockSec = 0;
    this.failReason = 'none';
    this.shieldRemainingSec = 0;
    this.boostRemainingSec = 0;
    this.startMagnetRemainingSec = usedRvStart ? this.remoteConfig.rvStartMagnetSec : 0;
    this.runStartMs = performance.now();
    this.elapsedRunSec = 0;

    this.spring.reset();
    this.combo.reset();
    this.renderer.applySkin(this.activeTrialSkin ?? this.save.selectedSkin);
    this.streamer.initLevel(this.level, this.playerNum);
    this.renderer.applyBiomeAndTrack(
      this.level.biomeId,
      this.streamer.getClampedStreamDistance(),
      this.streamer,
    );

    this.state = 'playing';
    this.platform.gameplayStart();
    this.platform.trackEvent?.('level_start', {
      stage_id: this.level.stageId,
      start_num: this.startNum,
      skin_id: this.activeTrialSkin ?? this.save.selectedSkin,
      used_rv_start: usedRvStart,
    });
    this.emitHudSnapshot();
  }

  public pauseGame(): void {
    if (this.state !== 'playing' && this.state !== 'finish_ramp') return;
    this.state = 'paused';
    this.platform.gameplayStop();
    this.emitHudSnapshot();
  }

  public resumeGame(): void {
    if (this.state !== 'paused') return;
    this.state = this.playerZ >= this.level.trackLength ? 'finish_ramp' : 'playing';
    this.lastFrameMs = performance.now();
    this.platform.gameplayStart();
    this.emitHudSnapshot();
  }

  public returnToLobby(): void {
    this.state = 'lobby';
    this.activeTrialSkin = null;
    this.renderer.applySkin(this.save.selectedSkin);
    this.audio.setComboPhase('base');
    this.platform.gameplayStop();
    this.prepareStagePreview(this.save.currentStage);
  }

  /**
   * RV_REVIVE: Preserve current playerNum + teleport safely onto track center + 3s invincible shield.
   */
  public reviveCurrentRun(): boolean {
    if (this.state !== 'failed' || this.revivesUsedThisRun >= 1) return false;
    this.revivesUsedThisRun += 1;

    // Place safely on nearest non-gap segment
    const seg = this.streamer.getSegmentAtZ(this.playerZ);
    if (seg && seg.kind === 'gap') {
      this.playerZ = seg.zEnd + 1.2;
    }
    this.playerX = 0;
    this.targetPlayerX = 0;
    this.playerY = 0.55;
    this.playerVy = 0;
    this.isGrounded = true;
    this.failReason = 'none';
    this.shieldRemainingSec = this.remoteConfig.rvReviveShieldSec;
    this.spring.triggerMergePop(1.1);
    this.state = 'playing';
    this.lastFrameMs = performance.now();
    this.platform.gameplayStart();
    this.emitHudSnapshot();
    return true;
  }

  public claimRunCrowns(multiplier = 1): number {
    const total = Math.round(this.runCrowns * multiplier * this.remoteConfig.crownMultiplierGlobal);
    this.save.crowns += total;
    this.save.totalRuns += 1;
    this.save.totalMerges += this.mergeCount;
    this.save.totalSmashes += this.smashCount;
    if (this.maxCubeReached > this.save.bestCube) {
      this.save.bestCube = this.maxCubeReached;
    }
    if (this.runScore > this.save.bestScore) {
      this.save.bestScore = this.runScore;
    }
    // Automatically unlock any High-Score Prestige Skins whose threshold the player just surpassed!
    for (const spec of Object.values(SKIN_CONFIGS)) {
      if (
        spec.unlockMinScore &&
        this.save.bestScore >= spec.unlockMinScore &&
        !this.save.unlockedSkins.includes(spec.id)
      ) {
        this.save.unlockedSkins = [...this.save.unlockedSkins, spec.id];
      }
    }
    if (this.state === 'victory') {
      this.save.currentStage = this.level.stageId + 1;
      if (this.save.currentStage > this.save.highestStage) {
        this.save.highestStage = this.save.currentStage;
      }
    }
    this.save.updatedAt = Date.now();
    this.save.version += 1;
    this.activeTrialSkin = null;
    this.callbacks.onSaveChanged?.(this.save);
    return total;
  }

  /**
   * Steers the player cube laterally in screen space.
   * NOTE: Camera looks along +Z in Three.js right-handed coordinates, so +X is SCREEN LEFT
   * and -X is SCREEN RIGHT. Dragging right (`normalizedDeltaX > 0`) MUST decrease X!
   */
  public steerByDeltaX(normalizedDeltaX: number): void {
    if (this.state !== 'playing') return;
    const maxBound = NORMAL_TRACK_HALF_WIDTH + 0.65;
    this.targetPlayerX = Math.max(
      -maxBound,
      Math.min(maxBound, this.targetPlayerX - normalizedDeltaX * 9.5),
    );
  }

  public setKeyInput(direction: 'left' | 'right', pressed: boolean): void {
    if (direction === 'left') this.keyLeft = pressed;
    else this.keyRight = pressed;
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (nowMs - this.lastFrameMs) / 1000;
      this.lastFrameMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.update(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(width: number, height: number): void {
    this.renderer.resize(width, height);
  }

  private update(dt: number): void {
    let magnetTarget: TrackCubeEntity | null = null;

    if (this.state === 'playing' || this.state === 'finish_ramp') {
      // Honor 18ms ~ 30ms hit-stop freeze frames for crisp impact handfeel
      if (!this.spring.consumeHitStop(dt)) {
        this.elapsedRunSec += dt;
        if (this.state === 'playing') {
          magnetTarget = this.stepPlayingSimulation(dt);
        } else {
          this.stepFinishRampSimulation(dt);
        }
      }
      this.spring.step(dt, this.lateralVel);
    } else if (this.state === 'lobby') {
      // Gentle idle hover breathing on lobby screen
      this.playerY = 0.55 + Math.sin(performance.now() * 0.004) * 0.08;
      this.spring.step(dt, 0);
    }

    this.renderer.renderFrame({
      dt,
      isLobby: this.state === 'lobby',
      playerX: this.playerX,
      playerY: this.playerY,
      playerZ: this.playerZ,
      playerNum: this.playerNum,
      playerTierIndex: getCubeTierIndex(this.playerNum),
      spring: this.spring,
      comboPhase: this.combo.phase.id,
      targetFov: this.state === 'lobby' ? 54 : this.combo.getTargetFov(),
      shieldActive: this.shieldRemainingSec > 0,
      magnetTarget,
      cubes: this.streamer.activeCubes,
      obstacles: this.streamer.activeObstacles,
      finishGates: this.streamer.finishGates,
    });

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.06) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private stepPlayingSimulation(dt: number): TrackCubeEntity | null {
    // 1. Buff timers & combo decay
    if (this.mergeLockSec > 0) this.mergeLockSec = Math.max(0, this.mergeLockSec - dt);
    if (this.shieldRemainingSec > 0) this.shieldRemainingSec = Math.max(0, this.shieldRemainingSec - dt);
    if (this.boostRemainingSec > 0) this.boostRemainingSec = Math.max(0, this.boostRemainingSec - dt);
    if (this.startMagnetRemainingSec > 0) {
      this.startMagnetRemainingSec = Math.max(0, this.startMagnetRemainingSec - dt);
    }
    if (this.combo.update(dt)) {
      this.audio.setComboPhase('base');
    }

    // 2. Keyboard lateral steering (Left -> +X screen-left, Right -> -X screen-right)
    const steerAxis = (this.keyLeft ? 1 : 0) - (this.keyRight ? 1 : 0);
    if (steerAxis !== 0) {
      const maxBound = NORMAL_TRACK_HALF_WIDTH + 0.65;
      this.targetPlayerX = Math.max(
        -maxBound,
        Math.min(maxBound, this.targetPlayerX + steerAxis * 11.2 * dt),
      );
    }

    const prevX = this.playerX;
    this.playerX += (this.targetPlayerX - this.playerX) * Math.min(1, dt * 15.5);
    this.lateralVel = (this.playerX - prevX) / dt;

    // 3. Forward velocity (base + Combo/Fever speed bonus + Boost Pad surge)
    const boostAdd = this.boostRemainingSec > 0 ? 7.5 : 0;
    const targetSpeed = this.level.baseSpeed + this.combo.getSpeedBonus() + boostAdd;
    this.forwardSpeed += (targetSpeed - this.forwardSpeed) * Math.min(1, dt * 6);
    this.playerZ += this.forwardSpeed * dt;

    // 4. IRON RULE #1: Far-end fog dynamic streaming using CURRENT active playerNum
    this.streamer.streamAhead(this.playerZ, this.playerNum, false);

    // 5. Floor / Gap / Edge gravity check
    const seg = this.streamer.getSegmentAtZ(this.playerZ);
    const overSolidTrack =
      seg !== null &&
      seg.kind !== 'gap' &&
      Math.abs(this.playerX) <= seg.halfWidth + 0.42;

    if (!this.isGrounded || !overSolidTrack) {
      this.playerVy -= 29.0 * dt;
      this.playerY += this.playerVy * dt;
      if (overSolidTrack && this.playerY <= 0.55 && this.playerVy <= 0) {
        this.playerY = 0.55;
        this.playerVy = 0;
        this.isGrounded = true;
        this.spring.triggerLandingSquash();
      } else if (this.playerY < -4.2) {
        this.triggerFail('fall');
        return null;
      }
    } else {
      this.playerY = 0.55;
    }

    // 6. Trail particles for Combo x2+ & Fever Rainbow Tail
    this.trailTimer += dt;
    if (this.trailTimer >= 0.035 && this.combo.isChargeOrHigher()) {
      this.trailTimer = 0;
      const colorHex = this.combo.isFever()
        ? [0xff4757, 0xffd166, 0x06d6a0, 0x2896ff, 0x9b51e0][Math.floor(this.elapsedRunSec * 15) % 5]!
        : this.combo.isOverdriveOrHigher()
          ? 0xffd166
          : 0x5ce1e6;
      this.renderer.spawnTrailParticle(
        this.playerX + (Math.random() - 0.5) * 0.45,
        this.playerY - 0.25,
        this.playerZ - 0.65,
        colorHex,
        this.combo.isFever() ? 0.22 : 0.15,
      );
    }

    // 7. Update Obstacles & Collisions
    this.stepObstacles(dt);
    if (this.state !== 'playing') return null;

    // 8. Update Track Cubes: Magnet Pull, Merge, Mass-Differential Knock-Away & Domino SMASH! +15
    const magnetTarget = this.stepTrackCubes(dt);

    // 9. Enter Finish Staircase Ramp at trackLength
    if (this.playerZ >= this.level.trackLength) {
      this.enterFinishRamp();
    }

    return magnetTarget;
  }

  private stepObstacles(dt: number): void {
    const obstacles = this.streamer.activeObstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i]!;
      if (!obs.active) continue;

      // Animate moving obstacles
      if (obs.type === 'slider') {
        const seg = this.streamer.getSegmentAtZ(obs.z);
        const range = Math.max(0.6, (seg ? seg.halfWidth : NORMAL_TRACK_HALF_WIDTH) - obs.width * 0.55);
        obs.x = Math.sin(this.elapsedRunSec * obs.speed + obs.phase) * range;
      } else if (obs.type === 'hammer') {
        obs.x = Math.sin(this.elapsedRunSec * obs.speed + obs.phase) * 2.4;
      } else if (obs.type === 'laser') {
        obs.laserActive = Math.sin(this.elapsedRunSec * obs.speed + obs.phase) > -0.15;
      }

      const dz = Math.abs(obs.z - this.playerZ);
      if (dz > 2.2) continue;

      // Non-lethal interactive pads
      if (obs.type === 'jumppad') {
        if (!obs.triggered && dz < obs.depth * 0.6 && Math.abs(obs.x - this.playerX) < obs.width * 0.55 && this.playerY < 1.1) {
          obs.triggered = true;
          this.isGrounded = false;
          this.playerVy = 11.9;
          this.spring.triggerJumpStretch();
          this.audio.playJumpBoing();
          this.platform.triggerHaptic('light');
        }
        continue;
      }

      if (obs.type === 'boostpad') {
        if (!obs.triggered && dz < obs.depth * 0.55 && Math.abs(obs.x - this.playerX) < obs.width * 0.55 && this.playerY < 1.0) {
          obs.triggered = true;
          this.boostRemainingSec = 1.6;
          this.spring.triggerMergePop(0.75);
          this.audio.playBoostWhoosh();
          this.platform.triggerHaptic('light');
        }
        continue;
      }

      // Skip airborne player safely clearing low hazards
      if (this.playerY > obs.y + obs.height * 0.75) continue;
      if (obs.type === 'laser' && !obs.laserActive) continue;

      // Check collision bounds
      let hit = false;
      if (obs.type === 'spinner') {
        const angle = this.elapsedRunSec * obs.speed + obs.phase;
        const barDirX = Math.cos(angle);
        const barDirZ = -Math.sin(angle);
        const relX = this.playerX - obs.x;
        const relZ = this.playerZ - obs.z;
        const along = relX * barDirX + relZ * barDirZ;
        const perp = Math.abs(-relX * barDirZ + relZ * barDirX);
        hit = Math.abs(along) < obs.width * 0.5 + 0.35 && perp < 0.55;
      } else {
        hit =
          dz < obs.depth * 0.5 + 0.45 &&
          Math.abs(this.playerX - obs.x) < obs.width * 0.5 + 0.42;
      }

      if (hit && !obs.triggered) {
        obs.triggered = true;
        this.handleHazardHit(obs.type);
        if (this.state !== 'playing') return;
      } else if (!obs.triggered && !obs.nearMissChecked && obs.z < this.playerZ - 0.5) {
        obs.nearMissChecked = true;
        const lateralDist = Math.abs(this.playerX - obs.x) - obs.width * 0.5;
        if (lateralDist > 0.35 && lateralDist < 1.05) {
          this.runScore += 25;
          this.audio.playNearMiss();
          this.emitPopup('close', 'CLOSE! +25', '#00F5D4');
        }
      }
    }
    void dt;
  }

  private handleHazardHit(obsType: string): void {
    if (this.shieldRemainingSec > 0) {
      this.shieldRemainingSec = 0;
      this.audio.playHazardCrack();
      this.spring.triggerImpactSquash(0.9);
      this.spring.triggerHitStop(22);
      this.renderer.addCameraShake(0.24);
      this.platform.triggerHaptic('warning');
      this.emitPopup('hazard', 'SHIELD SAVED!', '#4DF3FF');
      return;
    }

    const prevNum = this.playerNum;
    this.combo.breakCombo();
    this.audio.setComboPhase('base');
    this.audio.playHazardCrack();
    this.spring.triggerImpactSquash(1.3);
    this.spring.triggerHitStop(26);
    this.renderer.addCameraShake(0.35);
    this.renderer.spawnStarburst(this.playerX, this.playerY, this.playerZ, 0xff4757, 14);
    this.platform.triggerHaptic('heavy');

    if (this.playerNum <= 2) {
      this.platform.trackEvent?.('obstacle_hit', {
        stage_id: this.level.stageId,
        obs_type: obsType,
        prev_num: prevNum,
        downgraded_to: 0,
      });
      this.triggerFail('hazard');
      return;
    }

    // Divide-by-2 Sawblades & hazards halve current player value
    this.playerNum = Math.max(2, Math.floor(this.playerNum / 2));
    this.platform.trackEvent?.('obstacle_hit', {
      stage_id: this.level.stageId,
      obs_type: obsType,
      prev_num: prevNum,
      downgraded_to: this.playerNum,
    });
    this.emitPopup('hazard', `÷2 → ${formatCubeNumber(this.playerNum)}`, '#FF4757');
    this.emitHudSnapshot();
  }

  private stepTrackCubes(dt: number): TrackCubeEntity | null {
    const cubes = this.streamer.activeCubes;
    const baseMagnet = getUpgradeSpec('magnetRadius', this.save.upgrades.magnetRadius).effectValue;
    const feverBonus =
      this.combo.isFever() && this.remoteConfig.featureFlags.feverMagnetBeam ? 2.4 : 0;
    const startBoostBonus = this.startMagnetRemainingSec > 0 ? 2.2 : 0;
    const effectiveMagnetRadius = baseMagnet + feverBonus + startBoostBonus;

    const pushForceMult = getUpgradeSpec('pushForce', this.save.upgrades.pushForce).effectValue;
    const playerMass = getCubeTierByValue(this.playerNum).massWeight;

    let closestMagnetCube: TrackCubeEntity | null = null;
    let closestMagnetDistSq = effectiveMagnetRadius * effectiveMagnetRadius;

    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i]!;
      if (!c.active) continue;

      if (c.hitFlash > 0) {
        c.hitFlash = Math.max(0, c.hitFlash - dt * 6);
      }

      // 1. Update knocked-away cube physics (ZERO 360° tumbling; clean upright knock-off!)
      if (c.knocked) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        c.vx *= 1 - Math.min(0.4, dt * 1.4);
        c.vz *= 1 - Math.min(0.4, dt * 1.2);

        const seg = this.streamer.getSegmentAtZ(c.z);
        const halfW = seg ? seg.halfWidth : NORMAL_TRACK_HALF_WIDTH;
        const offTrack = !seg || seg.kind === 'gap' || Math.abs(c.x) > halfW + 0.55;

        if (offTrack) {
          c.vy -= 26.0 * dt;
          if (!c.smashedAwarded) {
            c.smashedAwarded = true;
            this.smashCount += 1;
            this.runScore += 15;
            this.runCrowns += Math.round(5 * this.combo.getCrownMultiplier());
            this.audio.playSmashBonus();
            this.renderer.spawnStarburst(c.x, Math.max(0.5, c.y), c.z, 0xffd166, 8);
            this.emitPopup('smash', 'SMASH! +15', '#FFD166');
          }
        } else {
          if (c.y > 0.55 || c.vy > 0) {
            c.vy -= 24.0 * dt;
            if (c.y <= 0.55) {
              c.y = 0.55;
              c.vy = 0;
            }
          }
          // Domino chain reaction against other stationary cubes!
          for (let j = 0; j < cubes.length; j++) {
            if (i === j) continue;
            const other = cubes[j]!;
            if (!other.active || other.knocked) continue;
            const ddx = other.x - c.x;
            const ddz = other.z - c.z;
            const dominoRange = 1.08 + (this.save.upgrades.pushForce >= 4 ? 0.35 : 0);
            if (ddx * ddx + ddz * ddz < dominoRange * dominoRange) {
              other.knocked = true;
              other.hitFlash = 0.9;
              const sideSign = ddx >= 0 ? 1 : -1;
              other.vx = c.vx * 0.78 + sideSign * 4.2 * pushForceMult;
              other.vz = c.vz * 0.72 + 2.5;
              other.vy = 2.8;
              this.audio.playKnock(1.0);
              this.renderer.spawnStarburst(
                (c.x + other.x) * 0.5,
                0.7,
                (c.z + other.z) * 0.5,
                0xffffff,
                6,
              );
            }
          }
        }
        continue;
      }

      // 2. STRICT SAME-TIER-ONLY & PER-ROW-EXCLUSIVE Magnetic Pull
      const dx = c.x - this.playerX;
      const dz = c.z - this.playerZ;
      const canMergeThisCube =
        c.value === this.playerNum &&
        c.rowId !== this.lastMergedRowId &&
        this.mergeLockSec <= 0;

      if (canMergeThisCube && dz > -0.3 && dz < effectiveMagnetRadius + 1.2) {
        const distSq = dx * dx + dz * dz;
        if (distSq < effectiveMagnetRadius * effectiveMagnetRadius && dz > -0.2) {
          c.magnetPulled = true;
          c.hitFlash = Math.max(c.hitFlash, 0.32);
          if (distSq < closestMagnetDistSq) {
            closestMagnetDistSq = distSq;
            closestMagnetCube = c;
          }
          const pullStrength = this.combo.isFever() ? 14.5 : 8.5;
          c.x += (this.playerX - c.x) * Math.min(1, dt * pullStrength);
          c.z += (this.playerZ - c.z) * Math.min(1, dt * (pullStrength * 0.42));
        } else {
          c.magnetPulled = false;
        }
      } else {
        c.magnetPulled = false;
      }

      // 3. Player <-> Cube Contact Check (STRICT MAX 1 MERGE PER ROW + CRISP LANE HITBOX!)
      const ndx = c.x - this.playerX;
      const ndz = c.z - this.playerZ;
      const ndy = Math.abs(c.y - this.playerY);
      if (ndy < 1.15 && Math.abs(ndx) < 0.94 && Math.abs(ndz) < 1.0) {
        if (canMergeThisCube) {
          // SAME-NUMBER & SAME-TIER (FIRST MERGE IN THIS ROW) -> PRECISE MERGE!
          if (closestMagnetCube === c) {
            closestMagnetCube = null;
          }
          this.handleCubeMerge(c);
          // Immediately cancel magnet lock on sibling cubes in this row or non-matching tiers
          for (let k = 0; k < cubes.length; k++) {
            const other = cubes[k]!;
            if (other.value !== this.playerNum || other.rowId === this.lastMergedRowId) {
              other.magnetPulled = false;
            }
          }
        } else {
          // DIFFERENT-NUMBER OR SAME-ROW SIBLING -> NEVER DOUBLE-MERGE, ALWAYS KNOCK-AWAY!
          c.magnetPulled = false;
          this.handleDifferentNumberImpact(c, playerMass, pushForceMult);
        }
      }
    }

    // Final safety guarantee: never draw a magnetic beam to an inactive, same-row, or non-matching cube!
    if (
      closestMagnetCube &&
      (!closestMagnetCube.active ||
        closestMagnetCube.value !== this.playerNum ||
        closestMagnetCube.rowId === this.lastMergedRowId ||
        this.mergeLockSec > 0)
    ) {
      closestMagnetCube = null;
    }

    return closestMagnetCube;
  }

  private handleCubeMerge(cube: TrackCubeEntity): void {
    // Hard invariant: only identical tier values & max 1 merge per horizontal row
    if (cube.value !== this.playerNum || cube.rowId === this.lastMergedRowId) return;
    cube.active = false;
    cube.magnetPulled = false;
    this.lastMergedRowId = cube.rowId;
    this.mergeLockSec = 0.14;
    this.playerNum = Math.min(16777216, this.playerNum * 2);
    this.mergeCount += 1;
    if (this.playerNum > this.maxCubeReached) {
      this.maxCubeReached = this.playerNum;
    }

    const tier = getCubeTierByValue(this.playerNum);
    const transition = this.combo.registerMerge();
    this.audio.setComboPhase(transition.currentPhase);
    this.audio.playMerge(tier.mergePitchHz, transition.combo);

    const crownGain = Math.round(tier.baseCrownReward * this.combo.getCrownMultiplier());
    this.runCrowns += crownGain;
    this.runScore += this.playerNum + transition.combo * 25;

    // Tactile Juice: 3-axis spring pop + FPS-adaptive hit-stop + contact starburst
    this.spring.triggerMergePop(transition.currentPhase === 'fever' ? 1.45 : 1.05);
    if (this.renderer.telemetry.fps >= 48) {
      this.spring.triggerHitStop(22);
    }
    this.renderer.addCameraShake(transition.currentPhase === 'fever' ? 0.22 : 0.12);
    this.renderer.spawnStarburst(
      (this.playerX + cube.x) * 0.5,
      this.playerY + 0.1,
      (this.playerZ + cube.z) * 0.5,
      parseInt(tier.hexColor.replace('#', ''), 16),
      transition.currentPhase === 'fever' ? 18 : 12,
    );
    this.platform.triggerHaptic(this.playerNum >= 1024 ? 'heavy' : 'medium');

    // Milestone & Overdrive / Fever Celebrations + CrazyGames happytime()
    if (transition.enteredFever) {
      this.emitPopup('fever', 'FEVER MODE!', '#FF4D94');
      this.renderer.spawnConfettiBurst(this.playerX, this.playerY, this.playerZ, 24);
      this.platform.happytime();
    } else if (transition.enteredOverdrive) {
      this.emitPopup('overdrive', 'OVERDRIVE!', '#FFD166');
    }

    if (tier.milestone === 'major' || tier.milestone === 'epic' || this.playerNum === 1024) {
      this.audio.playMilestoneJingle();
      this.renderer.spawnConfettiBurst(this.playerX, this.playerY + 0.5, this.playerZ, 34);
      this.emitPopup('milestone', `★ ${tier.label}!`, tier.hexColor);
      this.platform.happytime();
    } else {
      this.emitPopup('merge', `+${tier.label}`, tier.hexColor);
    }

    this.platform.trackEvent?.('cube_merge', {
      stage_id: this.level.stageId,
      new_num: this.playerNum,
      combo: transition.combo,
      is_fever: this.combo.isFever(),
    });
    // Immediate frame-accurate HUD badge sync so HUD number ALWAYS matches 3D cube!
    this.emitHudSnapshot();
  }

  private handleDifferentNumberImpact(
    cube: TrackCubeEntity,
    playerMass: number,
    pushForceMult: number,
  ): void {
    cube.knocked = true;
    cube.magnetPulled = false;
    cube.hitFlash = 1.0;

    const massRatio = (playerMass * pushForceMult) / Math.max(0.8, cube.massWeight);
    const sideDir = cube.x >= this.playerX ? 1 : -1;

    // Blast different-number cubes sharply SIDEWAYS & AWAY (never riding in front of player's nose!)
    cube.vx = sideDir * (12.5 + massRatio * 5.2);
    cube.vz = this.forwardSpeed * 0.25;
    cube.vy = 3.8 + Math.min(2.4, massRatio);

    // If player is lighter than target cube, apply subtle lateral recoil (halved at Push Lv.3+)
    if (cube.value > this.playerNum) {
      const recoilScale = this.save.upgrades.pushForce >= 3 ? 0.5 : 1.0;
      const recoil = Math.min(1.3, (cube.massWeight / playerMass) * 0.55) * recoilScale;
      this.targetPlayerX -= sideDir * recoil;
      this.forwardSpeed = Math.max(this.level.baseSpeed * 0.84, this.forwardSpeed - 1.6 * recoilScale);
    }

    this.audio.playKnock(massRatio);
    this.spring.triggerImpactSquash(Math.min(1.35, 0.8 + 0.3 / Math.max(0.5, massRatio)));
    if (this.renderer.telemetry.fps >= 50) {
      this.spring.triggerHitStop(19);
    }
    this.renderer.addCameraShake(0.14);
    this.renderer.spawnStarburst(
      (this.playerX + cube.x) * 0.5,
      this.playerY,
      (this.playerZ + cube.z) * 0.5,
      0xffffff,
      10,
    );
    this.platform.triggerHaptic('light');
  }

  private enterFinishRamp(): void {
    this.state = 'finish_ramp';
    this.targetPlayerX = 0;
    // Steady thrilling dash up the Finish Staircase — each gate tests `playerNum >= gate.requiredValue`!
    this.finishMomentum = Math.max(17.5, this.forwardSpeed * 1.12);
    this.audio.playBoostWhoosh();
  }

  private stepFinishRampSimulation(dt: number): void {
    this.playerX += (0 - this.playerX) * Math.min(1, dt * 10);
    this.finishMomentum = Math.max(11.5, this.finishMomentum - 1.8 * dt);
    this.playerZ += this.finishMomentum * dt;

    const elev = this.streamer.getFloorElevationAtZ(this.playerZ);
    this.playerY += (elev + 0.55 - this.playerY) * Math.min(1, dt * 14);

    // Check Finish Multiplier Gates strictly against each gate's explicit `requiredValue` threshold!
    for (let i = 0; i < this.streamer.finishGates.length; i++) {
      const gate = this.streamer.finishGates[i]!;
      if (!gate.shattered && !gate.blocked && this.playerZ >= gate.z - 0.65) {
        if (this.playerNum >= gate.requiredValue) {
          gate.shattered = true;
          this.finishMultiplierReached = gate.multiplier;
          this.spring.triggerMergePop(1.2);
          this.spring.triggerHitStop(20);
          this.renderer.addCameraShake(0.2);
          this.audio.playMerge(523.25 + i * 115, i + 1);
          this.renderer.spawnGateShatterBurst(gate.z, gate.elevationY, gate.multiplier);
          this.renderer.spawnConfettiBurst(0, this.playerY + 0.8, gate.z, 22);
          this.emitPopup('ramp', `×${gate.multiplier} SMASH!`, '#FFD166');
        } else {
          // Player cube value is below this gate's displayed requirement -> stop cleanly & celebrate!
          gate.blocked = true;
          this.playerZ = gate.z - 0.85;
          this.spring.triggerImpactSquash(1.25);
          this.spring.triggerHitStop(24);
          this.renderer.addCameraShake(0.26);
          this.audio.playKnock(0.9);
          this.emitPopup('hazard', `NEED ${formatCubeNumber(gate.requiredValue)}`, '#FF6B8B');
          this.finishStageVictory();
          return;
        }
      }
    }

    if (this.playerZ >= this.streamer.getFinishRampEndZ() - 1.2) {
      this.finishStageVictory();
    }
  }

  private finishStageVictory(): void {
    this.state = 'victory';
    this.runCrowns = Math.max(25, Math.round(this.runCrowns * this.finishMultiplierReached));
    this.runScore = Math.round(this.runScore * this.finishMultiplierReached);
    this.audio.playFinishFanfare();
    this.audio.setComboPhase('base');
    this.renderer.spawnConfettiBurst(this.playerX, this.playerY + 1, this.playerZ, 42);
    this.platform.happytime();
    this.platform.gameplayStop();

    const summary = this.buildRunSummary(true);
    this.platform.trackEvent?.('level_clear', {
      stage_id: summary.stageId,
      final_num: summary.finalNum,
      mult_reached: summary.multReached,
      crowns_earned: summary.crownsEarned,
      max_combo: summary.maxCombo,
    });
    this.emitHudSnapshot();
    this.callbacks.onRunFinished?.(summary, false);
  }

  private triggerFail(reason: 'fall' | 'hazard'): void {
    this.state = 'failed';
    this.failReason = reason;
    this.audio.setComboPhase('base');
    this.platform.gameplayStop();

    const summary = this.buildRunSummary(false);
    this.platform.trackEvent?.('level_fail', {
      stage_id: summary.stageId,
      fail_reason: reason,
      progress_pct: summary.progressPct,
      cur_num: summary.finalNum,
    });
    this.emitHudSnapshot();
    this.callbacks.onRunFinished?.(summary, this.revivesUsedThisRun < 1);
  }

  private buildRunSummary(cleared: boolean): RunTelemetrySummary {
    const durationMs = Math.max(1000, Math.round(performance.now() - this.runStartMs));
    const progressPct = Math.min(100, Math.max(0, Math.round((this.playerZ / this.level.trackLength) * 100)));
    return {
      stageId: this.level.stageId,
      startNum: this.startNum,
      finalNum: this.playerNum,
      maxCube: this.maxCubeReached,
      score: this.runScore,
      crownsEarned: Math.max(10, this.runCrowns),
      maxCombo: this.combo.maxCombo,
      mergeCount: this.mergeCount,
      smashCount: this.smashCount,
      multReached: cleared ? this.finishMultiplierReached : 1,
      durationMs,
      cleared,
      failReason: this.failReason,
      progressPct,
    };
  }

  private emitPopup(kind: PopupKind, text: string, colorHex: string): void {
    this.callbacks.onPopup?.({
      id: this.popupSeq++,
      kind,
      text,
      colorHex,
    });
  }

  private emitHudSnapshot(): void {
    const progressPct = Math.min(100, Math.max(0, (this.playerZ / this.level.trackLength) * 100));
    this.callbacks.onHudUpdate?.({
      state: this.state,
      stageId: this.level.stageId,
      biomeNameEn: this.level.biomeNameEn,
      biomeNameZh: this.level.biomeNameZh,
      playerNum: this.playerNum,
      playerNumLabel: formatCubeNumber(this.playerNum),
      recommendedNum: this.level.recommendedNum,
      progressPct,
      combo: this.combo.combo,
      comboDecayPct: this.combo.getDecayProgress() * 100,
      comboPhase: this.combo.phase.id,
      crownMultiplier: this.combo.getCrownMultiplier(),
      score: this.runScore,
      runCrowns: this.runCrowns,
      shieldRemainingSec: this.shieldRemainingSec,
      startMagnetRemainingSec: this.startMagnetRemainingSec,
      finishMultiplierReached: this.finishMultiplierReached,
      telemetry: { ...this.renderer.telemetry },
    });
  }

  public dispose(): void {
    this.stopLoop();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
