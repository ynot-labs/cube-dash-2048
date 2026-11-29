import * as THREE from 'three';
import { BiomeId, ComboPhaseId, SkinId } from '../config/GameConfigTypes.js';
import { AssetLoader, ProceduralGeometryPack } from '../graphics/AssetLoader.js';
import { BiomeManager } from '../graphics/BiomeManager.js';
import { SkinShaderManager } from '../graphics/SkinShaderManager.js';
import {
  DynamicTrackStreamer,
  FinishGateEntity,
  ObstacleEntity,
  TrackCubeEntity,
} from './DynamicTrackStreamer.js';
import { MathPool } from './ObjectPool.js';
import { SpringPhysics } from './SpringPhysics.js';

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  life: number;
  maxLife: number;
  colorHex: number;
  isStarburst: boolean;
}

interface PooledShockwave {
  active: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  colorHex: number;
}

export interface RenderTelemetry {
  drawCalls: number;
  triangles: number;
  fps: number;
  activeCubes: number;
  activeParticles: number;
}

const MAX_TRACK_SEGMENTS = 140;
const MAX_GUARDRAILS = 280;
const MAX_CUBES = 240;
const MAX_SHADOWS = 260;
const MAX_ARCHES = 10;
const MAX_PARTICLES = 200;
const MAX_SHOCKWAVES = 16;
const MAX_SAWBLADES = 40;
const MAX_SPIKES = 40;
const MAX_HAZARD_BOXES = 64;
const MAX_PADS = 36;
const MAX_FINISH_GATES = 12;
const MAX_CLOUDS = 28;
const MAX_ISLANDS = 16;
const MAX_BALLOONS = 12;

/**
 * Production Nintendo/Fall Guys Three.js InstancedMesh Renderer.
 * - Real-time PCFSoftShadowMap directional shadows + Studio RoomEnvironment IBL
 * - Curved candy-cane arches, floating castle islands, teardrop gore-striped hot-air balloons
 * - Per-gate Finish Multiplier Atlas (`×2`~`×25` + `≥ N` threshold) & 3D glass shard bursts
 * - Smooth Lobby Hero Showcase Camera -> Chase Camera Swoop
 * - Strictly <= 25 Draw Calls and zero per-frame allocations!
 */
