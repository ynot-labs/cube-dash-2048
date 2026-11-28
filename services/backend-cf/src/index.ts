import {
  getIsoWeekKey,
  resolveCloudSaveConflict,
  validateLeaderboardSubmission,
} from './anticheat.js';
import { signJwt, verifyJwt } from './crypto.js';
import {
  CloudSavePayload,
  Env,
  JwtPayload,
  LeaderboardSubmitRequest,
  RemoteConfigDocument,
} from './types.js';

const REMOTE_CONFIG_CACHE_KEY = 'remote_config:default:v1';
const REMOTE_CONFIG_TTL_SEC = 300;

const DEFAULT_REMOTE_CONFIG: RemoteConfigDocument = {
  version: '1.0.0',
  updatedAt: 1764336000000,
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

function buildCorsHeaders(env: Env, request: Request): Headers {
  const headers = new Headers();
  const allowed = env.ALLOWED_ORIGINS || '*';
  const reqOrigin = request.headers.get('Origin') || '*';
  headers.set('Access-Control-Allow-Origin', allowed === '*' ? '*' : reqOrigin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  env: Env,
  request: Request,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = buildCorsHeaders(env, request);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function authenticateRequest(
  request: Request,
  env: Env,
): Promise<{ user: JwtPayload; token: string } | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  const user = await verifyJwt(token, env.JWT_SECRET);
  if (!user) return null;
  return { user, token };
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  let body: {
    provider?: string;
    externalId?: string;
    displayName?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, env, request);
  }

  const provider = body.provider === 'crazygames' ? 'crazygames' : 'guest';
  const externalId = typeof body.externalId === 'string' ? body.externalId.trim().slice(0, 128) : '';
  if (externalId.length < 4) {
    return jsonResponse({ error: 'invalid_external_id' }, 400, env, request);
  }

  const rawName =
    typeof body.displayName === 'string' && body.displayName.trim().length > 0
      ? body.displayName.trim().slice(0, 32)
      : `Runner-${externalId.slice(-4).toUpperCase()}`;

  const now = Date.now();
  const existing = await env.DB.prepare(
    'SELECT id, display_name FROM users WHERE provider = ?1 AND external_id = ?2 LIMIT 1',
  )
    .bind(provider, externalId)
    .first<{ id: string; display_name: string }>();

  let userId: string;
  let displayName = rawName;
  if (existing) {
    userId = existing.id;
    await env.DB.prepare('UPDATE users SET display_name = ?1, last_login_at = ?2 WHERE id = ?3')
      .bind(displayName, now, userId)
      .run();
  } else {
    userId = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO users (id, provider, external_id, display_name, created_at, last_login_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    )
      .bind(userId, provider, externalId, displayName, now, now)
      .run();
  }

  const token = await signJwt({ sub: userId, provider, name: displayName }, env.JWT_SECRET);
  return jsonResponse(
    {
      token,
      user: { id: userId, provider, displayName },
    },
    200,
    env,
    request,
  );
}

async function handleGetSave(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: 'unauthorized' }, 401, env, request);

  const row = await env.DB.prepare('SELECT payload_json FROM saves WHERE user_id = ?1 LIMIT 1')
    .bind(auth.user.sub)
    .first<{ payload_json: string }>();

  if (!row) {
    return jsonResponse({ save: null }, 200, env, request);
  }
  try {
    const save = JSON.parse(row.payload_json) as CloudSavePayload;
    return jsonResponse({ save }, 200, env, request);
  } catch {
    return jsonResponse({ save: null }, 200, env, request);
  }
}

