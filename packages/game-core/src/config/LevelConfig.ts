import {
  ComboPhaseId,
  ComboPhaseSpec,
  CubeTierSpec,
  LevelSpec,
  MetaUpgradeLevelSpec,
  MetaUpgradeTreeId,
} from './GameConfigTypes.js';

/**
 * Official 2048 Cube Tier Ladder (Tier 1 ~ Tier 20 + Master Extended Tier 21 ~ 24).
 * Strictly inherited from Google Sheet: 1_核心数值与成长表 Module A.
 */
export const CUBE_TIERS: readonly CubeTierSpec[] = [
  { tier: 1, label: '2', value: 2, hexColor: '#FF8C32', textHexColor: '#FFFFFF', baseCrownReward: 15, massWeight: 1.0, milestone: 'none', mergePitchHz: 523.25 },
  { tier: 2, label: '4', value: 4, hexColor: '#5CD62E', textHexColor: '#FFFFFF', baseCrownReward: 23, massWeight: 1.2, milestone: 'none', mergePitchHz: 587.33 },
  { tier: 3, label: '8', value: 8, hexColor: '#8A4FFF', textHexColor: '#FFFFFF', baseCrownReward: 31, massWeight: 1.4, milestone: 'none', mergePitchHz: 659.25 },
  { tier: 4, label: '16', value: 16, hexColor: '#2896FF', textHexColor: '#FFFFFF', baseCrownReward: 39, massWeight: 1.6, milestone: 'none', mergePitchHz: 783.99 },
  { tier: 5, label: '32', value: 32, hexColor: '#14C37A', textHexColor: '#FFFFFF', baseCrownReward: 47, massWeight: 1.8, milestone: 'none', mergePitchHz: 880.0 },
  { tier: 6, label: '64', value: 64, hexColor: '#FFB81C', textHexColor: '#2B1B00', baseCrownReward: 55, massWeight: 2.0, milestone: 'minor', mergePitchHz: 1046.5 },
  { tier: 7, label: '128', value: 128, hexColor: '#FF4757', textHexColor: '#FFFFFF', baseCrownReward: 63, massWeight: 2.2, milestone: 'none', mergePitchHz: 1174.66 },
  { tier: 8, label: '256', value: 256, hexColor: '#3B5BFF', textHexColor: '#FFFFFF', baseCrownReward: 71, massWeight: 2.5, milestone: 'medium', mergePitchHz: 1318.5 },
  { tier: 9, label: '512', value: 512, hexColor: '#FF4D94', textHexColor: '#FFFFFF', baseCrownReward: 79, massWeight: 2.8, milestone: 'none', mergePitchHz: 1567.98 },
  { tier: 10, label: '1024', value: 1024, hexColor: '#00C2B8', textHexColor: '#FFFFFF', baseCrownReward: 87, massWeight: 3.1, milestone: 'none', mergePitchHz: 1760.0 },
  { tier: 11, label: '2048', value: 2048, hexColor: '#FF9F0A', textHexColor: '#FFFFFF', baseCrownReward: 110, massWeight: 3.5, milestone: 'major', mergePitchHz: 1046.5 },
  { tier: 12, label: '4096', value: 4096, hexColor: '#9B51E0', textHexColor: '#FFFFFF', baseCrownReward: 130, massWeight: 3.8, milestone: 'none', mergePitchHz: 1174.66 },
  { tier: 13, label: '8192', value: 8192, hexColor: '#2ECC71', textHexColor: '#FFFFFF', baseCrownReward: 150, massWeight: 4.1, milestone: 'none', mergePitchHz: 1318.5 },
  { tier: 14, label: '16K', value: 16384, hexColor: '#FF5E3A', textHexColor: '#FFFFFF', baseCrownReward: 175, massWeight: 4.5, milestone: 'major', mergePitchHz: 1567.98 },
  { tier: 15, label: '32K', value: 32768, hexColor: '#1E90FF', textHexColor: '#FFFFFF', baseCrownReward: 200, massWeight: 4.8, milestone: 'none', mergePitchHz: 1760.0 },
  { tier: 16, label: '65K', value: 65536, hexColor: '#F1C40F', textHexColor: '#2B1B00', baseCrownReward: 230, massWeight: 5.2, milestone: 'none', mergePitchHz: 1046.5 },
  { tier: 17, label: '131K', value: 131072, hexColor: '#E84393', textHexColor: '#FFFFFF', baseCrownReward: 265, massWeight: 5.6, milestone: 'none', mergePitchHz: 1174.66 },
  { tier: 18, label: '262K', value: 262144, hexColor: '#00B894', textHexColor: '#FFFFFF', baseCrownReward: 300, massWeight: 6.0, milestone: 'none', mergePitchHz: 1318.5 },
  { tier: 19, label: '524K', value: 524288, hexColor: '#6C5CE7', textHexColor: '#FFFFFF', baseCrownReward: 350, massWeight: 6.5, milestone: 'none', mergePitchHz: 1567.98 },
  { tier: 20, label: '1M', value: 1048576, hexColor: '#00CEC9', textHexColor: '#FFFFFF', baseCrownReward: 500, massWeight: 7.0, milestone: 'epic', mergePitchHz: 2093.0 },
  // Master extended tiers for Levels 17-20 recommended targets (2M ~ 16M)
  { tier: 21, label: '2M', value: 2097152, hexColor: '#FF7675', textHexColor: '#FFFFFF', baseCrownReward: 620, massWeight: 7.5, milestone: 'major', mergePitchHz: 1567.98 },
  { tier: 22, label: '4M', value: 4194304, hexColor: '#A29BFE', textHexColor: '#FFFFFF', baseCrownReward: 760, massWeight: 8.0, milestone: 'major', mergePitchHz: 1760.0 },
  { tier: 23, label: '8M', value: 8388608, hexColor: '#FDCB6E', textHexColor: '#2B1B00', baseCrownReward: 920, massWeight: 8.5, milestone: 'epic', mergePitchHz: 1975.53 },
  { tier: 24, label: '16M', value: 16777216, hexColor: '#FD79A8', textHexColor: '#FFFFFF', baseCrownReward: 1200, massWeight: 9.0, milestone: 'epic', mergePitchHz: 2093.0 },
];

