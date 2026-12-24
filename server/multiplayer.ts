import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  GameId,
  GameInvite,
  OnlineStatus,
  RoomPlayer,
  RoomPublic,
  WsClientMessage,
  WsServerMessage,
} from '../src/shared/types.ts';
import { GAME_SESSION_FACTORIES, isValidGameId } from './games/index.ts';
import type { MiniGameSession } from './games/registry.ts';
import {
  BOT_USER_ID,
  getBotPublic,
  recordMatchResult,
  recordPartyMatchResult,
  toPublicUser,
  touchLastSeen,
  updateUserProfile,
  verifyToken,
} from './store.ts';
import type { TodCategory } from '../src/shared/types.ts';

const VALID_TOD_CATEGORIES: TodCategory[] = ['friends', 'family', 'funny'];

interface InternalRoom {
  code: string;
  gameId: GameId;
  hostId: string;
  isPrivate: boolean;
  bestOf: 3 | 5;
  status: RoomPublic['status'];
  players: RoomPlayer[];
  createdAt: number;
  isPractice: boolean;
  session: MiniGameSession | null;
  rematchVotes: Set<string>;
  todCategory?: TodCategory;
}

interface QueueTicket {
  userId: string;
  gameId: GameId;
  bestOf: 3 | 5;
  joinedAt: number;
}

