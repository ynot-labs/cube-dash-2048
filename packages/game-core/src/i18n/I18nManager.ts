import { LocaleCode } from '../config/GameConfigTypes.js';

export type I18nDictionary = Readonly<Record<string, string>>;

const EN_DICT: I18nDictionary = {
  'app.title': 'Cube Dash 2048: Smash & Merge Runner',
  'app.shortTitle': 'Cube Dash 2048',
  'app.studio': 'PlayGod',
  'lobby.play': 'PLAY STAGE {{stage}}',
  'lobby.start2x': '2× START + 10s MAGNET',
  'lobby.start2xReady': '2× BOOST ACTIVE!',
  'lobby.dragHint': 'Drag or A / D / ← → to steer',
  'lobby.bestCube': 'BEST CUBE',
  'lobby.crowns': 'CROWNS',
  'lobby.stage': 'STAGE {{stage}}',
  'lobby.upgrades': 'UPGRADES',
  'lobby.skins': 'SKINS',
  'lobby.leaderboard': 'RANKING',
  'lobby.settings': 'SETTINGS',
  'hud.combo': 'COMBO ×{{count}}',
  'hud.overdrive': 'OVERDRIVE!',
  'hud.fever': 'FEVER MODE!',
  'hud.smash': 'SMASH! +{{points}}',
  'hud.close': 'CLOSE!',
  'hud.halved': '÷2 SAWBLADE!',
  'hud.shieldSaved': 'SHIELD SAVED!',
  'hud.milestone': 'MILESTONE {{value}}!',
  'hud.finishRamp': 'FINISH RAMP ×{{mult}}!',
  'hud.target': 'GOAL {{num}}',
  'hud.pause': 'PAUSE',
  'pause.title': 'PAUSED',
  'pause.resume': 'RESUME',
  'pause.restart': 'RESTART',
  'pause.lobby': 'HOME',
  'result.clearTitle': 'STAGE {{stage}} CLEARED!',
  'result.failTitle': 'WIPED OUT!',
  'result.failFall': 'Fell off the skyway!',
  'result.failHazard': 'Shattered by a hazard!',
  'result.finalCube': 'FINAL CUBE',
  'result.multiplier': 'RAMP BONUS',
  'result.crownsEarned': 'CROWNS EARNED',
  'result.maxCombo': 'MAX COMBO',
  'result.smashes': 'SMASHES',
  'result.reviveBtn': 'REVIVE + 3s SHIELD (AD)',
  'result.claim3xBtn': 'CLAIM 3× ({{crowns}}) (AD)',
  'result.claimNormalBtn': 'CLAIM {{crowns}}',
  'result.nextStage': 'NEXT STAGE {{stage}}',
  'result.retry': 'TRY AGAIN',
  'result.backHome': 'HOME',
  'upgrade.title': 'POWER UPGRADES',
  'upgrade.startNum.name': 'Start Cube',
  'upgrade.startNum.val': 'Start {{val}}',
  'upgrade.magnet.name': 'Merge Magnet',
  'upgrade.magnet.val': '{{val}}m',
  'upgrade.push.name': 'Smash Push',
  'upgrade.push.val': '{{val}}×',
  'upgrade.maxed': 'MAXED',
  'upgrade.lv': 'Lv.{{lv}}',
  'skin.title': 'CUBE SKINS',
  'skin.equipped': 'EQUIPPED',
  'skin.equip': 'EQUIP',
  'skin.tryAd': 'FREE TRIAL (AD)',
  'skin.trialActive': 'TRIAL READY',
  'skin.nintendo_jelly.name': 'Nintendo Jelly',
  'skin.nintendo_jelly.desc': 'Glossy translucent gummy bevel with juicy bounce.',
  'skin.ceramic_glaze.name': 'Ceramic Glaze',
  'skin.ceramic_glaze.desc': 'High-sheen royal porcelain glaze finish.',
  'skin.nordic_wood.name': 'Nordic Wood',
  'skin.nordic_wood.desc': 'Warm handcrafted maple toy block finish.',
  'skin.neon_cyber.name': 'Neon Cyber',
  'skin.neon_cyber.desc': 'Electro-luminous rim glow built for twilight runs.',
  'skin.royal_gold.name': '24K Royal Gold',
  'skin.royal_gold.desc': 'Master-tier bullion gold with diamond corner glints. Unlock at 50,000 Score.',
  'skin.cosmic_prism.name': 'Cosmic Prism',
  'skin.cosmic_prism.desc': 'Grandmaster iridescent nebula crystal. Unlock at 150,000 Score.',
  'skin.needScore': 'NEED {{score}} SCORE',
  'biome.CandleKingdom': 'Sunny Skyway',
  'biome.CeramicPalace': 'Sunset Breeze',
  'biome.NordicWood': 'Emerald Isles',
  'biome.NeonJelly': 'Twilight Neon',
  'leaderboard.title': 'GLOBAL LEADERBOARD',
  'leaderboard.global': 'ALL-TIME',
  'leaderboard.weekly': 'WEEKLY',
  'leaderboard.rank': '#',
  'leaderboard.player': 'PLAYER',
  'leaderboard.cube': 'CUBE',
  'leaderboard.score': 'SCORE',
  'leaderboard.loading': 'Loading rankings...',
  'leaderboard.offline': 'Offline mode — local best shown',
  'leaderboard.empty': 'Finish a stage to post your first run!',
  'settings.title': 'SETTINGS',
  'settings.audio': 'Sound & Music',
  'settings.on': 'ON',
  'settings.off': 'OFF',
  'settings.language': 'Language',
  'settings.debug': 'Perf HUD (FPS / Draws)',
  'settings.adblock': 'AdBlock detected — rewards fallback active',
  'settings.close': 'CLOSE',
};

