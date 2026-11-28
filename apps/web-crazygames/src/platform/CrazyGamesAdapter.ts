import {
  AdResult,
  AnalyticsEventName,
  CloudSaveData,
  HapticStyle,
  IaaPlacementId,
  IPlatformAdapter,
  PlatformUserData,
} from '@playgod/game-core';

interface CrazyGamesSdkV3 {
  init(): Promise<void>;
  environment: 'crazygames' | 'local' | 'disabled';
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
    loadingStart?(): void;
    loadingStop?(): void;
    settings?: {
      muteAudio?: boolean;
      disableChat?: boolean;
    };
    addSettingsChangeListener?(listener: (settings: { muteAudio?: boolean }) => void): void;
  };
  ad: {
    requestAd(
      type: 'midgame' | 'rewarded',
      callbacks: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (error: unknown) => void;
      },
    ): void;
    hasAdblock(): Promise<boolean>;
  };
  banner?: {
    requestResponsiveBanner(containerId: string): Promise<void>;
    clearAllBanners(): void;
  };
  user?: {
    getUser(): Promise<{ username?: string; profilePictureUrl?: string } | null>;
  };
  data?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem?(key: string): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSdkV3;
    };
  }
}

const SAVE_STORAGE_KEY = 'playgod_cubedash2048_save_v2';
const GUEST_ID_KEY = 'playgod_cubedash2048_guest_v2';

/**
 * 100% Pure Frontend CrazyGames SDK v3 Platform Adapter (ZERO Backend Server Required!).
 * - Cloud Save Persistence: Powered directly by `CrazyGames.SDK.data` (auto-syncs across
 *   devices for CrazyGames accounts) with seamless `localStorage` mirror fallback.
 * - Loading Lifecycle: Fires `loadingStart()` / `loadingStop()`.
 * - Gameplay & Ads: Idempotent `gameplayStart()` / `gameplayStop()`, `happytime()`,
 *   automatic ad audio mute/resume, AdBlock graceful fallback, and Lobby/Pause-only Banners.
 */
export class CrazyGamesAdapter implements IPlatformAdapter {
  private sdk: CrazyGamesSdkV3 | null = null;
  private isCrazyEnv = false;
  private adBlockDetected = false;
  private gameplayActive = false;
  private platformMuted = false;
  private readonly muteListeners = new Set<(muted: boolean) => void>();

  public async init(): Promise<void> {
    const candidate = window.CrazyGames?.SDK;
    if (candidate) {
      try {
        await candidate.init();
        this.sdk = candidate;
        this.isCrazyEnv = candidate.environment === 'crazygames' || candidate.environment === 'local';
        if (candidate.game.settings?.muteAudio) {
          this.platformMuted = true;
          this.notifyMute(true);
        }
        candidate.game.addSettingsChangeListener?.((settings) => {
          if (typeof settings?.muteAudio === 'boolean') {
            this.platformMuted = settings.muteAudio;
            this.notifyMute(settings.muteAudio);
          }
        });
        try {
          this.adBlockDetected = await candidate.ad.hasAdblock();
        } catch {
          this.adBlockDetected = false;
        }
      } catch {
        this.sdk = null;
        this.isCrazyEnv = false;
      }
    }
  }

  public loadingStart(): void {
    try {
      this.sdk?.game.loadingStart?.();
    } catch {
      // Safe no-op
    }
  }

  public loadingStop(): void {
    try {
      this.sdk?.game.loadingStop?.();
    } catch {
      // Safe no-op
    }
  }

  public getPlatformName(): PlatformUserData['platform'] {
    return this.isCrazyEnv ? 'crazygames' : 'web';
  }

  public isAdBlockDetected(): boolean {
    return this.adBlockDetected;
  }

  public onAudioMuteRequested(cb: (muted: boolean) => void): () => void {
    this.muteListeners.add(cb);
    if (this.platformMuted) {
      cb(true);
    }
    return () => {
      this.muteListeners.delete(cb);
    };
  }

  private notifyMute(muted: boolean): void {
    for (const cb of this.muteListeners) {
      cb(muted);
    }
  }

