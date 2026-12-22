import { Env } from './index';
import { GAME_SCHEMAS } from '../../src/data/gameSchemas';
import { MatchEngine } from './MatchEngine';
import { Database } from './db';

export interface RoomSettings {
  gameId: string;
  mode: string;
  maxPlayers: number;
  visibility: 'private' | 'public' | 'unlisted';
  roomName: string;
  spectatorsAllowed: boolean;
  autoStartWhenFull: boolean;
  countdownSeconds: number;
  rematchSameRoom: boolean;
  gameSettings?: Record<string, any>;
}

interface Player {
  id: string;
  name: string;
  isReady: boolean;
  isHost: boolean;
  isSpectator: boolean;
  customization?: Record<string, any>;
  ws?: WebSocket;
  connectionState: 'CONNECTED' | 'DISCONNECTED';
  disconnectTimer?: any;
  teamId?: string; // Team support
  // Match Engine generic fields
  progress: number;
  liveMetricValue: number;
  rank?: number;
  finished: boolean;
}

type RoomStatus = 'WAITING' | 'READY' | 'COUNTDOWN' | 'PLAYING' | 'FINISHING' | 'RESULTS' | 'CLOSED';

interface SleepingRoom {
  roomId: string;
  version: number;
  status: RoomStatus;
  teams: Array<{id: string; name: string; color: string; joinCode: string}>;
  gameState: unknown;
  players: Omit<Player, 'ws' | 'disconnectTimer'>[];
}

export class RoomDurableObject {
  private state: DurableObjectState;
  private env: Env;
  
  private players: Map<string, Player> = new Map();
  private settings: RoomSettings | null = null;
  private status: RoomStatus = 'WAITING';
  private roomId: string;
  private isCreated: boolean = false;
  private version: number = 0;
  
  private gameId: string = 'tic-tac-toe';
  private mode: string = 'classic';
  private gameSettings: any = {};

  private createdAt: number = 0;
  
  // Team systems
  private teamsEnabled: boolean = false;
  private teams: any[] = [];
  
  private gameState: any = null; // Authoritative game state
  private countdownTimer: any = null;
  private countdownValue: number = 0;
  
  private gameTickTimer: any = null;
  private progressChanged = false;
  private progressTickTimer: any = null; // For high-frequency throttled broadcasts

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
    this.roomId = 'unknown'; 
    