const TIER_BY_VALUE = new Map<number, CubeTierSpec>();
for (const tier of CUBE_TIERS) {
  TIER_BY_VALUE.set(tier.value, tier);
}

export function getCubeTierByValue(value: number): CubeTierSpec {
  const exact = TIER_BY_VALUE.get(value);
  if (exact) return exact;
  if (value <= 2) return CUBE_TIERS[0]!;
  const exp = Math.max(1, Math.round(Math.log2(value)));
  const idx = Math.min(CUBE_TIERS.length - 1, Math.max(0, exp - 1));
  return CUBE_TIERS[idx]!;
}

export function getCubeTierIndex(value: number): number {
  return getCubeTierByValue(value).tier - 1;
}

export function formatCubeNumber(value: number): string {
  const tier = TIER_BY_VALUE.get(value);
  if (tier) return tier.label;
  if (value >= 1_048_576) {
    return `${Math.round(value / 1_048_576)}M`;
  }
  if (value >= 16_384) {
    return `${Math.floor(value / 1000)}K`;
  }
  return String(value);
}

/**
 * Official Meta Upgrade Trees (19 total levels, 15,310 total crowns).
 * Strictly inherited from Google Sheet: 1_核心数值与成长表 Module B.
 */
export const META_UPGRADE_TREES: Readonly<Record<MetaUpgradeTreeId, readonly MetaUpgradeLevelSpec[]>> = {
  startNum: [
    { level: 1, effectValue: 2, effectLabelKey: 'upgrade.startNum.val', costCrowns: 0, cumulativeCrowns: 0 },
    { level: 2, effectValue: 4, effectLabelKey: 'upgrade.startNum.val', costCrowns: 80, cumulativeCrowns: 80 },
    { level: 3, effectValue: 8, effectLabelKey: 'upgrade.startNum.val', costCrowns: 180, cumulativeCrowns: 260 },
    { level: 4, effectValue: 16, effectLabelKey: 'upgrade.startNum.val', costCrowns: 360, cumulativeCrowns: 620 },
    { level: 5, effectValue: 32, effectLabelKey: 'upgrade.startNum.val', costCrowns: 700, cumulativeCrowns: 1320 },
    { level: 6, effectValue: 64, effectLabelKey: 'upgrade.startNum.val', costCrowns: 1300, cumulativeCrowns: 2620 },
    { level: 7, effectValue: 128, effectLabelKey: 'upgrade.startNum.val', costCrowns: 2400, cumulativeCrowns: 5020 },
    { level: 8, effectValue: 256, effectLabelKey: 'upgrade.startNum.val', costCrowns: 4500, cumulativeCrowns: 9520 },
  ],
  magnetRadius: [
    { level: 1, effectValue: 1.6, effectLabelKey: 'upgrade.magnet.val', costCrowns: 0, cumulativeCrowns: 0 },
    { level: 2, effectValue: 2.1, effectLabelKey: 'upgrade.magnet.val', costCrowns: 100, cumulativeCrowns: 100 },
    { level: 3, effectValue: 2.6, effectLabelKey: 'upgrade.magnet.val', costCrowns: 240, cumulativeCrowns: 340 },
    { level: 4, effectValue: 3.1, effectLabelKey: 'upgrade.magnet.val', costCrowns: 500, cumulativeCrowns: 840 },
    { level: 5, effectValue: 3.7, effectLabelKey: 'upgrade.magnet.val', costCrowns: 950, cumulativeCrowns: 1790 },
    { level: 6, effectValue: 4.4, effectLabelKey: 'upgrade.magnet.val', costCrowns: 1800, cumulativeCrowns: 3590 },
  ],
  pushForce: [
    { level: 1, effectValue: 1.0, effectLabelKey: 'upgrade.push.val', costCrowns: 0, cumulativeCrowns: 0 },
    { level: 2, effectValue: 1.2, effectLabelKey: 'upgrade.push.val', costCrowns: 120, cumulativeCrowns: 120 },
    { level: 3, effectValue: 1.45, effectLabelKey: 'upgrade.push.val', costCrowns: 280, cumulativeCrowns: 400 },
    { level: 4, effectValue: 1.75, effectLabelKey: 'upgrade.push.val', costCrowns: 600, cumulativeCrowns: 1000 },
    { level: 5, effectValue: 2.1, effectLabelKey: 'upgrade.push.val', costCrowns: 1200, cumulativeCrowns: 2200 },
  ],
};

