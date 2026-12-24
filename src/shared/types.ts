export type GameId = 'quiz-battle' | 'rps' | 'truth-or-dare';

export type OnlineStatus = 'online' | 'in-match' | 'away' | 'offline';

export interface GameModeOption {
  id: string;
  label: string;
  bestOf?: 3 | 5;
}

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  players: string;
  avgDuration: string;
  accent: 'indigo' | 'amber' | 'rose';
  maxPlayers: number;
  modes: GameModeOption[];
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: 'trophy' | 'zap' | 'flame' | 'shield' | 'users' | 'calendar' | 'star' | 'target';
  xpReward: number;
}

export interface UserPublic {
  id: string;
  playerId: string;
  username: string;
  avatarId: string;
  level: number;
  xp: number;
  xpCurrentLevel: number;
  xpForNextLevel: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  totalMatches: number;
  onlineStatus: OnlineStatus;
  activeGame: GameId | null;
  lastSeen: number;
  achievements: string[];
  dailyStreak: number;
  lastDailyClaimDate: string | null;
  isGuest?: boolean;
  isBot?: boolean;
}

export interface AuthUserResponse {
  user: UserPublic & {
    email: string;
  };
  token: string;
}

export interface FriendRequestEntry {
  id: string;
  fromUser: UserPublic;
  toUserId: string;
  createdAt: number;
}

export interface RecentPlayerEntry {
  user: UserPublic;
  lastGameId: GameId;
  lastResult: 'win' | 'loss' | 'draw';
  playedAt: number;
}

export interface MatchHistoryEntry {
  id: string;
  gameId: GameId;
  opponent: {
    id: string;
    username: string;
    playerId: string;
    avatarId: string;
    isBot?: boolean;
  };
  myScore: number;
  opponentScore: number;
  result: 'win' | 'loss' | 'draw';
  xpEarned: number;
  modeLabel: string;
  playedAt: number;
}

export interface DailyRewardInfo {
  canClaim: boolean;
  streak: number;
  nextRewardXp: number;
  rewardsSchedule: { day: number; xp: number; claimed: boolean; current: boolean }[];
}

export interface RoomPlayer {
  id: string;
  playerId: string;
  username: string;
  avatarId: string;
  level: number;
  ready: boolean;
  connected: boolean;
  isBot?: boolean;
}

export interface RoomPublic {
  code: string;
  gameId: GameId;
  hostId: string;
  isPrivate: boolean;
  bestOf: 3 | 5;
  maxPlayers: number;
  status: 'waiting' | 'starting' | 'playing' | 'finished';
  players: RoomPlayer[];
  createdAt: number;
  isPractice?: boolean;
}

export interface GameInvite {
  id: string;
  roomCode: string;
  gameId: GameId;
  bestOf: 3 | 5;
  from: UserPublic;
  createdAt: number;
}

// Quiz Battle Protocol
export interface QuizQuestionPublic {
  index: number;
  category: string;
  question: string;
  options: string[];
}

export interface QuizRoundResult {
  questionIndex: number;
  correctIndex: number;
  answers: Record<string, { optionIndex: number | null; points: number; timeMs: number }>;
}

export interface QuizMatchState {
  gameId: 'quiz-battle';
  phase: 'starting' | 'question' | 'reveal' | 'finished';
  questionIndex: number;
  totalQuestions: number;
  currentQuestion: QuizQuestionPublic | null;
  phaseEndsAt: number;
  serverTime: number;
  scores: Record<string, number>;
  answeredIds: string[];
  lastReveal: QuizRoundResult | null;
  winnerId: string | null; // null on draw or active
  isDraw: boolean;
  xpEarned: Record<string, number>;
}

// Rock Paper Scissors Protocol
export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface RpsRoundReveal {
  round: number;
  choices: Record<string, RpsChoice | null>;
  winnerId: string | null; // null if tie
  isTie: boolean;
}

export interface RpsMatchState {
  gameId: 'rps';
  phase: 'starting' | 'choosing' | 'reveal' | 'finished';
  bestOf: 3 | 5;
  targetWins: number;
  round: number;
  phaseEndsAt: number;
  serverTime: number;
  scores: Record<string, number>;
  lockedInIds: string[];
  myChoice: RpsChoice | null;
  lastReveal: RpsRoundReveal | null;
  history: RpsRoundReveal[];
  winnerId: string | null;
  isDraw: boolean;
  xpEarned: Record<string, number>;
}

