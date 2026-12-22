// ============================================================
// HRSH — Player Service
// ============================================================
// Manages anonymous local player identity. No fake auth.
// Uses IndexedDB for persistence.
// ============================================================

import { db } from '../db/database';
import { ChallengeEngine } from '../../engine/ChallengeEngine';
import { QuestEngine } from '../../engine/QuestEngine';
import type { Player, PlayerSettings, PlayerStreak, QuestProgress } from '../../types/player';

interface RemoteChallengePayload {
  id: string;
  date: string;
  gameId: string;
  targetMetric: string;
  targetValue: number;
  progress: number;
  completed: boolean;
}

export interface SoloMatchSyncPayload {
  playerId: string;
  playerName?: string;
  gameId: string;
  mode: string;
  score: number;
  won: boolean;
  duration?: number;
  metrics?: Record<string, unknown>;
  unlockedAchievements?: string[];
  updatedQuests?: QuestProgress[];
}

function generateId(): string {
  return crypto.randomUUID();
}

function getTodayString(): string {
  return new Date().toISOString().split('T')[0];
}

export class PlayerService {
  /**
   * Get or create the local player.
   */
  static async getOrCreatePlayer(): Promise<Player> {
    let player: Player | undefined;
    const players = await db.players.toArray();
    
    if (players.length > 0) {
      player = players[0];
    } else {
      // First visit — create anonymous player
      player = {
        id: generateId(),
        name: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.players.add(player);

      // Create default settings
      const settings: PlayerSettings = {
        playerId: player.id,
        theme: 'dark',
        reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
        soundEnabled: true,
        musicEnabled: false,
        volume: 0.7,
        hapticFeedback: true,
      };
      await db.settings.add(settings);
    }
    
    return player;
  }

  private static buildChallengePayloads(
    quests: QuestProgress[],
    matchScore?: { gameId: string; score: number }
  ): RemoteChallengePayload[] {
    const today = ChallengeEngine.getTodayDateString();
    const daily = ChallengeEngine.getDailyChallenge(today);
    const items: RemoteChallengePayload[] = [
      {
        id: `daily:${daily.id}`,
        date: today,
        gameId: daily.gameId,
        targetMetric: 'score',
        targetValue: daily.targetScore,
        progress: matchScore && matchScore.gameId === daily.gameId ? Math.max(0, Math.round(matchScore.score)) : 0,
        completed: Boolean(matchScore && matchScore.gameId === daily.gameId && matchScore.score >= daily.targetScore),
      },
    ];

    for (const q of quests) {
      const def = QuestEngine.getDefinition(q.questId);
      if (!def) continue;
      items.push({
        id: `${today}:${q.questId}`,
        date: today,
        gameId: def.condition.gameId || 'all',
        targetMetric: def.condition.eventType === 'GAME_WON' ? 'wins' : 'games',
        targetValue: def.target,
        progress: q.progress,
        completed: q.completed,
      });
    }

    return items;
  }

  private static async collectLocalExtras(playerId: string) {
    let favoriteGame: string | null = null;
    let achievements: string[] = [];
    let quests: QuestProgress[] = [];

    try {
      const [recent, favs, unlocked, activeQuests] = await Promise.all([
        db.recentGames.where('playerId').equals(playerId).toArray(),
        db.favorites.where('playerId').equals(playerId).toArray(),
        db.achievements.where('playerId').equals(playerId).toArray(),
        QuestEngine.getActiveQuests(playerId).catch(() => []),
      ]);
      const topRecent = recent.sort((a, b) => (b.playCount || 0) - (a.playCount || 0))[0];
      favoriteGame = topRecent?.gameId || favs[0]?.gameId || null;
      achievements = unlocked.map((a) => a.achievementId);
      quests = activeQuests;
    } catch {
      // Optional local metadata enrichment can fail safely when IndexedDB is restricted.
    }

    return { favoriteGame, achievements, quests };
  }

  private static async applyRemotePlayerStats(playerId: string, remotePlayer: any) {
    if (!remotePlayer) return null;
    const stats = {
      xp: remotePlayer.xp,
      level: remotePlayer.level,
      gamesPlayed: remotePlayer.games_played,
      wins: remotePlayer.wins,
      losses: remotePlayer.losses,
      title: remotePlayer.title,
    };
    await db.players.update(playerId, stats).catch(() => {});
    return stats;
  }

  static async sync(player: Player) {
    try {
      const URL_BASE = window.location.origin;
      const { favoriteGame, achievements, quests } = await PlayerService.collectLocalExtras(player.id);
      const res = await fetch(`${URL_BASE}/api/player/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(3500),
        body: JSON.stringify({
          id: player.id,
          name: player.name,
          favoriteGame,
          title: player.title ?? null,
          achievements,
          challenges: PlayerService.buildChallengePayloads(quests),
        }),
      });
      if (res.ok) {
        const remotePlayer = await res.json();
        return await PlayerService.applyRemotePlayerStats(player.id, remotePlayer);
      }
    } catch (err) {
      console.warn("Failed to sync player profile with server:", err);
    }

    return null;
  }

  static async syncSoloMatch(payload: SoloMatchSyncPayload) {
    try {
      const URL_BASE = window.location.origin;
      const { favoriteGame, achievements, quests } = await PlayerService.collectLocalExtras(payload.playerId);
      const mergedAchievements = Array.from(
        new Set([...achievements, ...(payload.unlockedAchievements ?? [])])
      );
      const mergedQuests = payload.updatedQuests?.length ? payload.updatedQuests : quests;
      const res = await fetch(`${URL_BASE}/api/player/match`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          playerId: payload.playerId,
          playerName: payload.playerName,
          gameId: payload.gameId,
          mode: payload.mode,
          score: payload.score,
          won: payload.won,
          duration: payload.duration ?? 0,
          metrics: payload.metrics ?? {},
          favoriteGame: favoriteGame ?? payload.gameId,
          achievements: mergedAchievements,
          challenges: PlayerService.buildChallengePayloads(mergedQuests, {
            gameId: payload.gameId,
            score: payload.score,
          }),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        return await PlayerService.applyRemotePlayerStats(payload.playerId, data?.player);
      }
    } catch (err) {
      console.warn("Failed to record solo match with server:", err);
    }

    return null;
  }

  static async updateName(playerId: string, name: string): Promise<Player> {
    await db.players.update(playerId, { name, updatedAt: Date.now() });
    const player = await db.players.get(playerId);
    if (!player) throw new Error('Player not found');
    return player;
  }

  static async setPremium(playerId: string, isPremium: boolean): Promise<Player> {
    await db.players.update(playerId, { isPremium, updatedAt: Date.now() });
    const player = await db.players.get(playerId);
    if (!player) throw new Error('Player not found');
    return player;
  }

  static async getSettings(playerId: string): Promise<PlayerSettings | undefined> {
    return db.settings.get(playerId);
  }

  static async updateSettings(playerId: string, updates: Partial<PlayerSettings>): Promise<void> {
    await db.settings.update(playerId, updates);
  }

  // ---- Streak ----

  static async updateStreak(playerId: string): Promise<PlayerStreak> {
    let streak = await db.streaks.get(playerId);
    if (!streak) {
      streak = {
        playerId,
        currentStreak: 0,
        longestStreak: 0,
        lastPlayedDate: '',
        streakFreezes: 0,
      };
      await db.streaks.add(streak);
    }

    const today = getTodayString();
    
    if (streak.lastPlayedDate === today) {
      // Already played today
      return streak;
    }

    // Check if missed days can be covered by freezes
    if (streak.lastPlayedDate !== '') {
      const lastDate = new Date(streak.lastPlayedDate);
      const currDate = new Date(today);
      const diffDays = Math.floor((currDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));

      if (diffDays === 1) {
        // Perfect streak continues
        streak.currentStreak += 1;
      } else if (diffDays > 1) {
        // Missed one or more days
        const missedDays = diffDays - 1;
        if (streak.streakFreezes >= missedDays) {
          // Consume freezes
          streak.streakFreezes -= missedDays;
          streak.currentStreak += 1; // Count today
        } else {
          // Streak broken
          streak.currentStreak = 1;
        }
      }
    } else {
      // First ever play
      streak.currentStreak = 1;
    }

    streak.longestStreak = Math.max(streak.longestStreak, streak.currentStreak);
    streak.lastPlayedDate = today;

    await db.streaks.update(playerId, streak);
    return streak;
  }

  static async getStreak(playerId: string): Promise<PlayerStreak | undefined> {
    return db.streaks.get(playerId);
  }

  static async addStreakFreeze(playerId: string): Promise<PlayerStreak> {
    let streak = await db.streaks.get(playerId);
    if (!streak) {
      streak = {
        playerId,
        currentStreak: 0,
        longestStreak: 0,
        lastPlayedDate: '',
        streakFreezes: 0,
      };
      await db.streaks.add(streak);
    }
    streak.streakFreezes += 1;
    await db.streaks.update(playerId, streak);
    return streak;
  }

  // ---- Favorites ----

  static async setFavorite(playerId: string, gameId: string, enabled: boolean) {
    await db.transaction('rw',db.favorites,async () => {
      const entries = db.favorites.where({playerId,gameId});
      if (!enabled) await entries.delete();
      else if (!(await entries.first())) await db.favorites.add({playerId,gameId,addedAt:Date.now()});
    });
  }

  static async isFavorite(playerId: string, gameId: string): Promise<boolean> {
    const count = await db.favorites.where({ playerId, gameId }).count();
    return count > 0;
  }

  static async getFavorites(playerId: string): Promise<string[]> {
    const favs = await db.favorites.where('playerId').equals(playerId).toArray();
    return favs.map((f) => f.gameId);
  }

  /**
   * Check if this is the player's first visit (no name set).
   */
  static async isFirstVisit(playerId: string): Promise<boolean> {
    const player = await db.players.get(playerId);
    return !player?.name;
  }
}