export function getUpgradeSpec(tree: MetaUpgradeTreeId, level: number): MetaUpgradeLevelSpec {
  const list = META_UPGRADE_TREES[tree];
  const clampedIdx = Math.min(list.length - 1, Math.max(0, level - 1));
  return list[clampedIdx]!;
}

export function getNextUpgradeSpec(tree: MetaUpgradeTreeId, currentLevel: number): MetaUpgradeLevelSpec | null {
  const list = META_UPGRADE_TREES[tree];
  if (currentLevel >= list.length) return null;
  return list[currentLevel]!;
}

/**
 * Official Combo & Fever Phases.
 * Strictly inherited from Google Sheet: 1_核心数值与成长表 Module C.
 */
export const COMBO_PHASES: readonly ComboPhaseSpec[] = [
  {
    id: 'base',
    minCombo: 0,
    maxCombo: 1,
    speedBonusMin: 0,
    speedBonusMax: 0,
    fovMin: 58,
    fovMax: 58,
    crownMultiplierBase: 1.0,
    crownMultiplierMax: 1.0,
  },
  {
    id: 'charge',
    minCombo: 2,
    maxCombo: 3,
    speedBonusMin: 1.1,
    speedBonusMax: 1.6,
    fovMin: 60,
    fovMax: 62,
    crownMultiplierBase: 1.4,
    crownMultiplierMax: 1.6,
  },
  {
    id: 'overdrive',
    minCombo: 4,
    maxCombo: 5,
    speedBonusMin: 2.2,
    speedBonusMax: 2.8,
    fovMin: 63,
    fovMax: 65,
    crownMultiplierBase: 1.9,
    crownMultiplierMax: 2.1,
  },
  {
    id: 'fever',
    minCombo: 6,
    maxCombo: Number.MAX_SAFE_INTEGER,
    speedBonusMin: 3.5,
    speedBonusMax: 4.2,
    fovMin: 66,
    fovMax: 68,
    crownMultiplierBase: 2.0,
    crownMultiplierMax: 5.0,
  },
];

