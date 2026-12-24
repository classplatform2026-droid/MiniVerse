// server.ts
import "dotenv/config";
import http from "node:http";
import path3 from "node:path";
import fs3 from "node:fs";
import express from "express";

// src/shared/games.ts
var GAME_REGISTRY = [
  {
    id: "quiz-battle",
    name: "Quiz Battle",
    tagline: "Head-to-head rapid trivia \xB7 7 rounds",
    players: "1v1 Live",
    avgDuration: "90 sec",
    accent: "indigo",
    maxPlayers: 2,
    modes: [{ id: "standard", label: "7 Questions" }]
  },
  {
    id: "rps",
    name: "Rock Paper Scissors",
    tagline: "Simultaneous secret reveal duel",
    players: "1v1 Live",
    avgDuration: "60 sec",
    accent: "amber",
    maxPlayers: 2,
    modes: [
      { id: "bo3", label: "Best of 3", bestOf: 3 },
      { id: "bo5", label: "Best of 5", bestOf: 5 }
    ]
  },
  {
    id: "truth-or-dare",
    name: "Truth or Dare",
    tagline: "Spin wheel party mode \xB7 2\u20138 players",
    players: "2\u20138 Live",
    avgDuration: "5\u20138 min",
    accent: "rose",
    maxPlayers: 8,
    modes: [{ id: "party", label: "Spin Wheel" }]
  }
];
var TOD_REACTIONS = ["\u{1F602}", "\u{1F525}", "\u{1F44F}", "\u{1F631}", "\u2764\uFE0F", "\u{1F480}"];
var ACHIEVEMENTS = [
  {
    id: "first_win",
    title: "First Victory",
    description: "Win your first match in MiniVerse",
    icon: "trophy",
    xpReward: 75
  },
  {
    id: "quiz_victor",
    title: "Mind Sharp",
    description: "Win 3 Quiz Battle matches",
    icon: "zap",
    xpReward: 120
  },
  {
    id: "rps_master",
    title: "Outplayed",
    description: "Win 3 Rock Paper Scissors duels",
    icon: "shield",
    xpReward: 120
  },
  {
    id: "streak_3",
    title: "Hot Streak",
    description: "Reach a 3-match win streak",
    icon: "flame",
    xpReward: 150
  },
  {
    id: "matches_10",
    title: "Regular Competitor",
    description: "Complete 10 total matches",
    icon: "target",
    xpReward: 160
  },
  {
    id: "level_5",
    title: "Rising Contender",
    description: "Reach Player Level 5",
    icon: "star",
    xpReward: 200
  },
  {
    id: "social_friend",
    title: "Connected",
    description: "Add your first friend",
    icon: "users",
    xpReward: 80
  },
  {
    id: "daily_3",
    title: "Dedicated",
    description: "Claim 3 consecutive daily rewards",
    icon: "calendar",
    xpReward: 100
  }
];
var DAILY_REWARD_SCHEDULE = [
  { day: 1, xp: 50 },
  { day: 2, xp: 75 },
  { day: 3, xp: 100 },
  { day: 4, xp: 130 },
  { day: 5, xp: 160 },
  { day: 6, xp: 200 },
  { day: 7, xp: 300 }
];
var LEVEL_BASE_XP = 200;
function computeLevelFromXp(totalXp) {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  let needed = LEVEL_BASE_XP;
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = LEVEL_BASE_XP + (level - 1) * 75;
  }
  return {
    level,
    xpCurrentLevel: remaining,
    xpForNextLevel: needed
  };
}

// server/multiplayer.ts
import crypto3 from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

// server/questions.ts
import fs from "node:fs";
import path from "node:path";
function loadQuizQuestions() {
  const candidates = [
    path.resolve(process.cwd(), "public/assets/aistudio/quiz-questions_db585cc8.json"),
    path.resolve(process.cwd(), "dist/assets/aistudio/quiz-questions_db585cc8.json")
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const valid = [];
      for (const item of parsed) {
        if (!item || typeof item.question !== "string" || typeof item.category !== "string" || !Array.isArray(item.options) || item.options.length !== 4 || item.options.some((opt) => typeof opt !== "string") || !Number.isInteger(item.answer) || item.answer < 0 || item.answer > 3) {
          continue;
        }
        valid.push({
          id: `bn-${item.id}`,
          category: item.category.trim(),
          question: item.question.trim(),
          options: [
            item.options[0].trim(),
            item.options[1].trim(),
            item.options[2].trim(),
            item.options[3].trim()
          ],
          correctIndex: item.answer
        });
      }
      if (valid.length > 0) {
        return valid;
      }
    } catch {
    }
  }
  return [];
}
var QUIZ_QUESTION_BANK = loadQuizQuestions();
function pickRandomQuestions(count) {
  const pool = [...QUIZ_QUESTION_BANK];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

// server/store.ts
import crypto from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";

// server/mongo.ts
import { MongoClient } from "mongodb";
var client = null;
var database = null;
var activeDbName = "";
function sanitizeUri(raw) {
  return typeof raw === "string" ? raw.trim() : "";
}
function resolveDbName() {
  const fromEnv = process.env.MONGODB_DB_NAME?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : "miniverse";
}
function isMongoConnected() {
  return database !== null;
}
async function connectMongo() {
  const uri = sanitizeUri(process.env.MONGODB_URI);
  if (!uri) {
    return null;
  }
  if (database) {
    return database;
  }
  try {
    const dbName = resolveDbName();
    const nextClient = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8e3
    });
    await nextClient.connect();
    const nextDb = nextClient.db(dbName);
    await nextDb.command({ ping: 1 });
    await Promise.all([
      nextDb.collection("users").createIndex({ email: 1 }, { sparse: true }),
      nextDb.collection("users").createIndex({ usernameLower: 1 }),
      nextDb.collection("users").createIndex({ playerId: 1 }),
      nextDb.collection("users").createIndex({ deviceKey: 1 }, { sparse: true }),
      nextDb.collection("matches").createIndex({ playedAt: -1 })
    ]);
    client = nextClient;
    database = nextDb;
    activeDbName = dbName;
    console.log(`MiniVerse connected to MongoDB Atlas (db: ${dbName}).`);
    return database;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`MongoDB Atlas connection failed (${message}). Falling back to local store.`);
    client = null;
    database = null;
    activeDbName = "";
    return null;
  }
}
async function getOrCreateMongoSessionSecret(fallbackSecret) {
  if (!database) return fallbackSecret;
  try {
    const col = database.collection("app_meta");
    const existing = await col.findOne({ _id: "session_secret" });
    if (existing?.value && existing.value.length >= 32) {
      return existing.value;
    }
    await col.updateOne(
      { _id: "session_secret" },
      { $setOnInsert: { value: fallbackSecret, updatedAt: Date.now() } },
      { upsert: true }
    );
    const confirmed = await col.findOne({ _id: "session_secret" });
    return confirmed?.value && confirmed.value.length >= 32 ? confirmed.value : fallbackSecret;
  } catch (err) {
    console.error("Could not sync session secret with MongoDB Atlas:", err);
    return fallbackSecret;
  }
}
function friendshipKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}
function stripMongoId(doc) {
  const copy = { ...doc };
  delete copy._id;
  return copy;
}
async function loadSnapshotFromMongo() {
  if (!database) return null;
  try {
    const [userDocs, reqDocs, friendDocs, matchDocs] = await Promise.all([
      database.collection("users").find({}).toArray(),
      database.collection("friend_requests").find({}).toArray(),
      database.collection("friendships").find({}).toArray(),
      database.collection("matches").find({}).sort({ playedAt: -1 }).limit(500).toArray()
    ]);
    const users = {};
    for (const doc of userDocs) {
      const clean = stripMongoId(doc);
      if (clean.id) users[clean.id] = clean;
    }
    return {
      users,
      friendRequests: reqDocs.map((d) => stripMongoId(d)),
      friendships: friendDocs.map((d) => stripMongoId(d)),
      matches: matchDocs.map((d) => stripMongoId(d))
    };
  } catch (err) {
    console.error("Failed to load snapshot from MongoDB Atlas:", err);
    return null;
  }
}
var syncInFlight = null;
var pendingSnapshot = null;
async function writeSnapshotNow(snapshot) {
  if (!database) return;
  const usersCol = database.collection("users");
  const reqCol = database.collection("friend_requests");
  const friendCol = database.collection("friendships");
  const matchCol = database.collection("matches");
  const userEntries = Object.values(snapshot.users);
  if (userEntries.length > 0) {
    await usersCol.bulkWrite(
      userEntries.map((u) => ({
        replaceOne: {
          filter: { _id: u.id },
          replacement: { ...u, _id: u.id },
          upsert: true
        }
      })),
      { ordered: false }
    );
  }
  const userIds = userEntries.map((u) => u.id);
  await usersCol.deleteMany(userIds.length > 0 ? { _id: { $nin: userIds } } : {});
  if (snapshot.friendRequests.length > 0) {
    await reqCol.bulkWrite(
      snapshot.friendRequests.map((r) => ({
        replaceOne: {
          filter: { _id: r.id },
          replacement: { ...r, _id: r.id },
          upsert: true
        }
      })),
      { ordered: false }
    );
  }
  const reqIds = snapshot.friendRequests.map((r) => r.id);
  await reqCol.deleteMany(reqIds.length > 0 ? { _id: { $nin: reqIds } } : {});
  if (snapshot.friendships.length > 0) {
    await friendCol.bulkWrite(
      snapshot.friendships.map((f) => {
        const key = friendshipKey(f.userA, f.userB);
        return {
          replaceOne: {
            filter: { _id: key },
            replacement: { ...f, _id: key },
            upsert: true
          }
        };
      }),
      { ordered: false }
    );
  }
  const fKeys = snapshot.friendships.map((f) => friendshipKey(f.userA, f.userB));
  await friendCol.deleteMany(fKeys.length > 0 ? { _id: { $nin: fKeys } } : {});
  const recentMatches = snapshot.matches.slice(0, 500);
  if (recentMatches.length > 0) {
    await matchCol.bulkWrite(
      recentMatches.map((m) => ({
        replaceOne: {
          filter: { _id: m.id },
          replacement: { ...m, _id: m.id },
          upsert: true
        }
      })),
      { ordered: false }
    );
  }
}
function queueMongoSync(snapshot) {
  if (!database) return;
  pendingSnapshot = {
    users: Object.fromEntries(
      Object.entries(snapshot.users).map(([id, u]) => [id, { ...u, achievements: [...u.achievements] }])
    ),
    friendRequests: snapshot.friendRequests.map((r) => ({ ...r })),
    friendships: snapshot.friendships.map((f) => ({ ...f })),
    matches: snapshot.matches.map((m) => ({ ...m }))
  };
  if (syncInFlight) return;
  syncInFlight = (async () => {
    try {
      while (pendingSnapshot) {
        const next = pendingSnapshot;
        pendingSnapshot = null;
        await writeSnapshotNow(next);
      }
    } catch (err) {
      console.error("MongoDB Atlas sync failed:", err);
    } finally {
      syncInFlight = null;
    }
  })();
}
async function flushMongoSync() {
  if (syncInFlight) {
    await syncInFlight;
  }
}
async function closeMongo() {
  await flushMongoSync();
  if (client) {
    await client.close();
    client = null;
    database = null;
    activeDbName = "";
  }
}

