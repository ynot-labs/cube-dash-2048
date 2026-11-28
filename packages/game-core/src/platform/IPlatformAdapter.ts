import {
  AnalyticsEventName,
  CloudSaveData,
  DEFAULT_REMOTE_CONFIG,
  IaaPlacementId,
  LeaderboardEntry,
  RemoteConfigPayload,
  RunTelemetrySummary,
} from '../config/GameConfigTypes.js';

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'warning';

export interface PlatformUserData {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarUrl?: string;
  readonly isGuest: boolean;
  readonly platform: 'crazygames' | 'web' | 'wechat' | 'ios' | 'android';
}

export interface AdResult {
  readonly shown: boolean;
  readonly rewarded: boolean;
  readonly adBlocked?: boolean;
  readonly errorReason?: string;
}

/**
 * Clean platform adapter contract designed so P1 (CrazyGames Web),
 * P2 (WeChat Minigame), and P3 (Capacitor iOS/Android) plug in seamlessly
 * without ever modifying packages/game-core.
 */
export interface IPlatformAdapter {
  init(): Promise<void>;
  getPlatformName(): PlatformUserData['platform'];
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  showInterstitial(placementId?: IaaPlacementId): Promise<AdResult>;
  showRewardedVideo(placementId: IaaPlacementId): Promise<AdResult>;
  showBanner?(containerId: string): Promise<void>;
  hideBanner?(): void;
  triggerHaptic(style: HapticStyle): void;
  getUserData(): Promise<PlatformUserData>;
  saveCloudData(data: CloudSaveData): Promise<boolean>;
  loadCloudData(): Promise<CloudSaveData | null>;
  isAdBlockDetected?(): boolean;
  trackEvent?(event: AnalyticsEventName, params: Record<string, string | number | boolean>): void;
  onAudioMuteRequested?(cb: (muted: boolean) => void): () => void;
}

/**
 * IAA Ad Frequency Cap Controller enforcing the official sheet rules:
 * - First 3 runs strictly exempt from Interstitial (IV_POST_RUN).
 * - After that, at most once every 2 runs AND cooldown >= 60s.
 * - Watching any Rewarded Video waives the next Interstitial.
 * - RV_REVIVE strictly max 1 per run.
 */
export class IaaFrequencyController {
  private lastInterstitialAtMs = 0;
  private runsSinceInterstitial = 0;
  private watchedRvThisRun = false;
  private revivesUsedThisRun = 0;

  public onRunStart(): void {
    this.watchedRvThisRun = false;
    this.revivesUsedThisRun = 0;
  }

  public canUseRevive(): boolean {
    return this.revivesUsedThisRun < 1;
  }

  public recordReviveUsed(): void {
    this.revivesUsedThisRun += 1;
    this.watchedRvThisRun = true;
  }

  public recordRewardedVideoWatched(): void {
    this.watchedRvThisRun = true;
  }

  public shouldShowPostRunInterstitial(
    totalRunsCompleted: number,
    remoteConfig: RemoteConfigPayload = DEFAULT_REMOTE_CONFIG,
    nowMs: number = Date.now(),
  ): boolean {
    if (totalRunsCompleted <= remoteConfig.interstitialExemptRuns) {
      return false;
    }
    if (this.watchedRvThisRun) {
      return false;
    }
    this.runsSinceInterstitial += 1;
    if (this.runsSinceInterstitial < remoteConfig.interstitialRunInterval) {
      return false;
    }
    const elapsedSec = (nowMs - this.lastInterstitialAtMs) / 1000;
    if (this.lastInterstitialAtMs > 0 && elapsedSec < remoteConfig.interstitialCooldownSec) {
      return false;
    }
    return true;
  }

  public recordInterstitialShown(nowMs: number = Date.now()): void {
    this.lastInterstitialAtMs = nowMs;
    this.runsSinceInterstitial = 0;
  }
}

export interface LeaderboardResponse {
  readonly scope: 'global' | 'weekly';
  readonly weekKey?: string;
  readonly entries: LeaderboardEntry[];
  readonly playerRank?: LeaderboardEntry | null;
}

