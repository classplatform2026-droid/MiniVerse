import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACHIEVEMENTS,
  DAILY_REWARD_SCHEDULE,
  computeLevelFromXp,
} from '../src/shared/games.ts';
import type {
  DailyRewardInfo,
  FriendRequestEntry,
  GameId,
  MatchHistoryEntry,
  OnlineStatus,
  RecentPlayerEntry,
  UserPublic,
} from '../src/shared/types.ts';
import {
  connectMongo,
  flushMongoSync,
  getOrCreateMongoSessionSecret,
  isMongoConnected,
  loadSnapshotFromMongo,
  queueMongoSync,
} from './mongo.ts';

interface StoredUser {
  id: string;
  playerId: string;
  email: string;
  username: string;
  usernameLower: string;
  passwordHash: string; // salt:scryptHex
  avatarId: string;
  xp: number;
  wins: number;
  losses: number;
  draws: number;
  quizWins: number;
  rpsWins: number;
  winStreak: number;
  bestStreak: number;
  achievements: string[];
  dailyStreak: number;
  lastDailyClaimDate: string | null;
  lastSeen: number;
  createdAt: number;
  isGuest?: boolean;
  deviceKey?: string;
}

interface StoredFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
}

interface StoredFriendship {
  userA: string;
  userB: string;
  createdAt: number;
}

interface StoredMatch {
  id: string;
  gameId: GameId;
  modeLabel: string;
  playerA: string;
  playerB: string;
  playerBIsBot?: boolean;
  playerBMeta?: { username: string; playerId: string; avatarId: string };
  scoreA: number;
  scoreB: number;
  winnerId: string | null;
  isDraw: boolean;
  xpA: number;
  xpB: number;
  playedAt: number;
}

interface DatabaseSchema {
  users: Record<string, StoredUser>;
  friendRequests: StoredFriendRequest[];
  friendships: StoredFriendship[];
  matches: StoredMatch[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'miniverse-db.json');
const SECRET_PATH = path.join(DATA_DIR, '.session-secret');

function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

// Never hardcode signing secrets; read env or persist generated secret in data/.session-secret (and MongoDB app_meta when connected)
let TOKEN_SECRET = loadOrCreateSessionSecret();

const DEFAULT_AVATARS = ['owl', 'phoenix', 'wolf', 'hex', 'crown', 'prism', 'dragon', 'panther', 'fox'];

export const BOT_USER_ID = '__miniverse_practice_ai__';

function utcDateKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): string | null {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: string };
    if (typeof parsed.uid !== 'string' || !parsed.uid) return null;
    if (!db.users[parsed.uid]) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

let db: DatabaseSchema = {
  users: {},
  friendRequests: [],
  friendships: [],
  matches: [],
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDb() {
  ensureDataDir();
  if (!fs.existsSync(DB_PATH)) {
    saveDbSync();
    return;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    db = {
      users: parsed.users ?? {},
      friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
      friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
    };
  } catch {
    db = { users: {}, friendRequests: [], friendships: [], matches: [] };
    saveDbSync();
  }
}

function saveDbSync() {
  ensureDataDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
  if (isMongoConnected()) {
    queueMongoSync(db);
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveDbSync();
    } catch (err) {
      console.error('Failed to persist MiniVerse database:', err);
    }
  }, 150);
}

loadDb();

export async function initStore(): Promise<{ storage: 'mongodb' | 'local' }> {
  const mongoDb = await connectMongo();
  if (!mongoDb) {
    return { storage: 'local' };
  }

  // Keep session signing secret identical across server restarts / container replacements
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 16) {
    TOKEN_SECRET = await getOrCreateMongoSessionSecret(TOKEN_SECRET);
  }

  const remote = await loadSnapshotFromMongo();
  if (!remote) {
    return { storage: 'local' };
  }

  const remoteCount =
    Object.keys(remote.users).length +
    remote.friendRequests.length +
    remote.friendships.length +
    remote.matches.length;
  const localCount =
    Object.keys(db.users).length +
    db.friendRequests.length +
    db.friendships.length +
    db.matches.length;

  if (remoteCount > 0) {
    db = {
      users: remote.users,
      friendRequests: remote.friendRequests,
      friendships: remote.friendships,
      matches: remote.matches as StoredMatch[],
    };
  } else if (localCount > 0) {
    // One-time initial seed of existing local data into empty MongoDB Atlas database
    queueMongoSync(db);
    await flushMongoSync();
  }

  return { storage: 'mongodb' };
}

