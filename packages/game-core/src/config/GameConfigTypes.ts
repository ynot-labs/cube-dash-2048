export type LocaleCode = 'EN' | 'ZH-CN';

export type BiomeId =
  | 'CandleKingdom'
  | 'CeramicPalace'
  | 'NordicWood'
  | 'NeonJelly';

export type SkinId =
  | 'nintendo_jelly'
  | 'ceramic_glaze'
  | 'nordic_wood'
  | 'neon_cyber'
  | 'royal_gold'
  | 'cosmic_prism';

export type ObstacleType =
  | 'sawblade'
  | 'spikes'
  | 'slider'
  | 'spinner'
  | 'hammer'
  | 'laser'
  | 'jumppad'
  | 'boostpad';

export type ComboPhaseId = 'base' | 'charge' | 'overdrive' | 'fever';

export type MetaUpgradeTreeId = 'startNum' | 'magnetRadius' | 'pushForce';

export type IaaPlacementId =
  | 'RV_REVIVE'
  | 'RV_START_2X'
  | 'RV_WIN_3X'
  | 'RV_SKIN_TRY'
  | 'IV_POST_RUN'
  | 'BN_LOBBY';

export type AnalyticsEventName =
  | 'game_launch'
  | 'level_start'
  | 'cube_merge'
  | 'obstacle_hit'
  | 'level_fail'
  | 'level_clear'
  | 'ad_impression'
  | 'meta_upgrade';

export type MilestoneKind = 'none' | 'minor' | 'medium' | 'major' | 'epic';

export interface CubeTierSpec {
  readonly tier: number;
  readonly label: string;
  readonly value: number;
  readonly hexColor: string;
  readonly textHexColor: string;
  readonly baseCrownReward: number;
  readonly massWeight: number;
  readonly milestone: MilestoneKind;
  readonly mergePitchHz: number;
}

export interface MetaUpgradeLevelSpec {
  readonly level: number;
  readonly effectValue: number;
  readonly effectLabelKey: string;
  readonly costCrowns: number;
  readonly cumulativeCrowns: number;
}

export interface ComboPhaseSpec {
  readonly id: ComboPhaseId;
  readonly minCombo: number;
  readonly maxCombo: number;
  readonly speedBonusMin: number;
  readonly speedBonusMax: number;
  readonly fovMin: number;
  readonly fovMax: number;
  readonly crownMultiplierBase: number;
  readonly crownMultiplierMax: number;
}

export interface LevelSpec {
  readonly stageId: number;
  readonly biomeId: BiomeId;
  readonly biomeNameEn: string;
  readonly biomeNameZh: string;
  readonly trackLength: number;
  readonly baseSpeed: number;
  readonly narrowRatio: number;
  readonly obstacles: readonly ObstacleType[];
  readonly streamDistance: number;
  readonly maxFinishMultiplier: number;
  readonly recommendedNum: number;
  readonly estimatedDurationSec: number;
  readonly hasGaps: boolean;
  readonly isAdvanced: boolean;
}

export interface BiomeVisualSpec {
  readonly id: BiomeId;
  readonly nameKey: string;
  readonly skyTopHex: string;
  readonly skyBottomHex: string;
  readonly fogHex: string;
  readonly hemiSkyHex: string;
  readonly hemiGroundHex: string;
  readonly sunHex: string;
  readonly sunIntensity: number;
  readonly trackMainHex: string;
  readonly trackStripeHex: string;
  readonly trackNarrowHex: string;
  readonly guardrailHex: string;
  readonly guardrailGlowHex: string;
  readonly decorPrimaryHex: string;
  readonly decorSecondaryHex: string;
  readonly decorAccentHex: string;
}

export interface SkinMaterialSpec {
  readonly id: SkinId;
  readonly nameKey: string;
  readonly descKey: string;
  readonly unlockCostCrowns: number;
  /** Optional high-score mastery unlock requirement (e.g. 50,000 / 150,000 Best Score). */
  readonly unlockMinScore?: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly clearcoat: number;
  readonly clearcoatRoughness: number;
  readonly emissiveIntensity: number;
  readonly rimGlowStrength: number;
  readonly woodGrainStrength: number;
  readonly trialEligible: boolean;
}

export interface AudioAssetSpec {
  readonly id: string;
  readonly category: 'bgm' | 'sfx';
  readonly name: string;
  readonly estimatedKb: number;
  readonly subpackage: 'main' | 'sub2';
}

export interface IaaPlacementSpec {
  readonly id: IaaPlacementId;
  readonly adType: 'rewarded' | 'interstitial' | 'banner';
  readonly maxPerRun: number | null;
  readonly cooldownSec: number;
}

export interface MetaUpgradeLevels {
  startNum: number;
  magnetRadius: number;
  pushForce: number;
}

export interface CloudSaveData {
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
  selectedSkin: SkinId;
  unlockedSkins: SkinId[];
  upgrades: MetaUpgradeLevels;
  locale: LocaleCode;
  muted: boolean;
}

export interface RemoteConfigPayload {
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

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  score: number;
  maxCube: number;
  stageReached: number;
  platform: string;
  updatedAt: number;
}

export interface RunTelemetrySummary {
  stageId: number;
  startNum: number;
  finalNum: number;
  maxCube: number;
  score: number;
  crownsEarned: number;
  maxCombo: number;
  mergeCount: number;
  smashCount: number;
  multReached: number;
  durationMs: number;
  cleared: boolean;
  failReason: 'none' | 'fall' | 'hazard';
  progressPct: number;
}

export const DEFAULT_REMOTE_CONFIG: RemoteConfigPayload = {
  version: '1.0.0',
  updatedAt: 0,
  interstitialExemptRuns: 3,
  interstitialCooldownSec: 60,
  interstitialRunInterval: 2,
  crownMultiplierGlobal: 1.0,
  rvWinMultiplier: 3,
  rvStartMagnetSec: 10,
  rvReviveShieldSec: 3,
  featureFlags: {
    feverMagnetBeam: true,
    globalLeaderboard: true,
    skinTrialPrompt: true,
  },
};

export function createDefaultSaveData(locale: LocaleCode = 'EN'): CloudSaveData {
  return {
    version: 1,
    updatedAt: Date.now(),
    crowns: 0,
    currentStage: 1,
    highestStage: 1,
    bestCube: 2,
    bestScore: 0,
    totalRuns: 0,
    totalMerges: 0,
    totalSmashes: 0,
    selectedSkin: 'nintendo_jelly',
    unlockedSkins: ['nintendo_jelly'],
    upgrades: {
      startNum: 1,
      magnetRadius: 1,
      pushForce: 1,
    },
    locale,
    muted: false,
  };
}
