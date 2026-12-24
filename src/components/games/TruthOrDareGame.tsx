import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Flame,
  MessageCircleQuestion,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { sfx } from '../../lib/sound';
import { TOD_CATEGORIES, TOD_REACTIONS } from '../../shared/games';
import type { RoomPlayer, TodCategory, TodChoice, TodMatchState } from '../../shared/types';
import { Avatar } from '../Avatar';

const WHEEL_PALETTE = [
  { fill: '#1b1828', accent: '#f43f5e' },
  { fill: '#151926', accent: '#f4b942' },
  { fill: '#181c2c', accent: '#6366f1' },
  { fill: '#14201f', accent: '#10b981' },
  { fill: '#221721', accent: '#ec4899' },
  { fill: '#1f1c18', accent: '#f59e0b' },
  { fill: '#161b26', accent: '#38bdf8' },
  { fill: '#1b1828', accent: '#a78bfa' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildWedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

function SpinWheel({
  players,
  spinAngle,
  spinning,
  canSpin,
  onSpin,
}: {
  players: RoomPlayer[];
  spinAngle: number;
  spinning: boolean;
  canSpin: boolean;
  onSpin: () => void;
}) {
  const count = Math.max(1, players.length);
  const segAngle = 360 / count;
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 144;

  return (
    <div className="relative flex flex-col items-center">
      {/* Top Pointer Needle */}
      <div className="relative z-20 -mb-3.5 drop-shadow-[0_6px_12px_rgba(244,185,66,0.5)]">
        <svg viewBox="0 0 36 32" className="w-8 h-7" fill="none">
          <path
            d="M18 30L4 4H32L18 30Z"
            fill="#f4b942"
            stroke="#08090d"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="11" r="3" fill="#08090d" />
        </svg>
      </div>

      {/* Outer Ring Glow */}
      <div className="relative rounded-full p-2.5 bg-gradient-to-b from-white/[0.12] to-white/[0.03] border border-white/[0.1] shadow-[0_24px_65px_-20px_rgba(0,0,0,0.95)]">
        <div
          className="relative w-[min(74vw,300px)] h-[min(74vw,300px)] sm:w-[320px] sm:h-[320px] rounded-full overflow-hidden"
          style={{
            transform: `rotate(${spinAngle}deg)`,
            transition: spinning
              ? 'transform 4.2s cubic-bezier(0.12, 0.86, 0.16, 1)'
              : 'transform 0.35s ease-out',
          }}
        >
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full">
            {players.map((p, idx) => {
              const start = idx * segAngle;
              const end = start + segAngle;
              const mid = start + segAngle / 2;
              const palette = WHEEL_PALETTE[idx % WHEEL_PALETTE.length];
              const labelPos = polarToCartesian(cx, cy, radius * 0.62, mid);
              const shortName = p.username.length > 10 ? `${p.username.slice(0, 9)}…` : p.username;
              const dotPos = polarToCartesian(cx, cy, radius * 0.91, mid);

              return (
                <g key={p.id}>
                  <path
                    d={buildWedgePath(cx, cy, radius, start, end)}
                    fill={palette.fill}
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="1.5"
                  />
                  {/* Accent outer edge stripe */}
                  <circle cx={dotPos.x} cy={dotPos.y} r="4.2" fill={palette.accent} />
                  {/* Player name */}
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill="#f4f4f6"
                    fontSize={count > 6 ? '11.5' : '13'}
                    fontWeight="600"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${mid - 90}, ${labelPos.x}, ${labelPos.y})`}
                  >
                    {shortName}
                  </text>
                </g>
              );
            })}
            <circle cx={cx} cy={cy} r={radius} fill="none" stroke="rgba(244,185,66,0.35)" strokeWidth="2.5" />
          </svg>
        </div>

        {/* Center Spin Trigger Hub */}
        <button
          type="button"
          disabled={!canSpin || spinning}
          onClick={onSpin}
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[78px] h-[78px] rounded-full border-4 border-[#08090d] font-display text-sm font-bold tracking-wider transition-all flex items-center justify-center shadow-2xl ${
            canSpin && !spinning
              ? 'bg-gradient-to-b from-[#f8c658] to-[#e9aa2d] text-[#090a0e] hover:scale-105 active:scale-95 cursor-pointer'
              : 'bg-[#171a24] text-zinc-400 cursor-default'
          }`}
        >
          {spinning ? '...' : 'SPIN'}
        </button>
      </div>
    </div>
  );
}

export function TruthOrDareGame({ state }: { state: TodMatchState }) {
  const {
    user,
    activeRoom,
    lastMatchMeta,
    todReactions,
    sendWs,
    leaveRoom,
    voteRematch,
    pushToast,
  } = useApp();

  const [showAddPrompt, setShowAddPrompt] = useState(false);
  const [newType, setNewType] = useState<TodChoice>('truth');
  const [newCat, setNewCat] = useState<Exclude<TodCategory, 'all'>>('funny');
  const [newText, setNewText] = useState('');

  const lastSpinNonceRef = useRef(state.spinNonce);
  const lastPhaseRef = useRef(state.phase);

  useEffect(() => {
    if (state.spinNonce !== lastSpinNonceRef.current) {
      lastSpinNonceRef.current = state.spinNonce;
      sfx.lockIn();
    }
    if (lastPhaseRef.current !== state.phase) {
      if (state.phase === 'choose') sfx.correct();
      else if (state.phase === 'challenge') sfx.tap();
      else if (state.phase === 'turn_result') {
        if (state.lastOutcome === 'completed') sfx.correct();
        else sfx.tap();
      } else if (state.phase === 'finished') {
        sfx.win();
      }
      lastPhaseRef.current = state.phase;
    }
  }, [state.spinNonce, state.phase, state.lastOutcome]);

  if (!user || !activeRoom) return null;

  const players = activeRoom.players;
  const isHost = activeRoom.hostId === user.id;
  const selectedPlayer = players.find((p) => p.id === state.selectedPlayerId) ?? null;
  const spinnerPlayer = players.find((p) => p.id === state.spinnerPlayerId) ?? null;
  const isMySpinTurn = user.id === state.spinnerPlayerId || isHost;
  const isMyChallenge = user.id === state.selectedPlayerId;
  const canResolve = isMyChallenge || isHost;

  const rankedPlayers = [...players].sort(
    (a, b) => (state.playerStats[b.id]?.score ?? 0) - (state.playerStats[a.id]?.score ?? 0),
  );

  const handleSpin = () => {
    if (state.phase !== 'idle' || !isMySpinTurn) return;
    sendWs({ type: 'game:action', action: { kind: 'tod_spin' } });
  };

  const handleCategory = (cat: TodCategory) => {
    sfx.tap();
    sendWs({ type: 'game:action', action: { kind: 'tod_set_category', category: cat } });
  };

  const handleChoice = (choice: TodChoice) => {
    if (!isMyChallenge) return;
    sfx.lockIn();
    sendWs({ type: 'game:action', action: { kind: 'tod_choose', choice } });
  };

  const handleResolve = (outcome: 'completed' | 'skipped' | 'passed') => {
    if (!canResolve) return;
    sfx.tap();
    sendWs({ type: 'game:action', action: { kind: 'tod_resolve', outcome } });
  };

  const handleReaction = (emoji: string) => {
    sfx.tap();
    sendWs({ type: 'game:action', action: { kind: 'tod_reaction', emoji } });
  };

  const handleAddPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newText.trim();
    if (cleaned.length < 6) {
      pushToast('error', 'Write at least 6 characters.');
      return;
    }
    sendWs({
      type: 'game:action',
      action: { kind: 'tod_add_prompt', promptType: newType, category: newCat, text: cleaned },
    });
    setNewText('');
    setShowAddPrompt(false);
    pushToast('success', 'Custom question added to this room.');
  };

  return (
    <div className="space-y-5 animate-fade-in-up relative">
      {/* Floating Live Reactions Overlay */}
      {todReactions.length > 0 && (
        <div className="pointer-events-none fixed bottom-[76px] md:bottom-8 right-3 sm:right-6 z-40 flex flex-col-reverse items-end gap-2">
          {todReactions.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#12151f]/90 border border-white/12 shadow-xl backdrop-blur-md animate-fade-in-up"
            >
              <span className="text-lg leading-none">{r.emoji}</span>
              <span className="text-[11px] font-medium text-zinc-300">{r.username}</span>
            </div>
          ))}
        </div>
      )}

      {/* Top Match Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={leaveRoom}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit room</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono tabular-nums">
          <span className="text-rose-400 font-semibold">Truth or Dare</span>
          <span>·</span>
          <span>
            Turn {Math.min(state.turn, state.maxTurns)}/{state.maxTurns}
          </span>
          {state.customPromptsCount > 0 && (
            <>
              <span>·</span>
              <span className="text-[#f4b942]">{state.customPromptsCount} custom</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddPrompt(true)}
            className="h-9 px-3.5 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#f4b942]" />
            <span>Add Question</span>
          </button>
          {isHost && state.phase !== 'finished' && (
            <button
              type="button"
              onClick={() => sendWs({ type: 'game:action', action: { kind: 'tod_end_game' } })}
              className="h-9 px-3 rounded-xl mv-btn-secondary text-xs font-medium text-zinc-400 hover:text-rose-400 cursor-pointer"
            >
              End
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Bar */}
      {state.phase !== 'finished' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {TOD_CATEGORIES.map((cat) => {
            const active = state.selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategory(cat.id)}
                className={`h-10 sm:h-9 px-3.5 sm:px-4 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
                    : 'bg-[#0f1117] border border-white/[0.07] text-zinc-400 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Arena + Player List Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 sm:gap-6 items-start">
        {/* Left: Spinning Wheel / Challenge Stage */}
        <div className="rounded-3xl mv-panel p-4 sm:p-8 min-h-[390px] sm:min-h-[450px] flex flex-col items-center justify-center relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[220px] rounded-full blur-3xl opacity-18 bg-rose-500"
          />

          {/* IDLE & SPINNING */}
          {(state.phase === 'idle' || state.phase === 'spinning') && (
            <div className="relative z-10 flex flex-col items-center w-full">
              <div className="text-center mb-5">
                <p className="text-xs font-mono text-rose-300">
                  {state.phase === 'spinning'
                    ? 'Selecting random player...'
                    : isMySpinTurn
                      ? 'Your turn to spin'
                      : `Waiting for ${spinnerPlayer?.username ?? 'host'} to spin`}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                  {state.phase === 'spinning' ? 'Who is next?' : 'Spin the Wheel'}
                </h2>
              </div>

              <SpinWheel
                players={players}
                spinAngle={state.spinAngle}
                spinning={state.phase === 'spinning'}
                canSpin={state.phase === 'idle' && isMySpinTurn}
                onSpin={handleSpin}
              />

              {state.phase === 'idle' && isMySpinTurn && (
                <button
                  type="button"
                  onClick={handleSpin}
                  className="mt-6 h-11 px-7 rounded-xl mv-btn-primary text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Spin Now</span>
                </button>
              )}
            </div>
          )}

          {/* CHOOSE TRUTH OR DARE */}
          {state.phase === 'choose' && selectedPlayer && (
            <div className="relative z-10 w-full max-w-lg text-center animate-pop-in">
              <Avatar
                avatarId={selectedPlayer.avatarId}
                username={selectedPlayer.username}
                size="xl"
                className="mx-auto ring-2 ring-[#f4b942]/60"
              />
              <h2 className="mt-4 font-display text-3xl font-bold text-white">
                {selectedPlayer.username}
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                {isMyChallenge ? 'Choose your challenge' : 'Choosing Truth or Dare...'}
              </p>

              <div className="mt-8 grid grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={!isMyChallenge}
                  onClick={() => handleChoice('truth')}
                  className={`p-7 rounded-2xl border text-center transition-all flex flex-col items-center gap-3 ${
                    isMyChallenge
                      ? 'bg-indigo-500/15 border-indigo-400/50 hover:bg-indigo-500/25 text-white cursor-pointer active:scale-[0.98]'
                      : 'bg-[#0f121a] border-white/[0.06] text-zinc-500 cursor-default'
                  }`}
                >
                  <MessageCircleQuestion className="w-9 h-9 text-indigo-300" />
                  <span className="font-display text-xl font-bold">Truth</span>
                  <span className="text-xs font-mono text-zinc-400">+15 pts</span>
                </button>

                <button
                  type="button"
                  disabled={!isMyChallenge}
                  onClick={() => handleChoice('dare')}
                  className={`p-7 rounded-2xl border text-center transition-all flex flex-col items-center gap-3 ${
                    isMyChallenge
                      ? 'bg-rose-500/15 border-rose-400/50 hover:bg-rose-500/25 text-white cursor-pointer active:scale-[0.98]'
                      : 'bg-[#0f121a] border-white/[0.06] text-zinc-500 cursor-default'
                  }`}
                >
                  <Flame className="w-9 h-9 text-rose-400" />
                  <span className="font-display text-xl font-bold">Dare</span>
                  <span className="text-xs font-mono text-zinc-400">+25 pts</span>
                </button>
              </div>
            </div>
          )}

          {/* ACTIVE CHALLENGE CARD */}
          {state.phase === 'challenge' && selectedPlayer && state.currentPrompt && (
            <div className="relative z-10 w-full max-w-xl animate-pop-in">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar avatarId={selectedPlayer.avatarId} username={selectedPlayer.username} size="sm" />
                  <span className="text-sm font-semibold text-white truncate">
                    {selectedPlayer.username}
                  </span>
                </div>
                <span className="text-xs font-mono capitalize text-zinc-400">
                  <span className={state.selectedChoice === 'dare' ? 'text-rose-400 font-semibold' : 'text-indigo-300 font-semibold'}>
                    {state.selectedChoice}
                  </span>
                  {' · '}
                  {state.currentPrompt.category}
                </span>
              </div>

              <div
                className={`rounded-2xl p-7 sm:p-9 border text-center ${
                  state.selectedChoice === 'dare'
                    ? 'bg-rose-500/[0.07] border-rose-400/35'
                    : 'bg-indigo-500/[0.07] border-indigo-400/35'
                }`}
              >
                <p className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                  {state.currentPrompt.text}
                </p>
                {state.currentPrompt.isCustom && (
                  <p className="mt-3 text-[11px] font-mono text-[#f4b942]">
                    Custom · by {state.currentPrompt.addedBy}
                  </p>
                )}
              </div>

              {canResolve ? (
                <div className="mt-5 sm:mt-6 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => handleResolve('completed')}
                    className="col-span-2 sm:col-span-1 h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#07120e] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Complete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolve('skipped')}
                    className="h-12 rounded-xl mv-btn-secondary font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4 text-zinc-400" />
                    <span>Skip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolve('passed')}
                    className="h-12 rounded-xl mv-btn-secondary font-semibold text-sm text-zinc-300 cursor-pointer"
                  >
                    Pass
                  </button>
                </div>
              ) : (
                <p className="mt-6 text-center text-xs text-zinc-400">
                  Waiting for {selectedPlayer.username} to complete, skip, or pass...
                </p>
              )}
            </div>
          )}

          {/* TURN RESULT */}
          {state.phase === 'turn_result' && selectedPlayer && (
            <div className="relative z-10 text-center animate-pop-in">
              <div
                className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-4 border ${
                  state.lastOutcome === 'completed'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-400'
                    : 'bg-white/[0.05] border-white/10 text-zinc-400'
                }`}
              >
                {state.lastOutcome === 'completed' ? (
                  <Check className="w-8 h-8" />
                ) : (
                  <SkipForward className="w-7 h-7" />
                )}
              </div>
              <h3 className="font-display text-3xl font-bold text-white capitalize">
                {state.lastOutcome === 'completed'
                  ? 'Challenge Complete'
                  : state.lastOutcome === 'skipped'
                    ? 'Skipped'
                    : 'Passed'}
              </h3>
              <p className="mt-2 text-sm text-zinc-400">
                {selectedPlayer.username}{' '}
                <span className="font-mono text-[#f4b942] font-semibold">
                  {state.lastPoints > 0 ? `+${state.lastPoints} pts` : '+0 pts'}
                </span>
              </p>
            </div>
          )}

          {/* FINAL RESULTS */}
          {state.phase === 'finished' && (
            <div className="relative z-10 w-full max-w-md text-center animate-pop-in">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#f4b942]/18 border border-[#f4b942]/40 text-[#f4b942] flex items-center justify-center mb-4">
                <Trophy className="w-8 h-8" />
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
                {state.isDraw ? 'Tie Game!' : `${rankedPlayers[0]?.username} Wins!`}
              </h2>
              <p className="mt-2 text-sm text-[#f4b942] font-semibold">
                +{lastMatchMeta?.xpEarned ?? state.xpEarned[user.id] ?? 0} XP earned
              </p>

              <div className="mt-6 rounded-2xl bg-[#0b0d13]/80 border border-white/[0.07] divide-y divide-white/[0.06] text-left">
                {rankedPlayers.map((p, idx) => {
                  const st = state.playerStats[p.id];
                  return (
                    <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs font-bold text-zinc-500 w-5">
                          #{idx + 1}
                        </span>
                        <Avatar avatarId={p.avatarId} username={p.username} size="xs" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{p.username}</p>
                          <p className="text-[11px] font-mono text-zinc-400">
                            {st?.truths ?? 0}T · {st?.dares ?? 0}D · {st?.skipped ?? 0} skip
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-white tabular-nums">
                        {st?.score ?? 0} pts
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="mt-7 flex gap-3">
                <button
                  type="button"
                  onClick={voteRematch}
                  className="flex-1 h-12 rounded-xl mv-btn-primary text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Rematch</span>
                </button>
                <button
                  type="button"
                  onClick={leaveRoom}
                  className="flex-1 h-12 rounded-xl mv-btn-secondary text-sm font-medium cursor-pointer"
                >
                  Exit
                </button>
              </div>
            </div>
          )}

          {/* Reactions Bar */}
          {state.phase !== 'finished' && (
            <div className="relative z-10 mt-6 sm:mt-8 pt-4 border-t border-white/[0.06] w-full flex flex-wrap items-center justify-center gap-2">
              {TOD_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleReaction(emoji)}
                  className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-lg transition-transform active:scale-90 cursor-pointer flex items-center justify-center"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Live Players List & Recent Log */}
        <aside className="space-y-4">
          <div className="rounded-3xl mv-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-200">Players</h3>
              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                {players.length} / 8
              </span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {rankedPlayers.map((p, idx) => {
                const st = state.playerStats[p.id];
                const isSelected = p.id === state.selectedPlayerId && state.phase !== 'idle';
                const isHostRow = p.id === activeRoom.hostId;
                return (
                  <div
                    key={p.id}
                    className={`px-4 py-3 flex items-center justify-between gap-2.5 transition-colors ${
                      isSelected ? 'bg-rose-500/[0.1]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        avatarId={p.avatarId}
                        username={p.username}
                        size="sm"
                        status={p.connected ? 'online' : 'offline'}
                        showStatusDot
                        className={isSelected ? 'ring-2 ring-rose-400' : ''}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate flex items-center gap-1">
                          {idx === 0 && (st?.score ?? 0) > 0 && (
                            <Crown className="w-3.5 h-3.5 text-[#f4b942] shrink-0" />
                          )}
                          <span className="truncate">{p.username}</span>
                        </p>
                        <p className="text-[11px] font-mono text-zinc-400">
                          {isSelected
                            ? 'Active turn'
                            : isHostRow
                              ? 'Host'
                              : p.isBot
                                ? 'Bot'
                                : `${(st?.truths ?? 0) + (st?.dares ?? 0)} done`}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-white tabular-nums shrink-0">
                      {st?.score ?? 0}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {state.history.length > 0 && (
            <div className="rounded-3xl mv-panel-subtle p-4">
              <h3 className="text-xs font-semibold text-zinc-300 mb-3">Recent Turns</h3>
              <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                {state.history.slice(0, 6).map((item) => (
                  <div key={item.turn} className="text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200 truncate">
                        {item.playerName}
                      </span>
                      <span
                        className={`font-mono shrink-0 ${
                          item.outcome === 'completed' ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {item.choice === 'dare' ? 'Dare' : 'Truth'} · {item.outcome}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Add Custom Question Modal (Bottom Sheet on mobile) */}
      {showAddPrompt && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl mv-panel p-5 sm:p-6 pb-safe animate-pop-in">
            <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-xl font-bold text-white">Add Custom Question</h3>
              <button
                type="button"
                onClick={() => setShowAddPrompt(false)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddPrompt} className="space-y-4">
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0b0d13] border border-white/[0.08]">
                {(['truth', 'dare'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewType(t)}
                    className={`h-9 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                      newType === t
                        ? t === 'dare'
                          ? 'bg-rose-500 text-white'
                          : 'bg-[#6366f1] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Category</label>
                <div className="flex flex-wrap gap-1.5">
                  {TOD_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setNewCat(c.id as Exclude<TodCategory, 'all'>)}
                      className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        newCat === c.id
                          ? 'bg-[#f4b942] text-[#090a0e] font-semibold'
                          : 'bg-[#0b0d13] border border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  {newType === 'truth' ? 'Truth question' : 'Dare challenge'}
                </label>
                <textarea
                  rows={3}
                  maxLength={180}
                  required
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder={
                    newType === 'truth'
                      ? 'Write a fun, respectful Truth question...'
                      : 'Write a safe, creative Dare challenge...'
                  }
                  className="w-full p-3.5 rounded-xl bg-[#0b0d13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl mv-btn-primary text-sm font-bold cursor-pointer"
              >
                Add to Room Deck
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
