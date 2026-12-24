import React from 'react';
import {
  Bot,
  Check,
  Gamepad2,
  Home,
  Loader2,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp, type NavTab } from '../context/AppContext';
import { GAME_REGISTRY } from '../shared/games';
import { Avatar } from './Avatar';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'profile', label: 'Profile', icon: User },
];

export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="8"
        fill="#131620"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.2"
      />
      <path
        d="M8.5 22V11L16 17.5L23.5 11V22"
        stroke="#f4b942"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const {
    user,
    activeTab,
    setActiveTab,
    onlineCount,
    wsConnected,
    friendsData,
    queue,
    cancelQuickMatch,
    startPractice,
    pendingInvite,
    respondInvite,
    toasts,
    dismissToast,
  } = useApp();

  const requestCount = friendsData.incomingRequests.length;
  const queuedGame = queue.gameId ? GAME_REGISTRY.find((g) => g.id === queue.gameId) : null;

  return (
    <div className="min-h-screen text-zinc-100 flex flex-col">
      {/* Precision 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-[#08090d]/86 backdrop-blur-xl border-b border-white/[0.065]">
        <div className="max-w-[1200px] mx-auto h-full px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Mark + Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <BrandMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
            <span className="font-display text-[19px] font-bold tracking-tight text-white">
              MiniVerse
            </span>
          </button>

          {/* Zone 2: Clean Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium h-full">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-full inline-flex items-center whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'friends' && requestCount > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] font-semibold text-[#f4b942] tabular-nums">
                      ({requestCount})
                    </span>
                  )}
                  <span
                    className={`absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#f4b942] transition-all duration-200 ${
                      active ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-50'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Live Presence + Player Trigger */}
          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span>{wsConnected ? `${onlineCount} online` : 'Connecting'}</span>
            </div>

            {user && (
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="flex items-center gap-2.5 pl-1 pr-2.5 py-1 rounded-xl hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] transition-all cursor-pointer shrink-0"
              >
                <Avatar avatarId={user.avatarId} username={user.username} size="xs" />
                <div className="hidden sm:flex flex-col items-start leading-none">
                  <span className="text-[13px] font-semibold text-white max-w-[108px] truncate">
                    {user.username}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
                    Lv {user.level}
                  </span>
                </div>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-8 pb-24 md:pb-14">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0b0d13]/94 backdrop-blur-xl border-t border-white/[0.07] pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  active ? 'text-[#f4b942]' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[#f4b942]" />
                )}
                <Icon className="w-[19px] h-[19px]" />
                <span className="text-[10.5px] font-medium leading-none tracking-tight">{item.label}</span>
                {item.id === 'friends' && requestCount > 0 && (
                  <span className="absolute top-2.5 right-[22%] w-4 h-4 rounded-full bg-[#f4b942] text-[#08090d] text-[10px] font-bold flex items-center justify-center">
                    {requestCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Live Quick Match Queue Overlay */}
      {queue.searching && queuedGame && (
        <div className="fixed inset-0 z-50 bg-[#08090d]/70 backdrop-blur-sm overflow-y-auto overscroll-contain">
          <div className="min-h-full flex items-center justify-center p-3 sm:p-4">
            <div className="my-auto w-full max-w-sm max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl mv-panel p-5 sm:p-6 border-[#f4b942]/35 text-center animate-pop-in">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#f4b942]/12 border border-[#f4b942]/30 text-[#f4b942] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <h2 className="font-display text-xl font-bold text-white mt-4">
                Finding player...
              </h2>
              <p className="text-xs text-zinc-400 font-mono tabular-nums mt-1">
                {queuedGame.name}
                {queue.gameId === 'rps' ? ` · Best of ${queue.bestOf}` : ''} · {queue.elapsedSec}s
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => startPractice(queuedGame.id, queue.bestOf)}
                  className="w-full h-12 rounded-xl mv-btn-primary text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Bot className="w-4 h-4" />
                  <span>Play vs Bot Now</span>
                </button>
                <button
                  type="button"
                  onClick={cancelQuickMatch}
                  className="w-full h-10 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Incoming Live Friend Invite */}
      {pendingInvite && (
        <div className="fixed inset-x-3 top-[64px] md:top-[72px] md:left-auto md:right-6 md:w-[372px] max-h-[calc(100dvh-5rem)] overflow-y-auto z-50 rounded-2xl mv-panel p-4 border-[#f4b942]/45 animate-pop-in">
          <div className="flex items-center gap-3">
            <Avatar avatarId={pendingInvite.from.avatarId} username={pendingInvite.from.username} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">
                {pendingInvite.from.username} invited you
              </p>
              <p className="text-xs text-zinc-400 mt-0.5">
                {pendingInvite.gameId === 'quiz-battle'
                  ? 'Quiz Battle · 7 Questions'
                  : pendingInvite.gameId === 'truth-or-dare'
                    ? 'Truth or Dare · 2–8 Players'
                    : `Rock Paper Scissors · Best of ${pendingInvite.bestOf}`}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => respondInvite(pendingInvite.id, false)}
              className="h-10 rounded-xl mv-btn-secondary text-xs font-semibold text-zinc-300 cursor-pointer"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => respondInvite(pendingInvite.id, true)}
              className="h-10 rounded-xl mv-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Accept Match</span>
            </button>
          </div>
        </div>
      )}

      {/* Refined Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none w-full max-w-sm px-4">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className={`pointer-events-auto cursor-pointer px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-xl animate-fade-in-up ${
                t.level === 'error'
                  ? 'bg-[#200d13]/95 border-rose-500/35 text-rose-200'
                  : t.level === 'success'
                    ? 'bg-[#0b1c17]/95 border-emerald-500/35 text-emerald-200'
                    : 'bg-[#141722]/95 border-white/12 text-zinc-100'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
