import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../lib/api';
import { isSoundEnabled, setSoundEnabled as persistSound, sfx } from '../lib/sound';
import {
  clearJoinCodeFromUrl,
  extractRoomCode,
  getPendingJoinCodeFromUrl,
} from '../lib/inviteLink';
import type {
  AuthUserResponse,
  DailyRewardInfo,
  FriendRequestEntry,
  GameId,
  GameInvite,
  MatchState,
  OnlineStatus,
  RecentPlayerEntry,
  RoomPublic,
  TodReactionEvent,
  UserPublic,
  WsClientMessage,
  WsServerMessage,
} from '../shared/types';

export type NavTab = 'home' | 'games' | 'friends' | 'leaderboard' | 'profile';

export interface ToastItem {
  id: string;
  level: 'info' | 'success' | 'error';
  message: string;
}

interface FriendsOverview {
  friends: UserPublic[];
  incomingRequests: FriendRequestEntry[];
  recentPlayers: RecentPlayerEntry[];
}

interface QueueState {
  searching: boolean;
  gameId: GameId | null;
  bestOf: 3 | 5;
  elapsedSec: number;
}

interface LastMatchMeta {
  xpEarned: number;
  unlockedAchievements: string[];
}

interface AppContextValue {
  authReady: boolean;
  user: (UserPublic & { email: string }) | null;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  onlineCount: number;
  inMatchCount: number;
  wsConnected: boolean;
  soundOn: boolean;
  toggleSound: () => void;

