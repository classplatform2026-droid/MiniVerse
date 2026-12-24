import { useEffect, useState } from 'react';
import { Crown, Trophy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { UserPublic } from '../../shared/types';
import { Avatar } from '../Avatar';

type SortMode = 'xp' | 'wins' | 'quiz' | 'rps';

const SORT_TABS: { id: SortMode; label: string }[] = [
  { id: 'xp', label: 'Overall XP' },
  { id: 'wins', label: 'Total Wins' },
  { id: 'quiz', label: 'Quiz Battle' },
  { id: 'rps', label: 'RPS' },
];

export function LeaderboardView() {
  const { user } = useApp();
  const [sortBy, setSortBy] = useState<SortMode>('xp');
  const [players, setPlayers] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ players: UserPublic[] }>(`/api/leaderboard?sort=${sortBy}`)
      .then((res) => {
        if (active) setPlayers(res.players);
      })
      .catch(() => {
        if (active) setPlayers([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sortBy]);

  const metricLabel = sortBy === 'xp' ? 'XP' : sortBy === 'wins' ? 'Wins' : 'Victories';
  const podium = players.length >= 3 ? [players[1], players[0], players[2]] : [];

  return (
    <div className="space-y-8 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Leaderboard</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Global rankings updated live after every match.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#0f1117] border border-white/[0.08] overflow-x-auto no-scrollbar self-start max-w-full">
          {SORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortBy(tab.id)}
              className={`h-10 sm:h-9 px-3.5 sm:px-4 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                sortBy === tab.id
                  ? 'bg-[#f4b942] text-[#090a0e]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-zinc-500">Loading rankings...</div>
      ) : players.length === 0 ? (
        <div className="rounded-3xl mv-panel-subtle p-14 text-center">
          <Trophy className="w-9 h-9 text-zinc-600 mx-auto mb-3" />
          <p className="text-sm font-semibold text-zinc-200">No ranked players yet</p>
          <p className="text-xs text-zinc-500 mt-1">
            Play your first multiplayer match to claim #1 on the leaderboard.
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Championship Podium */}
          {podium.length === 3 && (
            <div className="grid grid-cols-3 gap-2 sm:gap-5 items-end pt-3 sm:pt-4">
              {podium.map((p, slot) => {
                const isFirst = slot === 1;
                const rank = isFirst ? 1 : slot === 0 ? 2 : 3;
                const ring = isFirst
                  ? 'ring-2 ring-[#f4b942]/70'
                  : rank === 2
                    ? 'ring-2 ring-zinc-300/40'
                    : 'ring-2 ring-amber-700/60';
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl sm:rounded-3xl mv-panel p-2.5 sm:p-6 text-center flex flex-col items-center relative min-w-0 ${
                      isFirst ? 'pb-5 sm:pb-9 border-[#f4b942]/30' : 'pb-3.5 sm:pb-6'
                    }`}
                  >
                    {isFirst && (
                      <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-[#f4b942] mb-1.5 sm:mb-2" />
                    )}
                    <Avatar
                      avatarId={p.avatarId}
                      username={p.username}
                      size="md"
                      status={p.onlineStatus}
                      showStatusDot
                      className={`${ring} ${isFirst ? 'sm:w-20 sm:h-20' : 'sm:w-14 sm:h-14'}`}
                    />
                    <span
                      className={`mt-2 sm:mt-3 font-mono text-[11px] sm:text-xs font-bold ${
                        isFirst ? 'text-[#f4b942]' : rank === 2 ? 'text-zinc-300' : 'text-amber-600'
                      }`}
                    >
                      #{rank}
                    </span>
                    <p className="font-display text-xs sm:text-base font-bold text-white truncate max-w-full mt-0.5">
                      {p.username}
                    </p>
                    <p className="font-mono text-[10.5px] sm:text-xs text-zinc-400 tabular-nums mt-0.5 sm:mt-1 truncate max-w-full">
                      {sortBy === 'xp' ? `${p.xp.toLocaleString()} XP` : `${p.wins} wins`}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Ranking Table */}
          <div className="rounded-3xl mv-panel overflow-hidden">
            <div className="grid grid-cols-[38px_1fr_52px_68px] sm:grid-cols-[68px_1fr_110px_100px_108px] items-center px-3.5 sm:px-6 py-3.5 border-b border-white/[0.07] text-[11px] font-medium text-zinc-500">
              <span>Rank</span>
              <span>Player</span>
              <span className="text-right hidden sm:block">Record</span>
              <span className="text-right">Win %</span>
              <span className="text-right">{metricLabel}</span>
            </div>

            <div className="divide-y divide-white/[0.05]">
              {players.map((p, idx) => {
                const rank = idx + 1;
                const isMe = user?.id === p.id;
                const total = p.wins + p.losses + p.draws;
                const winRate = total > 0 ? Math.round((p.wins / total) * 100) : 0;

                return (
                  <div
                    key={p.id}
                    className={`grid grid-cols-[38px_1fr_52px_68px] sm:grid-cols-[68px_1fr_110px_100px_108px] items-center px-3.5 sm:px-6 py-3.5 sm:py-4 transition-colors ${
                      isMe ? 'bg-[#f4b942]/[0.07]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        rank === 1
                          ? 'text-[#f4b942]'
                          : rank === 2
                            ? 'text-zinc-200'
                            : rank === 3
                              ? 'text-amber-600'
                              : 'text-zinc-500'
                      }`}
                    >
                      #{rank}
                    </span>

                    <div className="flex items-center gap-3.5 min-w-0 pr-2">
                      <Avatar
                        avatarId={p.avatarId}
                        username={p.username}
                        size="sm"
                        status={p.onlineStatus}
                        showStatusDot
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {p.username}{' '}
                          {isMe && <span className="text-xs text-[#f4b942] font-normal">(You)</span>}
                        </p>
                        <p className="text-xs text-zinc-500 font-mono">
                          Lv {p.level} · {p.playerId}
                        </p>
                      </div>
                    </div>

                    <span className="text-right font-mono text-xs text-zinc-400 tabular-nums hidden sm:block">
                      {p.wins}W {p.losses}L
                    </span>

                    <span className="text-right font-mono text-xs text-zinc-300 tabular-nums">
                      {winRate}%
                    </span>

                    <span className="text-right font-mono text-sm font-bold text-white tabular-nums">
                      {sortBy === 'xp' ? p.xp.toLocaleString() : p.wins}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
