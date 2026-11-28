import { ComboPhaseId } from '../config/GameConfigTypes.js';

type SfxId =
  | 'merge'
  | 'knock'
  | 'jump'
  | 'boost'
  | 'close'
  | 'smash'
  | 'hazard'
  | 'finish'
  | 'upgrade'
  | 'milestone'
  | 'ui_click';

const DEFAULT_SFX_FILES: Readonly<Record<SfxId, string>> = {
  merge: 'merge.mp3',
  knock: 'knock.mp3',
  jump: 'jump.mp3',
  boost: 'boost.mp3',
  close: 'close.mp3',
  smash: 'smash.mp3',
  hazard: 'hazard.mp3',
  finish: 'finish.mp3',
  upgrade: 'upgrade.mp3',
  milestone: 'milestone.mp3',
  ui_click: 'ui_click.mp3',
};

/** Main BGM playlist: always starts on Toyshop, then alternates Toyshop <-> Neon Dash. */
const BGM_PLAYLIST: readonly string[] = ['bgm-toyshop.mp3', 'bgm-neon-dash.mp3'];

/** Pure Major Pentatonic ratios over 1 sweet octave (C5-D5-E5-G5-A5-C6) — never harsh or screechy. */
const MERGE_PENTATONIC_RATES: readonly number[] = [1.0, 1.1225, 1.2599, 1.4983, 1.6818, 1.4983, 1.2599, 1.1225];