/**
 * Production REST client for services/backend-cf (Cloudflare Workers + D1 + KV).
 * Signs leaderboard runs with HMAC-SHA256 using Web Crypto API.
 */
export class BackendApiClient {
  private readonly baseUrl: string;
  private readonly signingSalt: string;
  private authToken: string | null = null;

  constructor(baseUrl: string, signingSalt: string = 'playgod-cubedash-2048-v1') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.signingSalt = signingSalt;
  }

  public isConfigured(): boolean {
    return this.baseUrl.length > 0;
  }

  public async login(user: PlatformUserData): Promise<string | null> {
    if (!this.isConfigured()) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: user.platform === 'crazygames' && !user.isGuest ? 'crazygames' : 'guest',
          externalId: user.userId,
          displayName: user.displayName,
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { token?: string };
      if (json.token) {
        this.authToken = json.token;
        return json.token;
      }
      return null;
    } catch {
      return null;
    }
  }

  public async fetchRemoteConfig(): Promise<RemoteConfigPayload> {
    if (!this.isConfigured()) return DEFAULT_REMOTE_CONFIG;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/remote-config`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return DEFAULT_REMOTE_CONFIG;
      const json = (await res.json()) as Partial<RemoteConfigPayload>;
      return {
        ...DEFAULT_REMOTE_CONFIG,
        ...json,
        featureFlags: {
          ...DEFAULT_REMOTE_CONFIG.featureFlags,
          ...(json.featureFlags ?? {}),
        },
      };
    } catch {
      return DEFAULT_REMOTE_CONFIG;
    }
  }

  public async loadCloudSave(): Promise<CloudSaveData | null> {
    if (!this.isConfigured() || !this.authToken) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/user/save`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.authToken}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { save?: CloudSaveData | null };
      return json.save ?? null;
    } catch {
      return null;
    }
  }

  public async syncCloudSave(save: CloudSaveData): Promise<CloudSaveData | null> {
    if (!this.isConfigured() || !this.authToken) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/user/save`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ save }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { save?: CloudSaveData };
      return json.save ?? null;
    } catch {
      return null;
    }
  }

  public async submitRunScore(summary: RunTelemetrySummary): Promise<boolean> {
    if (!this.isConfigured() || !this.authToken) return false;
    try {
      const timestamp = Date.now();
      const canonical = [
        summary.stageId,
        summary.startNum,
        summary.maxCube,
        summary.score,
        summary.mergeCount,
        summary.smashCount,
        summary.multReached,
        summary.durationMs,
        timestamp,
      ].join(':');
      const signature = await this.computeHmacHex(canonical);
      const res = await fetch(`${this.baseUrl}/api/v1/leaderboard/submit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          stageId: summary.stageId,
          startNum: summary.startNum,
          maxCube: summary.maxCube,
          score: summary.score,
          mergeCount: summary.mergeCount,
          smashCount: summary.smashCount,
          multReached: summary.multReached,
          maxCombo: summary.maxCombo,
          durationMs: summary.durationMs,
          timestamp,
          signature,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async fetchLeaderboard(
    scope: 'global' | 'weekly' = 'global',
    limit: number = 100,
    offset: number = 0,
  ): Promise<LeaderboardResponse | null> {
    if (!this.isConfigured()) return null;
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.authToken) {
        headers.Authorization = `Bearer ${this.authToken}`;
      }
      const res = await fetch(
        `${this.baseUrl}/api/v1/leaderboard/global?scope=${scope}&limit=${limit}&offset=${offset}`,
        { method: 'GET', headers },
      );
      if (!res.ok) return null;
      return (await res.json()) as LeaderboardResponse;
    } catch {
      return null;
    }
  }

  private async computeHmacHex(message: string): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(`${this.signingSalt}:${this.authToken ?? ''}`);
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sigBuf = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
    const bytes = new Uint8Array(sigBuf);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i]!.toString(16).padStart(2, '0');
    }
    return hex;
  }
}
