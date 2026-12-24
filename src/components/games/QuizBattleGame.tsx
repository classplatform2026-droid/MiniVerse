import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Trophy, WifiOff, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { sfx } from '../../lib/sound';
import type { QuizMatchState } from '../../shared/types';
import { Avatar } from '../Avatar';
import { useConfirm } from '../ConfirmDialog';

const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const QUESTION_MS = 12000;

function CountdownRing({ remainingMs, active }: { remainingMs: number; active: boolean }) {
  const sec = Math.ceil(remainingMs / 1000);
  const ratio = active ? Math.max(0, Math.min(1, remainingMs / QUESTION_MS)) : 0;
  const r = 23;
  const circ = 2 * Math.PI * r;
  const urgent = active && sec <= 3;

  return (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 56 56" className="w-full h-full -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3.5" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={urgent ? '#f43f5e' : '#f4b942'}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-100 linear"
        />
      </svg>
      <span
        className={`absolute font-mono text-base font-bold tabular-nums ${
          urgent ? 'text-rose-400' : 'text-white'
        }`}
      >
        {active ? `${sec}` : '—'}
      </span>
    </div>
  );
}

export function QuizBattleGame({ state }: { state: QuizMatchState }) {
  const {
    user,
    activeRoom,
    opponentDisconnectedSec,
    lastMatchMeta,
    sendWs,
    leaveRoom,
    voteRematch,
  } = useApp();
  const confirmAction = useConfirm();

  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [timeLeftMs, setTimeLeftMs] = useState(0);
  const lastRevealQuestionRef = useRef<number>(-1);
  const finishedPlayedRef = useRef(false);

  const mePlayer = activeRoom?.players.find((p) => p.id === user?.id);
  const oppPlayer = activeRoom?.players.find((p) => p.id !== user?.id);

  useEffect(() => {
    if (state.phase === 'question') {
      setSelectedOpt(null);
      finishedPlayedRef.current = false;
    }
  }, [state.phase, state.questionIndex]);

  useEffect(() => {
    if (state.phase === 'reveal' && state.lastReveal && user) {
      if (lastRevealQuestionRef.current !== state.lastReveal.questionIndex) {
        lastRevealQuestionRef.current = state.lastReveal.questionIndex;
        const myAns = state.lastReveal.answers[user.id];
        if (myAns && myAns.points > 0) sfx.correct();
        else sfx.wrong();
      }
    } else if (state.phase === 'finished' && user && !finishedPlayedRef.current) {
      finishedPlayedRef.current = true;
      if (state.isDraw) sfx.tap();
      else if (state.winnerId === user.id) sfx.win();
      else sfx.lose();
    }
  }, [state.phase, state.lastReveal, state.winnerId, state.isDraw, user]);

  useEffect(() => {
    if (!state.phaseEndsAt) {
      setTimeLeftMs(0);
      return;
    }
    const offset = state.serverTime - Date.now();
    const tick = () => setTimeLeftMs(Math.max(0, state.phaseEndsAt - (Date.now() + offset)));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [state.phaseEndsAt, state.serverTime]);

  const handleAnswer = (idx: number) => {
    if (!user || state.phase !== 'question') return;
    if (state.answeredIds.includes(user.id) || selectedOpt !== null) return;
    setSelectedOpt(idx);
    sfx.lockIn();
    sendWs({
      type: 'game:action',
      action: { kind: 'answer', questionIndex: state.questionIndex, optionIndex: idx },
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (state.phase !== 'question') return;
      if (['1', '2', '3', '4'].includes(e.key)) handleAnswer(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!user || !activeRoom) return null;

  const myScore = state.scores[user.id] ?? 0;
  const oppScore = oppPlayer ? state.scores[oppPlayer.id] ?? 0 : 0;
  const myAnswered = state.answeredIds.includes(user.id) || selectedOpt !== null;
  const oppAnswered = oppPlayer ? state.answeredIds.includes(oppPlayer.id) : false;

  return (
    <div className="max-w-3xl mx-auto py-2 animate-fade-in-up">
      {/* Top Match Utility */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() =>
            confirmAction({
              title: state.phase === 'finished' ? 'Leave match?' : 'Exit match?',
              description: state.phase === 'finished' ? undefined : 'You may forfeit this match.',
              confirmLabel: 'Exit',
              cancelLabel: 'Stay',
              onConfirm: leaveRoom,
            })
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit match</span>
        </button>
        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
          <span>Quiz Battle</span>
          <span>·</span>
          <span className="text-zinc-200">
            Q{Math.min(state.totalQuestions, state.questionIndex + 1)}/{state.totalQuestions}
          </span>
        </div>
      </div>

      {opponentDisconnectedSec !== null && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Opponent disconnected. Forfeit in {opponentDisconnectedSec}s if they do not reconnect.</span>
        </div>
      )}

      {/* Tournament Scoreboard */}
      <div className="rounded-3xl mv-panel p-3.5 sm:p-5 mb-4 sm:mb-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-5">
          {/* Player Me */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Avatar avatarId={mePlayer?.avatarId || user.avatarId} username={user.username} size="sm" className="sm:w-11 sm:h-11" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-white truncate">{user.username}</p>
                <p className="text-[10.5px] sm:text-[11px] font-mono text-indigo-300 mt-0.5 truncate">
                  {myAnswered && state.phase === 'question' ? 'Locked in' : 'You'}
                </p>
              </div>
            </div>
            <div className="sm:ml-auto font-mono text-xl sm:text-3xl font-bold text-white tabular-nums leading-none">
              {myScore}
            </div>
          </div>

          <CountdownRing remainingMs={timeLeftMs} active={state.phase === 'question'} />

          {/* Opponent */}
          <div className="flex flex-col sm:flex-row-reverse sm:items-center gap-1.5 sm:gap-3 text-right min-w-0 items-end">
            <div className="flex items-center flex-row-reverse gap-2 sm:gap-3 min-w-0">
              <Avatar
                avatarId={oppPlayer?.avatarId || 'prism'}
                username={oppPlayer?.username || 'Opponent'}
                size="sm"
                className="sm:w-11 sm:h-11"
              />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-white truncate">
                  {oppPlayer?.username || 'Opponent'}
                </p>
                <p className="text-[10.5px] sm:text-[11px] font-mono text-zinc-400 mt-0.5 truncate">
                  {oppAnswered && state.phase === 'question' ? 'Answered' : oppPlayer?.isBot ? 'AI' : 'Opp'}
                </p>
              </div>
            </div>
            <div className="sm:mr-auto font-mono text-xl sm:text-3xl font-bold text-white tabular-nums leading-none">
              {oppScore}
            </div>
          </div>
        </div>

        {/* Round Progress Dots */}
        <div className="mt-4 flex items-center gap-1.5">
          {Array.from({ length: state.totalQuestions }).map((_, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i < state.questionIndex
                  ? 'bg-[#6366f1]'
                  : i === state.questionIndex && state.phase !== 'starting'
                    ? 'bg-[#f4b942]'
                    : 'bg-white/[0.08]'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Starting */}
      {state.phase === 'starting' && (
        <div className="rounded-3xl mv-panel p-12 text-center animate-pop-in">
          <p className="text-xs font-mono text-indigo-300 mb-2">Preparing Arena</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Get Ready for Question 1
          </h2>
          <p className="mt-2.5 text-sm text-zinc-400">
            7 identical questions · faster answers earn up to +50 bonus points
          </p>
        </div>
      )}

      {/* Question & Reveal Stage */}
      {(state.phase === 'question' || state.phase === 'reveal') && state.currentQuestion && (
        <div className="rounded-3xl mv-panel p-4 sm:p-9 animate-fade-in-up">
          <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-3">
            <span className="text-xs font-medium text-indigo-300">
              {state.currentQuestion.category}
            </span>
            <span className="text-[11px] font-mono text-zinc-500 hidden sm:inline">
              Keys 1–4
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-[28px] font-bold text-white leading-snug">
            {state.currentQuestion.question}
          </h2>

          <div className="mt-5 sm:mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
            {state.currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedOpt === idx || (state.lastReveal?.answers[user.id]?.optionIndex === idx);
              const isCorrect = state.phase === 'reveal' && state.lastReveal?.correctIndex === idx;
              const isWrongPicked =
                state.phase === 'reveal' && isSelected && state.lastReveal?.correctIndex !== idx;
              const oppPicked =
                state.phase === 'reveal' && oppPlayer && state.lastReveal?.answers[oppPlayer.id]?.optionIndex === idx;

              let style =
                'bg-[#0f121a] border-white/[0.08] text-zinc-100 hover:bg-[#171b27] hover:border-indigo-400/50';
              if (state.phase === 'question' && isSelected) {
                style = 'bg-indigo-500/18 border-indigo-400 text-white shadow-[0_0_0_1px_rgba(129,140,248,0.3)]';
              } else if (isCorrect) {
                style = 'bg-emerald-500/18 border-emerald-400 text-emerald-100';
              } else if (isWrongPicked) {
                style = 'bg-rose-500/18 border-rose-400 text-rose-100';
              } else if (state.phase === 'reveal') {
                style = 'bg-[#0b0d13] border-white/[0.04] text-zinc-500';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={state.phase !== 'question' || myAnswered}
                  onClick={() => handleAnswer(idx)}
                  className={`min-h-[64px] p-4 rounded-2xl border text-left transition-all flex items-center gap-3.5 cursor-pointer disabled:cursor-default ${style}`}
                >
                  <span className="w-8 h-8 rounded-lg bg-white/[0.07] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    {OPTION_KEYS[idx]}
                  </span>
                  <span className="text-[14.5px] font-medium flex-1 leading-snug">{opt}</span>
                  {isCorrect && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                  {isWrongPicked && <X className="w-4 h-4 text-rose-400 shrink-0" />}
                  {oppPicked && (
                    <span className="text-[11px] font-mono text-zinc-300 shrink-0">
                      {oppPlayer?.username.slice(0, 3)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {state.phase === 'reveal' && state.lastReveal && (
            <div className="mt-6 pt-4 border-t border-white/[0.07] flex items-center justify-between text-xs">
              <span
                className={
                  (state.lastReveal.answers[user.id]?.points ?? 0) > 0
                    ? 'text-emerald-400 font-semibold'
                    : 'text-rose-400 font-semibold'
                }
              >
                {(state.lastReveal.answers[user.id]?.points ?? 0) > 0
                  ? `Correct · +${state.lastReveal.answers[user.id].points} pts`
                  : state.lastReveal.answers[user.id]?.optionIndex === null
                    ? 'Time expired · +0 pts'
                    : 'Incorrect · +0 pts'}
              </span>
              {oppPlayer && (
                <span className="text-zinc-400 font-mono tabular-nums">
                  {oppPlayer.username}: +{state.lastReveal.answers[oppPlayer.id]?.points ?? 0}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Championship Result Card */}
      {state.phase === 'finished' && (
        <div className="rounded-3xl mv-panel p-9 sm:p-12 text-center animate-pop-in relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[200px] rounded-full blur-3xl opacity-20"
            style={{
              background: state.isDraw ? '#94a3b8' : state.winnerId === user.id ? '#f4b942' : '#f43f5e',
            }}
          />
          <div
            className={`relative z-10 w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-5 border ${
              state.isDraw
                ? 'bg-zinc-700/20 border-white/10 text-zinc-200'
                : state.winnerId === user.id
                  ? 'bg-[#f4b942]/18 border-[#f4b942]/40 text-[#f4b942]'
                  : 'bg-rose-500/15 border-rose-500/35 text-rose-400'
            }`}
          >
            <Trophy className="w-8 h-8" />
          </div>
          <h2 className="relative z-10 font-display text-4xl font-bold text-white">
            {state.isDraw ? 'Match Draw' : state.winnerId === user.id ? 'Victory' : 'Defeat'}
          </h2>
          <p className="relative z-10 mt-2.5 font-mono text-3xl font-bold text-zinc-100 tabular-nums">
            {myScore} <span className="text-zinc-600">—</span> {oppScore}
          </p>
          <p className="relative z-10 mt-2.5 text-sm text-[#f4b942] font-semibold">
            +{lastMatchMeta?.xpEarned ?? state.xpEarned[user.id] ?? 0} XP earned
          </p>
          {lastMatchMeta && lastMatchMeta.unlockedAchievements.length > 0 && (
            <p className="relative z-10 mt-1 text-xs text-emerald-400">
              {lastMatchMeta.unlockedAchievements.length} achievement unlocked
            </p>
          )}
          <div className="relative z-10 mt-8 flex flex-col sm:flex-row gap-3 max-w-sm mx-auto">
            <button
              type="button"
              onClick={voteRematch}
              className="flex-1 h-12 rounded-xl mv-btn-primary font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Rematch</span>
            </button>
            <button
              type="button"
              onClick={() =>
                confirmAction({
                  title: 'Leave room?',
                  confirmLabel: 'Leave',
                  cancelLabel: 'Stay',
                  onConfirm: leaveRoom,
                })
              }
              className="flex-1 h-12 rounded-xl mv-btn-secondary font-medium text-sm cursor-pointer"
            >
              Back to Hub
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