export function getComboPhaseForCount(combo: number): ComboPhaseSpec {
  for (let i = COMBO_PHASES.length - 1; i >= 0; i--) {
    if (combo >= COMBO_PHASES[i]!.minCombo) {
      return COMBO_PHASES[i]!;
    }
  }
  return COMBO_PHASES[0]!;
}

export function isComboPhaseAtLeast(current: ComboPhaseId, required: ComboPhaseId): boolean {
  const order: Record<ComboPhaseId, number> = {
    base: 0,
    charge: 1,
    overdrive: 2,
    fever: 3,
  };
  return order[current] >= order[required];
}

/**
 * Official Levels 1 ~ 20 Configuration.
 * Strictly inherited from Google Sheet: 2_关卡与Biome配置表.
 * Note: Every level enforces streamDistance within 74m ~ 90m far-end fog boundary.
 */
export const LEVEL_CONFIGS: readonly LevelSpec[] = [
  { stageId: 1, biomeId: 'CandleKingdom', biomeNameEn: 'Sunny Skyway', biomeNameZh: '晴空云道', trackLength: 340, baseSpeed: 13.5, narrowRatio: 0.0, obstacles: ['sawblade', 'spikes'], streamDistance: 74, maxFinishMultiplier: 5, recommendedNum: 128, estimatedDurationSec: 42, hasGaps: false, isAdvanced: false },
  { stageId: 2, biomeId: 'CandleKingdom', biomeNameEn: 'Sunny Skyway', biomeNameZh: '晴空云道', trackLength: 360, baseSpeed: 14.0, narrowRatio: 0.0, obstacles: ['sawblade', 'spikes', 'boostpad'], streamDistance: 74, maxFinishMultiplier: 8, recommendedNum: 256, estimatedDurationSec: 44, hasGaps: false, isAdvanced: false },
  { stageId: 3, biomeId: 'CeramicPalace', biomeNameEn: 'Sunset Breeze', biomeNameZh: '落日云海', trackLength: 380, baseSpeed: 14.5, narrowRatio: 0.0, obstacles: ['sawblade', 'jumppad', 'slider', 'boostpad'], streamDistance: 76, maxFinishMultiplier: 8, recommendedNum: 512, estimatedDurationSec: 46, hasGaps: true, isAdvanced: false },
  { stageId: 4, biomeId: 'CeramicPalace', biomeNameEn: 'Sunset Breeze', biomeNameZh: '落日云海', trackLength: 400, baseSpeed: 15.0, narrowRatio: 0.1, obstacles: ['sawblade', 'jumppad', 'slider', 'boostpad'], streamDistance: 76, maxFinishMultiplier: 10, recommendedNum: 1024, estimatedDurationSec: 47, hasGaps: true, isAdvanced: false },
  { stageId: 5, biomeId: 'CeramicPalace', biomeNameEn: 'Sunset Breeze', biomeNameZh: '落日云海', trackLength: 420, baseSpeed: 15.5, narrowRatio: 0.15, obstacles: ['sawblade', 'jumppad', 'slider', 'spikes', 'boostpad'], streamDistance: 78, maxFinishMultiplier: 10, recommendedNum: 2048, estimatedDurationSec: 48, hasGaps: true, isAdvanced: false },
  { stageId: 6, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles', biomeNameZh: '翡翠浮岛', trackLength: 420, baseSpeed: 15.8, narrowRatio: 0.2, obstacles: ['sawblade', 'spinner', 'spikes', 'boostpad'], streamDistance: 78, maxFinishMultiplier: 10, recommendedNum: 2048, estimatedDurationSec: 48, hasGaps: false, isAdvanced: false },
  { stageId: 7, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles', biomeNameZh: '翡翠浮岛', trackLength: 440, baseSpeed: 16.2, narrowRatio: 0.25, obstacles: ['sawblade', 'spinner', 'spikes', 'jumppad'], streamDistance: 80, maxFinishMultiplier: 10, recommendedNum: 4096, estimatedDurationSec: 49, hasGaps: true, isAdvanced: false },
  { stageId: 8, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles', biomeNameZh: '翡翠浮岛', trackLength: 460, baseSpeed: 16.5, narrowRatio: 0.25, obstacles: ['sawblade', 'spinner', 'slider'], streamDistance: 80, maxFinishMultiplier: 10, recommendedNum: 8192, estimatedDurationSec: 50, hasGaps: false, isAdvanced: false },
  { stageId: 9, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles', biomeNameZh: '翡翠浮岛', trackLength: 480, baseSpeed: 16.8, narrowRatio: 0.3, obstacles: ['sawblade', 'spinner', 'spikes', 'slider', 'boostpad'], streamDistance: 82, maxFinishMultiplier: 10, recommendedNum: 16384, estimatedDurationSec: 51, hasGaps: true, isAdvanced: false },
  { stageId: 10, biomeId: 'NeonJelly', biomeNameEn: 'Twilight Neon', biomeNameZh: '星夜霓虹', trackLength: 500, baseSpeed: 17.2, narrowRatio: 0.25, obstacles: ['sawblade', 'laser', 'hammer', 'boostpad'], streamDistance: 82, maxFinishMultiplier: 12, recommendedNum: 32768, estimatedDurationSec: 52, hasGaps: false, isAdvanced: false },
  { stageId: 11, biomeId: 'NeonJelly', biomeNameEn: 'Twilight Neon', biomeNameZh: '星夜霓虹', trackLength: 500, baseSpeed: 17.5, narrowRatio: 0.3, obstacles: ['sawblade', 'laser', 'slider', 'jumppad'], streamDistance: 84, maxFinishMultiplier: 12, recommendedNum: 65536, estimatedDurationSec: 52, hasGaps: true, isAdvanced: false },
  { stageId: 12, biomeId: 'NeonJelly', biomeNameEn: 'Twilight Neon', biomeNameZh: '星夜霓虹', trackLength: 520, baseSpeed: 17.8, narrowRatio: 0.3, obstacles: ['sawblade', 'hammer', 'spinner', 'boostpad'], streamDistance: 84, maxFinishMultiplier: 15, recommendedNum: 131072, estimatedDurationSec: 53, hasGaps: false, isAdvanced: false },
  { stageId: 13, biomeId: 'CandleKingdom', biomeNameEn: 'Sunny Skyway+', biomeNameZh: '晴空云道·进阶', trackLength: 520, baseSpeed: 18.0, narrowRatio: 0.3, obstacles: ['sawblade', 'spikes', 'slider', 'boostpad'], streamDistance: 85, maxFinishMultiplier: 15, recommendedNum: 262144, estimatedDurationSec: 53, hasGaps: true, isAdvanced: true },
  { stageId: 14, biomeId: 'CandleKingdom', biomeNameEn: 'Sunny Skyway+', biomeNameZh: '晴空云道·进阶', trackLength: 540, baseSpeed: 18.2, narrowRatio: 0.35, obstacles: ['sawblade', 'jumppad', 'hammer', 'spikes'], streamDistance: 85, maxFinishMultiplier: 15, recommendedNum: 524288, estimatedDurationSec: 54, hasGaps: true, isAdvanced: true },
  { stageId: 15, biomeId: 'CeramicPalace', biomeNameEn: 'Sunset Breeze+', biomeNameZh: '落日云海·进阶', trackLength: 550, baseSpeed: 18.5, narrowRatio: 0.35, obstacles: ['sawblade', 'laser', 'slider', 'boostpad'], streamDistance: 86, maxFinishMultiplier: 20, recommendedNum: 1048576, estimatedDurationSec: 54, hasGaps: true, isAdvanced: true },
  { stageId: 16, biomeId: 'CeramicPalace', biomeNameEn: 'Sunset Breeze+', biomeNameZh: '落日云海·进阶', trackLength: 560, baseSpeed: 18.8, narrowRatio: 0.35, obstacles: ['sawblade', 'jumppad', 'spinner', 'slider'], streamDistance: 86, maxFinishMultiplier: 20, recommendedNum: 1048576, estimatedDurationSec: 55, hasGaps: true, isAdvanced: true },
  { stageId: 17, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles+', biomeNameZh: '翡翠浮岛·进阶', trackLength: 580, baseSpeed: 19.0, narrowRatio: 0.4, obstacles: ['sawblade', 'hammer', 'spinner', 'boostpad'], streamDistance: 88, maxFinishMultiplier: 20, recommendedNum: 2097152, estimatedDurationSec: 55, hasGaps: true, isAdvanced: true },
  { stageId: 18, biomeId: 'NordicWood', biomeNameEn: 'Emerald Isles+', biomeNameZh: '翡翠浮岛·进阶', trackLength: 580, baseSpeed: 19.2, narrowRatio: 0.4, obstacles: ['sawblade', 'spikes', 'slider', 'spinner', 'hammer', 'laser', 'boostpad'], streamDistance: 88, maxFinishMultiplier: 20, recommendedNum: 4194304, estimatedDurationSec: 56, hasGaps: true, isAdvanced: true },
  { stageId: 19, biomeId: 'NeonJelly', biomeNameEn: 'Twilight Neon Master', biomeNameZh: '星夜霓虹·大师', trackLength: 600, baseSpeed: 19.5, narrowRatio: 0.4, obstacles: ['sawblade', 'laser', 'hammer', 'spinner', 'slider', 'jumppad', 'boostpad'], streamDistance: 90, maxFinishMultiplier: 25, recommendedNum: 8388608, estimatedDurationSec: 56, hasGaps: true, isAdvanced: true },
  { stageId: 20, biomeId: 'NeonJelly', biomeNameEn: 'Twilight Neon Master', biomeNameZh: '星夜霓虹·大师', trackLength: 620, baseSpeed: 20.0, narrowRatio: 0.45, obstacles: ['sawblade', 'spikes', 'slider', 'spinner', 'hammer', 'laser', 'jumppad', 'boostpad'], streamDistance: 90, maxFinishMultiplier: 25, recommendedNum: 16777216, estimatedDurationSec: 58, hasGaps: true, isAdvanced: true },
];

export function getLevelConfig(stageId: number): LevelSpec {
  const safeId = Math.max(1, Math.floor(stageId));
  if (safeId <= LEVEL_CONFIGS.length) {
    return LEVEL_CONFIGS[safeId - 1]!;
  }
  // Endless master scaling beyond Level 20 while honoring 90m far-end fog ceiling
  const templateIdx = (safeId - 1) % LEVEL_CONFIGS.length;
  const base = LEVEL_CONFIGS[templateIdx]!;
  const extraLoop = Math.floor((safeId - 1) / LEVEL_CONFIGS.length);
  return {
    ...base,
    stageId: safeId,
    trackLength: Math.min(720, 620 + extraLoop * 20),
    baseSpeed: Math.min(21.5, 20.0 + extraLoop * 0.3),
    narrowRatio: Math.min(0.5, 0.45 + extraLoop * 0.02),
    streamDistance: 90,
    maxFinishMultiplier: 25,
    isAdvanced: true,
  };
}
