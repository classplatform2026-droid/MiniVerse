import crypto from 'node:crypto';
import { TOD_PROMPT_BANK } from '../truthOrDarePrompts.ts';
import { TOD_REACTIONS } from '../../src/shared/games.ts';
import type {
  TodAnswerType,
  TodCategory,
  TodChatMessage,
  TodChoice,
  TodMatchState,
  TodOutcome,
  TodPlayerStats,
  TodPrompt,
  TodSubmission,
  TodTurnRecord,
} from '../../src/shared/types.ts';
import type { GameActionPayload, GameFinishPayload, GameSessionContext, MiniGameSession } from './registry.ts';

const VALID_CATEGORIES: TodCategory[] = ['friends', 'family', 'funny'];
const VALID_CHOICES: TodChoice[] = ['truth', 'dare'];

const SPIN_DURATION_MS = 3800;
const CHOOSE_TIMER_MS = 30000;
const RESPOND_TIMER_MS = 60000;
const VOTE_TIMER_MS = 30000;
const TURN_RESULT_MS = 3000;
const MAX_SKIPS_PER_PLAYER = 2;
const MAX_MEDIA_DATA_URL_LEN = 700_000; // ~500KB base64 cap

const ALLOWED_IMAGE_PREFIXES = [
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/png;base64,',
  'data:image/webp;base64,',
];

const ALLOWED_AUDIO_PREFIXES = [
  'data:audio/webm;base64,',
  'data:audio/webm;codecs=opus;base64,',
  'data:audio/mp4;base64,',
  'data:audio/ogg;base64,',
  'data:audio/ogg;codecs=opus;base64,',
  'data:audio/mpeg;base64,',
  'data:audio/wav;base64,',
];

function isBotId(id: string): boolean {
  return id.startsWith('__miniverse_practice_ai');
}

function isValidMediaUrl(url: unknown, kind: 'photo' | 'voice'): url is string {
  if (typeof url !== 'string' || url.length < 32 || url.length > MAX_MEDIA_DATA_URL_LEN) {
    return false;
  }
  const prefixes = kind === 'photo' ? ALLOWED_IMAGE_PREFIXES : ALLOWED_AUDIO_PREFIXES;
  return prefixes.some((p) => url.startsWith(p));
}

