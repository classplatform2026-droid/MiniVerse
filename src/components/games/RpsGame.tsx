import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Trophy, WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { sfx } from '../../lib/sound';
import type { RpsChoice, RpsMatchState } from '../../shared/types';
import { Avatar } from '../Avatar';
import { useConfirm } from '../ConfirmDialog';

function RpsGlyph({ choice, className = 'w-12 h-12' }: { choice: RpsChoice; className?: string }) {
  if (choice === 'rock') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill="none">
        <polygon
          points="32,8 54,20 50,48 28,56 10,42 14,18"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <polyline points="14,18 34,26 54,20" stroke="currentColor" strokeWidth="2" strokeOpacity="0.55" />
        <line x1="34" y1="26" x2="28" y2="56" stroke="currentColor" strokeWidth="2" strokeOpacity="0.55" />
      </svg>
    );
  }
  if (choice === 'paper') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill="none">
        <polygon
          points="14,10 42,10 52,20 52,54 14,54"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <polyline points="42,10 42,20 52,20" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
        <line x1="23" y1="30" x2="43" y2="30" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.65" />
        <line x1="23" y1="39" x2="39" y2="39" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.65" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <circle cx="20" cy="46" r="8" stroke="currentColor" strokeWidth="2.8" fill="currentColor" fillOpacity="0.14" />
      <circle cx="44" cy="46" r="8" stroke="currentColor" strokeWidth="2.8" fill="currentColor" fillOpacity="0.14" />
      <line x1="25" y1="40" x2="46" y2="10" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="39" y1="40" x2="18" y2="10" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

const CHOICES: { id: RpsChoice; label: string; beats: string }[] = [
  { id: 'rock', label: 'Rock', beats: 'Beats Scissors' },
  { id: 'paper', label: 'Paper', beats: 'Beats Rock' },
  { id: 'scissors', label: 'Scissors', beats: 'Beats Paper' },
];

