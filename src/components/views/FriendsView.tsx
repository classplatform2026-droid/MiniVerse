import { useCallback, useEffect, useState } from 'react';
import { Check, Search, Send, UserMinus, UserPlus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { GameId, UserPublic } from '../../shared/types';
import { Avatar } from '../Avatar';
import { useConfirm } from '../ConfirmDialog';

type SearchResult = UserPublic & { relation: 'friend' | 'pending_out' | 'pending_in' | 'none' };

export function FriendsView() {
  const { friendsData, refreshFriends, inviteFriend, pushToast } = useApp();
  const confirmAction = useConfirm();
  const [subTab, setSubTab] = useState<'friends' | 'search' | 'recent'>('friends');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [invitePickerFor, setInvitePickerFor] = useState<string | null>(null);

  const runSearch = useCallback(async (q: string) => {
    setSearching(true);
    try {
      const res = await apiRequest<{ players: SearchResult[] }>(
        `/api/players/search?q=${encodeURIComponent(q)}`,
      );
      setResults(res.players);
    } catch {
      // ignore
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (subTab !== 'search') return;
    const t = setTimeout(() => {
      void runSearch(query);
    }, 200);
    return () => clearTimeout(t);
  }, [query, subTab, runSearch]);

  const sendRequest = async (toUserId: string) => {
    try {
      await apiRequest('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ toUserId }),
      });
      pushToast('success', 'Friend request sent.');
      void runSearch(query);
      void refreshFriends();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not send request.');
    }
  };

  const acceptReq = async (requestId: string) => {
    try {
      await apiRequest('/api/friends/accept', {
        method: 'POST',
        body: JSON.stringify({ requestId }),
      });
      pushToast('success', 'Friend added.');
      void refreshFriends();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed.');
    }
  };

  const declineReq = async (requestId: string) => {
    try {
      await apiRequest('/api/friends/decline', {
        method: 'POST',
        body: JSON.stringify({ requestId }),
      });
      void refreshFriends();
    } catch {
      // ignore
    }
  };

  const unfriend = async (friendId: string) => {
    try {
      await apiRequest(`/api/friends/${encodeURIComponent(friendId)}`, { method: 'DELETE' });
      pushToast('info', 'Friend removed.');
      void refreshFriends();
    } catch {
      // ignore
    }
  };

  const doInvite = (toUserId: string, gameId: GameId, bestOf: 3 | 5 = 3) => {
    inviteFriend(toUserId, gameId, bestOf);
    setInvitePickerFor(null);
  };

  return (
    <div className="space-y-7 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Friends</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono tabular-nums">
            {friendsData.friends.length} friends ·{' '}
            {friendsData.friends.filter((f) => f.onlineStatus !== 'offline').length} online
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex p-1 rounded-xl bg-[#0f1117] border border-white/[0.08] w-full sm:w-auto sm:self-start">
          {(
            [
              { id: 'friends', label: 'List' },
              { id: 'search', label: 'Find Players' },
              { id: 'recent', label: 'Recent' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`h-10 sm:h-9 px-2 sm:px-4 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                subTab === t.id ? 'bg-[#1b1f2c] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Incoming Friend Requests */}
      {friendsData.incomingRequests.length > 0 && (
        <section className="rounded-2xl mv-panel border-[#f4b942]/30 overflow-hidden">
          <div className="px-5 py-3 border-b border-white/[0.06] text-xs font-semibold text-[#f4b942]">
            Incoming Requests · {friendsData.incomingRequests.length}
          </div>
          <div className="divide-y divide-white/[0.05]">
            {friendsData.incomingRequests.map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar avatarId={req.fromUser.avatarId} username={req.fromUser.username} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{req.fromUser.username}</p>
                    <p className="text-xs text-zinc-400 font-mono">
                      Lv {req.fromUser.level} · {req.fromUser.playerId}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => declineReq(req.id)}
                    aria-label="Decline request"
                    className="w-9 h-9 rounded-lg mv-btn-secondary text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => acceptReq(req.id)}
                    className="h-9 px-3.5 rounded-lg mv-btn-primary text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FRIENDS LIST */}
      {subTab === 'friends' && (
        <section>
          {friendsData.friends.length === 0 ? (
            <div className="rounded-3xl mv-panel-subtle p-12 text-center">
              <p className="text-sm font-semibold text-zinc-200">Your friends list is empty</p>
              <p className="text-xs text-zinc-500 mt-1">
                Search players by username or Player ID to add friends and send live invites.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('search')}
                className="mt-5 h-10 px-5 rounded-xl mv-btn-primary text-xs font-bold cursor-pointer"
              >
                Find Players
              </button>
            </div>
          ) : (
            <div className="rounded-3xl mv-panel divide-y divide-white/[0.06] overflow-hidden">
              {friendsData.friends.map((friend) => (
                <div
                  key={friend.id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      avatarId={friend.avatarId}
                      username={friend.username}
                      size="md"
                      status={friend.onlineStatus}
                      showStatusDot
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{friend.username}</p>
                      <p className="text-xs text-zinc-400 font-mono mt-0.5 truncate">
                        {friend.onlineStatus === 'online'
                          ? 'Online'
                          : friend.onlineStatus === 'in-match'
                            ? `In match · ${
                                friend.activeGame === 'rps'
                                  ? 'RPS'
                                  : friend.activeGame === 'truth-or-dare'
                                    ? 'ToD'
                                    : 'Quiz'
                              }`
                            : 'Offline'}
                        {' · '}Lv {friend.level} · {friend.playerId}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {invitePickerFor === friend.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => doInvite(friend.id, 'quiz-battle')}
                          className="h-9 px-3 rounded-lg bg-[#6366f1] hover:bg-[#7578f5] text-white text-xs font-semibold cursor-pointer"
                        >
                          Quiz
                        </button>
                        <button
                          type="button"
                          onClick={() => doInvite(friend.id, 'rps', 3)}
                          className="h-9 px-3 rounded-lg mv-btn-primary text-xs font-bold cursor-pointer"
                        >
                          RPS
                        </button>
                        <button
                          type="button"
                          onClick={() => doInvite(friend.id, 'truth-or-dare', 3)}
                          className="h-9 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
                        >
                          ToD
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvitePickerFor(null)}
                          className="w-9 h-9 rounded-lg mv-btn-secondary text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        {friend.onlineStatus === 'online' && (
                          <button
                            type="button"
                            onClick={() => setInvitePickerFor(friend.id)}
                            className="h-9 px-4 rounded-lg mv-btn-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Invite</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            confirmAction({
                              title: `Remove ${friend.username}?`,
                              confirmLabel: 'Remove',
                              cancelLabel: 'Cancel',
                              onConfirm: () => void unfriend(friend.id),
                            })
                          }
                          aria-label={`Remove ${friend.username}`}
                          className="w-9 h-9 rounded-lg mv-btn-secondary text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 flex items-center justify-center cursor-pointer"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SEARCH PLAYERS */}
      {subTab === 'search' && (
        <section className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by username or Player ID (e.g. MV-4829)"
              className="w-full h-12 pl-11 pr-4 rounded-2xl bg-[#0f1117] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] transition-colors"
            />
          </div>

          {searching ? (
            <div className="py-10 text-center text-sm text-zinc-500">Searching players...</div>
          ) : results.length === 0 ? (
            <div className="rounded-2xl mv-panel-subtle p-10 text-center text-sm text-zinc-400">
              No players matched your search.
            </div>
          ) : (
            <div className="rounded-3xl mv-panel divide-y divide-white/[0.06] overflow-hidden">
              {results.map((p) => (
                <div
                  key={p.id}
                  className="p-4 sm:px-6 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      avatarId={p.avatarId}
                      username={p.username}
                      size="md"
                      status={p.onlineStatus}
                      showStatusDot
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{p.username}</p>
                      <p className="text-xs text-zinc-400 font-mono">
                        Lv {p.level} · {p.playerId}
                      </p>
                    </div>
                  </div>
                  {p.relation === 'friend' ? (
                    <span className="text-xs text-emerald-400 font-semibold px-2">Friends</span>
                  ) : p.relation === 'pending_out' ? (
                    <span className="text-xs text-zinc-400 font-medium px-2">Requested</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => sendRequest(p.id)}
                      className="h-9 px-4 rounded-lg mv-btn-secondary hover:border-[#f4b942]/50 hover:text-[#f4b942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* RECENT PLAYERS */}
      {subTab === 'recent' && (
        <section>
          {friendsData.recentPlayers.length === 0 ? (
            <div className="rounded-3xl mv-panel-subtle p-12 text-center text-sm text-zinc-400">
              Complete a multiplayer match to see recent opponents here.
            </div>
          ) : (
            <div className="rounded-3xl mv-panel divide-y divide-white/[0.06] overflow-hidden">
              {friendsData.recentPlayers.map((entry) => {
                const isFriend = friendsData.friends.some((f) => f.id === entry.user.id);
                return (
                  <div
                    key={entry.user.id}
                    className="p-4 sm:px-6 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        avatarId={entry.user.avatarId}
                        username={entry.user.username}
                        size="md"
                        status={entry.user.onlineStatus}
                        showStatusDot
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{entry.user.username}</p>
                        <p className="text-xs text-zinc-400 mt-0.5 truncate">
                          {entry.lastGameId === 'quiz-battle'
                            ? 'Quiz Battle'
                            : entry.lastGameId === 'truth-or-dare'
                              ? 'Truth or Dare'
                              : 'RPS'}{' '}
                          ·{' '}
                          <span
                            className={
                              entry.lastResult === 'win'
                                ? 'text-emerald-400 font-medium'
                                : entry.lastResult === 'loss'
                                  ? 'text-rose-400 font-medium'
                                  : 'text-zinc-300'
                            }
                          >
                            {entry.lastResult === 'win' ? 'Won' : entry.lastResult === 'loss' ? 'Lost' : 'Draw'}
                          </span>
                        </p>
                      </div>
                    </div>
                    {!isFriend && (
                      <button
                        type="button"
                        onClick={() => sendRequest(entry.user.id)}
                        className="h-9 px-3.5 rounded-lg mv-btn-secondary hover:border-[#f4b942]/50 hover:text-[#f4b942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
