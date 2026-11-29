import * as THREE from 'three';
import { SkinId, SkinMaterialSpec } from '../config/GameConfigTypes.js';
import { CUBE_TIERS, formatCubeNumber } from '../config/LevelConfig.js';
import { SKIN_CONFIGS } from '../config/SkinConfig.js';
import { FinishGateEntity } from '../engine/DynamicTrackStreamer.js';

export const ATLAS_GRID_COLS = 5;
export const ATLAS_GRID_ROWS = 5;

export const GATE_ATLAS_COLS = 4;
export const GATE_ATLAS_ROWS = 3;

export interface WorldTexturePack {
  readonly trackTexture: THREE.CanvasTexture;
  readonly guardrailTexture: THREE.CanvasTexture;
  readonly hazardStripeTexture: THREE.CanvasTexture;
  readonly padChevronTexture: THREE.CanvasTexture;
  readonly contactShadowTexture: THREE.CanvasTexture;
}

/**
 * Manages the 4 tactile Cube Skins (Nintendo Jelly, Ceramic Glaze, Nordic Wood, Neon Cyber),
 * builds the high-DPI 5x5 Numeral Atlas, procedural world textures, AND dynamic per-stage
 * Finish Gate Atlas displaying BOTH the exact multiplier (`×2`~`×25`) and exact required cube
 * value (`≥ 16` ~ `≥ 16M`) clearly on every gate!
 */
export class SkinShaderManager {
  private currentSkinId: SkinId = 'nintendo_jelly';
  private readonly atlasCache = new Map<SkinId, THREE.CanvasTexture>();
  private worldTextures: WorldTexturePack | null = null;
  private instancedMaterial: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null = null;
  private playerMaterial: THREE.MeshPhysicalMaterial | null = null;
  private finishGateMaterial: THREE.MeshPhysicalMaterial | null = null;
  private finishGateAtlasTex: THREE.CanvasTexture | null = null;

  private playerUniforms: {
    uAtlasIndex: { value: number };
    uHitFlash: { value: number };
    uRimStrength: { value: number };
  } = {
    uAtlasIndex: { value: 0 },
    uHitFlash: { value: 0 },
    uRimStrength: { value: 0.24 },
  };
  private instancedUniforms: {
    uRimStrength: { value: number };
  } = {
    uRimStrength: { value: 0.24 },
  };

  public getCurrentSkinId(): SkinId {
    return this.currentSkinId;
  }

  public getCurrentSkinSpec(): SkinMaterialSpec {
    return SKIN_CONFIGS[this.currentSkinId];
  }

  public getWorldTextures(): WorldTexturePack {
    if (this.worldTextures) return this.worldTextures;
    this.worldTextures = {
      trackTexture: this.createTrackLaneTexture(),
      guardrailTexture: this.createGuardrailStripeTexture(),
      hazardStripeTexture: this.createHazardStripeTexture(),
      padChevronTexture: this.createPadChevronTexture(),
      contactShadowTexture: this.createContactShadowTexture(),
    };
    return this.worldTextures;
  }