  // Auth actions
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (payload: { email: string; username: string; password: string; avatarId: string }) => Promise<void>;
  playAsGuest: (username?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (patch: { username?: string; avatarId?: string }) => Promise<void>;

  // Progression
  dailyReward: DailyRewardInfo | null;
  claimDaily: () => Promise<number>;

  // Social
  friendsData: FriendsOverview;
  refreshFriends: () => Promise<void>;

  // Multiplayer
  publicRooms: RoomPublic[];
  queue: QueueState;
  activeRoom: RoomPublic | null;
  matchState: MatchState | null;
  todReactions: TodReactionEvent[];
  opponentDisconnectedSec: number | null;
  lastMatchMeta: LastMatchMeta | null;
  pendingInvite: GameInvite | null;
  selectedGameForHub: GameId;
  setSelectedGameForHub: (g: GameId) => void;

  // Multiplayer commands
  sendWs: (msg: WsClientMessage) => void;
  startQuickMatch: (gameId: GameId, bestOf?: 3 | 5) => void;
  cancelQuickMatch: () => void;
  createRoom: (gameId: GameId, isPrivate: boolean, bestOf?: 3 | 5) => void;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  setReady: (ready: boolean) => void;
  startRoomMatch: () => void;
  voteRematch: () => void;
  startPractice: (gameId: GameId, bestOf?: 3 | 5) => void;
  inviteFriend: (toUserId: string, gameId: GameId, bestOf?: 3 | 5) => void;
  respondInvite: (inviteId: string, accept: boolean) => void;

  // Toasts
  toasts: ToastItem[];
  pushToast: (level: ToastItem['level'], message: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [user, setUser] = useState<(UserPublic & { email: string }) | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [onlineCount, setOnlineCount] = useState(0);
  const [inMatchCount, setInMatchCount] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [soundOn, setSoundOn] = useState(isSoundEnabled());

  const [dailyReward, setDailyReward] = useState<DailyRewardInfo | null>(null);
  const [friendsData, setFriendsData] = useState<FriendsOverview>({
    friends: [],
    incomingRequests: [],
    recentPlayers: [],
  });
  const [publicRooms, setPublicRooms] = useState<RoomPublic[]>([]);
  const [queue, setQueue] = useState<QueueState>({
    searching: false,
    gameId: null,
    bestOf: 3,
    elapsedSec: 0,
  });
  const [activeRoom, setActiveRoom] = useState<RoomPublic | null>(null);
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [todReactions, setTodReactions] = useState<TodReactionEvent[]>([]);
  const [opponentDisconnectedSec, setOpponentDisconnectedSec] = useState<number | null>(null);
  const [lastMatchMeta, setLastMatchMeta] = useState<LastMatchMeta | null>(null);
  const [pendingInvite, setPendingInvite] = useState<GameInvite | null>(null);
  const [selectedGameForHub, setSelectedGameForHub] = useState<GameId>('quiz-battle');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const mountedRef = useRef(true);
  const activeUserIdRef = useRef<string | null>(null);
  const authRecoveringRef = useRef(false);
  const pendingJoinCodeRef = useRef<string | null>(getPendingJoinCodeFromUrl());

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (level: ToastItem['level'], message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, level, message }]);
      setTimeout(() => dismissToast(id), 4000);
    },
    [dismissToast],
  );

  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      persistSound(next);
      return next;
    });
  }, []);

  const refreshFriends = useCallback(async () => {
    if (!activeUserIdRef.current) return;
    try {
      const data = await apiRequest<FriendsOverview>('/api/friends');
      setFriendsData(data);
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: UserPublic & { email: string };
        token: string;
        dailyReward: DailyRewardInfo;
      }>('/api/auth/me');
      setAuthToken(data.token || getAuthToken());
      setUser(data.user);
      setDailyReward(data.dailyReward);
    } catch {
      setUser(null);
      setAuthToken(null);
      setDailyReward(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  const sendWs = useCallback((msg: WsClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const handleServerMessage = useCallback(
    (msg: WsServerMessage) => {
      switch (msg.type) {
        case 'auth:ok': {
          authRecoveringRef.current = false;
          setOnlineCount(msg.onlineCount);
          const pendingCode = pendingJoinCodeRef.current;
          if (pendingCode) {
            pendingJoinCodeRef.current = null;
            clearJoinCodeFromUrl();
            sendWs({ type: 'room:join', code: pendingCode });
            pushToast('info', `Joining room ${pendingCode}...`);
          }
          break;
        }
        case 'auth:error':
          if (!authRecoveringRef.current) {
            authRecoveringRef.current = true;
            setAuthToken(null);
            void refreshUser()
              .then(() => {
                const fresh = getAuthToken();
                const ws = wsRef.current;
                if (fresh && ws && ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'auth', token: fresh }));
                }
              })
              .finally(() => {
                setTimeout(() => {
                  authRecoveringRef.current = false;
                }, 2000);
              });
          }
          break;
        case 'presence:stats':
          setOnlineCount(msg.onlineCount);
          setInMatchCount(msg.inMatchCount);
          break;
        case 'presence:update':
          setFriendsData((prev) => ({
            ...prev,
            friends: prev.friends.map((f) =>
              f.id === msg.userId
                ? { ...f, onlineStatus: msg.onlineStatus as OnlineStatus, activeGame: msg.activeGame }
                : f,
            ),
            recentPlayers: prev.recentPlayers.map((r) =>
              r.user.id === msg.userId
                ? { ...r, user: { ...r.user, onlineStatus: msg.onlineStatus as OnlineStatus, activeGame: msg.activeGame } }
                : r,
            ),
          }));
          break;
        case 'rooms:list':
          setPublicRooms(msg.rooms);
          break;
        case 'queue:status':
          setQueue({
            searching: msg.searching,
            gameId: msg.gameId,
            bestOf: msg.bestOf ?? 3,
            elapsedSec: msg.elapsedSec,
          });
          break;
        case 'room:state':
          setActiveRoom(msg.room);
          if (!msg.room) {
            setMatchState(null);
            setTodReactions([]);
            setOpponentDisconnectedSec(null);
            setLastMatchMeta(null);
          } else if (msg.room.status === 'waiting') {
            setMatchState(null);
            setTodReactions([]);
            setOpponentDisconnectedSec(null);
            setLastMatchMeta(null);
          }
          break;
        case 'match:state':
          setMatchState(msg.state);
          if (msg.state.gameId !== 'truth-or-dare' && msg.state.phase === 'starting') {
            setLastMatchMeta(null);
            setOpponentDisconnectedSec(null);
          } else if (msg.state.gameId === 'truth-or-dare' && msg.state.turn <= 1 && msg.state.phase === 'idle') {
            setLastMatchMeta(null);
            setOpponentDisconnectedSec(null);
          }
          break;
        case 'tod:reaction': {
          const incoming = msg.reaction;
          setTodReactions((prev) => [...prev.slice(-11), incoming]);
          setTimeout(() => {
            setTodReactions((prev) => prev.filter((r) => r.id !== incoming.id));
          }, 3200);
          break;
        }
        case 'match:opponent_disconnected':
          setOpponentDisconnectedSec(msg.secondsLeft);
          break;
        case 'match:opponent_reconnected':
          setOpponentDisconnectedSec(null);
          pushToast('info', 'Opponent reconnected.');
          break;
        case 'match:finished_stats':
          setUser((prev) => (prev ? { ...prev, ...msg.user } : null));
          setLastMatchMeta({
            xpEarned: msg.xpEarned,
            unlockedAchievements: msg.unlockedAchievements,
          });
          break;
        case 'invite:received':
          setPendingInvite(msg.invite);
          sfx.invite();
          break;
        case 'invite:declined':
          pushToast('info', `${msg.byUsername} declined the invite.`);
          break;
        case 'friends:changed':
          void refreshFriends();
          break;
        case 'toast':
          pushToast(msg.level, msg.message);
          break;
      }
    },
    [pushToast, refreshFriends, refreshUser, sendWs],
  );

  // Maintain countdown ticker for opponent disconnect notice
  useEffect(() => {
    if (opponentDisconnectedSec === null || opponentDisconnectedSec <= 0) return;
    const t = setTimeout(() => {
      setOpponentDisconnectedSec((s) => (s && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearTimeout(t);
  }, [opponentDisconnectedSec]);

  // WebSocket lifecycle tied to authenticated user
  useEffect(() => {
    if (!user?.id) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled || !mountedRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setWsConnected(true);
        reconnectAttemptRef.current = 0;
        const tok = getAuthToken();
        if (tok) {
          ws.send(JSON.stringify({ type: 'auth', token: tok }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsServerMessage;
          handleServerMessage(msg);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        wsRef.current = null;
        const delay = Math.min(8000, 1000 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // handled by close
      };
    };

    connect();
    void refreshFriends();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.id, handleServerMessage, refreshFriends]);

  useEffect(() => {
    mountedRef.current = true;
    void refreshUser();
    return () => {
      mountedRef.current = false;
    };
  }, [refreshUser]);

  // --- Auth actions ---
  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await apiRequest<AuthUserResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    const dr = await apiRequest<{ dailyReward: DailyRewardInfo }>('/api/daily-reward');
    setDailyReward(dr.dailyReward);
    setAuthModalOpen(false);
    setActiveTab('home');
  }, []);

  const signup = useCallback(
    async (payload: { email: string; username: string; password: string; avatarId: string }) => {
      const res = await apiRequest<AuthUserResponse>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setUser(res.user);
      const dr = await apiRequest<{ dailyReward: DailyRewardInfo }>('/api/daily-reward');
      setDailyReward(dr.dailyReward);
      setAuthModalOpen(false);
      setActiveTab('home');
    },
    [],
  );

  const playAsGuest = useCallback(async (username?: string) => {
    const res = await apiRequest<AuthUserResponse>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ username }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    const dr = await apiRequest<{ dailyReward: DailyRewardInfo }>('/api/daily-reward');
    setDailyReward(dr.dailyReward);
    setAuthModalOpen(false);
    setActiveTab('home');
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setActiveRoom(null);
    setMatchState(null);
    setTodReactions([]);
    setQueue({ searching: false, gameId: null, bestOf: 3, elapsedSec: 0 });
    setFriendsData({ friends: [], incomingRequests: [], recentPlayers: [] });
    setAuthModalOpen(false);
    await refreshUser();
    pushToast('info', 'Switched back to your device profile.');
  }, [refreshUser, pushToast]);

  const updateProfile = useCallback(async (patch: { username?: string; avatarId?: string }) => {
    const res = await apiRequest<{ user: UserPublic & { email: string } }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setUser(res.user);
    pushToast('success', 'Profile updated.');
  }, [pushToast]);

  const claimDaily = useCallback(async () => {
    const res = await apiRequest<{
      xpEarned: number;
      unlockedAchievements: string[];
      dailyReward: DailyRewardInfo;
      user: UserPublic & { email: string };
    }>('/api/daily-reward/claim', { method: 'POST' });
    setUser(res.user);
    setDailyReward(res.dailyReward);
    sfx.win();
    pushToast('success', `Daily reward claimed (+${res.xpEarned} XP)`);
    return res.xpEarned;
  }, [pushToast]);

  // --- Multiplayer commands ---
  const startQuickMatch = useCallback(
    (gameId: GameId, bestOf: 3 | 5 = 3) => {
      sfx.tap();
      sendWs({ type: 'queue:join', gameId, bestOf });
    },
    [sendWs],
  );

  const cancelQuickMatch = useCallback(() => {
    sendWs({ type: 'queue:leave' });
  }, [sendWs]);

  const createRoom = useCallback(
    (gameId: GameId, isPrivate: boolean, bestOf: 3 | 5 = 3) => {
      sfx.tap();
      sendWs({ type: 'room:create', gameId, isPrivate, bestOf });
    },
    [sendWs],
  );

  const joinRoom = useCallback(
    (code: string) => {
      const clean = extractRoomCode(code);
      if (!clean) return;
      pendingJoinCodeRef.current = null;
      clearJoinCodeFromUrl();
      sfx.tap();
      sendWs({ type: 'room:join', code: clean });
    },
    [sendWs],
  );

  const leaveRoom = useCallback(() => {
    sendWs({ type: 'room:leave' });
    setActiveRoom(null);
    setMatchState(null);
    setTodReactions([]);
    setOpponentDisconnectedSec(null);
    setLastMatchMeta(null);
  }, [sendWs]);

  const setReady = useCallback(
    (ready: boolean) => {
      sfx.tap();
      sendWs({ type: 'room:ready', ready });
    },
    [sendWs],
  );

  const startRoomMatch = useCallback(() => {
    sfx.tap();
    sendWs({ type: 'room:start' });
  }, [sendWs]);

  const voteRematch = useCallback(() => {
    sfx.tap();
    sendWs({ type: 'room:rematch' });
  }, [sendWs]);

  const startPractice = useCallback(
    (gameId: GameId, bestOf: 3 | 5 = 3) => {
      sfx.tap();
      sendWs({ type: 'queue:leave' });
      sendWs({ type: 'room:practice', gameId, bestOf });
    },
    [sendWs],
  );

  const inviteFriend = useCallback(
    (toUserId: string, gameId: GameId, bestOf: 3 | 5 = 3) => {
      sfx.tap();
      sendWs({
        type: 'invite:send',
        toUserId,
        gameId,
        roomCode: activeRoom?.status === 'waiting' && activeRoom.gameId === gameId ? activeRoom.code : undefined,
        bestOf,
      });
    },
    [sendWs, activeRoom],
  );

  const respondInvite = useCallback(
    (inviteId: string, accept: boolean) => {
      sfx.tap();
      setPendingInvite(null);
      sendWs({ type: 'invite:respond', inviteId, accept });
    },
    [sendWs],
  );

  return (
    <AppContext.Provider
      value={{
        authReady,
        user,
        activeTab,
        setActiveTab,
        onlineCount,
        inMatchCount,
        wsConnected,
        soundOn,
        toggleSound,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        login,
        signup,
        playAsGuest,
        logout,
        refreshUser,
        updateProfile,
        dailyReward,
        claimDaily,
        friendsData,
        refreshFriends,
        publicRooms,
        queue,
        activeRoom,
        matchState,
        todReactions,
        opponentDisconnectedSec,
        lastMatchMeta,
        pendingInvite,
        selectedGameForHub,
        setSelectedGameForHub,
        sendWs,
        startQuickMatch,
        cancelQuickMatch,
        createRoom,
        joinRoom,
        leaveRoom,
        setReady,
        startRoomMatch,
        voteRematch,
        startPractice,
        inviteFriend,
        respondInvite,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