async function handlePostSave(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: 'unauthorized' }, 401, env, request);

  let body: { save?: CloudSavePayload };
  try {
    body = (await request.json()) as { save?: CloudSavePayload };
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, env, request);
  }

  const incoming = body.save;
  if (
    !incoming ||
    typeof incoming.crowns !== 'number' ||
    typeof incoming.highestStage !== 'number' ||
    !incoming.upgrades
  ) {
    return jsonResponse({ error: 'invalid_save_payload' }, 400, env, request);
  }

  const existingRow = await env.DB.prepare(
    'SELECT payload_json FROM saves WHERE user_id = ?1 LIMIT 1',
  )
    .bind(auth.user.sub)
    .first<{ payload_json: string }>();

  let existing: CloudSavePayload | null = null;
  if (existingRow) {
    try {
      existing = JSON.parse(existingRow.payload_json) as CloudSavePayload;
    } catch {
      existing = null;
    }
  }

  const resolved = resolveCloudSaveConflict(existing, incoming);
  const serialized = JSON.stringify(resolved);

  await env.DB.prepare(
    `INSERT INTO saves (user_id, version, crowns, highest_stage, best_cube, best_score, payload_json, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT(user_id) DO UPDATE SET
       version = excluded.version,
       crowns = excluded.crowns,
       highest_stage = excluded.highest_stage,
       best_cube = excluded.best_cube,
       best_score = excluded.best_score,
       payload_json = excluded.payload_json,
       updated_at = excluded.updated_at`,
  )
    .bind(
      auth.user.sub,
      resolved.version,
      resolved.crowns,
      resolved.highestStage,
      resolved.bestCube,
      resolved.bestScore,
      serialized,
      resolved.updatedAt,
    )
    .run();

  return jsonResponse({ save: resolved, conflictResolved: existing !== null }, 200, env, request);
}

async function handleRemoteConfig(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // 1. Hot path: read from Cloudflare KV edge cache (<5ms)
  const cached = await env.REMOTE_CONFIG_KV.get(REMOTE_CONFIG_CACHE_KEY, 'json');
  if (cached) {
    return jsonResponse(cached, 200, env, request, {
      'Cache-Control': 'public, max-age=60',
      'X-Config-Source': 'kv-cache',
    });
  }

  // 2. Fallback to D1 `remote_configs` table & populate KV asynchronously
  let config: RemoteConfigDocument = DEFAULT_REMOTE_CONFIG;
  const row = await env.DB.prepare(
    'SELECT config_json FROM remote_configs WHERE config_key = ?1 LIMIT 1',
  )
    .bind('default')
    .first<{ config_json: string }>();

  if (row) {
    try {
      config = JSON.parse(row.config_json) as RemoteConfigDocument;
    } catch {
      config = DEFAULT_REMOTE_CONFIG;
    }
  }

  ctx.waitUntil(
    env.REMOTE_CONFIG_KV.put(REMOTE_CONFIG_CACHE_KEY, JSON.stringify(config), {
      expirationTtl: REMOTE_CONFIG_TTL_SEC,
    }),
  );

  return jsonResponse(config, 200, env, request, {
    'Cache-Control': 'public, max-age=60',
    'X-Config-Source': 'd1-origin',
  });
}

async function handleLeaderboardSubmit(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: 'unauthorized' }, 401, env, request);

  let body: LeaderboardSubmitRequest;
  try {
    body = (await request.json()) as LeaderboardSubmitRequest;
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, env, request);
  }

  const verdict = await validateLeaderboardSubmission(body, auth.token, env.RUN_SIGNING_SALT);
  if (!verdict.valid) {
    return jsonResponse(
      { error: 'anti_cheat_rejected', reason: verdict.reason },
      403,
      env,
      request,
    );
  }

  const weekKey = getIsoWeekKey();
  const now = Date.now();

  // Upsert keeping the player's highest score for the current ISO week
  await env.DB.prepare(
    `INSERT INTO leaderboards (user_id, display_name, platform, week_key, stage_reached, max_cube, score, max_combo, duration_ms, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT(user_id, week_key) DO UPDATE SET
       display_name = excluded.display_name,
       stage_reached = MAX(leaderboards.stage_reached, excluded.stage_reached),
       max_cube = MAX(leaderboards.max_cube, excluded.max_cube),
       score = CASE WHEN excluded.score > leaderboards.score THEN excluded.score ELSE leaderboards.score END,
       max_combo = MAX(leaderboards.max_combo, excluded.max_combo),
       duration_ms = CASE WHEN excluded.score > leaderboards.score THEN excluded.duration_ms ELSE leaderboards.duration_ms END,
       updated_at = excluded.updated_at`,
  )
    .bind(
      auth.user.sub,
      auth.user.name,
      auth.user.provider,
      weekKey,
      body.stageId,
      body.maxCube,
      body.score,
      body.maxCombo,
      body.durationMs,
      now,
    )
    .run();

  return jsonResponse({ accepted: true, weekKey }, 200, env, request);
}

