import { verifyHmacHex } from './crypto.js';
import { CloudSavePayload, LeaderboardSubmitRequest } from './types.js';

export interface AntiCheatVerdict {
  readonly valid: boolean;
  readonly reason?: string;
}

const MAX_ALLOWED_CUBE = 16_777_216; // Tier 24 (16M)
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

/**
 * Computes minimum plausible duration in ms for a given stage's track length
 * assuming max Fever speed + continuous boost pad allowance.
 */
function getMinPlausibleDurationMs(stageId: number): number {
  const safeStage = Math.max(1, Math.min(20, stageId));
  // Level 1 = 340m @ max ~26 m/s (with fever + boost) => ~13s full clear;
  // Failed early runs can finish sooner, so we enforce a strict physical floor of 2000ms
  // for non-trivial runs and a stricter floor when high multipliers (>1) are claimed.
  const estTrackMeters = 320 + safeStage * 15;
  const absoluteMaxSpeedMps = 32; // generous upper ceiling (21.5 base + 4.2 fever + boost)
  return Math.floor((estTrackMeters / absoluteMaxSpeedMps) * 1000);
}

/**
 * Server-side Anti-Cheat Validation for POST /api/v1/leaderboard/submit:
 * 1. Constant-time HMAC-SHA256 signature verification bound to the caller's session token
 * 2. Timestamp freshness check (anti-replay)
 * 3. Time-delta logical check (rejects impossible speedhacks / sub-second clears)
 * 4. maxCube mathematical reachability check (power-of-2 & reachable from startNum + mergeCount)
 * 5. Score upper-bound consistency check
 */
export async function validateLeaderboardSubmission(
  body: LeaderboardSubmitRequest,
  authToken: string,
  signingSalt: string,
  nowMs = Date.now(),
): Promise<AntiCheatVerdict> {
  if (
    !Number.isFinite(body.stageId) ||
    !Number.isFinite(body.startNum) ||
    !Number.isFinite(body.maxCube) ||
    !Number.isFinite(body.score) ||
    !Number.isFinite(body.mergeCount) ||
    !Number.isFinite(body.smashCount) ||
    !Number.isFinite(body.multReached) ||
    !Number.isFinite(body.durationMs) ||
    !Number.isFinite(body.timestamp) ||
    typeof body.signature !== 'string'
  ) {
    return { valid: false, reason: 'invalid_payload_types' };
  }

  // 1. Freshness check
  if (Math.abs(nowMs - body.timestamp) > MAX_CLOCK_SKEW_MS) {
    return { valid: false, reason: 'stale_timestamp' };
  }

  // 2. Constant-time HMAC-SHA256 signature check
  const canonical = [
    body.stageId,
    body.startNum,
    body.maxCube,
    body.score,
    body.mergeCount,
    body.smashCount,
    body.multReached,
    body.durationMs,
    body.timestamp,
  ].join(':');
  const sigOk = await verifyHmacHex(canonical, body.signature, `${signingSalt}:${authToken}`);
  if (!sigOk) {
    return { valid: false, reason: 'invalid_hmac_signature' };
  }

  // 3. Power-of-2 and maxCube reachability check
  if (!isPowerOfTwo(body.startNum) || body.startNum > 512) {
    // Max Start Cube upgrade is Lv.8 (256), with RV_START_2X = 512
    return { valid: false, reason: 'invalid_start_num' };
  }
  if (!isPowerOfTwo(body.maxCube) || body.maxCube > MAX_ALLOWED_CUBE) {
    return { valid: false, reason: 'invalid_max_cube' };
  }
  if (body.mergeCount < 0 || body.mergeCount > 400 || body.smashCount < 0 || body.smashCount > 500) {
    return { valid: false, reason: 'invalid_action_counts' };
  }

  const maxReachableExp = Math.log2(body.startNum) + body.mergeCount;
  const claimedExp = Math.log2(body.maxCube);
  if (claimedExp > maxReachableExp + 0.001) {
    return { valid: false, reason: 'unreachable_max_cube' };
  }

  // 4. Time-delta logical check
  if (body.durationMs < 1500 || body.durationMs > 30 * 60 * 1000) {
    return { valid: false, reason: 'implausible_duration' };
  }
  if (body.multReached > 1) {
    // Reached finish ramp -> must satisfy minimum physical track travel time
    const minFinishMs = getMinPlausibleDurationMs(body.stageId);
    if (body.durationMs < minFinishMs) {
      return { valid: false, reason: 'speedhack_detected' };
    }
  }
  // Max realistic merge cadence <= 5 merges/sec
  if (body.mergeCount > Math.ceil((body.durationMs / 1000) * 5) + 4) {
    return { valid: false, reason: 'merge_rate_exceeded' };
  }

  // 5. Multiplier & Score upper-bound check
  if (body.multReached < 1 || body.multReached > 25) {
    return { valid: false, reason: 'invalid_multiplier' };
  }
  const maxPlausibleBaseScore =
    body.maxCube * 2.5 + body.mergeCount * 2500 + body.smashCount * 40 + 5000;
  const maxPlausibleScore = Math.ceil(maxPlausibleBaseScore * body.multReached);
  if (body.score < 0 || body.score > maxPlausibleScore) {
    return { valid: false, reason: 'score_overflow_anomaly' };
  }

  return { valid: true };
}

/**
 * Deterministic conflict resolution for Cloud Save Sync.
 * Guarantees players never regress progress across devices while preventing downgrade exploits.
 */
export function resolveCloudSaveConflict(
  existing: CloudSavePayload | null,
  incoming: CloudSavePayload,
): CloudSavePayload {
  if (!existing) {
    return {
      ...incoming,
      version: Math.max(1, incoming.version),
      updatedAt: Date.now(),
    };
  }

  const incomingIsNewer =
    incoming.version > existing.version ||
    (incoming.version === existing.version && incoming.updatedAt >= existing.updatedAt);

  const primary = incomingIsNewer ? incoming : existing;
  const mergedSkins = Array.from(new Set([...existing.unlockedSkins, ...incoming.unlockedSkins]));

  return {
    ...primary,
    version: Math.max(existing.version, incoming.version) + 1,
    updatedAt: Date.now(),
    highestStage: Math.max(existing.highestStage, incoming.highestStage),
    currentStage: Math.max(1, primary.currentStage),
    bestCube: Math.max(existing.bestCube, incoming.bestCube),
    bestScore: Math.max(existing.bestScore, incoming.bestScore),
    totalRuns: Math.max(existing.totalRuns, incoming.totalRuns),
    totalMerges: Math.max(existing.totalMerges, incoming.totalMerges),
    totalSmashes: Math.max(existing.totalSmashes, incoming.totalSmashes),
    unlockedSkins: mergedSkins,
    upgrades: {
      startNum: Math.min(8, Math.max(existing.upgrades.startNum, incoming.upgrades.startNum)),
      magnetRadius: Math.min(
        6,
        Math.max(existing.upgrades.magnetRadius, incoming.upgrades.magnetRadius),
      ),
      pushForce: Math.min(5, Math.max(existing.upgrades.pushForce, incoming.upgrades.pushForce)),
    },
  };
}

/** Returns ISO week key like "2026-W48" for Weekly Leaderboard partitioning. */
export function getIsoWeekKey(date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