export function RpsGame({ state }: { state: RpsMatchState }) {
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

  const [timeLeftMs, setTimeLeftMs] = useState(0);
  const revealedRoundRef = useRef(0);
  const finishedPlayedRef = useRef(false);

  const mePlayer = activeRoom?.players.find((p) => p.id === user?.id);
  const oppPlayer = activeRoom?.players.find((p) => p.id !== user?.id);

  useEffect(() => {
    if (state.phase === 'choosing') finishedPlayedRef.current = false;
    if (state.phase === 'reveal' && state.lastReveal && user) {
      if (revealedRoundRef.current !== state.lastReveal.round) {
        revealedRoundRef.current = state.lastReveal.round;
        if (state.lastReveal.isTie) sfx.tap();
        else if (state.lastReveal.winnerId === user.id) sfx.correct();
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

  if (!user || !activeRoom) return null;

  const myScore = state.scores[user.id] ?? 0;
  const oppScore = oppPlayer ? state.scores[oppPlayer.id] ?? 0 : 0;
  const myLocked = Boolean(state.myChoice) || state.lockedInIds.includes(user.id);
  const oppLocked = oppPlayer ? state.lockedInIds.includes(oppPlayer.id) : false;
  const secDisplay = Math.ceil(timeLeftMs / 1000);

  const pick = (choice: RpsChoice) => {
    if (state.phase !== 'choosing' || myLocked) return;
    sfx.lockIn();
    sendWs({
      type: 'game:action',
      action: { kind: 'rps', round: state.round, choice },
    });
  };

  const myReveal = state.lastReveal?.choices[user.id] ?? null;
  const oppReveal = oppPlayer ? state.lastReveal?.choices[oppPlayer.id] ?? null : null;

  return (
    <div className="max-w-3xl mx-auto py-2 animate-fade-in-up">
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
        <div className="text-xs text-zinc-400 font-mono tabular-nums">
          Best of {state.bestOf} · <span className="text-zinc-200">Round {state.round}</span>
        </div>
      </div>

      {opponentDisconnectedSec !== null && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Opponent disconnected. Forfeit in {opponentDisconnectedSec}s.</span>
        </div>
      )}

      {/* Duel Scoreboard */}
      <div className="rounded-3xl mv-panel p-3.5 sm:p-5 mb-4 sm:mb-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Avatar avatarId={mePlayer?.avatarId || user.avatarId} username={user.username} size="sm" className="sm:w-11 sm:h-11" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white truncate">{user.username}</p>
              <div className="flex items-center gap-1 sm:gap-1.5 mt-1 sm:mt-1.5">
                {Array.from({ length: state.targetWins }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-3 sm:w-4 h-1.5 rounded-full transition-colors ${
                      i < myScore ? 'bg-[#f4b942] shadow-[0_0_8px_rgba(244,185,66,0.65)]' : 'bg-white/10'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="text-center font-mono text-xl sm:text-3xl font-bold text-white tabular-nums tracking-tight px-1">
            {myScore} <span className="text-zinc-600">:</span> {oppScore}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-row-reverse text-right min-w-0">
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
              <div className="flex items-center justify-end gap-1 sm:gap-1.5 mt-1 sm:mt-1.5">
                {Array.from({ length: state.targetWins }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-3 sm:w-4 h-1.5 rounded-full transition-colors ${
                      i < oppScore ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.65)]' : 'bg-white/10'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Starting */}
      {state.phase === 'starting' && (
        <div className="rounded-3xl mv-panel p-12 text-center animate-pop-in">
          <p className="text-xs font-mono text-[#f4b942] mb-2">Best of {state.bestOf}</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            First to {state.targetWins} wins
          </h2>
          <p className="mt-2.5 text-sm text-zinc-400">
            Select secretly, then reveal both choices simultaneously.
          </p>
        </div>
      )}

      {/* Secret Selection Stage */}
      {state.phase === 'choosing' && (
        <div className="rounded-3xl mv-panel p-4 sm:p-9 animate-fade-in-up">
          <div className="flex items-center justify-between mb-5 sm:mb-7">
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                {myLocked ? 'Move locked in' : 'Select your move'}
              </h2>
              <p className="text-xs text-zinc-400 mt-1 truncate">
                {oppLocked
                  ? `${oppPlayer?.username || 'Opponent'} is locked in`
                  : `Waiting for ${oppPlayer?.username || 'opponent'}...`}
              </p>
            </div>
            <span
              className={`font-mono text-2xl font-bold tabular-nums shrink-0 ml-3 ${
                secDisplay <= 3 ? 'text-rose-400' : 'text-[#f4b942]'
              }`}
            >
              {secDisplay}s
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-5">
            {CHOICES.map((c) => {
              const selected = state.myChoice === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={myLocked}
                  onClick={() => pick(c.id)}
                  className={`group flex flex-col items-center justify-center p-3 sm:p-8 rounded-2xl border transition-all duration-200 cursor-pointer disabled:cursor-default min-h-[116px] ${
                    selected
                      ? 'bg-[#f4b942]/14 border-[#f4b942] text-[#f4b942] shadow-[0_12px_36px_-16px_rgba(244,185,66,0.55)] scale-[1.02]'
                      : myLocked
                        ? 'bg-[#0b0d13] border-white/[0.04] text-zinc-600'
                        : 'bg-[#0f121a] border-white/[0.08] text-zinc-200 hover:border-[#f4b942]/55 hover:bg-[#171b27] hover:text-white active:scale-[0.98]'
                  }`}
                >
                  <div
                    className={`w-12 h-12 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mb-2.5 sm:mb-4 border transition-colors ${
                      selected
                        ? 'border-[#f4b942]/40 bg-[#f4b942]/10'
                        : 'border-white/[0.07] bg-white/[0.02] group-hover:border-white/20'
                    }`}
                  >
                    <RpsGlyph choice={c.id} className="w-7 h-7 sm:w-11 sm:h-11 transition-transform group-hover:scale-105" />
                  </div>
                  <span className="font-display text-xs sm:text-lg font-bold">{c.label}</span>
                  <span className="text-[11px] text-zinc-500 mt-0.5 hidden sm:block">{c.beats}</span>
                  {selected && (
                    <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#f4b942]">
                      <Check className="w-3.5 h-3.5" /> Locked
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Simultaneous Reveal Clash */}
      {state.phase === 'reveal' && state.lastReveal && (
        <div className="rounded-3xl mv-panel p-5 sm:p-11 text-center animate-pop-in">
          <p
            className={`font-display text-lg sm:text-xl font-bold mb-5 sm:mb-7 ${
              state.lastReveal.isTie
                ? 'text-zinc-200'
                : state.lastReveal.winnerId === user.id
                  ? 'text-emerald-400'
                  : 'text-rose-400'
            }`}
          >
            {state.lastReveal.isTie
              ? 'Round Tied'
              : state.lastReveal.winnerId === user.id
                ? 'You won the round'
                : `${oppPlayer?.username || 'Opponent'} won the round`}
          </p>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 sm:gap-5 max-w-md mx-auto">
            <div
              className={`flex flex-col items-center p-4 sm:p-6 rounded-2xl border ${
                state.lastReveal.winnerId === user.id
                  ? 'bg-emerald-500/10 border-emerald-400/45'
                  : 'bg-[#0f121a] border-white/[0.08]'
              }`}
            >
              {myReveal ? (
                <>
                  <RpsGlyph choice={myReveal} className="w-12 h-12 sm:w-16 sm:h-16 text-[#f4b942]" />
                  <span className="mt-2.5 sm:mt-3 font-display text-sm sm:text-base font-bold capitalize text-white">{myReveal}</span>
                </>
              ) : (
                <span className="py-6 sm:py-8 text-xs text-zinc-500">Timed out</span>
              )}
              <span className="text-[11px] text-zinc-400 mt-0.5">You</span>
            </div>

            <span className="font-display text-xs sm:text-base font-bold tracking-widest text-zinc-600">VS</span>

            <div
              className={`flex flex-col items-center p-4 sm:p-6 rounded-2xl border ${
                oppPlayer && state.lastReveal.winnerId === oppPlayer.id
                  ? 'bg-rose-500/10 border-rose-400/45'
                  : 'bg-[#0f121a] border-white/[0.08]'
              }`}
            >
              {oppReveal ? (
                <>
                  <RpsGlyph choice={oppReveal} className="w-12 h-12 sm:w-16 sm:h-16 text-indigo-400" />
                  <span className="mt-2.5 sm:mt-3 font-display text-sm sm:text-base font-bold capitalize text-white">{oppReveal}</span>
                </>
              ) : (
                <span className="py-6 sm:py-8 text-xs text-zinc-500">Timed out</span>
              )}
              <span className="text-[11px] text-zinc-400 mt-0.5 truncate max-w-[84px] sm:max-w-[96px]">
                {oppPlayer?.username || 'Opponent'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Championship Result Card */}
      {state.phase === 'finished' && (
        <div className="rounded-3xl mv-panel p-9 sm:p-12 text-center animate-pop-in relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[200px] rounded-full blur-3xl opacity-20"
            style={{ background: state.winnerId === user.id ? '#f4b942' : '#f43f5e' }}
          />
          <div
            className={`relative z-10 w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-5 border ${
              state.winnerId === user.id
                ? 'bg-[#f4b942]/18 border-[#f4b942]/40 text-[#f4b942]'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-400'
            }`}
          >
            <Trophy className="w-8 h-8" />
          </div>
          <h2 className="relative z-10 font-display text-4xl font-bold text-white">
            {state.winnerId === user.id ? 'Victory' : 'Defeat'}
          </h2>
          <p className="relative z-10 mt-2.5 font-mono text-3xl font-bold text-zinc-100 tabular-nums">
            {myScore} <span className="text-zinc-600">—</span> {oppScore}
          </p>
          <p className="relative z-10 mt-2.5 text-sm text-[#f4b942] font-semibold">
            +{lastMatchMeta?.xpEarned ?? state.xpEarned[user.id] ?? 0} XP earned
          </p>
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

      {/* Round Ledger */}
      {state.history.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-mono text-zinc-400">
          {state.history.map((r) => {
            const label = r.isTie ? 'TIE' : r.winnerId === user.id ? 'WIN' : 'LOSS';
            const cls = r.isTie
              ? 'text-zinc-400'
              : r.winnerId === user.id
                ? 'text-emerald-400'
                : 'text-rose-400';
            return (
              <span key={r.round}>
                R{r.round} <span className={`font-semibold ${cls}`}>{label}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
