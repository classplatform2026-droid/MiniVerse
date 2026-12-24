import { useEffect, useState } from 'react';
import { Bot, KeyRound, Play, Users, X, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GAME_IMAGES } from '../../lib/assets';
import { extractRoomCode } from '../../lib/inviteLink';
import { GAME_REGISTRY } from '../../shared/games';
import type { GameId } from '../../shared/types';
import { Avatar } from '../Avatar';

export function GamesView() {
  const {
    setSelectedGameForHub,
    publicRooms,
    startQuickMatch,
    createRoom,
    joinRoom,
    startPractice,
    pushToast,
  } = useApp();

  const [rpsBestOf, setRpsBestOf] = useState<3 | 5>(3);
  const [joinCode, setJoinCode] = useState('');
  const [modalGameId, setModalGameId] = useState<GameId | null>(null);

  const modalGame = modalGameId
    ? GAME_REGISTRY.find((g) => g.id === modalGameId) ?? null
    : null;
  const currentBestOf: 3 | 5 = modalGame?.id === 'rps' ? rpsBestOf : 3;

  useEffect(() => {
    if (!modalGameId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalGameId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalGameId]);

  const handleSelectGame = (gameId: GameId) => {
    setSelectedGameForHub(gameId);
    setModalGameId(gameId);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractRoomCode(joinCode);
    if (cleaned.length < 4) {
      pushToast('error', 'Enter a valid room code or invite link.');
      return;
    }
    joinRoom(cleaned);
    setJoinCode('');
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in-up">
      {/* Simple Header + Room Code */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Games</h1>

        <form onSubmit={handleJoinSubmit} className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <div className="relative flex-1 sm:flex-none">
            <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={joinCode}
              onChange={(e) => {
                const val = e.target.value;
                setJoinCode(
                  val.includes('?') || val.includes('/') ? extractRoomCode(val) : val.toUpperCase(),
                );
              }}
              placeholder="Code or invite link"
              className="w-full sm:w-44 h-11 pl-10 pr-3 rounded-xl bg-[#0f1117] border border-white/[0.09] font-mono text-sm text-white uppercase tracking-[0.14em] placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] transition-colors"
            />
          </div>
          <button
            type="submit"
            className="h-11 px-5 rounded-xl mv-btn-secondary text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Join
          </button>
        </form>
      </div>

      {/* Game Grid — Tap any game to open mode selector popup */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {GAME_REGISTRY.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => handleSelectGame(g.id)}
            className={`group relative rounded-3xl overflow-hidden text-left border border-white/[0.08] transition-all duration-200 cursor-pointer ${
              g.accent === 'indigo'
                ? 'hover:border-[#6366f1]/70 hover:shadow-[0_14px_40px_-20px_rgba(99,102,241,0.45)]'
                : g.accent === 'rose'
                  ? 'hover:border-rose-400/70 hover:shadow-[0_14px_40px_-20px_rgba(244,63,94,0.42)]'
                  : 'hover:border-[#f4b942]/70 hover:shadow-[0_14px_40px_-20px_rgba(244,185,66,0.38)]'
            }`}
          >
            <div className="relative aspect-[16/10] bg-[#12151f]">
              <img
                src={GAME_IMAGES[g.id]}
                alt={g.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-[1.03] transition-all duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d13] via-[#0b0d13]/35 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono text-zinc-300">{g.players}</div>
                  <h2 className="font-display text-xl font-bold text-white">{g.name}</h2>
                </div>
                <span className="h-9 w-9 rounded-full bg-white/10 group-hover:bg-[#f4b942] text-white group-hover:text-[#090a0e] border border-white/15 flex items-center justify-center transition-colors shrink-0">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Open Public Rooms (only shown when live rooms exist) */}
      {publicRooms.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-lg font-bold text-white">Open Rooms</h2>
            <span className="text-xs text-zinc-400 font-mono">{publicRooms.length} live</span>
          </div>
          <div className="rounded-2xl mv-panel divide-y divide-white/[0.06] overflow-hidden">
            {publicRooms.map((room) => {
              const host = room.players[0];
              const meta = GAME_REGISTRY.find((g) => g.id === room.gameId);
              return (
                <div
                  key={room.code}
                  className="p-4 sm:px-6 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {host && (
                      <Avatar avatarId={host.avatarId} username={host.username} size="md" status="online" showStatusDot />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{meta?.name}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        {host?.username} · {room.players.length}/{room.maxPlayers ?? 2} ·{' '}
                        <span className="font-mono text-zinc-300">{room.code}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => joinRoom(room.code)}
                    className="h-10 px-5 rounded-xl mv-btn-primary text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Join</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Mode Selection Popup */}
      {modalGame && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] overflow-y-auto overscroll-contain"
          onClick={() => setModalGameId(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mv-mode-title"
        >
          <div className="min-h-full flex items-center justify-center p-3 sm:p-4">
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-auto w-full max-w-sm max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-[#11141c] border border-white/[0.1] shadow-[0_28px_70px_-20px_rgba(0,0,0,0.9)] animate-fade-in-up"
            >
              {/* Compact Game Cover Header */}
              <div className="relative h-24 sm:h-32 bg-[#0b0d13] shrink-0">
                <img
                  src={GAME_IMAGES[modalGame.id]}
                  alt={modalGame.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#11141c] via-[#11141c]/40 to-transparent" />
                <button
                  type="button"
                  onClick={() => setModalGameId(null)}
                  aria-label="Close"
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="absolute bottom-3 left-5 right-5">
                  <div className="text-[11px] font-mono text-zinc-300">{modalGame.players}</div>
                  <h2 id="mv-mode-title" className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                    {modalGame.name}
                  </h2>
                </div>
              </div>

            {/* Mode Buttons */}
            <div className="p-5 space-y-3">
              {modalGame.id === 'rps' && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0b0d13] border border-white/[0.08]">
                  {([3, 5] as const).map((bo) => (
                    <button
                      key={bo}
                      type="button"
                      onClick={() => setRpsBestOf(bo)}
                      className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        rpsBestOf === bo
                          ? 'bg-[#f4b942] text-[#090a0e]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Best of {bo}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const id = modalGame.id;
                  setModalGameId(null);
                  startQuickMatch(id, currentBestOf);
                }}
                className="w-full h-14 px-4 rounded-2xl mv-btn-primary text-left cursor-pointer flex items-center gap-3.5"
              >
                <Zap className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-sm font-bold leading-tight">Play Online</div>
                  <div className="text-[11.5px] opacity-75">Random player</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = modalGame.id;
                  setModalGameId(null);
                  createRoom(id, true, currentBestOf);
                }}
                className="w-full h-14 px-4 rounded-2xl mv-btn-secondary text-left cursor-pointer flex items-center gap-3.5"
              >
                <Users className="w-5 h-5 text-[#818cf8] shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white leading-tight">With Friends</div>
                  <div className="text-[11.5px] text-zinc-400">Direct link & room code</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = modalGame.id;
                  setModalGameId(null);
                  startPractice(id, currentBestOf);
                }}
                className="w-full h-14 px-4 rounded-2xl mv-btn-secondary text-left cursor-pointer flex items-center gap-3.5"
              >
                <Bot className="w-5 h-5 text-[#f4b942] shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white leading-tight">Solo vs Bot</div>
                  <div className="text-[11.5px] text-zinc-400">Start instantly</div>
                </div>
              </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
