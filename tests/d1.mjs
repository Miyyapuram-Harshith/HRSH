// Verify D1 auto-schema creation and persistence across all 6 tables against wrangler dev.
import assert from 'node:assert/strict';

const base = process.env.HRSH_URL || 'http://localhost:8787';

const get = async (path) => {
  const res = await fetch(base + path);
  assert.equal(res.status, 200, await res.clone().text());
  return res.json();
};

const post = async (path, body) => {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200, await res.clone().text());
  return res.json();
};

const initialHealth = await get('/api/health');
assert.equal(initialHealth.ok, true);
for (const table of ['players', 'matches', 'match_players', 'achievements', 'daily_challenges', 'player_challenges']) {
  assert.ok(table in initialHealth.tables, `Missing table ${table} in /api/health`);
}

const playerId = crypto.randomUUID();
const synced = await post('/api/player/sync', {
  id: playerId,
  name: 'D1Explorer',
  favoriteGame: 'bloppy',
  achievements: ['first-game'],
  challenges: [
    {
      id: 'test-daily-1',
      date: '2026-12-22',
      gameId: 'bloppy',
      targetMetric: 'score',
      targetValue: 500,
      progress: 250,
      completed: false,
    },
  ],
});
assert.equal(synced.name, 'D1Explorer');
assert.equal(synced.favorite_game, 'bloppy');

const matchRes = await post('/api/player/match', {
  playerId,
  playerName: 'D1Explorer',
  gameId: 'bloppy',
  mode: 'classic',
  score: 1200,
  won: true,
  duration: 45,
  metrics: { lines: 8 },
  favoriteGame: 'bloppy',
  achievements: ['first-win'],
  challenges: [
    {
      id: 'test-daily-1',
      date: '2026-12-22',
      gameId: 'bloppy',
      targetMetric: 'score',
      targetValue: 500,
      progress: 1200,
      completed: true,
    },
  ],
});
assert.equal(matchRes.ok, true);
assert.ok(matchRes.matchId);
assert.equal(matchRes.player.games_played, 1);
assert.equal(matchRes.player.wins, 1);
assert.ok(matchRes.player.xp >= 35);

const fetched = await get(`/api/player/${playerId}`);
assert.equal(fetched.id, playerId);
assert.equal(fetched.wins, 1);

const finalHealth = await get('/api/health');
for (const table of ['players', 'matches', 'match_players', 'achievements', 'daily_challenges', 'player_challenges']) {
  assert.ok(finalHealth.tables[table] >= 1, `Expected >= 1 row in ${table}, got ${finalHealth.tables[table]}`);
}

console.log('D1 schema bootstrap, solo match, achievements and challenges passed');