// server/store.ts
var DATA_DIR = path2.resolve(process.cwd(), "data");
var DB_PATH = path2.join(DATA_DIR, "miniverse-db.json");
var SECRET_PATH = path2.join(DATA_DIR, ".session-secret");
function loadOrCreateSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  try {
    if (!fs2.existsSync(DATA_DIR)) {
      fs2.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs2.existsSync(SECRET_PATH)) {
      const existing = fs2.readFileSync(SECRET_PATH, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs2.writeFileSync(SECRET_PATH, generated, { mode: 384 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString("hex");
  }
}
var TOKEN_SECRET = loadOrCreateSessionSecret();
var DEFAULT_AVATARS = ["owl", "phoenix", "wolf", "hex", "crown", "prism", "dragon", "panther", "fox"];
var BOT_USER_ID = "__miniverse_practice_ai__";
function utcDateKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  if (typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof parsed.uid !== "string" || !parsed.uid) return null;
    if (!db.users[parsed.uid]) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}
var db = {
  users: {},
  friendRequests: [],
  friendships: [],
  matches: []
};
function ensureDataDir() {
  if (!fs2.existsSync(DATA_DIR)) {
    fs2.mkdirSync(DATA_DIR, { recursive: true });
  }
}
function loadDb() {
  ensureDataDir();
  if (!fs2.existsSync(DB_PATH)) {
    saveDbSync();
    return;
  }
  try {
    const raw = fs2.readFileSync(DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    db = {
      users: parsed.users ?? {},
      friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
      friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
      matches: Array.isArray(parsed.matches) ? parsed.matches : []
    };
  } catch {
    db = { users: {}, friendRequests: [], friendships: [], matches: [] };
    saveDbSync();
  }
}
function saveDbSync() {
  ensureDataDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs2.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf8");
  fs2.renameSync(tmpPath, DB_PATH);
  if (isMongoConnected()) {
    queueMongoSync(db);
  }
}
var saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveDbSync();
    } catch (err) {
      console.error("Failed to persist MiniVerse database:", err);
    }
  }, 150);
}
loadDb();
async function initStore() {
  const mongoDb = await connectMongo();
  if (!mongoDb) {
    return { storage: "local" };
  }
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 16) {
    TOKEN_SECRET = await getOrCreateMongoSessionSecret(TOKEN_SECRET);
  }
  const remote = await loadSnapshotFromMongo();
  if (!remote) {
    return { storage: "local" };
  }
  const remoteCount = Object.keys(remote.users).length + remote.friendRequests.length + remote.friendships.length + remote.matches.length;
  const localCount = Object.keys(db.users).length + db.friendRequests.length + db.friendships.length + db.matches.length;
  if (remoteCount > 0) {
    db = {
      users: remote.users,
      friendRequests: remote.friendRequests,
      friendships: remote.friendships,
      matches: remote.matches
    };
  } else if (localCount > 0) {
    queueMongoSync(db);
    await flushMongoSync();
  }
  return { storage: "mongodb" };
}
function generatePlayerId() {
  const existing = new Set(Object.values(db.users).map((u) => u.playerId));
  for (let i = 0; i < 100; i += 1) {
    const num = Math.floor(1e3 + Math.random() * 9e3);
    const candidate = `MV-${num}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `MV-${Date.now().toString().slice(-6)}`;
}
function sanitizeUsername(raw) {
  return raw.trim().replace(/[^a-zA-Z0-9_]/g, "").slice(0, 18);
}
function getBotPublic() {
  return {
    id: BOT_USER_ID,
    playerId: "MV-BOT",
    username: "PracticeBot",
    avatarId: "prism",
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
    onlineStatus: "online",
    activeGame: null,
    lastSeen: Date.now(),
    achievements: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    isBot: true
  };
}
function toPublicUser(userId, presenceFn) {
  if (userId === BOT_USER_ID) return getBotPublic();
  const u = db.users[userId];
  if (!u) return null;
  const lvl = computeLevelFromXp(u.xp);
  const pres = presenceFn ? presenceFn(u.id) : { status: "offline", activeGame: null };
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
    isGuest: u.isGuest
  };
}
function getPrivateUser(userId, presenceFn) {
  const pub = toPublicUser(userId, presenceFn);
  const u = db.users[userId];
  if (!pub || !u) return null;
  return { ...pub, email: u.email };
}
function createUserAccount(input) {
  const email = input.email.trim().toLowerCase();
  const username = sanitizeUsername(input.username);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (username.length < 3) {
    return { ok: false, error: "Username must be at least 3 characters (letters, numbers, underscore)." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }
  const usernameLower = username.toLowerCase();
  if (Object.values(db.users).some((u) => u.email === email)) {
    return { ok: false, error: "An account with this email already exists." };
  }
  if (Object.values(db.users).some((u) => u.usernameLower === usernameLower)) {
    return { ok: false, error: "That username is already taken." };
  }
  const id = crypto.randomUUID();
  const avatarId = input.avatarId && DEFAULT_AVATARS.includes(input.avatarId) ? input.avatarId : "owl";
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
    isGuest: false
  };
  saveDbSync();
  return { ok: true, userId: id, token: signToken(id) };
}
function createGuestAccount(desiredName) {
  const base = sanitizeUsername(desiredName || "") || `Player`;
  const suffix = Math.floor(100 + Math.random() * 900);
  let username = `${base.slice(0, 12)}${suffix}`;
  while (Object.values(db.users).some((u) => u.usernameLower === username.toLowerCase())) {
    username = `Player${Math.floor(1e3 + Math.random() * 8999)}`;
  }
  const id = crypto.randomUUID();
  const avatarId = DEFAULT_AVATARS[Math.floor(Math.random() * 3)] || "owl";
  db.users[id] = {
    id,
    playerId: generatePlayerId(),
    email: `${username.toLowerCase()}@guest.miniverse.local`,
    username,
    usernameLower: username.toLowerCase(),
    passwordHash: hashPassword(crypto.randomBytes(24).toString("hex")),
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
    isGuest: true
  };
  saveDbSync();
  return { userId: id, token: signToken(id) };
}
function hashDeviceIp(normalizedIp) {
  const salt = process.env.DEVICE_IP_SALT || "miniverse-ip-v1";
  return crypto.createHash("sha256").update(`${salt}:${normalizedIp}`).digest("hex");
}
function getOrCreateDeviceAccount(normalizedIp) {
  if (!normalizedIp || normalizedIp === "unknown") {
    return createGuestAccount();
  }
  const deviceKey = hashDeviceIp(normalizedIp);
  const existing = Object.values(db.users).find(
    (u) => u.isGuest && u.deviceKey === deviceKey
  );
  if (existing) {
    existing.lastSeen = Date.now();
    scheduleSave();
    return { userId: existing.id, token: signToken(existing.id) };
  }
  let username = `Player${Math.floor(1e3 + Math.random() * 8999)}`;
  while (Object.values(db.users).some((u) => u.usernameLower === username.toLowerCase())) {
    username = `Player${Math.floor(1e3 + Math.random() * 8999)}`;
  }
  const id = crypto.randomUUID();
  const avatarId = DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)] || "owl";
  db.users[id] = {
    id,
    playerId: generatePlayerId(),
    email: `${username.toLowerCase()}@device.miniverse.local`,
    username,
    usernameLower: username.toLowerCase(),
    passwordHash: hashPassword(crypto.randomBytes(24).toString("hex")),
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
    deviceKey
  };
  saveDbSync();
  return { userId: id, token: signToken(id) };
}
function authenticateUser(identifier, password) {
  const norm = identifier.trim().toLowerCase();
  if (!norm || !password) {
    return { ok: false, error: "Enter your email or username and password." };
  }
  const user = Object.values(db.users).find(
    (u) => !u.isGuest && (u.email === norm || u.usernameLower === norm || u.playerId.toLowerCase() === norm)
  );
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { ok: false, error: "Invalid credentials. Please try again." };
  }
  user.lastSeen = Date.now();
  scheduleSave();
  return { ok: true, userId: user.id, token: signToken(user.id) };
}
function updateUserProfile(userId, patch) {
  const user = db.users[userId];
  if (!user) return { ok: false, error: "Account not found." };
  if (typeof patch.username === "string") {
    const clean = sanitizeUsername(patch.username);
    if (clean.length < 3) {
      return { ok: false, error: "Username must be at least 3 characters." };
    }
    const lower = clean.toLowerCase();
    const conflict = Object.values(db.users).some((u) => u.id !== userId && u.usernameLower === lower);
    if (conflict) return { ok: false, error: "That username is already taken." };
    user.username = clean;
    user.usernameLower = lower;
  }
  if (typeof patch.avatarId === "string" && DEFAULT_AVATARS.includes(patch.avatarId)) {
    user.avatarId = patch.avatarId;
  }
  user.lastSeen = Date.now();
  scheduleSave();
  return { ok: true };
}
function touchLastSeen(userId) {
  const u = db.users[userId];
  if (!u) return;
  u.lastSeen = Date.now();
  scheduleSave();
}
function checkAchievements(user) {
  const newlyUnlocked = [];
  const grant = (id) => {
    if (user.achievements.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    user.achievements.push(id);
    user.xp += def.xpReward;
    newlyUnlocked.push(id);
  };
  const total = user.wins + user.losses + user.draws;
  if (user.wins >= 1) grant("first_win");
  if (user.quizWins >= 3) grant("quiz_victor");
  if (user.rpsWins >= 3) grant("rps_master");
  if (user.winStreak >= 3) grant("streak_3");
  if (total >= 10) grant("matches_10");
  if (computeLevelFromXp(user.xp).level >= 5) grant("level_5");
  const friendCount = db.friendships.filter((f) => f.userA === user.id || f.userB === user.id).length;
  if (friendCount >= 1) grant("social_friend");
  if (user.dailyStreak >= 3) grant("daily_3");
  return newlyUnlocked;
}
function recordMatchResult(input) {
  const xpByPlayer = {};
  const unlockedByPlayer = {};
  const applyFor = (uid, score, outcome) => {
    if (uid === BOT_USER_ID) {
      xpByPlayer[uid] = 0;
      unlockedByPlayer[uid] = [];
      return;
    }
    const u = db.users[uid];
    if (!u) return;
    const base = outcome === "win" ? input.isPractice ? 45 : 100 : outcome === "draw" ? input.isPractice ? 25 : 55 : input.isPractice ? 15 : 35;
    const bonus = Math.min(35, Math.floor(score * (input.gameId === "quiz-battle" ? 0.05 : 6)));
    const earned = base + bonus;
    u.xp += earned;
    if (!input.isPractice) {
      if (outcome === "win") {
        u.wins += 1;
        u.winStreak += 1;
        u.bestStreak = Math.max(u.bestStreak, u.winStreak);
        if (input.gameId === "quiz-battle") u.quizWins += 1;
        if (input.gameId === "rps") u.rpsWins += 1;
      } else if (outcome === "loss") {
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
  const outA = input.isDraw ? "draw" : input.winnerId === input.playerA ? "win" : "loss";
  const outB = input.isDraw ? "draw" : input.winnerId === input.playerB ? "win" : "loss";
  applyFor(input.playerA, input.scoreA, outA);
  applyFor(input.playerB, input.scoreB, outB);
  db.matches.unshift({
    id: crypto.randomUUID(),
    gameId: input.gameId,
    modeLabel: input.isPractice ? `${input.modeLabel} \xB7 Practice` : input.modeLabel,
    playerA: input.playerA,
    playerB: input.playerB,
    playerBIsBot: input.playerB === BOT_USER_ID,
    playerBMeta: input.playerB === BOT_USER_ID ? { username: "PracticeBot", playerId: "MV-BOT", avatarId: "prism" } : void 0,
    scoreA: input.scoreA,
    scoreB: input.scoreB,
    winnerId: input.winnerId,
    isDraw: input.isDraw,
    xpA: xpByPlayer[input.playerA] ?? 0,
    xpB: xpByPlayer[input.playerB] ?? 0,
    playedAt: Date.now()
  });
  if (db.matches.length > 500) {
    db.matches.length = 500;
  }
  scheduleSave();
  return { xpByPlayer, unlockedByPlayer };
}
function recordPartyMatchResult(input) {
  const xpByPlayer = {};
  const unlockedByPlayer = {};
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
    const base = isWinner ? input.isPractice ? 45 : 95 : input.isDraw ? 50 : input.isPractice ? 20 : 40;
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
function getDailyRewardInfo(userId) {
  const user = db.users[userId];
  const today = utcDateKey();
  const yesterday = utcDateKey(Date.now() - 864e5);
  if (!user) {
    return { canClaim: false, streak: 0, nextRewardXp: 50, rewardsSchedule: [] };
  }
  const alreadyClaimed = user.lastDailyClaimDate === today;
  const continuedStreak = user.lastDailyClaimDate === yesterday ? user.dailyStreak : alreadyClaimed ? user.dailyStreak : 0;
  const currentDay = alreadyClaimed ? Math.max(1, (continuedStreak - 1) % 7 + 1) : continuedStreak % 7 + 1;
  const nextReward = DAILY_REWARD_SCHEDULE.find((r) => r.day === currentDay) ?? DAILY_REWARD_SCHEDULE[0];
  return {
    canClaim: !alreadyClaimed,
    streak: alreadyClaimed ? user.dailyStreak : continuedStreak,
    nextRewardXp: nextReward.xp,
    rewardsSchedule: DAILY_REWARD_SCHEDULE.map((r) => ({
      day: r.day,
      xp: r.xp,
      claimed: alreadyClaimed ? r.day <= currentDay : r.day < currentDay,
      current: r.day === currentDay
    }))
  };
}
function claimDailyReward(userId) {
  const user = db.users[userId];
  if (!user) return { ok: false, error: "Account not found." };
  const today = utcDateKey();
  const yesterday = utcDateKey(Date.now() - 864e5);
  if (user.lastDailyClaimDate === today) {
    return { ok: false, error: "Daily reward already claimed today." };
  }
  user.dailyStreak = user.lastDailyClaimDate === yesterday ? user.dailyStreak + 1 : 1;
  user.lastDailyClaimDate = today;
  const daySlot = (user.dailyStreak - 1) % 7 + 1;
  const reward = DAILY_REWARD_SCHEDULE.find((r) => r.day === daySlot) ?? DAILY_REWARD_SCHEDULE[0];
  user.xp += reward.xp;
  const unlocked = checkAchievements(user);
  scheduleSave();
  return {
    ok: true,
    xpEarned: reward.xp,
    unlockedAchievements: unlocked,
    info: getDailyRewardInfo(userId)
  };
}
function areFriends(a, b) {
  return db.friendships.some(
    (f) => f.userA === a && f.userB === b || f.userA === b && f.userB === a
  );
}
function searchPlayers(query, excludeUserId, presenceFn) {
  const q = query.trim().toLowerCase();
  const list = Object.values(db.users).filter((u) => u.id !== excludeUserId).filter((u) => {
    if (!q) return true;
    return u.usernameLower.includes(q) || u.playerId.toLowerCase().includes(q);
  }).slice(0, 20);
  return list.map((u) => {
    const pub = toPublicUser(u.id, presenceFn);
    if (!pub) return null;
    let relation = "none";
    if (areFriends(excludeUserId, u.id)) relation = "friend";
    else if (db.friendRequests.some((r) => r.fromUserId === excludeUserId && r.toUserId === u.id)) relation = "pending_out";
    else if (db.friendRequests.some((r) => r.fromUserId === u.id && r.toUserId === excludeUserId)) relation = "pending_in";
    return { ...pub, relation };
  }).filter((x) => Boolean(x));
}
function sendFriendRequest(fromUserId, toUserId) {
  if (fromUserId === toUserId) return { ok: false, error: "You cannot add yourself." };
  if (!db.users[toUserId]) return { ok: false, error: "Player not found." };
  if (areFriends(fromUserId, toUserId)) return { ok: false, error: "Already friends." };
  if (db.friendRequests.some((r) => r.fromUserId === fromUserId && r.toUserId === toUserId)) {
    return { ok: false, error: "Friend request already sent." };
  }
  const reverse = db.friendRequests.find((r) => r.fromUserId === toUserId && r.toUserId === fromUserId);
  if (reverse) {
    return acceptFriendRequest(fromUserId, reverse.id);
  }
  db.friendRequests.push({
    id: crypto.randomUUID(),
    fromUserId,
    toUserId,
    createdAt: Date.now()
  });
  scheduleSave();
  return { ok: true };
}
function acceptFriendRequest(userId, requestId) {
  const idx = db.friendRequests.findIndex((r) => r.id === requestId && r.toUserId === userId);
  if (idx === -1) return { ok: false, error: "Request not found." };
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
function declineFriendRequest(userId, requestId) {
  const idx = db.friendRequests.findIndex((r) => r.id === requestId && r.toUserId === userId);
  if (idx === -1) return false;
  db.friendRequests.splice(idx, 1);
  scheduleSave();
  return true;
}
function removeFriend(userId, friendId) {
  const before = db.friendships.length;
  db.friendships = db.friendships.filter(
    (f) => !(f.userA === userId && f.userB === friendId || f.userA === friendId && f.userB === userId)
  );
  if (db.friendships.length !== before) {
    scheduleSave();
    return true;
  }
  return false;
}
function getFriendsOverview(userId, presenceFn) {
  const friendIds = db.friendships.filter((f) => f.userA === userId || f.userB === userId).map((f) => f.userA === userId ? f.userB : f.userA);
  const friends = friendIds.map((fid) => toPublicUser(fid, presenceFn)).filter((u) => Boolean(u)).sort((a, b) => {
    const rank = (s) => s === "in-match" ? 0 : s === "online" ? 1 : 2;
    return rank(a.onlineStatus) - rank(b.onlineStatus) || b.level - a.level;
  });
  const incomingRequests = db.friendRequests.filter((r) => r.toUserId === userId).map((r) => {
    const fromUser = toPublicUser(r.fromUserId, presenceFn);
    if (!fromUser) return null;
    return { id: r.id, fromUser, toUserId: r.toUserId, createdAt: r.createdAt };
  }).filter((x) => Boolean(x));
  const seen = /* @__PURE__ */ new Set();
  const recentPlayers = [];
  for (const m of db.matches) {
    if (m.playerA !== userId && m.playerB !== userId) continue;
    const oppId = m.playerA === userId ? m.playerB : m.playerA;
    if (oppId === BOT_USER_ID || seen.has(oppId)) continue;
    seen.add(oppId);
    const opp = toPublicUser(oppId, presenceFn);
    if (!opp) continue;
    const lastResult = m.isDraw ? "draw" : m.winnerId === userId ? "win" : "loss";
    recentPlayers.push({ user: opp, lastGameId: m.gameId, lastResult, playedAt: m.playedAt });
    if (recentPlayers.length >= 10) break;
  }
  return { friends, incomingRequests, recentPlayers };
}
function getMatchHistory(userId) {
  const results = [];
  for (const m of db.matches) {
    if (m.playerA !== userId && m.playerB !== userId) continue;
    const isA = m.playerA === userId;
    const oppId = isA ? m.playerB : m.playerA;
    const opp = oppId === BOT_USER_ID ? { id: BOT_USER_ID, username: "PracticeBot", playerId: "MV-BOT", avatarId: "prism", isBot: true } : db.users[oppId] ? {
      id: db.users[oppId].id,
      username: db.users[oppId].username,
      playerId: db.users[oppId].playerId,
      avatarId: db.users[oppId].avatarId
    } : { id: oppId, username: "Player", playerId: "MV-0000", avatarId: "owl" };
    results.push({
      id: m.id,
      gameId: m.gameId,
      opponent: opp,
      myScore: isA ? m.scoreA : m.scoreB,
      opponentScore: isA ? m.scoreB : m.scoreA,
      result: m.isDraw ? "draw" : m.winnerId === userId ? "win" : "loss",
      xpEarned: isA ? m.xpA : m.xpB,
      modeLabel: m.modeLabel,
      playedAt: m.playedAt
    });
    if (results.length >= 30) break;
  }
  return results;
}
function getLeaderboard(presenceFn, sortBy = "xp") {
  const list = Object.values(db.users).filter((u) => !u.isGuest || u.wins + u.losses + u.draws > 0);
  list.sort((a, b) => {
    if (sortBy === "wins") return b.wins - a.wins || b.xp - a.xp;
    if (sortBy === "quiz") return b.quizWins - a.quizWins || b.xp - a.xp;
    if (sortBy === "rps") return b.rpsWins - a.rpsWins || b.xp - a.xp;
    return b.xp - a.xp || b.wins - a.wins;
  });
  return list.slice(0, 50).map((u) => toPublicUser(u.id, presenceFn)).filter((u) => Boolean(u));
}

// server/games/quizBattle.ts
var TOTAL_QUESTIONS = 7;
var START_COUNTDOWN_MS = 800;
var QUESTION_DURATION_MS = 12e3;
var REVEAL_DURATION_MS = 1800;
function createQuizBattleSession(ctx) {
  const questions = pickRandomQuestions(TOTAL_QUESTIONS);
  const [pA, pB] = ctx.players;
  const scores = { [pA]: 0, [pB]: 0 };
  let phase = "starting";
  let questionIndex = 0;
  let phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
  let timer = null;
  let botTimer = null;
  let destroyed = false;
  let currentAnswers = {};
  let lastReveal = null;
  let winnerId = null;
  let isDraw = false;
  let xpEarned = {};
  let questionStartedAt = Date.now();
  const clearTimers = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  };
  const getStateFor = (_userId) => {
    const q = questions[questionIndex];
    return {
      gameId: "quiz-battle",
      phase,
      questionIndex,
      totalQuestions: questions.length,
      currentQuestion: q && (phase === "question" || phase === "reveal") ? {
        index: questionIndex,
        category: q.category,
        question: q.question,
        options: [...q.options]
      } : null,
      phaseEndsAt,
      serverTime: Date.now(),
      scores: { ...scores },
      answeredIds: Object.keys(currentAnswers),
      lastReveal: phase === "reveal" ? lastReveal : null,
      winnerId,
      isDraw,
      xpEarned: { ...xpEarned }
    };
  };
  const broadcast = () => {
    if (destroyed) return;
    ctx.emitState(pA, getStateFor(pA));
    ctx.emitState(pB, getStateFor(pB));
  };
  const finishMatch = () => {
    clearTimers();
    phase = "finished";
    phaseEndsAt = 0;
    if (scores[pA] === scores[pB]) {
      isDraw = true;
      winnerId = null;
    } else {
      isDraw = false;
      winnerId = scores[pA] > scores[pB] ? pA : pB;
    }
    const res = ctx.onFinish({
      scores: { ...scores },
      winnerId,
      isDraw,
      modeLabel: `${questions.length} Questions`
    });
    xpEarned = res.xpEarned;
    broadcast();
  };
  const revealQuestion = () => {
    if (destroyed || phase !== "question") return;
    clearTimers();
    const q = questions[questionIndex];
    const answers = {};
    for (const pid of ctx.players) {
      const submitted = currentAnswers[pid];
      if (!submitted) {
        answers[pid] = { optionIndex: null, points: 0, timeMs: QUESTION_DURATION_MS };
      } else {
        const isCorrect = submitted.optionIndex === q.correctIndex;
        const speedBonus = isCorrect ? Math.max(0, Math.round((QUESTION_DURATION_MS - submitted.timeMs) / QUESTION_DURATION_MS * 50)) : 0;
        const pts = isCorrect ? 100 + speedBonus : 0;
        scores[pid] = (scores[pid] ?? 0) + pts;
        answers[pid] = { optionIndex: submitted.optionIndex, points: pts, timeMs: submitted.timeMs };
      }
    }
    lastReveal = {
      questionIndex,
      correctIndex: q.correctIndex,
      answers
    };
    phase = "reveal";
    phaseEndsAt = Date.now() + REVEAL_DURATION_MS;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed) return;
      if (questionIndex + 1 >= questions.length) {
        finishMatch();
      } else {
        questionIndex += 1;
        beginQuestion();
      }
    }, REVEAL_DURATION_MS);
  };
  const scheduleBotAnswer = () => {
    if (!ctx.isPractice || !ctx.players.includes(BOT_USER_ID)) return;
    const delay = 1800 + Math.floor(Math.random() * 4200);
    botTimer = setTimeout(() => {
      if (destroyed || phase !== "question") return;
      const q = questions[questionIndex];
      const willBeRight = Math.random() < 0.72;
      let choice = q.correctIndex;
      if (!willBeRight) {
        const wrongOptions = [0, 1, 2, 3].filter((i) => i !== q.correctIndex);
        choice = wrongOptions[Math.floor(Math.random() * wrongOptions.length)];
      }
      handleAction(BOT_USER_ID, { kind: "answer", questionIndex, optionIndex: choice });
    }, delay);
  };
  const beginQuestion = () => {
    if (destroyed) return;
    clearTimers();
    currentAnswers = {};
    lastReveal = null;
    phase = "question";
    questionStartedAt = Date.now();
    phaseEndsAt = questionStartedAt + QUESTION_DURATION_MS;
    broadcast();
    scheduleBotAnswer();
    timer = setTimeout(() => {
      revealQuestion();
    }, QUESTION_DURATION_MS);
  };
  const handleAction = (userId, action) => {
    if (destroyed || phase !== "question") return;
    if (action.kind !== "answer") return;
    if (!ctx.players.includes(userId)) return;
    if (currentAnswers[userId]) return;
    if (action.questionIndex !== questionIndex) return;
    const opt = action.optionIndex;
    if (typeof opt !== "number" || !Number.isInteger(opt) || opt < 0 || opt > 3) return;
    const elapsed = Math.min(QUESTION_DURATION_MS, Math.max(0, Date.now() - questionStartedAt));
    currentAnswers[userId] = { optionIndex: opt, timeMs: elapsed };
    broadcast();
    if (currentAnswers[pA] && currentAnswers[pB]) {
      revealQuestion();
    }
  };
  return {
    gameId: "quiz-battle",
    start() {
      phase = "starting";
      phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
      broadcast();
      timer = setTimeout(() => {
        beginQuestion();
      }, START_COUNTDOWN_MS);
    },
    handleAction,
    getStateFor,
    forfeit(disconnectedUserId) {
      clearTimers();
      phase = "finished";
      isDraw = false;
      winnerId = disconnectedUserId === pA ? pB : pA;
      const result = {
        scores: { ...scores },
        winnerId,
        isDraw: false,
        modeLabel: `${questions.length} Questions`
      };
      const res = ctx.onFinish(result);
      xpEarned = res.xpEarned;
      broadcast();
      return result;
    },
    destroy() {
      destroyed = true;
      clearTimers();
    }
  };
}

// server/games/rps.ts
var VALID_CHOICES = ["rock", "paper", "scissors"];
var START_COUNTDOWN_MS2 = 800;
var ROUND_CHOOSE_MS = 12e3;
var REVEAL_DURATION_MS2 = 1800;
function beats(a, b) {
  return a === "rock" && b === "scissors" || a === "paper" && b === "rock" || a === "scissors" && b === "paper";
}
function createRpsSession(ctx) {
  const [pA, pB] = ctx.players;
  const targetWins = ctx.bestOf === 5 ? 3 : 2;
  const scores = { [pA]: 0, [pB]: 0 };
  let phase = "starting";
  let round = 1;
  let phaseEndsAt = Date.now() + START_COUNTDOWN_MS2;
  let timer = null;
  let botTimer = null;
  let destroyed = false;
  let secretChoices = {};
  let lastReveal = null;
  const history = [];
  let winnerId = null;
  let isDraw = false;
  let xpEarned = {};
  const clearTimers = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  };
  const getStateFor = (userId) => ({
    gameId: "rps",
    phase,
    bestOf: ctx.bestOf,
    targetWins,
    round,
    phaseEndsAt,
    serverTime: Date.now(),
    scores: { ...scores },
    lockedInIds: Object.keys(secretChoices),
    myChoice: secretChoices[userId] ?? null,
    lastReveal: phase === "reveal" || phase === "finished" ? lastReveal : null,
    history: [...history],
    winnerId,
    isDraw,
    xpEarned: { ...xpEarned }
  });
  const broadcast = () => {
    if (destroyed) return;
    ctx.emitState(pA, getStateFor(pA));
    ctx.emitState(pB, getStateFor(pB));
  };
  const finishMatch = () => {
    clearTimers();
    phase = "finished";
    phaseEndsAt = 0;
    if (scores[pA] === scores[pB]) {
      isDraw = true;
      winnerId = null;
    } else {
      isDraw = false;
      winnerId = scores[pA] > scores[pB] ? pA : pB;
    }
    const res = ctx.onFinish({
      scores: { ...scores },
      winnerId,
      isDraw,
      modeLabel: `Best of ${ctx.bestOf}`
    });
    xpEarned = res.xpEarned;
    broadcast();
  };
  const revealRound = () => {
    if (destroyed || phase !== "choosing") return;
    clearTimers();
    const cA = secretChoices[pA] ?? null;
    const cB = secretChoices[pB] ?? null;
    let roundWinner = null;
    let isTie = false;
    if (cA && !cB) {
      roundWinner = pA;
    } else if (cB && !cA) {
      roundWinner = pB;
    } else if (!cA && !cB) {
      isTie = true;
    } else if (cA === cB) {
      isTie = true;
    } else if (beats(cA, cB)) {
      roundWinner = pA;
    } else {
      roundWinner = pB;
    }
    if (roundWinner) {
      scores[roundWinner] = (scores[roundWinner] ?? 0) + 1;
    }
    const reveal = {
      round,
      choices: { [pA]: cA, [pB]: cB },
      winnerId: roundWinner,
      isTie
    };
    lastReveal = reveal;
    history.push(reveal);
    phase = "reveal";
    phaseEndsAt = Date.now() + REVEAL_DURATION_MS2;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed) return;
      if (scores[pA] >= targetWins || scores[pB] >= targetWins) {
        finishMatch();
      } else {
        round += 1;
        beginRound();
      }
    }, REVEAL_DURATION_MS2);
  };
  const scheduleBotChoice = () => {
    if (!ctx.isPractice || !ctx.players.includes(BOT_USER_ID)) return;
    const delay = 1e3 + Math.floor(Math.random() * 2e3);
    botTimer = setTimeout(() => {
      if (destroyed || phase !== "choosing") return;
      const pick = VALID_CHOICES[Math.floor(Math.random() * VALID_CHOICES.length)];
      handleAction(BOT_USER_ID, { kind: "rps", round, choice: pick });
    }, delay);
  };
  const beginRound = () => {
    if (destroyed) return;
    clearTimers();
    secretChoices = {};
    phase = "choosing";
    phaseEndsAt = Date.now() + ROUND_CHOOSE_MS;
    broadcast();
    scheduleBotChoice();
    timer = setTimeout(() => {
      revealRound();
    }, ROUND_CHOOSE_MS);
  };
  const handleAction = (userId, action) => {
    if (destroyed || phase !== "choosing") return;
    if (action.kind !== "rps") return;
    if (!ctx.players.includes(userId)) return;
    if (action.round !== round) return;
    if (secretChoices[userId]) return;
    if (typeof action.choice !== "string" || !VALID_CHOICES.includes(action.choice)) return;
    secretChoices[userId] = action.choice;
    broadcast();
    if (secretChoices[pA] && secretChoices[pB]) {
      revealRound();
    }
  };
  return {
    gameId: "rps",
    start() {
      phase = "starting";
      phaseEndsAt = Date.now() + START_COUNTDOWN_MS2;
      broadcast();
      timer = setTimeout(() => {
        beginRound();
      }, START_COUNTDOWN_MS2);
    },
    handleAction,
    getStateFor,
    forfeit(disconnectedUserId) {
      clearTimers();
      phase = "finished";
      isDraw = false;
      winnerId = disconnectedUserId === pA ? pB : pA;
      const result = {
        scores: { ...scores },
        winnerId,
        isDraw: false,
        modeLabel: `Best of ${ctx.bestOf}`
      };
      const res = ctx.onFinish(result);
      xpEarned = res.xpEarned;
      broadcast();
      return result;
    },
    destroy() {
      destroyed = true;
      clearTimers();
    }
  };
}

// server/games/truthOrDare.ts
import crypto2 from "node:crypto";

// server/truthOrDarePrompts.ts
var TOD_PROMPT_BANK = [
  // ================= FRIENDS - Truth (44) =================
  { id: "t_fri_1", type: "truth", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09BE\u09B0 \u0989\u09AA\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AD\u09B0\u09B8\u09BE \u0995\u09B0\u09CB \u098F\u09AC\u0982 \u0995\u09C7\u09A8?" },
  { id: "t_fri_2", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AE\u099C\u09BE\u09B0 \u09AC\u09BE \u09AA\u09BE\u0997\u09B2\u09BE\u099F\u09C7 \u09B8\u09CD\u09AE\u09C3\u09A4\u09BF \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fri_3", type: "truth", category: "friends", text: "\u098F\u0987 \u09B0\u09C1\u09AE\u09C7 \u0995\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09A6\u09C7\u09B0\u09BF \u0995\u09B0\u09C7 \u0986\u09B8\u09C7 \u0995\u09BF\u09A8\u09CD\u09A4\u09C1 \u09A4\u09AC\u09C1\u0993 \u09B8\u09AC\u09BE\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC?" },
  { id: "t_fri_4", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u0995\u09BE\u099B \u09A5\u09C7\u0995\u09C7 \u0995\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u09B8\u09BF\u0995\u09CD\u09B0\u09C7\u099F \u09B2\u09C1\u0995\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fri_5", type: "truth", category: "friends", text: "\u0986\u09AE\u09B0\u09BE \u09B8\u09AC\u09BE\u0987 \u09AE\u09BF\u09B2\u09C7 \u098F\u0995\u099F\u09BE \u09AC\u09CD\u09AF\u09AC\u09B8\u09BE\u09AF\u09BC \u09A8\u09BE\u09AE\u09B2\u09C7 \u0995\u09C7 \u09B8\u09BF\u0987\u0993 \u09B9\u09AC\u09C7 \u0986\u09B0 \u0995\u09C7 \u09B8\u09AC \u0997\u09C1\u09AC\u09B2\u09C7\u099F \u0995\u09B0\u09AC\u09C7?" },
  { id: "t_fri_6", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u0995\u09CB\u09A8 \u0995\u09A5\u09BE\u099F\u09BE \u09AE\u09A8\u09C7 \u09B9\u09B2\u09C7 \u098F\u0996\u09A8\u09CB \u09B9\u09BE\u09B8\u09BF \u09AA\u09BE\u09AF\u09BC?" },
  { id: "t_fri_7", type: "truth", category: "friends", text: "\u09AF\u09A6\u09BF \u09B9\u09A0\u09BE\u09CE \u098F\u0995\u099F\u09BE \u09A6\u09CD\u09AC\u09C0\u09AA\u09C7 \u0986\u099F\u0995\u09C7 \u09AA\u09A1\u09BC\u09CB, \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA \u09A5\u09C7\u0995\u09C7 \u0995\u09BE\u0995\u09C7 \u09B8\u09BE\u09A5\u09C7 \u09A8\u09C7\u09AC\u09C7?" },
  { id: "t_fri_8", type: "truth", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B2\u099C\u09CD\u099C\u09BE\u09B0 \u09AE\u09C7\u09B8\u09C7\u099C \u09AC\u09BE \u09AD\u09C1\u09B2 \u0995\u09B2 \u0995\u09CB\u09A8\u099F\u09BE \u099B\u09BF\u09B2?" },
  { id: "t_fri_9", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u0995\u09BE\u09B0 \u09B8\u09CD\u099F\u09BE\u0987\u09B2 \u09AC\u09BE \u09B8\u09CD\u09AC\u09AD\u09BE\u09AC \u09A4\u09CB\u09AE\u09BE\u09B0 \u09A6\u09BE\u09B0\u09C1\u09A3 \u09B2\u09BE\u0997\u09C7?" },
  { id: "t_fri_10", type: "truth", category: "friends", text: "\u09B0\u09C7\u09B8\u09CD\u099F\u09C1\u09B0\u09C7\u09A8\u09CD\u099F\u09C7 \u09AC\u09BF\u09B2 \u09A6\u09C7\u0993\u09AF\u09BC\u09BE\u09B0 \u09B8\u09AE\u09AF\u09BC \u09A4\u09C1\u09AE\u09BF \u09B8\u09A4\u09CD\u09AF\u09BF\u0987 \u0995\u09C0 \u09AD\u09BE\u09AC\u09CB?" },
  { id: "t_fri_11", type: "truth", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u09AA\u09CD\u09B0\u09A5\u09AE \u09A6\u09BF\u09A8 \u0995\u09BE\u0995\u09C7 \u09A6\u09C7\u0996\u09C7 \u0995\u09C0 \u09A7\u09BE\u09B0\u09A3\u09BE \u09B9\u09AF\u09BC\u09C7\u099B\u09BF\u09B2, \u0986\u09B0 \u098F\u0996\u09A8 \u09B8\u09C7\u099F\u09BE \u0995\u09A4\u099F\u09BE \u09AC\u09A6\u09B2\u09C7\u099B\u09C7?" },
  { id: "t_fri_12", type: "truth", category: "friends", text: '\u0995\u0996\u09A8\u09CB \u0995\u09BF \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AA\u09CD\u09B2\u09CD\u09AF\u09BE\u09A8 \u098F\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 "\u0998\u09C1\u09AE\u09BF\u09AF\u09BC\u09C7 \u09AA\u09A1\u09BC\u09C7\u099B\u09BF\u09B2\u09BE\u09AE" \u09AC\u09B2\u09C7 \u09AC\u09BE\u09B9\u09BE\u09A8\u09BE \u09A6\u09BF\u09AF\u09BC\u09C7\u099B?' },
  { id: "t_fri_13", type: "truth", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u0997\u09B8\u09BF\u09AA \u099C\u09BE\u09A8\u09C7 \u09AC\u09B2\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AE\u09A8\u09C7 \u09B9\u09AF\u09BC?" },
  { id: "t_fri_14", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u0998\u09C1\u09B0\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AC\u09BE\u099C\u09C7 \u0995\u09CB\u09A8 \u09B8\u09BF\u09A6\u09CD\u09A7\u09BE\u09A8\u09CD\u09A4 \u09A8\u09BF\u09AF\u09BC\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fri_15", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AB\u09CB\u09A8\u09C7\u09B0 \u0997\u09CD\u09AF\u09BE\u09B2\u09BE\u09B0\u09BF \u09A6\u09C7\u0996\u09A4\u09C7 \u09AA\u09BE\u09B0\u09B2\u09C7 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC\u09BE\u09B0 \u0986\u0997\u09C7 \u09A6\u09C7\u0996\u09A4\u09C7?" },
  { id: "t_fri_16", type: "truth", category: "friends", text: '\u0997\u09CD\u09B0\u09C1\u09AA \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09AE\u09C7\u09B8\u09C7\u099C "Seen" \u0995\u09B0\u09C7 \u09B0\u09BF\u09AA\u09CD\u09B2\u09BE\u0987 \u09A8\u09BE \u09A6\u09C7\u0993\u09AF\u09BC\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09A1\u09BC \u0995\u09BE\u09B0\u09A3 \u0995\u09C0 \u09B9\u09AF\u09BC?' },
  { id: "t_fri_17", type: "truth", category: "friends", text: "\u098F\u0987 \u09B0\u09C1\u09AE\u09C7 \u0995\u09BE\u09B0 \u09B0\u09BE\u09A8\u09CD\u09A8\u09BE \u09AC\u09BE \u099A\u09BE \u0996\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u0987\u099A\u09CD\u099B\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF?" },
  { id: "t_fri_18", type: "truth", category: "friends", text: "\u09A4\u09C1\u09AE\u09BF \u0995\u0996\u09A8\u09CB \u0995\u09BE\u09B0\u09CB \u0993\u09AA\u09B0 \u0995\u09CD\u09B0\u09BE\u09B6 \u0996\u09C7\u09AF\u09BC\u09C7\u099B \u09AF\u09BE \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u0995\u09C7\u0989 \u099C\u09BE\u09A8\u09C7 \u09A8\u09BE?" },
  { id: "t_fri_19", type: "truth", category: "friends", text: "\u0986\u09AE\u09BE\u09A6\u09C7\u09B0 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09BE\u09B0 \u0993\u09AA\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u09B8\u09BF\u09A8\u09C7\u09AE\u09BE \u09AC\u09BE\u09A8\u09BE\u09A8\u09CB \u09AF\u09BE\u09AF\u09BC?" },
  { id: "t_fri_20", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09B8\u09BE\u09A5\u09C7 \u0995\u0996\u09A8\u09CB\u0987 \u098F\u0995\u09B8\u09BE\u09A5\u09C7 \u09B0\u09CB\u09A1 \u099F\u09CD\u09B0\u09BF\u09AA\u09C7 \u0997\u09C7\u09B2\u09C7 \u09B6\u09BE\u09A8\u09CD\u09A4\u09BF \u09A5\u09BE\u0995\u09AC\u09C7 \u09A8\u09BE?" },
  { id: "t_fri_21", type: "truth", category: "friends", text: "\u09B0\u09BE\u09A4 \u09E9\u099F\u09BE\u09AF\u09BC \u09AC\u09BF\u09AA\u09A6\u09C7 \u09AA\u09A1\u09BC\u09B2\u09C7 \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u0995\u09BE\u0995\u09C7 \u09B8\u09AC\u09BE\u09B0 \u0986\u0997\u09C7 \u0995\u09B2 \u09A6\u09C7\u09AC\u09C7?" },
  { id: "t_fri_22", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09A6\u09C7\u0993\u09AF\u09BC\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u09AC\u09BE \u09B9\u09BE\u09B8\u09CD\u09AF\u0995\u09B0 \u0989\u09AA\u09B9\u09BE\u09B0 \u0995\u09CB\u09A8\u099F\u09BE \u099B\u09BF\u09B2?" },
  { id: "t_fri_23", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AE\u09A4\u09CB \u09A7\u09C8\u09B0\u09CD\u09AF \u09AC\u09BE \u0986\u09A4\u09CD\u09AE\u09AC\u09BF\u09B6\u09CD\u09AC\u09BE\u09B8 \u09A4\u09C1\u09AE\u09BF \u09A8\u09BF\u099C\u09C7 \u09AA\u09C7\u09A4\u09C7 \u099A\u09BE\u0993?" },
  { id: "t_fri_24", type: "truth", category: "friends", text: "\u0995\u0996\u09A8\u09CB \u0995\u09BF \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09B9\u09AF\u09BC\u09C7 \u09AE\u09BF\u09A5\u09CD\u09AF\u09BE \u09AC\u09B2\u09C7 \u09A4\u09BE\u0995\u09C7 \u09AC\u09BE\u0981\u099A\u09BF\u09AF\u09BC\u09C7\u099B? \u0998\u099F\u09A8\u09BE\u099F\u09BE \u09AC\u09B2\u09CB!" },
  { id: "t_fri_25", type: "truth", category: "friends", text: "\u09AF\u09A6\u09BF \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u098F\u0995\u099C\u09A8\u0995\u09C7 \u098F\u0995\u09A6\u09BF\u09A8\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u099C\u09C0\u09AC\u09A8 \u0985\u09A6\u09B2\u09AC\u09A6\u09B2 \u0995\u09B0\u09A4\u09C7 \u09AC\u09B2\u09BE \u09B9\u09AF\u09BC, \u0995\u09BE\u0995\u09C7 \u09AC\u09C7\u099B\u09C7 \u09A8\u09C7\u09AC\u09C7?" },
  { id: "t_fri_26", type: "truth", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AE\u09A4\u09C7 \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AD\u09BE\u09B2\u09CB \u0989\u09AA\u09A6\u09C7\u09B6 \u0995\u09C7 \u09A6\u09C7\u09AF\u09BC?" },
  { id: "t_fri_27", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AE\u099C\u09BE\u09B0 \u09A1\u09BE\u0995\u09A8\u09BE\u09AE (nickname) \u09AE\u09A8\u09C7 \u0986\u099B\u09C7?" },
  { id: "t_fri_28", type: "truth", category: "friends", text: "\u0995\u0996\u09A8\u09CB \u0995\u09BF \u09AD\u09C1\u09B2 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0985\u09A8\u09CD\u09AF \u0995\u09BE\u09B0\u09CB \u09AC\u09CD\u09AF\u09BE\u09AA\u09BE\u09B0\u09C7 \u09AE\u09C7\u09B8\u09C7\u099C \u09AA\u09BE\u09A0\u09BF\u09AF\u09BC\u09C7 \u09AB\u09C7\u09B2\u09C7\u099B?" },
  { id: "t_fri_29", type: "truth", category: "friends", text: "\u0986\u09AE\u09BE\u09A6\u09C7\u09B0 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0986\u0997\u09C7 \u09AC\u09BF\u09AF\u09BC\u09C7 \u0995\u09B0\u09AC\u09C7 \u09AC\u09B2\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AC\u09BE\u099C\u09BF?" },
  { id: "t_fri_30", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u099B\u09AC\u09BF \u09A4\u09CB\u09B2\u09BE\u09B0 \u09B8\u09AE\u09AF\u09BC \u09A4\u09CB\u09AE\u09BE\u09B0 \u0997\u09CB\u09AA\u09A8 \u0995\u09CC\u09B6\u09B2 \u0995\u09C0?" },
  { id: "t_fri_31", type: "truth", category: "friends", text: "\u0995\u09C7 \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u099F\u09BE\u0995\u09BE \u0996\u09B0\u099A \u0995\u09B0\u09C7 \u0986\u09B0 \u0995\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B9\u09BF\u09B8\u09BE\u09AC\u09BF?" },
  { id: "t_fri_32", type: "truth", category: "friends", text: "\u0995\u0996\u09A8\u09CB \u0995\u09BF \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u0996\u09BE\u09AC\u09BE\u09B0 \u09B2\u09C1\u0995\u09BF\u09AF\u09BC\u09C7 \u09B6\u09C7\u09B7 \u0995\u09B0\u09C7 \u09AB\u09C7\u09B2\u09C7\u099B?" },
  { id: "t_fri_33", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09B8\u09CD\u09AE\u09C3\u09A4\u09BF\u099F\u09BE \u09AE\u09A8\u09C7 \u09B9\u09B2\u09C7 \u09A4\u09C1\u09AE\u09BF \u0986\u099C\u0993 \u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09AE\u09BF\u09B8 \u0995\u09B0\u09CB?" },
  { id: "t_fri_34", type: "truth", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u0995\u09BE\u09B0 \u0997\u09BE\u09A8\u09C7\u09B0 \u0997\u09B2\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 (\u09AC\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u0982\u0995\u09B0)?" },
  { id: "t_fri_35", type: "truth", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0\u09BE \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AE\u09CD\u09AA\u09B0\u09CD\u0995\u09C7 \u0995\u09CB\u09A8 \u09AD\u09C1\u09B2 \u09A7\u09BE\u09B0\u09A3\u09BE\u099F\u09BE \u09B0\u09BE\u0996\u09C7?" },
  { id: "t_fri_36", type: "truth", category: "friends", text: "\u09B9\u09A0\u09BE\u09CE \u09E7 \u0995\u09CB\u099F\u09BF \u099F\u09BE\u0995\u09BE \u09AA\u09C7\u09B2\u09C7 \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u0995\u09C0 \u099F\u09CD\u09B0\u09BF\u099F \u09A6\u09C7\u09AC\u09C7?" },
  { id: "t_fri_37", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09B8\u09BE\u09A5\u09C7 \u099D\u0997\u09A1\u09BC\u09BE \u09B9\u09AF\u09BC\u09C7\u0993 \u09E8 \u0998\u09A3\u09CD\u099F\u09BE\u09AF\u09BC \u09B8\u09AC \u09AD\u09C1\u09B2\u09C7 \u0997\u09C7\u099B?" },
  { id: "t_fri_38", type: "truth", category: "friends", text: "\u0997\u09CD\u09B0\u09C1\u09AA \u0986\u09A1\u09CD\u09A1\u09BE\u09AF\u09BC \u0995\u09CB\u09A8 \u099F\u09AA\u09BF\u0995 \u0989\u09A0\u09B2\u09C7\u0987 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u098F\u0995\u09CD\u09B8\u09BE\u0987\u099F\u09C7\u09A1 \u09B9\u09AF\u09BC\u09C7 \u09AF\u09BE\u0993?" },
  { id: "t_fri_39", type: "truth", category: "friends", text: "\u098F\u0987 \u09B0\u09C1\u09AE\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AD\u09BE\u09B2\u09CB \u09AB\u099F\u09CB\u0997\u09CD\u09B0\u09BE\u09AB\u09BE\u09B0 \u0995\u09C7?" },
  { id: "t_fri_40", type: "truth", category: "friends", text: "\u09A4\u09C1\u09AE\u09BF \u0995\u0996\u09A8\u09CB \u0995\u09BF \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AC\u09BE\u09B0\u09CD\u09A5\u09A1\u09C7 \u09AD\u09C1\u09B2\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09AA\u09B0\u09C7 \u09A8\u09BE\u099F\u0995 \u0995\u09B0\u09C7\u099B?" },
  { id: "t_fri_41", type: "truth", category: "friends", text: "\u0995\u09CB\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AE\u09C7\u09B8\u09C7\u099C \u098F\u09B2\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AE\u09C1\u0996\u09C7 \u0985\u099F\u09CB\u09AE\u09C7\u099F\u09BF\u0995 \u09B9\u09BE\u09B8\u09BF \u099A\u09B2\u09C7 \u0986\u09B8\u09C7?" },
  { id: "t_fri_42", type: "truth", category: "friends", text: "\u098F\u0995\u09B8\u09BE\u09A5\u09C7 \u0995\u09CB\u09A8\u09CB \u09B9\u09B0\u09B0 \u09AE\u09C1\u09AD\u09BF \u09A6\u09C7\u0996\u09B2\u09C7 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09C7 \u09B8\u09AC\u09BE\u09B0 \u0986\u0997\u09C7 \u099A\u09BF\u09CE\u0995\u09BE\u09B0 \u0995\u09B0\u09AC\u09C7?" },
  { id: "t_fri_43", type: "truth", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09A6\u09C0\u09B0\u09CD\u0998 \u09AB\u09CB\u09A8\u09BE\u09B2\u09BE\u09AA \u0995\u09A4 \u0998\u09A3\u09CD\u099F\u09BE\u09B0 \u099B\u09BF\u09B2?" },
  { id: "t_fri_44", type: "truth", category: "friends", text: '\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u0995\u09BE\u09B0 \u0995\u09BE\u099B\u09C7 \u09A4\u09C1\u09AE\u09BF \u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u099B\u09CB\u099F\u09CD\u099F "\u09B8\u09B0\u09BF" \u09AC\u09BE "\u09A5\u09CD\u09AF\u09BE\u0982\u0995 \u0987\u0989" \u09AC\u09B2\u09CB\u09A8\u09BF?' },
  // ================= FRIENDS - Dare (43) =================
  { id: "d_fri_1", type: "dare", category: "friends", text: "\u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u098F\u0995\u099C\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u099C\u09A8\u09CD\u09AF \u09A6\u09BE\u09B0\u09C1\u09A3 \u098F\u0995\u099F\u09BE \u09AA\u09CD\u09B0\u09B6\u0982\u09B8\u09BE\u09AE\u09C2\u09B2\u0995 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AE\u09C7\u09B8\u09C7\u099C \u09AC\u09BE \u09B2\u09BE\u0987\u09A8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_2", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09BE\u09B6\u09C7 \u09AC\u09BE \u09B8\u09BE\u09AE\u09A8\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09AE\u099C\u09BE\u09B0 \u099C\u09BF\u09A8\u09BF\u09B8\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fri_3", type: "dare", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09B8\u09AC\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u0986\u09B2\u09BE\u09A6\u09BE \u098F\u0995\u099F\u09BE \u09B8\u09C1\u09AA\u09BE\u09B0\u09B9\u09BF\u09B0\u09CB \u09A8\u09BF\u0995\u09A8\u09C7\u09AE \u09A6\u09BF\u09AF\u09BC\u09C7 \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B2\u09C7\u0996\u09CB \u09AC\u09BE \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_4", type: "dare", category: "friends", text: "\u09A8\u09BF\u099C\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u0997\u09BE\u09A8\u09C7\u09B0 \u09E8 \u09B2\u09BE\u0987\u09A8 \u0997\u09C7\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_5", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BE \u09AE\u099C\u09BE\u09B0 \u09AA\u09CB\u099C\u09C7 \u09B9\u09BE\u09A4 \u09AC\u09BE \u09A5\u09BE\u09AE\u09CD\u09AC\u09B8-\u0986\u09AA\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_6", type: "dare", category: "friends", text: "\u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7 \u09AC\u09B2\u09CB \u2014 \u0995\u09C7\u09A8 \u09A4\u09C1\u09AE\u09BF \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B8\u09C7\u09B0\u09BE \u09AA\u09CD\u09B2\u09C7\u09AF\u09BC\u09BE\u09B0!" },
  { id: "d_fri_7", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BE \u09AE\u099C\u09BE\u09B0 \u099C\u09BF\u09AD-\u099C\u09A1\u09BC\u09BE\u09A8\u09CB (tongue twister) \u0995\u09A5\u09BE \u09A6\u09CD\u09B0\u09C1\u09A4 \u09E9 \u09AC\u09BE\u09B0 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_8", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u099A\u09BE/\u0995\u09AB\u09BF/\u09AA\u09BE\u09A8\u09BF\u09B0 \u0997\u09CD\u09B2\u09BE\u09B8 \u09AC\u09BE \u09AE\u0997\u09C7\u09B0 \u098F\u0995\u099F\u09BE \u09B8\u09CD\u099F\u09BE\u0987\u09B2\u09BF\u09B6 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_9", type: "dare", category: "friends", text: "\u098F\u0996\u09A8 \u09AF\u09C7 \u09AC\u09A8\u09CD\u09A7\u09C1 \u09B8\u09AC\u09BE\u09B0 \u0989\u09AA\u09B0\u09C7 \u09B8\u09CD\u0995\u09CB\u09B0 \u0995\u09B0\u09C7\u099B\u09C7, \u09A4\u09BE\u09B0 \u09A8\u09BE\u09AE\u09C7 \u098F\u0995\u099F\u09BF \u09AE\u099C\u09BE\u09B0 \u099F\u09BF\u09AD\u09BF \u09A8\u09BF\u0989\u099C \u09B0\u09BF\u09AA\u09CB\u09B0\u09CD\u099F \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_10", type: "dare", category: "friends", text: "\u09A6\u09C1\u0987 \u09B9\u09BE\u09A4 \u09A4\u09C1\u09B2\u09C7 \u09E7\u09E6 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u09B8\u09CD\u099F\u09CD\u09AF\u09BE\u099A\u09C1 \u09B9\u09AF\u09BC\u09C7 \u09A5\u09BE\u0995\u09CB, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB \u09AC\u09BE \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_11", type: "dare", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099C\u09A8\u09C7\u09B0 \u0995\u09A5\u09BE \u09AC\u09B2\u09BE\u09B0 \u09B8\u09CD\u099F\u09BE\u0987\u09B2 \u09A8\u0995\u09B2 \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_12", type: "dare", category: "friends", text: "\u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B6\u09C1\u09A7\u09C1 \u0987\u09AE\u09CB\u099C\u09BF \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u0986\u099C\u0995\u09C7\u09B0 \u09AA\u09C1\u09B0\u09CB \u09A6\u09BF\u09A8\u099F\u09BE \u09AC\u09B0\u09CD\u09A3\u09A8\u09BE \u0995\u09B0\u09CB!" },
  { id: "d_fri_13", type: "dare", category: "friends", text: '\u0986\u0997\u09BE\u09AE\u09C0 \u09E7 \u09AE\u09BF\u09A8\u09BF\u099F \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09AA\u09CD\u09B0\u09A4\u09BF\u099F\u09BE \u0995\u09A5\u09BE\u09B0 \u09B6\u09C7\u09B7\u09C7 "\u09AC\u09B8" \u09AC\u09BE "\u09B8\u09CD\u09AF\u09BE\u09B0" \u09AF\u09CB\u0997 \u0995\u09B0\u09C7 \u0995\u09A5\u09BE \u09AC\u09B2\u09CB!' },
  { id: "d_fri_14", type: "dare", category: "friends", text: "\u09AC\u09A8\u09CD\u09A7\u09C1\u09A6\u09C7\u09B0 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09E8 \u09B2\u09BE\u0987\u09A8\u09C7\u09B0 \u098F\u0995\u099F\u09BE \u09A4\u09BE\u09CE\u0995\u09CD\u09B7\u09A3\u09BF\u0995 \u0995\u09AC\u09BF\u09A4\u09BE \u09AC\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_15", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09A1\u09C7\u09B8\u09CD\u0995 \u09AC\u09BE \u099F\u09C7\u09AC\u09BF\u09B2\u09C7\u09B0 \u098F\u0996\u09A8\u0995\u09BE\u09B0 \u0986\u09B8\u09B2 \u0985\u09AC\u09B8\u09CD\u09A5\u09BE\u09B0 \u098F\u0995\u099F\u09BE \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993 (\u09B8\u09BE\u099C\u09BE\u09A8\u09CB \u09AF\u09BE\u09AC\u09C7 \u09A8\u09BE!)\u0964" },
  { id: "d_fri_16", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BF \u0995\u09CD\u09B0\u09BF\u0995\u09C7\u099F \u0995\u09AE\u09C7\u09A8\u09CD\u099F\u09C7\u099F\u09B0\u09C7\u09B0 \u09AE\u09A4\u09CB \u0995\u09B0\u09C7 \u0986\u09AE\u09BE\u09A6\u09C7\u09B0 \u098F\u0987 \u0997\u09C7\u09AE\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE\u09AD\u09BE\u09B7\u09CD\u09AF \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fri_17", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AB\u09CB\u09A8\u09C7 \u098F\u0996\u09A8 \u0995\u09A4 \u09AA\u09BE\u09B0\u09CD\u09B8\u09C7\u09A8\u09CD\u099F \u099A\u09BE\u09B0\u09CD\u099C \u0986\u099B\u09C7 \u09A4\u09BE \u09A8\u09BE\u099F\u0995\u09C0\u09AF\u09BC \u0997\u09B2\u09BE\u09AF\u09BC \u09AD\u09AF\u09BC\u09C7\u09B8\u09C7 \u099C\u09BE\u09A8\u09BE\u0993\u0964" },
  { id: "d_fri_18", type: "dare", category: "friends", text: '\u09AC\u09BE\u09AE \u09B9\u09BE\u09A4 \u09A6\u09BF\u09AF\u09BC\u09C7 \u0995\u09BE\u0997\u099C\u09C7 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09B8\u09AC\u09BE\u09B0 \u09A8\u09BE\u09AE \u09AC\u09BE "Hello Friends" \u09B2\u09BF\u0996\u09C7 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993!' },
  { id: "d_fri_19", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u098F\u0995 \u09AC\u09A8\u09CD\u09A7\u09C1\u0995\u09C7 \u098F\u0996\u09A8\u0987 \u098F\u0995\u099F\u09BE \u099B\u09CB\u099F\u09CD\u099F \u09AE\u099C\u09BE\u09B0 \u09AA\u09CD\u09B0\u09B6\u0982\u09B8\u09BE\u09B0 \u099F\u09C7\u0995\u09CD\u09B8\u099F \u09AA\u09BE\u09A0\u09BF\u09AF\u09BC\u09C7 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fri_20", type: "dare", category: "friends", text: "\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u09AC\u09BF\u0996\u09CD\u09AF\u09BE\u09A4 \u09B8\u09BF\u09A8\u09C7\u09AE\u09BE\u09B0 \u09A1\u09BE\u09AF\u09BC\u09B2\u0997 \u098F\u0995\u09A6\u09AE \u09B9\u09BF\u09B0\u09CB/\u09B9\u09BF\u09B0\u09CB\u0987\u09A8 \u09B8\u09CD\u099F\u09BE\u0987\u09B2\u09C7 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_21", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BE \u09B9\u09BE\u09A4\u09C7\u09B0 \u0986\u0999\u09C1\u09B2 \u09A6\u09BF\u09AF\u09BC\u09C7 \u09B9\u09BE\u09B0\u09CD\u099F \u09AC\u09BE \u09AA\u09BF\u09B8 \u09B8\u09BE\u0987\u09A8 \u09AC\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09A6\u09BE\u09B0\u09C1\u09A3 \u098F\u0995\u099F\u09BE \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_22", type: "dare", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u09AE\u09BE\u09A8\u09C1\u09B7\u099F\u09BF\u09B0 \u09A8\u09BE\u09AE\u09C7 \u09E9\u099F\u09BE \u0997\u09C1\u09A3 \u09AC\u09B2\u09CB (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09AC\u09BE \u099A\u09CD\u09AF\u09BE\u099F\u09C7)\u0964" },
  { id: "d_fri_23", type: "dare", category: "friends", text: "\u09A8\u09BF\u099C\u09C7\u09B0 \u09A8\u09BE\u09AE \u09A8\u09BE \u09A8\u09BF\u09AF\u09BC\u09C7 \u09A8\u09BF\u099C\u09C7\u0995\u09C7 \u098F\u0995\u099C\u09A8 \u09B8\u09C7\u09B2\u09BF\u09AC\u09CD\u09B0\u09BF\u099F\u09BF \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u0987\u09A8\u09CD\u099F\u09BE\u09B0\u09AD\u09BF\u0989 \u09A6\u09BE\u0993 (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7)\u0964" },
  { id: "d_fri_24", type: "dare", category: "friends", text: "\u0986\u0997\u09BE\u09AE\u09C0 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1 \u09B6\u09C7\u09B7 \u09B9\u0993\u09AF\u09BC\u09BE \u09AA\u09B0\u09CD\u09AF\u09A8\u09CD\u09A4 \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B6\u09C1\u09A7\u09C1 \u0987\u0982\u09B0\u09C7\u099C\u09BF \u0985\u09A5\u09AC\u09BE \u09B6\u09C1\u09A6\u09CD\u09A7 \u09AC\u09BE\u0982\u09B2\u09BE\u09AF\u09BC \u0995\u09A5\u09BE \u09AC\u09B2\u09CB\u0964" },
  { id: "d_fri_25", type: "dare", category: "friends", text: "\u09B0\u09C1\u09AE\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09A8\u09C0\u09B2 \u09AC\u09BE \u09B2\u09BE\u09B2 \u09B0\u0999\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u099C\u09BF\u09A8\u09BF\u09B8 \u0996\u09C1\u0981\u099C\u09C7 \u09EB \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1\u09C7 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fri_26", type: "dare", category: "friends", text: "\u099A\u09CB\u0996 \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C7 \u098F\u0995\u099F\u09BE \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u09B8\u09CD\u099F\u09BE\u09B0 \u09AC\u09BE \u09B8\u09CD\u09AE\u09BE\u0987\u09B2\u09BF \u098F\u0981\u0995\u09C7 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_27", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09BE\u09B6\u09C7 \u09A5\u09BE\u0995\u09BE \u0995\u09CB\u09A8\u09CB \u0995\u09B2\u09AE \u09AC\u09BE \u099A\u09BE\u09AE\u099A \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AE\u09BE\u0987\u0995\u09CD\u09B0\u09CB\u09AB\u09CB\u09A8 \u09B8\u09CD\u099F\u09BE\u0987\u09B2\u09C7 \u0997\u09BE\u09A8 \u0997\u09BE\u0993 (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fri_28", type: "dare", category: "friends", text: "\u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B6\u09C7\u09B7 \u09B8\u09CD\u0995\u09CB\u09B0\u09BE\u09B0\u0995\u09C7 \u0989\u09CE\u09B8\u09BE\u09B9 \u09A6\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BE \u09AE\u09CB\u099F\u09BF\u09AD\u09C7\u09B6\u09A8\u09BE\u09B2 \u09B8\u09CD\u09AA\u09BF\u099A \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fri_29", type: "dare", category: "friends", text: "\u098F\u0995 \u09AA\u09BE\u09AF\u09BC\u09C7 \u09A6\u09BE\u0981\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u09E7\u09E6 \u09AA\u09B0\u09CD\u09AF\u09A8\u09CD\u09A4 \u0997\u09C1\u09A8\u09CB (\u0985\u09A1\u09BF\u0993\u09B8\u09B9 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u09A4\u09C7 \u09AA\u09BE\u09B0\u09CB \u0985\u09A5\u09AC\u09BE Done \u099A\u09BE\u09AA\u09CB)\u0964" },
  { id: "d_fri_30", type: "dare", category: "friends", text: "\u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B8\u09AC\u09BE\u09B0 \u0989\u09A6\u09CD\u09A6\u09C7\u09B6\u09CD\u09AF\u09C7 \u098F\u0995\u099F\u09BF \u09AC\u09CD\u09B0\u09C7\u0995\u09BF\u0982 \u09A8\u09BF\u0989\u099C \u09B9\u09C7\u09A1\u09B2\u09BE\u0987\u09A8 \u09B2\u09C7\u0996\u09CB \u09AF\u09BE \u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7!" },
  { id: "d_fri_31", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BE \u09B0\u09C7\u09A1\u09BF\u0993 \u099C\u0995\u09BF\u09B0 \u09AE\u09A4\u09CB \u0997\u09B2\u09BE\u09AF\u09BC \u09B8\u09AC\u09BE\u0987\u0995\u09C7 \u09B9\u09BE\u0987 \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09AA\u09B0\u09C7\u09B0 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1 \u0998\u09CB\u09B7\u09A3\u09BE \u0995\u09B0\u09CB (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fri_32", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u099C\u09C1\u09A4\u09BE \u09AC\u09BE \u09B8\u09CD\u09AF\u09BE\u09A8\u09CD\u09A1\u09C7\u09B2\u09C7\u09B0 \u098F\u0995\u099F\u09BE \u0995\u09CD\u09B2\u09CB\u099C-\u0986\u09AA \u09AB\u09CD\u09AF\u09BE\u09B6\u09A8 \u09AB\u099F\u09CB \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_33", type: "dare", category: "friends", text: "\u09A6\u09C1\u0987 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1\u09C7 \u09AE\u09BE\u09A5\u09BE\u09AF\u09BC \u0986\u09B8\u09BE \u09E9\u099F\u09BE \u0996\u09BE\u09AC\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u098F\u0995 \u09A8\u09BF\u0983\u09B6\u09CD\u09AC\u09BE\u09B8\u09C7 \u09EB \u09AC\u09BE\u09B0 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_34", type: "dare", category: "friends", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u0995\u09C7 \u0995\u09CB\u09A8 \u09AE\u09C1\u09AD\u09BF\u09B0 \u0995\u09CD\u09AF\u09BE\u09B0\u09C7\u0995\u09CD\u099F\u09BE\u09B0 \u09B9\u09AC\u09C7 \u09A4\u09BE \u09E9 \u099C\u09A8\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B2\u09C7\u0996\u09CB!" },
  { id: "d_fri_35", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u0998\u09A1\u09BC\u09BF\u09B0 \u09AC\u09BE \u09AB\u09CB\u09A8\u09C7\u09B0 \u09B8\u09AE\u09AF\u09BC \u09A6\u09C7\u0996\u09BF\u09AF\u09BC\u09C7 \u09AC\u09B2\u09CB \u098F\u0996\u09A8 \u099A\u09BE \u0996\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u09B8\u09AE\u09AF\u09BC \u09B9\u09AF\u09BC\u09C7\u099B\u09C7 \u0995\u09BF \u09A8\u09BE (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fri_36", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BE \u0995\u09BE\u0997\u099C\u09C7\u09B0 \u09AA\u09CD\u09B2\u09C7\u09A8 \u09AC\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09A4\u09BE\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fri_37", type: "dare", category: "friends", text: '\u0986\u0997\u09BE\u09AE\u09C0 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1\u09C7 \u09B8\u09AC\u09BE\u0987\u0995\u09C7 "\u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09A6\u09B0\u09CD\u09B6\u0995" \u09AC\u09B2\u09C7 \u09B8\u09AE\u09CD\u09AC\u09CB\u09A7\u09A8 \u0995\u09B0\u09AC\u09C7 \u2014 \u098F\u0996\u09A8 \u098F\u0995\u099F\u09BE \u09A1\u09C7\u09AE\u09CB \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fri_38", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B9\u09BE\u09A4\u09C7\u09B0 \u09AE\u09C1\u09A0\u09CB\u09AF\u09BC \u09A5\u09BE\u0995\u09BE \u09AC\u09BE \u09B8\u09BE\u09AE\u09A8\u09C7 \u09A5\u09BE\u0995\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u099B\u09CB\u099F \u099C\u09BF\u09A8\u09BF\u09B8\u09C7\u09B0 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_39", type: "dare", category: "friends", text: "\u098F\u0995\u099F\u09BF \u09AA\u09C1\u09B0\u09CB\u09A8\u09CB \u09AC\u09BE\u0982\u09B2\u09BE \u0997\u09BE\u09A8\u09C7\u09B0 \u09B8\u09C1\u09B0\u09C7 \u09B9\u09C1\u0981-\u09B9\u09C1\u0981-\u09B9\u09C1\u0981 \u0995\u09B0\u09C7 \u09B9\u09BE\u09AE\u09BF\u0982 \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993, \u09AC\u09BE\u0995\u09BF\u09B0\u09BE \u0997\u09C7\u09B8 \u0995\u09B0\u09AC\u09C7!" },
  { id: "d_fri_40", type: "dare", category: "friends", text: "\u09AA\u09BE\u0981\u099A \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u09A7\u09B0\u09C7 \u0995\u09CB\u09A8\u09CB \u0995\u09A5\u09BE \u09A8\u09BE \u09AC\u09B2\u09C7 \u09B6\u09C1\u09A7\u09C1 \u09B9\u09BE\u09A4\u09A4\u09BE\u09B2\u09BF \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fri_41", type: "dare", category: "friends", text: "\u098F\u0996\u09A8\u0987 \u09E7\u09E6 \u09AC\u09BE\u09B0 \u09A1\u09BE\u09A8-\u09AC\u09BE\u09AE \u0998\u09BE\u09A1\u09BC \u09B8\u09CD\u099F\u09CD\u09B0\u09C7\u099A \u0995\u09B0\u09C7 \u09AB\u09C1\u09B0\u09AB\u09C1\u09B0\u09C7 \u09B9\u09AF\u09BC\u09C7 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fri_42", type: "dare", category: "friends", text: "\u0997\u09CD\u09B0\u09C1\u09AA\u09C7\u09B0 \u098F\u0995\u099C\u09A8 \u09AC\u09A8\u09CD\u09A7\u09C1\u09B0 \u09AA\u09CD\u09B0\u09B6\u0982\u09B8\u09BE \u0995\u09B0\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09E9\u099F\u09BE \u098F\u0995\u09A6\u09AE \u0987\u0989\u09A8\u09BF\u0995 \u09AC\u09BF\u09B6\u09C7\u09B7\u09A3 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09CB\u0964" },
  { id: "d_fri_43", type: "dare", category: "friends", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u099B\u09BE\u09A6\u09C7\u09B0 \u09AB\u09CD\u09AF\u09BE\u09A8 \u09AC\u09BE \u09B2\u09BE\u0987\u099F\u09C7\u09B0 \u098F\u0995\u099F\u09BE \u0986\u09B0\u09CD\u099F\u09BF\u09B8\u09CD\u099F\u09BF\u0995 \u098F\u0999\u09CD\u0997\u09C7\u09B2 \u09A5\u09C7\u0995\u09C7 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  // ================= FAMILY - Truth (43) =================
  { id: "t_fam_1", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u09AC\u09BE\u09B8\u09BE\u09AF\u09BC \u0995\u09B0\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AE\u099C\u09BE\u09B0 \u09A6\u09C1\u09B7\u09CD\u099F\u09C1\u09AE\u09BF \u0995\u09C0 \u099B\u09BF\u09B2?" },
  { id: "t_fam_2", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09AF\u09BC \u0995\u09BE\u09B0 \u09B0\u09BE\u09A8\u09CD\u09A8\u09BE \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC?" },
  { id: "t_fam_3", type: "truth", category: "family", text: "\u0995\u09CB\u09A8 \u0996\u09BE\u09AC\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u09B6\u09C1\u09A8\u09B2\u09C7\u0987 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC \u0995\u09BE\u099C \u09AB\u09C7\u09B2\u09C7 \u09A6\u09CC\u09A1\u09BC\u09BE\u0993?" },
  { id: "t_fam_4", type: "truth", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u0995\u09BE\u099F\u09BE\u09A8\u09CB \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u098F\u0995\u099F\u09BE \u09A6\u09BF\u09A8 \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fam_5", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u0995\u09CB\u09A8 \u0995\u09BE\u09B0\u09CD\u099F\u09C1\u09A8 \u09AC\u09BE \u099F\u09BF\u09AD\u09BF \u09B6\u09CB \u09A8\u09BE \u09A6\u09C7\u0996\u09B2\u09C7 \u09AD\u09BE\u09A4 \u0996\u09C7\u09A4\u09C7 \u09A8\u09BE?" },
  { id: "t_fam_6", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AC\u0995\u09BE \u0996\u09C7\u09AF\u09BC\u09C7\u099B \u0995\u09CB\u09A8 \u0995\u09BE\u099C\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF?" },
  { id: "t_fam_7", type: "truth", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u0995\u09CB\u09A8 \u09B8\u09A6\u09B8\u09CD\u09AF \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09B9\u09BE\u09B8\u09BE\u09A4\u09C7 \u09AA\u09BE\u09B0\u09C7?" },
  { id: "t_fam_8", type: "truth", category: "family", text: "\u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09AA\u09BE\u09B0\u09BF\u09AC\u09BE\u09B0\u09BF\u0995 \u0989\u09CE\u09B8\u09AC \u09AC\u09BE \u099B\u09C1\u099F\u09BF\u09B0 \u09A6\u09BF\u09A8 \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fam_9", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u0997\u09CB\u09AA\u09A8 \u09AA\u09CD\u09B0\u09A4\u09BF\u09AD\u09BE \u0986\u099B\u09C7 \u09AF\u09C7\u099F\u09BE \u0985\u09A8\u09C7\u0995\u09C7\u0987 \u099C\u09BE\u09A8\u09C7 \u09A8\u09BE?" },
  { id: "t_fam_10", type: "truth", category: "family", text: "\u0986\u0997\u09BE\u09AE\u09C0 \u09E7 \u09AC\u099B\u09B0\u09C7 \u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u09AD\u09BE\u09B2\u09CB \u0985\u09AD\u09CD\u09AF\u09BE\u09B8 \u09A4\u09C1\u09AE\u09BF \u0997\u09A1\u09BC\u09C7 \u09A4\u09C1\u09B2\u09A4\u09C7 \u099A\u09BE\u0993?" },
  { id: "t_fam_11", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u0995\u09CB\u09A8 \u099C\u09BF\u09A8\u09BF\u09B8\u099F\u09BE\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AD\u09AF\u09BC \u09AA\u09C7\u09A4\u09C7?" },
  { id: "t_fam_12", type: "truth", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7 \u0995\u09BE\u09B0 \u09B8\u09CD\u09AC\u09AD\u09BE\u09AC\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09CD\u09AC\u09AD\u09BE\u09AC \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AE\u09BF\u09B2\u09C7 \u09AF\u09BE\u09AF\u09BC?" },
  { id: "t_fam_13", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09B0 \u0995\u09CB\u09A8 \u0995\u09BE\u099C\u099F\u09BE \u0995\u09B0\u09A4\u09C7 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u0986\u09B2\u09B8\u09C7\u09AE\u09BF \u0995\u09B0\u09CB?" },
  { id: "t_fam_14", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u09AC\u09A1\u09BC \u09B9\u09AF\u09BC\u09C7 \u0995\u09C0 \u09B9\u09A4\u09C7 \u099A\u09C7\u09AF\u09BC\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fam_15", type: "truth", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u0995\u09CB\u09A5\u09BE\u0993 \u0998\u09C1\u09B0\u09A4\u09C7 \u09AF\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09B8\u09CD\u09AE\u09C3\u09A4\u09BF \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fam_16", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u0995\u09CB\u09A8\u09CB \u0996\u09C7\u09B2\u09A8\u09BE \u09B9\u09BE\u09B0\u09BF\u09AF\u09BC\u09C7 \u09AC\u09BE \u09AD\u09C7\u0999\u09C7 \u0996\u09C1\u09AC \u0995\u09C7\u0981\u09A6\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fam_17", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09AF\u09BC \u09AE\u09C7\u09B9\u09AE\u09BE\u09A8 \u098F\u09B2\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE \u0995\u09BE\u099C \u0995\u09C0 \u09B9\u09AF\u09BC?" },
  { id: "t_fam_18", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u098B\u09A4\u09C1 \u0995\u09CB\u09A8\u099F\u09BE \u098F\u09AC\u0982 \u0995\u09C7\u09A8?" },
  { id: "t_fam_19", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u09AA\u09B0\u09C0\u0995\u09CD\u09B7\u09BE\u09AF\u09BC \u09AD\u09BE\u09B2\u09CB \u09B0\u09C7\u099C\u09BE\u09B2\u09CD\u099F \u0995\u09B0\u09C7 \u0995\u09C0 \u0989\u09AA\u09B9\u09BE\u09B0 \u09AA\u09C7\u09AF\u09BC\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fam_20", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09B0 \u09AB\u09CD\u09B0\u09BF\u099C \u0996\u09C1\u09B2\u09B2\u09C7 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC\u09BE\u09B0 \u0986\u0997\u09C7 \u0995\u09CB\u09A8 \u099C\u09BF\u09A8\u09BF\u09B8\u099F\u09BE \u0996\u09CB\u0981\u099C\u09CB?" },
  { id: "t_fam_21", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u099C\u09C0\u09AC\u09A8\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09B6\u09BF\u0995\u09CD\u09B7\u0995 \u09AC\u09BE \u09AE\u09C7\u09A8\u09CD\u099F\u09B0 \u0995\u09C7 \u099B\u09BF\u09B2\u09C7\u09A8?" },
  { id: "t_fam_22", type: "truth", category: "family", text: "\u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u09B0\u09BE\u09A8\u09CD\u09A8\u09BE \u09A4\u09C1\u09AE\u09BF \u09A8\u09BF\u099C\u09C7\u09B0 \u09B9\u09BE\u09A4\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AD\u09BE\u09B2\u09CB \u09AC\u09BE\u09A8\u09BE\u09A4\u09C7 \u09AA\u09BE\u09B0\u09CB?" },
  { id: "t_fam_23", type: "truth", category: "family", text: "\u09AC\u09C3\u09B7\u09CD\u099F\u09BF\u09B0 \u09A6\u09BF\u09A8\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u0995\u09BE\u099C \u09AC\u09BE \u0996\u09BE\u09AC\u09BE\u09B0 \u0995\u09C0?" },
  { id: "t_fam_24", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u099F\u09BF\u09AD\u09BF \u09A6\u09C7\u0996\u09BE\u09B0 \u09B8\u09AE\u09AF\u09BC \u09B0\u09BF\u09AE\u09CB\u099F \u09A8\u09BF\u09AF\u09BC\u09C7 \u0995\u09BE\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u099D\u0997\u09A1\u09BC\u09BE \u09B9\u09A4\u09CB?" },
  { id: "t_fam_25", type: "truth", category: "family", text: "\u0995\u09CB\u09A8 \u09A6\u09C7\u09B6\u09C7\u09B0 \u0996\u09BE\u09AC\u09BE\u09B0 \u09AC\u09BE \u09B8\u0982\u09B8\u09CD\u0995\u09C3\u09A4\u09BF \u0998\u09C1\u09B0\u09C7 \u09A6\u09C7\u0996\u09BE\u09B0 \u0996\u09C1\u09AC \u0987\u099A\u09CD\u099B\u09BE \u0986\u099B\u09C7?" },
  { id: "t_fam_26", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09B0 \u0995\u09CB\u09A8\u09CB \u09B8\u09A6\u09B8\u09CD\u09AF\u09C7\u09B0 \u09A6\u09C7\u0993\u09AF\u09BC\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AE\u09C2\u09B2\u09CD\u09AF\u09AC\u09BE\u09A8 \u0989\u09AA\u09A6\u09C7\u09B6 \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fam_27", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u09B8\u09CD\u0995\u09C1\u09B2\u09C7\u09B0 \u0995\u09CB\u09A8 \u09A6\u09BF\u09A8\u099F\u09BE\u09B0 \u0995\u09A5\u09BE \u098F\u0996\u09A8\u09CB \u09AE\u09A8\u09C7 \u09AA\u09A1\u09BC\u09C7?" },
  { id: "t_fam_28", type: "truth", category: "family", text: "\u09B8\u0995\u09BE\u09B2\u09C7 \u0998\u09C1\u09AE \u09A5\u09C7\u0995\u09C7 \u0993\u09A0\u09BE\u09B0 \u09AA\u09B0 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE \u0995\u09BE\u099C \u0995\u09C0 \u09B9\u09AF\u09BC?" },
  { id: "t_fam_29", type: "truth", category: "family", text: "\u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u09AC\u0987 \u09AC\u09BE \u09B8\u09BF\u09A8\u09C7\u09AE\u09BE \u09AF\u09BE \u09A4\u09C1\u09AE\u09BF \u09AC\u09BE\u09B0\u09AC\u09BE\u09B0 \u09A6\u09C7\u0996\u09A4\u09C7 \u09AA\u09BE\u09B0\u09CB?" },
  { id: "t_fam_30", type: "truth", category: "family", text: "\u099B\u09C1\u099F\u09BF\u09B0 \u09A6\u09BF\u09A8\u09C7 \u0995\u09CB\u09A8\u09CB \u0995\u09BE\u099C \u09A8\u09BE \u09A5\u09BE\u0995\u09B2\u09C7 \u09A4\u09C1\u09AE\u09BF \u09AA\u09C1\u09B0\u09CB \u09A6\u09BF\u09A8 \u0995\u09C0\u09AD\u09BE\u09AC\u09C7 \u0995\u09BE\u099F\u09BE\u0993?" },
  { id: "t_fam_31", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09AF\u09BC \u09B8\u09AC\u09BE\u09B0 \u0986\u0997\u09C7 \u0998\u09C1\u09AE \u09A5\u09C7\u0995\u09C7 \u0995\u09C7 \u0993\u09A0\u09C7 \u0986\u09B0 \u09B8\u09AC\u09BE\u09B0 \u09AA\u09B0\u09C7 \u0995\u09C7?" },
  { id: "t_fam_32", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE \u09B9\u09BE\u09A4\u0996\u09B0\u099A \u09AC\u09BE \u09AA\u09CD\u09B0\u09A5\u09AE \u0989\u09AA\u09BE\u09B0\u09CD\u099C\u09A8 \u09A6\u09BF\u09AF\u09BC\u09C7 \u0995\u09C0 \u0995\u09BF\u09A8\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fam_33", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09B0 \u0995\u09CB\u09A8 \u0997\u09BE\u09A8 \u09B6\u09C1\u09A8\u09B2\u09C7 \u098F\u0996\u09A8\u09CB \u09AE\u09A8 \u09AD\u09BE\u09B2\u09CB \u09B9\u09AF\u09BC\u09C7 \u09AF\u09BE\u09AF\u09BC?" },
  { id: "t_fam_34", type: "truth", category: "family", text: "\u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u09AB\u09B2\u09C7\u09B0 \u09A8\u09BE\u09AE \u0995\u09C0 \u2014 \u0986\u09AE, \u0995\u09BE\u0981\u09A0\u09BE\u09B2, \u09B2\u09BF\u099A\u09C1 \u09A8\u09BE\u0995\u09BF \u0985\u09A8\u09CD\u09AF \u0995\u09BF\u099B\u09C1?" },
  { id: "t_fam_35", type: "truth", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u0995\u09BE\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09A4\u09C1\u09AE\u09BF \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u0986\u09A1\u09CD\u09A1\u09BE \u09A6\u09BE\u0993?" },
  { id: "t_fam_36", type: "truth", category: "family", text: "\u09AC\u09BE\u09B8\u09BE\u09AF\u09BC \u0995\u0996\u09A8\u09CB \u09B0\u09BE\u09A8\u09CD\u09A8\u09BE \u0995\u09B0\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u0995\u09CB\u09A8\u09CB \u09AE\u099C\u09BE\u09B0 \u0985\u0998\u099F\u09A8 \u0998\u099F\u09C7\u099B\u09C7?" },
  { id: "t_fam_37", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AE\u09A4\u09C7 \u09B8\u09C1\u0996\u09C0 \u09A5\u09BE\u0995\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B8\u09B9\u099C \u0989\u09AA\u09BE\u09AF\u09BC \u0995\u09C0?" },
  { id: "t_fam_38", type: "truth", category: "family", text: "\u09AA\u09BE\u09B9\u09BE\u09A1\u09BC \u09A8\u09BE\u0995\u09BF \u09B8\u09AE\u09C1\u09A6\u09CD\u09B0 \u2014 \u0995\u09CB\u09A8\u099F\u09BE \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AC\u09C7\u09B6\u09BF \u09AA\u099B\u09A8\u09CD\u09A6 \u098F\u09AC\u0982 \u0995\u09C7\u09A8?" },
  { id: "t_fam_39", type: "truth", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09AF\u09BC \u0995\u09CB\u09A8 \u0997\u09B2\u09CD\u09AA \u09AC\u09BE \u09B0\u09C2\u09AA\u0995\u09A5\u09BE \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u099B\u09BF\u09B2?" },
  { id: "t_fam_40", type: "truth", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09A8\u09BE\u09AE\u09C7\u09B0 \u0985\u09B0\u09CD\u09A5 \u0995\u09C0 \u098F\u09AC\u0982 \u09A8\u09BE\u09AE\u099F\u09BE \u0995\u09C7 \u09B0\u09C7\u0996\u09C7\u099B\u09BF\u09B2\u09C7\u09A8?" },
  { id: "t_fam_41", type: "truth", category: "family", text: "\u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u099B\u09CB\u099F \u099C\u09BF\u09A8\u09BF\u09B8 \u09A4\u09CB\u09AE\u09BE\u0995\u09C7 \u09AE\u09C1\u09B9\u09C2\u09B0\u09CD\u09A4\u09C7\u0987 \u0986\u09A8\u09A8\u09CD\u09A6 \u09A6\u09C7\u09AF\u09BC?" },
  { id: "t_fam_42", type: "truth", category: "family", text: "\u0986\u0997\u09C7\u09B0 \u09AC\u099B\u09B0\u09C7\u09B0 \u0995\u09CB\u09A8 \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u0985\u09B0\u09CD\u099C\u09A8\u099F\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u09A4\u09C1\u09AE\u09BF \u0997\u09B0\u09CD\u09AC\u09BF\u09A4?" },
  { id: "t_fam_43", type: "truth", category: "family", text: "\u09AD\u09AC\u09BF\u09B7\u09CD\u09AF\u09A4\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u09B8\u09CD\u09AC\u09AA\u09CD\u09A8\u09C7\u09B0 \u09AC\u09BE\u09A1\u09BC\u09BF\u099F\u09BE \u09A6\u09C7\u0996\u09A4\u09C7 \u0995\u09C7\u09AE\u09A8 \u09B9\u09AC\u09C7?" },
  // ================= FAMILY - Dare (43) =================
  { id: "d_fam_1", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B0\u09C1\u09AE\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09B0\u09BF\u09B7\u09CD\u0995\u09BE\u09B0 \u0995\u09CB\u09A3\u09BE\u099F\u09BE\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fam_2", type: "dare", category: "family", text: '\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09B0 \u09AE\u09A4\u09CB \u09AE\u09BF\u09B7\u09CD\u099F\u09BF \u0997\u09B2\u09BE\u09AF\u09BC "\u0986\u09AE\u09BE\u09B0 \u0996\u09C1\u09AC \u0995\u09CD\u09B7\u09C1\u09A7\u09BE \u09B2\u09C7\u0997\u09C7\u099B\u09C7" \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fam_3", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u0996\u09BE\u09AC\u09BE\u09B0 \u09AC\u09BE \u09B8\u09CD\u09A8\u09CD\u09AF\u09BE\u0995\u09B8 \u09B9\u09BE\u09A4\u09C7 \u09A5\u09BE\u0995\u09B2\u09C7 \u09B8\u09C7\u099F\u09BE\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993 (\u09A8\u09BE \u09A5\u09BE\u0995\u09B2\u09C7 Done \u099A\u09BE\u09AA\u09CB)\u0964" },
  { id: "d_fam_4", type: "dare", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099C\u09A8\u0995\u09C7 \u09A7\u09A8\u09CD\u09AF\u09AC\u09BE\u09A6 \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u098F\u0995\u099F\u09BE \u09AD\u09AF\u09BC\u09C7\u09B8 \u09B2\u09BE\u0987\u09A8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_5", type: "dare", category: "family", text: "\u098F\u0995 \u0997\u09CD\u09B2\u09BE\u09B8 \u09AA\u09BE\u09A8\u09BF \u0996\u09C7\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BE \u09AB\u09BF\u099F\u09A8\u09C7\u09B8 \u09B0\u09BF\u09AD\u09BF\u0989 \u09A6\u09BF\u09AF\u09BC\u09C7 Done \u099A\u09BE\u09AA\u09CB \u09AC\u09BE \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_6", type: "dare", category: "family", text: "\u09A6\u09BE\u0981\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u09E7\u09E6 \u09AC\u09BE\u09B0 \u09B9\u09BE\u09B2\u0995\u09BE \u09B8\u09CD\u099F\u09CD\u09B0\u09C7\u099A \u09AC\u09BE \u099C\u09BE\u09AE\u09CD\u09AA\u09BF\u0982 \u099C\u09CD\u09AF\u09BE\u0995 \u0995\u09B0\u09CB, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fam_7", type: "dare", category: "family", text: "\u098F\u0995\u099F\u09BF \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u09AA\u09CD\u09B0\u09AC\u099A\u09A8 \u09AC\u09BE \u099B\u09A1\u09BC\u09BE \u09A8\u09BE\u099F\u0995\u09C0\u09AF\u09BC \u0997\u09B2\u09BE\u09AF\u09BC \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_8", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B9\u09BE\u09A4\u09C7\u09B0 \u0995\u09BE\u099B\u09C7 \u09A5\u09BE\u0995\u09BE \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09E9\u099F\u09BF \u09B0\u0999\u09BF\u09A8 \u099C\u09BF\u09A8\u09BF\u09B8 \u098F\u0995\u09B8\u09BE\u09A5\u09C7 \u09B8\u09BE\u099C\u09BF\u09AF\u09BC\u09C7 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_9", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u098F\u0995\u099F\u09BF \u099B\u09AC\u09BF\u09B0 \u09AC\u09BE \u09AC\u0987\u09AF\u09BC\u09C7\u09B0 \u09AE\u09B2\u09BE\u099F\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_10", type: "dare", category: "family", text: "\u099C\u09BE\u09A8\u09BE\u09B2\u09BE \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AC\u09BE\u0987\u09B0\u09C7\u09B0 \u0986\u0995\u09BE\u09B6 \u09AC\u09BE \u09A6\u09C3\u09B6\u09CD\u09AF\u09C7\u09B0 \u098F\u0995\u099F\u09BF \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_11", type: "dare", category: "family", text: "\u0998\u09B0\u09C7\u09B0 \u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BE \u0997\u09BE\u099B, \u09AB\u09C1\u09B2 \u09AC\u09BE \u09B8\u09AC\u09C1\u099C \u09AA\u09BE\u09A4\u09BE\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fam_12", type: "dare", category: "family", text: '\u098F\u0995\u099F\u09BF \u09AA\u09C1\u09B0\u09CB\u09A8\u09CB \u09AC\u09BE\u0982\u09B2\u09BE \u099B\u09A1\u09BC\u09BE ("\u0986\u09AF\u09BC \u0986\u09AF\u09BC \u099A\u09BE\u0981\u09A6 \u09AE\u09BE\u09AE\u09BE" \u09AC\u09BE "\u09B9\u09BE\u099F\u09CD\u099F\u09BF\u09AE\u09BE \u099F\u09BF\u09AE \u099F\u09BF\u09AE") \u0997\u09C1\u09A8\u0997\u09C1\u09A8 \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fam_13", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u098F\u0996\u09A8\u0995\u09BE\u09B0 \u099A\u09BE\u09AF\u09BC\u09C7\u09B0/\u0995\u09AB\u09BF\u09B0 \u0995\u09BE\u09AA \u0985\u09A5\u09AC\u09BE \u09AA\u09BE\u09A8\u09BF\u09B0 \u09AC\u09CB\u09A4\u09B2\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_14", type: "dare", category: "family", text: "\u099F\u09C7\u09AC\u09BF\u09B2\u09C7\u09B0 \u09AC\u09BE \u09AC\u09BF\u099B\u09BE\u09A8\u09BE\u09B0 \u0993\u09AA\u09B0\u09C7\u09B0 \u09E8\u099F\u09BF \u098F\u09B2\u09CB\u09AE\u09C7\u09B2\u09CB \u099C\u09BF\u09A8\u09BF\u09B8 \u098F\u0996\u09A8\u0987 \u0997\u09C1\u099B\u09BF\u09AF\u09BC\u09C7 Done \u099A\u09BE\u09AA\u09CB!" },
  { id: "d_fam_15", type: "dare", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u09B8\u09AC\u09BE\u0987\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09E8 \u09B2\u09BE\u0987\u09A8\u09C7\u09B0 \u098F\u0995\u099F\u09BE \u09AE\u09BF\u09B7\u09CD\u099F\u09BF \u09B6\u09C1\u09AD\u09C7\u099A\u09CD\u099B\u09BE \u09AE\u09C7\u09B8\u09C7\u099C \u09AD\u09AF\u09BC\u09C7\u09B8\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_16", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09B0\u0999\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u099C\u09BF\u09A8\u09BF\u09B8\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_17", type: "dare", category: "family", text: "\u09AC\u09B8\u09BE\u09AF\u09BC \u09A5\u09BE\u0995\u09BE \u0985\u09AC\u09B8\u09CD\u09A5\u09BE\u09AF\u09BC \u09B8\u09CB\u099C\u09BE \u09B9\u09AF\u09BC\u09C7 \u09E7\u09E6 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u0997\u09AD\u09C0\u09B0 \u09B6\u09CD\u09AC\u09BE\u09B8-\u09AA\u09CD\u09B0\u09B6\u09CD\u09AC\u09BE\u09B8 \u09A8\u09BE\u0993, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fam_18", type: "dare", category: "family", text: '\u098F\u0995\u099F\u09BE \u09B8\u09BE\u09A6\u09BE \u0995\u09BE\u0997\u099C\u09C7 \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u0995\u09B0\u09C7 "Smile!" \u09B2\u09BF\u0996\u09C7 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fam_19", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09B0\u09BE\u09A8\u09CD\u09A8\u09BE\u09B0 \u09B0\u09C7\u09B8\u09BF\u09AA\u09BF \u09E9\u099F\u09BF \u09B8\u09B9\u099C \u09A7\u09BE\u09AA\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7 \u09AC\u09B2\u09CB\u0964" },
  { id: "d_fam_20", type: "dare", category: "family", text: "\u0986\u09B6\u09C7\u09AA\u09BE\u09B6\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09A8\u09B0\u09AE \u099C\u09BF\u09A8\u09BF\u09B8\u099F\u09BE (\u09AC\u09BE\u09B2\u09BF\u09B6/\u0995\u09AE\u09CD\u09AC\u09B2/\u0995\u09C1\u09B6\u09A8) \u09A6\u09C7\u0996\u09BF\u09AF\u09BC\u09C7 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_21", type: "dare", category: "family", text: "\u0998\u09B0\u09C7\u09B0 \u09A6\u09C7\u09AF\u09BC\u09BE\u09B2 \u0998\u09A1\u09BC\u09BF \u09AC\u09BE \u09B9\u09BE\u09A4\u0998\u09A1\u09BC\u09BF\u09B0 \u098F\u0995\u099F\u09BE \u0995\u09CD\u09B2\u09CB\u099C-\u0986\u09AA \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_22", type: "dare", category: "family", text: "\u099B\u09CB\u099F\u09A6\u09C7\u09B0 \u09AE\u09A4\u09CB \u0989\u099A\u09CD\u099B\u09CD\u09AC\u09B8\u09BF\u09A4 \u09B9\u09AF\u09BC\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u0996\u09BE\u09AC\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u09E9 \u09AC\u09BE\u09B0 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_23", type: "dare", category: "family", text: "\u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B8\u09AC\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u098F\u0995\u099F\u09BE \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u0987\u09A4\u09BF\u09AC\u09BE\u099A\u0995 \u09AC\u09BE\u09A3\u09C0 \u09AC\u09BE \u09B6\u09C1\u09AD\u0995\u09BE\u09AE\u09A8\u09BE \u09B2\u09C7\u0996\u09CB\u0964" },
  { id: "d_fam_24", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B0\u09C1\u09AE\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AA\u09C1\u09B0\u09CB\u09A8\u09CB \u09AC\u09BE \u09B8\u09CD\u09AE\u09C3\u09A4\u09BF\u09AE\u09AF\u09BC \u098F\u0995\u099F\u09BF \u099C\u09BF\u09A8\u09BF\u09B8\u09C7\u09B0 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_25", type: "dare", category: "family", text: "\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u09A6\u09C7\u09B6\u09C0\u09AF\u09BC \u09AB\u09B2\u09C7\u09B0 \u09AA\u09CD\u09B0\u09B6\u0982\u09B8\u09BE \u0995\u09B0\u09C7 \u099B\u09CB\u099F\u09CD\u099F \u098F\u0995\u099F\u09BE \u09AD\u09AF\u09BC\u09C7\u09B8 \u09B0\u09BF\u09AD\u09BF\u0989 \u09A6\u09BE\u0993!" },
  { id: "d_fam_26", type: "dare", category: "family", text: "\u09AA\u09BE\u0981\u099A\u099F\u09BF \u09AC\u09BE\u0982\u09B2\u09BE \u09AB\u09C1\u09B2\u09C7\u09B0 \u09A8\u09BE\u09AE \u098F\u0995 \u09A8\u09BF\u0983\u09B6\u09CD\u09AC\u09BE\u09B8\u09C7 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_27", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09BE\u09AF\u09BC\u09C7\u09B0 \u0995\u09BE\u099B\u09C7\u09B0 \u0995\u09BE\u09B0\u09CD\u09AA\u09C7\u099F/\u099F\u09BE\u0987\u09B2\u09B8 \u0985\u09A5\u09AC\u09BE \u09AA\u09BE\u09AA\u09CB\u09B6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09A5\u09BE\u09AE\u09CD\u09AC\u09B8-\u0986\u09AA \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_28", type: "dare", category: "family", text: "\u0986\u09AC\u09B9\u09BE\u0993\u09AF\u09BC\u09BE \u09B8\u0982\u09AC\u09BE\u09A6 \u09AA\u09BE\u09A0\u0995\u09C7\u09B0 \u09AE\u09A4\u09CB \u0986\u099C\u0995\u09C7\u09B0 \u0986\u09AC\u09B9\u09BE\u0993\u09AF\u09BC\u09BE \u09B0\u09BF\u09AA\u09CB\u09B0\u09CD\u099F \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fam_29", type: "dare", category: "family", text: "\u0995\u09BE\u0997\u099C\u09C7 \u098F\u0995\u099F\u09BF \u099B\u09CB\u099F\u09CD\u099F \u09A8\u09CC\u0995\u09BE \u09AC\u09BE \u09AB\u09C1\u09B2 \u098F\u0981\u0995\u09C7 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_30", type: "dare", category: "family", text: "\u09AA\u09BE\u0981\u099A\u099F\u09BF \u09AC\u09BE\u0982\u09B2\u09BE\u09B0 \u09A8\u09A6\u09C0\u09B0 \u09A8\u09BE\u09AE \u09A6\u09CD\u09B0\u09C1\u09A4 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_31", type: "dare", category: "family", text: "\u099A\u09CB\u0996 \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C7 \u09A6\u09C1\u0987 \u09B9\u09BE\u09A4\u09C7\u09B0 \u09A4\u09B0\u09CD\u099C\u09A8\u09C0 \u0986\u0999\u09C1\u09B2 \u098F\u0995\u09B8\u09BE\u09A5\u09C7 \u099B\u09CB\u0981\u09AF\u09BC\u09BE\u09A8\u09CB\u09B0 \u099A\u09C7\u09B7\u09CD\u099F\u09BE \u0995\u09B0\u09CB, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fam_32", type: "dare", category: "family", text: "\u09B0\u09BE\u09A8\u09CD\u09A8\u09BE\u0998\u09B0\u09C7\u09B0 \u09AC\u09BE \u09A1\u09BE\u0987\u09A8\u09BF\u0982 \u099F\u09C7\u09AC\u09BF\u09B2\u09C7\u09B0 \u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u09B8\u09C1\u09A8\u09CD\u09A6\u09B0 \u09AC\u09BE\u09B8\u09A8 \u09AC\u09BE \u099A\u09BE\u09AE\u099A\u09C7\u09B0 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_33", type: "dare", category: "family", text: "\u098F\u0987 \u0997\u09CD\u09B0\u09C1\u09AA\u09C7 \u09A5\u09BE\u0995\u09BE \u09B8\u09AC\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u098F\u0995\u099F\u09BF \u09AE\u099C\u09BE\u09B0 \u09AA\u09BE\u09B0\u09BF\u09AC\u09BE\u09B0\u09BF\u0995 \u0985\u09CD\u09AF\u09BE\u0993\u09AF\u09BC\u09BE\u09B0\u09CD\u09A1\u09C7\u09B0 \u09A8\u09BE\u09AE \u0998\u09CB\u09B7\u09A3\u09BE \u0995\u09B0\u09CB (\u099A\u09CD\u09AF\u09BE\u099F\u09C7)\u0964" },
  { id: "d_fam_34", type: "dare", category: "family", text: "\u098F\u0995\u099F\u09BF \u09B6\u09C1\u09A6\u09CD\u09A7 \u09AC\u09BE\u0982\u09B2\u09BE \u09AC\u09BE\u0995\u09CD\u09AF \u099F\u09BE\u09A8\u09BE \u09EB \u09AC\u09BE\u09B0 \u09AD\u09C1\u09B2 \u099B\u09BE\u09A1\u09BC\u09BE \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_35", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0995\u09BE\u099B\u09C7\u09B0 \u09A6\u09B0\u099C\u09BE\u09B0 \u09B9\u09CD\u09AF\u09BE\u09A8\u09CD\u09A1\u09C7\u09B2 \u09AC\u09BE \u09A4\u09BE\u09B2\u09BE\u09B0 \u098F\u0995\u099F\u09BE \u09B0\u09B9\u09B8\u09CD\u09AF\u09AE\u09AF\u09BC \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fam_36", type: "dare", category: "family", text: "\u09AC\u09AF\u09BC\u09B8\u09CD\u0995 \u09A6\u09BE\u09A6\u09C1/\u09A8\u09BE\u09A8\u09C1\u09B0 \u09AE\u09A4\u09CB \u09AE\u09BF\u09B7\u09CD\u099F\u09BF \u09B8\u09CD\u09A8\u09C7\u09B9\u09C7\u09B0 \u0997\u09B2\u09BE\u09AF\u09BC \u09B8\u09AC\u09BE\u0987\u0995\u09C7 \u0986\u09B6\u09C0\u09B0\u09CD\u09AC\u09BE\u09A6 \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_37", type: "dare", category: "family", text: "\u098F\u0995\u099F\u09BE \u09B9\u09BE\u09A4\u09C7\u09B0 \u0998\u09A1\u09BC\u09BF \u09AC\u09BE \u09AC\u09CD\u09B0\u09C7\u09B8\u09B2\u09C7\u099F/\u0986\u0982\u099F\u09BF (\u09AC\u09BE \u09B9\u09BE\u09A4\u09C7\u09B0 \u09B0\u09C7\u0996\u09BE\u09B0) \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_38", type: "dare", category: "family", text: "\u09A6\u09BE\u0981\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u09E7\u09E6 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u0997\u09CB\u09A1\u09BC\u09BE\u09B2\u09BF\u09B0 \u0993\u09AA\u09B0 \u09AD\u09B0 \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AC\u09CD\u09AF\u09BE\u09B2\u09C7\u09A8\u09CD\u09B8 \u0995\u09B0\u09C7 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fam_39", type: "dare", category: "family", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u098F\u0995\u099F\u09BF \u09B6\u09AC\u09CD\u09A6\u09C7\u09B0 \u09A8\u09BE\u09AE \u09B2\u09C7\u0996\u09CB \u098F\u09AC\u0982 \u0995\u09C7\u09A8 \u09AA\u099B\u09A8\u09CD\u09A6 \u09A4\u09BE \u09E7 \u09B2\u09BE\u0987\u09A8\u09C7 \u09AC\u09B2\u09CB\u0964" },
  { id: "d_fam_40", type: "dare", category: "family", text: "\u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09B0 \u09AA\u099B\u09A8\u09CD\u09A6\u09C7\u09B0 \u099F\u09BF\u09AD\u09BF \u0985\u09A8\u09C1\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7\u09B0 \u09A5\u09BF\u09AE \u09AE\u09BF\u0989\u099C\u09BF\u0995 \u09AE\u09C1\u0996\u09C7 \u09AC\u09BE\u099C\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_41", type: "dare", category: "family", text: "\u0995\u09BE\u0997\u099C\u09C7 \u098F\u0995\u099F\u09BF \u099B\u09CB\u099F\u09CD\u099F \u0998\u09B0 \u0993 \u09B8\u09C2\u09B0\u09CD\u09AF \u098F\u0981\u0995\u09C7 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fam_42", type: "dare", category: "family", text: "\u09AA\u09B0\u09BF\u09AC\u09BE\u09B0\u09C7\u09B0 \u098F\u0995\u099C\u09A8 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09AE\u09BE\u09A8\u09C1\u09B7\u0995\u09C7 \u09AE\u09A8\u09C7 \u0995\u09B0\u09C7 \u09A4\u09BE\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09AD\u09BE\u09B2\u09CB \u098F\u0995\u099F\u09BF \u09B8\u09CD\u09AE\u09C3\u09A4\u09BF \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09B2\u09C7\u0996\u09CB\u0964" },
  { id: "d_fam_43", type: "dare", category: "family", text: "\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u0997\u09CD\u09B2\u09BE\u09B8 \u09AC\u09BE \u09AC\u09BE\u099F\u09BF \u099A\u09BE\u09AE\u099A \u09A6\u09BF\u09AF\u09BC\u09C7 \u09B9\u09BE\u09B2\u0995\u09BE \u099F\u09C1\u0982 \u0995\u09B0\u09C7 \u098F\u0995\u099F\u09BE \u09AE\u09BF\u09B7\u09CD\u099F\u09BF \u09AE\u09BF\u0989\u099C\u09BF\u0995 \u09AC\u09BE\u099C\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  // ================= FUNNY - Truth (44) =================
  { id: "t_fun_1", type: "truth", category: "funny", text: "\u098F\u0995\u099F\u09BE \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0985\u09AD\u09CD\u09AF\u09BE\u09B8 \u09AC\u09B2\u09CB \u09AF\u09C7\u099F\u09BE \u098F\u0995\u09BE \u09A5\u09BE\u0995\u09B2\u09C7 \u09A4\u09C1\u09AE\u09BF \u09AE\u09BE\u099D\u09C7 \u09AE\u09BE\u099D\u09C7\u0987 \u0995\u09B0\u09CB!" },
  { id: "t_fun_2", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8 \u0996\u09BE\u09AC\u09BE\u09B0 \u09A6\u09C1\u099F\u09CB \u09AE\u09BF\u09B6\u09BF\u09AF\u09BC\u09C7 \u0996\u09C7\u09B2\u09C7 \u09B8\u09AC\u09BE\u0987 \u09AA\u09BE\u0997\u09B2 \u09AC\u09B2\u09AC\u09C7, \u0995\u09BF\u09A8\u09CD\u09A4\u09C1 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u099B\u09A8\u09CD\u09A6?" },
  { id: "t_fun_3", type: "truth", category: "funny", text: "\u09B8\u0995\u09BE\u09B2\u09C7 \u0985\u09CD\u09AF\u09BE\u09B2\u09BE\u09B0\u09CD\u09AE \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C7 \u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A \u0995\u09A4 \u0998\u09A3\u09CD\u099F\u09BE \u09AC\u09C7\u09B6\u09BF \u0998\u09C1\u09AE\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_4", type: "truth", category: "funny", text: "\u09AB\u09CB\u09A8 \u09B9\u09BE\u09A4\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09AB\u09CB\u09A8\u0987 \u0996\u09C1\u0981\u099C\u09C7\u099B \u2014 \u098F\u09AE\u09A8 \u0998\u099F\u09A8\u09BE \u0995\u09AF\u09BC\u09AC\u09BE\u09B0 \u0998\u099F\u09C7\u099B\u09C7?" },
  { id: "t_fun_5", type: "truth", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09A6\u09C7\u0996\u09BE \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B9\u09BE\u09B8\u09CD\u09AF\u0995\u09B0 \u09B8\u09CD\u09AC\u09AA\u09CD\u09A8 \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fun_6", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8 \u0995\u09BE\u09B0\u09CD\u099F\u09C1\u09A8 \u099A\u09B0\u09BF\u09A4\u09CD\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09CD\u09AC\u09AD\u09BE\u09AC \u09B9\u09C1\u09AC\u09B9\u09C1 \u09AE\u09BF\u09B2\u09C7 \u09AF\u09BE\u09AF\u09BC?" },
  { id: "t_fun_7", type: "truth", category: "funny", text: "\u0985\u099F\u09CB\u0995\u09B0\u09C7\u0995\u09CD\u099F\u09C7\u09B0 \u0995\u09BE\u09B0\u09A3\u09C7 \u0995\u09CB\u09A8\u09CB \u09B9\u09BE\u09B8\u09CD\u09AF\u0995\u09B0 \u09AD\u09C1\u09B2 \u09AE\u09C7\u09B8\u09C7\u099C \u09AA\u09BE\u09A0\u09BF\u09AF\u09BC\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fun_8", type: "truth", category: "funny", text: "\u09B0\u09BE\u09B8\u09CD\u09A4\u09BE\u09AF\u09BC \u09B9\u09BE\u0981\u099F\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09A8\u09BF\u099C\u09C7\u0987 \u09A8\u09BF\u099C\u09C7\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09B9\u09C7\u09B8\u09C7\u099B \u098F\u09AE\u09A8 \u0998\u099F\u09A8\u09BE \u09AC\u09B2\u09CB!" },
  { id: "t_fun_9", type: "truth", category: "funny", text: "\u098F\u0995\u099F\u09BE \u09AB\u09BE\u09B2\u09A4\u09C1 \u09AE\u09C1\u09AD\u09BF \u09AC\u09BE \u09A8\u09BE\u099F\u0995 \u09AC\u09B2\u09CB \u09AF\u09C7\u099F\u09BE \u09A4\u09C1\u09AE\u09BF \u09B2\u09C1\u0995\u09BF\u09AF\u09BC\u09C7 \u09AA\u09C1\u09B0\u09CB\u099F\u09BE \u09A6\u09C7\u0996\u09C7\u099B\u0964" },
  { id: "t_fun_10", type: "truth", category: "funny", text: "\u099A\u09B6\u09AE\u09BE, \u099A\u09BE\u09AC\u09BF \u09AC\u09BE \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u2014 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0995\u09CB\u09A8 \u099C\u09BE\u09AF\u09BC\u0997\u09BE\u09AF\u09BC \u0996\u09C1\u0981\u099C\u09C7 \u09AA\u09C7\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_11", type: "truth", category: "funny", text: "\u0986\u09AF\u09BC\u09A8\u09BE\u09B0 \u09B8\u09BE\u09AE\u09A8\u09C7 \u09A6\u09BE\u0981\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u0995\u0996\u09A8\u09CB \u0995\u09BF \u0995\u09B2\u09CD\u09AA\u09A8\u09BE\u09AF\u09BC \u0985\u09B8\u09CD\u0995\u09BE\u09B0 \u09AC\u09BE \u0987\u09A8\u09CD\u099F\u09BE\u09B0\u09AD\u09BF\u0989 \u09A6\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_12", type: "truth", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u0987\u0989\u099F\u09BF\u0989\u09AC \u09AC\u09BE \u09B0\u09BF\u09B2\u09B8 \u09AB\u09BF\u09A1\u09C7 \u098F\u0996\u09A8 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0995\u09C0 \u09A7\u09B0\u09A8\u09C7\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993 \u0986\u09B8\u09C7?" },
  { id: "t_fun_13", type: "truth", category: "funny", text: '\u0985\u09A8\u09CD\u09AF \u0995\u09C7\u0989 \u09A1\u09BE\u0995\u09C7\u09A8\u09BF, \u09A4\u09AC\u09C1\u0993 \u09AD\u09C1\u09B2 \u0995\u09B0\u09C7 "\u099C\u09BF?" \u09AC\u09B2\u09C7 \u09B9\u09BE\u09A4 \u09A4\u09C1\u09B2\u09C7\u099B \u09AC\u09BE \u0998\u09C1\u09B0\u09C7 \u09A4\u09BE\u0995\u09BF\u09AF\u09BC\u09C7\u099B?' },
  { id: "t_fun_14", type: "truth", category: "funny", text: "\u0997\u09CB\u09B8\u09B2\u09C7\u09B0 \u09B8\u09AE\u09AF\u09BC \u09AC\u09BE \u098F\u0995\u09BE \u0998\u09B0\u09C7 \u0995\u09CB\u09A8 \u0997\u09BE\u09A8\u099F\u09BE \u098F\u0995\u09A6\u09AE \u0995\u09A8\u09B8\u09BE\u09B0\u09CD\u099F \u09B8\u09CD\u099F\u09BE\u0987\u09B2\u09C7 \u0997\u09BE\u0993?" },
  { id: "t_fun_15", type: "truth", category: "funny", text: "\u099C\u09C0\u09AC\u09A8\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09AA\u09CD\u09B0\u09AF\u09BC\u09CB\u099C\u09A8\u09C0\u09AF\u09BC \u099C\u09BF\u09A8\u09BF\u09B8 \u0995\u09CB\u09A8\u099F\u09BE \u09AF\u09C7\u099F\u09BE \u09A4\u09C1\u09AE\u09BF \u09B9\u09C1\u099F \u0995\u09B0\u09C7 \u0995\u09BF\u09A8\u09C7 \u09AB\u09C7\u09B2\u09C7\u099B\u09BF\u09B2\u09C7?" },
  { id: "t_fun_16", type: "truth", category: "funny", text: '\u09B9\u09CB\u099F\u09C7\u09B2\u09C7 "Push" \u09B2\u09C7\u0996\u09BE \u09A6\u09B0\u099C\u09BE "Pull" \u0995\u09B0\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u0995\u0996\u09A8\u09CB \u09A7\u09B0\u09BE \u0996\u09C7\u09AF\u09BC\u09C7\u099B?' },
  { id: "t_fun_17", type: "truth", category: "funny", text: "\u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B9\u09BE\u09B8\u09CD\u09AF\u0995\u09B0 \u0985\u099C\u09C1\u09B9\u09BE\u09A4 \u0995\u09C0 \u09A6\u09BF\u09AF\u09BC\u09C7\u099B \u09AF\u09BE \u09AE\u09BE\u09A8\u09C1\u09B7 \u09AC\u09BF\u09B6\u09CD\u09AC\u09BE\u09B8\u0993 \u0995\u09B0\u09C7 \u09AB\u09C7\u09B2\u09C7\u099B\u09BF\u09B2?" },
  { id: "t_fun_18", type: "truth", category: "funny", text: "\u09B0\u09BE\u09A4\u09C7 \u09AB\u09CD\u09B0\u09BF\u099C \u09A5\u09C7\u0995\u09C7 \u0996\u09BE\u09AC\u09BE\u09B0 \u099A\u09C1\u09B0\u09BF \u0995\u09B0\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u0995\u0996\u09A8\u09CB \u09A7\u09B0\u09BE \u09AA\u09A1\u09BC\u09C7\u099B?" },
  { id: "t_fun_19", type: "truth", category: "funny", text: "\u09B8\u09BF\u09A8\u09C7\u09AE\u09BE\u09B0 \u0995\u09CB\u09A8 \u09AD\u09AF\u09BC\u09C7\u09B0 \u09A6\u09C3\u09B6\u09CD\u09AF \u09A6\u09C7\u0996\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09B9\u09BE\u09B8\u09BF \u09AA\u09C7\u09AF\u09BC\u09C7\u099B\u09C7?" },
  { id: "t_fun_20", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8 \u098F\u0995\u099F\u09BE \u09B6\u09AC\u09CD\u09A6 \u09AC\u09BE \u0987\u0982\u09B0\u09C7\u099C\u09BF \u09AC\u09BE\u09A8\u09BE\u09A8 \u0986\u099C\u0993 \u09AC\u09BE\u09B0\u09AC\u09BE\u09B0 \u09AD\u09C1\u09B2 \u0995\u09B0\u09CB?" },
  { id: "t_fun_21", type: "truth", category: "funny", text: "\u0998\u09B0\u09C7\u09B0 \u09B2\u09BE\u0987\u099F \u0985\u09AB \u0995\u09B0\u09C7 \u09A6\u09CC\u09A1\u09BC\u09C7 \u09AC\u09BF\u099B\u09BE\u09A8\u09BE\u09AF\u09BC \u09B2\u09BE\u09AB \u09A6\u09C7\u0993\u09AF\u09BC\u09BE\u09B0 \u0985\u09AD\u09CD\u09AF\u09BE\u09B8 \u098F\u0996\u09A8\u09CB \u0986\u099B\u09C7?" },
  { id: "t_fun_22", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8\u09CB \u09AE\u09BF\u099F\u09BF\u0982 \u09AC\u09BE \u0995\u09CD\u09B2\u09BE\u09B8\u09C7 \u0995\u09CD\u09AF\u09BE\u09AE\u09C7\u09B0\u09BE/\u09AE\u09BE\u0987\u0995 \u0985\u09A8 \u09A5\u09BE\u0995\u09BE \u0985\u09AC\u09B8\u09CD\u09A5\u09BE\u09AF\u09BC \u0995\u09CB\u09A8\u09CB \u09AE\u099C\u09BE\u09B0 \u09AD\u09C1\u09B2 \u0995\u09B0\u09C7\u099B?" },
  { id: "t_fun_23", type: "truth", category: "funny", text: "\u09B9\u09C1\u099F \u0995\u09B0\u09C7 \u098F\u09B2\u09BF\u09AF\u09BC\u09C7\u09A8\u09B0\u09BE \u09A4\u09CB\u09AE\u09BE\u0995\u09C7 \u0995\u09BF\u09A1\u09A8\u09CD\u09AF\u09BE\u09AA \u0995\u09B0\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u0997\u09C7\u09B2\u09C7 \u09AA\u09CD\u09B0\u09A5\u09AE \u0995\u09C0 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8 \u0995\u09B0\u09AC\u09C7?" },
  { id: "t_fun_24", type: "truth", category: "funny", text: "\u09B0\u09BE\u09B8\u09CD\u09A4\u09BE\u09AF\u09BC \u09B9\u09CB\u0981\u099A\u099F \u0996\u09C7\u09AF\u09BC\u09C7 \u09AA\u09A1\u09BC\u09C7 \u09AF\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u09AA\u09B0 \u0995\u09BF \u0986\u09B6\u09AA\u09BE\u09B6\u09C7 \u09A4\u09BE\u0995\u09BF\u09AF\u09BC\u09C7 \u098F\u09AE\u09A8 \u09AD\u09BE\u09AC \u0995\u09B0\u09C7\u099B \u09AF\u09C7\u09A8 \u0995\u09BF\u099B\u09C1\u0987 \u09B9\u09AF\u09BC\u09A8\u09BF?" },
  { id: "t_fun_25", type: "truth", category: "funny", text: '\u0995\u0996\u09A8\u09CB \u0995\u09BF \u0995\u09BE\u09B0\u09CB \u09A8\u09BE\u09AE \u09AD\u09C1\u09B2\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09AA\u09C1\u09B0\u09CB \u0997\u09B2\u09CD\u09AA \u099A\u09BE\u09B2\u09BF\u09AF\u09BC\u09C7 \u0997\u09C7\u099B "\u09AD\u09BE\u0987/\u0986\u09AA\u09C1" \u09AC\u09B2\u09C7?' },
  { id: "t_fun_26", type: "truth", category: "funny", text: "\u0997\u09C1\u0997\u09B2\u09C7 \u09B8\u09BE\u09B0\u09CD\u099A \u0995\u09B0\u09BE \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8\u099F\u09BE \u0995\u09C0 \u099B\u09BF\u09B2?" },
  { id: "t_fun_27", type: "truth", category: "funny", text: "\u098F\u0995\u09BE \u09B9\u09BE\u0981\u099F\u09BE\u09B0 \u09B8\u09AE\u09AF\u09BC \u0995\u0996\u09A8\u09CB \u0995\u09BF \u0995\u09B2\u09CD\u09AA\u09A8\u09BE\u09B0 \u09A4\u09B2\u09CB\u09AF\u09BC\u09BE\u09B0 \u09AC\u09BE \u09AB\u09C1\u099F\u09AC\u09B2 \u09A8\u09BF\u09AF\u09BC\u09C7 \u0996\u09C7\u09B2\u09C7\u099B?" },
  { id: "t_fun_28", type: "truth", category: "funny", text: "\u098F\u0995\u099F\u09BE \u09B8\u09C1\u09AA\u09BE\u09B0\u09AA\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u09AF\u09A6\u09BF \u098F\u0995\u09A6\u09AE \u09AB\u09BE\u09B2\u09A4\u09C1 \u09B9\u09AF\u09BC, \u09A4\u09C1\u09AE\u09BF \u0995\u09CB\u09A8\u099F\u09BE \u099A\u09BE\u0987\u09A4\u09C7?" },
  { id: "t_fun_29", type: "truth", category: "funny", text: "\u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09AC\u09BE\u09B0 \u09B0\u09BF\u0993\u09AF\u09BC\u09BE\u099A \u0995\u09B0\u09BE \u09AB\u09BE\u09A8\u09BF \u09AD\u09BF\u09A1\u09BF\u0993 \u09AC\u09BE \u09AE\u09BF\u09AE \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fun_30", type: "truth", category: "funny", text: "\u0998\u09C1\u09AE\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u0995\u09A5\u09BE \u09AC\u09B2\u09BE \u09AC\u09BE \u09B9\u09BE\u0981\u099F\u09BE\u09B0 \u0995\u09CB\u09A8\u09CB \u09AE\u099C\u09BE\u09B0 \u0985\u09AD\u09BF\u09AF\u09CB\u0997 \u09A4\u09CB\u09AE\u09BE\u09B0 \u09A8\u09BE\u09AE\u09C7 \u0986\u099B\u09C7?" },
  { id: "t_fun_31", type: "truth", category: "funny", text: '\u0993\u09DF\u09C7\u099F\u09BE\u09B0 \u09AF\u0996\u09A8 \u09AC\u09B2\u09C7 "Enjoy your meal", \u09A4\u09C1\u09AE\u09BF \u0995\u09BF \u0995\u0996\u09A8\u09CB \u09AD\u09C1\u09B2 \u0995\u09B0\u09C7 "You too" \u09AC\u09B2\u09C7\u099B?' },
  { id: "t_fun_32", type: "truth", category: "funny", text: "\u09AB\u09CB\u09A8 \u09B9\u09BE\u09A4\u09C7 \u0998\u09C1\u09AE\u09BF\u09AF\u09BC\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09AB\u09CB\u09A8\u09C7\u09B0 \u0995\u09AA\u09BE\u09B2\u09C7 \u09AC\u09BE \u09AE\u09C1\u0996\u09C7 \u09AA\u09A1\u09BC\u09BE\u09B0 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u0995\u09AF\u09BC\u09AC\u09BE\u09B0?" },
  { id: "t_fun_33", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8\u09CB \u099A\u09C7\u09A8\u09BE \u09AE\u09BE\u09A8\u09C1\u09B7\u0995\u09C7 \u09AA\u09C7\u099B\u09A8 \u09A5\u09C7\u0995\u09C7 \u09A6\u09C7\u0996\u09C7 \u09A1\u09BE\u0995\u09A4\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7 \u09AA\u09B0\u09C7 \u09A6\u09C7\u0996\u09C7\u099B \u09B8\u09C7 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0985\u099A\u09C7\u09A8\u09BE?" },
  { id: "t_fun_34", type: "truth", category: "funny", text: "\u09B8\u09BF\u09A8\u09C7\u09AE\u09BE\u09B0 \u0995\u09CB\u09A8 \u09A1\u09BE\u09AF\u09BC\u09B2\u0997\u099F\u09BE \u09A4\u09C1\u09AE\u09BF \u09AC\u09BE\u09B8\u09CD\u09A4\u09AC \u099C\u09C0\u09AC\u09A8\u09C7 \u0985\u0995\u09BE\u09B0\u09A3\u09C7 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09CB?" },
  { id: "t_fun_35", type: "truth", category: "funny", text: "\u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0995\u09CB\u09A8 \u0995\u09BE\u09B0\u09A3 \u09A6\u09C7\u0996\u09BF\u09AF\u09BC\u09C7 \u0995\u0996\u09A8\u09CB \u09B8\u09CD\u0995\u09C1\u09B2/\u0995\u09B2\u09C7\u099C/\u0995\u09BE\u099C \u09AB\u09BE\u0981\u0995\u09BF \u09A6\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_36", type: "truth", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AB\u09CB\u09A8\u09C7 \u098F\u09AE\u09A8 \u0995\u09CB\u09A8 \u0985\u09CD\u09AF\u09BE\u09AA \u0986\u099B\u09C7 \u09AF\u09C7\u099F\u09BE \u0997\u09A4 \u09EC \u09AE\u09BE\u09B8 \u0996\u09C1\u09B2\u09CB\u09A8\u09BF \u09A4\u09AC\u09C1\u0993 \u09A1\u09BF\u09B2\u09BF\u099F \u0995\u09B0\u09CB\u09A8\u09BF?" },
  { id: "t_fun_37", type: "truth", category: "funny", text: "\u099A\u09C1\u09B2\u09C7\u09B0 \u0995\u09CB\u09A8\u09CB \u09AC\u09BF\u099A\u09BF\u09A4\u09CD\u09B0 \u0995\u09BE\u099F\u09BF\u0982 \u0995\u09B0\u09C7 \u09A8\u09BF\u099C\u09C7\u0995\u09C7 \u09B9\u09BF\u09B0\u09CB \u09AD\u09C7\u09AC\u09C7 \u09AA\u09B0\u09C7 \u0986\u09AB\u09B8\u09CB\u09B8 \u0995\u09B0\u09C7\u099B?" },
  { id: "t_fun_38", type: "truth", category: "funny", text: "\u0995\u09CB\u09A8\u09CB \u09B8\u09BF\u09B0\u09BF\u09AF\u09BC\u09BE\u09B8 \u09AE\u09C1\u09B9\u09C2\u09B0\u09CD\u09A4\u09C7 \u09B9\u09BE\u09B8\u09BF \u0986\u099F\u0995\u09BE\u09A4\u09C7 \u09A8\u09BE \u09AA\u09C7\u09B0\u09C7 \u09AB\u09C7\u0981\u09B8\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_39", type: "truth", category: "funny", text: "\u09B9\u09A0\u09BE\u09CE \u098F\u0995\u099F\u09BE \u09AE\u09B6\u09BE \u09AF\u09A6\u09BF \u09A4\u09CB\u09AE\u09BE\u09B0 \u0995\u09BE\u09A8\u09C7\u09B0 \u0995\u09BE\u099B\u09C7 \u098F\u09B8\u09C7 \u0997\u09BE\u09A8 \u0997\u09BE\u09AF\u09BC, \u09A4\u09C1\u09AE\u09BF \u0995\u09C0 \u09A1\u09BE\u09AF\u09BC\u09B2\u0997 \u09A6\u09C7\u09AC\u09C7?" },
  { id: "t_fun_40", type: "truth", category: "funny", text: "\u098F\u0995\u099F\u09BE \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u099C\u09BF\u09A8\u09BF\u09B8 \u09AF\u09BE \u09A4\u09C1\u09AE\u09BF \u098F\u0996\u09A8\u09CB \u099B\u09CB\u099F\u09AC\u09C7\u09B2\u09BE\u09B0 \u09AE\u09A4\u09CB\u0987 \u09AC\u09BF\u09B6\u09CD\u09AC\u09BE\u09B8 \u0995\u09B0\u09A4\u09C7 \u09AD\u09BE\u09B2\u09CB\u09AC\u09BE\u09B8\u09CB!" },
  { id: "t_fun_41", type: "truth", category: "funny", text: "\u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09C7\u09B6\u09BF \u09B2\u099C\u09CD\u099C\u09BE \u09AA\u09BE\u0993\u09AF\u09BC\u09BE \u09B6\u09AA\u09BF\u0982 \u09AC\u09BE \u09A6\u09B0\u09A6\u09BE\u09AE \u0995\u09B0\u09BE\u09B0 \u0985\u09AD\u09BF\u099C\u09CD\u099E\u09A4\u09BE \u0995\u09CB\u09A8\u099F\u09BE?" },
  { id: "t_fun_42", type: "truth", category: "funny", text: "\u0985\u09AD\u09CD\u09AF\u09BE\u09B8\u09AC\u09B6\u09A4 \u09AC\u09BE\u09B8\u09BE\u09B0 \u09AC\u09BE\u0987\u09B0\u09C7\u0993 \u09B8\u09CD\u09B2\u09BF\u09AA\u09BE\u09B0/\u09B2\u09C1\u0999\u09CD\u0997\u09BF \u09AC\u09BE \u098F\u09B2\u09CB\u09AE\u09C7\u09B2\u09CB \u09AA\u09CB\u09B6\u09BE\u0995\u09C7 \u09AC\u09C7\u09B0\u09BF\u09AF\u09BC\u09C7 \u0997\u09BF\u09AF\u09BC\u09C7\u099B?" },
  { id: "t_fun_43", type: "truth", category: "funny", text: "\u09AF\u09A6\u09BF \u09A4\u09CB\u09AE\u09BE\u09B0 \u09AA\u09CB\u09B7\u09BE \u09AA\u09CD\u09B0\u09BE\u09A3\u09C0 \u09AC\u09BE \u0998\u09B0\u09C7\u09B0 \u09AB\u09CD\u09AF\u09BE\u09A8 \u0995\u09A5\u09BE \u09AC\u09B2\u09A4\u09C7 \u09AA\u09BE\u09B0\u09A4, \u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AE\u09CD\u09AA\u09B0\u09CD\u0995\u09C7 \u0995\u09C0 \u09A8\u09BE\u09B2\u09BF\u09B6 \u0995\u09B0\u09A4?" },
  { id: "t_fun_44", type: "truth", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AE\u09A4\u09C7 \u098F\u0987 \u09AA\u09C3\u09A5\u09BF\u09AC\u09C0\u09A4\u09C7 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09BF\u09B0\u0995\u09CD\u09A4\u09BF\u0995\u09B0 \u0995\u09BF\u09A8\u09CD\u09A4\u09C1 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u09AE\u099C\u09BE\u09B0 \u09B6\u09AC\u09CD\u09A6 \u0995\u09CB\u09A8\u099F\u09BE?" },
  // ================= FUNNY - Dare (43) =================
  { id: "d_fun_1", type: "dare", category: "funny", text: "\u098F\u0995\u099C\u09A8 \u09AD\u09BF\u09B2\u09C7\u09A8\u09C7\u09B0 \u09AE\u09A4\u09CB \u0997\u09AE\u09CD\u09AD\u09C0\u09B0 \u0993 \u09B9\u09BE\u09B8\u09CD\u09AF\u0995\u09B0 \u09B9\u09BE\u09B8\u09BF \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fun_2", type: "dare", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AB\u09CB\u09A8\u09C7\u09B0 \u099A\u09BE\u09B0\u09CD\u099C\u09BE\u09B0\u0995\u09C7 \u09A7\u09A8\u09CD\u09AF\u09AC\u09BE\u09A6 \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u0985\u09B8\u09CD\u0995\u09BE\u09B0 \u09B8\u09CD\u09AA\u09BF\u099A \u09A6\u09BE\u0993 (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09AC\u09BE \u099A\u09CD\u09AF\u09BE\u099F\u09C7)\u0964" },
  { id: "d_fun_3", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BE \u099A\u09BE\u09AE\u099A, \u09AC\u09BE\u09B2\u09BF\u09B6 \u09AC\u09BE \u0995\u09B2\u09AE\u09C7\u09B0 \u09AE\u099C\u09BE\u09B0 \u099F\u09BF\u09AD\u09BF \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_4", type: "dare", category: "funny", text: "\u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BF \u09AA\u09CD\u09B0\u09BE\u09A3\u09C0\u09B0 (\u09AC\u09BF\u09A1\u09BC\u09BE\u09B2/\u09AE\u09CB\u09B0\u0997/\u09AC\u09CD\u09AF\u09BE\u0999) \u09A8\u0995\u09B2 \u0986\u0993\u09AF\u09BC\u09BE\u099C \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_5", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BF \u09B8\u09BE\u09A6\u09BE \u0995\u09BE\u0997\u099C\u09C7 \u099A\u09CB\u0996 \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C7 \u098F\u0995\u099F\u09BE \u09AE\u09C1\u0996 \u0986\u0981\u0995\u09CB \u0986\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fun_6", type: "dare", category: "funny", text: '\u09A4\u09CB\u09AE\u09BE\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AE\u099C\u09BE\u09B0 \u098F\u0995\u099F\u09BF "\u0985\u09AC\u09B8\u09CD\u09A5\u09BE" \u09A6\u09C7\u0996\u09BF\u09AF\u09BC\u09C7 \u09B6\u09C1\u09A7\u09C1\u09AE\u09BE\u09A4\u09CD\u09B0 \u099C\u09C1\u09A4\u09BE/\u09AE\u09CB\u099C\u09BE \u09AC\u09BE \u09B9\u09BE\u09A4\u09C7\u09B0 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_7", type: "dare", category: "funny", text: "\u09B8\u09CD\u09B2\u09CB-\u09AE\u09CB\u09B6\u09A8\u09C7 \u09B8\u09BF\u09A8\u09C7\u09AE\u09BE\u09B0 \u09A8\u09BE\u09AF\u09BC\u0995\u09C7\u09B0 \u09AE\u09A4\u09CB \u09E9 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u09B9\u09C7\u0981\u099F\u09C7 \u0986\u09B8\u09CB, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fun_8", type: "dare", category: "funny", text: '\u09B0\u09CB\u09AC\u099F\u09C7\u09B0 \u0997\u09B2\u09BE\u09AF\u09BC \u0995\u09A5\u09BE \u09AC\u09B2\u09C7 \u09B8\u09AC\u09BE\u0987\u0995\u09C7 "\u09B6\u09C1\u09AD \u09B0\u09BE\u09A4\u09CD\u09B0\u09BF" \u09AC\u09BE "\u09B9\u09CD\u09AF\u09BE\u09B2\u09CB" \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_9", type: "dare", category: "funny", text: "\u09A8\u09BF\u099C\u09C7\u09B0 \u09A8\u09BE\u09AE \u0989\u09B2\u09CD\u099F\u09CB \u0995\u09B0\u09C7 \u09AC\u09BE\u09A8\u09BE\u09A8 \u0995\u09B0\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7 \u09B6\u09CB\u09A8\u09BE\u0993\u0964" },
  { id: "d_fun_10", type: "dare", category: "funny", text: "\u09AB\u09BE\u09A8\u09BF \u0995\u09CD\u09AF\u09BE\u09AA\u09B6\u09A8\u09B8\u09B9 \u09B0\u09C1\u09AE\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u099C\u09BF\u09A8\u09BF\u09B8\u09C7\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fun_11", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BF \u09AD\u09BE\u0999\u09BE \u099F\u09BF\u09AD\u09BF \u09AC\u09BE \u09AB\u09CD\u09AF\u09BE\u09A8\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u0987\u09AE\u09CB\u09B6\u09A8\u09BE\u09B2 \u09AC\u09BF\u09A6\u09BE\u09AF\u09BC\u09C0 \u09AD\u09BE\u09B7\u09A3 \u09A6\u09BE\u0993 (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09AC\u09BE \u099A\u09CD\u09AF\u09BE\u099F\u09C7)!" },
  { id: "d_fun_12", type: "dare", category: "funny", text: '\u098F\u0995 \u09A8\u09BF\u0983\u09B6\u09CD\u09AC\u09BE\u09B8\u09C7 "\u09AA\u09BE\u0996\u09BF \u09AA\u09BE\u0995\u09BE \u09AA\u09C7\u0981\u09AA\u09C7 \u0996\u09BE\u09AF\u09BC" \u09EB \u09AC\u09BE\u09B0 \u09A6\u09CD\u09B0\u09C1\u09A4 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_13", type: "dare", category: "funny", text: '\u0985\u09AA\u09C7\u09B0\u09BE \u0997\u09BE\u09AF\u09BC\u0995\u09C7\u09B0 \u09AE\u09A4\u09CB \u09B8\u09C1\u09B0 \u0995\u09B0\u09C7 "\u0986\u09AE\u09BE\u09B0 \u099A\u09BE\u09AF\u09BC\u09C7\u09B0 \u09AA\u09BE\u09A4\u09BE \u09B6\u09C7\u09B7" \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!' },
  { id: "d_fun_14", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BE \u0986\u09B2\u09C1 \u09AC\u09BE \u09AA\u09C7\u0981\u09AF\u09BC\u09BE\u099C\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09B8\u09C7\u09B2\u09BF\u09AC\u09CD\u09B0\u09BF\u099F\u09BF \u09AB\u099F\u09CB\u0997\u09CD\u09B0\u09BE\u09AB\u09BF\u09B0 \u09AE\u09A4\u09CB \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993 (\u09A8\u09BE \u09A5\u09BE\u0995\u09B2\u09C7 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09B8\u09AC\u099C\u09BF/\u09AB\u09B2)\u0964" },
  { id: "d_fun_15", type: "dare", category: "funny", text: "\u0996\u09C7\u09B2\u09A8\u09BE \u09AC\u09BE \u09AC\u09BE\u09B2\u09BF\u09B6\u0995\u09C7 \u0987\u09A8\u09CD\u099F\u09BE\u09B0\u09AD\u09BF\u0989 \u09A8\u09BF\u09AF\u09BC\u09C7 \u09A4\u09BE\u09B0 \u09B9\u09AF\u09BC\u09C7 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0989\u09A4\u09CD\u09A4\u09B0 \u09A6\u09BE\u0993 (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)!" },
  { id: "d_fun_16", type: "dare", category: "funny", text: "\u09AC\u09BE\u0981 \u09B9\u09BE\u09A4 \u09A6\u09BF\u09AF\u09BC\u09C7 \u0995\u09CB\u09A8\u09CB \u098F\u0995\u099F\u09BE \u09AA\u09CD\u09B0\u09BE\u09A3\u09C0 (\u09AC\u09BF\u09A1\u09BC\u09BE\u09B2/\u09AE\u09BE\u099B) \u0986\u0981\u0995\u09CB \u0986\u09B0 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_17", type: "dare", category: "funny", text: "\u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u098F\u09AE\u09A8 \u098F\u0995\u099F\u09BE \u09AC\u09BE\u0995\u09CD\u09AF \u09B2\u09C7\u0996\u09CB \u09AF\u09BE\u09A4\u09C7 \u0995\u09CB\u09A8\u09CB \u09B8\u09CD\u09AA\u09C7\u09B8 \u09A8\u09C7\u0987, \u0986\u09B0 \u09B8\u09AC\u09BE\u0987\u0995\u09C7 \u09AA\u09A1\u09BC\u09A4\u09C7 \u09AC\u09B2\u09CB!" },
  { id: "d_fun_18", type: "dare", category: "funny", text: "\u09A1\u09CD\u09B0\u09BE\u0997\u09A8 \u09AC\u09BE \u09A6\u09BE\u09A8\u09AC\u09C7\u09B0 \u0997\u09B2\u09BE\u09AF\u09BC \u09B9\u09C7\u0981\u0995\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u0996\u09BE\u09AC\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u09AC\u09B2\u09CB (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7)!" },
  { id: "d_fun_19", type: "dare", category: "funny", text: "\u09AC\u09BE\u09B8\u09BE\u09B0 \u099D\u09BE\u09A1\u09BC\u09C1, \u099A\u09BF\u09B0\u09C1\u09A8\u09BF \u09AC\u09BE \u09B0\u09BF\u09AE\u09CB\u099F\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u098F\u0995\u099F\u09BE \u09A1\u09C7\u099F\u09BF\u0982 \u09AA\u09CD\u09B0\u09CB\u09AB\u09BE\u0987\u09B2 \u09AC\u09BE\u09AF\u09BC\u09CB \u09B2\u09C7\u0996\u09CB \u099A\u09CD\u09AF\u09BE\u099F\u09C7\u0964" },
  { id: "d_fun_20", type: "dare", category: "funny", text: "\u09A8\u09BE\u0995 \u099A\u09C7\u09AA\u09C7 \u09A7\u09B0\u09C7 \u098F\u0995\u099F\u09BE \u09A6\u09BE\u09B0\u09C1\u09A3 \u09AC\u09BE\u0982\u09B2\u09BE \u0997\u09BE\u09A8 \u0997\u09C7\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u0993!" },
  { id: "d_fun_21", type: "dare", category: "funny", text: "\u0995\u09CB\u09A8\u09CB \u098F\u0995 \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u09AE\u099C\u09BE\u09B0 \u0995\u09CC\u09A4\u09C1\u0995 \u098F\u0995\u09A6\u09AE \u09B8\u09BF\u09B0\u09BF\u09AF\u09BC\u09BE\u09B8 \u09AD\u0999\u09CD\u0997\u09BF\u09A4\u09C7 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_22", type: "dare", category: "funny", text: '\u0998\u09B0\u09C7\u09B0 \u09B8\u09CD\u09B2\u09BF\u09AA\u09BE\u09B0/\u099A\u09AA\u09CD\u09AA\u09B2\u0995\u09C7 \u0989\u09B2\u09CD\u099F\u09CB \u0995\u09B0\u09C7 \u09B8\u09BE\u099C\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BF "\u09AE\u09BF\u0989\u099C\u09BF\u09AF\u09BC\u09BE\u09AE \u0986\u09B0\u09CD\u099F" \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_23", type: "dare", category: "funny", text: "\u0987\u0982\u09B0\u09C7\u099C\u09BF \u0985\u0995\u09CD\u09B7\u09B0\u0997\u09C1\u09B2\u09CB \u0989\u09B2\u09CD\u099F\u09CB \u09A6\u09BF\u0995 (Z \u09A5\u09C7\u0995\u09C7 A) \u09A5\u09C7\u0995\u09C7 \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB\u09B0 \u099A\u09C7\u09B7\u09CD\u099F\u09BE \u0995\u09B0\u09CB!" },
  { id: "d_fun_24", type: "dare", category: "funny", text: "\u09B0\u09C1\u09AE\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09A6\u09BE\u0981\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u09B8\u09C1\u09AA\u09BE\u09B0\u09AE\u09CD\u09AF\u09BE\u09A8\u09C7\u09B0 \u09AE\u09A4\u09CB \u09EB \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u09AA\u09CB\u099C \u09A6\u09BE\u0993, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fun_25", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BF \u0998\u09A1\u09BC\u09BF \u09AC\u09BE \u0995\u09CD\u09AF\u09BE\u09B2\u09C7\u09A8\u09CD\u09A1\u09BE\u09B0\u0995\u09C7 \u09AC\u0995\u09BE \u09A6\u09BE\u0993 \u2014 \u0995\u09C7\u09A8 \u09B8\u09AA\u09CD\u09A4\u09BE\u09B9\u09BE\u09A8\u09CD\u09A4 \u098F\u09A4 \u09A4\u09BE\u09A1\u09BC\u09BE\u09A4\u09BE\u09A1\u09BC\u09BF \u09B6\u09C7\u09B7 \u09B9\u09AF\u09BC (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fun_26", type: "dare", category: "funny", text: "\u0995\u09B2\u09CD\u09AA\u09A8\u09BE\u09B0 \u098F\u0995\u099F\u09BF \u09AA\u09BF\u099C\u09CD\u099C\u09BE \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u0995\u09B0\u09BE\u09B0 \u09AD\u09BE\u09A8 \u0995\u09B0\u09CB \u09AF\u09C7\u0996\u09BE\u09A8\u09C7 \u09B8\u09AC \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u099F\u09AA\u09BF\u0982 \u09A5\u09BE\u0995\u09AC\u09C7 (\u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7)!" },
  { id: "d_fun_27", type: "dare", category: "funny", text: '\u0995\u09BE\u0997\u099C\u09C7 \u09B6\u09C1\u09A7\u09C1 \u0997\u09CB\u09B2, \u09A4\u09CD\u09B0\u09BF\u09AD\u09C1\u099C \u0993 \u09A6\u09BE\u0997 \u09A6\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BE "\u09AE\u09A1\u09BE\u09B0\u09CD\u09A8 \u0986\u09B0\u09CD\u099F" \u09AC\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u09EB \u09B2\u09BE\u0996 \u099F\u09BE\u0995\u09BE \u09A6\u09BE\u09AE \u09B2\u09BF\u0996\u09C7 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_28", type: "dare", category: "funny", text: '\u09B8\u09BF\u09A8\u09C7\u09AE\u09BE\u09B0 \u09A7\u09C0\u09B0 \u0997\u09A4\u09BF\u09B0 \u0995\u09AE\u09C7\u09A1\u09BF\u09AF\u09BC\u09BE\u09A8\u09C7\u09B0 \u09AE\u09A4\u09CB \u09B9\u09C7\u09B8\u09C7 "\u0986\u09AE\u09BF \u099C\u09BF\u09A4\u09AC\u0987" \u09AC\u09B2\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!' },
  { id: "d_fun_29", type: "dare", category: "funny", text: "\u09B9\u09BE\u09A4 \u09A8\u09BE \u09B2\u09BE\u0997\u09BF\u09AF\u09BC\u09C7 \u09B6\u09C1\u09A7\u09C1 \u09AE\u09C1\u0996\u09C7\u09B0 \u0986\u0993\u09AF\u09BC\u09BE\u099C \u09A6\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BF \u09AE\u09CB\u099F\u09B0\u09AC\u09BE\u0987\u0995 \u09AC\u09BE \u099F\u09CD\u09B0\u09C7\u09A8\u09C7\u09B0 \u09B6\u09AC\u09CD\u09A6 \u0995\u09B0\u09CB (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fun_30", type: "dare", category: "funny", text: "\u09A4\u09CB\u09AE\u09BE\u09B0 \u09AB\u09CB\u09A8\u09C7\u09B0 \u0995\u09AD\u09BE\u09B0 \u09AC\u09BE \u09AC\u09CD\u09AF\u09BE\u0995\u09B8\u09BE\u0987\u09A1 \u09A8\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BE \u09B9\u09BE\u0987-\u09AB\u09CD\u09AF\u09BE\u09B6\u09A8 \u0986\u09A8\u09AC\u0995\u09CD\u09B8\u09BF\u0982 \u09B0\u09BF\u09AD\u09BF\u0989 \u09B2\u09C7\u0996\u09CB \u099A\u09CD\u09AF\u09BE\u099F\u09C7\u0964" },
  { id: "d_fun_31", type: "dare", category: "funny", text: '\u09B9\u09BE\u0981\u09B8\u09C7\u09B0 \u09AE\u09A4\u09CB "\u09AA\u09CD\u09AF\u09BE\u0995 \u09AA\u09CD\u09AF\u09BE\u0995" \u0995\u09B0\u09C7 \u09E9 \u09AC\u09BE\u09B0 \u09A1\u09C7\u0995\u09C7 \u09A4\u09BE\u09B0\u09AA\u09B0 \u09AC\u09B2\u09CB "\u0986\u09AE\u09BF \u098F\u0995\u09A6\u09AE \u09B8\u09BF\u09B0\u09BF\u09AF\u09BC\u09BE\u09B8" (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)!' },
  { id: "d_fun_32", type: "dare", category: "funny", text: '\u09B0\u09C1\u09AE\u09C7\u09B0 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09E8\u099F\u09BF \u09AC\u09C7\u09AE\u09BE\u09A8\u09BE\u09A8 \u099C\u09BF\u09A8\u09BF\u09B8 \u098F\u0995\u09B8\u09BE\u09A5\u09C7 \u09B0\u09C7\u0996\u09C7 "\u09A8\u09A4\u09C1\u09A8 \u0986\u09AC\u09BF\u09B7\u09CD\u0995\u09BE\u09B0" \u0995\u09CD\u09AF\u09BE\u09AA\u09B6\u09A8\u09B8\u09B9 \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964' },
  { id: "d_fun_33", type: "dare", category: "funny", text: "\u099C\u09BF\u09B9\u09CD\u09AC\u09BE \u09A6\u09BF\u09AF\u09BC\u09C7 \u09A4\u09BE\u09B2\u09C1\u09A4\u09C7 \u099F\u09BF\u0995-\u099F\u09BF\u0995 \u0995\u09B0\u09C7 \u09E7\u09E6 \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1\u09C7\u09B0 \u098F\u0995\u099F\u09BF \u09AE\u099C\u09BE\u09B0 \u09AC\u09BF\u099F\u09AC\u0995\u09CD\u09B8 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_34", type: "dare", category: "funny", text: "\u09AF\u09A6\u09BF \u09A4\u09C1\u09AE\u09BF \u098F\u0995\u099F\u09BE \u09AE\u09B6\u09BE \u09B9\u09A4\u09C7, \u09A4\u09BE \u09B9\u09B2\u09C7 \u09AE\u09BE\u09A8\u09C1\u09B7\u09C7\u09B0 \u0995\u09BE\u09A8\u09C7\u09B0 \u0995\u09BE\u099B\u09C7 \u0995\u09C0 \u09AC\u09B2\u09A4\u09C7 \u2014 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09A8\u09CB\u099F\u09C7 \u09B6\u09CB\u09A8\u09BE\u0993!" },
  { id: "d_fun_35", type: "dare", category: "funny", text: '\u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u0989\u09B2\u09CD\u099F\u09CB \u0995\u09B0\u09C7 "\u0986\u09AE\u09BF \u098F\u0987 \u0997\u09C7\u09AE\u09C7\u09B0 \u09B0\u09BE\u099C\u09BE/\u09B0\u09BE\u09A8\u09BF" \u09B2\u09BF\u0996\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993!' },
  { id: "d_fun_36", type: "dare", category: "funny", text: "\u09B0\u09BF\u09AE\u09CB\u099F \u09AC\u09BE \u09AC\u09CB\u09A4\u09B2\u0995\u09C7 \u09AE\u09BE\u0987\u0995 \u09AC\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7 \u098F\u0995\u099F\u09BF \u09AC\u09BE\u0982\u09B2\u09BE \u099F\u0995\u09B6\u09CB\u09B0 \u0989\u09AA\u09B8\u09CD\u09A5\u09BE\u09AA\u0995\u09C7\u09B0 \u09AE\u09A4\u09CB \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8 \u0995\u09B0\u09CB (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964" },
  { id: "d_fun_37", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BE \u09B8\u09CD\u09AF\u09BE\u09A8\u09CD\u09A1\u09C7\u09B2 \u09AC\u09BE \u099C\u09C1\u09A4\u09BE\u0995\u09C7 \u09AE\u09BE\u09A5\u09BE\u09AF\u09BC \u09B0\u09BE\u0996\u09BE\u09B0 \u09AD\u09BE\u09A8 \u09A8\u09BE \u0995\u09B0\u09C7, \u09B6\u09C1\u09A7\u09C1 \u09A4\u09BE\u09B0 \u09AA\u09BE\u09B6 \u09A5\u09C7\u0995\u09C7 \u098F\u0995\u099F\u09BF \u09A8\u09BE\u099F\u0995\u09C0\u09AF\u09BC \u099B\u09AC\u09BF \u09AA\u09BE\u09A0\u09BE\u0993\u0964" },
  { id: "d_fun_38", type: "dare", category: "funny", text: '\u0996\u09C1\u09AC \u09A6\u09CD\u09B0\u09C1\u09A4 \u0997\u09B2\u09BE\u09AF\u09BC \u098F\u0995\u099F\u09BF \u09AC\u09CD\u09B0\u09C7\u0995\u09BF\u0982 \u09A8\u09BF\u0989\u099C \u09AA\u09A1\u09BC\u09CB: "\u0985\u09AC\u09BF\u09B6\u09CD\u09AC\u09BE\u09B8\u09CD\u09AF! \u098F\u0995\u099C\u09A8 \u09AA\u09CD\u09B2\u09C7\u09AF\u09BC\u09BE\u09B0 \u098F\u0987\u09AE\u09BE\u09A4\u09CD\u09B0 Dare \u099C\u09BF\u09A4\u09C7 \u09A8\u09BF\u09B2\u09C7\u09A8!" (\u09AD\u09AF\u09BC\u09C7\u09B8\u09C7)\u0964' },
  { id: "d_fun_39", type: "dare", category: "funny", text: "\u0986\u0997\u09BE\u09AE\u09C0 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1\u09C7 \u099A\u09CD\u09AF\u09BE\u099F\u09C7 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09E8\u099F\u09BF \u0985\u09A6\u09CD\u09AD\u09C1\u09A4 \u0987\u09AE\u09CB\u099C\u09BF \u09AA\u09CD\u09B0\u09A4\u09CD\u09AF\u09C7\u0995 \u09AE\u09C7\u09B8\u09C7\u099C\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u099C\u09C1\u09A1\u09BC\u09C7 \u09A6\u09BE\u0993!" },
  { id: "d_fun_40", type: "dare", category: "funny", text: "\u09AA\u09BE\u09AF\u09BC\u09C7 \u09A8\u09BE \u09B9\u09C7\u0981\u099F\u09C7 \u099A\u09C7\u09AF\u09BC\u09BE\u09B0\u09C7 \u09AC\u09B8\u09C7\u0987 \u09EB \u09B8\u09C7\u0995\u09C7\u09A8\u09CD\u09A1 \u0995\u09BE\u09B2\u09CD\u09AA\u09A8\u09BF\u0995 \u09B8\u09BE\u0981\u09A4\u09BE\u09B0 \u0995\u09BE\u099F\u09CB, \u09A4\u09BE\u09B0\u09AA\u09B0 Done \u099A\u09BE\u09AA\u09CB\u0964" },
  { id: "d_fun_41", type: "dare", category: "funny", text: "\u098F\u0995\u099F\u09BF \u09AC\u09BE\u099A\u09CD\u099A\u09BE\u09A6\u09C7\u09B0 \u0995\u09BE\u09B0\u09CD\u099F\u09C1\u09A8 \u09AD\u09AF\u09BC\u09C7\u09B8\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BF\u09AF\u09BC \u09B8\u09AC\u099C\u09BF\u09B0 \u09A8\u09BE\u09AE \u09AC\u09B2\u09CB!" },
  { id: "d_fun_42", type: "dare", category: "funny", text: "\u099A\u09CB\u0996 \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C7 \u09A8\u09BF\u099C\u09C7\u09B0 \u09A8\u09BE\u09AE \u0995\u09BE\u0997\u099C\u09C7 \u09B8\u0987 \u0995\u09B0\u09CB \u0986\u09B0 \u099B\u09AC\u09BF \u09A4\u09C1\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u0993 \u2014 \u09A6\u09C7\u0996\u09BF \u0995\u09C7\u09AE\u09A8 \u09B9\u09AF\u09BC!" },
  { id: "d_fun_43", type: "dare", category: "funny", text: "\u09B0\u09C1\u09AE\u09C7\u09B0 \u09B8\u09AC\u099A\u09C7\u09AF\u09BC\u09C7 \u09AC\u09CB\u09B0\u09BF\u0982 \u099C\u09BF\u09A8\u09BF\u09B8\u099F\u09BE\u09B0 \u098F\u0995\u099F\u09BE \u09B8\u09C1\u09AA\u09BE\u09B0 \u098F\u0995\u09CD\u09B8\u09BE\u0987\u099F\u09C7\u09A1 \u09B0\u09BF\u09AD\u09BF\u0989 \u09A6\u09BF\u09AF\u09BC\u09C7 \u09AD\u09AF\u09BC\u09C7\u09B8 \u09AA\u09BE\u09A0\u09BE\u0993!" }
];

// server/games/truthOrDare.ts
var VALID_CATEGORIES = ["friends", "family", "funny"];
var VALID_CHOICES2 = ["truth", "dare"];
var SPIN_DURATION_MS = 3800;
var CHOOSE_TIMER_MS = 3e4;
var RESPOND_TIMER_MS = 6e4;
var VOTE_TIMER_MS = 3e4;
var TURN_RESULT_MS = 3e3;
var MAX_SKIPS_PER_PLAYER = 2;
var MAX_MEDIA_DATA_URL_LEN = 7e5;
var ALLOWED_IMAGE_PREFIXES = [
  "data:image/jpeg;base64,",
  "data:image/jpg;base64,",
  "data:image/png;base64,",
  "data:image/webp;base64,"
];
var ALLOWED_AUDIO_PREFIXES = [
  "data:audio/webm;base64,",
  "data:audio/webm;codecs=opus;base64,",
  "data:audio/mp4;base64,",
  "data:audio/ogg;base64,",
  "data:audio/ogg;codecs=opus;base64,",
  "data:audio/mpeg;base64,",
  "data:audio/wav;base64,"
];
function isBotId(id) {
  return id.startsWith("__miniverse_practice_ai");
}
function isValidMediaUrl(url, kind) {
  if (typeof url !== "string" || url.length < 32 || url.length > MAX_MEDIA_DATA_URL_LEN) {
    return false;
  }
  const prefixes = kind === "photo" ? ALLOWED_IMAGE_PREFIXES : ALLOWED_AUDIO_PREFIXES;
  return prefixes.some((p) => url.startsWith(p));
}
function createTruthOrDareSession(ctx) {
  const playerIds = [...ctx.players];
  let hostId = ctx.hostId || playerIds[0];
  const maxTurns = Math.min(18, Math.max(6, playerIds.length * 3));
  const playerStats = {};
  for (const pid of playerIds) {
    playerStats[pid] = {
      score: 0,
      truths: 0,
      dares: 0,
      skipped: 0,
      failed: 0,
      skipsLeft: MAX_SKIPS_PER_PLAYER,
      turns: 0
    };
  }
  let phase = "idle";
  let turn = 1;
  let spinnerPlayerId = playerIds.find((id) => !isBotId(id)) ?? playerIds[0];
  let selectedPlayerId = null;
  let spinAngle = 0;
  let spinNonce = 0;
  let selectedCategory = VALID_CATEGORIES.includes(ctx.initialCategory) ? ctx.initialCategory : "funny";
  let selectedChoice = null;
  let currentPrompt = null;
  let currentSubmission = null;
  let votes = {};
  let lastOutcome = null;
  let lastPoints = 0;
  let lastVoteSummary = null;
  let phaseEndsAt = 0;
  let winnerId = null;
  let isDraw = false;
  let xpEarned = {};
  const customPrompts = [];
  const usedPromptIds = /* @__PURE__ */ new Set();
  const history = [];
  const chatMessages = [];
  const lastPickedQueue = [];
  let timer = null;
  let botTimer = null;
  let destroyed = false;
  const clearTimers = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  };
  const getPlayerName = (pid) => {
    return ctx.playerNames?.[pid] || "Player";
  };
  const pushChat = (msg) => {
    chatMessages.push({
      ...msg,
      id: crypto2.randomUUID(),
      createdAt: Date.now()
    });
    if (chatMessages.length > 40) {
      chatMessages.splice(0, chatMessages.length - 40);
    }
  };
  const getActiveConnectedPlayers = () => {
    if (ctx.getConnectedIds) {
      const live = ctx.getConnectedIds().filter((id) => playerIds.includes(id));
      if (live.length > 0) return live;
    }
    return playerIds;
  };
  const getEligibleVoters = () => {
    const connected = getActiveConnectedPlayers();
    return connected.filter((id) => id !== selectedPlayerId);
  };
  const getState = () => ({
    gameId: "truth-or-dare",
    phase,
    turn,
    maxTurns,
    hostId,
    selectedPlayerId,
    spinnerPlayerId,
    spinAngle,
    spinNonce,
    selectedCategory,
    selectedChoice,
    currentPrompt,
    currentSubmission,
    votes: { ...votes },
    lastOutcome,
    lastPoints,
    lastVoteSummary: lastVoteSummary ? { ...lastVoteSummary } : null,
    playerStats: Object.fromEntries(
      Object.entries(playerStats).map(([k, v]) => [k, { ...v }])
    ),
    customPromptsCount: customPrompts.length,
    customPrompts: customPrompts.slice(-20),
    chatMessages: chatMessages.slice(-25),
    history: history.slice(0, 12),
    winnerId,
    isDraw,
    xpEarned: { ...xpEarned },
    serverTime: Date.now(),
    phaseEndsAt,
    maxSkipsPerPlayer: MAX_SKIPS_PER_PLAYER
  });
  const broadcast = () => {
    if (destroyed) return;
    const state = getState();
    for (const pid of playerIds) {
      if (!isBotId(pid)) {
        ctx.emitState(pid, state);
      }
    }
  };
  const computeScores = () => {
    const out = {};
    for (const pid of playerIds) {
      out[pid] = playerStats[pid]?.score ?? 0;
    }
    return out;
  };
  const pickPrompt = (choice) => {
    const allPool = [
      ...customPrompts,
      ...TOD_PROMPT_BANK.map((p) => ({ ...p, isCustom: false }))
    ];
    let filtered = allPool.filter(
      (p) => p.type === choice && p.category === selectedCategory
    );
    if (filtered.length === 0) {
      filtered = allPool.filter((p) => p.type === choice);
    }
    let fresh = filtered.filter((p) => !usedPromptIds.has(p.id));
    if (fresh.length === 0) {
      for (const p of filtered) usedPromptIds.delete(p.id);
      fresh = filtered;
    }
    const chosen = fresh[Math.floor(Math.random() * fresh.length)];
    usedPromptIds.add(chosen.id);
    return chosen;
  };
  const finishMatch = () => {
    clearTimers();
    phase = "finished";
    phaseEndsAt = 0;
    const scores = computeScores();
    const sorted = [...playerIds].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
    const topScore = scores[sorted[0]] ?? 0;
    const secondScore = sorted.length > 1 ? scores[sorted[1]] ?? 0 : -1;
    if (sorted.length > 1 && topScore === secondScore) {
      isDraw = true;
      winnerId = null;
    } else {
      isDraw = false;
      winnerId = sorted[0] ?? null;
    }
    const res = ctx.onFinish({
      scores,
      winnerId,
      isDraw,
      modeLabel: `${playerIds.length} Players \xB7 ${selectedCategory}`
    });
    xpEarned = res.xpEarned;
    broadcast();
  };
  const advanceToNextTurn = () => {
    if (destroyed) return;
    if (turn >= maxTurns) {
      finishMatch();
      return;
    }
    turn += 1;
    const connected = getActiveConnectedPlayers();
    const prevIdx = selectedPlayerId ? playerIds.indexOf(selectedPlayerId) : 0;
    let nextSpinner = playerIds[(prevIdx + 1) % playerIds.length];
    if (!connected.includes(nextSpinner) || isBotId(nextSpinner)) {
      nextSpinner = connected.find((id) => !isBotId(id)) ?? hostId;
    }
    spinnerPlayerId = nextSpinner;
    selectedPlayerId = null;
    selectedChoice = null;
    currentPrompt = null;
    currentSubmission = null;
    votes = {};
    lastOutcome = null;
    lastPoints = 0;
    lastVoteSummary = null;
    phase = "idle";
    phaseEndsAt = 0;
    broadcast();
  };
  const finalizeRound = (outcome, passCount = 0, failCount = 0) => {
    if (destroyed || phase === "turn_result" || phase === "finished") return;
    clearTimers();
    const pid = selectedPlayerId;
    const totalVotes = passCount + failCount;
    const passPct = outcome === "skipped" || outcome === "timeout" ? 0 : totalVotes > 0 ? Math.round(passCount / totalVotes * 100) : 100;
    let pts = 0;
    if (pid && playerStats[pid]) {
      const stats = playerStats[pid];
      stats.turns += 1;
      if (outcome === "skipped") {
        pts = -25;
        stats.score += pts;
        stats.skipped += 1;
      } else if (outcome === "timeout") {
        pts = 0;
        stats.failed += 1;
      } else {
        const maxPts = selectedChoice === "dare" ? 20 : 10;
        pts = Math.round(maxPts * (passPct / 100));
        stats.score += pts;
        if (outcome === "passed") {
          if (selectedChoice === "dare") stats.dares += 1;
          else stats.truths += 1;
        } else {
          stats.failed += 1;
        }
      }
    }
    lastOutcome = outcome;
    lastPoints = pts;
    lastVoteSummary = { pass: passCount, fail: failCount, passPct };
    if (pid && selectedChoice && currentPrompt) {
      history.unshift({
        turn,
        playerId: pid,
        playerName: getPlayerName(pid),
        choice: selectedChoice,
        category: currentPrompt.category,
        promptText: currentPrompt.text,
        outcome,
        points: pts,
        passVotes: passCount,
        failVotes: failCount,
        passPct
      });
      if (history.length > 25) history.length = 25;
    }
    phase = "turn_result";
    phaseEndsAt = Date.now() + TURN_RESULT_MS;
    broadcast();
    timer = setTimeout(advanceToNextTurn, TURN_RESULT_MS);
  };
  const tallyVotesAndFinish = () => {
    let passCount = 0;
    let failCount = 0;
    for (const v of Object.values(votes)) {
      if (v === "pass") passCount += 1;
      else if (v === "fail") failCount += 1;
    }
    const outcome = failCount > passCount ? "failed" : "passed";
    finalizeRound(outcome, passCount, failCount);
  };
  const scheduleBots = () => {
    if (!ctx.isPractice || destroyed) return;
    if (phase === "choose" && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== "choose" || !selectedPlayerId) return;
        handleChoose(selectedPlayerId, Math.random() < 0.5 ? "truth" : "dare");
      }, 1500);
    } else if (phase === "respond" && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== "respond" || !selectedPlayerId) return;
        if (selectedChoice === "truth") {
          handleSubmit(selectedPlayerId, "text", "\u09B8\u09A4\u09CD\u09AF\u09BF \u09AC\u09B2\u09A4\u09C7 \u0986\u09AE\u09BF\u0993 \u09AE\u09BE\u099D\u09C7 \u09AE\u09BE\u099D\u09C7 \u098F\u099F\u09BE \u0995\u09B0\u09BF! \u{1F604}");
        } else {
          handleSubmit(selectedPlayerId, "done");
        }
      }, 2400);
    } else if (phase === "voting") {
      const botVoters = playerIds.filter((id) => isBotId(id) && id !== selectedPlayerId && !votes[id]);
      if (botVoters.length > 0) {
        botTimer = setTimeout(() => {
          if (destroyed || phase !== "voting") return;
          for (const bid of botVoters) {
            if (!votes[bid]) {
              votes[bid] = Math.random() < 0.8 ? "pass" : "fail";
            }
          }
          broadcast();
          const eligible = getEligibleVoters();
          if (eligible.every((id) => Boolean(votes[id]))) {
            tallyVotesAndFinish();
          }
        }, 1600);
      }
    }
  };
  const enterChoosePhase = (chosenId) => {
    selectedPlayerId = chosenId;
    selectedChoice = null;
    currentPrompt = null;
    currentSubmission = null;
    votes = {};
    phase = "choose";
    phaseEndsAt = Date.now() + CHOOSE_TIMER_MS;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed || phase !== "choose" || !selectedPlayerId) return;
      handleChoose(selectedPlayerId, Math.random() < 0.5 ? "truth" : "dare");
    }, CHOOSE_TIMER_MS);
    scheduleBots();
  };
  const performSpin = () => {
    if (destroyed || phase !== "idle") return;
    clearTimers();
    const connected = getActiveConnectedPlayers();
    const candidateBase = connected.length >= 2 ? connected : playerIds;
    const eligible = candidateBase.length > 1 && lastPickedQueue.length > 0 ? candidateBase.filter((id) => id !== lastPickedQueue[lastPickedQueue.length - 1]) : candidateBase;
    const pool = eligible.length > 0 ? eligible : candidateBase;
    const chosenId = pool[Math.floor(Math.random() * pool.length)];
    const chosenIndex = playerIds.indexOf(chosenId);
    lastPickedQueue.push(chosenId);
    if (lastPickedQueue.length > 3) lastPickedQueue.shift();
    const segAngle = 360 / playerIds.length;
    const jitter = (Math.random() - 0.5) * Math.min(18, segAngle * 0.28);
    const targetMod = ((chosenIndex * segAngle + jitter) % 360 + 360) % 360;
    const currentMod = (spinAngle % 360 + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const extraSpins = 5 + Math.floor(Math.random() * 2);
    spinAngle = spinAngle + extraSpins * 360 + delta;
    spinNonce += 1;
    selectedPlayerId = chosenId;
    selectedChoice = null;
    currentPrompt = null;
    currentSubmission = null;
    votes = {};
    lastOutcome = null;
    lastPoints = 0;
    lastVoteSummary = null;
    phase = "spinning";
    phaseEndsAt = Date.now() + SPIN_DURATION_MS;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed) return;
      enterChoosePhase(chosenId);
    }, SPIN_DURATION_MS);
  };
  const handleChoose = (userId, choice) => {
    if (destroyed || phase !== "choose") return;
    if (userId !== selectedPlayerId) return;
    if (!VALID_CHOICES2.includes(choice)) return;
    clearTimers();
    selectedChoice = choice;
    currentPrompt = pickPrompt(choice);
    currentSubmission = null;
    votes = {};
    phase = "respond";
    phaseEndsAt = Date.now() + RESPOND_TIMER_MS;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed || phase !== "respond") return;
      pushChat({
        userId: "system",
        username: "MiniVerse",
        text: `\u09B8\u09AE\u09AF\u09BC \u09B6\u09C7\u09B7! ${getPlayerName(selectedPlayerId)} \u098F\u0987 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1\u09C7 \u0989\u09A4\u09CD\u09A4\u09B0 \u09A6\u09BF\u09A4\u09C7 \u09AA\u09BE\u09B0\u09C7\u09A8\u09A8\u09BF\u0964`,
        kind: "system"
      });
      finalizeRound("timeout", 0, 0);
    }, RESPOND_TIMER_MS);
    scheduleBots();
  };
  const handleSubmit = (userId, answerType, rawText, rawMedia) => {
    if (destroyed || phase !== "respond") return;
    if (userId !== selectedPlayerId) return;
    if (!selectedChoice) return;
    let submission = null;
    if (selectedChoice === "truth") {
      const cleaned = typeof rawText === "string" ? rawText.trim().slice(0, 300) : "";
      if (cleaned.length < 1) return;
      submission = { type: "text", text: cleaned, submittedAt: Date.now() };
      pushChat({
        userId,
        username: getPlayerName(userId),
        text: cleaned,
        kind: "truth_answer"
      });
    } else {
      if (answerType === "photo") {
        if (!isValidMediaUrl(rawMedia, "photo")) return;
        submission = { type: "photo", mediaUrl: rawMedia, text: typeof rawText === "string" ? rawText.trim().slice(0, 120) : void 0, submittedAt: Date.now() };
      } else if (answerType === "voice") {
        if (!isValidMediaUrl(rawMedia, "voice")) return;
        submission = { type: "voice", mediaUrl: rawMedia, submittedAt: Date.now() };
      } else if (answerType === "done") {
        submission = { type: "done", text: "Dare \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7!", submittedAt: Date.now() };
      } else if (answerType === "text") {
        const cleaned = typeof rawText === "string" ? rawText.trim().slice(0, 300) : "";
        if (cleaned.length < 1) return;
        submission = { type: "text", text: cleaned, submittedAt: Date.now() };
        pushChat({
          userId,
          username: getPlayerName(userId),
          text: cleaned,
          kind: "truth_answer"
        });
      }
    }
    if (!submission) return;
    clearTimers();
    currentSubmission = submission;
    votes = {};
    phase = "voting";
    phaseEndsAt = Date.now() + VOTE_TIMER_MS;
    broadcast();
    timer = setTimeout(() => {
      if (destroyed || phase !== "voting") return;
      tallyVotesAndFinish();
    }, VOTE_TIMER_MS);
    scheduleBots();
  };
  const handleVote = (userId, vote) => {
    if (destroyed || phase !== "voting") return;
    if (userId === selectedPlayerId) return;
    if (vote !== "pass" && vote !== "fail") return;
    votes[userId] = vote;
    broadcast();
    const eligible = getEligibleVoters();
    if (eligible.length > 0 && eligible.every((id) => Boolean(votes[id]))) {
      tallyVotesAndFinish();
    }
  };
  const handleSkip = (userId) => {
    if (destroyed || phase !== "choose" && phase !== "respond") return;
    if (userId !== selectedPlayerId && userId !== hostId) return;
    const stats = selectedPlayerId ? playerStats[selectedPlayerId] : null;
    if (userId === selectedPlayerId && stats && stats.skipsLeft <= 0) return;
    if (stats && userId === selectedPlayerId) {
      stats.skipsLeft = Math.max(0, stats.skipsLeft - 1);
    }
    pushChat({
      userId: "system",
      username: "MiniVerse",
      text: `${getPlayerName(selectedPlayerId)} \u098F\u0987 \u09AA\u09BE\u09B2\u09BE Skip \u0995\u09B0\u09C7\u099B\u09C7\u09A8\u0964`,
      kind: "system"
    });
    finalizeRound("skipped", 0, 0);
  };
  const handleAction = (userId, action) => {
    if (destroyed) return;
    if (!playerIds.includes(userId)) return;
    switch (action.kind) {
      case "tod_spin":
        if (phase === "idle" && (userId === spinnerPlayerId || userId === hostId)) {
          performSpin();
        }
        break;
      case "tod_set_category": {
        const cat = action.category;
        if (userId === hostId && typeof cat === "string" && VALID_CATEGORIES.includes(cat)) {
          selectedCategory = cat;
          broadcast();
        }
        break;
      }
      case "tod_choose": {
        if (typeof action.choice === "string" && VALID_CHOICES2.includes(action.choice)) {
          handleChoose(userId, action.choice);
        }
        break;
      }
      case "tod_submit": {
        handleSubmit(
          userId,
          action.answerType,
          typeof action.text === "string" ? action.text : void 0,
          typeof action.mediaUrl === "string" ? action.mediaUrl : void 0
        );
        break;
      }
      case "tod_vote": {
        if (action.vote === "pass" || action.vote === "fail") {
          handleVote(userId, action.vote);
        }
        break;
      }
      case "tod_skip": {
        handleSkip(userId);
        break;
      }
      case "tod_chat": {
        const txt = typeof action.text === "string" ? action.text.trim().slice(0, 220) : "";
        if (txt.length > 0) {
          pushChat({ userId, username: getPlayerName(userId), text: txt, kind: "chat" });
          broadcast();
        }
        break;
      }
      case "tod_add_prompt": {
        const pType = action.promptType;
        const pCat = action.category;
        const rawText = typeof action.text === "string" ? action.text.trim().slice(0, 180) : "";
        if (rawText.length >= 6 && typeof pType === "string" && VALID_CHOICES2.includes(pType) && typeof pCat === "string" && VALID_CATEGORIES.includes(pCat)) {
          if (customPrompts.length < 40) {
            customPrompts.push({
              id: `custom_${crypto2.randomUUID()}`,
              type: pType,
              category: pCat,
              text: rawText,
              isCustom: true,
              addedBy: getPlayerName(userId)
            });
            broadcast();
          }
        }
        break;
      }
      case "tod_reaction": {
        const emoji = typeof action.emoji === "string" ? action.emoji : "";
        if (TOD_REACTIONS.includes(emoji) && ctx.emitReaction) {
          ctx.emitReaction(emoji, userId, getPlayerName(userId));
        }
        break;
      }
      case "tod_end_game": {
        if (userId === hostId && phase !== "finished") {
          finishMatch();
        }
        break;
      }
      default:
        break;
    }
  };
  return {
    gameId: "truth-or-dare",
    start() {
      phase = "idle";
      turn = 1;
      spinnerPlayerId = playerIds.find((id) => !isBotId(id)) ?? playerIds[0];
      pushChat({
        userId: "system",
        username: "MiniVerse",
        text: `\u0997\u09C7\u09AE \u09B6\u09C1\u09B0\u09C1 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7! \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF: ${selectedCategory.toUpperCase()}`,
        kind: "system"
      });
      broadcast();
    },
    handleAction,
    getStateFor() {
      return getState();
    },
    setHostId(newHostId) {
      hostId = newHostId;
      pushChat({
        userId: "system",
        username: "MiniVerse",
        text: `${getPlayerName(newHostId)} \u098F\u0996\u09A8 \u09A8\u09A4\u09C1\u09A8 \u09B9\u09CB\u09B8\u09CD\u099F!`,
        kind: "system"
      });
      broadcast();
    },
    handlePlayerLeft(leftUserId) {
      if (destroyed || phase === "finished") return;
      if (selectedPlayerId === leftUserId && (phase === "choose" || phase === "respond" || phase === "voting")) {
        pushChat({
          userId: "system",
          username: "MiniVerse",
          text: `${getPlayerName(leftUserId)} \u09B0\u09C1\u09AE \u099B\u09C7\u09A1\u09BC\u09C7\u099B\u09C7\u09A8 \u2014 \u09AA\u09B0\u09C7\u09B0 \u09B0\u09BE\u0989\u09A8\u09CD\u09A1\u09C7 \u09AF\u09BE\u0993\u09AF\u09BC\u09BE \u09B9\u099A\u09CD\u099B\u09C7\u0964`,
          kind: "system"
        });
        finalizeRound("skipped", 0, 0);
      } else if (phase === "voting") {
        const eligible = getEligibleVoters();
        if (eligible.length > 0 && eligible.every((id) => Boolean(votes[id]))) {
          tallyVotesAndFinish();
        }
      } else if (phase === "idle" && spinnerPlayerId === leftUserId) {
        const connected = getActiveConnectedPlayers();
        spinnerPlayerId = connected.find((id) => !isBotId(id)) ?? hostId;
        broadcast();
      }
    },
    forfeit(_disconnectedUserId) {
      return {
        scores: computeScores(),
        winnerId,
        isDraw,
        modeLabel: `${playerIds.length} Players \xB7 ${selectedCategory}`
      };
    },
    destroy() {
      destroyed = true;
      clearTimers();
    }
  };
}

// server/games/index.ts
var GAME_SESSION_FACTORIES = {
  "quiz-battle": createQuizBattleSession,
  rps: createRpsSession,
  "truth-or-dare": createTruthOrDareSession
};
function isValidGameId(value) {
  return value === "quiz-battle" || value === "rps" || value === "truth-or-dare";
}

// server/multiplayer.ts
var VALID_TOD_CATEGORIES = ["friends", "family", "funny"];
var DISCONNECT_GRACE_MS = 3e4;
var ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateRoomCode(existing) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = "";
    for (let i = 0; i < 6; i += 1) {
      code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto3.randomBytes(3).toString("hex").toUpperCase();
}
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}
var MultiplayerHub = class {
  constructor(httpServer) {
    this.socketsByUser = /* @__PURE__ */ new Map();
    this.userBySocket = /* @__PURE__ */ new Map();
    this.rooms = /* @__PURE__ */ new Map();
    this.roomCodeByUser = /* @__PURE__ */ new Map();
    this.queue = /* @__PURE__ */ new Map();
    this.invites = /* @__PURE__ */ new Map();
    this.disconnectTimers = /* @__PURE__ */ new Map();
    this.getPresence = (userId) => {
      if (userId === BOT_USER_ID) return { status: "online", activeGame: null };
      const socks = this.socketsByUser.get(userId);
      if (!socks || socks.size === 0) return { status: "offline", activeGame: null };
      const code = this.roomCodeByUser.get(userId);
      if (code) {
        const room = this.rooms.get(code);
        if (room && (room.status === "playing" || room.status === "starting")) {
          return { status: "in-match", activeGame: room.gameId };
        }
      }
      return { status: "online", activeGame: null };
    };
    this.wss = new WebSocketServer({ server: httpServer, path: "/ws", maxPayload: 1024 * 1024 });
    this.wss.on("connection", (ws, req) => this.handleConnection(ws, req.headers.cookie));
    setInterval(() => {
      for (const ticket of this.queue.values()) {
        const elapsedSec = Math.floor((Date.now() - ticket.joinedAt) / 1e3);
        this.sendToUser(ticket.userId, {
          type: "queue:status",
          searching: true,
          gameId: ticket.gameId,
          bestOf: ticket.bestOf,
          elapsedSec
        });
      }
    }, 1e3);
  }
  getPresenceCounts() {
    const onlineCount = this.socketsByUser.size;
    let inMatchCount = 0;
    for (const uid of this.socketsByUser.keys()) {
      if (this.getPresence(uid).status === "in-match") inMatchCount += 1;
    }
    return { onlineCount, inMatchCount };
  }
  maxPlayersForGame(gameId) {
    return gameId === "truth-or-dare" ? 8 : 2;
  }
  getPublicRooms() {
    return [...this.rooms.values()].filter(
      (r) => !r.isPrivate && !r.isPractice && r.status === "waiting" && r.players.length < this.maxPlayersForGame(r.gameId)
    ).sort((a, b) => b.createdAt - a.createdAt).slice(0, 20).map((r) => this.toRoomPublic(r));
  }
  getRoomPreview(code) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const room = this.rooms.get(clean);
    if (!room || room.isPractice) return null;
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    return {
      code: room.code,
      gameId: room.gameId,
      hostName: host?.username ?? "A friend",
      playerCount: room.players.length,
      maxPlayers: this.maxPlayersForGame(room.gameId),
      status: room.status
    };
  }
  notifyFriendsChanged(userIds) {
    for (const uid of userIds) {
      this.sendToUser(uid, { type: "friends:changed" });
    }
  }
  toRoomPublic(room) {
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
      todCategory: room.todCategory
    };
  }
  send(ws, msg) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }
  sendToUser(userId, msg) {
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
  broadcastAll(msg) {
    const raw = JSON.stringify(msg);
    for (const set of this.socketsByUser.values()) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(raw);
        }
      }
    }
  }
  broadcastPresenceStats() {
    const counts = this.getPresenceCounts();
    this.broadcastAll({ type: "presence:stats", ...counts });
  }
  broadcastUserPresence(userId) {
    const p = this.getPresence(userId);
    this.broadcastAll({
      type: "presence:update",
      userId,
      onlineStatus: p.status,
      activeGame: p.activeGame
    });
  }
  broadcastPublicRooms() {
    this.broadcastAll({ type: "rooms:list", rooms: this.getPublicRooms() });
  }
  broadcastRoomState(room) {
    const pub = this.toRoomPublic(room);
    for (const p of room.players) {
      this.sendToUser(p.id, { type: "room:state", room: pub });
    }
  }
  handleConnection(ws, cookieHeader) {
    const cookies = parseCookies(cookieHeader);
    if (cookies.mv_session) {
      const uid = verifyToken(cookies.mv_session);
      if (uid) {
        this.bindAuthenticatedSocket(ws, uid);
      }
    }
    ws.on("message", (data) => {
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
      if (msg.type === "auth") {
        const uid = verifyToken(msg.token);
        if (!uid) {
          if (this.userBySocket.has(ws)) {
            return;
          }
          this.send(ws, { type: "auth:error", message: "Refreshing session..." });
          return;
        }
        this.bindAuthenticatedSocket(ws, uid);
        return;
      }
      const userId = this.userBySocket.get(ws);
      if (!userId) {
        this.send(ws, { type: "auth:error", message: "Refreshing session..." });
        return;
      }
      this.handleMessage(userId, ws, msg);
    });
    ws.on("close", () => this.handleDisconnect(ws));
    ws.on("error", () => this.handleDisconnect(ws));
  }
  bindAuthenticatedSocket(ws, userId) {
    const existingUser = this.userBySocket.get(ws);
    if (existingUser === userId) return;
    if (existingUser) {
      this.socketsByUser.get(existingUser)?.delete(ws);
    }
    this.userBySocket.set(ws, userId);
    let set = this.socketsByUser.get(userId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.socketsByUser.set(userId, set);
    }
    set.add(ws);
    touchLastSeen(userId);
    const pendingTimer = this.disconnectTimers.get(userId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(userId);
    }
    const counts = this.getPresenceCounts();
    this.send(ws, { type: "auth:ok", userId, onlineCount: counts.onlineCount });
    this.send(ws, { type: "rooms:list", rooms: this.getPublicRooms() });
    this.broadcastPresenceStats();
    this.broadcastUserPresence(userId);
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
              this.sendToUser(other.id, { type: "match:opponent_reconnected" });
            }
          }
        } else {
          this.send(ws, { type: "room:state", room: this.toRoomPublic(room) });
        }
        if (room.session) {
          this.send(ws, { type: "match:state", state: room.session.getStateFor(userId) });
        }
      }
    }
    const queued = this.queue.get(userId);
    if (queued) {
      this.send(ws, {
        type: "queue:status",
        searching: true,
        gameId: queued.gameId,
        bestOf: queued.bestOf,
        elapsedSec: Math.floor((Date.now() - queued.joinedAt) / 1e3)
      });
    }
  }
  handleDisconnect(ws) {
    const userId = this.userBySocket.get(ws);
    if (!userId) return;
    this.userBySocket.delete(ws);
    const set = this.socketsByUser.get(userId);
    if (set) {
      set.delete(ws);
      if (set.size > 0) return;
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
    if (room.status === "playing" || room.status === "starting") {
      if (room.isPractice) {
        this.destroyRoom(room.code);
        return;
      }
      if (room.gameId !== "truth-or-dare") {
        for (const other of room.players) {
          if (other.id !== userId) {
            this.sendToUser(other.id, {
              type: "match:opponent_disconnected",
              secondsLeft: Math.round(DISCONNECT_GRACE_MS / 1e3)
            });
          }
        }
      } else {
        for (const other of room.players) {
          if (other.id !== userId && other.connected) {
            this.sendToUser(other.id, {
              type: "toast",
              level: "info",
              message: `${player.username} disconnected (30s to reconnect).`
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
        if (p && !p.connected && (current.status === "playing" || current.status === "starting")) {
          if (current.gameId === "truth-or-dare") {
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
    } else if (room.status === "waiting") {
      this.leaveRoom(userId);
    }
  }
  handleMessage(userId, ws, msg) {
    switch (msg.type) {
      case "presence:ping":
        touchLastSeen(userId);
        break;
      case "queue:join":
        if (!isValidGameId(msg.gameId)) return;
        this.joinQueue(userId, msg.gameId, msg.bestOf === 5 ? 5 : 3);
        break;
      case "queue:leave":
        this.leaveQueue(userId);
        break;
      case "room:create":
        if (!isValidGameId(msg.gameId)) return;
        this.createRoom(
          userId,
          msg.gameId,
          Boolean(msg.isPrivate),
          msg.bestOf === 5 ? 5 : 3,
          false,
          VALID_TOD_CATEGORIES.includes(msg.todCategory) ? msg.todCategory : "funny"
        );
        break;
      case "room:practice":
        if (!isValidGameId(msg.gameId)) return;
        this.createRoom(
          userId,
          msg.gameId,
          true,
          msg.bestOf === 5 ? 5 : 3,
          true,
          VALID_TOD_CATEGORIES.includes(msg.todCategory) ? msg.todCategory : "funny"
        );
        break;
      case "room:set_category": {
        const code = this.roomCodeByUser.get(userId);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.gameId !== "truth-or-dare" || room.hostId !== userId || room.status !== "waiting") return;
        if (VALID_TOD_CATEGORIES.includes(msg.category)) {
          room.todCategory = msg.category;
          this.broadcastRoomState(room);
        }
        break;
      }
      case "room:update_name": {
        if (typeof msg.username !== "string") return;
        const res = updateUserProfile(userId, { username: msg.username });
        if (!res.ok) {
          this.send(ws, { type: "toast", level: "error", message: res.error });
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
      case "room:join":
        if (typeof msg.code !== "string") return;
        this.joinRoomByCode(userId, msg.code.trim().toUpperCase());
        break;
      case "room:leave":
        this.leaveRoom(userId);
        break;
      case "room:ready":
        this.setPlayerReady(userId, Boolean(msg.ready));
        break;
      case "room:start":
        this.startRoomMatch(userId);
        break;
      case "room:rematch":
        this.voteRematch(userId);
        break;
      case "invite:send":
        if (!isValidGameId(msg.gameId) || typeof msg.toUserId !== "string") return;
        this.sendInvite(userId, msg.toUserId, msg.gameId, msg.roomCode, msg.bestOf === 5 ? 5 : 3);
        break;
      case "invite:respond":
        if (typeof msg.inviteId !== "string") return;
        this.respondInvite(userId, msg.inviteId, Boolean(msg.accept));
        break;
      case "game:action": {
        const code = this.roomCodeByUser.get(userId);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || !room.session) return;
        if (msg.action && typeof msg.action === "object") {
          room.session.handleAction(userId, msg.action);
        }
        break;
      }
      default:
        this.send(ws, { type: "toast", level: "error", message: "Unsupported action." });
    }
  }
  toRoomPlayer(userId, ready = false) {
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
      isBot: pub.isBot
    };
  }
  joinQueue(userId, gameId, bestOf) {
    this.leaveRoom(userId);
    this.queue.delete(userId);
    const matchTicket = [...this.queue.values()].find(
      (t) => t.userId !== userId && t.gameId === gameId && (gameId !== "rps" || t.bestOf === bestOf) && this.socketsByUser.has(t.userId)
    );
    if (matchTicket) {
      this.queue.delete(matchTicket.userId);
      this.sendToUser(matchTicket.userId, { type: "queue:status", searching: false, gameId: null, elapsedSec: 0 });
      this.sendToUser(userId, { type: "queue:status", searching: false, gameId: null, elapsedSec: 0 });
      const p1 = this.toRoomPlayer(matchTicket.userId, true);
      const p2 = this.toRoomPlayer(userId, true);
      if (!p1 || !p2) return;
      const code = generateRoomCode(new Set(this.rooms.keys()));
      const room = {
        code,
        gameId,
        hostId: p1.id,
        isPrivate: true,
        bestOf,
        status: "waiting",
        players: [p1, p2],
        createdAt: Date.now(),
        isPractice: false,
        session: null,
        rematchVotes: /* @__PURE__ */ new Set()
      };
      this.rooms.set(code, room);
      this.roomCodeByUser.set(p1.id, code);
      this.roomCodeByUser.set(p2.id, code);
      this.broadcastRoomState(room);
      this.launchSession(room);
      return;
    }
    this.queue.set(userId, { userId, gameId, bestOf, joinedAt: Date.now() });
    this.sendToUser(userId, { type: "queue:status", searching: true, gameId, bestOf, elapsedSec: 0 });
  }
  leaveQueue(userId) {
    if (!this.queue.has(userId)) return;
    this.queue.delete(userId);
    this.sendToUser(userId, { type: "queue:status", searching: false, gameId: null, elapsedSec: 0 });
  }
  createRoom(userId, gameId, isPrivate, bestOf, isPractice, todCategory = "funny") {
    this.leaveQueue(userId);
    this.leaveRoom(userId);
    const host = this.toRoomPlayer(userId, true);
    if (!host) return null;
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const players = [host];
    if (isPractice) {
      if (gameId === "truth-or-dare") {
        players.push(
          {
            id: `${BOT_USER_ID}_a`,
            playerId: "MV-B1",
            username: "NovaBot",
            avatarId: "phoenix",
            level: 4,
            ready: true,
            connected: true,
            isBot: true
          },
          {
            id: `${BOT_USER_ID}_b`,
            playerId: "MV-B2",
            username: "EchoBot",
            avatarId: "prism",
            level: 6,
            ready: true,
            connected: true,
            isBot: true
          }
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
          isBot: true
        });
      }
    }
    const room = {
      code,
      gameId,
      hostId: userId,
      isPrivate: isPractice ? true : isPrivate,
      bestOf,
      status: "waiting",
      players,
      createdAt: Date.now(),
      isPractice,
      session: null,
      rematchVotes: /* @__PURE__ */ new Set(),
      todCategory: gameId === "truth-or-dare" ? todCategory : void 0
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
  joinRoomByCode(userId, code) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const room = this.rooms.get(clean);
    if (!room) {
      this.sendToUser(userId, { type: "toast", level: "error", message: `Room ${clean} not found.` });
      return;
    }
    if (room.players.some((p) => p.id === userId)) {
      const pl = room.players.find((p) => p.id === userId);
      if (pl) pl.connected = true;
      this.broadcastRoomState(room);
      if (room.session) {
        this.sendToUser(userId, { type: "match:state", state: room.session.getStateFor(userId) });
      }
      return;
    }
    const maxPlayers = this.maxPlayersForGame(room.gameId);
    if (room.players.length >= maxPlayers || room.status !== "waiting") {
      this.sendToUser(userId, { type: "toast", level: "error", message: "That room is already full or active." });
      return;
    }
    this.leaveQueue(userId);
    this.leaveRoom(userId);
    const joiner = this.toRoomPlayer(userId, room.gameId !== "truth-or-dare");
    if (!joiner) return;
    room.players.push(joiner);
    this.roomCodeByUser.set(userId, room.code);
    this.broadcastRoomState(room);
    this.broadcastPublicRooms();
    this.sendToUser(room.hostId, {
      type: "toast",
      level: "success",
      message: `${joiner.username} joined your room.`
    });
  }
  leaveRoom(userId) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    this.roomCodeByUser.delete(userId);
    this.sendToUser(userId, { type: "room:state", room: null });
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.session && (room.status === "playing" || room.status === "starting") && !room.isPractice) {
      if (room.gameId === "truth-or-dare") {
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
      room.status = "waiting";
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
  destroyRoom(code) {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.session) {
      room.session.destroy();
      room.session = null;
    }
    for (const p of room.players) {
      if (this.roomCodeByUser.get(p.id) === code) {
        this.roomCodeByUser.delete(p.id);
        this.sendToUser(p.id, { type: "room:state", room: null });
      }
    }
    this.rooms.delete(code);
    this.broadcastPublicRooms();
    this.broadcastPresenceStats();
  }
  setPlayerReady(userId, ready) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== "waiting") return;
    const p = room.players.find((pl) => pl.id === userId);
    if (!p) return;
    p.ready = ready;
    this.broadcastRoomState(room);
    if (room.gameId !== "truth-or-dare" && room.players.length === 2 && room.players.every((pl) => pl.ready)) {
      this.launchSession(room);
    }
  }
  startRoomMatch(userId) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== "waiting") return;
    if (room.hostId !== userId) return;
    if (room.players.length < 2) {
      this.sendToUser(userId, { type: "toast", level: "error", message: "Waiting for a second player to join." });
      return;
    }
    this.launchSession(room);
  }
  voteRematch(userId) {
    const code = this.roomCodeByUser.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.status !== "finished") return;
    if (room.players.length < 2) return;
    room.rematchVotes.add(userId);
    if (room.isPractice) {
      this.launchSession(room);
      return;
    }
    const other = room.players.find((p) => p.id !== userId);
    if (other && !room.rematchVotes.has(other.id)) {
      this.sendToUser(other.id, { type: "toast", level: "info", message: "Rematch requested!" });
    }
    const needed = room.gameId === "truth-or-dare" ? Math.min(2, room.players.filter((p) => !p.isBot).length) : 2;
    if (room.rematchVotes.size >= needed) {
      room.rematchVotes.clear();
      this.launchSession(room);
    }
  }
  launchSession(room) {
    if (room.session) {
      room.session.destroy();
      room.session = null;
    }
    room.status = "playing";
    room.rematchVotes.clear();
    const factory = GAME_SESSION_FACTORIES[room.gameId];
    const playerIds = room.players.map((p) => p.id);
    const playerNames = Object.fromEntries(room.players.map((p) => [p.id, p.username]));
    const session = factory({
      gameId: room.gameId,
      players: playerIds,
      hostId: room.hostId,
      initialCategory: room.todCategory ?? "funny",
      playerNames,
      bestOf: room.bestOf,
      isPractice: room.isPractice,
      getConnectedIds: () => room.players.filter((p) => p.connected).map((p) => p.id),
      emitState: (forUserId, state) => {
        this.sendToUser(forUserId, { type: "match:state", state });
      },
      emitReaction: (emoji, userId, username) => {
        const reaction = {
          id: crypto3.randomUUID(),
          emoji,
          userId,
          username,
          createdAt: Date.now()
        };
        for (const pl of room.players) {
          this.sendToUser(pl.id, { type: "tod:reaction", reaction });
        }
      },
      onFinish: (result) => {
        room.status = "finished";
        let recorded;
        if (room.gameId === "truth-or-dare") {
          recorded = recordPartyMatchResult({
            gameId: room.gameId,
            modeLabel: result.modeLabel,
            playerIds,
            scores: result.scores,
            winnerId: result.winnerId,
            isDraw: result.isDraw,
            isPractice: room.isPractice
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
            isPractice: room.isPractice
          });
        }
        for (const pl of room.players) {
          if (pl.id.startsWith(BOT_USER_ID)) continue;
          const updatedUser = toPublicUser(pl.id, this.getPresence);
          if (updatedUser) {
            this.sendToUser(pl.id, {
              type: "match:finished_stats",
              user: updatedUser,
              unlockedAchievements: recorded.unlockedByPlayer[pl.id] ?? [],
              xpEarned: recorded.xpByPlayer[pl.id] ?? 0
            });
          }
          this.broadcastUserPresence(pl.id);
        }
        this.broadcastRoomState(room);
        this.broadcastPresenceStats();
        return { xpEarned: recorded.xpByPlayer };
      }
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
  sendInvite(fromUserId, toUserId, gameId, roomCode, bestOf) {
    if (fromUserId === toUserId) return;
    if (!this.socketsByUser.has(toUserId)) {
      this.sendToUser(fromUserId, { type: "toast", level: "error", message: "That player is currently offline." });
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
    const invite = {
      id: crypto3.randomUUID(),
      roomCode: targetCode,
      gameId,
      bestOf,
      from: fromUser,
      createdAt: Date.now()
    };
    this.invites.set(invite.id, invite);
    setTimeout(() => this.invites.delete(invite.id), 45e3);
    this.sendToUser(toUserId, { type: "invite:received", invite });
    this.sendToUser(fromUserId, { type: "toast", level: "success", message: "Match invite sent." });
  }
  respondInvite(userId, inviteId, accept) {
    const invite = this.invites.get(inviteId);
    if (!invite) {
      if (accept) {
        this.sendToUser(userId, { type: "toast", level: "error", message: "Invite has expired." });
      }
      return;
    }
    this.invites.delete(inviteId);
    if (!accept) {
      const me = toPublicUser(userId, this.getPresence);
      this.sendToUser(invite.from.id, {
        type: "invite:declined",
        byUsername: me?.username || "Player"
      });
      return;
    }
    this.joinRoomByCode(userId, invite.roomCode);
  }
};

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
function parseCookies2(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}
function setSessionCookie(req, res, token) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const parts = [
    `mv_session=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${60 * 60 * 24 * 14}`
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const parts = ["mv_session=", "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function extractToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies2(req.headers.cookie);
  return cookies.mv_session || null;
}
function verifyMutationOrigin(req) {
  if (req.headers.authorization?.startsWith("Bearer ")) return true;
  if (req.headers["x-requested-with"] === "MiniVerse") return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "");
    return originHost === expectedHost;
  } catch {
    return false;
  }
}
function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  let raw = "";
  if (typeof fwd === "string" && fwd.trim()) {
    raw = fwd.split(",")[0].trim();
  } else if (Array.isArray(fwd) && fwd.length > 0) {
    raw = String(fwd[0]).split(",")[0].trim();
  } else {
    raw = String(req.ip || req.socket.remoteAddress || "").trim();
  }
  const normalized = raw.replace(/^::ffff:/i, "").trim();
  if (!normalized || !/^[0-9a-fA-F.:]+$/.test(normalized)) {
    return "unknown";
  }
  return normalized.toLowerCase();
}
function resolveRequestSession(req, res) {
  const existingToken = extractToken(req);
  const existingUid = existingToken ? verifyToken(existingToken) : null;
  if (existingToken && existingUid) {
    return { userId: existingUid, token: existingToken, isDeviceAuto: false };
  }
  const device = getOrCreateDeviceAccount(getClientIp(req));
  setSessionCookie(req, res, device.token);
  return { userId: device.userId, token: device.token, isDeviceAuto: true };
}
async function start() {
  console.log(`Starting MiniVerse server (mode: ${IS_PROD ? "production" : "development"}, port: ${PORT})...`);
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));
  const server = http.createServer(app);
  const hub = new MultiplayerHub(server);
  const requireAuth = (req, res, next) => {
    const token = extractToken(req);
    const uid = token ? verifyToken(token) : null;
    if (!uid) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !verifyMutationOrigin(req)) {
      res.status(403).json({ error: "Origin mismatch." });
      return;
    }
    req.userId = uid;
    next();
  };
  let activeStorage = "local";
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, storage: activeStorage });
  });
  app.get("/api/meta", (_req, res) => {
    res.json({
      games: GAME_REGISTRY,
      achievements: ACHIEVEMENTS,
      presence: hub.getPresenceCounts()
    });
  });
  app.get("/api/rooms", (_req, res) => {
    res.json({ rooms: hub.getPublicRooms() });
  });
  app.post("/api/auth/signup", (req, res) => {
    const { email, username, password, avatarId } = req.body ?? {};
    if (typeof email !== "string" || typeof username !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Missing required fields." });
      return;
    }
    const result = createUserAccount({ email, username, password, avatarId });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(result.userId, hub.getPresence);
    setSessionCookie(req, res, result.token);
    res.status(201).json({ user, token: result.token });
  });
  app.post("/api/auth/login", (req, res) => {
    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Enter your email or username and password." });
      return;
    }
    const result = authenticateUser(identifier, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(result.userId, hub.getPresence);
    setSessionCookie(req, res, result.token);
    res.json({ user, token: result.token });
  });
  app.post("/api/auth/guest", (req, res) => {
    const desiredName = typeof req.body?.username === "string" ? req.body.username : void 0;
    const { userId, token } = createGuestAccount(desiredName);
    const user = getPrivateUser(userId, hub.getPresence);
    setSessionCookie(req, res, token);
    res.status(201).json({ user, token });
  });
  app.post("/api/auth/device", (req, res) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: "Origin mismatch." });
      return;
    }
    const device = getOrCreateDeviceAccount(getClientIp(req));
    const user = getPrivateUser(device.userId, hub.getPresence);
    setSessionCookie(req, res, device.token);
    res.json({
      user,
      token: device.token,
      dailyReward: getDailyRewardInfo(device.userId)
    });
  });
  app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });
  app.get("/api/auth/me", (req, res) => {
    const session = resolveRequestSession(req, res);
    const user = getPrivateUser(session.userId, hub.getPresence);
    if (!user) {
      res.status(500).json({ error: "Could not initialize player profile." });
      return;
    }
    res.json({
      user,
      token: session.token,
      dailyReward: getDailyRewardInfo(session.userId),
      isDeviceAuto: session.isDeviceAuto
    });
  });
  app.patch("/api/profile", requireAuth, (req, res) => {
    const { username, avatarId } = req.body ?? {};
    const patch = {};
    if (typeof username === "string") patch.username = username;
    if (typeof avatarId === "string") patch.avatarId = avatarId;
    const result = updateUserProfile(req.userId, patch);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(req.userId, hub.getPresence);
    res.json({ user });
  });
  app.get("/api/history", requireAuth, (req, res) => {
    res.json({ matches: getMatchHistory(req.userId) });
  });
  app.get("/api/daily-reward", requireAuth, (req, res) => {
    res.json({ dailyReward: getDailyRewardInfo(req.userId) });
  });
  app.post("/api/daily-reward/claim", requireAuth, (req, res) => {
    const result = claimDailyReward(req.userId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(req.userId, hub.getPresence);
    res.json({
      xpEarned: result.xpEarned,
      unlockedAchievements: result.unlockedAchievements,
      dailyReward: result.info,
      user
    });
  });
  app.get("/api/leaderboard", (req, res) => {
    const sortParam = String(req.query.sort || "xp");
    const sortBy = ["xp", "wins", "quiz", "rps"].includes(sortParam) ? sortParam : "xp";
    res.json({ players: getLeaderboard(hub.getPresence, sortBy) });
  });
  app.get("/api/friends", requireAuth, (req, res) => {
    res.json(getFriendsOverview(req.userId, hub.getPresence));
  });
  app.get("/api/players/search", requireAuth, (req, res) => {
    const q = String(req.query.q || "").slice(0, 40);
    res.json({ players: searchPlayers(q, req.userId, hub.getPresence) });
  });
  app.post("/api/friends/request", requireAuth, (req, res) => {
    const toUserId = req.body?.toUserId;
    if (typeof toUserId !== "string") {
      res.status(400).json({ error: "Invalid player." });
      return;
    }
    const result = sendFriendRequest(req.userId, toUserId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    hub.notifyFriendsChanged([req.userId, toUserId]);
    res.json({ ok: true });
  });
  app.post("/api/friends/accept", requireAuth, (req, res) => {
    const requestId = req.body?.requestId;
    if (typeof requestId !== "string") {
      res.status(400).json({ error: "Invalid request." });
      return;
    }
    const result = acceptFriendRequest(req.userId, requestId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    hub.notifyFriendsChanged([req.userId, ...result.friendId ? [result.friendId] : []]);
    res.json({ ok: true });
  });
  app.post("/api/friends/decline", requireAuth, (req, res) => {
    const requestId = req.body?.requestId;
    if (typeof requestId !== "string") {
      res.status(400).json({ error: "Invalid request." });
      return;
    }
    declineFriendRequest(req.userId, requestId);
    hub.notifyFriendsChanged([req.userId]);
    res.json({ ok: true });
  });
  app.delete("/api/friends/:friendId", requireAuth, (req, res) => {
    const friendId = String(req.params.friendId || "");
    removeFriend(req.userId, friendId);
    hub.notifyFriendsChanged([req.userId, friendId]);
    res.json({ ok: true });
  });
  const escapeHtmlAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const getPublicOrigin = (req) => {
    const rawProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim().toLowerCase();
    const proto = rawProto === "http" ? "http" : "https";
    const rawHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    if (rawHost && /^[a-zA-Z0-9.:-]+$/.test(rawHost)) {
      return `${proto}://${rawHost}`;
    }
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl) {
      try {
        return new URL(envUrl).origin;
      } catch {
      }
    }
    return `http://localhost:${PORT}`;
  };
  const injectOpenGraphTags = (html, req) => {
    const origin = getPublicOrigin(req);
    const joinRaw = typeof req.query.join === "string" ? req.query.join : typeof req.query.room === "string" ? req.query.room : "";
    const cleanJoin = joinRaw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const roomPreview = /^[A-Z0-9]{4,8}$/.test(cleanJoin) ? hub.getRoomPreview(cleanJoin) : null;
    let title = "MiniVerse \u2014 Play Live Multiplayer Mini Games";
    let description = "Play Truth or Dare, Quiz Battle, and Rock Paper Scissors live with friends. Instant rooms, no login required.";
    let imagePath = "/og/miniverse-preview.jpg";
    let imageAlt = "MiniVerse \u2014 Truth or Dare, Quiz Battle, and Rock Paper Scissors";
    let canonicalUrl = `${origin}/`;
    if (roomPreview) {
      const gameInfo = GAME_REGISTRY.find((g) => g.id === roomPreview.gameId);
      const gameName = gameInfo?.name ?? "MiniVerse";
      title = `Join ${gameName} Room (${roomPreview.code}) \u2014 MiniVerse`;
      description = `${roomPreview.hostName} invited you to play ${gameName} (${roomPreview.playerCount}/${roomPreview.maxPlayers} players). Tap to join instantly \u2014 no login required.`;
      imagePath = `/og/${roomPreview.gameId}.jpg`;
      imageAlt = `${gameName} on MiniVerse`;
      canonicalUrl = `${origin}/?join=${encodeURIComponent(roomPreview.code)}`;
    } else if (/^[A-Z0-9]{4,8}$/.test(cleanJoin)) {
      title = `Join Room ${cleanJoin} \u2014 MiniVerse`;
      description = "Tap the invite link to jump straight into the live MiniVerse game room with your friends.";
      canonicalUrl = `${origin}/?join=${encodeURIComponent(cleanJoin)}`;
    }
    const imageUrl = `${origin}${imagePath}`;
    const ogBlock = [
      `<title>${escapeHtmlAttr(title)}</title>`,
      `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
      `<meta property="og:site_name" content="MiniVerse" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
      `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`,
      `<meta property="og:image:secure_url" content="${escapeHtmlAttr(imageUrl)}" />`,
      `<meta property="og:image:type" content="image/jpeg" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
      `<meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`,
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`
    ].join("\n    ");
    const stripped = html.replace(/<title>[\s\S]*?<\/title>\s*/gi, "").replace(/<meta\s+name="(?:description|twitter:[^"]+)"[^>]*>\s*/gi, "").replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, "").replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "");
    return stripped.replace("</head>", `    ${ogBlock}
  </head>`);
  };
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
    });
    app.get(["/", "/index.html"], async (req, res, next) => {
      try {
        const indexFile = path3.resolve(process.cwd(), "index.html");
        const template = fs3.readFileSync(indexFile, "utf-8");
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const withOg = injectOpenGraphTags(transformed, req);
        res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(withOg);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(
      "/og",
      express.static(path3.join(distDir, "og"), {
        maxAge: "7d",
        immutable: false
      })
    );
    app.use(express.static(distDir, { index: false }));
    app.get("*", (req, res) => {
      const indexFile = path3.join(distDir, "index.html");
      if (fs3.existsSync(indexFile)) {
        const template = fs3.readFileSync(indexFile, "utf-8");
        const withOg = injectOpenGraphTags(template, req);
        res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(withOg);
      } else {
        res.status(404).send("App build not found.");
      }
    });
  }
  const initResult = await initStore();
  activeStorage = initResult.storage;
  const shutdown = () => {
    void closeMongo().finally(() => process.exit(0));
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  server.listen(PORT, "0.0.0.0", () => {
    console.log(
      `MiniVerse server listening on http://0.0.0.0:${PORT} (storage: ${activeStorage})`
    );
  });
}
start().catch((err) => {
  console.error("Fatal MiniVerse server error:", err);
  process.exit(1);
});