function generatePlayerId(): string {
  const existing = new Set(Object.values(db.users).map((u) => u.playerId));
  for (let i = 0; i < 100; i += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const candidate = `MV-${num}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `MV-${Date.now().toString().slice(-6)}`;
}

export function sanitizeUsername(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 18);
}

export function getBotPublic(): UserPublic {
  return {
    id: BOT_USER_ID,
    playerId: 'MV-BOT',
    username: 'PracticeBot',
    avatarId: 'prism',
    level: 5,
    xp: 900,
    xpCurrentLevel: 100,
    xpForNextLevel: 500,
    wins: 0,
    losses: 0,
    draws: 0,
    winStreak: 0,
    bestStreak: 0,
    totalMatches: 0,
    onlineStatus: 'online',
    activeGame: null,
    lastSeen: Date.now(),
    achievements: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    isBot: true,
  };
}

export function toPublicUser(
  userId: string,
  presenceFn?: (uid: string) => { status: OnlineStatus; activeGame: GameId | null },
): UserPublic | null {
  if (userId === BOT_USER_ID) return getBotPublic();
  const u = db.users[userId];
  if (!u) return null;
  const lvl = computeLevelFromXp(u.xp);
  const pres = presenceFn ? presenceFn(u.id) : { status: 'offline' as OnlineStatus, activeGame: null };
  return {
    id: u.id,
    playerId: u.playerId,
    username: u.username,
    avatarId: u.avatarId,
    level: lvl.level,
    xp: u.xp,
    xpCurrentLevel: lvl.xpCurrentLevel,
    xpForNextLevel: lvl.xpForNextLevel,
    wins: u.wins,
    losses: u.losses,
    draws: u.draws,
    winStreak: u.winStreak,
    bestStreak: u.bestStreak,
    totalMatches: u.wins + u.losses + u.draws,
    onlineStatus: pres.status,
    activeGame: pres.activeGame,
    lastSeen: u.lastSeen,
    achievements: [...u.achievements],
    dailyStreak: u.dailyStreak,
    lastDailyClaimDate: u.lastDailyClaimDate,
    isGuest: u.isGuest,
  };
}

export function getPrivateUser(
  userId: string,
  presenceFn?: (uid: string) => { status: OnlineStatus; activeGame: GameId | null },
): (UserPublic & { email: string }) | null {
  const pub = toPublicUser(userId, presenceFn);
  const u = db.users[userId];
  if (!pub || !u) return null;
  return { ...pub, email: u.email };
}

export function createUserAccount(input: {
  email: string;
  username: string;
  password: string;
  avatarId?: string;
}): { ok: true; userId: string; token: string } | { ok: false; error: string } {
  const email = input.email.trim().toLowerCase();
  const username = sanitizeUsername(input.username);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (username.length < 3) {
    return { ok: false, error: 'Username must be at least 3 characters (letters, numbers, underscore).' };
  }
  if (input.password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  const usernameLower = username.toLowerCase();
  if (Object.values(db.users).some((u) => u.email === email)) {
    return { ok: false, error: 'An account with this email already exists.' };
  }
  if (Object.values(db.users).some((u) => u.usernameLower === usernameLower)) {
    return { ok: false, error: 'That username is already taken.' };
  }
  const id = crypto.randomUUID();
  const avatarId = input.avatarId && DEFAULT_AVATARS.includes(input.avatarId) ? input.avatarId : 'owl';
  db.users[id] = {
    id,
    playerId: generatePlayerId(),
    email,
    username,
    usernameLower,
    passwordHash: hashPassword(input.password),
    avatarId,
    xp: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    quizWins: 0,
    rpsWins: 0,
    winStreak: 0,
    bestStreak: 0,
    achievements: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    lastSeen: Date.now(),
    createdAt: Date.now(),
    isGuest: false,
  };
  saveDbSync();
  return { ok: true, userId: id, token: signToken(id) };
}

export function createGuestAccount(desiredName?: string): { userId: string; token: string } {
  const base = sanitizeUsername(desiredName || '') || `Player`;
  const suffix = Math.floor(100 + Math.random() * 900);
  let username = `${base.slice(0, 12)}${suffix}`;
  while (Object.values(db.users).some((u) => u.usernameLower === username.toLowerCase())) {
    username = `Player${Math.floor(1000 + Math.random() * 8999)}`;
  }
  const id = crypto.randomUUID();
  const avatarId = DEFAULT_AVATARS[Math.floor(Math.random() * 3)] || 'owl';
  db.users[id] = {
    id,
    playerId: generatePlayerId(),
    email: `${username.toLowerCase()}@guest.miniverse.local`,
    username,
    usernameLower: username.toLowerCase(),
    passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
    avatarId,
    xp: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    quizWins: 0,
    rpsWins: 0,
    winStreak: 0,
    bestStreak: 0,
    achievements: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    lastSeen: Date.now(),
    createdAt: Date.now(),
    isGuest: true,
  };
  saveDbSync();
  return { userId: id, token: signToken(id) };
}

function hashDeviceIp(normalizedIp: string): string {
  const salt = process.env.DEVICE_IP_SALT || 'miniverse-ip-v1';
  return crypto.createHash('sha256').update(`${salt}:${normalizedIp}`).digest('hex');
}

export function getOrCreateDeviceAccount(normalizedIp: string): { userId: string; token: string } {
  if (!normalizedIp || normalizedIp === 'unknown') {
    return createGuestAccount();
  }
  const deviceKey = hashDeviceIp(normalizedIp);
  const existing = Object.values(db.users).find(
    (u) => u.isGuest && u.deviceKey === deviceKey,
  );
  if (existing) {
    existing.lastSeen = Date.now();
    scheduleSave();
    return { userId: existing.id, token: signToken(existing.id) };
  }

  let username = `Player${Math.floor(1000 + Math.random() * 8999)}`;
  while (Object.values(db.users).some((u) => u.usernameLower === username.toLowerCase())) {
    username = `Player${Math.floor(1000 + Math.random() * 8999)}`;
  }
  const id = crypto.randomUUID();
  const avatarId = DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)] || 'owl';
  db.users[id] = {
    id,
    playerId: generatePlayerId(),
    email: `${username.toLowerCase()}@device.miniverse.local`,
    username,
    usernameLower: username.toLowerCase(),
    passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
    avatarId,
    xp: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    quizWins: 0,
    rpsWins: 0,
    winStreak: 0,
    bestStreak: 0,
    achievements: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    lastSeen: Date.now(),
    createdAt: Date.now(),
    isGuest: true,
    deviceKey,
  };
  saveDbSync();
  return { userId: id, token: signToken(id) };
}

export function authenticateUser(
  identifier: string,
  password: string,
): { ok: true; userId: string; token: string } | { ok: false; error: string } {
  const norm = identifier.trim().toLowerCase();
  if (!norm || !password) {
    return { ok: false, error: 'Enter your email or username and password.' };
  }
  const user = Object.values(db.users).find(
    (u) => !u.isGuest && (u.email === norm || u.usernameLower === norm || u.playerId.toLowerCase() === norm),
  );
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { ok: false, error: 'Invalid credentials. Please try again.' };
  }
  user.lastSeen = Date.now();
  scheduleSave();
  return { ok: true, userId: user.id, token: signToken(user.id) };
}

export function updateUserProfile(
  userId: string,
  patch: { username?: string; avatarId?: string },
): { ok: true } | { ok: false; error: string } {
  const user = db.users[userId];
  if (!user) return { ok: false, error: 'Account not found.' };
  if (typeof patch.username === 'string') {
    const clean = sanitizeUsername(patch.username);
    if (clean.length < 3) {
      return { ok: false, error: 'Username must be at least 3 characters.' };
    }
    const lower = clean.toLowerCase();
    const conflict = Object.values(db.users).some((u) => u.id !== userId && u.usernameLower === lower);
    if (conflict) return { ok: false, error: 'That username is already taken.' };
    user.username = clean;
    user.usernameLower = lower;
  }
  if (typeof patch.avatarId === 'string' && DEFAULT_AVATARS.includes(patch.avatarId)) {
    user.avatarId = patch.avatarId;
  }
  user.lastSeen = Date.now();
  scheduleSave();
  return { ok: true };
}

export function touchLastSeen(userId: string) {
  const u = db.users[userId];
  if (!u) return;
  u.lastSeen = Date.now();
  scheduleSave();
}

function checkAchievements(user: StoredUser): string[] {
  const newlyUnlocked: string[] = [];
  const grant = (id: string) => {
    if (user.achievements.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    user.achievements.push(id);
    user.xp += def.xpReward;
    newlyUnlocked.push(id);
  };
  const total = user.wins + user.losses + user.draws;
  if (user.wins >= 1) grant('first_win');
  if (user.quizWins >= 3) grant('quiz_victor');
  if (user.rpsWins >= 3) grant('rps_master');
  if (user.winStreak >= 3) grant('streak_3');
  if (total >= 10) grant('matches_10');
  if (computeLevelFromXp(user.xp).level >= 5) grant('level_5');
  const friendCount = db.friendships.filter((f) => f.userA === user.id || f.userB === user.id).length;
  if (friendCount >= 1) grant('social_friend');
  if (user.dailyStreak >= 3) grant('daily_3');
  return newlyUnlocked;
}

export function recordMatchResult(input: {
  gameId: GameId;
  modeLabel: string;
  playerA: string;
  playerB: string;
  scoreA: number;
  scoreB: number;
  winnerId: string | null;
  isDraw: boolean;
  isPractice?: boolean;
}): {
  xpByPlayer: Record<string, number>;
  unlockedByPlayer: Record<string, string[]>;
} {
  const xpByPlayer: Record<string, number> = {};
  const unlockedByPlayer: Record<string, string[]> = {};

  const applyFor = (uid: string, score: number, outcome: 'win' | 'loss' | 'draw') => {
    if (uid === BOT_USER_ID) {
      xpByPlayer[uid] = 0;
      unlockedByPlayer[uid] = [];
      return;
    }
    const u = db.users[uid];
    if (!u) return;
    const base = outcome === 'win' ? (input.isPractice ? 45 : 100) : outcome === 'draw' ? (input.isPractice ? 25 : 55) : input.isPractice ? 15 : 35;
    const bonus = Math.min(35, Math.floor(score * (input.gameId === 'quiz-battle' ? 0.05 : 6)));
    const earned = base + bonus;
    u.xp += earned;
    if (!input.isPractice) {
      if (outcome === 'win') {
        u.wins += 1;
        u.winStreak += 1;
        u.bestStreak = Math.max(u.bestStreak, u.winStreak);
        if (input.gameId === 'quiz-battle') u.quizWins += 1;
        if (input.gameId === 'rps') u.rpsWins += 1;
      } else if (outcome === 'loss') {
        u.losses += 1;
        u.winStreak = 0;
      } else {
        u.draws += 1;
      }
    }
    u.lastSeen = Date.now();
    xpByPlayer[uid] = earned;
    unlockedByPlayer[uid] = checkAchievements(u);
  };

  const outA = input.isDraw ? 'draw' : input.winnerId === input.playerA ? 'win' : 'loss';
  const outB = input.isDraw ? 'draw' : input.winnerId === input.playerB ? 'win' : 'loss';

  applyFor(input.playerA, input.scoreA, outA);
  applyFor(input.playerB, input.scoreB, outB);

  db.matches.unshift({
    id: crypto.randomUUID(),
    gameId: input.gameId,
    modeLabel: input.isPractice ? `${input.modeLabel} · Practice` : input.modeLabel,
    playerA: input.playerA,
    playerB: input.playerB,
    playerBIsBot: input.playerB === BOT_USER_ID,
    playerBMeta:
      input.playerB === BOT_USER_ID
        ? { username: 'PracticeBot', playerId: 'MV-BOT', avatarId: 'prism' }
        : undefined,
    scoreA: input.scoreA,
    scoreB: input.scoreB,
    winnerId: input.winnerId,
    isDraw: input.isDraw,
    xpA: xpByPlayer[input.playerA] ?? 0,
    xpB: xpByPlayer[input.playerB] ?? 0,
    playedAt: Date.now(),
  });
  if (db.matches.length > 500) {
    db.matches.length = 500;
  }
  scheduleSave();

  return { xpByPlayer, unlockedByPlayer };
}

export function recordPartyMatchResult(input: {
  gameId: GameId;
  modeLabel: string;
  playerIds: string[];
  scores: Record<string, number>;
  winnerId: string | null;
  isDraw: boolean;
  isPractice?: boolean;
}): {
  xpByPlayer: Record<string, number>;
  unlockedByPlayer: Record<string, string[]>;
} {
  const xpByPlayer: Record<string, number> = {};
  const unlockedByPlayer: Record<string, string[]> = {};

  for (const uid of input.playerIds) {
    if (uid.startsWith(BOT_USER_ID)) {
      xpByPlayer[uid] = 0;
      unlockedByPlayer[uid] = [];
      continue;
    }
    const u = db.users[uid];
    if (!u) continue;
    const score = input.scores[uid] ?? 0;
    const isWinner = !input.isDraw && input.winnerId === uid;
    const base = isWinner ? (input.isPractice ? 45 : 95) : input.isDraw ? 50 : input.isPractice ? 20 : 40;
    const bonus = Math.min(45, Math.floor(score * 0.4));
    const earned = base + bonus;
    u.xp += earned;
    if (!input.isPractice) {
      if (isWinner) {
        u.wins += 1;
        u.winStreak += 1;
        u.bestStreak = Math.max(u.bestStreak, u.winStreak);
      } else if (input.isDraw) {
        u.draws += 1;
      } else {
        u.losses += 1;
        u.winStreak = 0;
      }
    }
    u.lastSeen = Date.now();
    xpByPlayer[uid] = earned;
    unlockedByPlayer[uid] = checkAchievements(u);
  }
  scheduleSave();
  return { xpByPlayer, unlockedByPlayer };
}

export function getDailyRewardInfo(userId: string): DailyRewardInfo {
  const user = db.users[userId];
  const today = utcDateKey();
  const yesterday = utcDateKey(Date.now() - 86400000);
  if (!user) {
    return { canClaim: false, streak: 0, nextRewardXp: 50, rewardsSchedule: [] };
  }
  const alreadyClaimed = user.lastDailyClaimDate === today;
  const continuedStreak = user.lastDailyClaimDate === yesterday ? user.dailyStreak : alreadyClaimed ? user.dailyStreak : 0;
  const currentDay = alreadyClaimed ? Math.max(1, ((continuedStreak - 1) % 7) + 1) : (continuedStreak % 7) + 1;
  const nextReward = DAILY_REWARD_SCHEDULE.find((r) => r.day === currentDay) ?? DAILY_REWARD_SCHEDULE[0];

  return {
    canClaim: !alreadyClaimed,
    streak: alreadyClaimed ? user.dailyStreak : continuedStreak,
    nextRewardXp: nextReward.xp,
    rewardsSchedule: DAILY_REWARD_SCHEDULE.map((r) => ({
      day: r.day,
      xp: r.xp,
      claimed: alreadyClaimed ? r.day <= currentDay : r.day < currentDay,
      current: r.day === currentDay,
    })),
  };
}

export function claimDailyReward(
  userId: string,
): { ok: true; xpEarned: number; unlockedAchievements: string[]; info: DailyRewardInfo } | { ok: false; error: string } {
  const user = db.users[userId];
  if (!user) return { ok: false, error: 'Account not found.' };
  const today = utcDateKey();
  const yesterday = utcDateKey(Date.now() - 86400000);
  if (user.lastDailyClaimDate === today) {
    return { ok: false, error: 'Daily reward already claimed today.' };
  }
  user.dailyStreak = user.lastDailyClaimDate === yesterday ? user.dailyStreak + 1 : 1;
  user.lastDailyClaimDate = today;
  const daySlot = ((user.dailyStreak - 1) % 7) + 1;
  const reward = DAILY_REWARD_SCHEDULE.find((r) => r.day === daySlot) ?? DAILY_REWARD_SCHEDULE[0];
  user.xp += reward.xp;
  const unlocked = checkAchievements(user);
  scheduleSave();
  return {
    ok: true,
    xpEarned: reward.xp,
    unlockedAchievements: unlocked,
    info: getDailyRewardInfo(userId),
  };
}

export function areFriends(a: string, b: string): boolean {
  return db.friendships.some(
    (f) => (f.userA === a && f.userB === b) || (f.userA === b && f.userB === a),
  );
}

export function searchPlayers(
  query: string,
  excludeUserId: string,
  presenceFn: (uid: string) => { status: OnlineStatus; activeGame: GameId | null },
): (UserPublic & { relation: 'friend' | 'pending_out' | 'pending_in' | 'none' })[] {
  const q = query.trim().toLowerCase();
  const list = Object.values(db.users)
    .filter((u) => u.id !== excludeUserId)
    .filter((u) => {
      if (!q) return true;
      return u.usernameLower.includes(q) || u.playerId.toLowerCase().includes(q);
    })
    .slice(0, 20);

  return list
    .map((u) => {
      const pub = toPublicUser(u.id, presenceFn);
      if (!pub) return null;
      let relation: 'friend' | 'pending_out' | 'pending_in' | 'none' = 'none';
      if (areFriends(excludeUserId, u.id)) relation = 'friend';
      else if (db.friendRequests.some((r) => r.fromUserId === excludeUserId && r.toUserId === u.id)) relation = 'pending_out';
      else if (db.friendRequests.some((r) => r.fromUserId === u.id && r.toUserId === excludeUserId)) relation = 'pending_in';
      return { ...pub, relation };
    })
    .filter((x): x is UserPublic & { relation: 'friend' | 'pending_out' | 'pending_in' | 'none' } => Boolean(x));
}

export function sendFriendRequest(
  fromUserId: string,
  toUserId: string,
): { ok: true } | { ok: false; error: string } {
  if (fromUserId === toUserId) return { ok: false, error: 'You cannot add yourself.' };
  if (!db.users[toUserId]) return { ok: false, error: 'Player not found.' };
  if (areFriends(fromUserId, toUserId)) return { ok: false, error: 'Already friends.' };
  if (db.friendRequests.some((r) => r.fromUserId === fromUserId && r.toUserId === toUserId)) {
    return { ok: false, error: 'Friend request already sent.' };
  }
  const reverse = db.friendRequests.find((r) => r.fromUserId === toUserId && r.toUserId === fromUserId);
  if (reverse) {
    return acceptFriendRequest(fromUserId, reverse.id);
  }
  db.friendRequests.push({
    id: crypto.randomUUID(),
    fromUserId,
    toUserId,
    createdAt: Date.now(),
  });
  scheduleSave();
  return { ok: true };
}

export function acceptFriendRequest(
  userId: string,
  requestId: string,
): { ok: true; friendId?: string } | { ok: false; error: string } {
  const idx = db.friendRequests.findIndex((r) => r.id === requestId && r.toUserId === userId);
  if (idx === -1) return { ok: false, error: 'Request not found.' };
  const req = db.friendRequests[idx];
  db.friendRequests.splice(idx, 1);
  if (!areFriends(req.fromUserId, req.toUserId)) {
    db.friendships.push({ userA: req.fromUserId, userB: req.toUserId, createdAt: Date.now() });
  }
  const u1 = db.users[req.fromUserId];
  const u2 = db.users[req.toUserId];
  if (u1) checkAchievements(u1);
  if (u2) checkAchievements(u2);
  scheduleSave();
  return { ok: true, friendId: req.fromUserId };
}

export function declineFriendRequest(userId: string, requestId: string): boolean {
  const idx = db.friendRequests.findIndex((r) => r.id === requestId && r.toUserId === userId);
  if (idx === -1) return false;
  db.friendRequests.splice(idx, 1);
  scheduleSave();
  return true;
}

export function removeFriend(userId: string, friendId: string): boolean {
  const before = db.friendships.length;
  db.friendships = db.friendships.filter(
    (f) => !((f.userA === userId && f.userB === friendId) || (f.userA === friendId && f.userB === userId)),
  );
  if (db.friendships.length !== before) {
    scheduleSave();
    return true;
  }
  return false;
}

export function getFriendsOverview(
  userId: string,
  presenceFn: (uid: string) => { status: OnlineStatus; activeGame: GameId | null },
): {
  friends: UserPublic[];
  incomingRequests: FriendRequestEntry[];
  recentPlayers: RecentPlayerEntry[];
} {
  const friendIds = db.friendships
    .filter((f) => f.userA === userId || f.userB === userId)
    .map((f) => (f.userA === userId ? f.userB : f.userA));

  const friends = friendIds
    .map((fid) => toPublicUser(fid, presenceFn))
    .filter((u): u is UserPublic => Boolean(u))
    .sort((a, b) => {
      const rank = (s: OnlineStatus) => (s === 'in-match' ? 0 : s === 'online' ? 1 : 2);
      return rank(a.onlineStatus) - rank(b.onlineStatus) || b.level - a.level;
    });

  const incomingRequests: FriendRequestEntry[] = db.friendRequests
    .filter((r) => r.toUserId === userId)
    .map((r) => {
      const fromUser = toPublicUser(r.fromUserId, presenceFn);
      if (!fromUser) return null;
      return { id: r.id, fromUser, toUserId: r.toUserId, createdAt: r.createdAt };
    })
    .filter((x): x is FriendRequestEntry => Boolean(x));

  const seen = new Set<string>();
  const recentPlayers: RecentPlayerEntry[] = [];
  for (const m of db.matches) {
    if (m.playerA !== userId && m.playerB !== userId) continue;
    const oppId = m.playerA === userId ? m.playerB : m.playerA;
    if (oppId === BOT_USER_ID || seen.has(oppId)) continue;
    seen.add(oppId);
    const opp = toPublicUser(oppId, presenceFn);
    if (!opp) continue;
    const lastResult: 'win' | 'loss' | 'draw' = m.isDraw ? 'draw' : m.winnerId === userId ? 'win' : 'loss';
    recentPlayers.push({ user: opp, lastGameId: m.gameId, lastResult, playedAt: m.playedAt });
    if (recentPlayers.length >= 10) break;
  }

  return { friends, incomingRequests, recentPlayers };
}

export function getMatchHistory(userId: string): MatchHistoryEntry[] {
  const results: MatchHistoryEntry[] = [];
  for (const m of db.matches) {
    if (m.playerA !== userId && m.playerB !== userId) continue;
    const isA = m.playerA === userId;
    const oppId = isA ? m.playerB : m.playerA;
    const opp =
      oppId === BOT_USER_ID
        ? { id: BOT_USER_ID, username: 'PracticeBot', playerId: 'MV-BOT', avatarId: 'prism', isBot: true }
        : db.users[oppId]
          ? {
              id: db.users[oppId].id,
              username: db.users[oppId].username,
              playerId: db.users[oppId].playerId,
              avatarId: db.users[oppId].avatarId,
            }
          : { id: oppId, username: 'Player', playerId: 'MV-0000', avatarId: 'owl' };

    results.push({
      id: m.id,
      gameId: m.gameId,
      opponent: opp,
      myScore: isA ? m.scoreA : m.scoreB,
      opponentScore: isA ? m.scoreB : m.scoreA,
      result: m.isDraw ? 'draw' : m.winnerId === userId ? 'win' : 'loss',
      xpEarned: isA ? m.xpA : m.xpB,
      modeLabel: m.modeLabel,
      playedAt: m.playedAt,
    });
    if (results.length >= 30) break;
  }
  return results;
}

export function getLeaderboard(
  presenceFn: (uid: string) => { status: OnlineStatus; activeGame: GameId | null },
  sortBy: 'xp' | 'wins' | 'quiz' | 'rps' = 'xp',
): UserPublic[] {
  const list = Object.values(db.users).filter((u) => !u.isGuest || u.wins + u.losses + u.draws > 0);
  list.sort((a, b) => {
    if (sortBy === 'wins') return b.wins - a.wins || b.xp - a.xp;
    if (sortBy === 'quiz') return b.quizWins - a.quizWins || b.xp - a.xp;
    if (sortBy === 'rps') return b.rpsWins - a.rpsWins || b.xp - a.xp;
    return b.xp - a.xp || b.wins - a.wins;
  });
  return list
    .slice(0, 50)
    .map((u) => toPublicUser(u.id, presenceFn))
    .filter((u): u is UserPublic => Boolean(u));
}
