import { MongoClient, type Db } from 'mongodb';

export interface MongoSnapshotUser {
  id: string;
  playerId: string;
  email: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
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

export interface MongoSnapshotFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
}

export interface MongoSnapshotFriendship {
  userA: string;
  userB: string;
  createdAt: number;
}

export interface MongoSnapshotMatch {
  id: string;
  gameId: string;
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

export interface MongoDatabaseSnapshot {
  users: Record<string, MongoSnapshotUser>;
  friendRequests: MongoSnapshotFriendRequest[];
  friendships: MongoSnapshotFriendship[];
  matches: MongoSnapshotMatch[];
}

interface MetaDoc {
  _id: string;
  value: string;
  updatedAt: number;
}

let client: MongoClient | null = null;
let database: Db | null = null;
let activeDbName = '';

function sanitizeUri(raw: string | undefined): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function resolveDbName(): string {
  const fromEnv = process.env.MONGODB_DB_NAME?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : 'miniverse';
}

export function isMongoConfigured(): boolean {
  return sanitizeUri(process.env.MONGODB_URI).length > 0;
}

export function isMongoConnected(): boolean {
  return database !== null;
}

export function getActiveDbName(): string {
  return activeDbName;
}

export async function connectMongo(): Promise<Db | null> {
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
      serverSelectionTimeoutMS: 8000,
    });
    await nextClient.connect();
    const nextDb = nextClient.db(dbName);
    await nextDb.command({ ping: 1 });

    // Create safe, fast lookup indexes
    await Promise.all([
      nextDb.collection('users').createIndex({ email: 1 }, { sparse: true }),
      nextDb.collection('users').createIndex({ usernameLower: 1 }),
      nextDb.collection('users').createIndex({ playerId: 1 }),
      nextDb.collection('users').createIndex({ deviceKey: 1 }, { sparse: true }),
      nextDb.collection('matches').createIndex({ playedAt: -1 }),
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
    activeDbName = '';
    return null;
  }
}

export async function getOrCreateMongoSessionSecret(fallbackSecret: string): Promise<string> {
  if (!database) return fallbackSecret;
  try {
    const col = database.collection<MetaDoc>('app_meta');
    const existing = await col.findOne({ _id: 'session_secret' });
    if (existing?.value && existing.value.length >= 32) {
      return existing.value;
    }
    await col.updateOne(
      { _id: 'session_secret' },
      { $setOnInsert: { value: fallbackSecret, updatedAt: Date.now() } },
      { upsert: true },
    );
    const confirmed = await col.findOne({ _id: 'session_secret' });
    return confirmed?.value && confirmed.value.length >= 32 ? confirmed.value : fallbackSecret;
  } catch (err) {
    console.error('Could not sync session secret with MongoDB Atlas:', err);
    return fallbackSecret;
  }
}

function friendshipKey(a: string, b: string): string {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function stripMongoId<T extends Record<string, unknown>>(doc: T): Omit<T, '_id'> {
  const copy = { ...doc };
  delete copy._id;
  return copy;
}

export async function loadSnapshotFromMongo(): Promise<MongoDatabaseSnapshot | null> {
  if (!database) return null;
  try {
    const [userDocs, reqDocs, friendDocs, matchDocs] = await Promise.all([
      database.collection<MongoSnapshotUser & { _id: string }>('users').find({}).toArray(),
      database.collection<MongoSnapshotFriendRequest & { _id: string }>('friend_requests').find({}).toArray(),
      database.collection<MongoSnapshotFriendship & { _id: string }>('friendships').find({}).toArray(),
      database
        .collection<MongoSnapshotMatch & { _id: string }>('matches')
        .find({})
        .sort({ playedAt: -1 })
        .limit(500)
        .toArray(),
    ]);

    const users: Record<string, MongoSnapshotUser> = {};
    for (const doc of userDocs) {
      const clean = stripMongoId(doc) as MongoSnapshotUser;
      if (clean.id) users[clean.id] = clean;
    }

    return {
      users,
      friendRequests: reqDocs.map((d) => stripMongoId(d) as MongoSnapshotFriendRequest),
      friendships: friendDocs.map((d) => stripMongoId(d) as MongoSnapshotFriendship),
      matches: matchDocs.map((d) => stripMongoId(d) as MongoSnapshotMatch),
    };
  } catch (err) {
    console.error('Failed to load snapshot from MongoDB Atlas:', err);
    return null;
  }
}

let syncInFlight: Promise<void> | null = null;
let pendingSnapshot: MongoDatabaseSnapshot | null = null;

async function writeSnapshotNow(snapshot: MongoDatabaseSnapshot): Promise<void> {
  if (!database) return;

  const usersCol = database.collection<MongoSnapshotUser & { _id: string }>('users');
  const reqCol = database.collection<MongoSnapshotFriendRequest & { _id: string }>('friend_requests');
  const friendCol = database.collection<MongoSnapshotFriendship & { _id: string }>('friendships');
  const matchCol = database.collection<MongoSnapshotMatch & { _id: string }>('matches');

  const userEntries = Object.values(snapshot.users);
  if (userEntries.length > 0) {
    await usersCol.bulkWrite(
      userEntries.map((u) => ({
        replaceOne: {
          filter: { _id: u.id },
          replacement: { ...u, _id: u.id },
          upsert: true,
        },
      })),
      { ordered: false },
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
          upsert: true,
        },
      })),
      { ordered: false },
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
            upsert: true,
          },
        };
      }),
      { ordered: false },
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
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
}

export function queueMongoSync(snapshot: MongoDatabaseSnapshot): void {
  if (!database) return;
  pendingSnapshot = {
    users: Object.fromEntries(
      Object.entries(snapshot.users).map(([id, u]) => [id, { ...u, achievements: [...u.achievements] }]),
    ),
    friendRequests: snapshot.friendRequests.map((r) => ({ ...r })),
    friendships: snapshot.friendships.map((f) => ({ ...f })),
    matches: snapshot.matches.map((m) => ({ ...m })),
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
      console.error('MongoDB Atlas sync failed:', err);
    } finally {
      syncInFlight = null;
    }
  })();
}

export async function flushMongoSync(): Promise<void> {
  if (syncInFlight) {
    await syncInFlight;
  }
}

export async function closeMongo(): Promise<void> {
  await flushMongoSync();
  if (client) {
    await client.close();
    client = null;
    database = null;
    activeDbName = '';
  }
}