const DISCONNECT_GRACE_MS = 30000;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export class MultiplayerHub {
  private wss: WebSocketServer;
  private socketsByUser = new Map<string, Set<WebSocket>>();
  private userBySocket = new Map<WebSocket, string>();
  private rooms = new Map<string, InternalRoom>();
  private roomCodeByUser = new Map<string, string>();
  private queue = new Map<string, QueueTicket>();
  private invites = new Map<string, GameInvite>();
  private disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 1024 * 1024 });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req.headers.cookie));

    // Periodic queue elapsed ticker for waiting players
    setInterval(() => {
      for (const ticket of this.queue.values()) {
        const elapsedSec = Math.floor((Date.now() - ticket.joinedAt) / 1000);
        this.sendToUser(ticket.userId, {
          type: 'queue:status',
          searching: true,
          gameId: ticket.gameId,
          bestOf: ticket.bestOf,
          elapsedSec,
        });
      }
    }, 1000);
  }

  public getPresence = (userId: string): { status: OnlineStatus; activeGame: GameId | null } => {
    if (userId === BOT_USER_ID) return { status: 'online', activeGame: null };
    const socks = this.socketsByUser.get(userId);
    if (!socks || socks.size === 0) return { status: 'offline', activeGame: null };
    const code = this.roomCodeByUser.get(userId);
    if (code) {
      const room = this.rooms.get(code);
      if (room && (room.status === 'playing' || room.status === 'starting')) {
        return { status: 'in-match', activeGame: room.gameId };
      }
    }
    return { status: 'online', activeGame: null };
  };

  public getPresenceCounts(): { onlineCount: number; inMatchCount: number } {
    const onlineCount = this.socketsByUser.size;
    let inMatchCount = 0;
    for (const uid of this.socketsByUser.keys()) {
      if (this.getPresence(uid).status === 'in-match') inMatchCount += 1;
    }
    return { onlineCount, inMatchCount };
  }

  private maxPlayersForGame(gameId: GameId): number {
    return gameId === 'truth-or-dare' ? 8 : 2;
  }

  public getPublicRooms(): RoomPublic[] {
    return [...this.rooms.values()]
      .filter(
        (r) =>
          !r.isPrivate &&
          !r.isPractice &&
          r.status === 'waiting' &&
          r.players.length < this.maxPlayersForGame(r.gameId),
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((r) => this.toRoomPublic(r));
  }

  public getRoomPreview(code: string): {
    code: string;
    gameId: GameId;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: RoomPublic['status'];
  } | null {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = this.rooms.get(clean);
    if (!room || room.isPractice) return null;
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    return {
      code: room.code,
      gameId: room.gameId,
      hostName: host?.username ?? 'A friend',
      playerCount: room.players.length,
      maxPlayers: this.maxPlayersForGame(room.gameId),
      status: room.status,
    };
  }

  public notifyFriendsChanged(userIds: string[]) {
    for (const uid of userIds) {
      this.sendToUser(uid, { type: 'friends:changed' });
    }
  }

  private toRoomPublic(room: InternalRoom): RoomPublic {
    return {
      code: room.code,
      gameId: room.gameId,
      hostId: room.hostId,
      isPrivate: room.isPrivate,
      bestOf: room.bestOf,
      maxPlayers: this.maxPlayersForGame(room.gameId),
      status: room.status,
      players: room.players.map((p) => ({ ...p })),
      createdAt: room.createdAt,
      isPractice: room.isPractice,
      todCategory: room.todCategory,
    };
  }

  private send(ws: WebSocket, msg: WsServerMessage) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private sendToUser(userId: string, msg: WsServerMessage) {
    if (userId.startsWith(BOT_USER_ID)) return;
    const set = this.socketsByUser.get(userId);
    if (!set) return;
    const raw = JSON.stringify(msg);
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  }

  private broadcastAll(msg: WsServerMessage) {
    const raw = JSON.stringify(msg);
    for (const set of this.socketsByUser.values()) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(raw);
        }
      }
    }
  }

  private broadcastPresenceStats() {
    const counts = this.getPresenceCounts();
    this.broadcastAll({ type: 'presence:stats', ...counts });
  }

  private broadcastUserPresence(userId: string) {
    const p = this.getPresence(userId);
    this.broadcastAll({
      type: 'presence:update',
      userId,
      onlineStatus: p.status,
      activeGame: p.activeGame,
    });
  }

  private broadcastPublicRooms() {
    this.broadcastAll({ type: 'rooms:list', rooms: this.getPublicRooms() });
  }

  private broadcastRoomState(room: InternalRoom) {
    const pub = this.toRoomPublic(room);
    for (const p of room.players) {
      this.sendToUser(p.id, { type: 'room:state', room: pub });
    }
  }

  private handleConnection(ws: WebSocket, cookieHeader?: string) {
    // Allow seamless cookie auth on connect if present
    const cookies = parseCookies(cookieHeader);
    if (cookies.mv_session) {
      const uid = verifyToken(cookies.mv_session);
      if (uid) {
        this.bindAuthenticatedSocket(ws, uid);
      }
    }

    ws.on('message', (data) => {
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(String(data)) as WsClientMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (msg.type === 'auth') {
        const uid = verifyToken(msg.token);
        if (!uid) {
          if (this.userBySocket.has(ws)) {
            return;
          }
          this.send(ws, { type: 'auth:error', message: 'Refreshing session...' });
          return;
        }
        this.bindAuthenticatedSocket(ws, uid);
        return;
      }

      const userId = this.userBySocket.get(ws);
      if (!userId) {
        this.send(ws, { type: 'auth:error', message: 'Refreshing session...' });
        return;
      }

      this.handleMessage(userId, ws, msg);
    });

    ws.on('close', () => this.handleDisconnect(ws));
    ws.on('error', () => this.handleDisconnect(ws));
  }

  private bindAuthenticatedSocket(ws: WebSocket, userId: string) {
    const existingUser = this.userBySocket.get(ws);
    if (existingUser === userId) return;
    if (existingUser) {
      this.socketsByUser.get(existingUser)?.delete(ws);
    }
    this.userBySocket.set(ws, userId);
    let set = this.socketsByUser.get(userId);
    if (!set) {
      set = new Set();
      this.socketsByUser.set(userId, set);
    }
    set.add(ws);
    touchLastSeen(userId);

    // Clear disconnect grace timer if reconnecting into an active room
    const pendingTimer = this.disconnectTimers.get(userId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(userId);
    }

    const counts = this.getPresenceCounts();
    this.send(ws, { type: 'auth:ok', userId, onlineCount: counts.onlineCount });
    this.send(ws, { type: 'rooms:list', rooms: this.getPublicRooms() });
    this.broadcastPresenceStats();
    this.broadcastUserPresence(userId);

    // Resync active room & match state on reconnect
    const code = this.roomCodeByUser.get(userId);
    if (code) {
      const room = this.rooms.get(code);
      if (room) {
        const player = room.players.find((p) => p.id === userId);
        if (player && !player.connected) {
          player.connected = true;
          this.broadcastRoomState(room);
          for (const other of room.players) {
            if (other.id !== userId) {
              this.sendToUser(other.id, { type: 'match:opponent_reconnected' });
            }
          }
        } else {
          this.send(ws, { type: 'room:state', room: this.toRoomPublic(room) });
        }
        if (room.session) {
          this.send(ws, { type: 'match:state', state: room.session.getStateFor(userId) });
        }
      }
    }

    const queued = this.queue.get(userId);
    if (queued) {
      this.send(ws, {
        type: 'queue:status',
        searching: true,
        gameId: queued.gameId,
        bestOf: queued.bestOf,
        elapsedSec: Math.floor((Date.now() - queued.joinedAt) / 1000),
      });
    }
  }

  private handleDisconnect(ws: WebSocket) {
    const userId = this.userBySocket.get(ws);
    if (!userId) return;
    this.userBySocket.delete(ws);
    const set = this.socketsByUser.get(userId);
    if (set) {
      set.delete(ws);
      if (set.size > 0) return; // User still connected in another tab
      this.socketsByUser.delete(userId);
    }

    touchLastSeen(userId);
    this.leaveQueue(userId);
    this.broadcastPresenceStats();
    this.broadcastUserPresence(userId);

    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) {
      this.roomCodeByUser.delete(userId);
      return;
    }

    const player = room.players.find((p) => p.id === userId);
    if (!player) return;
    player.connected = false;
    this.broadcastRoomState(room);

    if (room.status === 'playing' || room.status === 'starting') {
      if (room.isPractice) {
        this.destroyRoom(room.code);
        return;
      }
      if (room.gameId !== 'truth-or-dare') {
        for (const other of room.players) {
          if (other.id !== userId) {
            this.sendToUser(other.id, {
              type: 'match:opponent_disconnected',
              secondsLeft: Math.round(DISCONNECT_GRACE_MS / 1000),
            });
          }
        }
      } else {
        for (const other of room.players) {
          if (other.id !== userId && other.connected) {
            this.sendToUser(other.id, {
              type: 'toast',
              level: 'info',
              message: `${player.username} disconnected (30s to reconnect).`,
            });
          }
        }
      }
      const existingTimer = this.disconnectTimers.get(userId);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        this.disconnectTimers.delete(userId);
        const current = this.rooms.get(code);
        if (!current || !current.session) return;
        const p = current.players.find((pl) => pl.id === userId);
        if (p && !p.connected && (current.status === 'playing' || current.status === 'starting')) {
          if (current.gameId === 'truth-or-dare') {
            // Migrate host if the disconnected host missed the 30s grace window
            if (current.hostId === userId) {
              const nextHost = current.players.find((pl) => pl.id !== userId && pl.connected && !pl.isBot);
              if (nextHost) {
                current.hostId = nextHost.id;
                current.session.setHostId?.(nextHost.id);
                this.broadcastRoomState(current);
              }
            }
            current.session.handlePlayerLeft?.(userId);
          } else {
            current.session.forfeit(userId);
          }
        }
      }, DISCONNECT_GRACE_MS);
      this.disconnectTimers.set(userId, timer);
    } else if (room.status === 'waiting') {
      this.leaveRoom(userId);
    }
  }

  private handleMessage(userId: string, ws: WebSocket, msg: WsClientMessage) {
    switch (msg.type) {
      case 'presence:ping':
        touchLastSeen(userId);
        break;
      case 'queue:join':
        if (!isValidGameId(msg.gameId)) return;
        this.joinQueue(userId, msg.gameId, msg.bestOf === 5 ? 5 : 3);
        break;
      case 'queue:leave':
        this.leaveQueue(userId);
        break;
      case 'room:create':
        if (!isValidGameId(msg.gameId)) return;
        this.createRoom(
          userId,
          msg.gameId,
          Boolean(msg.isPrivate),
          msg.bestOf === 5 ? 5 : 3,
          false,
          VALID_TOD_CATEGORIES.includes(msg.todCategory as TodCategory) ? msg.todCategory : 'funny',
        );
        break;
      case 'room:practice':
        if (!isValidGameId(msg.gameId)) return;
        this.createRoom(
          userId,
          msg.gameId,
          true,
          msg.bestOf === 5 ? 5 : 3,
          true,
          VALID_TOD_CATEGORIES.includes(msg.todCategory as TodCategory) ? msg.todCategory : 'funny',
        );
        break;
      case 'room:set_category': {
        const code = this.roomCodeByUser.get(userId);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.gameId !== 'truth-or-dare' || room.hostId !== userId || room.status !== 'waiting') return;
        if (VALID_TOD_CATEGORIES.includes(msg.category)) {
          room.todCategory = msg.category;
          this.broadcastRoomState(room);
        }
        break;
      }
      case 'room:update_name': {
        if (typeof msg.username !== 'string') return;
        const res = updateUserProfile(userId, { username: msg.username });
        if (!res.ok) {
          this.send(ws, { type: 'toast', level: 'error', message: res.error });
          return;
        }
        const code = this.roomCodeByUser.get(userId);
        if (code) {
          const room = this.rooms.get(code);
          const p = room?.players.find((pl) => pl.id === userId);
          if (room && p) {
            const pub = toPublicUser(userId, this.getPresence);
            if (pub) p.username = pub.username;
            this.broadcastRoomState(room);
          }
        }
        break;
      }
      case 'room:join':
        if (typeof msg.code !== 'string') return;
        this.joinRoomByCode(userId, msg.code.trim().toUpperCase());
        break;
      case 'room:leave':
        this.leaveRoom(userId);
        break;
      case 'room:ready':
        this.setPlayerReady(userId, Boolean(msg.ready));
        break;
      case 'room:start':
        this.startRoomMatch(userId);
        break;
      case 'room:rematch':
        this.voteRematch(userId);
        break;
      case 'invite:send':
        if (!isValidGameId(msg.gameId) || typeof msg.toUserId !== 'string') return;
        this.sendInvite(userId, msg.toUserId, msg.gameId, msg.roomCode, msg.bestOf === 5 ? 5 : 3);
        break;
      case 'invite:respond':
        if (typeof msg.inviteId !== 'string') return;
        this.respondInvite(userId, msg.inviteId, Boolean(msg.accept));
        break;
      case 'game:action': {
        const code = this.roomCodeByUser.get(userId);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || !room.session) return;
        if (msg.action && typeof msg.action === 'object') {
          room.session.handleAction(userId, msg.action as { kind: string; [k: string]: unknown });
        }
        break;
      }
      default:
        this.send(ws, { type: 'toast', level: 'error', message: 'Unsupported action.' });
    }
  }

  private toRoomPlayer(userId: string, ready = false): RoomPlayer | null {
    const pub = toPublicUser(userId, this.getPresence);
    if (!pub) return null;
    return {
      id: pub.id,
      playerId: pub.playerId,
      username: pub.username,
      avatarId: pub.avatarId,
      level: pub.level,
      ready,
      connected: true,
      isBot: pub.isBot,
    };
  }

  private joinQueue(userId: string, gameId: GameId, bestOf: 3 | 5) {
    // Remove from any existing room or queue first
    this.leaveRoom(userId);
    this.queue.delete(userId);

    // Try matching immediately with another real online player
    const matchTicket = [...this.queue.values()].find(
      (t) =>
        t.userId !== userId &&
        t.gameId === gameId &&
        (gameId !== 'rps' || t.bestOf === bestOf) &&
        this.socketsByUser.has(t.userId),
    );

    if (matchTicket) {
      this.queue.delete(matchTicket.userId);
      this.sendToUser(matchTicket.userId, { type: 'queue:status', searching: false, gameId: null, elapsedSec: 0 });
      this.sendToUser(userId, { type: 'queue:status', searching: false, gameId: null, elapsedSec: 0 });

      const p1 = this.toRoomPlayer(matchTicket.userId, true);
      const p2 = this.toRoomPlayer(userId, true);
      if (!p1 || !p2) return;

      const code = generateRoomCode(new Set(this.rooms.keys()));
      const room: InternalRoom = {
        code,
        gameId,
        hostId: p1.id,
        isPrivate: true,
        bestOf,
        status: 'waiting',
        players: [p1, p2],
        createdAt: Date.now(),
        isPractice: false,
        session: null,
        rematchVotes: new Set(),
      };
      this.rooms.set(code, room);
      this.roomCodeByUser.set(p1.id, code);
      this.roomCodeByUser.set(p2.id, code);
      this.broadcastRoomState(room);
      this.launchSession(room);
      return;
    }

    this.queue.set(userId, { userId, gameId, bestOf, joinedAt: Date.now() });
    this.sendToUser(userId, { type: 'queue:status', searching: true, gameId, bestOf, elapsedSec: 0 });
  }

  private leaveQueue(userId: string) {
    if (!this.queue.has(userId)) return;
    this.queue.delete(userId);
    this.sendToUser(userId, { type: 'queue:status', searching: false, gameId: null, elapsedSec: 0 });
  }

  private createRoom(
    userId: string,
    gameId: GameId,
    isPrivate: boolean,
    bestOf: 3 | 5,
    isPractice: boolean,
    todCategory: TodCategory = 'funny',
  ): InternalRoom | null {
    this.leaveQueue(userId);
    this.leaveRoom(userId);

    const host = this.toRoomPlayer(userId, true);
    if (!host) return null;

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const players: RoomPlayer[] = [host];

    if (isPractice) {
      if (gameId === 'truth-or-dare') {
        players.push(
          {
            id: `${BOT_USER_ID}_a`,
            playerId: 'MV-B1',
            username: 'NovaBot',
            avatarId: 'phoenix',
            level: 4,
            ready: true,
            connected: true,
            isBot: true,
          },
          {
            id: `${BOT_USER_ID}_b`,
            playerId: 'MV-B2',
            username: 'EchoBot',
            avatarId: 'prism',
            level: 6,
            ready: true,
            connected: true,
            isBot: true,
          },
        );
      } else {
        const bot = getBotPublic();
        players.push({
          id: bot.id,
          playerId: bot.playerId,
          username: bot.username,
          avatarId: bot.avatarId,
          level: bot.level,
          ready: true,
          connected: true,
          isBot: true,
        });
      }
    }

    const room: InternalRoom = {
      code,
      gameId,
      hostId: userId,
      isPrivate: isPractice ? true : isPrivate,
      bestOf,
      status: 'waiting',
      players,
      createdAt: Date.now(),
      isPractice,
      session: null,
      rematchVotes: new Set(),
      todCategory: gameId === 'truth-or-dare' ? todCategory : undefined,
    };
    this.rooms.set(code, room);
    this.roomCodeByUser.set(userId, code);
    this.broadcastRoomState(room);
    if (!isPrivate && !isPractice) this.broadcastPublicRooms();

    if (isPractice) {
      this.launchSession(room);
    }
    return room;
  }

  private joinRoomByCode(userId: string, code: string) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = this.rooms.get(clean);
    if (!room) {
      this.sendToUser(userId, { type: 'toast', level: 'error', message: `Room ${clean} not found.` });
      return;
    }
    // Rejoin if already in room
    if (room.players.some((p) => p.id === userId)) {
      const pl = room.players.find((p) => p.id === userId);
      if (pl) pl.connected = true;
      this.broadcastRoomState(room);
      if (room.session) {
        this.sendToUser(userId, { type: 'match:state', state: room.session.getStateFor(userId) });
      }
      return;
    }
    const maxPlayers = this.maxPlayersForGame(room.gameId);
    if (room.players.length >= maxPlayers || room.status !== 'waiting') {
      this.sendToUser(userId, { type: 'toast', level: 'error', message: 'That room is already full or active.' });
      return;
    }

    this.leaveQueue(userId);
    this.leaveRoom(userId);

    const joiner = this.toRoomPlayer(userId, room.gameId !== 'truth-or-dare');
    if (!joiner) return;

    room.players.push(joiner);
    this.roomCodeByUser.set(userId, room.code);
    this.broadcastRoomState(room);
    this.broadcastPublicRooms();
    this.sendToUser(room.hostId, {
      type: 'toast',
      level: 'success',
      message: `${joiner.username} joined your room.`,
    });
  }

  private leaveRoom(userId: string) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    this.roomCodeByUser.delete(userId);
    this.sendToUser(userId, { type: 'room:state', room: null });

    const room = this.rooms.get(code);
    if (!room) return;

    if (room.session && (room.status === 'playing' || room.status === 'starting') && !room.isPractice) {
      if (room.gameId === 'truth-or-dare') {
        const wasHost = room.hostId === userId;
        room.players = room.players.filter((p) => p.id !== userId);
        if (room.players.length === 0) {
          this.destroyRoom(code);
          return;
        }
        if (wasHost) {
          const nextHost = room.players.find((pl) => pl.connected && !pl.isBot) ?? room.players[0];
          room.hostId = nextHost.id;
          room.session.setHostId?.(nextHost.id);
        }
        room.session.handlePlayerLeft?.(userId);
        this.broadcastRoomState(room);
        this.broadcastUserPresence(userId);
        this.broadcastPresenceStats();
        return;
      }
      room.session.forfeit(userId);
      room.players = room.players.filter((p) => p.id !== userId);
      if (room.players.length === 0) {
        this.destroyRoom(code);
      } else {
        this.broadcastRoomState(room);
      }
      return;
    }

    if (room.isPractice) {
      this.destroyRoom(code);
      return;
    }

    room.players = room.players.filter((p) => p.id !== userId);
    if (room.players.length === 0) {
      this.destroyRoom(code);
    } else {
      if (room.hostId === userId) {
        room.hostId = room.players[0].id;
      }
      room.status = 'waiting';
      room.rematchVotes.clear();
      if (room.session) {
        room.session.destroy();
        room.session = null;
      }
      this.broadcastRoomState(room);
      this.broadcastPublicRooms();
    }
    this.broadcastUserPresence(userId);
    this.broadcastPresenceStats();
  }

  private destroyRoom(code: string) {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.session) {
      room.session.destroy();
      room.session = null;
    }
    for (const p of room.players) {
      if (this.roomCodeByUser.get(p.id) === code) {
        this.roomCodeByUser.delete(p.id);
        this.sendToUser(p.id, { type: 'room:state', room: null });
      }
    }
    this.rooms.delete(code);
    this.broadcastPublicRooms();
    this.broadcastPresenceStats();
  }

  private setPlayerReady(userId: string, ready: boolean) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== 'waiting') return;
    const p = room.players.find((pl) => pl.id === userId);
    if (!p) return;
    p.ready = ready;
    this.broadcastRoomState(room);

    // Auto-start 1v1 games when both real players are ready
    if (room.gameId !== 'truth-or-dare' && room.players.length === 2 && room.players.every((pl) => pl.ready)) {
      this.launchSession(room);
    }
  }

  private startRoomMatch(userId: string) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== 'waiting') return;
    if (room.hostId !== userId) return;
    if (room.players.length < 2) {
      this.sendToUser(userId, { type: 'toast', level: 'error', message: 'Waiting for a second player to join.' });
      return;
    }
    this.launchSession(room);
  }

  private voteRematch(userId: string) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== 'finished') return;
    if (room.players.length < 2) return;
    room.rematchVotes.add(userId);
    if (room.isPractice) {
      this.launchSession(room);
      return;
    }
    const other = room.players.find((p) => p.id !== userId);
    if (other && !room.rematchVotes.has(other.id)) {
      this.sendToUser(other.id, { type: 'toast', level: 'info', message: 'Rematch requested!' });
    }
    const needed = room.gameId === 'truth-or-dare' ? Math.min(2, room.players.filter((p) => !p.isBot).length) : 2;
    if (room.rematchVotes.size >= needed) {
      room.rematchVotes.clear();
      this.launchSession(room);
    }
  }

  private launchSession(room: InternalRoom) {
    if (room.session) {
      room.session.destroy();
      room.session = null;
    }
    room.status = 'playing';
    room.rematchVotes.clear();
    const factory = GAME_SESSION_FACTORIES[room.gameId];
    const playerIds = room.players.map((p) => p.id);
    const playerNames = Object.fromEntries(room.players.map((p) => [p.id, p.username]));
    const session = factory({
      gameId: room.gameId,
      players: playerIds,
      hostId: room.hostId,
      initialCategory: room.todCategory ?? 'funny',
      playerNames,
      bestOf: room.bestOf,
      isPractice: room.isPractice,
      getConnectedIds: () => room.players.filter((p) => p.connected).map((p) => p.id),
      emitState: (forUserId, state) => {
        this.sendToUser(forUserId, { type: 'match:state', state });
      },
      emitReaction: (emoji, userId, username) => {
        const reaction = {
          id: crypto.randomUUID(),
          emoji,
          userId,
          username,
          createdAt: Date.now(),
        };
        for (const pl of room.players) {
          this.sendToUser(pl.id, { type: 'tod:reaction', reaction });
        }
      },
      onFinish: (result) => {
        room.status = 'finished';
        let recorded: { xpByPlayer: Record<string, number>; unlockedByPlayer: Record<string, string[]> };
        if (room.gameId === 'truth-or-dare') {
          recorded = recordPartyMatchResult({
            gameId: room.gameId,
            modeLabel: result.modeLabel,
            playerIds,
            scores: result.scores,
            winnerId: result.winnerId,
            isDraw: result.isDraw,
            isPractice: room.isPractice,
          });
        } else {
          const [pA, pB] = room.players;
          const scoreA = result.scores[pA.id] ?? 0;
          const scoreB = result.scores[pB.id] ?? 0;
          recorded = recordMatchResult({
            gameId: room.gameId,
            modeLabel: result.modeLabel,
            playerA: pA.id,
            playerB: pB.id,
            scoreA,
            scoreB,
            winnerId: result.winnerId,
            isDraw: result.isDraw,
            isPractice: room.isPractice,
          });
        }

        for (const pl of room.players) {
          if (pl.id.startsWith(BOT_USER_ID)) continue;
          const updatedUser = toPublicUser(pl.id, this.getPresence);
          if (updatedUser) {
            this.sendToUser(pl.id, {
              type: 'match:finished_stats',
              user: updatedUser,
              unlockedAchievements: recorded.unlockedByPlayer[pl.id] ?? [],
              xpEarned: recorded.xpByPlayer[pl.id] ?? 0,
            });
          }
          this.broadcastUserPresence(pl.id);
        }
        this.broadcastRoomState(room);
        this.broadcastPresenceStats();
        return { xpEarned: recorded.xpByPlayer };
      },
    });
    room.session = session;
    this.broadcastRoomState(room);
    this.broadcastPublicRooms();
    this.broadcastPresenceStats();
    for (const pl of room.players) {
      if (!pl.isBot) this.broadcastUserPresence(pl.id);
    }
    session.start();
  }

  private sendInvite(
    fromUserId: string,
    toUserId: string,
    gameId: GameId,
    roomCode: string | undefined,
    bestOf: 3 | 5,
  ) {
    if (fromUserId === toUserId) return;
    if (!this.socketsByUser.has(toUserId)) {
      this.sendToUser(fromUserId, { type: 'toast', level: 'error', message: 'That player is currently offline.' });
      return;
    }
    const fromUser = toPublicUser(fromUserId, this.getPresence);
    if (!fromUser) return;

    let targetCode = roomCode;
    if (!targetCode || !this.rooms.has(targetCode)) {
      const created = this.createRoom(fromUserId, gameId, true, bestOf, false);
      if (!created) return;
      targetCode = created.code;
    }

    const invite: GameInvite = {
      id: crypto.randomUUID(),
      roomCode: targetCode,
      gameId,
      bestOf,
      from: fromUser,
      createdAt: Date.now(),
    };
    this.invites.set(invite.id, invite);
    // Auto-expire invite after 45s
    setTimeout(() => this.invites.delete(invite.id), 45000);

    this.sendToUser(toUserId, { type: 'invite:received', invite });
    this.sendToUser(fromUserId, { type: 'toast', level: 'success', message: 'Match invite sent.' });
  }

  private respondInvite(userId: string, inviteId: string, accept: boolean) {
    const invite = this.invites.get(inviteId);
    if (!invite) {
      if (accept) {
        this.sendToUser(userId, { type: 'toast', level: 'error', message: 'Invite has expired.' });
      }
      return;
    }
    this.invites.delete(inviteId);
    if (!accept) {
      const me = toPublicUser(userId, this.getPresence);
      this.sendToUser(invite.from.id, {
        type: 'invite:declined',
        byUsername: me?.username || 'Player',
      });
      return;
    }
    this.joinRoomByCode(userId, invite.roomCode);
  }
}
