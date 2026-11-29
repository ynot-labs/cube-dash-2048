import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BiomeId, BiomeVisualSpec } from '../config/GameConfigTypes.js';
import { BIOME_CONFIGS } from '../config/SkinConfig.js';

/**
 * Manages the 4 official Biomes:
 * CandleKingdom, CeramicPalace, NordicWood, NeonJelly.
 * Provides:
 * - Studio RoomEnvironment IBL (`PMREMGenerator`) for glossy Nintendo Jelly / Ceramic Glaze reflections
 * - Player-tracking Directional PCFSoftShadowMap for real-time crisp shadows on the skyway
 * - Sun-halo atmospheric skybox + far-end streaming fog curtain (74m ~ 90m)
 */
export class BiomeManager {
  private currentBiomeId: BiomeId = 'CandleKingdom';
  private readonly skyTextureCache = new Map<BiomeId, THREE.CanvasTexture>();

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunTarget: THREE.Object3D;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly realtimeShadowsEnabled: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  constructor(
    scene: THREE.Scene,
    renderer?: THREE.WebGLRenderer,
    enableRealtimeShadows = true,
  ) {
    this.realtimeShadowsEnabled = enableRealtimeShadows;
    this.hemiLight = new THREE.HemisphereLight('#FFFDF5', '#9BD4FF', 1.05);
    this.hemiLight.position.set(0, 48, 0);
    scene.add(this.hemiLight);

    this.sunTarget = new THREE.Object3D();
    scene.add(this.sunTarget);

    this.sunLight = new THREE.DirectionalLight('#FFF7E0', 1.75);
    this.sunLight.position.set(16, 34, -14);
    this.sunLight.target = this.sunTarget;
    this.sunLight.castShadow = enableRealtimeShadows;
    if (enableRealtimeShadows) {
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      this.sunLight.shadow.camera.near = 6;
      this.sunLight.shadow.camera.far = 85;
      this.sunLight.shadow.camera.left = -14;
      this.sunLight.shadow.camera.right = 14;
      this.sunLight.shadow.camera.top = 28;
      this.sunLight.shadow.camera.bottom = -14;
      this.sunLight.shadow.bias = -0.0008;
    }
    scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight('#B8E4FF', 0.58);
    this.rimLight.position.set(-20, 18, 28);
    scene.add(this.rimLight);

    this.fog = new THREE.Fog('#CBEFFF', 50, 74);
    scene.fog = this.fog;

    if (renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = this.envRenderTarget.texture;
      scene.environmentIntensity = 0.78;
      roomEnv.dispose();
      pmrem.dispose();
    }
  }

  /** Keeps the crisp shadow frustum tightly centered around the player cube along Z. */
  public updateShadowFocus(playerZ: number): void {
    if (!this.realtimeShadowsEnabled) return;
    const focusZ = playerZ + 10;
    this.sunTarget.position.set(0, 0, focusZ);
    this.sunLight.position.set(16, 34, focusZ - 16);
  }

  public getCurrentBiome(): BiomeVisualSpec {
    return BIOME_CONFIGS[this.currentBiomeId];
  }

  public applyBiome(scene: THREE.Scene, biomeId: BiomeId, streamDistance: number): BiomeVisualSpec {
    this.currentBiomeId = biomeId;
    const spec = BIOME_CONFIGS[biomeId];

    scene.background = this.getOrCreateSkyTexture(biomeId);
    scene.environmentIntensity = biomeId === 'NeonJelly' ? 0.58 : 0.82;

    const clampedDist = Math.min(90, Math.max(74, streamDistance));
    this.fog.color.set(spec.fogHex);
    this.fog.near = clampedDist - 26;
    this.fog.far = clampedDist - 1;
    scene.fog = this.fog;

    this.hemiLight.color.set(spec.hemiSkyHex);
    this.hemiLight.groundColor.set(spec.hemiGroundHex);
    this.sunLight.color.set(spec.sunHex);
    this.sunLight.intensity = spec.sunIntensity * 1.15;
    this.rimLight.color.set(spec.guardrailGlowHex);
    this.rimLight.intensity = biomeId === 'NeonJelly' ? 0.9 : 0.52;

    return spec;
  }

  private getOrCreateSkyTexture(biomeId: BiomeId): THREE.CanvasTexture {
    const cached = this.skyTextureCache.get(biomeId);
    if (cached) return cached;

    const spec = BIOME_CONFIGS[biomeId];
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, spec.skyTopHex);
    grad.addColorStop(0.56, spec.skyBottomHex);
    grad.addColorStop(0.84, spec.fogHex);
    grad.addColorStop(1, spec.fogHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    const sunX = 256;
    const sunY = biomeId === 'CeramicPalace' ? 235 : 150;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 220);
    if (biomeId === 'NeonJelly') {
      halo.addColorStop(0, 'rgba(0, 245, 212, 0.55)');
      halo.addColorStop(0.35, 'rgba(155, 81, 224, 0.24)');
      halo.addColorStop(1, 'rgba(37, 29, 82, 0)');
    } else {
      halo.addColorStop(0, 'rgba(255, 252, 232, 0.94)');
      halo.addColorStop(0.24, 'rgba(255, 242, 198, 0.44)');
      halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 512, 512);

    if (biomeId === 'NeonJelly') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      for (let i = 0; i < 65; i++) {
        const sx = (i * 97) % 512;
        const sy = (i * 53) % 270;
        const r = i % 4 === 0 ? 2.2 : 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      for (let i = 0; i < 12; i++) {
        const cx = ((i * 67) % 520) - 20;
        const cy = 318 + (i % 3) * 18;
        ctx.beginPath();
        ctx.arc(cx, cy, 48 + (i % 3) * 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.skyTextureCache.set(biomeId, tex);
    return tex;
  }

  public dispose(): void {
    for (const tex of this.skyTextureCache.values()) {
      tex.dispose();
    }
    this.skyTextureCache.clear();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }
}