// Truth or Dare Protocol (2-8 players)
export type TodCategory = 'all' | 'funny' | 'friendship' | 'challenge' | 'personal' | 'extreme';
export type TodChoice = 'truth' | 'dare';
export type TodOutcome = 'completed' | 'skipped' | 'passed';

export interface TodPrompt {
  id: string;
  type: TodChoice;
  category: Exclude<TodCategory, 'all'>;
  text: string;
  isCustom?: boolean;
  addedBy?: string;
}

export interface TodPlayerStats {
  score: number;
  truths: number;
  dares: number;
  skipped: number;
  passed: number;
  turns: number;
}

export interface TodTurnRecord {
  turn: number;
  playerId: string;
  playerName: string;
  choice: TodChoice;
  category: Exclude<TodCategory, 'all'>;
  promptText: string;
  outcome: TodOutcome;
  points: number;
}

export interface TodReactionEvent {
  id: string;
  emoji: string;
  username: string;
  userId: string;
  createdAt: number;
}

export interface TodMatchState {
  gameId: 'truth-or-dare';
  phase: 'idle' | 'spinning' | 'choose' | 'challenge' | 'turn_result' | 'finished';
  turn: number;
  maxTurns: number;
  selectedPlayerId: string | null;
  spinnerPlayerId: string;
  spinAngle: number;
  spinNonce: number;
  selectedCategory: TodCategory;
  selectedChoice: TodChoice | null;
  currentPrompt: TodPrompt | null;
  lastOutcome: TodOutcome | null;
  lastPoints: number;
  playerStats: Record<string, TodPlayerStats>;
  customPromptsCount: number;
  customPrompts: TodPrompt[];
  history: TodTurnRecord[];
  winnerId: string | null;
  isDraw: boolean;
  xpEarned: Record<string, number>;
  serverTime: number;
  phaseEndsAt: number;
}

export type MatchState = QuizMatchState | RpsMatchState | TodMatchState;

export type WsClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'queue:join'; gameId: GameId; bestOf?: 3 | 5 }
  | { type: 'queue:leave' }
  | { type: 'room:create'; gameId: GameId; isPrivate: boolean; bestOf?: 3 | 5 }
  | { type: 'room:join'; code: string }
  | { type: 'room:leave' }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'room:practice'; gameId: GameId; bestOf?: 3 | 5 }
  | { type: 'invite:send'; toUserId: string; gameId: GameId; roomCode?: string; bestOf?: 3 | 5 }
  | { type: 'invite:respond'; inviteId: string; accept: boolean }
  | {
      type: 'game:action';
      action:
        | { kind: 'answer'; questionIndex: number; optionIndex: number }
        | { kind: 'rps'; round: number; choice: RpsChoice }
        | { kind: 'tod_spin' }
        | { kind: 'tod_set_category'; category: TodCategory }
        | { kind: 'tod_choose'; choice: TodChoice }
        | { kind: 'tod_resolve'; outcome: TodOutcome }
        | { kind: 'tod_add_prompt'; promptType: TodChoice; category: Exclude<TodCategory, 'all'>; text: string }
        | { kind: 'tod_reaction'; emoji: string }
        | { kind: 'tod_end_game' };
    }
  | { type: 'presence:ping' };

export type WsServerMessage =
  | { type: 'auth:ok'; userId: string; onlineCount: number }
  | { type: 'auth:error'; message: string }
  | { type: 'presence:stats'; onlineCount: number; inMatchCount: number }
  | { type: 'presence:update'; userId: string; onlineStatus: OnlineStatus; activeGame: GameId | null }
  | { type: 'rooms:list'; rooms: RoomPublic[] }
  | { type: 'queue:status'; searching: boolean; gameId: GameId | null; bestOf?: 3 | 5; elapsedSec: number }
  | { type: 'room:state'; room: RoomPublic | null }
  | { type: 'match:state'; state: MatchState }
  | { type: 'tod:reaction'; reaction: TodReactionEvent }
  | { type: 'match:opponent_disconnected'; secondsLeft: number }
  | { type: 'match:opponent_reconnected' }
  | { type: 'match:finished_stats'; user: UserPublic; unlockedAchievements: string[]; xpEarned: number }
  | { type: 'invite:received'; invite: GameInvite }
  | { type: 'invite:declined'; byUsername: string }
  | { type: 'friends:changed' }
  | { type: 'toast'; level: 'info' | 'success' | 'error'; message: string };
