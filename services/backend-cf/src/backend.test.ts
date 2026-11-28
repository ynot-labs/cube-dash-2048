import { describe, expect, it } from 'vitest';
import {
  getIsoWeekKey,
  resolveCloudSaveConflict,
  validateLeaderboardSubmission,
} from './anticheat.js';
import { signHmacHex, signJwt, verifyJwt } from './crypto.js';
import { CloudSavePayload } from './types.js';

describe('Cloudflare Workers Backend — Auth, Cloud Save & Anti-Cheat', () => {
  const JWT_SECRET = 'test-secret-key-for-playgod-unit-tests-2026';
  const SIGNING_SALT = 'playgod-cubedash-2048-v1';

  it('signs and verifies HMAC-SHA256 JWT tokens and rejects tampered tokens', async () => {
    const token = await signJwt(
      { sub: 'user-123', provider: 'crazygames', name: 'ProRunner' },
      JWT_SECRET,
      3600,
    );
    const verified = await verifyJwt(token, JWT_SECRET);
    expect(verified?.sub).toBe('user-123');
    expect(verified?.provider).toBe('crazygames');

    const tampered = `${token.slice(0, -4)}AAAA`;
    expect(await verifyJwt(tampered, JWT_SECRET)).toBeNull();
    expect(await verifyJwt(token, 'wrong-secret')).toBeNull();
  });

  it('validates authentic leaderboard run and rejects tampered HMAC, speedhack, and unreachable maxCube', async () => {
    const token = await signJwt(
      { sub: 'user-456', provider: 'guest', name: 'Runner-456' },
      JWT_SECRET,
    );
    const now = Date.now();

    const makeSigned = async (overrides: Partial<Parameters<typeof validateLeaderboardSubmission>[0]> = {}) => {
      const base = {
        stageId: 2,
        startNum: 4,
        maxCube: 256, // 4 * 2^6 = 256 -> needs >= 6 merges
        score: 18500,
        mergeCount: 8,
        smashCount: 5,
        multReached: 8,
        maxCombo: 6,
        durationMs: 36000,
        timestamp: now,
        ...overrides,
      };
      const canonical = [
        base.stageId,
        base.startNum,
        base.maxCube,
        base.score,
        base.mergeCount,
        base.smashCount,
        base.multReached,
        base.durationMs,
        base.timestamp,
      ].join(':');
      const signature = await signHmacHex(canonical, `${SIGNING_SALT}:${token}`);
      return { ...base, signature };
    };

    // 1. Valid submission passes
    const validRun = await makeSigned();
    expect(await validateLeaderboardSubmission(validRun, token, SIGNING_SALT, now)).toEqual({
      valid: true,
    });

    // 2. Tampered score fails HMAC
    const tampered = { ...validRun, score: 999999 };
    const tamperedRes = await validateLeaderboardSubmission(tampered, token, SIGNING_SALT, now);
    expect(tamperedRes.valid).toBe(false);
    expect(tamperedRes.reason).toBe('invalid_hmac_signature');

    // 3. Impossible speedhack (3 seconds to clear 360m track with x8 finish ramp) rejected
    const speedhack = await makeSigned({ durationMs: 3000 });
    const speedRes = await validateLeaderboardSubmission(speedhack, token, SIGNING_SALT, now);
    expect(speedRes.valid).toBe(false);
    expect(speedRes.reason).toBe('speedhack_detected');

    // 4. Unreachable maxCube (startNum=2 with only 2 merges cannot reach 2048!) rejected
    const fakeCube = await makeSigned({ startNum: 2, mergeCount: 2, maxCube: 2048 });
    const cubeRes = await validateLeaderboardSubmission(fakeCube, token, SIGNING_SALT, now);
    expect(cubeRes.valid).toBe(false);
    expect(cubeRes.reason).toBe('unreachable_max_cube');
  });

  it('merges conflicting cloud saves without losing unlocked skins or upgrade progression', () => {
    const base: CloudSavePayload = {
      version: 3,
      updatedAt: 1000,
      crowns: 500,
      currentStage: 4,
      highestStage: 4,
      bestCube: 512,
      bestScore: 12000,
      totalRuns: 5,
      totalMerges: 40,
      totalSmashes: 12,
      selectedSkin: 'nintendo_jelly',
      unlockedSkins: ['nintendo_jelly', 'ceramic_glaze'],
      upgrades: { startNum: 3, magnetRadius: 2, pushForce: 1 },
      locale: 'EN',
      muted: false,
    };

    const incoming: CloudSavePayload = {
      ...base,
      version: 4,
      updatedAt: 2000,
      crowns: 720,
      highestStage: 3, // stale device had lower stage
      bestCube: 2048,
      unlockedSkins: ['nintendo_jelly', 'nordic_wood'],
      upgrades: { startNum: 2, magnetRadius: 4, pushForce: 2 },
    };

    const resolved = resolveCloudSaveConflict(base, incoming);
    expect(resolved.version).toBe(5);
    expect(resolved.highestStage).toBe(4);
    expect(resolved.bestCube).toBe(2048);
    expect(resolved.unlockedSkins).toContain('ceramic_glaze');
    expect(resolved.unlockedSkins).toContain('nordic_wood');
    expect(resolved.upgrades).toEqual({ startNum: 3, magnetRadius: 4, pushForce: 2 });
  });

  it('computes valid ISO week keys for weekly leaderboards', () => {
    const key = getIsoWeekKey(new Date('2026-11-28T12:00:00Z'));
    expect(key).toMatch(/^2026-W\d{2}$/);
  });
});