/**
 * Production Studio Audio Engine combining:
 * - Real dual-track alternating BGM playlist (`bgm-toyshop.mp3` first on entry, then alternating with `bgm-neon-dash.mp3`)
 * - Crisp studio-crafted jelly-pop + crystal marimba merge SFX + CC0 Public Domain Kenney SFX buffers
 * - Full CrazyGames SDK v3 ad-mute & visibility suspend/resume lifecycle compliance
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private readonly decodedBuffers = new Map<string, AudioBuffer>();
  private packBaseUrl = './audio';
  private packLoadingStarted = false;

  // Dual-track alternating BGM player (HTMLAudioElement streams instantly without blocking boot)
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmTrackIndex = 0;
  private bgmWanted = false;
  private bgmPendingGesture = false;
  private gestureListenerAttached = false;
  private readonly boundGestureResume: () => void;

  private userMuted = false;
  private adMuted = false;
  private comboPhase: ComboPhaseId = 'base';

  constructor() {
    this.boundGestureResume = () => this.handleFirstUserGesture();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.ratio.value = 4;

        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.85;

        this.sfxGain.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyEffectiveMute();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.isEffectivelyMuted()) {
      void this.ctx.resume();
    }
    if (!this.packLoadingStarted) {
      void this.preloadDefaultPack(this.packBaseUrl);
    }
    if (this.bgmWanted && this.bgmPendingGesture && !this.isEffectivelyMuted()) {
      this.tryPlayBgmElement();
    }
  }

  /** Preloads all 11 studio MP3 SFX into decoded AudioBuffers and configures BGM base path. */
  public async preloadDefaultPack(baseUrl = './audio'): Promise<void> {
    this.packBaseUrl = baseUrl.replace(/\/+$/, '');
    if (!this.ctx) {
      return;
    }
    if (this.packLoadingStarted) return;
    this.packLoadingStarted = true;
    const base = this.packBaseUrl;
    await Promise.all(
      (Object.entries(DEFAULT_SFX_FILES) as Array<[SfxId, string]>).map(([id, file]) =>
        this.preloadBuffer(id, `${base}/${file}`),
      ),
    );
  }

  public async preloadBuffer(id: string, url: string): Promise<boolean> {
    if (!this.ctx) return false;
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      this.decodedBuffers.set(id, buf);
      return true;
    } catch {
      return false;
    }
  }

  public setMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyEffectiveMute();
  }

  public isMuted(): boolean {
    return this.userMuted;
  }

  public setAdOrBackgroundMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyEffectiveMute();
  }

  public getCurrentBgmTrack(): string {
    return BGM_PLAYLIST[this.bgmTrackIndex] ?? BGM_PLAYLIST[0]!;
  }

  private isEffectivelyMuted(): boolean {
    return this.userMuted || this.adMuted;
  }

  private getTargetBgmVolume(): number {
    if (this.comboPhase === 'fever') return 0.46;
    if (this.comboPhase === 'overdrive') return 0.42;
    return 0.36;
  }

  private applyEffectiveMute(): void {
    const muted = this.isEffectivelyMuted();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.025);
      if (this.adMuted && this.ctx.state === 'running') {
        void this.ctx.suspend();
      } else if (!muted && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    }
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
      this.bgmAudio.volume = this.getTargetBgmVolume();
      if (muted) {
        if (!this.bgmAudio.paused) {
          this.bgmAudio.pause();
        }
      } else if (this.bgmWanted && this.bgmAudio.paused) {
        this.tryPlayBgmElement();
      }
    }
  }

  public setComboPhase(phase: ComboPhaseId): void {
    this.comboPhase = phase;
    if (this.bgmAudio && !this.isEffectivelyMuted()) {
      this.bgmAudio.volume = this.getTargetBgmVolume();
    }
  }

  /**
   * Starts the alternating BGM playlist.
   * Always begins on index 0 (`bgm-toyshop.mp3`), and alternates to `bgm-neon-dash.mp3`
   * when the track finishes, then back to `bgm-toyshop.mp3`, etc.
   */
  public startBgm(): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    this.bgmWanted = true;
    this.ensureBgmElement();
    if (!this.isEffectivelyMuted()) {
      this.tryPlayBgmElement();
    }
  }

  public stopBgm(): void {
    this.bgmWanted = false;
    this.bgmPendingGesture = false;
    this.detachGestureListeners();
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.currentTime = 0;
    }
  }

  private ensureBgmElement(): void {
    if (this.bgmAudio || typeof Audio === 'undefined') return;
    this.bgmTrackIndex = 0; // Guarantee main BGM (Toyshop) plays first on game entry
    const audio = new Audio(`${this.packBaseUrl}/${BGM_PLAYLIST[0]}`);
    audio.preload = 'auto';
    audio.loop = false;
    audio.volume = this.getTargetBgmVolume();
    audio.muted = this.isEffectivelyMuted();
    audio.addEventListener('ended', () => {
      if (!this.bgmWanted) return;
      this.bgmTrackIndex = (this.bgmTrackIndex + 1) % BGM_PLAYLIST.length;
      const nextFile = BGM_PLAYLIST[this.bgmTrackIndex]!;
      audio.src = `${this.packBaseUrl}/${nextFile}`;
      audio.currentTime = 0;
      audio.volume = this.getTargetBgmVolume();
      if (!this.isEffectivelyMuted()) {
        this.tryPlayBgmElement();
      }
    });
    this.bgmAudio = audio;
  }

  private tryPlayBgmElement(): void {
    if (!this.bgmAudio || this.isEffectivelyMuted() || !this.bgmWanted) return;
    if (!this.bgmAudio.paused) {
      this.bgmPendingGesture = false;
      this.detachGestureListeners();
      return;
    }
    const playPromise = this.bgmAudio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this.bgmPendingGesture = false;
          this.detachGestureListeners();
        })
        .catch(() => {
          // Browser autoplay policy requires first user gesture; start immediately on first touch/click/key
          this.bgmPendingGesture = true;
          this.attachGestureListeners();
        });
    }
  }

  private attachGestureListeners(): void {
    if (this.gestureListenerAttached || typeof window === 'undefined') return;
    this.gestureListenerAttached = true;
    window.addEventListener('pointerdown', this.boundGestureResume, true);
    window.addEventListener('keydown', this.boundGestureResume, true);
    window.addEventListener('touchstart', this.boundGestureResume, true);
    window.addEventListener('click', this.boundGestureResume, true);
  }

  private detachGestureListeners(): void {
    if (!this.gestureListenerAttached || typeof window === 'undefined') return;
    this.gestureListenerAttached = false;
    window.removeEventListener('pointerdown', this.boundGestureResume, true);
    window.removeEventListener('keydown', this.boundGestureResume, true);
    window.removeEventListener('touchstart', this.boundGestureResume, true);
    window.removeEventListener('click', this.boundGestureResume, true);
  }

  private handleFirstUserGesture(): void {
    this.unlock();
    if (this.bgmWanted && !this.isEffectivelyMuted()) {
      this.tryPlayBgmElement();
    }
  }

  private playBuffer(id: SfxId, playbackRate = 1.0, volume = 0.85, delaySec = 0): boolean {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return false;
    const buf = this.decodedBuffers.get(id);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = Math.min(2.0, Math.max(0.65, playbackRate));
    g.gain.value = volume;
    src.connect(g).connect(this.sfxGain);
    src.start(this.ctx.currentTime + delaySec);
    return true;
  }

  /** Crisp CC0 UI button click */
  public playUiClick(): void {
    this.unlock();
    if (!this.playBuffer('ui_click', 1.08, 0.5)) {
      if (this.ctx && this.sfxGain && !this.isEffectivelyMuted()) {
        this.playTone(900, this.ctx.currentTime, 0.03, 'triangle', 0.12, this.sfxGain);
      }
    }
  }

  /**
   * AUD_03: Crisp Jelly-Bubble Pop + Warm Wooden Marimba + Crystal Sparkle Merge SFX.
   * Escalates gently along a pure Major Pentatonic octave so streaks feel musical & joyful (never screechy).
   */
  public playMerge(pitchHz: number, combo: number): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    const now = this.ctx.currentTime;
    const tierStep = Math.max(0, Math.round(Math.log2(Math.max(523.25, pitchHz) / 523.25) * 2));
    const ladderIndex = (Math.max(0, combo - 1) + tierStep) % MERGE_PENTATONIC_RATES.length;
    const rate = MERGE_PENTATONIC_RATES[ladderIndex] ?? 1.0;

    const playedSample = this.playBuffer('merge', rate, 0.92);
    if (!playedSample) {
      this.playCrystalBubbleFallback(523.25 * rate, now, this.sfxGain);
    }

    // Subtle warm rounded sub-pop core for tactile Nintendo weight
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(58, now + 0.095);
    subGain.gain.setValueAtTime(0.24, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    sub.connect(subGain).connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.12);
  }

  /** AUD_04: Studio CC0 Tactile Block Knock scaled by mass ratio */
  public playKnock(massRatio: number): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    const clampedRatio = Math.min(1.8, Math.max(0.65, massRatio));
    if (!this.playBuffer('knock', 0.85 + clampedRatio * 0.24, 0.82)) {
      this.playTone(135, this.ctx.currentTime, 0.12, 'sine', 0.25, this.sfxGain);
    }
  }

  /** AUD_05: Studio CC0 Jump Pad Spring */
  public playJumpBoing(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    if (!this.playBuffer('jump', 1.05, 0.82)) {
      this.playTone(440, this.ctx.currentTime, 0.18, 'sine', 0.24, this.sfxGain);
    }
  }

  /** AUD_06: Studio CC0 Boost Pad Whoosh */
  public playBoostWhoosh(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('boost', 1.12, 0.85);
  }

  /** AUD_07: Studio CC0 Near-Miss Close Chime */
  public playNearMiss(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('close', 1.12, 0.72);
  }

  /** AUD_08: Studio CC0 Glass/Block Smash Out-of-Bounds Bonus */
  public playSmashBonus(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('smash', 1.0 + Math.random() * 0.14, 0.78);
  }

  /** AUD_09: Studio CC0 Hazard / Shield Break Crunch */
  public playHazardCrack(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('hazard', 0.95, 0.88);
  }

  /** AUD_10: Studio CC0 Finish Fanfare */
  public playFinishFanfare(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('finish', 1.0, 0.92, 0);
    this.playBuffer('milestone', 1.2, 0.62, 0.12);
  }

  /** AUD_11: Studio CC0 Meta Upgrade Chime */
  public playUpgradeCoin(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('upgrade', 1.1, 0.85);
  }

  /** AUD_12: Studio CC0 Milestone 1024/2048/1M Victory Jingle */
  public playMilestoneJingle(): void {
    if (!this.ctx || !this.sfxGain || this.isEffectivelyMuted()) return;
    this.playBuffer('milestone', 1.0, 0.82, 0);
    this.playBuffer('finish', 1.14, 0.76, 0.09);
  }

  private playCrystalBubbleFallback(freq: number, startTime: number, dest: AudioNode): void {
    if (!this.ctx) return;
    // Smooth upward bubble pop + pure crystal bell harmonic fallback
    const pop = this.ctx.createOscillator();
    const popEnv = this.ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(260, startTime);
    pop.frequency.exponentialRampToValueAtTime(Math.min(1200, freq * 1.25), startTime + 0.055);
    popEnv.gain.setValueAtTime(0.001, startTime);
    popEnv.gain.linearRampToValueAtTime(0.32, startTime + 0.008);
    popEnv.gain.exponentialRampToValueAtTime(0.001, startTime + 0.085);
    pop.connect(popEnv).connect(dest);
    pop.start(startTime);
    pop.stop(startTime + 0.095);

    this.playTone(freq, startTime + 0.012, 0.22, 'sine', 0.28, dest);
    this.playTone(freq * 1.5, startTime + 0.028, 0.24, 'sine', 0.16, dest);
  }

  private playTone(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    dest: AudioNode,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(g).connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  public dispose(): void {
    this.stopBgm();
    this.bgmAudio = null;
    this.decodedBuffers.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
