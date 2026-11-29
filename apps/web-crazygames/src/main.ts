import './styles.css';
import {
  CloudSaveData,
  createDefaultSaveData,
  DEFAULT_REMOTE_CONFIG,
  FloatingPopupEvent,
  formatCubeNumber,
  GameEngine,
  getLevelConfig,
  getNextUpgradeSpec,
  getUpgradeSpec,
  HudSnapshot,
  I18nManager,
  IaaFrequencyController,
  MetaUpgradeTreeId,
  PlatformUserData,
  RunTelemetrySummary,
  SKIN_CONFIGS,
  SKIN_ORDER,
  SkinId,
} from '@playgod/game-core';
import { CrazyGamesAdapter } from './platform/CrazyGamesAdapter.js';
import {
  ArtTextStyleVariant,
  createArtTextElement,
  prewarmArtTextCache,
} from './ui/artText.js';
import { ICONS } from './ui/icons.js';

interface LeagueRival {
  displayName: string;
  maxCube: number;
  score: number;
  isPlayer?: boolean;
}

const TROPHY_RIVALS: readonly LeagueRival[] = [
  { displayName: 'SkyKing_99', maxCube: 1048576, score: 420000 },
  { displayName: 'JellyDasher', maxCube: 262144, score: 185000 },
  { displayName: 'NeonMergePro', maxCube: 65536, score: 86000 },
  { displayName: 'MochiCube', maxCube: 16384, score: 42000 },
  { displayName: 'CloudHopper', maxCube: 4096, score: 19500 },
  { displayName: 'Turbo2048', maxCube: 2048, score: 9800 },
  { displayName: 'SunnyRoller', maxCube: 512, score: 3800 },
  { displayName: 'PixelDash', maxCube: 128, score: 1200 },
];

class CubeDashWebApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly platform: CrazyGamesAdapter;
  private readonly i18n: I18nManager;
  private readonly iaa: IaaFrequencyController;
  private engine!: GameEngine;
  private currentUser: PlatformUserData | null = null;

  private runRewardClaimed = false;
  private debugPerfVisible = false;
  private pointerDown = false;
  private lastPointerX = 0;
  private lastComboArtKey = '';
  private popupSlotIndex = 0;
  // Zero-reflow HUD dirty-check cache
  private hudCache = {
    stage: '',
    biome: '',
    goal: '',
    crowns: -1,
    score: -1,
    cube: '',
    buffs: '',
    speedlines: false,
    feverBorder: false,
  };

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.platform = new CrazyGamesAdapter();
    this.i18n = new I18nManager('EN');
    this.iaa = new IaaFrequencyController();
  }

  public async bootstrap(): Promise<void> {
    const bootStart = performance.now();
    this.hydrateStaticIcons();
    this.setSplashProgress(30);

    await this.platform.init();
    this.platform.loadingStart();
    this.setSplashProgress(65);

    this.currentUser = await this.platform.getUserData();
    const loadedSave = await this.platform.loadCloudData();
    const initialSave = loadedSave ?? createDefaultSaveData('EN');
    this.i18n.setLocale(initialSave.locale);

    this.engine = new GameEngine(this.canvas, this.platform, initialSave, {
      onHudUpdate: (snap) => this.renderHud(snap),
      onPopup: (popup) => this.spawnFloatingPopup(popup),
      onRunFinished: (summary, canRevive) => this.handleRunFinished(summary, canRevive),
      onSaveChanged: (save) => {
        this.refreshLobbyUi(save);
        void this.platform.saveCloudData(save);
      },
    });
    this.engine.setRemoteConfig(DEFAULT_REMOTE_CONFIG);
    void this.engine.audio.preloadDefaultPack('./audio');
    // Main BGM (Toyshop) starts right upon entering the game, then alternates with Neon Dash
    this.engine.audio.startBgm();

    this.platform.onAudioMuteRequested((muted) => {
      this.engine.audio.setAdOrBackgroundMuted(muted);
    });

    this.bindInputEvents();
    this.bindUiEvents();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.engine.audio.setAdOrBackgroundMuted(true);
        if (this.engine.getState() === 'playing') {
          this.openPauseModal();
        }
      } else {
        this.engine.audio.setAdOrBackgroundMuted(false);
      }
    });

    this.applyLocalizedTexts();
    this.refreshLobbyUi(initialSave);
    this.engine.startLoop();
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => prewarmArtTextCache());
    }

    this.setSplashProgress(100);
    this.platform.loadingStop();
    this.dismissSplashScreen();

    void this.platform.showBanner('cg-banner-lobby');
    this.platform.trackEvent('game_launch', {
      platform: this.platform.getPlatformName(),
      build_ver: '1.1.0-p1-arcade',
      load_ms: Math.round(performance.now() - bootStart),
      device_tier: window.devicePixelRatio > 1.5 ? 'high' : 'standard',
    });
  }

  private hydrateStaticIcons(): void {
    const slots = document.querySelectorAll<HTMLElement>('[data-icon]');
    for (const el of slots) {
      const name = el.dataset.icon as keyof typeof ICONS | undefined;
      if (name && ICONS[name]) {
        el.innerHTML = ICONS[name];
      }
    }
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) pauseBtn.innerHTML = ICONS.pause;
    const settingsBtn = document.getElementById('btn-settings');
    if (settingsBtn) settingsBtn.innerHTML = ICONS.settings;
    const leftCrown = document.getElementById('fever-crown-left');
    if (leftCrown) leftCrown.innerHTML = ICONS.crown;
    const rightCrown = document.getElementById('fever-crown-right');
    if (rightCrown) rightCrown.innerHTML = ICONS.crown;
  }

  private setSplashProgress(pct: number): void {
    const bar = document.getElementById('splash-progress');
    if (bar) bar.style.width = `${pct}%`;
  }

  private dismissSplashScreen(): void {
    const splash = document.getElementById('splash-screen');
    if (!splash) return;
    // Brief polished showcase of Key Art Splash (~700ms) or instant skip on click
    let dismissed = false;
    const close = () => {
      if (dismissed) return;
      dismissed = true;
      splash.classList.add('fade-out');
      window.setTimeout(() => splash.classList.add('hidden'), 460);
    };
    splash.addEventListener('pointerdown', close, { once: true });
    window.setTimeout(close, 750);
  }

  private handleResize(): void {
    this.engine.resize(window.innerWidth, window.innerHeight);
  }

  private bindInputEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.engine.audio.unlock();
      this.pointerDown = true;
      this.lastPointerX = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pointerDown) return;
      const dx = (e.clientX - this.lastPointerX) / Math.max(320, window.innerWidth);
      this.lastPointerX = e.clientX;
      this.engine.steerByDeltaX(dx);
    });

    const endPointer = () => {
      this.pointerDown = false;
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    window.addEventListener('keydown', (e) => {
      // CrazyGames QA requirement: prevent arrow keys / Space from scrolling the portal page
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === ' '
      ) {
        e.preventDefault();
      }
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.engine.setKeyInput('left', true);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.engine.setKeyInput('right', true);
      } else if (e.key === 'Escape') {
        if (this.engine.getState() === 'playing') {
          this.openPauseModal();
        } else if (this.engine.getState() === 'paused') {
          this.closePauseAndResume();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.engine.setKeyInput('left', false);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.engine.setKeyInput('right', false);
      }
    });
  }

  private bindUiEvents(): void {
    this.onClick('btn-play', () => this.startCurrentStage());

    this.onClick('btn-start-2x', async () => {
      if (this.engine.isStart2xArmed()) return;
      const res = await this.platform.showRewardedVideo('RV_START_2X');
      if (res.rewarded) {
        this.iaa.recordRewardedVideoWatched();
        this.engine.setStart2xArmed(true);
        this.refreshLobbyUi(this.engine.getSaveData());
      }
    });

    this.onClick('btn-pause', () => this.openPauseModal());
    this.onClick('btn-resume', () => this.closePauseAndResume());
    this.onClick('btn-restart', () => {
      this.hideEl('modal-pause');
      this.startCurrentStage();
    });
    this.onClick('btn-pause-home', () => {
      this.hideEl('modal-pause');
      this.goHome();
    });

    this.onClick('btn-rv-revive', async () => {
      const res = await this.platform.showRewardedVideo('RV_REVIVE');
      if (res.rewarded && this.engine.reviveCurrentRun()) {
        this.iaa.recordReviveUsed();
        this.hideEl('modal-result');
        this.showEl('gameplay-hud');
      }
    });

    this.onClick('btn-rv-claim3x', async () => {
      if (this.runRewardClaimed) return;
      const res = await this.platform.showRewardedVideo('RV_WIN_3X');
      if (res.rewarded) {
        this.iaa.recordRewardedVideoWatched();
        this.runRewardClaimed = true;
        this.engine.claimRunCrowns(DEFAULT_REMOTE_CONFIG.rvWinMultiplier);
        this.hideEl('modal-result');
        this.startCurrentStage();
      }
    });

    this.onClick('btn-result-primary', async () => {
      if (!this.runRewardClaimed) {
        this.runRewardClaimed = true;
        this.engine.claimRunCrowns(1);
      }
      await this.maybeTriggerPostRunInterstitial();
      this.hideEl('modal-result');
      this.startCurrentStage();
    });

    this.onClick('btn-result-home', async () => {
      if (!this.runRewardClaimed) {
        this.runRewardClaimed = true;
        this.engine.claimRunCrowns(1);
      }
      await this.maybeTriggerPostRunInterstitial();
      this.hideEl('modal-result');
      this.goHome();
    });

    this.onClick('btn-open-upgrades', () => {
      this.renderUpgradesModal();
      this.showEl('modal-upgrades');
    });
    this.onClick('btn-close-upgrades', () => this.hideEl('modal-upgrades'));

    this.onClick('btn-open-skins', () => {
      this.renderSkinsModal();
      this.showEl('modal-skins');
    });
    this.onClick('btn-close-skins', () => this.hideEl('modal-skins'));

    this.onClick('btn-open-leaderboard', () => {
      this.renderTrophyLeagueModal();
      this.showEl('modal-leaderboard');
    });
    this.onClick('btn-close-leaderboard', () => this.hideEl('modal-leaderboard'));

    this.onClick('btn-settings', () => {
      this.refreshSettingsModal();
      this.showEl('modal-settings');
    });
    this.onClick('btn-close-settings', () => this.hideEl('modal-settings'));

    this.onClick('btn-toggle-audio', () => {
      const save = this.engine.getSaveData();
      save.muted = !save.muted;
      this.engine.audio.setMuted(save.muted);
      this.refreshSettingsModal();
      void this.platform.saveCloudData(save);
    });

    this.onClick('btn-toggle-lang', () => {
      const save = this.engine.getSaveData();
      const next = this.i18n.getLocale() === 'EN' ? 'ZH-CN' : 'EN';
      this.i18n.setLocale(next);
      save.locale = next;
      this.applyLocalizedTexts();
      this.refreshLobbyUi(save);
      this.refreshSettingsModal();
      void this.platform.saveCloudData(save);
    });

    this.onClick('btn-toggle-debug', () => {
      this.debugPerfVisible = !this.debugPerfVisible;
      document.getElementById('perf-chip')?.classList.toggle('hidden', !this.debugPerfVisible);
      this.refreshSettingsModal();
    });
  }

  private startCurrentStage(): void {
    this.iaa.onRunStart();
    this.runRewardClaimed = false;
    this.hideEl('lobby-overlay');
    this.hideEl('modal-result');
    this.hideEl('modal-pause');
    this.showEl('gameplay-hud');
    this.engine.startRun(this.engine.getSaveData().currentStage);
  }

  private openPauseModal(): void {
    this.engine.pauseGame();
    this.showEl('modal-pause');
    void this.platform.showBanner('cg-banner-pause');
  }

  private closePauseAndResume(): void {
    this.platform.hideBanner();
    this.hideEl('modal-pause');
    this.engine.resumeGame();
  }

  private goHome(): void {
    this.hideEl('gameplay-hud');
    this.hideEl('fx-speedlines');
    this.hideEl('fx-fever-border');
    this.showEl('lobby-overlay');
    this.engine.returnToLobby();
    this.refreshLobbyUi(this.engine.getSaveData());
    void this.platform.showBanner('cg-banner-lobby');
  }

  private async maybeTriggerPostRunInterstitial(): Promise<void> {
    const totalRuns = this.engine.getSaveData().totalRuns;
    if (this.iaa.shouldShowPostRunInterstitial(totalRuns, DEFAULT_REMOTE_CONFIG)) {
      const res = await this.platform.showInterstitial('IV_POST_RUN');
      if (res.shown) {
        this.iaa.recordInterstitialShown();
      }
    }
  }

  private handleRunFinished(summary: RunTelemetrySummary, canRevive: boolean): void {
    this.runRewardClaimed = false;
    this.hideEl('gameplay-hud');
    this.hideEl('fx-speedlines');
    this.hideEl('fx-fever-border');

    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const wordmark = document.getElementById('result-wordmark') as HTMLImageElement | null;
    if (wordmark) {
      wordmark.src = summary.cleared
        ? './assets/stage-cleared-title.png'
        : './assets/wiped-out-title.png';
      wordmark.alt = summary.cleared ? 'STAGE CLEARED!' : 'WIPED OUT!';
    }
    this.setText(
      'result-title',
      summary.cleared
        ? t('lobby.stage', { stage: summary.stageId })
        : this.i18n.getLocale() === 'ZH-CN'
          ? t('result.failTitle')
          : t('lobby.stage', { stage: summary.stageId }),
    );
    this.setText(
      'result-subtitle',
      summary.cleared
        ? ''
        : summary.failReason === 'fall'
          ? t('result.failFall')
          : t('result.failHazard'),
    );
    this.setText('res-cube-val', formatCubeNumber(summary.maxCube));
    this.setText('res-mult-val', `×${summary.multReached}`);
    const crownsEl = document.getElementById('res-crowns-val');
    if (crownsEl) crownsEl.innerHTML = `${ICONS.crown} ${summary.crownsEarned}`;
    this.setText('res-combo-val', `×${summary.maxCombo}`);

    const reviveBtn = document.getElementById('btn-rv-revive')!;
    const claim3xBtn = document.getElementById('btn-rv-claim3x')!;
    const primaryBtn = document.getElementById('btn-result-primary')!;

    if (!summary.cleared && canRevive && this.iaa.canUseRevive()) {
      reviveBtn.classList.remove('hidden');
      reviveBtn.innerHTML = `${ICONS.shield} ${t('result.reviveBtn')}`;
    } else {
      reviveBtn.classList.add('hidden');
    }

    if (summary.cleared) {
      const tripleCrowns = summary.crownsEarned * DEFAULT_REMOTE_CONFIG.rvWinMultiplier;
      claim3xBtn.classList.remove('hidden');
      claim3xBtn.innerHTML = `${ICONS.crown} ${t('result.claim3xBtn', { crowns: tripleCrowns })}`;
      primaryBtn.innerHTML = `${ICONS.play} ${t('result.nextStage', { stage: summary.stageId + 1 })}`;
    } else {
      claim3xBtn.classList.add('hidden');
      primaryBtn.innerHTML = `${ICONS.play} ${t('result.retry')}`;
    }

    this.showEl('modal-result');
  }

  private renderHud(snap: HudSnapshot): void {
    const isZh = this.i18n.getLocale() === 'ZH-CN';
    const stageStr = this.i18n.t('lobby.stage', { stage: snap.stageId });
    const biomeStr = isZh ? snap.biomeNameZh : snap.biomeNameEn;
    const goalStr = this.i18n.t('hud.target', { num: formatCubeNumber(snap.recommendedNum) });

    if (stageStr !== this.hudCache.stage) {
      this.hudCache.stage = stageStr;
      this.setText('hud-stage-label', stageStr);
    }
    if (biomeStr !== this.hudCache.biome) {
      this.hudCache.biome = biomeStr;
      this.setText('hud-biome-label', biomeStr);
    }
    if (goalStr !== this.hudCache.goal) {
      this.hudCache.goal = goalStr;
      this.setText('hud-goal-label', goalStr);
    }

    const fill = document.getElementById('hud-progress-fill');
    if (fill) {
      fill.style.transform = `scaleX(${(Math.min(100, Math.max(0, snap.progressPct)) / 100).toFixed(4)})`;
    }

    if (snap.runCrowns !== this.hudCache.crowns) {
      this.hudCache.crowns = snap.runCrowns;
      this.setText('hud-run-crowns', String(snap.runCrowns));
    }
    if (snap.score !== this.hudCache.score) {
      this.hudCache.score = snap.score;
      this.setText('hud-run-score', String(snap.score));
    }
    if (snap.playerNumLabel !== this.hudCache.cube) {
      this.hudCache.cube = snap.playerNumLabel;
      this.setText('hud-cube-badge', snap.playerNumLabel);
    }

    const comboWrap = document.getElementById('hud-combo-wrap');
    if (comboWrap) {
      comboWrap.classList.toggle('hidden', snap.combo < 2);
      if (snap.combo >= 2) {
        const label =
          snap.comboPhase === 'fever'
            ? `${this.i18n.t('hud.fever')} ×${snap.combo}`
            : snap.comboPhase === 'overdrive'
              ? `${this.i18n.t('hud.overdrive')} ×${snap.combo}`
              : this.i18n.t('hud.combo', { count: snap.combo });
        const variant: ArtTextStyleVariant =
          snap.comboPhase === 'fever'
            ? 'combo_fever'
            : snap.comboPhase === 'overdrive'
              ? 'combo_overdrive'
              : 'combo_charge';
        const artKey = `${variant}:${label}`;
        if (artKey !== this.lastComboArtKey) {
          this.lastComboArtKey = artKey;
          const comboEl = document.getElementById('hud-combo-text');
          if (comboEl) {
            comboEl.replaceChildren(
              createArtTextElement(label, variant, { compact: true, fontSize: 38 }),
            );
            comboEl.classList.remove('combo-bump');
            requestAnimationFrame(() => comboEl.classList.add('combo-bump'));
          }
        }
        const comboFill = document.getElementById('hud-combo-fill');
        if (comboFill) {
          comboFill.style.transform = `scaleX(${(Math.min(100, Math.max(0, snap.comboDecayPct)) / 100).toFixed(3)})`;
        }
      } else {
        this.lastComboArtKey = '';
      }
    }

    const activePlay = snap.state === 'playing' || snap.state === 'finish_ramp';
    const showSpeed = activePlay && (snap.comboPhase === 'overdrive' || snap.comboPhase === 'fever');
    const showFever = activePlay && snap.comboPhase === 'fever';
    if (showSpeed !== this.hudCache.speedlines) {
      this.hudCache.speedlines = showSpeed;
      document.getElementById('fx-speedlines')?.classList.toggle('hidden', !showSpeed);
    }
    if (showFever !== this.hudCache.feverBorder) {
      this.hudCache.feverBorder = showFever;
      document.getElementById('fx-fever-border')?.classList.toggle('hidden', !showFever);
    }

    let buffsHtml = '';
    if (snap.shieldRemainingSec > 0) {
      buffsHtml += `<span class="buff-badge">${ICONS.shield} ${snap.shieldRemainingSec.toFixed(1)}s</span>`;
    }
    if (snap.startMagnetRemainingSec > 0) {
      buffsHtml += `<span class="buff-badge">${ICONS.magnet} ${snap.startMagnetRemainingSec.toFixed(1)}s</span>`;
    }
    if (buffsHtml !== this.hudCache.buffs) {
      this.hudCache.buffs = buffsHtml;
      const buffsEl = document.getElementById('hud-buffs');
      if (buffsEl) buffsEl.innerHTML = buffsHtml;
    }

    if (this.debugPerfVisible) {
      this.setText('perf-fps', `${snap.telemetry.fps} FPS`);
      this.setText('perf-draws', `${snap.telemetry.drawCalls} DC`);
      this.setText('perf-cubes', `${snap.telemetry.activeCubes} Cubes`);
    }
  }

  private spawnFloatingPopup(popup: FloatingPopupEvent): void {
    const layer = document.getElementById('popup-layer');
    if (!layer) return;
    // Cap active floating popups to 5 so rapid domino chain smashes never overload mobile compositing
    while (layer.childElementCount >= 5) {
      layer.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `floating-popup popup-${popup.kind}`;
    el.appendChild(
      createArtTextElement(popup.text, popup.kind, {
        customTintHex: popup.colorHex,
      }),
    );

    // Stagger slots so rapid consecutive popups (e.g. double SMASH!) fan out cleanly without overlapping
    const slots = [
      { dx: -9, dy: -6, tilt: -4 },
      { dx: 10, dy: 2, tilt: 3.5 },
      { dx: -6, dy: 8, tilt: -2.5 },
      { dx: 8, dy: -9, tilt: 4 },
    ];
    const slot = slots[this.popupSlotIndex % slots.length]!;
    this.popupSlotIndex += 1;

    const isMajor =
      popup.kind === 'fever' ||
      popup.kind === 'overdrive' ||
      popup.kind === 'milestone' ||
      popup.kind === 'ramp';
    const leftPct = isMajor ? 50 : 50 + slot.dx;
    const topPct = isMajor ? 30 : 38 + slot.dy;
    const tiltDeg = isMajor ? 0 : slot.tilt;

    el.style.left = `${leftPct}%`;
    el.style.top = `${topPct}%`;
    el.style.setProperty('--tilt', `${tiltDeg}deg`);
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), isMajor ? 1150 : 980);
  }

  private refreshLobbyUi(save: CloudSaveData): void {
    const lv = getLevelConfig(save.currentStage);
    const isZh = this.i18n.getLocale() === 'ZH-CN';
    this.setText('lobby-crowns', String(save.crowns));
    this.setText('lobby-best-cube', formatCubeNumber(save.bestCube));
    this.setText(
      'lobby-stage-chip',
      `${this.i18n.t('lobby.stage', { stage: save.currentStage })} • ${isZh ? lv.biomeNameZh : lv.biomeNameEn}`,
    );
    this.setText('lbl-play', this.i18n.t('lobby.play', { stage: save.currentStage }));

    const start2xBtn = document.getElementById('btn-start-2x');
    if (start2xBtn) {
      const armed = this.engine.isStart2xArmed();
      start2xBtn.classList.toggle('armed', armed);
      this.setText('lbl-start-2x', this.i18n.t(armed ? 'lobby.start2xReady' : 'lobby.start2x'));
    }
  }

  private renderUpgradesModal(): void {
    const save = this.engine.getSaveData();
    this.setText('upgrades-crowns', String(save.crowns));
    const list = document.getElementById('upgrades-list')!;
    list.innerHTML = '';

    const trees: Array<{ id: MetaUpgradeTreeId; iconHtml: string; nameKey: string }> = [
      { id: 'startNum', iconHtml: ICONS.cube, nameKey: 'upgrade.startNum.name' },
      { id: 'magnetRadius', iconHtml: ICONS.magnet, nameKey: 'upgrade.magnet.name' },
      { id: 'pushForce', iconHtml: ICONS.smash, nameKey: 'upgrade.push.name' },
    ];

    for (const t of trees) {
      const lv = save.upgrades[t.id];
      const curSpec = getUpgradeSpec(t.id, lv);
      const nextSpec = getNextUpgradeSpec(t.id, lv);

      const row = document.createElement('div');
      row.className = 'upgrade-row';

      const meta = document.createElement('div');
      meta.className = 'upgrade-meta';
      const curValStr = this.i18n.t(curSpec.effectLabelKey, { val: curSpec.effectValue });
      const nextValStr = nextSpec
        ? ` → ${this.i18n.t(nextSpec.effectLabelKey, { val: nextSpec.effectValue })}`
        : '';
      meta.innerHTML = `
        <div class="upgrade-name">${t.iconHtml} ${this.i18n.t(t.nameKey)} (${this.i18n.t('upgrade.lv', { lv })})</div>
        <div class="upgrade-detail">${curValStr}${nextValStr}</div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arcade-btn small-btn';
      if (!nextSpec) {
        btn.textContent = this.i18n.t('upgrade.maxed');
        btn.disabled = true;
        btn.style.opacity = '0.55';
      } else {
        btn.innerHTML = `${ICONS.crown} ${nextSpec.costCrowns}`;
        const canAfford = save.crowns >= nextSpec.costCrowns;
        btn.disabled = !canAfford;
        btn.style.opacity = canAfford ? '1' : '0.45';
        btn.addEventListener('click', () => {
          if (this.engine.purchaseUpgrade(t.id)) {
            this.renderUpgradesModal();
          }
        });
      }

      row.appendChild(meta);
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  private renderSkinsModal(): void {
    const save = this.engine.getSaveData();
    this.setText('skins-crowns', String(save.crowns));
    const grid = document.getElementById('skins-grid')!;
    grid.innerHTML = '';

    const swatchStyles: Record<SkinId, string> = {
      nintendo_jelly: 'linear-gradient(135deg, #FF9F43, #FF6B6B)',
      ceramic_glaze: 'linear-gradient(135deg, #74B9FF, #A29BFE)',
      nordic_wood: 'linear-gradient(135deg, #D9A066, #9E6B3B)',
      neon_cyber: 'linear-gradient(135deg, #1E1B4B, #00F5D4)',
      royal_gold: 'linear-gradient(135deg, #FFF5B8 0%, #FFD147 45%, #B87300 100%)',
      cosmic_prism: 'linear-gradient(135deg, #190B3D 0%, #8A4FFF 45%, #00F5FF 100%)',
    };

    for (const skinId of SKIN_ORDER) {
      const spec = SKIN_CONFIGS[skinId];
      const meetsScore = !spec.unlockMinScore || save.bestScore >= spec.unlockMinScore;
      const owned = save.unlockedSkins.includes(skinId) || (Boolean(spec.unlockMinScore) && meetsScore);
      const equipped = save.selectedSkin === skinId;

      const card = document.createElement('div');
      card.className = `skin-card${equipped ? ' equipped' : ''}`;
      card.innerHTML = `
        <div class="skin-swatch" style="background:${swatchStyles[skinId]}">2048</div>
        <div class="skin-name">${this.i18n.t(spec.nameKey)}</div>
        <div class="skin-desc">${this.i18n.t(spec.descKey)}</div>
      `;

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'arcade-btn small-btn';

      if (equipped) {
        actionBtn.textContent = this.i18n.t('skin.equipped');
        actionBtn.disabled = true;
        actionBtn.style.background = 'linear-gradient(180deg, #3df28b, #10b95e)';
      } else if (owned) {
        actionBtn.textContent = this.i18n.t('skin.equip');
        actionBtn.addEventListener('click', () => {
          this.engine.equipSkin(skinId);
          this.renderSkinsModal();
        });
      } else if (spec.unlockMinScore) {
        actionBtn.innerHTML = `${ICONS.star} ${this.i18n.t('skin.needScore', { score: spec.unlockMinScore.toLocaleString() })}`;
        actionBtn.disabled = true;
        actionBtn.style.opacity = '0.52';
      } else {
        actionBtn.innerHTML = `${ICONS.crown} ${spec.unlockCostCrowns}`;
        actionBtn.disabled = save.crowns < spec.unlockCostCrowns;
        actionBtn.style.opacity = save.crowns >= spec.unlockCostCrowns ? '1' : '0.45';
        actionBtn.addEventListener('click', () => {
          if (this.engine.equipSkin(skinId)) {
            this.renderSkinsModal();
          }
        });
      }
      card.appendChild(actionBtn);

      if (!owned && spec.trialEligible) {
        const trialBtn = document.createElement('button');
        trialBtn.type = 'button';
        trialBtn.className = 'arcade-btn small-btn';
        trialBtn.style.background = 'linear-gradient(180deg, #ffd166, #ff8c32)';
        trialBtn.innerHTML = `${ICONS.video} ${this.i18n.t('skin.tryAd')}`;
        trialBtn.addEventListener('click', async () => {
          const res = await this.platform.showRewardedVideo('RV_SKIN_TRY');
          if (res.rewarded) {
            this.iaa.recordRewardedVideoWatched();
            this.engine.setTrialSkin(skinId);
            this.hideEl('modal-skins');
          }
        });
        card.appendChild(trialBtn);
      }

      grid.appendChild(card);
    }
  }

  /**
   * 100% Client-Side Trophy League & Rival Ladder (powered by CrazyGames Data SDK save!).
   * Zero backend dependency, zero offline errors!
   */
  private renderTrophyLeagueModal(): void {
    const save = this.engine.getSaveData();
    const isZh = this.i18n.getLocale() === 'ZH-CN';

    const leagueTier =
      save.bestCube >= 65536
        ? isZh ? '2048 传奇' : '2048 LEGEND'
        : save.bestCube >= 8192
          ? isZh ? '钻石大师' : 'DIAMOND'
          : save.bestCube >= 2048
            ? isZh ? '黄金冲刺者' : 'GOLD'
            : save.bestCube >= 256
              ? isZh ? '白银达人' : 'SILVER'
              : isZh ? '青铜新秀' : 'BRONZE';

    this.setText('lb-tier-badge', leagueTier);
    this.setText(
      'lb-status',
      isZh
        ? `CrazyGames 云存档已同步 • 最高关卡: 第 ${save.highestStage} 关`
        : `CrazyGames Cloud Data Synced • Highest Stage: ${save.highestStage}`,
    );

    const playerName = this.currentUser?.displayName ?? 'YOU';
    const combined: LeagueRival[] = [
      ...TROPHY_RIVALS,
      {
        displayName: `${playerName} (${isZh ? '我' : 'YOU'})`,
        maxCube: save.bestCube,
        score: save.bestScore,
        isPlayer: true,
      },
    ].sort((a, b) => b.score - a.score || b.maxCube - a.maxCube);

    const rows = combined
      .map(
        (e, i) =>
          `<tr class="${e.isPlayer ? 'me-row' : ''}"><td>#${i + 1}</td><td>${this.escapeHtml(e.displayName)}</td><td>${formatCubeNumber(e.maxCube)}</td><td>${e.score.toLocaleString()}</td></tr>`,
      )
      .join('');

    const wrap = document.getElementById('lb-table-wrap')!;
    wrap.innerHTML = `
      <table class="lb-table">
        <thead>
          <tr>
            <th>${this.i18n.t('leaderboard.rank')}</th>
            <th>${this.i18n.t('leaderboard.player')}</th>
            <th>${this.i18n.t('leaderboard.cube')}</th>
            <th>${this.i18n.t('leaderboard.score')}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  private refreshSettingsModal(): void {
    const muted = this.engine.audio.isMuted();
    this.setText('btn-toggle-audio', this.i18n.t(muted ? 'settings.off' : 'settings.on'));
    this.setText('btn-toggle-lang', this.i18n.getLocale() === 'EN' ? 'English' : '简体中文');
    this.setText(
      'btn-toggle-debug',
      this.i18n.t(this.debugPerfVisible ? 'settings.on' : 'settings.off'),
    );
    const adNote = document.getElementById('settings-adblock-note');
    if (adNote) {
      const blocked = this.platform.isAdBlockDetected();
      adNote.classList.toggle('hidden', !blocked);
      adNote.textContent = this.i18n.t('settings.adblock');
    }
  }

  private applyLocalizedTexts(): void {
    const t = (k: string) => this.i18n.t(k);
    const isZh = this.i18n.getLocale() === 'ZH-CN';
    this.setText('lobby-studio', t('app.studio'));
    this.setText('lobby-drag-hint', t('lobby.dragHint'));
    this.setText('lbl-nav-upgrades', t('lobby.upgrades'));
    this.setText('lbl-nav-skins', t('lobby.skins'));
    this.setText('lbl-nav-leaderboard', isZh ? '段位杯赛' : 'LEAGUE');
    this.setText('pause-title', t('pause.title'));
    this.setText('btn-resume', t('pause.resume'));
    this.setText('btn-restart', t('pause.restart'));
    this.setText('btn-pause-home', t('pause.lobby'));
    this.setText('upgrades-title', t('upgrade.title'));
    this.setText('skins-title', t('skin.title'));
    this.setText('lb-title', isZh ? '奖杯段位榜' : 'TROPHY LEAGUE');
    this.setText('settings-title', t('settings.title'));
    this.setText('lbl-set-audio', t('settings.audio'));
    this.setText('lbl-set-lang', t('settings.language'));
    this.setText('lbl-set-debug', t('settings.debug'));
    this.setText('btn-close-upgrades', t('settings.close'));
    this.setText('btn-close-skins', t('settings.close'));
    this.setText('btn-close-leaderboard', t('settings.close'));
    this.setText('btn-close-settings', t('settings.close'));
    this.setText('lbl-res-cube', t('result.finalCube'));
    this.setText('lbl-res-mult', t('result.multiplier'));
    this.setText('lbl-res-crowns', t('result.crownsEarned'));
    this.setText('lbl-res-combo', t('result.maxCombo'));
    this.setText('btn-result-home', t('result.backHome'));
    document.getElementById('lobby-zh-banner')?.classList.toggle('hidden', !isZh);
  }

  private onClick(id: string, handler: () => void | Promise<void>): void {
    document.getElementById(id)?.addEventListener('click', () => {
      this.engine.audio.unlock();
      this.engine.audio.playUiClick();
      void handler();
    });
  }

  private setText(id: string, text: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  private showEl(id: string): void {
    document.getElementById(id)?.classList.remove('hidden');
  }

  private hideEl(id: string): void {
    document.getElementById(id)?.classList.add('hidden');
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

const app = new CubeDashWebApp();
void app.bootstrap();