  /**
   * Builds/updates the dynamic 4x3 Finish Gate Atlas for the current stage so every single
   * gate displays its exact Multiplier (e.g. `×5`) AND exact Required Cube Value (e.g. `NEED 128`).
   */
  public getFinishGateMaterial(): THREE.MeshPhysicalMaterial {
    if (this.finishGateMaterial) return this.finishGateMaterial;

    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 768;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.finishGateAtlasTex = tex;

    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#FFFFFF'),
      emissiveIntensity: 0.22,
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.84,
      clearcoat: 1.0,
    });

    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aGateIndex;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          float gCol = mod(floor(aGateIndex + 0.5), ${GATE_ATLAS_COLS.toFixed(1)});
          float gRow = floor((aGateIndex + 0.5) / ${GATE_ATLAS_COLS.toFixed(1)});
          #ifdef USE_MAP
            vMapUv = vec2(
              (vMapUv.x + gCol) / ${GATE_ATLAS_COLS.toFixed(1)},
              (vMapUv.y + (${(GATE_ATLAS_ROWS - 1).toFixed(1)} - gRow)) / ${GATE_ATLAS_ROWS.toFixed(1)}
            );
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = vMapUv;
          #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'playgod-finish-gate-atlas-v1';

    this.finishGateMaterial = mat;
    return mat;
  }

  public updateFinishGateAtlas(gates: readonly FinishGateEntity[]): void {
    if (!this.finishGateAtlasTex) {
      this.getFinishGateMaterial();
    }
    const tex = this.finishGateAtlasTex!;
    const canvas = tex.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const cellW = canvas.width / GATE_ATLAS_COLS; // 256
    const cellH = canvas.height / GATE_ATLAS_ROWS; // 256

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const count = Math.min(gates.length, GATE_ATLAS_COLS * GATE_ATLAS_ROWS);
    for (let i = 0; i < count; i++) {
      const g = gates[i]!;
      const col = i % GATE_ATLAS_COLS;
      const row = Math.floor(i / GATE_ATLAS_COLS);
      const x0 = col * cellW;
      const y0 = row * cellH;

      // Translucent glossy jelly panel background
      const grad = ctx.createLinearGradient(x0, y0, x0, y0 + cellH);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.92)');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, cellW, cellH);

      // Thick glossy white bevel frame
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 14;
      ctx.strokeRect(x0 + 10, y0 + 10, cellW - 20, cellH - 20);

      // Giant Multiplier Badge (`×2`, `×5`, `×10`, `×25`) — proportioned cleanly for 2:1 wide gate!
      ctx.font = '900 112px "Nunito", "Fredoka", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#141D42';
      ctx.strokeText(`×${g.multiplier}`, x0 + cellW * 0.5, y0 + cellH * 0.37);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`×${g.multiplier}`, x0 + cellW * 0.5, y0 + cellH * 0.37);

      // High-contrast Requirement Pill (`≥ 128`)
      const reqText = `≥ ${formatCubeNumber(g.requiredValue)}`;
      const pillW = 280;
      const pillX = x0 + (cellW - pillW) * 0.5;
      ctx.fillStyle = '#141D42';
      this.fillRoundedRect(ctx, pillX, y0 + cellH * 0.64, pillW, 64, 32);
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 6;
      this.strokeRoundedRect(ctx, pillX, y0 + cellH * 0.64, pillW, 64, 32);

      ctx.font = '900 40px "Nunito", "Fredoka", system-ui, sans-serif';
      ctx.fillStyle = '#FFD166';
      ctx.fillText(reqText, x0 + cellW * 0.5, y0 + cellH * 0.64 + 34);
    }

    tex.needsUpdate = true;
  }

  public getInstancedCubeMaterial(isMobile = false): THREE.MeshStandardMaterial {
    if (this.instancedMaterial) return this.instancedMaterial;
    const spec = SKIN_CONFIGS[this.currentSkinId];
    const atlas = this.getOrCreateAtlas(this.currentSkinId);

    // On mobile, track cubes use MeshStandardMaterial (retains FULL Studio IBL reflection, glossy atlas highlights & rim glow
    // while avoiding the expensive 2nd-lobe Clearcoat fragment pass); Hero player cube ALWAYS keeps full MeshPhysicalMaterial!
    const mat = isMobile
      ? new THREE.MeshStandardMaterial({
          map: atlas,
          roughness: Math.max(0.14, spec.roughness * 0.9),
          metalness: spec.metalness,
          envMapIntensity: 1.32,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: spec.emissiveIntensity + 0.03,
          emissiveMap: atlas,
        })
      : new THREE.MeshPhysicalMaterial({
          map: atlas,
          roughness: spec.roughness,
          metalness: spec.metalness,
          clearcoat: spec.clearcoat,
          clearcoatRoughness: spec.clearcoatRoughness,
          envMapIntensity: 1.25,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: spec.emissiveIntensity,
          emissiveMap: atlas,
        });

    const uniformsRef = this.instancedUniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimStrength = uniformsRef.uRimStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aAtlasIndex;
          attribute float aHitFlash;
          varying float vAtlasIndex;
          varying float vHitFlash;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vAtlasIndex = aAtlasIndex;
          vHitFlash = aHitFlash;
          float col = mod(floor(aAtlasIndex + 0.5), ${ATLAS_GRID_COLS.toFixed(1)});
          float row = floor((aAtlasIndex + 0.5) / ${ATLAS_GRID_COLS.toFixed(1)});
          #ifdef USE_MAP
            vMapUv = vec2(
              (vMapUv.x + col) / ${ATLAS_GRID_COLS.toFixed(1)},
              (vMapUv.y + (${(ATLAS_GRID_ROWS - 1).toFixed(1)} - row)) / ${ATLAS_GRID_ROWS.toFixed(1)}
            );
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = vMapUv;
          #endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uRimStrength;
          varying float vAtlasIndex;
          varying float vHitFlash;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `float rim = pow(1.0 - clamp(abs(dot(normalize(vNormal), vec3(0.0, 0.25, 0.96))), 0.0, 1.0), 2.3);
          gl_FragColor.rgb += vec3(0.98, 0.99, 1.0) * rim * uRimStrength;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 1.0, 1.0), clamp(vHitFlash, 0.0, 1.0));
          #include <dithering_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'playgod-instanced-cube-v2';

    this.instancedMaterial = mat;
    return mat;
  }

  public getPlayerCubeMaterial(): THREE.MeshPhysicalMaterial {
    if (this.playerMaterial) return this.playerMaterial;
    const spec = SKIN_CONFIGS[this.currentSkinId];
    const atlas = this.getOrCreateAtlas(this.currentSkinId);

    const mat = new THREE.MeshPhysicalMaterial({
      map: atlas,
      roughness: spec.roughness * 0.85,
      metalness: spec.metalness,
      clearcoat: Math.min(1, spec.clearcoat + 0.14),
      clearcoatRoughness: spec.clearcoatRoughness * 0.8,
      envMapIntensity: 1.45,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: spec.emissiveIntensity + 0.07,
      emissiveMap: atlas,
    });

    const uniformsRef = this.playerUniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uAtlasIndex = uniformsRef.uAtlasIndex;
      shader.uniforms.uHitFlash = uniformsRef.uHitFlash;
      shader.uniforms.uRimStrength = uniformsRef.uRimStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uAtlasIndex;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          float col = mod(floor(uAtlasIndex + 0.5), ${ATLAS_GRID_COLS.toFixed(1)});
          float row = floor((uAtlasIndex + 0.5) / ${ATLAS_GRID_COLS.toFixed(1)});
          #ifdef USE_MAP
            vMapUv = vec2(
              (vMapUv.x + col) / ${ATLAS_GRID_COLS.toFixed(1)},
              (vMapUv.y + (${(ATLAS_GRID_ROWS - 1).toFixed(1)} - row)) / ${ATLAS_GRID_ROWS.toFixed(1)}
            );
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = vMapUv;
          #endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uHitFlash;
          uniform float uRimStrength;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `float rim = pow(1.0 - clamp(abs(dot(normalize(vNormal), vec3(0.0, 0.25, 0.96))), 0.0, 1.0), 2.0);
          gl_FragColor.rgb += vec3(1.0, 0.99, 0.96) * rim * (uRimStrength + 0.2);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 1.0, 1.0), clamp(uHitFlash, 0.0, 1.0));
          #include <dithering_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'playgod-player-cube-v2';

    this.playerMaterial = mat;
    return mat;
  }

  public setPlayerVisualState(tierIndex: number, hitFlash: number): void {
    this.playerUniforms.uAtlasIndex.value = tierIndex;
    this.playerUniforms.uHitFlash.value = hitFlash;
  }

  public applySkin(skinId: SkinId): void {
    this.currentSkinId = skinId;
    const spec = SKIN_CONFIGS[skinId];
    const atlas = this.getOrCreateAtlas(skinId);

    this.instancedUniforms.uRimStrength.value = spec.rimGlowStrength + 0.1;
    this.playerUniforms.uRimStrength.value = spec.rimGlowStrength + 0.14;

    for (const mat of [this.instancedMaterial, this.playerMaterial]) {
      if (!mat) continue;
      mat.map = atlas;
      mat.emissiveMap = atlas;
      mat.roughness = mat === this.playerMaterial ? spec.roughness * 0.85 : spec.roughness;
      mat.metalness = spec.metalness;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        mat.clearcoat = spec.clearcoat;
        mat.clearcoatRoughness = spec.clearcoatRoughness;
      }
      mat.emissiveIntensity =
        mat === this.playerMaterial ? spec.emissiveIntensity + 0.07 : spec.emissiveIntensity;
      mat.needsUpdate = true;
    }
  }

  private getOrCreateAtlas(skinId: SkinId): THREE.CanvasTexture {
    const existing = this.atlasCache.get(skinId);
    if (existing) return existing;

    const spec = SKIN_CONFIGS[skinId];
    const cellSize = 256;
    const width = cellSize * ATLAS_GRID_COLS;
    const height = cellSize * ATLAS_GRID_ROWS;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    for (let idx = 0; idx < CUBE_TIERS.length; idx++) {
      const tier = CUBE_TIERS[idx]!;
      const col = idx % ATLAS_GRID_COLS;
      const row = Math.floor(idx / ATLAS_GRID_COLS);
      const x0 = col * cellSize;
      const y0 = row * cellSize;

      if (skinId === 'neon_cyber') {
        const grad = ctx.createRadialGradient(
          x0 + cellSize * 0.5,
          y0 + cellSize * 0.45,
          16,
          x0 + cellSize * 0.5,
          y0 + cellSize * 0.5,
          cellSize * 0.65,
        );
        grad.addColorStop(0, '#222248');
        grad.addColorStop(0.74, '#13132C');
        grad.addColorStop(1, tier.hexColor);
        ctx.fillStyle = grad;
        ctx.fillRect(x0, y0, cellSize, cellSize);

        ctx.strokeStyle = tier.hexColor;
        ctx.lineWidth = 18;
        this.strokeRoundedRect(ctx, x0 + 20, y0 + 20, cellSize - 40, cellSize - 40, 28);
      } else if (skinId === 'royal_gold') {
        // 24K Royal Gold Filigree Frame + Rich Tier-Colored Crown Jewel Enamel Center!
        // Ensures instant peripheral distinction between every number tier while screaming luxury 24K gold.
        const goldFrame = ctx.createLinearGradient(x0, y0, x0 + cellSize, y0 + cellSize);
        goldFrame.addColorStop(0, '#FFF8C4');
        goldFrame.addColorStop(0.28, '#FFD447');
        goldFrame.addColorStop(0.65, '#E09100');
        goldFrame.addColorStop(1, '#995400');
        ctx.fillStyle = goldFrame;
        ctx.fillRect(x0, y0, cellSize, cellSize);

        // Large vivid tier-specific royal gemstone enamel panel (~76% of face area)
        const inset = 28;
        const jewelGrad = ctx.createRadialGradient(
          x0 + cellSize * 0.42,
          y0 + cellSize * 0.34,
          14,
          x0 + cellSize * 0.5,
          y0 + cellSize * 0.52,
          cellSize * 0.52,
        );
        jewelGrad.addColorStop(0, this.lightenHex(tier.hexColor, 0.32));
        jewelGrad.addColorStop(0.55, tier.hexColor);
        jewelGrad.addColorStop(1, this.darkenHex(tier.hexColor, 0.38));
        ctx.fillStyle = jewelGrad;
        this.fillRoundedRect(
          ctx,
          x0 + inset,
          y0 + inset,
          cellSize - inset * 2,
          cellSize - inset * 2,
          26,
        );

        // Diagonal golden enamel gloss sheen across the jewel face
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 + inset, y0 + inset, cellSize - inset * 2, cellSize - inset * 2);
        ctx.clip();
        ctx.fillStyle = 'rgba(255, 248, 200, 0.22)';
        ctx.beginPath();
        ctx.moveTo(x0, y0 + 20);
        ctx.lineTo(x0 + cellSize * 0.62, y0);
        ctx.lineTo(x0 + cellSize * 0.25, y0 + cellSize);
        ctx.lineTo(x0, y0 + cellSize * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Sculpted double 24K gold bezel & diamond corner rivets
        ctx.strokeStyle = '#FFF5B8';
        ctx.lineWidth = 7;
        this.strokeRoundedRect(
          ctx,
          x0 + inset,
          y0 + inset,
          cellSize - inset * 2,
          cellSize - inset * 2,
          26,
        );
        ctx.strokeStyle = '#7A4200';
        ctx.lineWidth = 3;
        this.strokeRoundedRect(
          ctx,
          x0 + inset - 5,
          y0 + inset - 5,
          cellSize - (inset - 5) * 2,
          cellSize - (inset - 5) * 2,
          30,
        );

        // 4 royal corner gold-white diamond glints
        ctx.fillStyle = '#FFFFFF';
        for (const [sx, sy] of [
          [x0 + 22, y0 + 22],
          [x0 + cellSize - 22, y0 + 22],
          [x0 + 22, y0 + cellSize - 22],
          [x0 + cellSize - 22, y0 + cellSize - 22],
        ]) {
          ctx.beginPath();
          ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (skinId === 'cosmic_prism') {
        // Deep Iridescent Galaxy Nebula + Prismatic Rainbow Rim
        const grad = ctx.createLinearGradient(x0, y0, x0 + cellSize, y0 + cellSize);
        grad.addColorStop(0, '#190B3D');
        grad.addColorStop(0.45, '#3A1478');
        grad.addColorStop(0.78, '#0E3B68');
        grad.addColorStop(1, '#120829');
        ctx.fillStyle = grad;
        ctx.fillRect(x0, y0, cellSize, cellSize);

        // Twinkling starfield flecks
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        for (let st = 0; st < 16; st++) {
          const sx = x0 + 26 + ((st * 53 + idx * 17) % (cellSize - 52));
          const sy = y0 + 26 + ((st * 37 + idx * 29) % (cellSize - 52));
          ctx.beginPath();
          ctx.arc(sx, sy, st % 3 === 0 ? 3.2 : 1.6, 0, Math.PI * 2);
          ctx.fill();
        }

        // Prismatic holographic rainbow + tier bevel frame
        const rimGrad = ctx.createLinearGradient(x0, y0, x0 + cellSize, y0 + cellSize);
        rimGrad.addColorStop(0, '#FF4D94');
        rimGrad.addColorStop(0.35, '#FFD166');
        rimGrad.addColorStop(0.7, '#00F5FF');
        rimGrad.addColorStop(1, tier.hexColor);
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 18;
        this.strokeRoundedRect(ctx, x0 + 18, y0 + 18, cellSize - 36, cellSize - 36, 28);
      } else {
        const grad = ctx.createLinearGradient(x0, y0, x0, y0 + cellSize);
        grad.addColorStop(0, this.lightenHex(tier.hexColor, skinId === 'ceramic_glaze' ? 0.32 : 0.22));
        grad.addColorStop(0.48, tier.hexColor);
        grad.addColorStop(1, this.darkenHex(tier.hexColor, 0.22));
        ctx.fillStyle = grad;
        ctx.fillRect(x0, y0, cellSize, cellSize);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = 10;
        this.strokeRoundedRect(ctx, x0 + 18, y0 + 18, cellSize - 36, cellSize - 36, 30);
      }

      if (skinId === 'nintendo_jelly') {
        ctx.fillStyle = 'rgba(255,255,255,0.36)';
        ctx.beginPath();
        ctx.ellipse(x0 + cellSize * 0.48, y0 + 42, cellSize * 0.3, 17, -0.06, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.48)';
        ctx.beginPath();
        ctx.ellipse(x0 + cellSize * 0.22, y0 + 50, 12, 8, -0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (skinId === 'ceramic_glaze') {
        ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        ctx.lineWidth = 8;
        this.strokeRoundedRect(ctx, x0 + 26, y0 + 26, cellSize - 52, cellSize - 52, 24);
      } else if (skinId === 'nordic_wood') {
        ctx.strokeStyle = `rgba(74, 46, 20, ${spec.woodGrainStrength * 0.55})`;
        ctx.lineWidth = 3.5;
        for (let g = 14; g < cellSize; g += 14) {
          ctx.beginPath();
          ctx.moveTo(x0, y0 + g);
          ctx.bezierCurveTo(
            x0 + cellSize * 0.33,
            y0 + g + Math.sin(g) * 5,
            x0 + cellSize * 0.66,
            y0 + g - Math.cos(g) * 5,
            x0 + cellSize,
            y0 + g,
          );
          ctx.stroke();
        }
      }

      const label = tier.label;
      const fontSize =
        label.length <= 1 ? 132 : label.length === 2 ? 110 : label.length === 3 ? 86 : 68;
      ctx.font = `900 ${fontSize}px "Nunito", "Fredoka", "PingFang SC", system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const cx = x0 + cellSize * 0.5;
      const cy = y0 + cellSize * 0.54;

      ctx.lineJoin = 'round';
      ctx.lineWidth = 16;
      ctx.strokeStyle =
        skinId === 'neon_cyber' || skinId === 'cosmic_prism'
          ? tier.hexColor
          : skinId === 'royal_gold'
            ? '#3A1C00'
            : 'rgba(18, 22, 42, 0.44)';
      ctx.strokeText(label, cx, cy + 5);

      ctx.fillStyle =
        skinId === 'neon_cyber' || skinId === 'cosmic_prism' || skinId === 'royal_gold'
          ? '#FFFFFF'
          : tier.textHexColor;
      ctx.fillText(label, cx, cy);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    this.atlasCache.set(skinId, texture);
    return texture;
  }

  private createTrackLaneTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = 'rgba(20, 40, 90, 0.048)';
    ctx.fillRect(170, 0, 172, 512);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let y = 80; y < 512; y += 220) {
      ctx.beginPath();
      ctx.moveTo(206, y + 34);
      ctx.lineTo(256, y);
      ctx.lineTo(306, y + 34);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (let y = 24; y < 512; y += 96) {
      ctx.fillRect(164, y, 10, 52);
      ctx.fillRect(338, y, 10, 52);
    }

    ctx.fillStyle = 'rgba(25, 38, 74, 0.14)';
    ctx.fillRect(0, 0, 26, 512);
    ctx.fillRect(486, 0, 26, 512);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(26, 0, 8, 512);
    ctx.fillRect(478, 0, 8, 512);
    ctx.fillStyle = 'rgba(30, 48, 92, 0.08)';
    ctx.fillRect(0, 0, 512, 6);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  private createGuardrailStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 256, 128);
    for (let x = -128; x < 384; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? '#FFFFFF' : '#DDE6F2';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x + 64, 128);
      ctx.lineTo(x + 32, 128);
      ctx.closePath();
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }

  private createHazardStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = '#22283A';
    for (let i = -256; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 28, 0);
      ctx.lineTo(i + 156, 256);
      ctx.lineTo(i + 128, 256);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(0, 114, 256, 28);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createPadChevronTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // High-contrast deep navy pad base with glowing side rails so arrows POP off the track!
    ctx.fillStyle = '#162447';
    ctx.fillRect(0, 0, 256, 256);

    // Side glowing strips
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(10, 0, 14, 256);
    ctx.fillRect(232, 0, 14, 256);

    // 3 bold forward-pointing chevrons (on BoxGeometry +Y face, canvas +Y maps to +Z FORWARD!)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const cy of [46, 128, 210]) {
      // Soft outer glow stroke
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 38;
      ctx.beginPath();
      ctx.moveTo(56, cy - 26);
      ctx.lineTo(128, cy + 22);
      ctx.lineTo(200, cy - 26);
      ctx.stroke();

      // Crisp bright inner arrow
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(56, cy - 26);
      ctx.lineTo(128, cy + 22);
      ctx.lineTo(200, cy - 26);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(18, 28, 56, 0.56)');
    grad.addColorStop(0.55, 'rgba(18, 28, 56, 0.28)');
    grad.addColorStop(1, 'rgba(18, 28, 56, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  private fillRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }

  private strokeRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.stroke();
  }

  private lightenHex(hex: string, amount: number): string {
    const c = new THREE.Color(hex);
    c.lerp(new THREE.Color('#FFFFFF'), amount);
    return `#${c.getHexString()}`;
  }

  private darkenHex(hex: string, amount: number): string {
    const c = new THREE.Color(hex);
    c.lerp(new THREE.Color('#000000'), amount);
    return `#${c.getHexString()}`;
  }

  public dispose(): void {
    for (const tex of this.atlasCache.values()) {
      tex.dispose();
    }
    this.atlasCache.clear();
    if (this.worldTextures) {
      this.worldTextures.trackTexture.dispose();
      this.worldTextures.guardrailTexture.dispose();
      this.worldTextures.hazardStripeTexture.dispose();
      this.worldTextures.padChevronTexture.dispose();
      this.worldTextures.contactShadowTexture.dispose();
      this.worldTextures = null;
    }
    this.finishGateAtlasTex?.dispose();
    this.finishGateMaterial?.dispose();
    this.instancedMaterial?.dispose();
    this.playerMaterial?.dispose();
    this.finishGateAtlasTex = null;
    this.finishGateMaterial = null;
    this.instancedMaterial = null;
    this.playerMaterial = null;
  }
}
