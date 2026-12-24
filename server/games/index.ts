import type { GameId } from '../../src/shared/types.ts';
import type { MiniGameFactory } from './registry.ts';
import { createQuizBattleSession } from './quizBattle.ts';
import { createRpsSession } from './rps.ts';
import { createTruthOrDareSession } from './truthOrDare.ts';

// Independent game module registry — register future games here without changing core multiplayer code.
export const GAME_SESSION_FACTORIES: Record<GameId, MiniGameFactory> = {
  'quiz-battle': createQuizBattleSession,
  rps: createRpsSession,
  'truth-or-dare': createTruthOrDareSession,
};

export function isValidGameId(value: unknown): value is GameId {
  return value === 'quiz-battle' || value === 'rps' || value === 'truth-or-dare';
}
