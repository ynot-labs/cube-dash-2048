import { ComboPhaseId, ComboPhaseSpec } from '../config/GameConfigTypes.js';
import { getComboPhaseForCount } from '../config/LevelConfig.js';

export interface ComboTransitionEvent {
  readonly combo: number;
  readonly previousPhase: ComboPhaseId;
  readonly currentPhase: ComboPhaseId;
  readonly enteredOverdrive: boolean;
  readonly enteredFever: boolean;
}

/**
 * Manages Combo x2 (Charge), Combo x4 (Overdrive), and Combo x6+ (Fever Mode)
 * strictly following Google Sheet 1_核心数值与成长表 Module C.
 */
export class ComboManager {
  public combo = 0;
  public maxCombo = 0;
  public phase: ComboPhaseSpec = getComboPhaseForCount(0);

  private decayTimerSec = 0;
  private readonly decayWindowSec: number;

  constructor(decayWindowSec = 4.2) {
    this.decayWindowSec = decayWindowSec;
  }

  public reset(): void {
    this.combo = 0;
    this.maxCombo = 0;
    this.phase = getComboPhaseForCount(0);
    this.decayTimerSec = 0;
  }

  public registerMerge(): ComboTransitionEvent {
    const prevPhase = this.phase.id;
    this.combo += 1;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
    this.decayTimerSec = this.decayWindowSec;
    this.phase = getComboPhaseForCount(this.combo);

    return {
      combo: this.combo,
      previousPhase: prevPhase,
      currentPhase: this.phase.id,
      enteredOverdrive: prevPhase !== 'overdrive' && this.phase.id === 'overdrive',
      enteredFever: prevPhase !== 'fever' && this.phase.id === 'fever',
    };
  }

  public breakCombo(): boolean {
    if (this.combo === 0) return false;
    this.combo = 0;
    this.decayTimerSec = 0;
    this.phase = getComboPhaseForCount(0);
    return true;
  }

  /** Returns true if combo decayed to 0 this frame. */
  public update(dt: number): boolean {
    if (this.combo <= 0) return false;
    this.decayTimerSec -= dt;
    if (this.decayTimerSec <= 0) {
      this.combo = 0;
      this.decayTimerSec = 0;
      this.phase = getComboPhaseForCount(0);
      return true;
    }
    return false;
  }

  public getDecayProgress(): number {
    if (this.combo <= 0) return 0;
    return Math.max(0, Math.min(1, this.decayTimerSec / this.decayWindowSec));
  }

  public getSpeedBonus(): number {
    const p = this.phase;
    if (p.id === 'base') return 0;
    if (p.id === 'charge') {
      return this.combo === 2 ? p.speedBonusMin : p.speedBonusMax;
    }
    if (p.id === 'overdrive') {
      return this.combo === 4 ? p.speedBonusMin : p.speedBonusMax;
    }
    // Fever: 3.5 -> 4.2 as combo climbs from 6 to 12+
    const t = Math.min(1, (this.combo - 6) / 6);
    return p.speedBonusMin + (p.speedBonusMax - p.speedBonusMin) * t;
  }

  public getTargetFov(): number {
    const p = this.phase;
    if (p.id === 'base') return 58;
    if (p.id === 'charge') {
      return this.combo === 2 ? p.fovMin : p.fovMax;
    }
    if (p.id === 'overdrive') {
      return this.combo === 4 ? p.fovMin : p.fovMax;
    }
    const t = Math.min(1, (this.combo - 6) / 6);
    return p.fovMin + (p.fovMax - p.fovMin) * t;
  }

  public getCrownMultiplier(): number {
    const p = this.phase;
    if (p.id === 'base') return 1.0;
    if (p.id === 'charge') {
      return this.combo === 2 ? 1.4 : 1.6;
    }
    if (p.id === 'overdrive') {
      return this.combo === 4 ? 1.9 : 2.1;
    }
    // Fever: 2.0x base + 0.5x per combo above 5, capped at 5.0x
    return Math.min(p.crownMultiplierMax, p.crownMultiplierBase + (this.combo - 5) * 0.5);
  }

  public isChargeOrHigher(): boolean {
    return this.combo >= 2;
  }

  public isOverdriveOrHigher(): boolean {
    return this.combo >= 4;
  }

  public isFever(): boolean {
    return this.combo >= 6;
  }
}
