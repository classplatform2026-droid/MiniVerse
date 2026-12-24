import crypto from 'node:crypto';
import { TOD_PROMPT_BANK } from '../truthOrDarePrompts.ts';
import { TOD_REACTIONS } from '../../src/shared/games.ts';
import type {
  TodCategory,
  TodChoice,
  TodMatchState,
  TodOutcome,
  TodPlayerStats,
  TodPrompt,
  TodTurnRecord,
} from '../../src/shared/types.ts';
import type { GameActionPayload, GameFinishPayload, GameSessionContext, MiniGameSession } from './registry.ts';

const VALID_CATEGORIES: TodCategory[] = ['all', 'funny', 'friendship', 'challenge', 'personal', 'extreme'];
const VALID_PROMPT_CATEGORIES: Exclude<TodCategory, 'all'>[] = ['funny', 'friendship', 'challenge', 'personal', 'extreme'];
const VALID_CHOICES: TodChoice[] = ['truth', 'dare'];
const VALID_OUTCOMES: TodOutcome[] = ['completed', 'skipped', 'passed'];

const SPIN_DURATION_MS = 4200;
const TURN_RESULT_MS = 2200;

function isBotId(id: string): boolean {
  return id.startsWith('__miniverse_practice_ai');
}

export function createTruthOrDareSession(ctx: GameSessionContext): MiniGameSession {
  const playerIds = [...ctx.players];
  const hostId = ctx.hostId || playerIds[0];
  const maxTurns = Math.min(16, Math.max(6, playerIds.length * 2 + 2));

  const playerStats: Record<string, TodPlayerStats> = {};
  for (const pid of playerIds) {
    playerStats[pid] = { score: 0, truths: 0, dares: 0, skipped: 0, passed: 0, turns: 0 };
  }

  let phase: TodMatchState['phase'] = 'idle';
  let turn = 1;
  let spinnerPlayerId = playerIds[0];
  let selectedPlayerId: string | null = null;
  let spinAngle = 0;
  let spinNonce = 0;
  let selectedCategory: TodCategory = 'all';
  let selectedChoice: TodChoice | null = null;
  let currentPrompt: TodPrompt | null = null;
  let lastOutcome: TodOutcome | null = null;
  let lastPoints = 0;
  let phaseEndsAt = 0;
  let winnerId: string | null = null;
  let isDraw = false;
  let xpEarned: Record<string, number> = {};

  const customPrompts: TodPrompt[] = [];
  const usedPromptIds = new Set<string>();
  const history: TodTurnRecord[] = [];
  const lastPickedQueue: string[] = [];

  let timer: ReturnType<typeof setTimeout> | null = null;
  let botTimer: ReturnType<typeof setTimeout> | null = null;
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

  const getPlayerName = (pid: string): string => {
    return ctx.playerNames?.[pid] || 'Player';
  };

  const getState = (): TodMatchState => ({
    gameId: 'truth-or-dare',
    phase,
    turn,
    maxTurns,
    selectedPlayerId,
    spinnerPlayerId,
    spinAngle,
    spinNonce,
    selectedCategory,
    selectedChoice,
    currentPrompt,
    lastOutcome,
    lastPoints,
    playerStats: Object.fromEntries(
      Object.entries(playerStats).map(([k, v]) => [k, { ...v }]),
    ),
    customPromptsCount: customPrompts.length,
    customPrompts: customPrompts.slice(-20),
    history: history.slice(0, 12),
    winnerId,
    isDraw,
    xpEarned: { ...xpEarned },
    serverTime: Date.now(),
    phaseEndsAt,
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

  const computeScores = (): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const pid of playerIds) {
      out[pid] = playerStats[pid]?.score ?? 0;
    }
    return out;
  };

  const pickPrompt = (choice: TodChoice): TodPrompt => {
    const allPool: TodPrompt[] = [
      ...customPrompts,
      ...TOD_PROMPT_BANK.map((p) => ({ ...p, isCustom: false })),
    ];
    let filtered = allPool.filter(
      (p) => p.type === choice && (selectedCategory === 'all' || p.category === selectedCategory),
    );
    if (filtered.length === 0) {
      filtered = allPool.filter((p) => p.type === choice);
    }
    let fresh = filtered.filter((p) => !usedPromptIds.has(p.id));
    if (fresh.length === 0) {
      // Allow reuse after exhausting pool
      for (const p of filtered) usedPromptIds.delete(p.id);
      fresh = filtered;
    }
    const chosen = fresh[Math.floor(Math.random() * fresh.length)];
    usedPromptIds.add(chosen.id);
    return chosen;
  };

  const finishMatch = () => {
    clearTimers();
    phase = 'finished';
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
      modeLabel: `${playerIds.length} Players · Party`,
    });
    xpEarned = res.xpEarned;
    broadcast();
  };

  const scheduleBotIfNeeded = () => {
    if (!ctx.isPractice || destroyed) return;
    if (phase === 'choose' && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== 'choose' || !selectedPlayerId) return;
        const pick: TodChoice = Math.random() < 0.5 ? 'truth' : 'dare';
        handleChoose(selectedPlayerId, pick);
      }, 1500);
    } else if (phase === 'challenge' && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== 'challenge' || !selectedPlayerId) return;
        const outcome: TodOutcome = Math.random() < 0.8 ? 'completed' : 'skipped';
        handleResolve(selectedPlayerId, outcome);
      }, 2400);
    }
  };

  const performSpin = () => {
    if (destroyed || phase !== 'idle') return;
    clearTimers();

    // Fair random player selection (avoid picking same player 3 times in a row if > 1 player)
    const eligible =
      playerIds.length > 1 && lastPickedQueue.length > 0
        ? playerIds.filter((id) => id !== lastPickedQueue[lastPickedQueue.length - 1])
        : playerIds;
    const pool = eligible.length > 0 ? eligible : playerIds;
    const chosenId = pool[Math.floor(Math.random() * pool.length)];
    const chosenIndex = playerIds.indexOf(chosenId);

    lastPickedQueue.push(chosenId);
    if (lastPickedQueue.length > 3) lastPickedQueue.shift();

    // Wheel geometry: segment 0 starts at -90deg (12 o'clock) clockwise.
    // To bring segment center under 12 o'clock pointer (0deg relative), wheel must rotate:
    const segAngle = 360 / playerIds.length;
    const jitter = (Math.random() - 0.5) * (segAngle * 0.45);
    const desiredMod = (360 - (chosenIndex * segAngle + segAngle / 2 + jitter) % 360 + 360) % 360;
    const currentMod = ((spinAngle % 360) + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    const extraSpins = 5 + Math.floor(Math.random() * 2);
    spinAngle = spinAngle + extraSpins * 360 + delta;
    spinNonce += 1;

    selectedPlayerId = chosenId;
    selectedChoice = null;
    currentPrompt = null;
    lastOutcome = null;
    lastPoints = 0;
    phase = 'spinning';
    phaseEndsAt = Date.now() + SPIN_DURATION_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed) return;
      phase = 'choose';
      phaseEndsAt = 0;
      broadcast();
      scheduleBotIfNeeded();
    }, SPIN_DURATION_MS);
  };

  const handleChoose = (userId: string, choice: TodChoice) => {
    if (destroyed || phase !== 'choose') return;
    if (userId !== selectedPlayerId) return;
    if (!VALID_CHOICES.includes(choice)) return;
    clearTimers();

    selectedChoice = choice;
    currentPrompt = pickPrompt(choice);
    phase = 'challenge';
    phaseEndsAt = 0;
    broadcast();
    scheduleBotIfNeeded();
  };

  const handleResolve = (userId: string, outcome: TodOutcome) => {
    if (destroyed || phase !== 'challenge') return;
    if (userId !== selectedPlayerId && userId !== hostId) return;
    if (!VALID_OUTCOMES.includes(outcome) || !selectedPlayerId || !selectedChoice || !currentPrompt) return;
    clearTimers();

    const stats = playerStats[selectedPlayerId];
    let pts = 0;
    if (stats) {
      stats.turns += 1;
      if (outcome === 'completed') {
        pts = selectedChoice === 'dare' ? 25 : 15;
        stats.score += pts;
        if (selectedChoice === 'dare') stats.dares += 1;
        else stats.truths += 1;
      } else if (outcome === 'skipped') {
        stats.skipped += 1;
      } else {
        stats.passed += 1;
      }
    }

    lastOutcome = outcome;
    lastPoints = pts;
    history.unshift({
      turn,
      playerId: selectedPlayerId,
      playerName: getPlayerName(selectedPlayerId),
      choice: selectedChoice,
      category: currentPrompt.category,
      promptText: currentPrompt.text,
      outcome,
      points: pts,
    });
    if (history.length > 25) history.length = 25;

    phase = 'turn_result';
    phaseEndsAt = Date.now() + TURN_RESULT_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed) return;
      if (turn >= maxTurns) {
        finishMatch();
      } else {
        turn += 1;
        // Pass spinner baton cleanly to the next human player (or next in list)
        const prevIdx = playerIds.indexOf(selectedPlayerId!);
        spinnerPlayerId = playerIds[(prevIdx + 1) % playerIds.length];
        if (isBotId(spinnerPlayerId)) {
          const firstHuman = playerIds.find((id) => !isBotId(id));
          if (firstHuman) spinnerPlayerId = firstHuman;
        }
        selectedPlayerId = null;
        selectedChoice = null;
        currentPrompt = null;
        phase = 'idle';
        phaseEndsAt = 0;
        broadcast();
      }
    }, TURN_RESULT_MS);
  };

  const handleAction = (userId: string, action: GameActionPayload) => {
    if (destroyed) return;
    if (!playerIds.includes(userId)) return;

    switch (action.kind) {
      case 'tod_spin':
        if (phase === 'idle' && (userId === spinnerPlayerId || userId === hostId)) {
          performSpin();
        }
        break;
      case 'tod_set_category': {
        const cat = action.category;
        if (typeof cat === 'string' && VALID_CATEGORIES.includes(cat as TodCategory)) {
          selectedCategory = cat as TodCategory;
          broadcast();
        }
        break;
      }
      case 'tod_choose': {
        if (typeof action.choice === 'string' && VALID_CHOICES.includes(action.choice as TodChoice)) {
          handleChoose(userId, action.choice as TodChoice);
        }
        break;
      }
      case 'tod_resolve': {
        if (typeof action.outcome === 'string' && VALID_OUTCOMES.includes(action.outcome as TodOutcome)) {
          handleResolve(userId, action.outcome as TodOutcome);
        }
        break;
      }
      case 'tod_add_prompt': {
        const pType = action.promptType;
        const pCat = action.category;
        const rawText = typeof action.text === 'string' ? action.text.trim().slice(0, 180) : '';
        if (
          rawText.length >= 6 &&
          typeof pType === 'string' &&
          VALID_CHOICES.includes(pType as TodChoice) &&
          typeof pCat === 'string' &&
          VALID_PROMPT_CATEGORIES.includes(pCat as Exclude<TodCategory, 'all'>)
        ) {
          if (customPrompts.length < 40) {
            customPrompts.push({
              id: `custom_${crypto.randomUUID()}`,
              type: pType as TodChoice,
              category: pCat as Exclude<TodCategory, 'all'>,
              text: rawText,
              isCustom: true,
              addedBy: getPlayerName(userId),
            });
            broadcast();
          }
        }
        break;
      }
      case 'tod_reaction': {
        const emoji = typeof action.emoji === 'string' ? action.emoji : '';
        if ((TOD_REACTIONS as readonly string[]).includes(emoji) && ctx.emitReaction) {
          ctx.emitReaction(emoji, userId, getPlayerName(userId));
        }
        break;
      }
      case 'tod_end_game': {
        if (userId === hostId && phase !== 'finished') {
          finishMatch();
        }
        break;
      }
      default:
        break;
    }
  };

  return {
    gameId: 'truth-or-dare',
    start() {
      phase = 'idle';
      turn = 1;
      spinnerPlayerId = playerIds.find((id) => !isBotId(id)) ?? playerIds[0];
      broadcast();
    },
    handleAction,
    getStateFor() {
      return getState();
    },
    forfeit(_disconnectedUserId: string): GameFinishPayload {
      // Truth or Dare continues with remaining players unless match explicitly ends
      return {
        scores: computeScores(),
        winnerId,
        isDraw,
        modeLabel: `${playerIds.length} Players · Party`,
      };
    },
    destroy() {
      destroyed = true;
      clearTimers();
    },
  };
}