async function handleLeaderboardGlobal(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') === 'weekly' ? 'weekly' : 'global';
  const weekKey = url.searchParams.get('week') || getIsoWeekKey();
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '100', 10) || 100));
  const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);

  interface LbRow {
    user_id: string;
    display_name: string;
    platform: string;
    stage_reached: number;
    max_cube: number;
    score: number;
    updated_at: number;
  }

  let rows: LbRow[];
  if (scope === 'weekly') {
    const res = await env.DB.prepare(
      `SELECT user_id, display_name, platform, stage_reached, max_cube, score, updated_at
       FROM leaderboards
       WHERE week_key = ?1
       ORDER BY score DESC, updated_at ASC
       LIMIT ?2 OFFSET ?3`,
    )
      .bind(weekKey, limit, offset)
      .all<LbRow>();
    rows = res.results ?? [];
  } else {
    // Global all-time top 100 (best score per user utilizing idx_leaderboards_score_desc)
    const res = await env.DB.prepare(
      `SELECT user_id, display_name, platform,
              MAX(stage_reached) AS stage_reached,
              MAX(max_cube) AS max_cube,
              MAX(score) AS score,
              MAX(updated_at) AS updated_at
       FROM leaderboards
       GROUP BY user_id
       ORDER BY score DESC, updated_at ASC
       LIMIT ?1 OFFSET ?2`,
    )
      .bind(limit, offset)
      .all<LbRow>();
    rows = res.results ?? [];
  }

  const entries = rows.map((r, i) => ({
    rank: offset + i + 1,
    userId: r.user_id,
    displayName: r.display_name,
    platform: r.platform,
    stageReached: r.stage_reached,
    maxCube: r.max_cube,
    score: r.score,
    updatedAt: r.updated_at,
  }));

  return jsonResponse(
    {
      scope,
      weekKey: scope === 'weekly' ? weekKey : undefined,
      limit,
      offset,
      entries,
    },
    200,
    env,
    request,
    { 'Cache-Control': 'public, max-age=15' },
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(env, request) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/v1/health' && request.method === 'GET') {
        return jsonResponse(
          { status: 'ok', service: 'cube-dash-2048-api', timestamp: Date.now() },
          200,
          env,
          request,
        );
      }

      if (path === '/api/v1/auth/login' && request.method === 'POST') {
        return await handleLogin(request, env);
      }

      if (path === '/api/v1/user/save' && request.method === 'GET') {
        return await handleGetSave(request, env);
      }

      if (path === '/api/v1/user/save' && request.method === 'POST') {
        return await handlePostSave(request, env);
      }

      if (path === '/api/v1/remote-config' && request.method === 'GET') {
        return await handleRemoteConfig(request, env, ctx);
      }

      if (path === '/api/v1/leaderboard/submit' && request.method === 'POST') {
        return await handleLeaderboardSubmit(request, env);
      }

      if (path === '/api/v1/leaderboard/global' && request.method === 'GET') {
        return await handleLeaderboardGlobal(request, env);
      }

      return jsonResponse({ error: 'not_found' }, 404, env, request);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', path, message: String(err) }));
      return jsonResponse({ error: 'internal_server_error' }, 500, env, request);
    }
  },
} satisfies ExportedHandler<Env>;
