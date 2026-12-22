export class Database {
  private db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  // Player Operations
  async getPlayer(id: string) {
    return await this.db.prepare('SELECT * FROM players WHERE id = ?').bind(id).first();
  }

  async createOrUpdatePlayer(id: string, name: string) {
    const now = Date.now();
    await this.db.prepare(`
      INSERT INTO players (id, name, created_at, updated_at) 
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET 
        name = excluded.name,
        updated_at = excluded.updated_at
    `).bind(id, name, now, now).run();
  }

  async recordMatch(gameId: string, mode: string, settings: any, winnerId: string | null, players: any[]) {
    const matchId = crypto.randomUUID();
    const now = Date.now();

    const statements = [this.db.prepare(`
      INSERT INTO matches (id, game_id, mode, settings, winner_id, played_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(matchId, gameId, mode, JSON.stringify(settings), winnerId, now)];
    for (const p of players) {
      const xp = p.won ? 50 : 10;
      statements.push(
        this.db.prepare('INSERT OR IGNORE INTO players (id,name,created_at,updated_at) VALUES (?,?,?,?)').bind(p.id,'Player',now,now),
        this.db.prepare('INSERT INTO match_players (match_id,player_id,score,rank,metrics) VALUES (?,?,?,?,?)')
          .bind(matchId,p.id,p.score,p.rank,JSON.stringify(p.metrics)),
        this.db.prepare(`UPDATE players SET games_played=games_played+1, wins=wins+?, losses=losses+?,
          level=CAST(sqrt((xp+?)/100.0) AS INTEGER)+1, xp=xp+?, updated_at=? WHERE id=?`)
          .bind(p.won?1:0,!p.won && winnerId?1:0,xp,xp,now,p.id)
      );
    }
    await this.db.batch(statements);
    return matchId;
  }

  async unlockAchievement(playerId: string, achievementId: string) {
    await this.db.prepare(`
      INSERT OR IGNORE INTO achievements (player_id, achievement_id, unlocked_at)
      VALUES (?, ?, ?)
    `).bind(playerId, achievementId, Date.now()).run();
  }

  async getAchievements(playerId: string) {
    const res = await this.db.prepare('SELECT achievement_id, unlocked_at FROM achievements WHERE player_id = ?').bind(playerId).all();
    return res.results;
  }
}
