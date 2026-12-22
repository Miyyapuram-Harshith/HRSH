export interface Env {
  ROOM: DurableObjectNamespace;
  LIVE_INDEX: DurableObjectNamespace;
  ASSETS: Fetcher;
  DB: D1Database;
}

export { RoomDurableObject } from './RoomDurableObject';
export { LiveIndexDurableObject } from './LiveIndexDurableObject';

const API_CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9-]{36}$/i.test(v);
const isValidNickname = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length >= 2 && v.length <= 20 && !/[@<>]|[0-9]{5}/.test(v);

const optShortString = (v: unknown, maxLen = 64): string | null => {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 && trimmed.length <= maxLen ? trimmed : null;
};

const sanitizeAchievements = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  const valid: string[] = [];
  for (const item of v) {
    if (typeof item === 'string' && /^[a-z0-9_-]{2,48}$/i.test(item)) valid.push(item);
    if (valid.length >= 32) break;
  }
  return valid;
};

const sanitizeChallenges = (v: unknown) => {
  if (!Array.isArray(v)) return [];
  const out: Array<{
    id: string;
    date: string;
    gameId: string;
    targetMetric: string;
    targetValue: number;
    progress: number;
    completed: boolean;
  }> = [];
  for (const item of v) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = optShortString(rec.id, 64);
    const date = optShortString(rec.date, 20);
    const gameId = optShortString(rec.gameId, 48);
    const targetMetric = optShortString(rec.targetMetric, 48);
    if (!id || !date || !gameId || !targetMetric) continue;
    const targetValue = typeof rec.targetValue === 'number' && Number.isFinite(rec.targetValue) ? rec.targetValue : 1;
    const progress = typeof rec.progress === 'number' && Number.isFinite(rec.progress) ? rec.progress : 0;
    out.push({
      id,
      date,
      gameId,
      targetMetric,
      targetValue,
      progress,
      completed: Boolean(rec.completed),
    });
    if (out.length >= 12) break;
  }
  return out;
};

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/') &&
        ['http://localhost:5173','http://127.0.0.1:5173'].includes(request.headers.get('Origin') ?? '')) {
      return new Response(null,{status:204,headers:{
        'Access-Control-Allow-Origin':request.headers.get('Origin')!,
        'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers':'Content-Type',
      }});
    }

    // D1 Schema & Health Check Endpoint (aggregate table counts only, no PII)
    if (url.pathname === '/api/health' && request.method === 'GET') {
      if (!env.DB) {
        return Response.json({ ok: false, error: 'Database binding unavailable' }, { status: 503, headers: API_CORS_HEADERS });
      }
      try {
        const { Database } = await import('./db');
        const db = new Database(env.DB);
        const tables = await db.getSchemaHealth();
        return Response.json({ ok: true, database: 'hrsh-db', tables }, { headers: API_CORS_HEADERS });
      } catch {
        return Response.json({ ok: false, error: 'Database health check failed' }, { status: 500, headers: API_CORS_HEADERS });
      }
    }

    // Live Activity Polling Endpoint
    if (url.pathname === '/api/live') {
      const liveIndexId = env.LIVE_INDEX.idFromName('GLOBAL_INDEX');
      const liveIndex = env.LIVE_INDEX.get(liveIndexId);
      return liveIndex.fetch(request);
    }

    // Player API endpoints
    if (url.pathname === '/api/player/sync' && request.method === 'POST') {
      try {
        const payload = (await request.json()) as Record<string, unknown>;
        if (!isUuid(payload?.id) || !isValidNickname(payload?.name)) {
          return Response.json({ error: 'Invalid nickname or player ID' }, { status: 400, headers: API_CORS_HEADERS });
        }
        if (!env.DB) {
          return Response.json({ error: 'Database unavailable' }, { status: 503, headers: API_CORS_HEADERS });
        }
        const { Database } = await import('./db');
        const db = new Database(env.DB);
        await db.createOrUpdatePlayer(payload.id, payload.name.trim(), {
          favoriteGame: optShortString(payload.favoriteGame, 48),
          avatar: optShortString(payload.avatar, 64),
          title: optShortString(payload.title, 64),
          achievements: sanitizeAchievements(payload.achievements),
          challenges: sanitizeChallenges(payload.challenges),
        });
        const dbPlayer = await db.getPlayer(payload.id);
        return Response.json(dbPlayer, { headers: API_CORS_HEADERS });
      } catch {
        return new Response('Error syncing player', { status: 500, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
    }

    if (url.pathname === '/api/player/match' && request.method === 'POST') {
      try {
        const payload = (await request.json()) as Record<string, unknown>;
        const gameId = optShortString(payload?.gameId, 48);
        const mode = optShortString(payload?.mode, 48) ?? 'classic';
        if (!isUuid(payload?.playerId) || !gameId || typeof payload?.score !== 'number' || !Number.isFinite(payload.score)) {
          return Response.json({ error: 'Invalid match payload' }, { status: 400, headers: API_CORS_HEADERS });
        }
        if (!env.DB) {
          return Response.json({ error: 'Database unavailable' }, { status: 503, headers: API_CORS_HEADERS });
        }
        const { Database } = await import('./db');
        const db = new Database(env.DB);
        const playerName = isValidNickname(payload.playerName) ? payload.playerName.trim() : 'Player';
        const matchId = await db.recordSoloResult({
          playerId: payload.playerId,
          playerName,
          gameId,
          mode,
          score: payload.score,
          won: Boolean(payload.won),
          duration: typeof payload.duration === 'number' && Number.isFinite(payload.duration) ? payload.duration : 0,
          metrics: payload.metrics && typeof payload.metrics === 'object' && !Array.isArray(payload.metrics)
            ? (payload.metrics as Record<string, unknown>)
            : undefined,
          favoriteGame: optShortString(payload.favoriteGame, 48),
          title: optShortString(payload.title, 64),
          achievements: sanitizeAchievements(payload.achievements),
          challenges: sanitizeChallenges(payload.challenges),
        });
        const dbPlayer = await db.getPlayer(payload.playerId);
        return Response.json({ ok: true, matchId, player: dbPlayer }, { headers: API_CORS_HEADERS });
      } catch {
        return Response.json({ error: 'Error recording match' }, { status: 500, headers: API_CORS_HEADERS });
      }
    }

    if (url.pathname.startsWith('/api/player/') && request.method === 'GET') {
      const segments = url.pathname.split('/');
      const playerId = segments[3];
      if (segments.length === 4 && playerId) {
        if (!isUuid(playerId)) {
          return Response.json({ error: 'Invalid player ID' }, { status: 400, headers: API_CORS_HEADERS });
        }
        if (!env.DB) {
          return Response.json({ error: 'Database unavailable' }, { status: 503, headers: API_CORS_HEADERS });
        }
        try {
          const { Database } = await import('./db');
          const db = new Database(env.DB);
          const player = await db.getPlayer(playerId);
          if (player) {
            return Response.json(player, { headers: API_CORS_HEADERS });
          }
          return new Response('Not Found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
        } catch {
          return Response.json({ error: 'Error loading player' }, { status: 500, headers: API_CORS_HEADERS });
        }
      }
    }

    // Room WebSocket endpoints
    if (url.pathname.startsWith('/api/room/')) {
      const segments = url.pathname.split('/');
      if (segments.length < 4) {
        return new Response('Bad Request', { status: 400 });
      }
      const roomId = segments[3].toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(roomId)) return new Response('Invalid code', { status: 400 });
      url.pathname = '/api/room/' + roomId;
      
      // Upgrade request is handled by the Durable Object
      const doId = env.ROOM.idFromName(roomId);
      const roomDO = env.ROOM.get(doId);
      return roomDO.fetch(new Request(url, request));
    }

    // Creating a room (generates a unique ID)
    if (url.pathname === '/api/create-room' && request.method === 'POST') {

      let settings = {};
      try {
        settings = await request.json();
      } catch {
        // ignore
      }
      
      for (let attempt = 0; attempt < 5; attempt++) {
        const newRoomId = generateRoomId();
        // Explicitly initialize the Durable Object so it marks itself as created
        const doId = env.ROOM.idFromName(newRoomId);
        const roomDO = env.ROOM.get(doId);

        const initUrl = new URL(request.url);
        initUrl.pathname = `/api/init/${newRoomId}`;
        const initRes = await roomDO.fetch(new Request(initUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(settings)
        }));

        if (initRes.status === 409) continue;
        if (!initRes.ok) {
          return new Response(JSON.stringify({ success: false, error: 'Failed to init room' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
        }

        const doState = await initRes.json() as any;

        return new Response(JSON.stringify({
          success: true,
          roomId: newRoomId,
          roomCode: newRoomId,
          roomUrl: `/room/${newRoomId}`,
          gameId: doState.gameId,
          mode: doState.mode,
          settings: doState.settings,
          gameSettings: doState.gameSettings,
          createdAt: doState.createdAt
        }), {
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
      return Response.json({ success: false, error: 'Try again' }, { status: 503 });
    }

    // Serve static assets for all other routes
    if (request.method === 'GET' || request.method === 'HEAD') {
      try {
        let response = await env.ASSETS.fetch(request);
        
        // SPA Fallback: if asset not found, serve index.html
        if (response.status === 404) {
          const indexUrl = new URL(request.url);
          indexUrl.pathname = '/';
          response = await env.ASSETS.fetch(new Request(indexUrl, request));
        }
        
        if (url.pathname.startsWith('/room/') || url.pathname === '/profile') {
          response = new Response(response.body,response);
          response.headers.set('X-Robots-Tag','noindex, nofollow');
        }
        return response;
      } catch {
        return new Response('Internal Error fetching assets', { status: 500 });
      }
    }

    return new Response('Not Found', { status: 404 });
  },
};

function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
