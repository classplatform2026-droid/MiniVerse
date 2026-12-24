import { BOT_USER_ID } from '../store.ts';
import type { RpsChoice, RpsMatchState, RpsRoundReveal } from '../../src/shared/types.ts';
import type { GameActionPayload, GameFinishPayload, GameSessionContext, MiniGameSession } from './registry.ts';

const VALID_CHOICES: RpsChoice[] = ['rock', 'paper', 'scissors'];
const START_COUNTDOWN_MS = 800;
const ROUND_CHOOSE_MS = 12000;
const REVEAL_DURATION_MS = 1800;

function beats(a: RpsChoice, b: RpsChoice): boolean {
  return (a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper');
}

export function createRpsSession(ctx: GameSessionContext): MiniGameSession {
  const [pA, pB] = ctx.players;
  const targetWins = ctx.bestOf === 5 ? 3 : 2;
  const scores: Record<string, number> = { [pA]: 0, [pB]: 0 };

  let phase: RpsMatchState['phase'] = 'starting';
  let round = 1;
  let phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let botTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  let secretChoices: Record<string, RpsChoice> = {};
  let lastReveal: RpsRoundReveal | null = null;
  const history: RpsRoundReveal[] = [];
  let winnerId: string | null = null;
  let isDraw = false;
  let xpEarned: Record<string, number> = {};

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

  // Never expose opponent's secret selection before reveal phase
  const getStateFor = (userId: string): RpsMatchState => ({
    gameId: 'rps',
    phase,
    bestOf: ctx.bestOf,
    targetWins,
    round,
    phaseEndsAt,
    serverTime: Date.now(),
    scores: { ...scores },
    lockedInIds: Object.keys(secretChoices),
    myChoice: secretChoices[userId] ?? null,
    lastReveal: phase === 'reveal' || phase === 'finished' ? lastReveal : null,
    history: [...history],
    winnerId,
    isDraw,
    xpEarned: { ...xpEarned },
  });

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
      modeLabel: `Best of ${ctx.bestOf}`,
    });
    xpEarned = res.xpEarned;
    broadcast();
  };

  const revealRound = () => {
    if (destroyed || phase !== 'choosing') return;
    clearTimers();
    const cA = secretChoices[pA] ?? null;
    const cB = secretChoices[pB] ?? null;
    let roundWinner: string | null = null;
    let isTie = false;

    if (cA && !cB) {
      roundWinner = pA;
    } else if (cB && !cA) {
      roundWinner = pB;
    } else if (!cA && !cB) {
      isTie = true;
    } else if (cA === cB) {
      isTie = true;
    } else if (beats(cA!, cB!)) {
      roundWinner = pA;
    } else {
      roundWinner = pB;
    }

    if (roundWinner) {
      scores[roundWinner] = (scores[roundWinner] ?? 0) + 1;
    }

    const reveal: RpsRoundReveal = {
      round,
      choices: { [pA]: cA, [pB]: cB },
      winnerId: roundWinner,
      isTie,
    };
    lastReveal = reveal;
    history.push(reveal);
    phase = 'reveal';
    phaseEndsAt = Date.now() + REVEAL_DURATION_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed) return;
      if (scores[pA] >= targetWins || scores[pB] >= targetWins) {
        finishMatch();
      } else {
        round += 1;
        beginRound();
      }
    }, REVEAL_DURATION_MS);
  };

  const scheduleBotChoice = () => {
    if (!ctx.isPractice || !ctx.players.includes(BOT_USER_ID)) return;
    const delay = 1000 + Math.floor(Math.random() * 2000);
    botTimer = setTimeout(() => {
      if (destroyed || phase !== 'choosing') return;
      const pick = VALID_CHOICES[Math.floor(Math.random() * VALID_CHOICES.length)];
      handleAction(BOT_USER_ID, { kind: 'rps', round, choice: pick });
    }, delay);
  };

  const beginRound = () => {
    if (destroyed) return;
    clearTimers();
    secretChoices = {};
    phase = 'choosing';
    phaseEndsAt = Date.now() + ROUND_CHOOSE_MS;
    broadcast();
    scheduleBotChoice();
    timer = setTimeout(() => {
      revealRound();
    }, ROUND_CHOOSE_MS);
  };

  const handleAction = (userId: string, action: GameActionPayload) => {
    if (destroyed || phase !== 'choosing') return;
    if (action.kind !== 'rps') return;
    if (!ctx.players.includes(userId)) return;
    if (action.round !== round) return;
    if (secretChoices[userId]) return;
    if (typeof action.choice !== 'string' || !VALID_CHOICES.includes(action.choice as RpsChoice)) return;

    secretChoices[userId] = action.choice as RpsChoice;
    broadcast();

    if (secretChoices[pA] && secretChoices[pB]) {
      revealRound();
    }
  };

  return {
    gameId: 'rps',
    start() {
      phase = 'starting';
      phaseEndsAt = Date.now() + START_COUNTDOWN_MS;
      broadcast();
      timer = setTimeout(() => {
        beginRound();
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
        modeLabel: `Best of ${ctx.bestOf}`,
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