    this.state.blockConcurrencyWhile(async () => {
      this.isCreated = (await this.state.storage.get('isCreated')) || false;
      const savedSettings = await this.state.storage.get<RoomSettings>('settings');
      if (savedSettings) this.settings = savedSettings;
      
      this.gameId = (await this.state.storage.get('gameId')) || 'tic-tac-toe';
      this.mode = (await this.state.storage.get('mode')) || 'classic';
      this.gameSettings = (await this.state.storage.get('gameSettings')) || {};

      this.createdAt = (await this.state.storage.get('createdAt')) || Date.now();

      // A hibernated object wakes on a message without another fetch or JOIN.
      // Match only sockets that actually finished the join handshake.
      const sockets = new Map<string, WebSocket>();
      for (const ws of this.state.getWebSockets()) {
        const info = ws.deserializeAttachment();
        if (info?.joined) sockets.set(info.playerId, ws);
      }
      if (!sockets.size) return;
      const saved = await this.state.storage.get<SleepingRoom>('sleepingRoom');
      if (!saved) return;
      this.roomId = saved.roomId;
      this.version = saved.version;
      this.status = saved.status;
      this.teams = saved.teams;
      this.teamsEnabled = saved.teams.length > 0;
      this.gameState = saved.gameState;
      for (const player of saved.players) {
        const ws = sockets.get(player.id);
        if (ws) this.players.set(player.id, { ...player, ws });
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const segments = url.pathname.split('/');
    this.roomId = segments[3];

    if (url.pathname.startsWith('/api/init/') && request.method === 'POST') {
      if (this.isCreated) return new Response('Room exists', { status: 409 });
      this.isCreated = true;
      let payload: any = {};
      try {
        payload = await request.json();
      } catch {
        // ignore
      }
      
      const gameId = payload.gameId || payload.settings?.gameId || 'tic-tac-toe';
      const mode = payload.mode || payload.settings?.mode || 'classic';
      const gameSettings = payload.gameSettings || payload.settings?.gameSettings || {};
      
      const baseSettings: RoomSettings = {
        gameId,
        mode,
        maxPlayers: payload.maxPlayers || payload.settings?.maxPlayers || 2,
        visibility: payload.visibility || payload.settings?.visibility || 'private',
        roomName: payload.roomName || payload.settings?.roomName || 'HRSH Room',
        spectatorsAllowed: payload.spectatorsAllowed ?? payload.settings?.spectatorsAllowed ?? true,
        autoStartWhenFull: payload.autoStartWhenFull ?? payload.settings?.autoStartWhenFull ?? false,
        countdownSeconds: payload.countdownSeconds ?? payload.settings?.countdownSeconds ?? 3,
        rematchSameRoom: payload.rematchSameRoom ?? payload.settings?.rematchSameRoom ?? true,
        gameSettings: { ...gameSettings }
      };

      // Ensure defaults exist for gameSettings based on schema
      const schema = GAME_SCHEMAS[gameId];
      if (schema) {
        schema.forEach(s => {
          if (baseSettings.gameSettings![s.key] === undefined) {
            baseSettings.gameSettings![s.key] = s.defaultValue;
          }
        });
      }

      this.gameId = gameId;
      this.mode = mode;
      this.settings = baseSettings;
      this.gameSettings = baseSettings.gameSettings;

      this.createdAt = Date.now();
      
      await Promise.all([
        this.state.storage.put('isCreated', true),
        this.state.storage.put('gameId', this.gameId),
        this.state.storage.put('mode', this.mode),
        this.state.storage.put('settings', this.settings),
        this.state.storage.put('gameSettings', this.gameSettings),

        this.state.storage.put('createdAt', this.createdAt)
      ]);

      return new Response(JSON.stringify({
        roomCode: this.roomId,
        gameId: this.gameId,
        mode: this.mode,
        settings: this.settings,
        gameSettings: this.gameSettings,
        createdAt: this.createdAt
      }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
    }

    if (request.headers.get('Upgrade') === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair());
      const playerId = url.searchParams.get('playerId') || 'unknown';
      const playerName = url.searchParams.get('playerName') || 'Anonymous';
      
      this.state.acceptWebSocket(server, [playerId]);
      server.serializeAttachment({ playerId, playerName });
      
      if (!this.isCreated) {
        server.send(JSON.stringify({ type: 'ERROR', code: 'ROOM_NOT_FOUND', message: 'Room not found.' }));
        server.close(4004, 'Room Not Found');
        return new Response(null, { status: 101, webSocket: client });
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Expected WebSocket', { status: 400 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    try {
      const msg = JSON.parse(message as string);
      const attachment = ws.deserializeAttachment();
      const playerId = attachment?.playerId || 'unknown';
      
      if (msg.type === 'ROOM_JOIN') {
        await this.handleRoomJoin(ws, msg, attachment);
      } else if (msg.type === 'PING') {
        ws.send(JSON.stringify({ type: 'PONG' }));
      } else {
        if (this.players.get(playerId)?.ws === ws) await this.handleMessage(playerId, msg);
      }
    } catch (err) {
      console.error('Invalid message format', err);
    }
  }

  async webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean) {
    const attachment = ws.deserializeAttachment();
    if (attachment?.playerId && this.players.get(attachment.playerId)?.ws === ws) {
      this.handleDisconnect(attachment.playerId);
    }
  }

  async webSocketError(ws: WebSocket, _error: unknown) {
    const attachment = ws.deserializeAttachment();
    if (attachment?.playerId && this.players.get(attachment.playerId)?.ws === ws) {
      this.handleDisconnect(attachment.playerId);
    }
  }

  private async handleRoomJoin(ws: WebSocket, msg: any, attachment: any) {
    const playerId = attachment?.playerId;
    const playerName = msg.playerName || attachment?.playerName;
    const initialSettings = msg.initialSettings;
    const customization = msg.customizations?.[this.settings?.gameId ?? this.gameId] ?? msg.customization ?? {};
    
    if (this.status === 'CLOSED') {
      ws.send(JSON.stringify({ type: 'ERROR', code: 'ROOM_CLOSED', message: 'This room is closed.' }));
      return;
    }

    // Check if player is already in room (reconnect)
    const existingPlayer = this.players.get(playerId);
    if (existingPlayer) {
      if (existingPlayer.ws && existingPlayer.ws !== ws) {
        existingPlayer.ws.serializeAttachment({playerId, joined:false});
        existingPlayer.ws.close(4001, 'Another tab joined this room');
      }
      ws.serializeAttachment({playerId, joined:true});
      existingPlayer.ws = ws;
      existingPlayer.name = playerName || existingPlayer.name;
      if (customization) {
        existingPlayer.customization = { ...existingPlayer.customization, ...customization };
      }
      existingPlayer.connectionState = 'CONNECTED';
      if (existingPlayer.disconnectTimer) {
        clearTimeout(existingPlayer.disconnectTimer);
        existingPlayer.disconnectTimer = undefined;
      }
      ws.send(JSON.stringify({ type: 'ROOM_JOINED' }));
      this.broadcastState();
      return;
    }

    const isHost = this.players.size === 0;

    if (!this.settings || !this.settings.gameId) {
      // If this is the first player and initialSettings are provided, use them
      const initSettings = initialSettings || {};
      const gameId = initSettings.gameId || this.gameId || 'tic-tac-toe';
      const baseSettings: RoomSettings = {
        gameId,
        mode: initSettings.mode || this.mode || 'classic',
        maxPlayers: initSettings.maxPlayers || 2,
        visibility: initSettings.visibility || 'private',
        roomName: initSettings.roomName || `${playerName}'s Room`,
        spectatorsAllowed: initSettings.spectatorsAllowed ?? true,
        autoStartWhenFull: initSettings.autoStartWhenFull ?? false,
        countdownSeconds: initSettings.countdownSeconds ?? 3,
        rematchSameRoom: initSettings.rematchSameRoom ?? true,
        gameSettings: initSettings.gameSettings || {}
      };

      this.settings = baseSettings;
      this.gameId = this.settings.gameId;
      this.mode = this.settings.mode;
      
      // Ensure defaults exist for gameSettings based on schema
      const schema = GAME_SCHEMAS[this.settings.gameId];
      if (schema) {
        if (!this.settings.gameSettings) this.settings.gameSettings = {};
        schema.forEach(s => {
          if (this.settings!.gameSettings![s.key] === undefined) {
            this.settings!.gameSettings![s.key] = s.defaultValue;
          }
        });
      }
      
      this.gameSettings = this.settings.gameSettings;
      this.state.storage.put('settings', this.settings);
      this.state.storage.put('gameId', this.gameId);
      this.state.storage.put('mode', this.mode);
      this.state.storage.put('gameSettings', this.gameSettings);
      
      // Initialize teams if needed
      if (this.settings.gameSettings?.teamMode || this.settings.gameSettings?.teams) {
        this.initializeTeams();
      }
    }

    if (!this.teamsEnabled && (this.settings.gameSettings?.teams || this.settings.gameSettings?.teamMode)) this.initializeTeams();
    const activePlayersCount = Array.from(this.players.values()).filter(p => !p.isSpectator).length;
    const isFull = this.status !== 'WAITING' || activePlayersCount >= this.settings.maxPlayers;
    
    if (isFull && !this.settings.spectatorsAllowed) {
      ws.send(JSON.stringify({ type: 'ERROR', code: 'ROOM_FULL', message: 'Room is full.' }));
      return;
    }

    const isSpectator = isFull;

    let assignedTeamId: string | undefined;
    
    if (this.teamsEnabled && msg.requestedTeamCode) {
      const requestedTeam = this.teams.find(t => t.joinCode === msg.requestedTeamCode || t.id === msg.requestedTeamCode);
      if (requestedTeam) {
        // Count players in team
        const teamPlayers = Array.from(this.players.values()).filter(p => p.teamId === requestedTeam.id);
        const maxPerTeam = this.settings.maxPlayers / this.teams.length;
        if (teamPlayers.length >= maxPerTeam) {
          ws.send(JSON.stringify({ type: 'ERROR', code: 'TEAM_FULL', message: 'This team is full.' }));
          return;
        }
        assignedTeamId = requestedTeam.id;
      } else {
        ws.send(JSON.stringify({ type: 'ERROR', code: 'INVALID_TEAM', message: 'Invalid team code.' }));
        return;
      }
    } else if (this.teamsEnabled) {
      // Auto-assign to smallest team
      let smallestTeam = this.teams[0];
      let smallestCount = Infinity;
      for (const t of this.teams) {
        const count = Array.from(this.players.values()).filter(p => p.teamId === t.id).length;
        if (count < smallestCount) {
          smallestCount = count;
          smallestTeam = t;
        }
      }
      if (smallestTeam) {
        assignedTeamId = smallestTeam.id;
      }
    }

    const player: Player = {
      id: playerId,
      name: playerName,
      isReady: false,
      isHost,
      isSpectator,
      customization,
      ws,
      connectionState: 'CONNECTED',
      progress: 0,
      liveMetricValue: 0,
      finished: false,
      teamId: assignedTeamId
    };

    ws.serializeAttachment({playerId, joined:true});
    this.players.set(playerId, player);
    
    ws.send(JSON.stringify({ type: 'ROOM_JOINED' }));
    this.broadcastState();
    this.updateLiveIndex();
  }

  private async handleMessage(playerId: string, msg: any) {
    const player = this.players.get(playerId);
    if (!player) return;

    switch (msg.type) {
      case 'ROOM_SETTINGS_UPDATE':
        if (player.isHost && this.status === 'WAITING') {
          const newSettings = { ...this.settings, ...msg.settings } as RoomSettings;
          
          if (newSettings.gameSettings && newSettings.gameId) {
            const schema = GAME_SCHEMAS[newSettings.gameId];
            if (schema) {
              const validatedGameSettings: Record<string, any> = {};
              for (const s of schema) {
                const val = newSettings.gameSettings[s.key];
                if (val !== undefined) {
                  if (s.type === 'slider' || s.type === 'number') {
                    validatedGameSettings[s.key] = Number(val) || s.defaultValue;
                  } else {
                    validatedGameSettings[s.key] = val;
                  }
                } else {
                  validatedGameSettings[s.key] = s.defaultValue;
                }
              }
              newSettings.gameSettings = validatedGameSettings;
            }
          }

          this.settings = newSettings;
          this.state.storage.put('settings', this.settings);
          
          if (newSettings.gameSettings?.teamMode || newSettings.gameSettings?.teams) {
            if (!this.teamsEnabled) {
              this.initializeTeams();
            }
          } else {
            this.teamsEnabled = false;
            this.teams = [];
            for (const p of this.players.values()) {
              p.teamId = undefined;
            }
          }
          
          this.broadcastState();
          this.updateLiveIndex();
        }
        break;

      case 'JOIN_TEAM':
        if (this.status === 'WAITING' && this.teamsEnabled && !player.isSpectator) {
          const teamCode = msg.teamCode?.toUpperCase();
          const targetTeam = this.teams.find(t => t.joinCode === teamCode);
          if (targetTeam) {
            // Validate capacity
            const teamMembers = Array.from(this.players.values()).filter(p => p.teamId === targetTeam.id);
            const teamSizeLimit = this.settings?.gameSettings?.teamSize ||
              Math.ceil((this.settings?.maxPlayers || 2) / this.teams.length);
            if (player.teamId === targetTeam.id || teamMembers.length < teamSizeLimit) {
              player.teamId = targetTeam.id;
              this.broadcastState();
            } else {
              player.ws?.send(JSON.stringify({ type: 'TEAM_ERROR', message: 'Team is full.' }));
            }
          } else {
            player.ws?.send(JSON.stringify({ type: 'TEAM_ERROR', message: 'Invalid team code.' }));
          }
        }
        break;

      case 'PLAYER_CUSTOMIZATION_UPDATE':
        if (this.status === 'WAITING' || this.status === 'READY') {
          player.customization = msg.customization || {};
          this.broadcastState();
        }
        break;

      case 'TOGGLE_READY':
        if (this.status === 'WAITING' && !player.isSpectator) {
          player.isReady = typeof msg.ready === 'boolean' ? msg.ready : !player.isReady;
          this.broadcastState();
          this.checkAutoStart();
        }
        break;

      case 'START_NOW':
        if (player.isHost && this.status === 'WAITING') {
          this.startCountdown();
        }
        break;

      case 'LEAVE_ROOM':
        this.handleDisconnect(playerId, true);
        break;

      case 'KICK_PLAYER':
        if (player.isHost && msg.targetId && msg.targetId !== playerId) {
          const target = this.players.get(msg.targetId);
          if (target && target.ws) {
            target.ws.send(JSON.stringify({ type: 'KICKED' }));
            target.ws.close();
            this.handleDisconnect(msg.targetId, true);
          }
        }
        break;

      case 'TRANSFER_HOST':
        if (player.isHost && msg.targetId && msg.targetId !== playerId) {
          const target = this.players.get(msg.targetId);
          if (target) {
            player.isHost = false;
            target.isHost = true;
            this.broadcastState();
          }
        }
        break;

      case 'GAME_ACTION':
        if (player.isSpectator) break;
        if (this.status === 'PLAYING' || this.status === 'FINISHING') {
          this.processGameAction(playerId, msg.action);
        }
        break;

      case 'MATCH_PROGRESS':
      case 'MATCH_FINISHED': {
        if (this.status !== 'PLAYING' && this.status !== 'FINISHING') break;
        if (!this.isRace() || player.isSpectator || player.finished ||
            Date.now() < this.gameState.startTime) break;
        const { progress, liveMetricValue } = msg.payload ?? {};
        if (!Number.isFinite(progress) || progress < 0 || progress > 1 ||
            !Number.isFinite(liveMetricValue) || liveMetricValue < 0) break;
        this.progressChanged = true;
        player.progress = progress;
        player.liveMetricValue = liveMetricValue;
        if (msg.type === 'MATCH_FINISHED') {
          player.finished = true;
          this.checkMatchEnd();
        }
        break;
      }

      case 'REMATCH':
        if (this.status === 'RESULTS' && player.isHost) {
          this.status = 'WAITING';
          this.gameState = null;
          if (this.gameTickTimer) {
            clearInterval(this.gameTickTimer);
            this.gameTickTimer = null;
          }
          if (this.progressTickTimer) {
            clearInterval(this.progressTickTimer);
            this.progressTickTimer = null;
          }
          for (const p of this.players.values()) {
            p.isReady = false;
            p.progress = 0;
            p.liveMetricValue = 0;
            p.finished = false;
            p.rank = undefined;
          }
          this.broadcastState();
          this.updateLiveIndex();
        }
        break;
    }
  }

  private checkAutoStart() {
    if (this.settings?.autoStartWhenFull) {
      const activePlayers = Array.from(this.players.values()).filter(p => !p.isSpectator);
      if (activePlayers.length === this.settings.maxPlayers && activePlayers.every(p => p.isReady)) {
        this.startCountdown();
      }
    }
  }

  private startCountdown() {
    const ready = [...this.players.values()].filter(p=>!p.isSpectator && p.connectionState==='CONNECTED');
    if (ready.length < (this.settings?.gameId==='imposter'?3:2)) return;
    this.status = 'COUNTDOWN';
    this.countdownValue = this.settings?.countdownSeconds || 3;
    this.broadcastState();
    this.updateLiveIndex();

    if (this.countdownTimer) clearInterval(this.countdownTimer);
    
    this.countdownTimer = setInterval(() => {
      this.countdownValue--;
      if (this.countdownValue <= 0) {
        clearInterval(this.countdownTimer);
        this.startGame();
      } else {
        this.broadcastState();
      }
    }, 1000);
  }

  private initializeTeams() {
    this.teamsEnabled = true;
    const generateCode = () => Math.random().toString(36).substring(2, 6).toUpperCase();
    
    this.teams = [
      { id: 'team-red', name: 'Red Team', color: '#ef4444', joinCode: generateCode() },
      { id: 'team-blue', name: 'Blue Team', color: '#3b82f6', joinCode: generateCode() }
    ];
    
    // Auto-assign existing players if unassigned
    let redCount = 0;
    let blueCount = 0;
    for (const p of this.players.values()) {
      if (!p.isSpectator && !p.teamId) {
        if (redCount <= blueCount) {
          p.teamId = 'team-red';
          redCount++;
        } else {
          p.teamId = 'team-blue';
          blueCount++;
        }
      } else if (p.teamId === 'team-red') {
        redCount++;
      } else if (p.teamId === 'team-blue') {
        blueCount++;
      }
    }
  }

  private isRace() {
    return ['typing','hrsh-karts','puff-patrol'].includes(this.settings?.gameId ?? '');
  }

  private startGame() {
    this.status = 'PLAYING';
    // Players still in the reconnect grace period cannot participate in this round.
    for (const p of this.players.values()) {
      if (p.connectionState === 'DISCONNECTED') p.isSpectator = true;
    }
    const activePlayers = Array.from(this.players.values()).filter(p => !p.isSpectator && p.connectionState === 'CONNECTED');

    // Use MatchEngine to initialize state
    this.gameState = MatchEngine.initialize(this.settings?.gameId || '', this.settings, activePlayers);
    
    if (['snake-arena','chess','imposter'].includes(this.settings?.gameId ?? '')) {
      if (this.gameTickTimer) clearInterval(this.gameTickTimer);
      this.gameTickTimer = setInterval(() => {
        const { updated, matchEnded } = MatchEngine.tick(this.settings?.gameId || '', this.gameState);
        if (matchEnded) this.endMatch();
        else if (updated) this.broadcastState();
      }, this.settings?.gameId === 'snake-arena' ? 150 : 1000);
    } else if (this.isRace()) {
      if (this.progressTickTimer) clearInterval(this.progressTickTimer);
      this.progressChanged = false;
      this.progressTickTimer = setInterval(() => {
        if (this.progressChanged) this.tickProgressBroadcast();
      }, this.settings?.gameId === 'typing' ? 60 : 150);
      
      const race = this.gameState;
      setTimeout(() => {
        if (this.gameState === race) this.endMatch();
      }, race.startTime - Date.now() + race.duration * 1000 + 1200);
    }

    this.broadcastState();
    this.updateLiveIndex();
  }

  private processGameAction(playerId: string, action: any) {
    if (!this.gameState || this.gameState.winner || this.gameState.isDraw) return;
    
    const { updated, matchEnded } = MatchEngine.processAction(
      this.settings?.gameId || '',
      action,
      playerId,
      this.gameState
    );

    if (matchEnded) this.endMatch();
    else if (updated) this.broadcastState();
  }

  private tickProgressBroadcast() {
    if (this.status !== 'PLAYING' && this.status !== 'FINISHING') return;

    const activePlayers = Array.from(this.players.values()).filter(p => !p.isSpectator);
    this.progressChanged = false;
    // Sort players by progress or score to compute ranks
    const sorted = [...activePlayers].sort((a, b) => b.progress - a.progress || b.liveMetricValue - a.liveMetricValue);
    sorted.forEach((p, index) => {
      p.rank = index + 1;
    });

    const clientPlayers = activePlayers.map(p => ([
      p.id,
      p.progress,
      p.liveMetricValue,
      p.rank,
      p.finished ? 1 : 0
    ]));

    const msg = JSON.stringify({
      type: 'MATCH_PROGRESS_UPDATE',
      leaderboard: clientPlayers // Compact format: [id, progress, liveValue, rank, finished]
    });

    for (const p of this.players.values()) {
      if (p.ws && p.ws.readyState === WebSocket.OPEN) {
        try { p.ws.send(msg); } catch {}
      }
    }
  }

  private checkMatchEnd() {
    const activePlayers = Array.from(this.players.values()).filter(p => !p.isSpectator);
    const allFinished = activePlayers.every(p => p.finished);
    if (allFinished) {
      this.endMatch();
    } else if (this.status === 'PLAYING') {
      this.status = 'FINISHING';
      this.broadcastState();
    }
  }

  private endMatch() {
    if (this.status !== 'PLAYING' && this.status !== 'FINISHING') return;
    const players = Array.from(this.players.values()).filter(p=>!p.isSpectator);
    if (this.isRace()) {
      this.tickProgressBroadcast();
      players.sort((a,b)=>(a.rank ?? 0)-(b.rank ?? 0));
      const [first,second]=players;
      this.gameState.isDraw = !!second && first.progress===second.progress && first.liveMetricValue===second.liveMetricValue;
      this.gameState.winner = this.gameState.isDraw ? null : first?.id ?? null;
    }
    this.status = 'RESULTS';
    if (this.progressTickTimer) clearInterval(this.progressTickTimer);
    if (this.gameTickTimer) clearInterval(this.gameTickTimer);
    this.progressTickTimer = this.gameTickTimer = null;
    const {winner,imposterId}=this.gameState;
    if (this.env.DB && this.settings) {
      const db = new Database(this.env.DB);
      const scores = players.map(p=>({
        id:p.id, score:p.liveMetricValue || this.gameState.scores?.[p.id] || 0,
        rank:p.rank ?? (winner===p.id ? 1 : 0),
        won:winner==='CIVILIANS' ? p.id!==imposterId : winner===p.id,
        metrics:{progress:p.progress}
      }));
      this.state.waitUntil(db.recordMatch(this.settings.gameId,this.settings.mode,this.settings,winner ?? null,scores)
        .catch(err=>console.error('Match save failed',err)));
    }
    this.broadcastState();
    this.updateLiveIndex();
  }

  private handleDisconnect(playerId: string, immediate = false) {
    const player = this.players.get(playerId);
    if (!player) return;

    if (player.ws?.readyState === WebSocket.OPEN) player.ws.serializeAttachment({playerId, joined:false});
    player.connectionState = 'DISCONNECTED';
    player.isReady = false;
    player.ws = undefined;
    if (this.status === 'COUNTDOWN' && !player.isSpectator) {
      clearInterval(this.countdownTimer);
      this.countdownValue = 0;
      this.status = 'WAITING';
      this.updateLiveIndex();
    }

    const remove = () => {
      if (player.connectionState === 'CONNECTED') return;
      this.players.delete(playerId);

      if (this.players.size === 0) {
        if(this.gameTickTimer) clearInterval(this.gameTickTimer);
        if(this.countdownTimer) clearInterval(this.countdownTimer);
        if(this.progressTickTimer) clearInterval(this.progressTickTimer);
        this.gameState = null;
        this.status = 'WAITING';
        this.state.storage.delete('sleepingRoom');
        this.updateLiveIndex(true);
        return;
      }

      if (player.isHost) {
        const remaining = [...this.players.values()].filter(p => p.connectionState === 'CONNECTED');
        const nextHost = remaining.find(p => !p.isSpectator) ?? remaining[0];
        if (nextHost) {
          nextHost.isHost = true;
          if (this.status === 'WAITING') nextHost.isSpectator = false;
        }
      }

      if ((this.status === 'PLAYING' || this.status === 'FINISHING') && !player.isSpectator) {
        const { matchEnded } = MatchEngine.handleDisconnect(this.settings?.gameId || '', this.gameState, playerId);
        if (matchEnded) {
          this.endMatch();
        } else if (this.isRace()) {
          player.finished = true;
          this.checkMatchEnd();
        }
      }

      this.broadcastState();
      this.updateLiveIndex();
    };
    if (immediate) remove();
    else {
      this.broadcastState();
      player.disconnectTimer = setTimeout(remove, 30000);
    }
  }

  private broadcastState() {
    this.version++;
    const clientPlayers = Array.from(this.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      isReady: p.isReady,
      isHost: p.isHost,
      isSpectator: p.isSpectator,
      connectionState: p.connectionState,
      teamId: p.teamId,
      customization: p.customization || {},
      progress: p.progress,
      liveMetricValue: p.liveMetricValue,
      rank: p.rank,
      finished: p.finished
    }));

    // Timed matches keep the object awake. Avoid a storage write on every frame.
    if (this.status === 'WAITING' || this.status === 'RESULTS' ||
        (this.status === 'PLAYING' && !this.gameTickTimer && !this.progressTickTimer)) {
      this.state.storage.put<SleepingRoom>('sleepingRoom', {
        roomId: this.roomId, version: this.version, status: this.status,
        players: clientPlayers, gameState: this.gameState, teams: this.teams,
      });
    }
    for (const p of this.players.values()) {
      if (p.ws && p.ws.readyState === WebSocket.OPEN) {

        // Mask state per player if needed
        let playerGameState = this.gameState;
        if (this.gameState && this.settings?.gameId) {
            playerGameState = MatchEngine.getMaskedState(this.settings.gameId, this.gameState, p.id);
        }

        const statePayload = {
          type: 'ROOM_STATE',
          state: {
            roomId: this.roomId,
            roomCode: this.roomId,
            version: this.version,
            status: this.status,
            settings: this.settings,
            teamsEnabled: this.teamsEnabled,
            teams: this.teams,
            players: clientPlayers,
            gameState: playerGameState,
            countdown: this.countdownValue
          }
        };

        try { p.ws.send(JSON.stringify(statePayload)); } catch {}
      }
    }
  }

  private updateLiveIndex(remove = false) {
    if (this.settings?.visibility !== 'public') {
      remove = true;
    }

    const liveIndexId = this.env.LIVE_INDEX.idFromName('GLOBAL_INDEX');
    const liveIndex = this.env.LIVE_INDEX.get(liveIndexId);

    const activePlayers = Array.from(this.players.values()).filter(p => !p.isSpectator).length;

    const payload = remove ? {
      action: 'remove',
      roomId: this.roomId
    } : {
      action: 'update',
      roomId: this.roomId,
      roomData: {
        id: this.roomId,
        gameId: this.settings?.gameId,
        gameTitle: this.settings?.gameId === 'tic-tac-toe' ? 'Tic-Tac-Toe' : 'Connect Four',
        mode: this.settings?.mode,
        currentPlayers: activePlayers,
        maxPlayers: this.settings?.maxPlayers,
        joinable: this.status === 'WAITING' && activePlayers < (this.settings?.maxPlayers || 2),
        watchable: this.settings?.spectatorsAllowed,
        icon: this.settings?.gameId === 'tic-tac-toe' ? '❌' : '🔴'
      }
    };

    this.state.waitUntil(liveIndex.fetch('http://internal/api/live/update', {
      method: 'POST',
      body: JSON.stringify(payload)
    }).catch(() => {}));
  }
}
