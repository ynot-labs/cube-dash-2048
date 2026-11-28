import * as THREE from 'three';

/**
 * Zero-GC Generic Object Pool.
 * Pre-allocates objects during initialization and recycles them with O(1) stack operations.
 */
export class ObjectPool<T> {
  private readonly freeList: T[] = [];
  private readonly factory: () => T;
  private readonly resetFn?: (item: T) => void;
  private totalCreated = 0;
  private activeCount = 0;

  constructor(factory: () => T, initialCapacity: number, resetFn?: (item: T) => void) {
    this.factory = factory;
    this.resetFn = resetFn;
    for (let i = 0; i < initialCapacity; i++) {
      this.freeList.push(this.factory());
      this.totalCreated++;
    }
  }

  public acquire(): T {
    let item: T;
    if (this.freeList.length > 0) {
      item = this.freeList.pop()!;
    } else {
      item = this.factory();
      this.totalCreated++;
    }
    this.activeCount++;
    return item;
  }

  public release(item: T): void {
    if (this.resetFn) {
      this.resetFn(item);
    }
    this.freeList.push(item);
    if (this.activeCount > 0) {
      this.activeCount--;
    }
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getCapacity(): number {
    return this.totalCreated;
  }

  public getFreeCount(): number {
    return this.freeList.length;
  }
}

/**
 * Dedicated Zero-GC Math Scratch Pool for Three.js hot-loop computations
 * (Vector3, Quaternion, Matrix4, Color, Raycaster).
 * Call `resetFrame()` once per animation frame to rewind scratch cursors with zero allocations.
 */
export class MathPool {
  private readonly vec3Pool: THREE.Vector3[];
  private readonly quatPool: THREE.Quaternion[];
  private readonly mat4Pool: THREE.Matrix4[];
  private readonly colorPool: THREE.Color[];
  private readonly raycasterPool: THREE.Raycaster[];

  private vec3Cursor = 0;
  private quatCursor = 0;
  private mat4Cursor = 0;
  private colorCursor = 0;
  private raycasterCursor = 0;

  constructor(
    vec3Capacity = 128,
    quatCapacity = 32,
    mat4Capacity = 32,
    colorCapacity = 32,
    raycasterCapacity = 8,
  ) {
    this.vec3Pool = Array.from({ length: vec3Capacity }, () => new THREE.Vector3());
    this.quatPool = Array.from({ length: quatCapacity }, () => new THREE.Quaternion());
    this.mat4Pool = Array.from({ length: mat4Capacity }, () => new THREE.Matrix4());
    this.colorPool = Array.from({ length: colorCapacity }, () => new THREE.Color());
    this.raycasterPool = Array.from({ length: raycasterCapacity }, () => new THREE.Raycaster());
  }

  public resetFrame(): void {
    this.vec3Cursor = 0;
    this.quatCursor = 0;
    this.mat4Cursor = 0;
    this.colorCursor = 0;
    this.raycasterCursor = 0;
  }

  public vec3(x = 0, y = 0, z = 0): THREE.Vector3 {
    if (this.vec3Cursor >= this.vec3Pool.length) {
      this.vec3Pool.push(new THREE.Vector3());
    }
    return this.vec3Pool[this.vec3Cursor++]!.set(x, y, z);
  }

  public quat(): THREE.Quaternion {
    if (this.quatCursor >= this.quatPool.length) {
      this.quatPool.push(new THREE.Quaternion());
    }
    return this.quatPool[this.quatCursor++]!.identity();
  }

  public mat4(): THREE.Matrix4 {
    if (this.mat4Cursor >= this.mat4Pool.length) {
      this.mat4Pool.push(new THREE.Matrix4());
    }
    return this.mat4Pool[this.mat4Cursor++]!.identity();
  }

  public color(): THREE.Color {
    if (this.colorCursor >= this.colorPool.length) {
      this.colorPool.push(new THREE.Color());
    }
    return this.colorPool[this.colorCursor++]!;
  }

  public raycaster(): THREE.Raycaster {
    if (this.raycasterCursor >= this.raycasterPool.length) {
      this.raycasterPool.push(new THREE.Raycaster());
    }
    return this.raycasterPool[this.raycasterCursor++]!;
  }
}
