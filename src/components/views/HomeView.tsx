import { useState } from 'react';
import { Bot, Gift, KeyRound, Play, Send, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GAME_IMAGES } from '../../lib/assets';
import { extractRoomCode } from '../../lib/inviteLink';
import { GAME_REGISTRY } from '../../shared/games';
import { Avatar } from '../Avatar';

export function HomeView() {
  const {
    user,
    onlineCount,
    dailyReward,
    claimDaily,
    friendsData,
    setActiveTab,
    startQuickMatch,
    createRoom,
    joinRoom,
    startPractice,
    inviteFriend,
    pushToast,
  } = useApp();
  const [claiming, setClaiming] = useState(false);
  const [roomCode, setRoomCode] = useState('');

  if (!user) return null;

  const onlineFriends = friendsData.friends.filter((f) => f.onlineStatus !== 'offline');

  const handleClaim = async () => {
    setClaiming(true);
    try {
      await claimDaily();
    } finally {
      setClaiming(false);
    }
  };

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractRoomCode(roomCode);
    if (cleaned.length < 4) {
      pushToast('error', 'Enter a valid room code or invite link.');
      return;
    }
    joinRoom(cleaned);
    setRoomCode('');
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in-up">
      {/* Compact Welcome Strip */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar
            avatarId={user.avatarId}
            username={user.username}
            size="md"
            status="online"
            showStatusDot
            className="ring-1 ring-white/15 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
              Pick a game, {user.username}
            </h1>
            <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
              <span>{onlineCount} online</span>
              <span>·</span>
              <span>Lv {user.level}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {dailyReward?.canClaim && (
            <button
              type="button"
              disabled={claiming}
              onClick={handleClaim}
              className="h-10 px-3.5 rounded-xl bg-emerald-500/14 hover:bg-emerald-500/22 border border-emerald-400/30 text-emerald-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Gift className="w-3.5 h-3.5 shrink-0" />
              <span>+{dailyReward.nextRewardXp} XP</span>
            </button>
          )}
          <form onSubmit={handleJoinCode} className="flex items-center gap-2 flex-1 sm:flex-none">
            <div className="relative flex-1 sm:flex-none">
              <KeyRound className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={roomCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setRoomCode(
                    val.includes('?') || val.includes('/') ? extractRoomCode(val) : val.toUpperCase(),
                  );
                }}
                placeholder="Code or link"
                className="w-full sm:w-36 h-10 pl-8 pr-2.5 rounded-xl bg-[#0f1117] border border-white/[0.1] font-mono text-xs text-white uppercase tracking-[0.12em] placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] transition-colors"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-xl mv-btn-secondary text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Join
            </button>
          </form>
        </div>
      </section>

      {/* Instant-Play Game Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {GAME_REGISTRY.map((game) => (
          <div
            key={game.id}
            className="group relative rounded-3xl overflow-hidden mv-panel hover:border-white/[0.16] transition-all duration-300 flex flex-col"
          >
            <div className="relative aspect-[16/9] overflow-hidden bg-[#12151f]">
              <img
                src={GAME_IMAGES[game.id]}
                alt={game.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e1016] via-[#0e1016]/35 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4">
                <div className="text-[11px] text-zinc-300 font-mono">{game.players}</div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight mt-0.5">
                  {game.name}
                </h2>
              </div>
            </div>

            <div className="p-4 flex flex-col gap-2.5 flex-1 justify-end">
              <button
                type="button"
                onClick={() => startQuickMatch(game.id, 3)}
                className={`w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  game.accent === 'indigo'
                    ? 'bg-[#6366f1] hover:bg-[#7578f5] text-white shadow-[0_8px_22px_-8px_rgba(99,102,241,0.65)]'
                    : game.accent === 'rose'
                      ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-[0_8px_22px_-8px_rgba(244,63,94,0.65)]'
                      : 'mv-btn-primary'
                }`}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Now</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => createRoom(game.id, true, 3)}
                  className="h-10 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-zinc-300" />
                  <span>With Friends</span>
                </button>
                <button
                  type="button"
                  onClick={() => startPractice(game.id, 3)}
                  className="h-10 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 text-[#f4b942]" />
                  <span>vs Bot</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Online Friends (only visible when friends are active) */}
      {onlineFriends.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-lg font-bold text-white">Online Friends</h2>
            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="rounded-2xl mv-panel divide-y divide-white/[0.06]">
            {onlineFriends.slice(0, 5).map((friend) => (
              <div
                key={friend.id}
                className="p-3.5 sm:px-5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    avatarId={friend.avatarId}
                    username={friend.username}
                    size="sm"
                    status={friend.onlineStatus}
                    showStatusDot
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{friend.username}</p>
                    <p className="text-xs text-zinc-400 truncate">
                      {friend.onlineStatus === 'in-match' ? 'In a match' : 'Ready to play'}
                    </p>
                  </div>
                </div>
                {friend.onlineStatus === 'online' && (
                  <button
                    type="button"
                    onClick={() => inviteFriend(friend.id, 'quiz-battle')}
                    className="h-9 px-3.5 rounded-lg mv-btn-secondary hover:border-[#f4b942]/50 hover:text-[#f4b942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Invite</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
