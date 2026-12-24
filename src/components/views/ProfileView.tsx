import { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Flame,
  Gift,
  LogIn,
  LogOut,
  Shield,
  Star,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { AVATAR_OPTIONS } from '../../lib/assets';
import { ACHIEVEMENTS } from '../../shared/games';
import type { AchievementDef, MatchHistoryEntry } from '../../shared/types';
import { Avatar } from '../Avatar';
import { useConfirm } from '../ConfirmDialog';

function AchievementIcon({ name }: { name: AchievementDef['icon'] }) {
  switch (name) {
    case 'trophy':
      return <Trophy className="w-5 h-5" />;
    case 'zap':
      return <Zap className="w-5 h-5" />;
    case 'flame':
      return <Flame className="w-5 h-5" />;
    case 'shield':
      return <Shield className="w-5 h-5" />;
    case 'users':
      return <Users className="w-5 h-5" />;
    case 'calendar':
      return <Calendar className="w-5 h-5" />;
    case 'star':
      return <Star className="w-5 h-5" />;
    default:
      return <Target className="w-5 h-5" />;
  }
}

export function ProfileView() {
  const {
    user,
    dailyReward,
    claimDaily,
    updateProfile,
    openAuthModal,
    logout,
    soundOn,
    toggleSound,
    pushToast,
  } = useApp();
  const confirmAction = useConfirm();

  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.username ?? '');
  const [avatarDraft, setAvatarDraft] = useState(user?.avatarId ?? 'owl');
  const [saving, setSaving] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [history, setHistory] = useState<MatchHistoryEntry[]>([]);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!user) return;
    setNameDraft(user.username);
    setAvatarDraft(user.avatarId);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ matches: MatchHistoryEntry[] }>('/api/history')
      .then((res) => setHistory(res.matches))
      .catch(() => setHistory([]));
  }, [user?.totalMatches, user?.id]);

  if (!user) return null;

  const xpPct = Math.min(100, Math.round((user.xpCurrentLevel / Math.max(1, user.xpForNextLevel)) * 100));
  const winRate = user.totalMatches > 0 ? Math.round((user.wins / user.totalMatches) * 100) : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ username: nameDraft.trim(), avatarId: avatarDraft });
      setEditing(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPlayerId = async () => {
    try {
      await navigator.clipboard.writeText(user.playerId);
      setCopiedId(true);
      pushToast('success', `Copied ${user.playerId}`);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      pushToast('info', `Player ID: ${user.playerId}`);
    }
  };

  const handleClaimDaily = async () => {
    setClaiming(true);
    try {
      await claimDaily();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not claim reward.');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in-up">
      {/* Flagship Player Identity Card */}
      <section className="rounded-3xl mv-panel p-4 sm:p-9 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-[0.12] bg-[#f4b942]"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-5">
          <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
            <Avatar
              avatarId={user.avatarId}
              username={user.username}
              size="lg"
              status="online"
              showStatusDot
              className="ring-2 ring-white/10 sm:w-20 sm:h-20"
            />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
                {user.username}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 font-mono mt-1">
                <span>Level {user.level}</span>
                <span>·</span>
                <button
                  type="button"
                  onClick={handleCopyPlayerId}
                  className="inline-flex items-center gap-1 hover:text-[#f4b942] transition-colors cursor-pointer"
                >
                  <span>{user.playerId}</span>
                  {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2.5 max-w-[280px]">
                <div className="flex-1 min-w-0 h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#e9aa2d] to-[#ffcf68] transition-all"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                  {user.xpCurrentLevel}/{user.xpForNextLevel}
                </span>
              </div>
              {user.isGuest && (
                <p className="mt-2 text-[11px] text-zinc-500">
                  Auto-saved for this device · Login optional
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="flex-1 sm:flex-none h-11 sm:h-10 px-4 rounded-xl mv-btn-secondary text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {editing ? 'Cancel' : 'Edit Profile'}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundOn ? 'Mute sound' : 'Enable sound'}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl mv-btn-secondary text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            {user.isGuest ? (
              <button
                type="button"
                onClick={openAuthModal}
                aria-label="Sign in or create account"
                className="h-11 sm:h-10 px-3.5 rounded-xl mv-btn-secondary text-[#f4b942] border-[#f4b942]/30 hover:border-[#f4b942]/60 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  confirmAction({
                    title: 'Sign out?',
                    description: 'You will switch back to your device profile.',
                    confirmLabel: 'Sign out',
                    cancelLabel: 'Cancel',
                    onConfirm: () => void logout(),
                  })
                }
                aria-label="Sign out"
                title="Sign out"
                className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl mv-btn-secondary text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 flex items-center justify-center cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Inline Editor */}
        {editing && (
          <form onSubmit={handleSave} className="relative z-10 mt-6 pt-6 border-t border-white/[0.07] space-y-5">
            <div className="max-w-sm">
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Username</label>
              <input
                type="text"
                minLength={3}
                maxLength={18}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#0b0d13] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#f4b942]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-medium text-zinc-400">Choose Avatar</label>
                <span className="text-[11px] font-mono text-zinc-500">
                  {AVATAR_OPTIONS.length} emblems
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2.5">
                {AVATAR_OPTIONS.map((av) => {
                  const selected = avatarDraft === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setAvatarDraft(av.id)}
                      className={`group relative p-2 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                        selected
                          ? 'border-[#f4b942] bg-[#f4b942]/10 shadow-[0_10px_24px_-12px_rgba(244,185,66,0.55)]'
                          : 'border-white/[0.07] bg-[#0b0d13]/85 hover:border-white/20'
                      }`}
                    >
                      <Avatar
                        avatarId={av.id}
                        username={av.label}
                        size="fill"
                        className="transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#f4b942] text-[#090a0e] flex items-center justify-center shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                      <span
                        className={`text-[10.5px] font-medium leading-tight truncate max-w-full ${
                          selected ? 'text-[#f4b942]' : 'text-zinc-400 group-hover:text-zinc-200'
                        }`}
                      >
                        {av.label.split(' ').slice(-1)[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 sm:flex-none h-11 px-6 rounded-xl mv-btn-primary text-xs font-bold cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="h-11 px-5 rounded-xl mv-btn-secondary text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Hairline-Separated Career Stats */}
        <div className="relative z-10 mt-7 pt-7 border-t border-white/[0.07] grid grid-cols-2 sm:grid-cols-4 gap-6 sm:divide-x sm:divide-white/[0.07]">
          <div>
            <div className="text-xs text-zinc-400">Wins / Losses</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
              {user.wins} <span className="text-zinc-600 font-normal">/</span> {user.losses}
            </div>
          </div>
          <div className="sm:pl-6">
            <div className="text-xs text-zinc-400">Win Rate</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
              {winRate}%
            </div>
          </div>
          <div className="sm:pl-6">
            <div className="text-xs text-zinc-400">Current Streak</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-[#f4b942] tabular-nums mt-1">
              {user.winStreak}
            </div>
          </div>
          <div className="sm:pl-6">
            <div className="text-xs text-zinc-400">Best Streak</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
              {user.bestStreak}
            </div>
          </div>
        </div>
      </section>

      {/* Daily Login Rewards */}
      {dailyReward && (
        <section className="rounded-3xl mv-panel p-6 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Daily Login Rewards</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Current streak · <span className="font-mono text-zinc-200">{dailyReward.streak} days</span>
              </p>
            </div>
            <button
              type="button"
              disabled={!dailyReward.canClaim || claiming}
              onClick={handleClaimDaily}
              className={`h-10 px-5 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap self-start cursor-pointer ${
                dailyReward.canClaim
                  ? 'mv-btn-primary'
                  : 'bg-white/[0.04] border border-white/[0.06] text-zinc-500 cursor-not-allowed'
              }`}
            >
              <Gift className="w-4 h-4" />
              <span>
                {dailyReward.canClaim ? `Claim +${dailyReward.nextRewardXp} XP` : 'Claimed Today'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 sm:gap-2.5">
            {dailyReward.rewardsSchedule.map((slot) => (
              <div
                key={slot.day}
                className={`p-2.5 sm:p-3.5 rounded-2xl text-center border transition-all ${
                  slot.claimed
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                    : slot.current
                      ? 'bg-[#f4b942]/12 border-[#f4b942]/50 text-[#f4b942] shadow-[0_6px_18px_-10px_rgba(244,185,66,0.5)]'
                      : 'bg-[#0b0d13] border-white/[0.06] text-zinc-500'
                }`}
              >
                <div className="text-[10px] font-medium opacity-80">Day {slot.day}</div>
                <div className="font-mono text-xs sm:text-sm font-bold mt-1">+{slot.xp}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Achievement Badges */}
      <section>
        <div className="flex items-end justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-white">Achievements</h2>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {user.achievements.length} / {ACHIEVEMENTS.length} unlocked
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = user.achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`p-5 rounded-2xl border transition-all ${
                  unlocked
                    ? 'mv-panel border-[#f4b942]/35'
                    : 'mv-panel-subtle opacity-55'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3.5 ${
                    unlocked
                      ? 'bg-[#f4b942]/14 text-[#f4b942] border border-[#f4b942]/25'
                      : 'bg-white/[0.04] text-zinc-500'
                  }`}
                >
                  <AchievementIcon name={ach.icon} />
                </div>
                <p className="text-sm font-semibold text-white">{ach.title}</p>
                <p className="text-xs text-zinc-400 mt-1 leading-snug">{ach.description}</p>
                <p className="text-[11px] font-mono text-zinc-500 mt-2.5">+{ach.xpReward} XP</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Match History Ledger */}
      <section>
        <h2 className="font-display text-xl font-bold text-white mb-4">Match History</h2>
        {history.length === 0 ? (
          <div className="rounded-3xl mv-panel-subtle p-10 text-center text-sm text-zinc-400">
            No matches played yet. Jump into Quiz Battle or Rock Paper Scissors to build your record.
          </div>
        ) : (
          <div className="rounded-3xl mv-panel divide-y divide-white/[0.06] overflow-hidden">
            {history.map((m) => (
              <div
                key={m.id}
                className="p-4 sm:px-6 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar avatarId={m.opponent.avatarId} username={m.opponent.username} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      vs {m.opponent.username}
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                      {m.gameId === 'quiz-battle'
                        ? 'Quiz Battle'
                        : m.gameId === 'truth-or-dare'
                          ? 'Truth or Dare'
                          : 'RPS'}{' '}
                      · {m.modeLabel}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-semibold ${
                      m.result === 'win'
                        ? 'text-emerald-400'
                        : m.result === 'loss'
                          ? 'text-rose-400'
                          : 'text-zinc-300'
                    }`}
                  >
                    {m.result === 'win' ? 'Victory' : m.result === 'loss' ? 'Defeat' : 'Draw'}
                    <span className="ml-2.5 font-mono text-zinc-100 tabular-nums">
                      {m.myScore}:{m.opponentScore}
                    </span>
                  </p>
                  <p className="text-[11px] font-mono text-[#f4b942] mt-0.5">+{m.xpEarned} XP</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