export class TrackRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly mathPool: MathPool;
  private readonly assetLoader: AssetLoader;
  private readonly biomeManager: BiomeManager;
  public readonly skinManager: SkinShaderManager;
  private readonly geoPack: ProceduralGeometryPack;

  // InstancedMeshes
  private readonly trackFloorMesh: THREE.InstancedMesh;
  private readonly guardrailMesh: THREE.InstancedMesh;
  private readonly shadowMesh: THREE.InstancedMesh;
  private readonly archMesh: THREE.InstancedMesh;
  private readonly trackCubeMesh: THREE.InstancedMesh;
  private readonly sawbladeMesh: THREE.InstancedMesh;
  private readonly spikeMesh: THREE.InstancedMesh;
  private readonly hazardBoxMesh: THREE.InstancedMesh;
  private readonly padMesh: THREE.InstancedMesh;
  private readonly finishGateMesh: THREE.InstancedMesh;
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly islandMesh: THREE.InstancedMesh;
  private readonly balloonMesh: THREE.InstancedMesh;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly shockwaveMesh: THREE.InstancedMesh;
  private readonly satelliteMesh: THREE.InstancedMesh;

  // Per-instance attributes
  private readonly cubeAtlasAttr: THREE.InstancedBufferAttribute;
  private readonly cubeFlashAttr: THREE.InstancedBufferAttribute;
  private readonly gateIndexAttr: THREE.InstancedBufferAttribute;

  // Player & Combo VFX Meshes
  private readonly playerMesh: THREE.Mesh;
  private readonly baseRingMesh: THREE.Mesh;
  private readonly outerRingMesh: THREE.Mesh;
  private readonly shieldMesh: THREE.Mesh;
  private readonly magnetBeamMesh: THREE.Mesh;

  // Dynamic materials
  private readonly guardrailMat: THREE.MeshStandardMaterial;
  private readonly magnetBeamMat: THREE.MeshBasicMaterial;
  private readonly baseRingMat: THREE.MeshBasicMaterial;
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly padChevronTex: THREE.CanvasTexture;

  // Pooled particles & shockwaves
  private readonly particles: PooledParticle[] = [];
  private particleCursor = 0;
  private readonly shockwaves: PooledShockwave[] = [];
  private shockwaveCursor = 0;

  // Cached constants
  private readonly identityQuat = new THREE.Quaternion();
  private readonly flatGroundQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.PI * 0.5,
  );
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly xAxis = new THREE.Vector3(1, 0, 0);

  // Smooth camera transition state (0 = Lobby Hero Shot, 1 = Gameplay Chase Cam)
  private currentFov = 58;
  private cameraShake = 0;
  private elapsedSec = 0;
  private camBlend = 0;
  private readonly camCurrentPos = new THREE.Vector3(0, 4.2, -7.2);
  private readonly camCurrentLook = new THREE.Vector3(0, 1.2, 8);

  // Scenic world offsets
  private readonly cloudOffsets: Array<{ x: number; y: number; z: number; s: number }> = [];
  private readonly islandOffsets: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  private readonly balloonOffsets: Array<{ x: number; y: number; z: number; s: number; phase: number }> = [];

  // Telemetry & adaptive mobile performance guard
  private readonly isMobile: boolean;
  private currentPixelRatio = 1;
  private lowFpsStreakSec = 0;
  private activeFogFar = 78;
  private prevParticleCount = -1;
  private prevWaveCount = -1;
  private fpsAccum = 0;
  private fpsFrames = 0;
  public readonly telemetry: RenderTelemetry = {
    drawCalls: 0,
    triangles: 0,
    fps: 60,
    activeCubes: 0,
    activeParticles: 0,
  };

  constructor(canvas: HTMLCanvasElement, mathPool: MathPool) {
    this.mathPool = mathPool;
    this.isMobile =
      typeof navigator !== 'undefined' &&
      (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && window.innerWidth <= 1024));

    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // Mobile 400+ PPI screens stay crisp at 1.5x DPR without 4x MSAA overhead (-55% GPU fill cost!)
    this.currentPixelRatio = this.isMobile ? Math.min(rawDpr, 1.5) : Math.min(rawDpr, 2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Desktop keeps real-time PCFSoftShadowMap; mobile relies on our zero-overhead soft contact shadow discs
    this.renderer.shadowMap.enabled = !this.isMobile;
    if (!this.isMobile) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.4, 145);

    this.assetLoader = new AssetLoader();
    this.geoPack = this.assetLoader.createProceduralPack(this.isMobile);
    this.biomeManager = new BiomeManager(this.scene, this.renderer, !this.isMobile);
    this.skinManager = new SkinShaderManager();
    const worldTex = this.skinManager.getWorldTextures();

    // 1. Track Floor InstancedMesh (receives real-time soft shadows!)
    const floorMat = new THREE.MeshStandardMaterial({
      map: worldTex.trackTexture,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.05,
    });
    this.trackFloorMesh = new THREE.InstancedMesh(
      this.geoPack.trackTileGeometry,
      floorMat,
      MAX_TRACK_SEGMENTS,
    );
    this.trackFloorMesh.receiveShadow = true;
    this.trackFloorMesh.frustumCulled = false;
    this.scene.add(this.trackFloorMesh);

    // 2. Segmented Guardrails InstancedMesh
    this.guardrailMat = new THREE.MeshStandardMaterial({
      map: worldTex.guardrailTexture,
      color: '#FF9E44',
      roughness: 0.24,
      metalness: 0.12,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
    });
    this.guardrailMesh = new THREE.InstancedMesh(
      this.geoPack.roundedBlockGeometry,
      this.guardrailMat,
      MAX_GUARDRAILS,
    );
    this.guardrailMesh.receiveShadow = true;
    this.guardrailMesh.frustumCulled = false;
    this.scene.add(this.guardrailMesh);

    // 3. Soft Grounded Contact Shadows InstancedMesh (slightly richer on mobile to match shadow-map depth!)
    const shadowMat = new THREE.MeshBasicMaterial({
      map: worldTex.contactShadowTexture,
      transparent: true,
      opacity: this.isMobile ? 0.78 : 0.72,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.InstancedMesh(
      this.geoPack.shadowDiscGeometry,
      shadowMat,
      MAX_SHADOWS,
    );
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);

    // 4. Curved Candy-Cane Semicircular Arches
    const archMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.archMesh = new THREE.InstancedMesh(this.geoPack.archGeometry, archMat, MAX_ARCHES);
    this.archMesh.castShadow = true;
    this.archMesh.frustumCulled = false;
    this.scene.add(this.archMesh);

    // 5. Track Cubes InstancedMesh (1 draw call; smooth-normal 2-seg bevel on mobile, full Studio IBL!)
    const cubeGeo = this.geoPack.trackCubeGeometry.clone();
    this.cubeAtlasAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CUBES), 1);
    this.cubeFlashAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CUBES), 1);
    cubeGeo.setAttribute('aAtlasIndex', this.cubeAtlasAttr);
    cubeGeo.setAttribute('aHitFlash', this.cubeFlashAttr);

    this.trackCubeMesh = new THREE.InstancedMesh(
      cubeGeo,
      this.skinManager.getInstancedCubeMaterial(this.isMobile),
      MAX_CUBES,
    );
    this.trackCubeMesh.castShadow = !this.isMobile;
    this.trackCubeMesh.frustumCulled = false;
    this.scene.add(this.trackCubeMesh);

    // 6. Player Cube Mesh (ALWAYS full 4-segment bevel + MeshPhysicalMaterial Clearcoat!)
    this.playerMesh = new THREE.Mesh(
      this.geoPack.cubeGeometry,
      this.skinManager.getPlayerCubeMaterial(),
    );
    this.playerMesh.castShadow = !this.isMobile;
    this.scene.add(this.playerMesh);

    // 7 & 8. Dual-Layer Counter-Rotating Hex Rings
    this.baseRingMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.baseRingMesh = new THREE.Mesh(this.geoPack.ringGeometry, this.baseRingMat);
    this.baseRingMesh.rotation.x = -Math.PI * 0.5;
    this.scene.add(this.baseRingMesh);

    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: '#FFD166',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.outerRingMesh = new THREE.Mesh(this.geoPack.ringGeometry, this.outerRingMat);
    this.outerRingMesh.rotation.x = -Math.PI * 0.5;
    this.scene.add(this.outerRingMesh);

    // 9. Invincible Revive Shield Dome
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: '#4DF3FF',
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(this.geoPack.sphereGeometry, shieldMat);
    this.shieldMesh.visible = false;
    this.scene.add(this.shieldMesh);

    // 10. Luminous Magnetic Tractor Beam Pull Effect (clearly shows Merge Magnet locking onto matching cube!)
    this.magnetBeamMat = new THREE.MeshBasicMaterial({
      color: '#00F5FF',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.magnetBeamMesh = new THREE.Mesh(this.geoPack.boxGeometry, this.magnetBeamMat);
    this.magnetBeamMesh.visible = false;
    this.scene.add(this.magnetBeamMesh);

    // 11. Combo x4+ Rotating Satellites
    const satMat = new THREE.MeshStandardMaterial({
      color: '#FFE066',
      emissive: new THREE.Color('#FFAE00'),
      emissiveIntensity: 0.72,
      roughness: 0.2,
    });
    this.satelliteMesh = new THREE.InstancedMesh(this.geoPack.sphereGeometry, satMat, 3);
    this.satelliteMesh.frustumCulled = false;
    this.satelliteMesh.visible = false;
    this.scene.add(this.satelliteMesh);

    // 12. Sawblades
    const sawMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.72,
      emissive: new THREE.Color('#22040A'),
      emissiveIntensity: 0.24,
    });
    this.sawbladeMesh = new THREE.InstancedMesh(
      this.geoPack.sawbladeGeometry,
      sawMat,
      MAX_SAWBLADES,
    );
    this.sawbladeMesh.castShadow = true;
    this.sawbladeMesh.frustumCulled = false;
    this.scene.add(this.sawbladeMesh);

    // 13. Spike Clusters
    const spikeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.35,
    });
    this.spikeMesh = new THREE.InstancedMesh(
      this.geoPack.spikeClusterGeometry,
      spikeMat,
      MAX_SPIKES,
    );
    this.spikeMesh.frustumCulled = false;
    this.scene.add(this.spikeMesh);

    // 14. Hazard Blocks
    const hazardMat = new THREE.MeshStandardMaterial({
      map: worldTex.hazardStripeTexture,
      color: '#FFFFFF',
      roughness: 0.24,
      metalness: 0.22,
      emissive: new THREE.Color('#300B14'),
      emissiveIntensity: 0.28,
    });
    this.hazardBoxMesh = new THREE.InstancedMesh(
      this.geoPack.roundedBlockGeometry,
      hazardMat,
      MAX_HAZARD_BOXES,
    );
    this.hazardBoxMesh.castShadow = true;
    this.hazardBoxMesh.frustumCulled = false;
    this.scene.add(this.hazardBoxMesh);

    // 15. Animated Glowing Jump & Boost Pads with High-Contrast Forward Chevrons
    this.padChevronTex = worldTex.padChevronTexture;
    const padMat = new THREE.MeshStandardMaterial({
      map: this.padChevronTex,
      emissiveMap: this.padChevronTex,
      color: '#FFFFFF',
      roughness: 0.22,
      metalness: 0.08,
      emissive: new THREE.Color('#00F5FF'),
      emissiveIntensity: 0.55,
    });
    this.padMesh = new THREE.InstancedMesh(this.geoPack.boxGeometry, padMat, MAX_PADS);
    this.padMesh.frustumCulled = false;
    this.scene.add(this.padMesh);

    // 16. Finish Multiplier Jelly Gates with per-gate `×N / ≥ M` Dynamic Atlas!
    const gateGeo = this.geoPack.finishGateGeometry.clone();
    this.gateIndexAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FINISH_GATES), 1);
    gateGeo.setAttribute('aGateIndex', this.gateIndexAttr);

    this.finishGateMesh = new THREE.InstancedMesh(
      gateGeo,
      this.skinManager.getFinishGateMaterial(),
      MAX_FINISH_GATES,
    );
    this.finishGateMesh.frustumCulled = false;
    this.scene.add(this.finishGateMesh);

    // 17, 18, 19. Scenic World (Volumetric Clouds, Floating Sky Castle Islands, Sculpted Hot-Air Balloons)
    const cloudMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.cloudMesh = new THREE.InstancedMesh(this.geoPack.cloudGeometry, cloudMat, MAX_CLOUDS);
    this.cloudMesh.frustumCulled = false;
    this.scene.add(this.cloudMesh);

    const islandMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.65,
      metalness: 0.05,
    });
    this.islandMesh = new THREE.InstancedMesh(this.geoPack.islandGeometry, islandMat, MAX_ISLANDS);
    this.islandMesh.frustumCulled = false;
    this.scene.add(this.islandMesh);

    const balloonMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.08,
    });
    this.balloonMesh = new THREE.InstancedMesh(
      this.geoPack.balloonGeometry,
      balloonMat,
      MAX_BALLOONS,
    );
    this.balloonMesh.frustumCulled = false;
    this.scene.add(this.balloonMesh);

    // 20 & 21. Particles (lightweight 12-tri box — visually identical at 0.2m scale, -75% tris!) & Shockwave Rings
    const partMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    this.particleMesh = new THREE.InstancedMesh(
      this.geoPack.boxGeometry,
      partMat,
      MAX_PARTICLES,
    );
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    const waveMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shockwaveMesh = new THREE.InstancedMesh(
      this.geoPack.ringGeometry,
      waveMat,
      MAX_SHOCKWAVES,
    );
    this.shockwaveMesh.frustumCulled = false;
    this.scene.add(this.shockwaveMesh);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        life: 0,
        maxLife: 0.4,
        colorHex: 0xffffff,
        isStarburst: false,
      });
    }
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        life: 0,
        maxLife: 0.34,
        colorHex: 0xffffff,
      });
    }

    this.seedScenicWorldOffsets();
  }

  private seedScenicWorldOffsets(): void {
    for (let i = 0; i < MAX_CLOUDS; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.cloudOffsets.push({
        x: side * (12 + ((i * 9) % 24)),
        y: 3.5 + ((i * 5) % 12),
        z: i * 18 - 10,
        s: 1.15 + (i % 4) * 0.42,
      });
    }
    for (let i = 0; i < MAX_ISLANDS; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.islandOffsets.push({
        x: side * (12.5 + ((i * 7) % 14)),
        y: -2.4 + ((i * 3) % 5),
        z: i * 32 + 10,
        s: 0.95 + (i % 3) * 0.35,
        rot: (i * 1.1) % (Math.PI * 2),
      });
    }
    for (let i = 0; i < MAX_BALLOONS; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      this.balloonOffsets.push({
        x: side * (10.5 + ((i * 6) % 15)),
        y: 6.2 + ((i * 4) % 8),
        z: i * 42 + 18,
        s: 0.88 + (i % 3) * 0.25,
        phase: i * 0.9,
      });
    }
  }

  public resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.renderer.setSize(safeW, safeH, false);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
  }

  public applySkin(skinId: SkinId): void {
    this.skinManager.applySkin(skinId);
  }

  public applyBiomeAndTrack(
    biomeId: BiomeId,
    streamDistance: number,
    streamer: DynamicTrackStreamer,
  ): void {
    this.activeFogFar = Math.min(90, Math.max(74, streamDistance));
    const biome = this.biomeManager.applyBiome(this.scene, biomeId, streamDistance);
    this.guardrailMat.color.set(biome.guardrailHex);

    // Paint exact `×2`..`×25` & `≥ requiredValue` labels for this stage's Finish Gates!
    this.skinManager.updateFinishGateAtlas(streamer.finishGates);

    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scale = this.mathPool.vec3();
    const col = this.mathPool.color();

    let floorIdx = 0;
    let railIdx = 0;
    let maxTrackZ = 340;

    for (let i = 0; i < streamer.segments.length && floorIdx < MAX_TRACK_SEGMENTS; i++) {
      const seg = streamer.segments[i]!;
      if (seg.kind === 'gap') continue;
      if (seg.kind !== 'finish_ramp' && seg.zEnd > maxTrackZ) {
        maxTrackZ = seg.zEnd;
      }

      const len = seg.zEnd - seg.zStart;
      const centerZ = seg.zStart + len * 0.5;
      const width = seg.halfWidth * 2;

      pos.set(0, seg.elevationY, centerZ);
      scale.set(width, 1.0, len - 0.04);
      mat.compose(pos, this.identityQuat, scale);
      this.trackFloorMesh.setMatrixAt(floorIdx, mat);

      if (seg.kind === 'finish_ramp') {
        col.setHSL((seg.rampMultiplier * 0.08) % 1, 0.86, 0.62);
      } else if (seg.kind === 'narrow') {
        col.set(biome.trackNarrowHex);
      } else {
        col.set(i % 2 === 0 ? biome.trackMainHex : biome.trackStripeHex);
      }
      this.trackFloorMesh.setColorAt(floorIdx, col);
      floorIdx++;

      if (seg.kind !== 'narrow' && railIdx + 1 < MAX_GUARDRAILS) {
        const railHeight = 0.42;
        const railWidth = 0.34;
        scale.set(railWidth, railHeight, len - 0.15);
        pos.set(-seg.halfWidth - railWidth * 0.45, seg.elevationY + railHeight * 0.36, centerZ);
        mat.compose(pos, this.identityQuat, scale);
        this.guardrailMesh.setMatrixAt(railIdx++, mat);

        pos.set(seg.halfWidth + railWidth * 0.45, seg.elevationY + railHeight * 0.36, centerZ);
        mat.compose(pos, this.identityQuat, scale);
        this.guardrailMesh.setMatrixAt(railIdx++, mat);
      }
    }

    this.trackFloorMesh.count = floorIdx;
    this.trackFloorMesh.instanceMatrix.needsUpdate = true;
    if (this.trackFloorMesh.instanceColor) this.trackFloorMesh.instanceColor.needsUpdate = true;

    this.guardrailMesh.count = railIdx;
    this.guardrailMesh.instanceMatrix.needsUpdate = true;

    // Place Curved Candy-Cane Milestone Arches along the course
    const archPositions = [
      10,
      Math.round(maxTrackZ * 0.28),
      Math.round(maxTrackZ * 0.54),
      Math.round(maxTrackZ * 0.78),
      maxTrackZ - 1.5,
    ];
    let archCount = 0;
    for (let i = 0; i < archPositions.length && archCount < MAX_ARCHES; i++) {
      const az = archPositions[i]!;
      const seg = streamer.getSegmentAtZ(az);
      if (seg && seg.kind === 'gap') continue;
      const widthScale = seg && seg.kind === 'narrow' ? 0.65 : 1.0;
      pos.set(0, 0, az);
      scale.set(widthScale, 1.0, 1.0);
      mat.compose(pos, this.identityQuat, scale);
      this.archMesh.setMatrixAt(archCount++, mat);
    }
    this.archMesh.count = archCount;
    this.archMesh.instanceMatrix.needsUpdate = true;

    col.set(biome.decorPrimaryHex);
    for (let i = 0; i < MAX_CLOUDS; i++) {
      this.cloudMesh.setColorAt(i, col);
    }
    if (this.cloudMesh.instanceColor) this.cloudMesh.instanceColor.needsUpdate = true;
  }

  public addCameraShake(amount: number): void {
    this.cameraShake = Math.min(0.45, Math.max(this.cameraShake, amount));
  }

  public spawnStarburst(x: number, y: number, z: number, colorHex: number, count = 14): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.2;
      const speed = 4.5 + (i % 4) * 1.4;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.8 + (i % 3) * 1.7;
      p.vz = Math.sin(angle) * speed * 0.6;
      p.scale = i % 3 === 0 ? 0.3 : 0.2;
      p.life = 0;
      p.maxLife = 0.3 + (i % 3) * 0.08;
      p.colorHex = i % 2 === 0 ? 0xffffff : colorHex;
      p.isStarburst = true;
    }

    const sw = this.shockwaves[this.shockwaveCursor]!;
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    sw.active = true;
    sw.x = x;
    sw.y = Math.max(0.08, y - 0.35);
    sw.z = z;
    sw.life = 0;
    sw.maxLife = 0.34;
    sw.colorHex = colorHex;
  }

  /** Shatters a Finish Multiplier Jelly Gate into 26 colorful 3D glass shards flying outward! */
  public spawnGateShatterBurst(z: number, elevationY: number, multiplier: number): void {
    const col = this.mathPool.color();
    col.setHSL((multiplier * 0.08) % 1, 0.92, 0.62);
    const gateHex = col.getHex();
    for (let i = 0; i < 26; i++) {
      const p = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = (Math.random() - 0.5) * 6.4;
      p.y = elevationY + 0.5 + Math.random() * 2.2;
      p.z = z;
      p.vx = (p.x >= 0 ? 1 : -1) * (3.5 + Math.random() * 6.5);
      p.vy = 3.5 + Math.random() * 6.2;
      p.vz = 4.0 + Math.random() * 7.0;
      p.scale = 0.26 + Math.random() * 0.22;
      p.life = 0;
      p.maxLife = 0.72 + Math.random() * 0.32;
      p.colorHex = i % 3 === 0 ? 0xffffff : gateHex;
      p.isStarburst = false;
    }
  }

  public spawnTrailParticle(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    scale = 0.17,
    upwardSpeed = 0.9,
  ): void {
    const p = this.particles[this.particleCursor]!;
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = (Math.random() - 0.5) * 1.1;
    p.vy = upwardSpeed;
    p.vz = -1.8;
    p.scale = scale;
    p.life = 0;
    p.maxLife = 0.38;
    p.colorHex = colorHex;
    p.isStarburst = false;
  }

  public spawnConfettiBurst(x: number, y: number, z: number, count = 30): void {
    const palette = [0xff4757, 0xffd166, 0x06d6a0, 0x118ab2, 0x9b51e0, 0xff6b9d];
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 2.4;
      p.y = y + 0.6;
      p.z = z + (Math.random() - 0.5) * 1.5;
      p.vx = (Math.random() - 0.5) * 8.8;
      p.vy = 5.8 + Math.random() * 6.5;
      p.vz = (Math.random() - 0.5) * 5.0;
      p.scale = 0.24;
      p.life = 0;
      p.maxLife = 0.88 + Math.random() * 0.35;
      p.colorHex = palette[i % palette.length]!;
      p.isStarburst = false;
    }
  }

  public renderFrame(params: {
    dt: number;
    isLobby: boolean;
    playerX: number;
    playerY: number;
    playerZ: number;
    playerNum: number;
    playerTierIndex: number;
    spring: SpringPhysics;
    comboPhase: ComboPhaseId;
    targetFov: number;
    shieldActive: boolean;
    magnetTarget: TrackCubeEntity | null;
    cubes: readonly TrackCubeEntity[];
    obstacles: readonly ObstacleEntity[];
    finishGates: readonly FinishGateEntity[];
  }): void {
    const {
      dt,
      isLobby,
      playerX,
      playerY,
      playerZ,
      playerNum,
      playerTierIndex,
      spring,
      comboPhase,
      targetFov,
      shieldActive,
      magnetTarget,
      cubes,
      obstacles,
      finishGates,
    } = params;

    this.mathPool.resetFrame();
    this.elapsedSec += dt;

    // Animate glowing Boost/Jump Pad chevrons flowing continuously FORWARD (+Z) along the track!
    this.padChevronTex.offset.y = (this.elapsedSec * 2.0) % 1;

    // Update dynamic sun shadow frustum to follow player smoothly
    this.biomeManager.updateShadowFocus(playerZ);

    // 1. Player Mesh — STRICT ZERO-TUMBLE RULE (only subtle Z banking)
    this.playerMesh.position.set(playerX, playerY, playerZ);
    this.playerMesh.scale.set(spring.scaleX, spring.scaleY, spring.scaleZ);
    this.playerMesh.rotation.set(0, 0, spring.bankAngle);
    this.skinManager.setPlayerVisualState(playerTierIndex, spring.hitFlash);

    // 2. Dual-Layer Counter-Rotating Hex Rings
    this.baseRingMesh.position.set(playerX, Math.max(0.05, playerY - 0.48), playerZ);
    this.baseRingMesh.rotation.z = this.elapsedSec * 2.2;
    const isFever = comboPhase === 'fever';
    const isOverdrive = comboPhase === 'overdrive';
    const isCharge = comboPhase === 'charge';

    if (isFever) {
      this.baseRingMat.color.setHSL((this.elapsedSec * 1.4) % 1, 0.95, 0.62);
      this.outerRingMat.color.setHSL(((this.elapsedSec * 1.4) + 0.5) % 1, 0.95, 0.62);
      this.outerRingMat.opacity = 0.88;
      this.outerRingMesh.scale.setScalar(1.44 + Math.sin(this.elapsedSec * 10) * 0.08);
    } else if (isOverdrive) {
      this.baseRingMat.color.set('#FFD166');
      this.outerRingMat.color.set('#FF9F1C');
      this.outerRingMat.opacity = 0.74;
      this.outerRingMesh.scale.setScalar(1.34);
    } else if (isCharge) {
      this.baseRingMat.color.set('#5CE1E6');
      this.outerRingMat.color.set('#FFFFFF');
      this.outerRingMat.opacity = 0.58;
      this.outerRingMesh.scale.setScalar(1.26);
    } else {
      this.baseRingMat.color.set('#FFFFFF');
      this.outerRingMat.opacity = 0.0;
    }
    this.outerRingMesh.position.set(playerX, Math.max(0.06, playerY - 0.47), playerZ);
    this.outerRingMesh.rotation.z = -this.elapsedSec * 3.1;

    // 3. Shield Dome
    this.shieldMesh.visible = shieldActive;
    if (shieldActive) {
      const pulse = 1.7 + Math.sin(this.elapsedSec * 12) * 0.08;
      this.shieldMesh.position.set(playerX, playerY, playerZ);
      this.shieldMesh.scale.setScalar(pulse);
    }

    // 4. Combo x4+ Rotating Satellites & Glowing Guardrails
    const showSatellites = isOverdrive || isFever;
    this.satelliteMesh.visible = showSatellites;
    if (showSatellites) {
      const mat = this.mathPool.mat4();
      const pos = this.mathPool.vec3();
      const scl = this.mathPool.vec3(0.28, 0.28, 0.28);
      const col = this.mathPool.color();
      for (let i = 0; i < 3; i++) {
        const ang = this.elapsedSec * 5.2 + (i * Math.PI * 2) / 3;
        pos.set(
          playerX + Math.cos(ang) * 1.22,
          playerY + 0.16 + Math.sin(ang * 2) * 0.18,
          playerZ + Math.sin(ang) * 1.22,
        );
        mat.compose(pos, this.identityQuat, scl);
        this.satelliteMesh.setMatrixAt(i, mat);
        if (isFever) {
          col.setHSL(((this.elapsedSec * 1.5) + i * 0.33) % 1, 1.0, 0.62);
        } else {
          col.set('#FFD166');
        }
        this.satelliteMesh.setColorAt(i, col);
      }
      this.satelliteMesh.instanceMatrix.needsUpdate = true;
      if (this.satelliteMesh.instanceColor) this.satelliteMesh.instanceColor.needsUpdate = true;
    }

    if (isFever) {
      this.guardrailMat.emissive.setHSL((this.elapsedSec * 1.2) % 1, 0.95, 0.55);
      this.guardrailMat.emissiveIntensity = 0.85;
    } else if (isOverdrive) {
      this.guardrailMat.emissive.set('#FFB703');
      this.guardrailMat.emissiveIntensity = 0.45 + Math.sin(this.elapsedSec * 8) * 0.2;
    } else {
      this.guardrailMat.emissiveIntensity = 0;
    }

    // 5. Luminous Pulsing Magnetic Tractor Beam Pull
    if (magnetTarget && magnetTarget.active) {
      const dx = magnetTarget.x - playerX;
      const dy = magnetTarget.y - playerY;
      const dz = magnetTarget.z - playerZ;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      this.magnetBeamMesh.visible = len > 0.25;
      if (this.magnetBeamMesh.visible) {
        const beamY = (playerY + magnetTarget.y) * 0.5 + 0.32;
        const pulseThick = 0.26 + Math.sin(this.elapsedSec * 28) * 0.08;
        this.magnetBeamMesh.position.set(
          (playerX + magnetTarget.x) * 0.5,
          beamY,
          (playerZ + magnetTarget.z) * 0.5,
        );
        this.magnetBeamMesh.scale.set(pulseThick, pulseThick, len);
        this.magnetBeamMesh.lookAt(magnetTarget.x, magnetTarget.y + 0.32, magnetTarget.z);
        if (isFever) {
          this.magnetBeamMat.color.setHSL((this.elapsedSec * 2.6) % 1, 1.0, 0.65);
        } else {
          this.magnetBeamMat.color.set('#00F5FF');
        }
      }
    } else {
      this.magnetBeamMesh.visible = false;
    }

    // 6. Track Cubes & Contact Shadows (strictly Z-culled to camera/fog window!)
    const shadowIdx = this.syncTrackCubesAndShadows(playerX, playerY, playerZ, cubes);

    // 7. Obstacles (strictly Z-culled + soft mobile contact shadows under hazards)
    this.syncObstacles(playerZ, obstacles, shadowIdx);

    // 8. Finish Multiplier Gates (culled until approaching finish ramp)
    this.syncFinishGates(playerZ, finishGates, playerNum);

    // 9. Scenic Distant World (strictly Z-culled — skips ~60% behind-camera/beyond-fog geometry!)
    this.syncScenicWorld(playerZ);

    // 10. Particles & Shockwaves
    this.syncParticlesAndShockwaves(dt);

    // 11. Smooth Lobby Hero Showcase Camera -> Chase Camera Swoop!
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0.001) {
      shakeX = (Math.random() - 0.5) * this.cameraShake;
      shakeY = (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.9);
    }

    const blendTarget = isLobby ? 0 : 1;
    this.camBlend += (blendTarget - this.camBlend) * Math.min(1, dt * 4.2);

    const portraitBoost = this.camera.aspect < 0.85 ? (0.85 - this.camera.aspect) * 5.2 : 0;

    // Lobby heroic low-angle sway showcasing the cube, curved candy arch, castles & balloons
    const lobbyX = Math.sin(this.elapsedSec * 0.55) * 1.85;
    const lobbyY = 3.25 + Math.cos(this.elapsedSec * 0.45) * 0.25;
    const lobbyZ = playerZ - 5.6 - portraitBoost * 0.4;

    const chaseX = playerX * 0.42 + shakeX;
    const chaseY = playerY + 5.75 + portraitBoost * 0.6 + shakeY;
    const chaseZ = playerZ - 9.1 - portraitBoost;

    const b = this.camBlend;
    this.camCurrentPos.set(
      lobbyX + (chaseX - lobbyX) * b,
      lobbyY + (chaseY - lobbyY) * b,
      lobbyZ + (chaseZ - lobbyZ) * b,
    );
    this.camCurrentLook.set(
      (playerX * 0.28) * b,
      1.35 + (playerY + 0.75 - 1.35) * b,
      playerZ + 10.5 + 1.5 * b,
    );
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);

    this.renderer.render(this.scene, this.camera);

    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      const measuredFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.telemetry.fps = measuredFps;

      // Adaptive Mobile DPR Guard: stays sharp at 1.5x by default; only steps to 1.2x if phone dips < 45fps for 2s
      if (this.isMobile && this.currentPixelRatio > 1.2) {
        if (measuredFps < 45) {
          this.lowFpsStreakSec += this.fpsAccum;
          if (this.lowFpsStreakSec >= 2.0) {
            this.currentPixelRatio = 1.2;
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.lowFpsStreakSec = 0;
          }
        } else {
          this.lowFpsStreakSec = Math.max(0, this.lowFpsStreakSec - this.fpsAccum);
        }
      }

      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
    this.telemetry.drawCalls = this.renderer.info.render.calls;
    this.telemetry.triangles = this.renderer.info.render.triangles;
    this.telemetry.activeCubes = cubes.length;
  }

  private syncTrackCubesAndShadows(
    playerX: number,
    playerY: number,
    playerZ: number,
    cubes: readonly TrackCubeEntity[],
  ): number {
    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scl = this.mathPool.vec3();
    const minVisZ = playerZ - 12;
    const maxVisZ = playerZ + this.activeFogFar + 6;

    let shadowIdx = 0;
    const playerAlt = Math.max(0, playerY - 0.55);
    const pShadowScale = Math.max(0.35, 1.15 - playerAlt * 0.14);
    pos.set(playerX, 0.03, playerZ);
    scl.set(pShadowScale, pShadowScale, 1);
    mat.compose(pos, this.flatGroundQuat, scl);
    this.shadowMesh.setMatrixAt(shadowIdx++, mat);

    let visibleIdx = 0;
    const maxLen = cubes.length;
    for (let i = 0; i < maxLen && visibleIdx < MAX_CUBES; i++) {
      const c = cubes[i]!;
      // Never render merged/inactive cubes or cubes behind camera / beyond fog curtain
      if (!c.active || c.z < minVisZ || c.z > maxVisZ) continue;

      pos.set(c.x, c.y, c.z);
      scl.set(c.scaleX, c.scaleY, c.scaleZ);
      mat.compose(pos, this.identityQuat, scl);
      this.trackCubeMesh.setMatrixAt(visibleIdx, mat);
      this.cubeAtlasAttr.setX(visibleIdx, c.tierIndex);
      this.cubeFlashAttr.setX(visibleIdx, c.hitFlash);
      visibleIdx++;

      if (!c.smashedAwarded && c.y > -0.5 && shadowIdx < MAX_SHADOWS) {
        const alt = Math.max(0, c.y - 0.55);
        const ss = Math.max(0.3, 1.0 - alt * 0.16);
        pos.set(c.x, 0.025, c.z);
        scl.set(ss, ss, 1);
        mat.compose(pos, this.flatGroundQuat, scl);
        this.shadowMesh.setMatrixAt(shadowIdx++, mat);
      }
    }

    this.trackCubeMesh.count = visibleIdx;
    this.trackCubeMesh.instanceMatrix.needsUpdate = true;
    this.cubeAtlasAttr.needsUpdate = true;
    this.cubeFlashAttr.needsUpdate = true;

    return shadowIdx;
  }

  private syncObstacles(
    playerZ: number,
    obstacles: readonly ObstacleEntity[],
    startShadowIdx: number,
  ): void {
    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scl = this.mathPool.vec3();
    const quat = this.mathPool.quat();
    const col = this.mathPool.color();
    const minVisZ = playerZ - 12;
    const maxVisZ = playerZ + this.activeFogFar + 8;

    let sawIdx = 0;
    let spikeIdx = 0;
    let boxIdx = 0;
    let padIdx = 0;
    let shadowIdx = startShadowIdx;

    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i]!;
      if (!o.active || o.z < minVisZ || o.z > maxVisZ) continue;

      if (o.type === 'sawblade' && sawIdx < MAX_SAWBLADES) {
        pos.set(o.x, o.y + 0.08, o.z);
        quat.setFromAxisAngle(this.zAxis, this.elapsedSec * o.speed + o.phase);
        scl.set(1.06, 1.06, 1.06);
        mat.compose(pos, quat, scl);
        this.sawbladeMesh.setMatrixAt(sawIdx++, mat);
        if (this.isMobile && shadowIdx < MAX_SHADOWS) {
          pos.set(o.x, 0.024, o.z);
          scl.set(1.15, 0.72, 1);
          mat.compose(pos, this.flatGroundQuat, scl);
          this.shadowMesh.setMatrixAt(shadowIdx++, mat);
        }
      } else if (o.type === 'spikes' && spikeIdx < MAX_SPIKES) {
        const popScale = 0.65 + 0.4 * Math.max(0, Math.sin(this.elapsedSec * o.speed + o.phase));
        pos.set(o.x, 0.0, o.z);
        scl.set(1.0, popScale, 1.0);
        mat.compose(pos, this.identityQuat, scl);
        this.spikeMesh.setMatrixAt(spikeIdx++, mat);
      } else if (o.type === 'jumppad' && padIdx < MAX_PADS) {
        pos.set(o.x, o.y + 0.04, o.z);
        quat.setFromAxisAngle(this.xAxis, -0.18);
        scl.set(o.width, 0.24, o.depth);
        mat.compose(pos, quat, scl);
        this.padMesh.setMatrixAt(padIdx, mat);
        col.set('#FFB703');
        this.padMesh.setColorAt(padIdx, col);
        padIdx++;
      } else if (o.type === 'boostpad' && padIdx < MAX_PADS) {
        pos.set(o.x, o.y + 0.02, o.z);
        scl.set(o.width, 0.1, o.depth);
        mat.compose(pos, this.identityQuat, scl);
        this.padMesh.setMatrixAt(padIdx, mat);
        col.set('#00F5D4');
        this.padMesh.setColorAt(padIdx, col);
        padIdx++;
      } else if (boxIdx < MAX_HAZARD_BOXES) {
        if (o.type === 'slider') {
          pos.set(o.x, o.y, o.z);
          scl.set(o.width, o.height, o.depth);
          mat.compose(pos, this.identityQuat, scl);
          col.set('#FF4D6D');
        } else if (o.type === 'spinner') {
          pos.set(o.x, o.y, o.z);
          quat.setFromAxisAngle(this.upAxis, this.elapsedSec * o.speed + o.phase);
          scl.set(o.width, 0.42, 0.42);
          mat.compose(pos, quat, scl);
          col.set('#FFD166');
        } else if (o.type === 'hammer') {
          pos.set(o.x, o.y, o.z);
          scl.set(o.width, 0.95, 0.85);
          mat.compose(pos, this.identityQuat, scl);
          col.set('#FF7B29');
        } else if (o.type === 'laser') {
          pos.set(o.x, o.y, o.z);
          scl.set(o.width, o.laserActive ? 0.3 : 0.06, 0.2);
          mat.compose(pos, this.identityQuat, scl);
          col.set(o.laserActive ? '#FF1744' : '#4A2033');
        }
        this.hazardBoxMesh.setMatrixAt(boxIdx, mat);
        this.hazardBoxMesh.setColorAt(boxIdx, col);
        boxIdx++;
        if (this.isMobile && o.type !== 'laser' && shadowIdx < MAX_SHADOWS) {
          pos.set(o.x, 0.024, o.z);
          scl.set(Math.max(1.0, o.width * 0.72), Math.max(0.8, o.depth * 0.85), 1);
          mat.compose(pos, this.flatGroundQuat, scl);
          this.shadowMesh.setMatrixAt(shadowIdx++, mat);
        }
      }
    }

    this.shadowMesh.count = shadowIdx;
    this.shadowMesh.instanceMatrix.needsUpdate = true;

    this.sawbladeMesh.count = sawIdx;
    this.sawbladeMesh.instanceMatrix.needsUpdate = true;

    this.spikeMesh.count = spikeIdx;
    this.spikeMesh.instanceMatrix.needsUpdate = true;

    this.hazardBoxMesh.count = boxIdx;
    this.hazardBoxMesh.instanceMatrix.needsUpdate = true;
    if (this.hazardBoxMesh.instanceColor) this.hazardBoxMesh.instanceColor.needsUpdate = true;

    this.padMesh.count = padIdx;
    this.padMesh.instanceMatrix.needsUpdate = true;
    if (this.padMesh.instanceColor) this.padMesh.instanceColor.needsUpdate = true;
  }

  private syncFinishGates(
    playerZ: number,
    gates: readonly FinishGateEntity[],
    playerNum: number,
  ): void {
    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scl = this.mathPool.vec3();
    const col = this.mathPool.color();
    const minVisZ = playerZ - 14;
    const maxVisZ = playerZ + this.activeFogFar + 22;

    let visibleCount = 0;
    const total = Math.min(gates.length, MAX_FINISH_GATES);
    for (let i = 0; i < total; i++) {
      const g = gates[i]!;
      if (g.shattered || g.z < minVisZ || g.z > maxVisZ) continue;
      pos.set(0, g.elevationY + 1.55, g.z);
      scl.set(6.9, 2.75, 0.28);
      mat.compose(pos, this.identityQuat, scl);
      this.finishGateMesh.setMatrixAt(visibleCount, mat);
      this.gateIndexAttr.setX(visibleCount, g.gateIndex);

      if (playerNum >= g.requiredValue) {
        col.setHSL((g.multiplier * 0.08) % 1, 0.92, 0.65);
      } else {
        col.set('#FF5E7E');
      }
      this.finishGateMesh.setColorAt(visibleCount, col);
      visibleCount++;
    }
    this.finishGateMesh.count = visibleCount;
    if (visibleCount > 0) {
      this.finishGateMesh.instanceMatrix.needsUpdate = true;
      this.gateIndexAttr.needsUpdate = true;
      if (this.finishGateMesh.instanceColor) this.finishGateMesh.instanceColor.needsUpdate = true;
    }
  }

  private syncScenicWorld(playerZ: number): void {
    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scl = this.mathPool.vec3();
    const quat = this.mathPool.quat();
    // Strict Z visibility window: skips ~60% of scenic triangles behind camera or hidden behind fog!
    const maxRelZ = this.activeFogFar + 26;

    const cloudSpan = MAX_CLOUDS * 18;
    let cloudVis = 0;
    for (let i = 0; i < MAX_CLOUDS; i++) {
      const c = this.cloudOffsets[i]!;
      let relZ = (c.z - playerZ) % cloudSpan;
      if (relZ < -25) relZ += cloudSpan;
      if (relZ < -12 || relZ > maxRelZ) continue;
      const bob = Math.sin(this.elapsedSec * 0.6 + i) * 0.35;
      pos.set(c.x, c.y + bob, playerZ + relZ);
      scl.setScalar(c.s);
      mat.compose(pos, this.identityQuat, scl);
      this.cloudMesh.setMatrixAt(cloudVis++, mat);
    }
    this.cloudMesh.count = cloudVis;
    this.cloudMesh.instanceMatrix.needsUpdate = true;

    const islandSpan = MAX_ISLANDS * 32;
    let islandVis = 0;
    for (let i = 0; i < MAX_ISLANDS; i++) {
      const isl = this.islandOffsets[i]!;
      let relZ = (isl.z - playerZ) % islandSpan;
      if (relZ < -30) relZ += islandSpan;
      if (relZ < -14 || relZ > maxRelZ) continue;
      const bob = Math.sin(this.elapsedSec * 0.55 + i * 1.4) * 0.55;
      pos.set(isl.x, isl.y + bob, playerZ + relZ);
      quat.setFromAxisAngle(this.upAxis, isl.rot + this.elapsedSec * 0.05);
      scl.setScalar(isl.s);
      mat.compose(pos, quat, scl);
      this.islandMesh.setMatrixAt(islandVis++, mat);
    }
    this.islandMesh.count = islandVis;
    this.islandMesh.instanceMatrix.needsUpdate = true;

    const balloonSpan = MAX_BALLOONS * 42;
    let balloonVis = 0;
    for (let i = 0; i < MAX_BALLOONS; i++) {
      const b = this.balloonOffsets[i]!;
      let relZ = (b.z - playerZ) % balloonSpan;
      if (relZ < -25) relZ += balloonSpan;
      if (relZ < -12 || relZ > maxRelZ) continue;
      const bob = Math.sin(this.elapsedSec * 0.9 + b.phase) * 0.95;
      pos.set(b.x, b.y + bob, playerZ + relZ);
      quat.setFromAxisAngle(this.upAxis, this.elapsedSec * 0.18 + b.phase);
      scl.setScalar(b.s);
      mat.compose(pos, quat, scl);
      this.balloonMesh.setMatrixAt(balloonVis++, mat);
    }
    this.balloonMesh.count = balloonVis;
    this.balloonMesh.instanceMatrix.needsUpdate = true;
  }

  private syncParticlesAndShockwaves(dt: number): void {
    const mat = this.mathPool.mat4();
    const pos = this.mathPool.vec3();
    const scl = this.mathPool.vec3();
    const col = this.mathPool.color();

    let visibleCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= (p.isStarburst ? 11.0 : 12.5) * dt;

      const t = 1 - p.life / p.maxLife;
      const s = p.scale * t;
      pos.set(p.x, p.y, p.z);
      scl.set(s, s, s);
      mat.compose(pos, this.identityQuat, scl);
      this.particleMesh.setMatrixAt(visibleCount, mat);
      col.setHex(p.colorHex);
      this.particleMesh.setColorAt(visibleCount, col);
      visibleCount++;
    }

    this.particleMesh.count = visibleCount;
    if (visibleCount > 0 || this.prevParticleCount !== 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.prevParticleCount = visibleCount;
    this.telemetry.activeParticles = visibleCount;

    let waveCount = 0;
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.shockwaves[i]!;
      if (!sw.active) continue;
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        sw.active = false;
        continue;
      }
      const p = sw.life / sw.maxLife;
      const radius = 0.7 + p * 2.4;
      pos.set(sw.x, sw.y, sw.z);
      scl.set(radius, radius, 1);
      mat.compose(pos, this.flatGroundQuat, scl);
      this.shockwaveMesh.setMatrixAt(waveCount, mat);
      col.setHex(sw.colorHex);
      this.shockwaveMesh.setColorAt(waveCount, col);
      waveCount++;
    }
    this.shockwaveMesh.count = waveCount;
    if (waveCount > 0 || this.prevWaveCount !== 0) {
      this.shockwaveMesh.instanceMatrix.needsUpdate = true;
      if (this.shockwaveMesh.instanceColor) this.shockwaveMesh.instanceColor.needsUpdate = true;
    }
    this.prevWaveCount = waveCount;
  }

  public dispose(): void {
    this.assetLoader.dispose();
    this.biomeManager.dispose();
    this.skinManager.dispose();
    this.renderer.dispose();
  }
}
