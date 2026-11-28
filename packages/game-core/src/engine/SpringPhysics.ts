/**
 * Three-Axis Hooke's Law Spring-Damping Physics (Squash & Stretch) + Hit-Stop Controller.
 * Strictly obeys ZERO-TUMBLE CLEAR READABILITY RULE:
 * - No 360-degree pitch or roll rotations ever occur.
 * - Banking angle is clamped to subtle visual lean during lateral turns.
 * - Hit-stop freeze frames stay strictly within 18ms ~ 30ms.
 */
export class SpringPhysics {
  public readonly stiffness: number;
  public readonly damping: number;

  public scaleX = 1;
  public scaleY = 1;
  public scaleZ = 1;

  private velX = 0;
  private velY = 0;
  private velZ = 0;

  /** Subtle Z-axis turn banking in radians (clamped to ±0.14 rad ≈ ±8°). NEVER tumbles. */
  public bankAngle = 0;
  private bankVel = 0;

  /** White hit-flash intensity [0..1] for impact readability. */
  public hitFlash = 0;

  /** Remaining hit-stop freeze duration in seconds. */
  private hitStopRemainingSec = 0;

  public static readonly MAX_BANK_RAD = 0.14;
  public static readonly MIN_HITSTOP_MS = 18;
  public static readonly MAX_HITSTOP_MS = 30;

  constructor(stiffness = 320, damping = 18) {
    this.stiffness = stiffness;
    this.damping = damping;
  }

  public reset(): void {
    this.scaleX = 1;
    this.scaleY = 1;
    this.scaleZ = 1;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.bankAngle = 0;
    this.bankVel = 0;
    this.hitFlash = 0;
    this.hitStopRemainingSec = 0;
  }

  /** Trigger juicy squash-then-pop impulse on same-number merge. */
  public triggerMergePop(intensity = 1.0): void {
    const clamped = Math.min(1.8, Math.max(0.5, intensity));
    this.scaleX = Math.max(0.68, 1 - 0.16 * clamped);
    this.scaleY = Math.min(1.48, 1 + 0.28 * clamped);
    this.scaleZ = Math.max(0.7, 1 - 0.14 * clamped);
    this.velX += 4.2 * clamped;
    this.velY += 5.5 * clamped;
    this.velZ += 3.6 * clamped;
    this.hitFlash = 1.0;
  }

  /** Trigger impact squash on physical collision with a different-number cube. */
  public triggerImpactSquash(intensity = 1.0): void {
    const clamped = Math.min(1.6, Math.max(0.4, intensity));
    this.velX += 5.4 * clamped;
    this.velY -= 6.2 * clamped;
    this.velZ -= 4.8 * clamped;
    this.hitFlash = Math.min(1.0, 0.75 * clamped);
  }

  /** Trigger upward stretch on Jump Pad takeoff. */
  public triggerJumpStretch(): void {
    this.velX -= 3.8;
    this.velY += 8.5;
    this.velZ -= 3.2;
  }

  /** Trigger cushioned squash upon landing after a jump. */
  public triggerLandingSquash(): void {
    this.velX += 5.2;
    this.velY -= 7.4;
    this.velZ += 4.6;
  }

  /** Trigger brief 18ms ~ 30ms hit-stop freeze frame for visceral contact punch. */
  public triggerHitStop(durationMs = 24): void {
    const clampedMs = Math.min(
      SpringPhysics.MAX_HITSTOP_MS,
      Math.max(SpringPhysics.MIN_HITSTOP_MS, durationMs),
    );
    this.hitStopRemainingSec = Math.max(this.hitStopRemainingSec, clampedMs / 1000);
  }

  /** Returns true if simulation is currently in a hit-stop freeze frame. */
  public consumeHitStop(dt: number): boolean {
    if (this.hitStopRemainingSec > 0) {
      this.hitStopRemainingSec = Math.max(0, this.hitStopRemainingSec - dt);
      return true;
    }
    return false;
  }

  public isHitStopped(): boolean {
    return this.hitStopRemainingSec > 0;
  }

  /**
   * Integrate three-axis Hooke's law springs (F = -k*(x - 1) - d*v) and subtle turn banking.
   */
  public step(dt: number, lateralVelocity: number): void {
    const safeDt = Math.min(dt, 0.033);
    const k = this.stiffness;
    const d = this.damping;

    const accX = -k * (this.scaleX - 1) - d * this.velX;
    const accY = -k * (this.scaleY - 1) - d * this.velY;
    const accZ = -k * (this.scaleZ - 1) - d * this.velZ;

    this.velX += accX * safeDt;
    this.velY += accY * safeDt;
    this.velZ += accZ * safeDt;

    this.scaleX = Math.min(1.65, Math.max(0.55, this.scaleX + this.velX * safeDt));
    this.scaleY = Math.min(1.65, Math.max(0.55, this.scaleY + this.velY * safeDt));
    this.scaleZ = Math.min(1.65, Math.max(0.55, this.scaleZ + this.velZ * safeDt));

    // Subtle banking on lateral steering — strictly clamped so text face stays upright
    const targetBank = Math.max(
      -SpringPhysics.MAX_BANK_RAD,
      Math.min(SpringPhysics.MAX_BANK_RAD, -lateralVelocity * 0.011),
    );
    const bankAcc = -240 * (this.bankAngle - targetBank) - 22 * this.bankVel;
    this.bankVel += bankAcc * safeDt;
    this.bankAngle = Math.max(
      -SpringPhysics.MAX_BANK_RAD,
      Math.min(SpringPhysics.MAX_BANK_RAD, this.bankAngle + this.bankVel * safeDt),
    );

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - safeDt * 6.5);
    }
  }
}
