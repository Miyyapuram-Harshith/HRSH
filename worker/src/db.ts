const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    xp INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    favorite_game TEXT,
    avatar TEXT,
    title TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    settings TEXT NOT NULL,
    winner_id TEXT,
    played_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS match_players (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    score INTEGER,
    rank INTEGER,
    metrics TEXT,
    PRIMARY KEY (match_id, player_id),
    FOREIGN KEY (match_id) REFERENCES matches(id),
    FOREIGN KEY (player_id) REFERENCES players(id)
  )`,
  `CREATE TABLE IF NOT EXISTS achievements (
    player_id TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, achievement_id),
    FOREIGN KEY (player_id) REFERENCES players(id)
  )`,
  `CREATE TABLE IF NOT EXISTS daily_challenges (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    game_id TEXT NOT NULL,
    target_metric TEXT NOT NULL,
    target_value INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS player_challenges (
    player_id TEXT NOT NULL,
    challenge_id TEXT NOT NULL,
    completed BOOLEAN DEFAULT 0,
    progress INTEGER DEFAULT 0,
    completed_at INTEGER,
    PRIMARY KEY (player_id, challenge_id),
    FOREIGN KEY (player_id) REFERENCES players(id),
    FOREIGN KEY (challenge_id) REFERENCES daily_challenges(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_matches_game_id ON matches(game_id)`,
  `CREATE INDEX IF NOT EXISTS idx_match_players_player_id ON match_players(player_id)`,
  `CREATE INDEX IF NOT EXISTS idx_players_xp ON players(xp DESC)`,
];

const APP_TABLES = [
  'players',
  'matches',
  'match_players',
  'achievements',
  'daily_challenges',
  'player_challenges',
] as const;

const schemaCache = new WeakMap<D1Database, Promise<void>>();

export interface PlayerProfileExtras {
  favoriteGame?: string | null;
  avatar?: string | null;
  title?: string | null;
  achievements?: string[];
  challenges?: ChallengeSyncItem[];
}

export interface ChallengeSyncItem {
  id: string;
  date: string;
  gameId: string;
  targetMetric: string;
  targetValue: number;
  progress: number;
  completed: boolean;
}

export interface SoloMatchInput {
  playerId: string;
  playerName?: string;
  gameId: string;
  mode: string;
  score: number;
  won: boolean;
  duration?: number;
  metrics?: Record<string, unknown>;
  favoriteGame?: string | null;
  title?: string | null;
  achievements?: string[];
  challenges?: ChallengeSyncItem[];
}

export class Database {
  private db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /** Ensures D1 schema exists once per database binding/isolate. */
  async ensureSchema(): Promise<void> {
    let pending = schemaCache.get(this.db);
    if (!pending) {
      pending = this.db
        .batch(SCHEMA_STATEMENTS.map((sql) => this.db.prepare(sql)))
        .then(() => undefined)
        .catch((err) => {
          schemaCache.delete(this.db);
          throw err;
        });
      schemaCache.set(this.db, pending);
    }
    return pending;
  }

  private buildSyncStatements(
    playerId: string,
    now: number,
    achievements?: string[],
    challenges?: ChallengeSyncItem[]
  ): D1PreparedStatement[] {
    const statements: D1PreparedStatement[] = [];

    if (achievements?.length) {
      for (const achievementId of achievements.slice(0, 32)) {
        statements.push(
          this.db
            .prepare(
              `INSERT OR IGNORE INTO achievements (player_id, achievement_id, unlocked_at)
               VALUES (?, ?, ?)`
            )
            .bind(playerId, achievementId, now)
        );
      }
    }

    if (challenges?.length) {
      for (const ch of challenges.slice(0, 12)) {
        // Ensure parent daily_challenges row exists before player_challenges FK insert.
        statements.push(
          this.db
            .prepare(
              `INSERT INTO daily_challenges (id, date, game_id, target_metric, target_value)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 date = excluded.date,
                 game_id = excluded.game_id,
                 target_metric = excluded.target_metric,
                 target_value = excluded.target_value`
            )
            .bind(ch.id, ch.date, ch.gameId, ch.targetMetric, Math.max(1, Math.trunc(ch.targetValue)))
        );
        statements.push(
          this.db
            .prepare(
              `INSERT INTO player_challenges (player_id, challenge_id, completed, progress, completed_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(player_id, challenge_id) DO UPDATE SET
                 completed = MAX(player_challenges.completed, excluded.completed),
                 progress = MAX(player_challenges.progress, excluded.progress),
                 completed_at = COALESCE(player_challenges.completed_at, excluded.completed_at)`
            )
            .bind(
              playerId,
              ch.id,
              ch.completed ? 1 : 0,
              Math.max(0, Math.trunc(ch.progress)),
              ch.completed ? now : null
            )
        );
      }
    }

    return statements;
  }

  // Player Operations
  async getPlayer(id: string) {
    await this.ensureSchema();
    return await this.db.prepare('SELECT * FROM players WHERE id = ?').bind(id).first();
  }

  async createOrUpdatePlayer(id: string, name: string, extras?: PlayerProfileExtras) {
    await this.ensureSchema();
    const now = Date.now();
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO players (id, name, favorite_game, avatar, title, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             favorite_game = COALESCE(excluded.favorite_game, players.favorite_game),
             avatar = COALESCE(excluded.avatar, players.avatar),
             title = COALESCE(excluded.title, players.title),
             updated_at = excluded.updated_at`
        )
        .bind(
          id,
          name,
          extras?.favoriteGame ?? null,
          extras?.avatar ?? null,
          extras?.title ?? null,
          now,
          now
        ),
      ...this.buildSyncStatements(id, now, extras?.achievements, extras?.challenges),
    ];

    await this.db.batch(statements);
  }

  async recordMatch(gameId: string, mode: string, settings: any, winnerId: string | null, players: any[]) {
    await this.ensureSchema();
    const matchId = crypto.randomUUID();
    const now = Date.now();

    const statements = [
      this.db
        .prepare(
          `INSERT INTO matches (id, game_id, mode, settings, winner_id, played_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(matchId, gameId, mode, JSON.stringify(settings), winnerId, now),
    ];

    for (const p of players) {
      const xp = p.won ? 50 : 10;
      statements.push(
        this.db
          .prepare('INSERT OR IGNORE INTO players (id,name,created_at,updated_at) VALUES (?,?,?,?)')
          .bind(p.id, 'Player', now, now),
        this.db
          .prepare('INSERT INTO match_players (match_id,player_id,score,rank,metrics) VALUES (?,?,?,?,?)')
          .bind(matchId, p.id, p.score, p.rank, JSON.stringify(p.metrics)),
        this.db
          .prepare(
            `UPDATE players SET games_played=games_played+1, wins=wins+?, losses=losses+?,
              level=CAST(sqrt((xp+?)/100.0) AS INTEGER)+1, xp=xp+?, updated_at=? WHERE id=?`
          )
          .bind(p.won ? 1 : 0, !p.won && winnerId ? 1 : 0, xp, xp, now, p.id)
      );
    }

    await this.db.batch(statements);
    return matchId;
  }

  async recordSoloResult(input: SoloMatchInput) {
    await this.ensureSchema();
    const matchId = crypto.randomUUID();
    const now = Date.now();
    const safeScore = Number.isFinite(input.score) ? Math.trunc(input.score) : 0;
    const xp = 10 + (input.won ? 15 : 0) + Math.min(50, Math.floor(Math.max(0, safeScore) / 100));
    const playerName = input.playerName?.trim() || 'Player';
    const settings = JSON.stringify({
      solo: true,
      duration: Math.max(0, Math.trunc(input.duration ?? 0)),
    });
    const metrics = JSON.stringify(input.metrics ?? { duration: input.duration ?? 0, won: input.won });

    const statements: D1PreparedStatement[] = [
      this.db
        .prepare('INSERT OR IGNORE INTO players (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .bind(input.playerId, playerName, now, now),
      this.db
        .prepare(
          `INSERT INTO matches (id, game_id, mode, settings, winner_id, played_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(matchId, input.gameId, input.mode, settings, input.won ? input.playerId : null, now),
      this.db
        .prepare(
          `INSERT INTO match_players (match_id, player_id, score, rank, metrics)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(matchId, input.playerId, safeScore, input.won ? 1 : 0, metrics),
      this.db
        .prepare(
          `UPDATE players SET
            name = CASE WHEN ? != 'Player' THEN ? ELSE name END,
            games_played = games_played + 1,
            wins = wins + ?,
            losses = losses + ?,
            level = CAST(sqrt((xp + ?) / 100.0) AS INTEGER) + 1,
            xp = xp + ?,
            favorite_game = COALESCE(?, favorite_game),
            title = COALESCE(?, title),
            updated_at = ?
           WHERE id = ?`
        )
        .bind(
          playerName,
          playerName,
          input.won ? 1 : 0,
          input.won ? 0 : 1,
          xp,
          xp,
          input.favoriteGame ?? null,
          input.title ?? null,
          now,
          input.playerId
        ),
      ...this.buildSyncStatements(input.playerId, now, input.achievements, input.challenges),
    ];

    await this.db.batch(statements);
    return matchId;
  }

  async unlockAchievement(playerId: string, achievementId: string) {
    await this.ensureSchema();
    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare('INSERT OR IGNORE INTO players (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .bind(playerId, 'Player', now, now),
      this.db
        .prepare(
          `INSERT OR IGNORE INTO achievements (player_id, achievement_id, unlocked_at)
           VALUES (?, ?, ?)`
        )
        .bind(playerId, achievementId, now),
    ]);
  }

  async getAchievements(playerId: string) {
    await this.ensureSchema();
    const res = await this.db
      .prepare('SELECT achievement_id, unlocked_at FROM achievements WHERE player_id = ?')
      .bind(playerId)
      .all();
    return res.results;
  }

  async getSchemaHealth(): Promise<Record<string, number>> {
    await this.ensureSchema();
    const counts: Record<string, number> = {};
    const stmts = APP_TABLES.map((table) => this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`));
    const results = await this.db.batch<{ count: number }>(stmts);
    APP_TABLES.forEach((table, idx) => {
      counts[table] = Number(results[idx]?.results?.[0]?.count ?? 0);
    });
    return counts;
  }
}