const ZH_CN_DICT: I18nDictionary = {
  'app.title': '《方块冲冲2048：合体大冲撞》',
  'app.shortTitle': '方块冲冲2048',
  'app.studio': 'PlayGod 工作室',
  'lobby.play': '开始第 {{stage}} 关',
  'lobby.start2x': '2× 起步 + 10秒强磁吸',
  'lobby.start2xReady': '2× 冲刺已就绪！',
  'lobby.dragHint': '左右滑动或按 A / D / ← → 控制方向',
  'lobby.bestCube': '最高方块',
  'lobby.crowns': '皇冠',
  'lobby.stage': '第 {{stage}} 关',
  'lobby.upgrades': '局外成长',
  'lobby.skins': '方块皮肤',
  'lobby.leaderboard': '全球排行',
  'lobby.settings': '设置',
  'hud.combo': '连击 ×{{count}}',
  'hud.overdrive': '超频冲刺！',
  'hud.fever': '狂热模式！',
  'hud.smash': 'SMASH! +{{points}}',
  'hud.close': '险避 CLOSE!',
  'hud.halved': '÷2 锯齿降级！',
  'hud.shieldSaved': '护盾抵挡！',
  'hud.milestone': '达成里程碑 {{value}}！',
  'hud.finishRamp': '终点斜坡 ×{{mult}}！',
  'hud.target': '推荐目标 {{num}}',
  'hud.pause': '暂停',
  'pause.title': '游戏暂停',
  'pause.resume': '继续冲刺',
  'pause.restart': '重新挑战',
  'pause.lobby': '返回大厅',
  'result.clearTitle': '第 {{stage}} 关 通关！',
  'result.failTitle': '冲刺中断！',
  'result.failFall': '掉出高空赛道！',
  'result.failHazard': '撞击机关碎裂！',
  'result.finalCube': '最终方块',
  'result.multiplier': '斜坡倍率',
  'result.crownsEarned': '获得皇冠',
  'result.maxCombo': '最高连击',
  'result.smashes': '撞飞出界',
  'result.reviveBtn': '保级复活 + 3秒护盾 (看视频)',
  'result.claim3xBtn': '3× 翻倍领取 ({{crowns}}) (看视频)',
  'result.claimNormalBtn': '普通领取 {{crowns}}',
  'result.nextStage': '下一关：第 {{stage}} 关',
  'result.retry': '再来一局',
  'result.backHome': '返回大厅',
  'upgrade.title': '局外三大成长树',
  'upgrade.startNum.name': '初始数字',
  'upgrade.startNum.val': '起步 {{val}}',
  'upgrade.magnet.name': '同数磁吸',
  'upgrade.magnet.val': '{{val}}m',
  'upgrade.push.name': '物理推力',
  'upgrade.push.val': '{{val}}×',
  'upgrade.maxed': '已满级',
  'upgrade.lv': 'Lv.{{lv}}',
  'skin.title': '限定材质皮肤',
  'skin.equipped': '使用中',
  'skin.equip': '装备',
  'skin.tryAd': '单局免费试用 (看视频)',
  'skin.trialActive': '试用已激活',
  'skin.nintendo_jelly.name': '任天堂软糖',
  'skin.nintendo_jelly.desc': 'Q弹通透高倒角果冻质感，清脆回弹。',
  'skin.ceramic_glaze.name': '皇家陶瓷釉面',
  'skin.ceramic_glaze.desc': '高光泽瓷釉反射，温润如玉。',
  'skin.nordic_wood.name': '北欧原木积木',
  'skin.nordic_wood.desc': '自然枫木纹理与乐高玩具温和手感。',
  'skin.neon_cyber.name': '赛博霓虹晶核',
  'skin.neon_cyber.desc': '高能自发光边缘光晕，星夜赛道绝配。',
  'skin.royal_gold.name': '皇家24K纯金',
  'skin.royal_gold.desc': '高分大师专属液态纯金铸造，最高积分达 50,000 解锁。',
  'skin.cosmic_prism.name': '星河幻彩棱镜',
  'skin.cosmic_prism.desc': '传奇宗师专属星云棱镜光泽，最高积分达 150,000 解锁。',
  'skin.needScore': '需达 {{score}} 积分',
  'biome.CandleKingdom': '晴空云道',
  'biome.CeramicPalace': '落日云海',
  'biome.NordicWood': '翡翠浮岛',
  'biome.NeonJelly': '星夜霓虹',
  'leaderboard.title': '全球排行榜',
  'leaderboard.global': '总榜 TOP 100',
  'leaderboard.weekly': '本周周榜',
  'leaderboard.rank': '名次',
  'leaderboard.player': '玩家',
  'leaderboard.cube': '最高方块',
  'leaderboard.score': '积分',
  'leaderboard.loading': '正在拉取榜单...',
  'leaderboard.offline': '离线模式 — 展示本地最佳战绩',
  'leaderboard.empty': '完成一局即可上榜！',
  'settings.title': '系统设置',
  'settings.audio': '音效与音乐',
  'settings.on': '开启',
  'settings.off': '静音',
  'settings.language': '语言 / Language',
  'settings.debug': '性能监控 (FPS / Draw Calls)',
  'settings.adblock': '检测到广告拦截 — 已启用平滑降级',
  'settings.close': '关闭',
};

const DICTIONARIES: Readonly<Record<LocaleCode, I18nDictionary>> = {
  EN: EN_DICT,
  'ZH-CN': ZH_CN_DICT,
};

export class I18nManager {
  private locale: LocaleCode;
  private readonly listeners = new Set<(locale: LocaleCode) => void>();

  constructor(initialLocale: LocaleCode = 'EN') {
    this.locale = initialLocale;
  }

  public getLocale(): LocaleCode {
    return this.locale;
  }

  public setLocale(locale: LocaleCode): void {
    if (this.locale === locale) return;
    this.locale = locale;
    for (const listener of this.listeners) {
      listener(locale);
    }
  }

  public onChange(listener: (locale: LocaleCode) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public t(key: string, params?: Record<string, string | number>): string {
    const dict = DICTIONARIES[this.locale] ?? EN_DICT;
    const raw = dict[key] ?? EN_DICT[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{\{(\w+)\}\}/g, (_match, token: string) => {
      const val = params[token];
      return val !== undefined ? String(val) : `{{${token}}}`;
    });
  }
}
