import { useState } from 'react';
import { Bot, KeyRound, Play, Users, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GAME_IMAGES } from '../../lib/assets';
import { GAME_REGISTRY } from '../../shared/games';
import { Avatar } from '../Avatar';

export function GamesView() {
  const {
    selectedGameForHub,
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

  const activeGame = GAME_REGISTRY.find((g) => g.id === selectedGameForHub) ?? GAME_REGISTRY[0];
  const currentBestOf: 3 | 5 = activeGame.id === 'rps' ? rpsBestOf : 3;

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      pushToast('error', 'Enter a valid room code.');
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
              maxLength={8}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter room code"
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

      {/* Game Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {GAME_REGISTRY.map((g) => {
          const selected = g.id === selectedGameForHub;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGameForHub(g.id)}
              className={`group relative rounded-3xl overflow-hidden text-left border transition-all duration-200 cursor-pointer ${
                selected
                  ? g.accent === 'indigo'
                    ? 'border-[#6366f1]/70 shadow-[0_14px_40px_-20px_rgba(99,102,241,0.45)]'
                    : g.accent === 'rose'
                      ? 'border-rose-400/70 shadow-[0_14px_40px_-20px_rgba(244,63,94,0.42)]'
                      : 'border-[#f4b942]/70 shadow-[0_14px_40px_-20px_rgba(244,185,66,0.38)]'
                  : 'border-white/[0.07] hover:border-white/[0.16]'
              }`}
            >
              <div className="relative h-32 sm:h-40 bg-[#12151f]">
                <img
                  src={GAME_IMAGES[g.id]}
                  alt={g.name}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover transition-all duration-500 ${
                    selected ? 'opacity-85 scale-[1.02]' : 'opacity-45 group-hover:opacity-65'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d13] via-[#0b0d13]/45 to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono text-zinc-300">{g.players}</div>
                    <h2 className="font-display text-xl font-bold text-white">{g.name}</h2>
                  </div>
                  <span
                    className={`w-2.5 h-2.5 rounded-full mb-1 shrink-0 ${
                      selected
                        ? g.accent === 'indigo'
                          ? 'bg-[#818cf8] shadow-[0_0_10px_rgba(129,140,248,0.9)]'
                          : g.accent === 'rose'
                            ? 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)]'
                            : 'bg-[#f4b942] shadow-[0_0_10px_rgba(244,185,66,0.9)]'
                        : 'bg-white/20'
                    }`}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Clear 3-Option Launch Panel */}
      <section className="rounded-3xl mv-panel p-4 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-white/[0.07]">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">{activeGame.name}</h2>

          {activeGame.id === 'rps' && (
            <div className="inline-flex p-1 rounded-xl bg-[#0b0d13] border border-white/[0.08] self-start">
              {([3, 5] as const).map((bo) => (
                <button
                  key={bo}
                  type="button"
                  onClick={() => setRpsBestOf(bo)}
                  className={`h-9 px-4 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => startQuickMatch(activeGame.id, currentBestOf)}
            className="p-4 sm:p-5 rounded-2xl mv-btn-primary text-left cursor-pointer flex items-center sm:flex-col sm:items-start gap-3.5 sm:gap-5"
          >
            <Zap className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-[15px] font-bold">Play Online</div>
              <div className="text-xs opacity-75 mt-0.5">Random player</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => createRoom(activeGame.id, true, currentBestOf)}
            className="p-4 sm:p-5 rounded-2xl mv-btn-secondary text-left cursor-pointer flex items-center sm:flex-col sm:items-start gap-3.5 sm:gap-5"
          >
            <Users className="w-5 h-5 text-[#818cf8] shrink-0" />
            <div>
              <div className="text-[15px] font-semibold text-white">With Friends</div>
              <div className="text-xs text-zinc-400 mt-0.5">Get share code</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => startPractice(activeGame.id, currentBestOf)}
            className="p-4 sm:p-5 rounded-2xl mv-btn-secondary text-left cursor-pointer flex items-center sm:flex-col sm:items-start gap-3.5 sm:gap-5"
          >
            <Bot className="w-5 h-5 text-[#f4b942] shrink-0" />
            <div>
              <div className="text-[15px] font-semibold text-white">Solo vs Bot</div>
              <div className="text-xs text-zinc-400 mt-0.5">Start instantly</div>
            </div>
          </button>
        </div>
      </section>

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
    </div>
  );
}