export function createTruthOrDareSession(ctx: GameSessionContext): MiniGameSession {
  const playerIds = [...ctx.players];
  let hostId = ctx.hostId || playerIds[0];
  const maxTurns = Math.min(18, Math.max(6, playerIds.length * 3));

  const playerStats: Record<string, TodPlayerStats> = {};
  for (const pid of playerIds) {
    playerStats[pid] = {
      score: 0,
      truths: 0,
      dares: 0,
      skipped: 0,
      failed: 0,
      skipsLeft: MAX_SKIPS_PER_PLAYER,
      turns: 0,
    };
  }

  let phase: TodMatchState['phase'] = 'idle';
  let turn = 1;
  let spinnerPlayerId = playerIds.find((id) => !isBotId(id)) ?? playerIds[0];
  let selectedPlayerId: string | null = null;
  let spinAngle = 0;
  let spinNonce = 0;
  let selectedCategory: TodCategory = VALID_CATEGORIES.includes(ctx.initialCategory as TodCategory)
    ? (ctx.initialCategory as TodCategory)
    : 'funny';
  let selectedChoice: TodChoice | null = null;
  let currentPrompt: TodPrompt | null = null;
  let currentSubmission: TodSubmission | null = null;
  let votes: Record<string, 'pass' | 'fail'> = {};
  let lastOutcome: TodOutcome | null = null;
  let lastPoints = 0;
  let lastVoteSummary: { pass: number; fail: number; passPct: number } | null = null;
  let phaseEndsAt = 0;
  let winnerId: string | null = null;
  let isDraw = false;
  let xpEarned: Record<string, number> = {};

  const customPrompts: TodPrompt[] = [];
  const usedPromptIds = new Set<string>();
  const history: TodTurnRecord[] = [];
  const chatMessages: TodChatMessage[] = [];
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

  const pushChat = (msg: Omit<TodChatMessage, 'id' | 'createdAt'>) => {
    chatMessages.push({
      ...msg,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    });
    if (chatMessages.length > 40) {
      chatMessages.splice(0, chatMessages.length - 40);
    }
  };

  const getActiveConnectedPlayers = (): string[] => {
    if (ctx.getConnectedIds) {
      const live = ctx.getConnectedIds().filter((id) => playerIds.includes(id));
      if (live.length > 0) return live;
    }
    return playerIds;
  };

  const getEligibleVoters = (): string[] => {
    const connected = getActiveConnectedPlayers();
    return connected.filter((id) => id !== selectedPlayerId);
  };

  const getState = (): TodMatchState => ({
    gameId: 'truth-or-dare',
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
      Object.entries(playerStats).map(([k, v]) => [k, { ...v }]),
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
    maxSkipsPerPlayer: MAX_SKIPS_PER_PLAYER,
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
      (p) => p.type === choice && p.category === selectedCategory,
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
      modeLabel: `${playerIds.length} Players · ${selectedCategory}`,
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
    phase = 'idle';
    phaseEndsAt = 0;
    broadcast();
  };

  const finalizeRound = (outcome: TodOutcome, passCount = 0, failCount = 0) => {
    if (destroyed || phase === 'turn_result' || phase === 'finished') return;
    clearTimers();

    const pid = selectedPlayerId;
    const totalVotes = passCount + failCount;
    const passPct =
      outcome === 'skipped' || outcome === 'timeout'
        ? 0
        : totalVotes > 0
          ? Math.round((passCount / totalVotes) * 100)
          : 100;

    let pts = 0;
    if (pid && playerStats[pid]) {
      const stats = playerStats[pid];
      stats.turns += 1;
      if (outcome === 'skipped') {
        pts = -25;
        stats.score += pts;
        stats.skipped += 1;
      } else if (outcome === 'timeout') {
        pts = 0;
        stats.failed += 1;
      } else {
        const maxPts = selectedChoice === 'dare' ? 20 : 10;
        pts = Math.round(maxPts * (passPct / 100));
        stats.score += pts;
        if (outcome === 'passed') {
          if (selectedChoice === 'dare') stats.dares += 1;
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
        passPct,
      });
      if (history.length > 25) history.length = 25;
    }

    phase = 'turn_result';
    phaseEndsAt = Date.now() + TURN_RESULT_MS;
    broadcast();

    timer = setTimeout(advanceToNextTurn, TURN_RESULT_MS);
  };

  const tallyVotesAndFinish = () => {
    let passCount = 0;
    let failCount = 0;
    for (const v of Object.values(votes)) {
      if (v === 'pass') passCount += 1;
      else if (v === 'fail') failCount += 1;
    }
    const outcome: TodOutcome = failCount > passCount ? 'failed' : 'passed';
    finalizeRound(outcome, passCount, failCount);
  };

  const scheduleBots = () => {
    if (!ctx.isPractice || destroyed) return;
    if (phase === 'choose' && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== 'choose' || !selectedPlayerId) return;
        handleChoose(selectedPlayerId, Math.random() < 0.5 ? 'truth' : 'dare');
      }, 1500);
    } else if (phase === 'respond' && selectedPlayerId && isBotId(selectedPlayerId)) {
      botTimer = setTimeout(() => {
        if (destroyed || phase !== 'respond' || !selectedPlayerId) return;
        if (selectedChoice === 'truth') {
          handleSubmit(selectedPlayerId, 'text', 'সত্যি বলতে আমিও মাঝে মাঝে এটা করি! 😄');
        } else {
          handleSubmit(selectedPlayerId, 'done');
        }
      }, 2400);
    } else if (phase === 'voting') {
      const botVoters = playerIds.filter((id) => isBotId(id) && id !== selectedPlayerId && !votes[id]);
      if (botVoters.length > 0) {
        botTimer = setTimeout(() => {
          if (destroyed || phase !== 'voting') return;
          for (const bid of botVoters) {
            if (!votes[bid]) {
              votes[bid] = Math.random() < 0.8 ? 'pass' : 'fail';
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

  const enterChoosePhase = (chosenId: string) => {
    selectedPlayerId = chosenId;
    selectedChoice = null;
    currentPrompt = null;
    currentSubmission = null;
    votes = {};
    phase = 'choose';
    phaseEndsAt = Date.now() + CHOOSE_TIMER_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed || phase !== 'choose' || !selectedPlayerId) return;
      handleChoose(selectedPlayerId, Math.random() < 0.5 ? 'truth' : 'dare');
    }, CHOOSE_TIMER_MS);

    scheduleBots();
  };

  const performSpin = () => {
    if (destroyed || phase !== 'idle') return;
    clearTimers();

    const connected = getActiveConnectedPlayers();
    const candidateBase = connected.length >= 2 ? connected : playerIds;
    const eligible =
      candidateBase.length > 1 && lastPickedQueue.length > 0
        ? candidateBase.filter((id) => id !== lastPickedQueue[lastPickedQueue.length - 1])
        : candidateBase;
    const pool = eligible.length > 0 ? eligible : candidateBase;
    const chosenId = pool[Math.floor(Math.random() * pool.length)];
    const chosenIndex = playerIds.indexOf(chosenId);

    lastPickedQueue.push(chosenId);
    if (lastPickedQueue.length > 3) lastPickedQueue.shift();

    // Bottle points upward (12 o'clock) at 0deg; rotate clockwise so neck aligns to player slot
    const segAngle = 360 / playerIds.length;
    const jitter = (Math.random() - 0.5) * Math.min(18, segAngle * 0.28);
    const targetMod = ((chosenIndex * segAngle + jitter) % 360 + 360) % 360;
    const currentMod = ((spinAngle % 360) + 360) % 360;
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
    phase = 'spinning';
    phaseEndsAt = Date.now() + SPIN_DURATION_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed) return;
      enterChoosePhase(chosenId);
    }, SPIN_DURATION_MS);
  };

  const handleChoose = (userId: string, choice: TodChoice) => {
    if (destroyed || phase !== 'choose') return;
    if (userId !== selectedPlayerId) return;
    if (!VALID_CHOICES.includes(choice)) return;
    clearTimers();

    selectedChoice = choice;
    currentPrompt = pickPrompt(choice);
    currentSubmission = null;
    votes = {};
    phase = 'respond';
    phaseEndsAt = Date.now() + RESPOND_TIMER_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed || phase !== 'respond') return;
      pushChat({
        userId: 'system',
        username: 'MiniVerse',
        text: `সময় শেষ! ${getPlayerName(selectedPlayerId!)} এই রাউন্ডে উত্তর দিতে পারেননি।`,
        kind: 'system',
      });
      finalizeRound('timeout', 0, 0);
    }, RESPOND_TIMER_MS);

    scheduleBots();
  };

  const handleSubmit = (
    userId: string,
    answerType: TodAnswerType,
    rawText?: string,
    rawMedia?: string,
  ) => {
    if (destroyed || phase !== 'respond') return;
    if (userId !== selectedPlayerId) return;
    if (!selectedChoice) return;

    let submission: TodSubmission | null = null;

    if (selectedChoice === 'truth') {
      const cleaned = typeof rawText === 'string' ? rawText.trim().slice(0, 300) : '';
      if (cleaned.length < 1) return;
      submission = { type: 'text', text: cleaned, submittedAt: Date.now() };
      pushChat({
        userId,
        username: getPlayerName(userId),
        text: cleaned,
        kind: 'truth_answer',
      });
    } else {
      if (answerType === 'photo') {
        if (!isValidMediaUrl(rawMedia, 'photo')) return;
        submission = { type: 'photo', mediaUrl: rawMedia, text: typeof rawText === 'string' ? rawText.trim().slice(0, 120) : undefined, submittedAt: Date.now() };
      } else if (answerType === 'voice') {
        if (!isValidMediaUrl(rawMedia, 'voice')) return;
        submission = { type: 'voice', mediaUrl: rawMedia, submittedAt: Date.now() };
      } else if (answerType === 'done') {
        submission = { type: 'done', text: 'Dare সম্পন্ন হয়েছে!', submittedAt: Date.now() };
      } else if (answerType === 'text') {
        const cleaned = typeof rawText === 'string' ? rawText.trim().slice(0, 300) : '';
        if (cleaned.length < 1) return;
        submission = { type: 'text', text: cleaned, submittedAt: Date.now() };
        pushChat({
          userId,
          username: getPlayerName(userId),
          text: cleaned,
          kind: 'truth_answer',
        });
      }
    }

    if (!submission) return;
    clearTimers();
    currentSubmission = submission;
    votes = {};
    phase = 'voting';
    phaseEndsAt = Date.now() + VOTE_TIMER_MS;
    broadcast();

    timer = setTimeout(() => {
      if (destroyed || phase !== 'voting') return;
      tallyVotesAndFinish();
    }, VOTE_TIMER_MS);

    scheduleBots();
  };

  const handleVote = (userId: string, vote: 'pass' | 'fail') => {
    if (destroyed || phase !== 'voting') return;
    if (userId === selectedPlayerId) return;
    if (vote !== 'pass' && vote !== 'fail') return;

    votes[userId] = vote;
    broadcast();

    const eligible = getEligibleVoters();
    if (eligible.length > 0 && eligible.every((id) => Boolean(votes[id]))) {
      tallyVotesAndFinish();
    }
  };

  const handleSkip = (userId: string) => {
    if (destroyed || (phase !== 'choose' && phase !== 'respond')) return;
    if (userId !== selectedPlayerId && userId !== hostId) return;
    const stats = selectedPlayerId ? playerStats[selectedPlayerId] : null;
    if (userId === selectedPlayerId && stats && stats.skipsLeft <= 0) return;

    if (stats && userId === selectedPlayerId) {
      stats.skipsLeft = Math.max(0, stats.skipsLeft - 1);
    }
    pushChat({
      userId: 'system',
      username: 'MiniVerse',
      text: `${getPlayerName(selectedPlayerId!)} এই পালা Skip করেছেন।`,
      kind: 'system',
    });
    finalizeRound('skipped', 0, 0);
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
        if (userId === hostId && typeof cat === 'string' && VALID_CATEGORIES.includes(cat as TodCategory)) {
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
      case 'tod_submit': {
        handleSubmit(
          userId,
          action.answerType as TodAnswerType,
          typeof action.text === 'string' ? action.text : undefined,
          typeof action.mediaUrl === 'string' ? action.mediaUrl : undefined,
        );
        break;
      }
      case 'tod_vote': {
        if (action.vote === 'pass' || action.vote === 'fail') {
          handleVote(userId, action.vote);
        }
        break;
      }
      case 'tod_skip': {
        handleSkip(userId);
        break;
      }
      case 'tod_chat': {
        const txt = typeof action.text === 'string' ? action.text.trim().slice(0, 220) : '';
        if (txt.length > 0) {
          pushChat({ userId, username: getPlayerName(userId), text: txt, kind: 'chat' });
          broadcast();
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
          VALID_CATEGORIES.includes(pCat as TodCategory)
        ) {
          if (customPrompts.length < 40) {
            customPrompts.push({
              id: `custom_${crypto.randomUUID()}`,
              type: pType as TodChoice,
              category: pCat as TodCategory,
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
      pushChat({
        userId: 'system',
        username: 'MiniVerse',
        text: `গেম শুরু হয়েছে! ক্যাটাগরি: ${selectedCategory.toUpperCase()}`,
        kind: 'system',
      });
      broadcast();
    },
    handleAction,
    getStateFor() {
      return getState();
    },
    setHostId(newHostId: string) {
      hostId = newHostId;
      pushChat({
        userId: 'system',
        username: 'MiniVerse',
        text: `${getPlayerName(newHostId)} এখন নতুন হোস্ট!`,
        kind: 'system',
      });
      broadcast();
    },
    handlePlayerLeft(leftUserId: string) {
      if (destroyed || phase === 'finished') return;
      if (selectedPlayerId === leftUserId && (phase === 'choose' || phase === 'respond' || phase === 'voting')) {
        pushChat({
          userId: 'system',
          username: 'MiniVerse',
          text: `${getPlayerName(leftUserId)} রুম ছেড়েছেন — পরের রাউন্ডে যাওয়া হচ্ছে।`,
          kind: 'system',
        });
        finalizeRound('skipped', 0, 0);
      } else if (phase === 'voting') {
        const eligible = getEligibleVoters();
        if (eligible.length > 0 && eligible.every((id) => Boolean(votes[id]))) {
          tallyVotesAndFinish();
        }
      } else if (phase === 'idle' && spinnerPlayerId === leftUserId) {
        const connected = getActiveConnectedPlayers();
        spinnerPlayerId = connected.find((id) => !isBotId(id)) ?? hostId;
        broadcast();
      }
    },
    forfeit(_disconnectedUserId: string): GameFinishPayload {
      return {
        scores: computeScores(),
        winnerId,
        isDraw,
        modeLabel: `${playerIds.length} Players · ${selectedCategory}`,
      };
    },
    destroy() {
      destroyed = true;
      clearTimers();
    },
  };
}
