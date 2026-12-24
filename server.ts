import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ACHIEVEMENTS, GAME_REGISTRY } from './src/shared/games.ts';
import { MultiplayerHub } from './server/multiplayer.ts';
import { closeMongo } from './server/mongo.ts';
import {
  acceptFriendRequest,
  authenticateUser,
  claimDailyReward,
  createGuestAccount,
  createUserAccount,
  declineFriendRequest,
  getDailyRewardInfo,
  getFriendsOverview,
  getLeaderboard,
  getMatchHistory,
  getOrCreateDeviceAccount,
  getPrivateUser,
  initStore,
  removeFriend,
  searchPlayers,
  sendFriendRequest,
  updateUserProfile,
  verifyToken,
} from './server/store.ts';

interface AuthedRequest extends Request {
  userId?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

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

function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `mv_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 14}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = ['mv_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.mv_session || null;
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'MiniVerse') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof fwd === 'string' && fwd.trim()) {
    raw = fwd.split(',')[0].trim();
  } else if (Array.isArray(fwd) && fwd.length > 0) {
    raw = String(fwd[0]).split(',')[0].trim();
  } else {
    raw = String(req.ip || req.socket.remoteAddress || '').trim();
  }
  const normalized = raw.replace(/^::ffff:/i, '').trim();
  if (!normalized || !/^[0-9a-fA-F.:]+$/.test(normalized)) {
    return 'unknown';
  }
  return normalized.toLowerCase();
}

function resolveRequestSession(
  req: Request,
  res: Response,
): { userId: string; token: string; isDeviceAuto: boolean } {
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
  console.log(`Starting MiniVerse server (mode: ${IS_PROD ? 'production' : 'development'}, port: ${PORT})...`);
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const hub = new MultiplayerHub(server);

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractToken(req);
    const uid = token ? verifyToken(token) : null;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'Origin mismatch.' });
      return;
    }
    req.userId = uid;
    next();
  };

  // --- Health & public catalog ---
  let activeStorage: 'mongodb' | 'local' = 'local';
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: activeStorage });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      games: GAME_REGISTRY,
      achievements: ACHIEVEMENTS,
      presence: hub.getPresenceCounts(),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: hub.getPublicRooms() });
  });

  // --- Authentication ---
  app.post('/api/auth/signup', (req, res) => {
    const { email, username, password, avatarId } = req.body ?? {};
    if (typeof email !== 'string' || typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Missing required fields.' });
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

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Enter your email or username and password.' });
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

  app.post('/api/auth/guest', (req, res) => {
    const desiredName = typeof req.body?.username === 'string' ? req.body.username : undefined;
    const { userId, token } = createGuestAccount(desiredName);
    const user = getPrivateUser(userId, hub.getPresence);
    setSessionCookie(req, res, token);
    res.status(201).json({ user, token });
  });

  app.post('/api/auth/device', (req, res) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'Origin mismatch.' });
      return;
    }
    const device = getOrCreateDeviceAccount(getClientIp(req));
    const user = getPrivateUser(device.userId, hub.getPresence);
    setSessionCookie(req, res, device.token);
    res.json({
      user,
      token: device.token,
      dailyReward: getDailyRewardInfo(device.userId),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const session = resolveRequestSession(req, res);
    const user = getPrivateUser(session.userId, hub.getPresence);
    if (!user) {
      res.status(500).json({ error: 'Could not initialize player profile.' });
      return;
    }
    res.json({
      user,
      token: session.token,
      dailyReward: getDailyRewardInfo(session.userId),
      isDeviceAuto: session.isDeviceAuto,
    });
  });

  // --- Profile & Progression ---
  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const { username, avatarId } = req.body ?? {};
    const patch: { username?: string; avatarId?: string } = {};
    if (typeof username === 'string') patch.username = username;
    if (typeof avatarId === 'string') patch.avatarId = avatarId;
    const result = updateUserProfile(req.userId!, patch);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(req.userId!, hub.getPresence);
    res.json({ user });
  });

  app.get('/api/history', requireAuth, (req: AuthedRequest, res) => {
    res.json({ matches: getMatchHistory(req.userId!) });
  });

  app.get('/api/daily-reward', requireAuth, (req: AuthedRequest, res) => {
    res.json({ dailyReward: getDailyRewardInfo(req.userId!) });
  });

  app.post('/api/daily-reward/claim', requireAuth, (req: AuthedRequest, res) => {
    const result = claimDailyReward(req.userId!);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const user = getPrivateUser(req.userId!, hub.getPresence);
    res.json({
      xpEarned: result.xpEarned,
      unlockedAchievements: result.unlockedAchievements,
      dailyReward: result.info,
      user,
    });
  });

  // --- Leaderboard ---
  app.get('/api/leaderboard', (req, res) => {
    const sortParam = String(req.query.sort || 'xp');
    const sortBy = ['xp', 'wins', 'quiz', 'rps'].includes(sortParam)
      ? (sortParam as 'xp' | 'wins' | 'quiz' | 'rps')
      : 'xp';
    res.json({ players: getLeaderboard(hub.getPresence, sortBy) });
  });

  // --- Friends ---
  app.get('/api/friends', requireAuth, (req: AuthedRequest, res) => {
    res.json(getFriendsOverview(req.userId!, hub.getPresence));
  });

  app.get('/api/players/search', requireAuth, (req: AuthedRequest, res) => {
    const q = String(req.query.q || '').slice(0, 40);
    res.json({ players: searchPlayers(q, req.userId!, hub.getPresence) });
  });

  app.post('/api/friends/request', requireAuth, (req: AuthedRequest, res) => {
    const toUserId = req.body?.toUserId;
    if (typeof toUserId !== 'string') {
      res.status(400).json({ error: 'Invalid player.' });
      return;
    }
    const result = sendFriendRequest(req.userId!, toUserId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    hub.notifyFriendsChanged([req.userId!, toUserId]);
    res.json({ ok: true });
  });

  app.post('/api/friends/accept', requireAuth, (req: AuthedRequest, res) => {
    const requestId = req.body?.requestId;
    if (typeof requestId !== 'string') {
      res.status(400).json({ error: 'Invalid request.' });
      return;
    }
    const result = acceptFriendRequest(req.userId!, requestId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    hub.notifyFriendsChanged([req.userId!, ...(result.friendId ? [result.friendId] : [])]);
    res.json({ ok: true });
  });

  app.post('/api/friends/decline', requireAuth, (req: AuthedRequest, res) => {
    const requestId = req.body?.requestId;
    if (typeof requestId !== 'string') {
      res.status(400).json({ error: 'Invalid request.' });
      return;
    }
    declineFriendRequest(req.userId!, requestId);
    hub.notifyFriendsChanged([req.userId!]);
    res.json({ ok: true });
  });

  app.delete('/api/friends/:friendId', requireAuth, (req: AuthedRequest, res) => {
    const friendId = String(req.params.friendId || '');
    removeFriend(req.userId!, friendId);
    hub.notifyFriendsChanged([req.userId!, friendId]);
    res.json({ ok: true });
  });

  // --- Helper: inject absolute & room-aware OpenGraph tags for chat link previews ---
  const escapeHtmlAttr = (value: string): string =>
    value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const getPublicOrigin = (req: Request): string => {
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'http' ? 'http' : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    if (rawHost && /^[a-zA-Z0-9.:-]+$/.test(rawHost)) {
      return `${proto}://${rawHost}`;
    }
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl) {
      try {
        return new URL(envUrl).origin;
      } catch {
        // ignore invalid APP_URL
      }
    }
    return `http://localhost:${PORT}`;
  };

  const injectOpenGraphTags = (html: string, req: Request): string => {
    const origin = getPublicOrigin(req);
    const joinRaw = typeof req.query.join === 'string'
      ? req.query.join
      : typeof req.query.room === 'string'
        ? req.query.room
        : '';
    const cleanJoin = joinRaw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const roomPreview = /^[A-Z0-9]{4,8}$/.test(cleanJoin) ? hub.getRoomPreview(cleanJoin) : null;

    let title = 'MiniVerse — Play Live Multiplayer Mini Games';
    let description = 'Play Truth or Dare, Quiz Battle, and Rock Paper Scissors live with friends. Instant rooms, no login required.';
    let imagePath = '/og/miniverse-preview.jpg';
    let imageAlt = 'MiniVerse — Truth or Dare, Quiz Battle, and Rock Paper Scissors';
    let canonicalUrl = `${origin}/`;

    if (roomPreview) {
      const gameInfo = GAME_REGISTRY.find((g) => g.id === roomPreview.gameId);
      const gameName = gameInfo?.name ?? 'MiniVerse';
      title = `Join ${gameName} Room (${roomPreview.code}) — MiniVerse`;
      description = `${roomPreview.hostName} invited you to play ${gameName} (${roomPreview.playerCount}/${roomPreview.maxPlayers} players). Tap to join instantly — no login required.`;
      imagePath = `/og/${roomPreview.gameId}.jpg`;
      imageAlt = `${gameName} on MiniVerse`;
      canonicalUrl = `${origin}/?join=${encodeURIComponent(roomPreview.code)}`;
    } else if (/^[A-Z0-9]{4,8}$/.test(cleanJoin)) {
      title = `Join Room ${cleanJoin} — MiniVerse`;
      description = 'Tap the invite link to jump straight into the live MiniVerse game room with your friends.';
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
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ].join('\n    ');

    const stripped = html
      .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
      .replace(/<meta\s+name="(?:description|twitter:[^"]+)"[^>]*>\s*/gi, '')
      .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '')
      .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');

    return stripped.replace('</head>', `    ${ogBlock}\n  </head>`);
  };

  // --- Vite middleware (dev) or static bundle (prod) ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.get(['/', '/index.html'], async (req, res, next) => {
      try {
        const indexFile = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexFile, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const withOg = injectOpenGraphTags(transformed, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(withOg);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/og',
      express.static(path.join(distDir, 'og'), {
        maxAge: '7d',
        immutable: false,
      }),
    );
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const template = fs.readFileSync(indexFile, 'utf-8');
        const withOg = injectOpenGraphTags(template, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(withOg);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  const initResult = await initStore();
  activeStorage = initResult.storage;

  const shutdown = () => {
    void closeMongo().finally(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `MiniVerse server listening on http://0.0.0.0:${PORT} (storage: ${activeStorage})`,
    );
  });
}

start().catch((err) => {
  console.error('Fatal MiniVerse server error:', err);
  process.exit(1);
});