  public gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this.hideBanner();
    try {
      this.sdk?.game.gameplayStart();
    } catch {
      // Safe no-op
    }
  }

  public gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.sdk?.game.gameplayStop();
    } catch {
      // Safe no-op
    }
  }

  public happytime(): void {
    try {
      this.sdk?.game.happytime();
    } catch {
      // Safe no-op
    }
  }

  public async showInterstitial(placementId: IaaPlacementId = 'IV_POST_RUN'): Promise<AdResult> {
    if (!this.sdk || !this.isCrazyEnv || this.adBlockDetected) {
      return { shown: false, rewarded: false, adBlocked: this.adBlockDetected };
    }

    return new Promise<AdResult>((resolve) => {
      let settled = false;
      const finish = (result: AdResult) => {
        if (settled) return;
        settled = true;
        this.notifyMute(this.platformMuted);
        resolve(result);
      };

      try {
        this.sdk!.ad.requestAd('midgame', {
          adStarted: () => {
            this.gameplayStop();
            this.notifyMute(true);
          },
          adFinished: () => {
            this.trackEvent('ad_impression', {
              ad_type: 'iv',
              placement_id: placementId,
              stage_id: 0,
              ecpm_est: 4.5,
            });
            finish({ shown: true, rewarded: true });
          },
          adError: (err) => {
            finish({
              shown: false,
              rewarded: false,
              adBlocked: this.adBlockDetected,
              errorReason: String(err ?? 'adError'),
            });
          },
        });
      } catch (err) {
        finish({ shown: false, rewarded: false, errorReason: String(err) });
      }
    });
  }

  public async showRewardedVideo(placementId: IaaPlacementId): Promise<AdResult> {
    if (!this.sdk || !this.isCrazyEnv) {
      this.trackEvent('ad_impression', {
        ad_type: 'rv',
        placement_id: placementId,
        stage_id: 0,
        ecpm_est: 12.0,
      });
      return { shown: true, rewarded: true, adBlocked: this.adBlockDetected };
    }

    if (this.adBlockDetected) {
      return { shown: false, rewarded: false, adBlocked: true, errorReason: 'adblock' };
    }

    return new Promise<AdResult>((resolve) => {
      let settled = false;
      const finish = (result: AdResult) => {
        if (settled) return;
        settled = true;
        this.notifyMute(this.platformMuted);
        resolve(result);
      };

      try {
        this.sdk!.ad.requestAd('rewarded', {
          adStarted: () => {
            this.gameplayStop();
            this.notifyMute(true);
          },
          adFinished: () => {
            this.trackEvent('ad_impression', {
              ad_type: 'rv',
              placement_id: placementId,
              stage_id: 0,
              ecpm_est: 12.0,
            });
            finish({ shown: true, rewarded: true });
          },
          adError: (err) => {
            const msg = String(err ?? 'adError');
            const isBlocked = msg.toLowerCase().includes('adblock');
            if (isBlocked) this.adBlockDetected = true;
            finish({
              shown: false,
              rewarded: false,
              adBlocked: isBlocked,
              errorReason: msg,
            });
          },
        });
      } catch (err) {
        finish({ shown: false, rewarded: false, errorReason: String(err) });
      }
    });
  }

  public async showBanner(containerId: string): Promise<void> {
    if (this.gameplayActive || !this.sdk?.banner || !this.isCrazyEnv || this.adBlockDetected) {
      return;
    }
    try {
      await this.sdk.banner.requestResponsiveBanner(containerId);
      this.trackEvent('ad_impression', {
        ad_type: 'bn',
        placement_id: 'BN_LOBBY',
        stage_id: 0,
        ecpm_est: 0.9,
      });
    } catch {
      // Non-fatal
    }
  }

  public hideBanner(): void {
    try {
      this.sdk?.banner?.clearAllBanners();
    } catch {
      // Safe no-op
    }
  }

  public triggerHaptic(style: HapticStyle): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern =
        style === 'heavy' ? 28 : style === 'medium' ? 16 : style === 'success' ? [12, 24, 16] : 8;
      try {
        navigator.vibrate(pattern);
      } catch {
        // Unsupported
      }
    }
  }

  public async getUserData(): Promise<PlatformUserData> {
    try {
      const cgUser = await this.sdk?.user?.getUser();
      if (cgUser?.username) {
        return {
          userId: `cg_${cgUser.username}`,
          displayName: cgUser.username,
          avatarUrl: cgUser.profilePictureUrl,
          isGuest: false,
          platform: 'crazygames',
        };
      }
    } catch {
      // Guest fallback
    }

    let guestId = this.safeLocalGet(GUEST_ID_KEY);
    if (!guestId) {
      guestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `guest_${crypto.randomUUID()}`
          : `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      this.safeLocalSet(GUEST_ID_KEY, guestId);
    }

    return {
      userId: guestId,
      displayName: `Runner-${guestId.slice(-4).toUpperCase()}`,
      isGuest: true,
      platform: this.getPlatformName(),
    };
  }

  /** Persists directly to CrazyGames SDK v3 Data module + localStorage mirror. */
  public async saveCloudData(data: CloudSaveData): Promise<boolean> {
    const serialized = JSON.stringify(data);
    this.safeLocalSet(SAVE_STORAGE_KEY, serialized);
    try {
      this.sdk?.data?.setItem(SAVE_STORAGE_KEY, serialized);
      return true;
    } catch {
      return false;
    }
  }

  /** Loads newest save between CrazyGames SDK v3 Data module and localStorage. */
  public async loadCloudData(): Promise<CloudSaveData | null> {
    const candidates: CloudSaveData[] = [];

    // Also migrate v1 saves gracefully if user already played earlier
    for (const key of [SAVE_STORAGE_KEY, 'playgod_cubedash2048_save_v1']) {
      const localRaw = this.safeLocalGet(key);
      if (localRaw) {
        const parsed = this.tryParseSave(localRaw);
        if (parsed) candidates.push(parsed);
      }
      try {
        const cgRaw = this.sdk?.data?.getItem(key);
        if (cgRaw) {
          const parsed = this.tryParseSave(cgRaw);
          if (parsed) candidates.push(parsed);
        }
      } catch {
        // Ignore
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.version - a.version) || (b.updatedAt - a.updatedAt));
    return candidates[0]!;
  }

  public trackEvent(
    event: AnalyticsEventName,
    params: Record<string, string | number | boolean>,
  ): void {
    if (import.meta.env.DEV) {
      console.debug(`[PlayGod Analytics] ${event}`, params);
    }
  }

  private tryParseSave(raw: string): CloudSaveData | null {
    try {
      const parsed = JSON.parse(raw) as CloudSaveData;
      if (parsed && typeof parsed.crowns === 'number' && parsed.upgrades) {
        return parsed;
      }
    } catch {
      // Corrupted
    }
    return null;
  }

  private safeLocalGet(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private safeLocalSet(key: string, val: string): void {
    try {
      window.localStorage.setItem(key, val);
    } catch {
      // Private mode
    }
  }
}
