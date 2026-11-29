import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ProceduralGeometryPack {
  readonly cubeGeometry: THREE.BufferGeometry;
  readonly trackCubeGeometry: THREE.BufferGeometry;
  readonly trackTileGeometry: THREE.BufferGeometry;
  readonly sawbladeGeometry: THREE.BufferGeometry;
  readonly spikeClusterGeometry: THREE.BufferGeometry;
  readonly archGeometry: THREE.BufferGeometry;
  readonly cloudGeometry: THREE.BufferGeometry;
  readonly islandGeometry: THREE.BufferGeometry;
  readonly balloonGeometry: THREE.BufferGeometry;
  readonly boxGeometry: THREE.BufferGeometry;
  readonly roundedBlockGeometry: THREE.BufferGeometry;
  readonly sphereGeometry: THREE.BufferGeometry;
  readonly ringGeometry: THREE.BufferGeometry;
  readonly shadowDiscGeometry: THREE.BufferGeometry;
  readonly finishGateGeometry: THREE.BufferGeometry;
}

function withVertexColor(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const count = nonIndexed.attributes.position!.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!nonIndexed.attributes.uv) {
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIndexed;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge procedural geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * GLTF/Draco AssetLoader + Sculpted Nintendo / Fall Guys Stylized 3D Models
 * faithfully matching our Splash Key Art:
 * - Curved candy-cane semicircular arch (`TubeGeometry` with spiral stripes)
 * - Floating sky castle islands with twin-turreted pastel castles & lollipop swirl candies
 * - Sculpted teardrop multi-gore hot-air balloons with wicker baskets
 * - Rounded high-bevel cubes (`0.22`) with camera-facing upright Front & Top UVs
 * - Finish Multiplier Jelly Gates with upright camera-facing UVs for per-gate `×N / NEED M` labels!
 */
export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();

  constructor(dracoDecoderPath = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/') {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(dracoDecoderPath);
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  public async loadGeometryWithFallback(
    key: string,
    url: string | null,
    fallbackFactory: () => THREE.BufferGeometry,
  ): Promise<THREE.BufferGeometry> {
    const cached = this.geometryCache.get(key);
    if (cached) return cached;

    if (url) {
      try {
        const gltf = await this.gltfLoader.loadAsync(url);
        let found: THREE.BufferGeometry | null = null;
        gltf.scene.traverse((obj) => {
          if (!found && obj instanceof THREE.Mesh && obj.geometry) {
            found = obj.geometry.clone();
          }
        });
        if (found) {
          this.geometryCache.set(key, found);
          return found;
        }
      } catch {
        // Silent fallback
      }
    }

    const fallback = fallbackFactory();
    this.geometryCache.set(key, fallback);
    return fallback;
  }

  public createProceduralPack(isMobile = false): ProceduralGeometryPack {
    return {
      // Hero player cube ALWAYS keeps full 4-segment ultra-smooth bevels
      cubeGeometry: AssetLoader.createRoundedCubeGeometry(1.06, 0.22, 4),
      // Distant instanced track cubes use 2-segment smooth-normal bevels on mobile (-75% triangles, visually smooth!)
      trackCubeGeometry: AssetLoader.createRoundedCubeGeometry(1.06, 0.22, isMobile ? 2 : 3),
      trackTileGeometry: AssetLoader.createTrackTileGeometry(),
      sawbladeGeometry: AssetLoader.createSawbladeGeometry(0.86, 0.14, 16),
      spikeClusterGeometry: AssetLoader.createSpikeClusterGeometry(),
      archGeometry: AssetLoader.createCurvedCandyArchGeometry(),
      cloudGeometry: AssetLoader.createVolumetricCloudGeometry(),
      islandGeometry: AssetLoader.createFloatingCastleIslandGeometry(),
      balloonGeometry: AssetLoader.createSculptedHotAirBalloonGeometry(),
      boxGeometry: new THREE.BoxGeometry(1, 1, 1),
      roundedBlockGeometry: AssetLoader.createRoundedCubeGeometry(1.0, 0.16, 2),
      sphereGeometry: new THREE.SphereGeometry(0.5, 12, 10),
      ringGeometry: new THREE.RingGeometry(0.7, 1.0, 6),
      shadowDiscGeometry: new THREE.PlaneGeometry(1.45, 1.45),
      finishGateGeometry: AssetLoader.createFinishGateGeometry(),
    };
  }

  /**
   * M3D_01: Nintendo-style high-bevel rounded cube (radius 0.22).
   * Front (-Z) and Top (+Y) faces are oriented upright toward the trailing chase camera (+Z).
   */
  public static createRoundedCubeGeometry(
    size = 1.06,
    radius = 0.22,
    segments = 4,
  ): THREE.BufferGeometry {
    const half = size * 0.5;
    const r = Math.min(radius, half * 0.48);
    const inner = half - r;
    const geo = new THREE.BoxGeometry(size, size, size, segments, segments, segments);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;

    const v = new THREE.Vector3();
    const clamped = new THREE.Vector3();
    const n = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      const ox = norm.getX(i);
      const oy = norm.getY(i);
      const oz = norm.getZ(i);

      v.fromBufferAttribute(pos, i);
      const nx = (v.x + half) / size;
      const ny = (v.y + half) / size;
      const nz = (v.z + half) / size;

      if (oz < -0.5) {
        uv.setXY(i, 1 - nx, ny);
      } else if (oy > 0.5) {
        uv.setXY(i, 1 - nx, nz);
      } else if (oz > 0.5) {
        uv.setXY(i, nx, ny);
      } else if (ox > 0.5) {
        uv.setXY(i, 1 - nz, ny);
      } else if (ox < -0.5) {
        uv.setXY(i, nz, ny);
      } else {
        uv.setXY(i, nx, 1 - nz);
      }

      clamped.set(
        Math.max(-inner, Math.min(inner, v.x)),
        Math.max(-inner, Math.min(inner, v.y)),
        Math.max(-inner, Math.min(inner, v.z)),
      );
      n.subVectors(v, clamped);
      if (n.lengthSq() > 1e-8) {
        n.normalize();
        v.copy(clamped).addScaledVector(n, r);
        pos.setXYZ(i, v.x, v.y, v.z);
        norm.setXYZ(i, n.x, n.y, n.z);
      }
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * M3D_10: Finish Multiplier Gate Slab.
   * Three.js BoxGeometry -Z face already maps u=0..1 left-to-right from the trailing +Z camera!
   */
  public static createFinishGateGeometry(): THREE.BufferGeometry {
    return new THREE.BoxGeometry(1, 1, 1);
  }

  /**
   * M3D_02: Sculpted skyway deck tile with top road surface + beveled underside fascia.
   */
  public static createTrackTileGeometry(): THREE.BufferGeometry {
    const topDeck = new THREE.BoxGeometry(1, 0.42, 1);
    topDeck.translate(0, -0.21, 0);
    const underTrim = new THREE.BoxGeometry(0.92, 0.38, 0.98);
    underTrim.translate(0, -0.58, 0);
    return safeMerge([
      withVertexColor(topDeck, '#FFFFFF'),
      withVertexColor(underTrim, '#B8C6E0'),
    ]);
  }

  /**
   * M3D_03: Iconic Curved Red-and-White Candy-Cane Semicircular Arch matching Splash Key Art!
   * Height = 8.4m at apex so chase camera NEVER clips.
   */
  public static createCurvedCandyArchGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const halfSpan = 4.35;
    const legH = 4.1;
    const radius = halfSpan;

    // Build smooth semicircular candy-cane arch curve
    const pts: THREE.Vector3[] = [];
    pts.push(new THREE.Vector3(-halfSpan, 0.35, 0));
    pts.push(new THREE.Vector3(-halfSpan, legH, 0));
    const arcSteps = 16;
    for (let i = 1; i < arcSteps; i++) {
      const theta = Math.PI - (i / arcSteps) * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(theta) * radius, legH + Math.sin(theta) * radius, 0));
    }
    pts.push(new THREE.Vector3(halfSpan, legH, 0));
    pts.push(new THREE.Vector3(halfSpan, 0.35, 0));

    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 44, 0.48, 12, false);
    const nonIndexed = tube.toNonIndexed();
    const uv = nonIndexed.attributes.uv as THREE.BufferAttribute;
    const count = nonIndexed.attributes.position!.count;
    const colors = new Float32Array(count * 3);
    const red = new THREE.Color('#FF385C');
    const white = new THREE.Color('#FFFDFB');
    for (let i = 0; i < count; i++) {
      // Spiral candy-cane stripe along tube U + V!
      const u = uv.getX(i);
      const v = uv.getY(i);
      const stripe = Math.floor((u * 22 + v * 2) % 2);
      const c = stripe === 0 ? red : white;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(nonIndexed);
    tube.dispose();

    // Chunky glossy red & gold base pedestals on both sides
    for (const side of [-1, 1]) {
      const ped = new THREE.CylinderGeometry(0.76, 0.86, 0.65, 14);
      ped.translate(side * halfSpan, 0.32, 0);
      parts.push(withVertexColor(ped, '#FF385C'));

      const collar = new THREE.TorusGeometry(0.62, 0.14, 8, 16);
      collar.rotateX(Math.PI * 0.5);
      collar.translate(side * halfSpan, 0.68, 0);
      parts.push(withVertexColor(collar, '#FFD166'));
    }

    // Golden star crown ornament at apex
    const apexOrb = new THREE.OctahedronGeometry(0.55, 1);
    apexOrb.translate(0, legH + radius + 0.55, 0);
    parts.push(withVertexColor(apexOrb, '#FFD166'));

    return safeMerge(parts);
  }

  /**
   * M3D_04: Pop-up Spikes Cluster (rounded industrial caution base + 5 gleaming red cones).
   */
  public static createSpikeClusterGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const base = new THREE.CylinderGeometry(0.9, 0.98, 0.2, 14);
    base.translate(0, 0.1, 0);
    parts.push(withVertexColor(base, '#262E44'));

    const trim = new THREE.CylinderGeometry(0.78, 0.8, 0.22, 14);
    trim.translate(0, 0.12, 0);
    parts.push(withVertexColor(trim, '#FFD166'));

    const offsets: Array<[number, number]> = [
      [0, 0],
      [-0.42, -0.32],
      [0.42, -0.32],
      [-0.42, 0.32],
      [0.42, 0.32],
    ];
    for (const [ox, oz] of offsets) {
      const cone = new THREE.ConeGeometry(0.21, 0.8, 8);
      cone.translate(ox, 0.54, oz);
      parts.push(withVertexColor(cone, '#FF3355'));
    }
    return safeMerge(parts);
  }

  /**
   * Metallic Silver Curved-Tooth Sawblade with Crimson Safety Hub & Gold Cap.
   */
  public static createSawbladeGeometry(
    outerRadius = 0.86,
    thickness = 0.14,
    teeth = 16,
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const innerRadius = outerRadius * 0.72;
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.3;
      const a2 = a0 + step * 0.56;
      const x0 = Math.cos(a0) * innerRadius;
      const y0 = Math.sin(a0) * innerRadius;
      const x1 = Math.cos(a1) * outerRadius;
      const y1 = Math.sin(a1) * outerRadius;
      const x2 = Math.cos(a2) * innerRadius;
      const y2 = Math.sin(a2) * innerRadius;
      if (i === 0) shape.moveTo(x0, y0);
      else shape.lineTo(x0, y0);
      shape.lineTo(x1, y1);
      shape.lineTo(x2, y2);
    }
    shape.closePath();

    const blade = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    blade.center();

    const hub = new THREE.CylinderGeometry(0.34, 0.34, thickness + 0.14, 16);
    hub.rotateX(Math.PI * 0.5);

    const bolt = new THREE.CylinderGeometry(0.15, 0.15, thickness + 0.2, 8);
    bolt.rotateX(Math.PI * 0.5);

    return safeMerge([
      withVertexColor(blade, '#ECF2FA'),
      withVertexColor(hub, '#FF2E54'),
      withVertexColor(bolt, '#FFD166'),
    ]);
  }

  /**
   * M3D_09a: Stylized Fluffy Volumetric Cloud (6 clustered puffs).
   */
  public static createVolumetricCloudGeometry(): THREE.BufferGeometry {
    const puffs: Array<[number, number, number, number]> = [
      [0, 0.38, 0, 1.38],
      [-1.18, 0.05, 0.1, 0.98],
      [1.18, 0.08, -0.08, 1.02],
      [-0.58, 0.58, -0.25, 0.88],
      [0.64, 0.48, 0.28, 0.84],
      [0.05, -0.1, 0.35, 0.82],
    ];
    const parts = puffs.map(([x, y, z, r]) => {
      const s = new THREE.SphereGeometry(r, 12, 9);
      s.scale(1.12, 0.78, 0.95);
      s.translate(x, y, z);
      return withVertexColor(s, '#FFFFFF');
    });
    return safeMerge(parts);
  }

  /**
   * M3D_09b: Key-Art-Matched Floating Sky Castle Island (faceted cliff + lush turf + pastel sky castle + lollipop trees!).
   */
  public static createFloatingCastleIslandGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];

    // Faceted floating cliff underside
    const rock = new THREE.ConeGeometry(2.65, 4.0, 8);
    rock.rotateX(Math.PI);
    rock.translate(0, -1.95, 0);
    parts.push(withVertexColor(rock, '#B68662'));

    const subRock = new THREE.ConeGeometry(1.3, 2.3, 6);
    subRock.rotateX(Math.PI);
    subRock.translate(1.05, -1.8, 0.35);
    parts.push(withVertexColor(subRock, '#9C6F4E'));

    // Plush overhanging emerald turf cap
    const turf = new THREE.CylinderGeometry(2.85, 2.55, 0.72, 12);
    turf.translate(0, 0.28, 0);
    parts.push(withVertexColor(turf, '#46DC78'));

    // Adorable pastel sky castle keep + 3 spires matching Splash Key Art
    const keep = new THREE.BoxGeometry(1.65, 1.35, 1.4);
    keep.translate(0, 1.25, 0);
    parts.push(withVertexColor(keep, '#FFF6EC'));

    const spires: Array<[number, number, number, number, string]> = [
      [0, 0, 2.5, 0.52, '#FF6B8B'],
      [-0.95, 0.25, 1.85, 0.38, '#4CC9F0'],
      [0.95, -0.2, 2.0, 0.4, '#FF6B8B'],
    ];
    for (const [tx, tz, th, tr, roofHex] of spires) {
      const tower = new THREE.CylinderGeometry(tr, tr * 1.04, th, 10);
      tower.translate(tx, 0.6 + th * 0.5, tz);
      parts.push(withVertexColor(tower, '#FFF8F0'));

      const roof = new THREE.ConeGeometry(tr * 1.38, tr * 2.3, 10);
      roof.translate(tx, 0.6 + th + tr * 1.1, tz);
      parts.push(withVertexColor(roof, roofHex));

      const finial = new THREE.SphereGeometry(0.13, 8, 6);
      finial.translate(tx, 0.6 + th + tr * 2.25, tz);
      parts.push(withVertexColor(finial, '#FFD166'));
    }

    // Swirl lollipop candy trees on sides matching Splash Key Art!
    const lollies: Array<[number, number, number, string]> = [
      [-1.8, -0.65, 1.0, '#FF80AB'],
      [1.75, 0.75, 0.88, '#5CE1E6'],
      [-1.35, 1.25, 0.8, '#FFD166'],
    ];
    for (const [lx, lz, sc, candyHex] of lollies) {
      const stick = new THREE.CylinderGeometry(0.08 * sc, 0.08 * sc, 1.3 * sc, 6);
      stick.translate(lx, 0.6 + 0.65 * sc, lz);
      parts.push(withVertexColor(stick, '#FFFFFF'));

      const head = new THREE.CylinderGeometry(0.55 * sc, 0.55 * sc, 0.22 * sc, 12);
      head.rotateX(Math.PI * 0.5);
      head.translate(lx, 0.6 + 1.45 * sc, lz);
      parts.push(withVertexColor(head, candyHex));
    }

    return safeMerge(parts);
  }

  /**
   * M3D_09c: Sculpted Teardrop Multi-Gore Hot-Air Balloon (coral/gold/cyan/white gores + wicker basket).
   */
  public static createSculptedHotAirBalloonGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];

    // Sculpted balloon envelope tapered toward bottom with vertical alternating gore colors
    const sphere = new THREE.SphereGeometry(1.55, 16, 12);
    const nonIdx = sphere.toNonIndexed();
    const pos = nonIdx.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const gorePalette = [
      new THREE.Color('#FF4D6D'),
      new THREE.Color('#FFD166'),
      new THREE.Color('#38BDF8'),
      new THREE.Color('#FFFBF5'),
    ];

    for (let i = 0; i < pos.count; i += 3) {
      // Taper each vertex and compute face angle for crisp gore color stripes
      let cx = 0;
      let cz = 0;
      for (let k = 0; k < 3; k++) {
        let vx = pos.getX(i + k);
        let vy = pos.getY(i + k);
        let vz = pos.getZ(i + k);
        if (vy < 0) {
          const t = Math.abs(vy) / 1.55;
          const shrink = 1 - 0.62 * Math.pow(t, 1.35);
          vx *= shrink;
          vz *= shrink;
          vy *= 1.25;
        }
        pos.setXYZ(i + k, vx, vy + 2.0, vz);
        cx += vx;
        cz += vz;
      }
      const ang = Math.atan2(cz / 3, cx / 3);
      const goreIdx = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 16) % 4;
      const c = gorePalette[goreIdx]!;
      for (let k = 0; k < 3; k++) {
        colors[(i + k) * 3] = c.r;
        colors[(i + k) * 3 + 1] = c.g;
        colors[(i + k) * 3 + 2] = c.b;
      }
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    nonIdx.computeVertexNormals();
    parts.push(nonIdx);
    sphere.dispose();

    // Gold collar torus
    const rim = new THREE.TorusGeometry(0.55, 0.09, 8, 14);
    rim.rotateX(Math.PI * 0.5);
    rim.translate(0, 0.15, 0);
    parts.push(withVertexColor(rim, '#FFD166'));

    // 4 Suspension ropes
    for (const [rx, rz] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) {
      const rope = new THREE.CylinderGeometry(0.03, 0.03, 0.92, 5);
      rope.translate(rx, -0.3, rz);
      parts.push(withVertexColor(rope, '#D9C29C'));
    }

    // Wicker basket
    const basket = new THREE.BoxGeometry(0.84, 0.62, 0.84);
    basket.translate(0, -0.92, 0);
    parts.push(withVertexColor(basket, '#A97142'));

    return safeMerge(parts);
  }

  public dispose(): void {
    for (const geo of this.geometryCache.values()) {
      geo.dispose();
    }
    this.geometryCache.clear();
    this.dracoLoader.dispose();
  }
}
