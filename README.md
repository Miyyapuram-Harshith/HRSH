# HRSH Arcade

A React arcade with keyboard and touch games, private rooms and typing practice. The Worker serves the app and routes WebSockets to Cloudflare Durable Objects. D1 stores multiplayer profiles and results. IndexedDB stores the current device's identity, settings, solo history and personal bests.

## Run locally

Use Node 22.18+ or a recent Node 24+ release with built-in TypeScript stripping. From the project root run

```sh
npm ci
npm run build
npx wrangler d1 migrations apply hrsh-db --local
npx wrangler dev --local --port 8787
```

The Worker also creates missing D1 tables automatically on first database access (`GET /api/health`, profile sync, or match completion).

Open [the local arcade](http://localhost:8787). For hot reload, also start `npm run dev` and open the Vite URL on port 5173. Use separate browser profiles for two players. Ordinary tabs share a player ID.

## Check changes

```sh
npm run lint
npm run check:worker
npm test
npm run build
node tests/search.mjs
```

With the local Worker running, `npm run test:d1` checks automatic D1 table creation and persistence across all six tables (`players`, `matches`, `match_players`, `achievements`, `daily_challenges`, `player_challenges`), and `npm run test:rooms` creates two temporary players and a private room in local storage to verify codes, URLs, shared typing challenges, standings, rematches, and D1 win and XP updates.

For browser checks, use Chrome and a local Worker with the latest build. The optional Playwright tests use separate browser contexts and block external HTTP requests.

```sh
npm install --no-save --package-lock=false playwright
node tests/controls.cjs
node tests/lobby.cjs
node tests/cursors.cjs
```

Set `HRSH_URL` to override the default local origin. The controls test simulates slow profile sync and checks keyboard and touch input. The lobby test deliberately waits twice so the room can hibernate before Ready and between turns. The cursor test verifies character alignment in two browser sessions, mobile resizing, backspacing, rejoining, and spectator mode.

## Adding a game

Register its metadata and lazy import in `src/data/games.ts`. The build uses the registry to generate game pages and the sitemap. The canonical site origin is defined in `src/data/seo.ts` and referenced in `public/robots.txt`. Shared match rules live in `worker/src/MatchEngine.ts`. The room URL, WebSocket and visible invite code use the same five-character ID.

## Operational limits

- The profile is a browser identity with a nickname. It does not provide verified accounts or cross-device recovery. Keep personal details out of nicknames and rooms.
- The typing and sprint clients report their own progress. Use standings for casual play only.
- Cloudflare bindings and migrations are in `wrangler.json`. The D1 schema is in `worker/schema.sql` and `worker/migrations/0001_init.sql`. Apply to production with `npx wrangler d1 migrations apply hrsh-db --remote` or ping `/api/health` after `npx wrangler deploy`.
