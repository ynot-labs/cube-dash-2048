export interface Env {
  DB: D1Database;
  REMOTE_CONFIG_KV: KVNamespace;
  JWT_SECRET: string;
  RUN_SIGNING_SALT: string;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
}

export interface JwtPayload {
  sub: string;
  provider: 'crazygames' | 'guest' | 'wechat' | 'apple' | 'google';
  name: string;
  iat: number;
  exp: number;
}

export interface CloudSavePayload {
  version: number;
  updatedAt: number;
  crowns: number;
  currentStage: number;
  highestStage: number;
  bestCube: number;
  bestScore: number;
  totalRuns: number;
  totalMerges: number;
  totalSmashes: number;
  selectedSkin: string;
  unlockedSkins: string[];
  upgrades: {
    startNum: number;
    magnetRadius: number;
    pushForce: number;
  };
  locale: 'EN' | 'ZH-CN';
  muted: boolean;
}

export interface LeaderboardSubmitRequest {
  stageId: number;
  startNum: number;
  maxCube: number;
  score: number;
  mergeCount: number;
  smashCount: number;
  multReached: number;
  maxCombo: number;
  durationMs: number;
  timestamp: number;
  signature: string;
}

export interface RemoteConfigDocument {
  version: string;
  updatedAt: number;
  interstitialExemptRuns: number;
  interstitialCooldownSec: number;
  interstitialRunInterval: number;
  crownMultiplierGlobal: number;
  rvWinMultiplier: number;
  rvStartMagnetSec: number;
  rvReviveShieldSec: number;
  featureFlags: {
    feverMagnetBeam: boolean;
    globalLeaderboard: boolean;
    skinTrialPrompt: boolean;
  };
}
