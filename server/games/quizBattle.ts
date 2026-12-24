import { pickRandomQuestions, type QuizQuestionItem } from '../questions.ts';
import { BOT_USER_ID } from '../store.ts';
import type { QuizMatchState, QuizRoundResult } from '../../src/shared/types.ts';
import type { GameActionPayload, GameFinishPayload, GameSessionContext, MiniGameSession } from './registry.ts';

const TOTAL_QUESTIONS = 7;
const START_COUNTDOWN_MS = 800;
const QUESTION_DURATION_MS = 12000;
const REVEAL_DURATION_MS = 1800;

export function createQuizBattleSession(ctx: GameSessionContext): MiniGameSession {
  const questions: QuizQuestionItem[] = pickRandomQuestions(TOTAL_QUESTIONS);
  const [pA, pB] = ctx.players;
  const scores: Record<string, number> = { [pA]: 0, [pB]: 0 };

  let phase: QuizMatchState['phase'] = 'starting';
  let questionIndex = 0;
  let phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let botTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  let currentAnswers: Record<string, { optionIndex: number; timeMs: number }> = {};
  let lastReveal: QuizRoundResult | null = null;
  let winnerId: string | null = null;
  let isDraw = false;
  let xpEarned: Record<string, number> = {};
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

  const getStateFor = (_userId: string): QuizMatchState => {
    const q = questions[questionIndex];
    return {
      gameId: 'quiz-battle',
      phase,
      questionIndex,
      totalQuestions: questions.length,
      currentQuestion:
        q && (phase === 'question' || phase === 'reveal')
          ? {
              index: questionIndex,
              category: q.category,
              question: q.question,
              options: [...q.options],
            }
          : null,
      phaseEndsAt,
      serverTime: Date.now(),
      scores: { ...scores },
      answeredIds: Object.keys(currentAnswers),
      lastReveal: phase === 'reveal' ? lastReveal : null,
      winnerId,
      isDraw,
      xpEarned: { ...xpEarned },
    };
  };

  const broadcast = () => {
    if (destroyed) return;
    ctx.emitState(pA, getStateFor(pA));
    ctx.emitState(pB, getStateFor(pB));
  };

  const finishMatch = () => {
    clearTimers();
    phase = 'finished';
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
      modeLabel: `${questions.length} Questions`,
    });
    xpEarned = res.xpEarned;
    broadcast();
  };

  const revealQuestion = () => {
    if (destroyed || phase !== 'question') return;
    clearTimers();
    const q = questions[questionIndex];
    const answers: QuizRoundResult['answers'] = {};
    for (const pid of ctx.players) {
      const submitted = currentAnswers[pid];
      if (!submitted) {
        answers[pid] = { optionIndex: null, points: 0, timeMs: QUESTION_DURATION_MS };
      } else {
        const isCorrect = submitted.optionIndex === q.correctIndex;
        const speedBonus = isCorrect
          ? Math.max(0, Math.round(((QUESTION_DURATION_MS - submitted.timeMs) / QUESTION_DURATION_MS) * 50))
          : 0;
        const pts = isCorrect ? 100 + speedBonus : 0;
        scores[pid] = (scores[pid] ?? 0) + pts;
        answers[pid] = { optionIndex: submitted.optionIndex, points: pts, timeMs: submitted.timeMs };
      }
    }
    lastReveal = {
      questionIndex,
      correctIndex: q.correctIndex,
      answers,
    };
    phase = 'reveal';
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
      if (destroyed || phase !== 'question') return;
      const q = questions[questionIndex];
      const willBeRight = Math.random() < 0.72;
      let choice = q.correctIndex;
      if (!willBeRight) {
        const wrongOptions = [0, 1, 2, 3].filter((i) => i !== q.correctIndex);
        choice = wrongOptions[Math.floor(Math.random() * wrongOptions.length)] as 0 | 1 | 2 | 3;
      }
      handleAction(BOT_USER_ID, { kind: 'answer', questionIndex, optionIndex: choice });
    }, delay);
  };

  const beginQuestion = () => {
    if (destroyed) return;
    clearTimers();
    currentAnswers = {};
    lastReveal = null;
    phase = 'question';
    questionStartedAt = Date.now();
    phaseEndsAt = questionStartedAt + QUESTION_DURATION_MS;
    broadcast();
    scheduleBotAnswer();
    timer = setTimeout(() => {
      revealQuestion();
    }, QUESTION_DURATION_MS);
  };

  const handleAction = (userId: string, action: GameActionPayload) => {
    if (destroyed || phase !== 'question') return;
    if (action.kind !== 'answer') return;
    if (!ctx.players.includes(userId)) return;
    if (currentAnswers[userId]) return;
    if (action.questionIndex !== questionIndex) return;
    const opt = action.optionIndex;
    if (typeof opt !== 'number' || !Number.isInteger(opt) || opt < 0 || opt > 3) return;

    const elapsed = Math.min(QUESTION_DURATION_MS, Math.max(0, Date.now() - questionStartedAt));
    currentAnswers[userId] = { optionIndex: opt, timeMs: elapsed };
    broadcast();

    if (currentAnswers[pA] && currentAnswers[pB]) {
      revealQuestion();
    }
  };

  return {
    gameId: 'quiz-battle',
    start() {
      phase = 'starting';
      phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
      broadcast();
      timer = setTimeout(() => {
        beginQuestion();
      }, START_COUNTDOWN_MS);
    },
    handleAction,
    getStateFor,
    forfeit(disconnectedUserId: string): GameFinishPayload {
      clearTimers();
      phase = 'finished';
      isDraw = false;
      winnerId = disconnectedUserId === pA ? pB : pA;
      const result: GameFinishPayload = {
        scores: { ...scores },
        winnerId,
        isDraw: false,
        modeLabel: `${questions.length} Questions`,
      };
      const res = ctx.onFinish(result);
      xpEarned = res.xpEarned;
      broadcast();
      return result;
    },
    destroy() {
      destroyed = true;
      clearTimers();
    },
  };
}
