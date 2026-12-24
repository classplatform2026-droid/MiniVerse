import type { GameId, MatchState } from '../../src/shared/types.ts';

export interface GameActionPayload {
  kind: string;
  [key: string]: unknown;
}

export interface GameFinishPayload {
  scores: Record<string, number>;
  winnerId: string | null;
  isDraw: boolean;
  modeLabel: string;
}

export interface GameSessionContext {
  gameId: GameId;
  players: string[];
  hostId?: string;
  initialCategory?: string;
  playerNames?: Record<string, string>;
  bestOf: 3 | 5;
  isPractice: boolean;
  getConnectedIds?: () => string[];
  emitState: (forUserId: string, state: MatchState) => void;
  emitReaction?: (emoji: string, userId: string, username: string) => void;
  onFinish: (result: GameFinishPayload) => { xpEarned: Record<string, number> };
}

export interface MiniGameSession {
  readonly gameId: GameId;
  start(): void;
  handleAction(userId: string, action: GameActionPayload): void;
  getStateFor(userId: string): MatchState;
  forfeit(disconnectedUserId: string): GameFinishPayload;
  setHostId?(newHostId: string): void;
  handlePlayerLeft?(userId: string): void;
  destroy(): void;
}

export type MiniGameFactory = (ctx: GameSessionContext) => MiniGameSession;
