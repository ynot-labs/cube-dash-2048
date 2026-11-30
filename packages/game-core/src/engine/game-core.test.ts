import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../audio/AudioEngine.js';
import { ComboManager } from './ComboManager.js';
import { DynamicTrackStreamer } from './DynamicTrackStreamer.js';
import { MathPool, ObjectPool } from './ObjectPool.js';
import { SpringPhysics } from './SpringPhysics.js';
import { getLevelConfig, LEVEL_CONFIGS, META_UPGRADE_TREES } from '../config/LevelConfig.js';
import { I18nManager } from '../i18n/I18nManager.js';
import { IaaFrequencyController } from '../platform/IPlatformAdapter.js';

describe('PlayGod Cube Dash 2048 — Core Engine Iron Rules', () => {
  it('ObjectPool & MathPool recycle objects with zero extra capacity growth', () => {
    const pool = new ObjectPool(() => ({ v: 0 }), 8, (item) => {
      item.v = 0;
    });
    expect(pool.getCapacity()).toBe(8);
    const items = [];
    for (let i = 0; i < 8; i++) {
      const it = pool.acquire();
      it.v = i + 1;
      items.push(it);
    }
    expect(pool.getActiveCount()).toBe(8);
    for (const it of items) pool.release(it);
    expect(pool.getActiveCount()).toBe(0);
    expect(pool.getCapacity()).toBe(8);

    const mp = new MathPool(4, 2, 2, 2, 1);
    const v1 = mp.vec3(1, 2, 3);
    mp.resetFrame();
    const v2 = mp.vec3(4, 5, 6);
    expect(v1).toBe(v2);
    expect(v2.x).toBe(4);
  });

  it('SpringPhysics enforces k=320, d=18, zero-tumble clamped bank, and 18~30ms hit-stop', () => {
    const sp = new SpringPhysics(320, 18);
    expect(sp.stiffness).toBe(320);
    expect(sp.damping).toBe(18);

    sp.triggerHitStop(5); // clamped up to 18ms
    expect(sp.consumeHitStop(0.01)).toBe(true);
    expect(sp.consumeHitStop(0.01)).toBe(true);
    expect(sp.consumeHitStop(0.01)).toBe(false);

    sp.triggerHitStop(100); // clamped down to 30ms
    expect(sp.consumeHitStop(0.029)).toBe(true);
    expect(sp.consumeHitStop(0.005)).toBe(true);
    expect(sp.consumeHitStop(0.005)).toBe(false);

    sp.triggerImpactSquash(1.3);
    expect(sp.hitFlash).toBe(0);

    sp.triggerMergePop(1.4);
    expect(sp.hitFlash).toBe(1);
    for (let i = 0; i < 120; i++) {
      sp.step(1 / 60, 100); // extreme lateral velocity
      expect(Math.abs(sp.bankAngle)).toBeLessThanOrEqual(SpringPhysics.MAX_BANK_RAD + 1e-6);
    }
    expect(Math.abs(sp.scaleY - 1)).toBeLessThan(0.05);
  });

  it('IRON RULE #1: DynamicTrackStreamer NEVER alters already-spawned in-sight cubes and streams at 74m~90m fog horizon', () => {
    const streamer = new DynamicTrackStreamer();
    const lv1 = getLevelConfig(1);
    expect(lv1.streamDistance).toBe(74);
    streamer.initLevel(lv1, 4, 999);

    // Snapshot every already-spawned cube's id, value, and tierIndex
    const initialSnapshot = new Map<number, { value: number; tierIndex: number }>();
    for (const c of streamer.activeCubes) {
      initialSnapshot.set(c.id, { value: c.value, tierIndex: c.tierIndex });
    }
    expect(initialSnapshot.size).toBeGreaterThan(0);

    // Simulate player advancing smoothly frame-by-frame while playerNum jumps up to 128 and drops to 16
    for (let z = 1; z <= 90; z += 1) {
      const activeNum = z < 45 ? 128 : 16;
      streamer.streamAhead(z, activeNum, false);
    }

    // Verify ZERO mutation on any previously spawned cube still active
    let newlyStreamedCount = 0;
    for (const c of streamer.activeCubes) {
      const prev = initialSnapshot.get(c.id);
      if (prev) {
        expect(c.value).toBe(prev.value);
        expect(c.tierIndex).toBe(prev.tierIndex);
      } else {
        newlyStreamedCount++;
        // Newly dynamically streamed cube MUST have spawned at the far-end fog horizon (74m~90m ahead)
        const aheadAtSpawn = c.z - c.spawnedAtPlayerZ;
        expect(aheadAtSpawn).toBeGreaterThanOrEqual(lv1.streamDistance - 1.5);
        expect(aheadAtSpawn).toBeLessThanOrEqual(lv1.streamDistance + 1.5);
      }
    }
    expect(newlyStreamedCount).toBeGreaterThan(0);
  });

  it('ComboManager matches exact official sheet thresholds (Charge x2, Overdrive x4, Fever x6+)', () => {
    const cm = new ComboManager();
    expect(cm.phase.id).toBe('base');
    expect(cm.getTargetFov()).toBe(58);
    expect(cm.getCrownMultiplier()).toBe(1.0);

    cm.registerMerge(); // 1
    expect(cm.phase.id).toBe('base');
    cm.registerMerge(); // 2
    expect(cm.phase.id).toBe('charge');
    expect(cm.getTargetFov()).toBe(60);
    cm.registerMerge(); // 3
    expect(cm.phase.id).toBe('charge');
    const od = cm.registerMerge(); // 4
    expect(od.enteredOverdrive).toBe(true);
    expect(cm.phase.id).toBe('overdrive');
    expect(cm.getTargetFov()).toBe(63);
    cm.registerMerge(); // 5
    const fv = cm.registerMerge(); // 6
    expect(fv.enteredFever).toBe(true);
    expect(cm.phase.id).toBe('fever');
    expect(cm.getTargetFov()).toBe(66);
    expect(cm.getSpeedBonus()).toBeGreaterThanOrEqual(3.5);
    expect(cm.getCrownMultiplier()).toBeGreaterThanOrEqual(2.5);
  });

  it('Official Sheet Totals: 20 levels (74m~90m stream) & 15,310 total upgrade crowns', () => {
    expect(LEVEL_CONFIGS.length).toBe(20);
    for (const lv of LEVEL_CONFIGS) {
      expect(lv.streamDistance).toBeGreaterThanOrEqual(74);
      expect(lv.streamDistance).toBeLessThanOrEqual(90);
    }
    const totalCost =
      META_UPGRADE_TREES.startNum.reduce((s, x) => s + x.costCrowns, 0) +
      META_UPGRADE_TREES.magnetRadius.reduce((s, x) => s + x.costCrowns, 0) +
      META_UPGRADE_TREES.pushForce.reduce((s, x) => s + x.costCrowns, 0);
    expect(totalCost).toBe(15310);
  });

  it('IaaFrequencyController enforces 3-run novice protection, 60s cooldown, and RV waiver', () => {
    const iaa = new IaaFrequencyController();
    // Runs 1..3 strictly exempt
    expect(iaa.shouldShowPostRunInterstitial(1, undefined, 100000)).toBe(false);
    expect(iaa.shouldShowPostRunInterstitial(2, undefined, 200000)).toBe(false);
    expect(iaa.shouldShowPostRunInterstitial(3, undefined, 300000)).toBe(false);
    // Run 4 (1st after exemption) -> wait for every 2 runs
    expect(iaa.shouldShowPostRunInterstitial(4, undefined, 400000)).toBe(false);
    // Run 5 (2nd after exemption) -> eligible
    expect(iaa.shouldShowPostRunInterstitial(5, undefined, 500000)).toBe(true);
    iaa.recordInterstitialShown(500000);
    // Cooldown < 60s blocked
    iaa.shouldShowPostRunInterstitial(6, undefined, 520000);
    expect(iaa.shouldShowPostRunInterstitial(7, undefined, 530000)).toBe(false);
    // Watching RV waives interstitial
    iaa.onRunStart();
    iaa.recordRewardedVideoWatched();
    expect(iaa.shouldShowPostRunInterstitial(8, undefined, 700000)).toBe(false);
  });

  it('Finish Ramp Gates assign strictly increasing requiredValue thresholds up to level recommendedNum', () => {
    const streamer = new DynamicTrackStreamer();
    const lv1 = getLevelConfig(1);
    streamer.initLevel(lv1, 2, 123);
    expect(streamer.finishGates.length).toBeGreaterThanOrEqual(4);
    let prevReq = 0;
    for (const g of streamer.finishGates) {
      expect(g.requiredValue).toBeGreaterThan(prevReq);
      expect(g.multiplier).toBeGreaterThanOrEqual(2);
      prevReq = g.requiredValue;
    }
    expect(streamer.finishGates[streamer.finishGates.length - 1]!.requiredValue).toBe(lv1.recommendedNum);
  });

  it('Same-Row Anti-Double-Merge: no row spawns 2x sibling next to target & narrow lanes keep >1.1m clearance', () => {
    const streamer = new DynamicTrackStreamer();
    const lv10 = getLevelConfig(10); // includes narrow bridges
    streamer.initLevel(lv10, 256, 777);
    for (let z = 1; z <= 180; z += 2) {
      streamer.streamAhead(z, 256, false);
    }

    const byRow = new Map<number, typeof streamer.activeCubes>();
    for (const c of streamer.activeCubes) {
      const list = byRow.get(c.rowId) ?? [];
      list.push(c);
      byRow.set(c.rowId, list);
    }

    for (const row of byRow.values()) {
      // Verify no two cubes in the same row are an adjacent power-of-2 chain pair (e.g. 256 & 512)
      const vals = row.map((c) => c.value);
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          const minV = Math.min(vals[i]!, vals[j]!);
          const maxV = Math.max(vals[i]!, vals[j]!);
          // If row has our target 256, it must NOT also have 512 right beside it
          if (minV === 256) {
            expect(maxV).not.toBe(512);
          }
          // Verify horizontal center distance >= 2.2m (clear edge gap > 1.1m > 1.06m cube width!)
          const dx = Math.abs(row[i]!.x - row[j]!.x);
          expect(dx).toBeGreaterThanOrEqual(2.2);
        }
      }
    }
  });

  it('I18nManager supports EN and ZH-CN with parameter interpolation', () => {
    const i18n = new I18nManager('EN');
    expect(i18n.t('lobby.play', { stage: 5 })).toBe('PLAY STAGE 5');
    i18n.setLocale('ZH-CN');
    expect(i18n.t('lobby.play', { stage: 5 })).toBe('开始第 5 关');
    expect(i18n.t('app.title')).toBe('《方块冲冲2048：合体大冲撞》');
  });

  it('AudioEngine BGM playlist starts strictly on Toyshop and alternates with Neon Dash', () => {
    const listeners: Record<string, Array<() => void>> = {};
    const mockAudio = {
      src: '',
      preload: '',
      loop: false,
      volume: 1,
      muted: false,
      paused: true,
      currentTime: 0,
      play: () => {
        mockAudio.paused = false;
        return Promise.resolve();
      },
      pause: () => {
        mockAudio.paused = true;
      },
      addEventListener: (ev: string, fn: () => void) => {
        listeners[ev] = [...(listeners[ev] ?? []), fn];
      },
    };
    const origWindow = (globalThis as Record<string, unknown>).window;
    const origAudio = (globalThis as Record<string, unknown>).Audio;
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    (globalThis as Record<string, unknown>).Audio = function (url: string) {
      mockAudio.src = url;
      return mockAudio;
    };

    try {
      const audio = new AudioEngine();
      audio.startBgm();
      expect(audio.getCurrentBgmTrack()).toBe('bgm-toyshop.mp3');
      expect(mockAudio.src).toContain('bgm-toyshop.mp3');

      // Simulate Toyshop ending -> MUST switch to Neon Dash
      mockAudio.paused = true;
      listeners.ended?.forEach((fn) => fn());
      expect(audio.getCurrentBgmTrack()).toBe('bgm-neon-dash.mp3');
      expect(mockAudio.src).toContain('bgm-neon-dash.mp3');

      // Simulate Neon Dash ending -> MUST alternate back to Toyshop
      mockAudio.paused = true;
      listeners.ended?.forEach((fn) => fn());
      expect(audio.getCurrentBgmTrack()).toBe('bgm-toyshop.mp3');
      expect(mockAudio.src).toContain('bgm-toyshop.mp3');
    } finally {
      (globalThis as Record<string, unknown>).window = origWindow;
      (globalThis as Record<string, unknown>).Audio = origAudio;
    }
  });
});
