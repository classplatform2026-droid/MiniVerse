import { useState } from 'react';
import { ArrowLeft, Check, Copy, Globe, Link2, Lock, Play, Send, Share2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildRoomInviteUrl, copyTextToClipboard, shareRoomInvite } from '../lib/inviteLink';
import { GAME_REGISTRY, TOD_CATEGORIES } from '../shared/games';
import type { TodCategory } from '../shared/types';
import { Avatar } from './Avatar';
import { useConfirm } from './ConfirmDialog';

export function RoomLobby() {
  const {
    user,
    activeRoom,
    friendsData,
    leaveRoom,
    setReady,
    startRoomMatch,
    inviteFriend,
    sendWs,
    pushToast,
  } = useApp();
  const confirmAction = useConfirm();
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.username ?? '');

  if (!activeRoom || !user) return null;

  const game = GAME_REGISTRY.find((g) => g.id === activeRoom.gameId);
  const isParty = activeRoom.gameId === 'truth-or-dare';
  const maxPlayers = activeRoom.maxPlayers ?? (isParty ? 8 : 2);
  const me = activeRoom.players.find((p) => p.id === user.id);
  const opponent = activeRoom.players.find((p) => p.id !== user.id);
  const isHost = activeRoom.hostId === user.id;
  const canStart = isParty ? activeRoom.players.length >= 2 : Boolean(opponent);
  const canInviteMore = activeRoom.players.length < maxPlayers;
  const onlineFriends = friendsData.friends.filter(
    (f) => f.onlineStatus === 'online' && !activeRoom.players.some((p) => p.id === f.id),
  );

  const inviteUrl = buildRoomInviteUrl(activeRoom.code);

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(activeRoom.code);
    if (ok) {
      setCopied(true);
      pushToast('success', `Copied room code ${activeRoom.code}`);
      setTimeout(() => setCopied(false), 2000);
    } else {
      pushToast('info', `Room code: ${activeRoom.code}`);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      pushToast('success', 'Direct invite link copied!');
      setTimeout(() => setCopiedLink(false), 2200);
    } else {
      pushToast('info', inviteUrl);
    }
  };

  const handleShareLink = async () => {
    const outcome = await shareRoomInvite(activeRoom.code, game?.name ?? 'MiniVerse');
    if (outcome === 'copied') {
      setCopiedLink(true);
      pushToast('success', 'Direct invite link copied!');
      setTimeout(() => setCopiedLink(false), 2200);
    } else if (outcome === 'failed') {
      pushToast('info', inviteUrl);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-4 animate-fade-in-up">
      <button
        type="button"
        onClick={() =>
          confirmAction({
            title: 'Leave room?',
            description: isHost ? 'Host control may pass to another player.' : 'You can rejoin with the invite link.',
            confirmLabel: 'Leave',
            cancelLabel: 'Stay',
            onConfirm: leaveRoom,
          })
        }
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors mb-5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Leave room</span>
      </button>

      <div className="rounded-3xl mv-panel p-4 sm:p-9 relative overflow-hidden">
        {/* Subtle ambient arena light */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[540px] h-[220px] rounded-full blur-3xl opacity-20"
          style={{
            background:
              activeRoom.gameId === 'quiz-battle'
                ? '#6366f1'
                : activeRoom.gameId === 'truth-or-dare'
                  ? '#f43f5e'
                  : '#f4b942',
          }}
        />

        {/* Room Header */}
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 sm:pb-7 border-b border-white/[0.07]">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1.5">
              {activeRoom.isPrivate ? (
                <Lock className="w-3.5 h-3.5 text-[#f4b942]" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{activeRoom.isPrivate ? 'Private Room' : 'Public Room'}</span>
              <span>·</span>
              <span className="font-mono">
                {activeRoom.gameId === 'rps'
                  ? `Best of ${activeRoom.bestOf}`
                  : isParty
                    ? `${activeRoom.players.length}/${maxPlayers} Players`
                    : '7 Questions'}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {game?.name ?? 'Multiplayer Match'}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="flex items-center justify-between sm:justify-start gap-4 w-full sm:w-auto px-5 py-3 rounded-2xl bg-[#0b0d13] hover:bg-[#12151f] border border-white/[0.1] transition-colors cursor-pointer shrink-0"
          >
            <div className="text-left">
              <div className="text-[11px] text-zinc-500 font-medium">Share Code</div>
              <div className="font-mono text-xl font-bold tracking-[0.2em] text-[#f4b942] tabular-nums leading-tight mt-0.5">
                {activeRoom.code}
              </div>
            </div>
            {copied ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4 text-zinc-400" />
            )}
          </button>
        </div>

        {/* Direct Invite Link Bar */}
        {canInviteMore && (
          <div className="relative z-10 mt-5 p-3.5 sm:p-4 rounded-2xl bg-[#0b0d13]/90 border border-[#f4b942]/25 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-[#f4b942]/12 border border-[#f4b942]/25 flex items-center justify-center text-[#f4b942] shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-zinc-400">Direct Invite Link</div>
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Direct invite link"
                  className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none truncate mt-0.5"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 sm:flex-none h-10 px-4 rounded-xl mv-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleShareLink}
                className="flex-1 sm:flex-none h-10 px-4 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>
        )}

        {/* Party Category & Name Setup + Player Grid (Truth or Dare) vs 1v1 Versus Stage */}
        {isParty ? (
          <div className="relative z-10 py-6 space-y-6">
            {/* Category Picker + Quick Display Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pb-5 border-b border-white/[0.07]">
              <div>
                <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                  {isHost ? 'ক্যাটাগরি বেছে নিন' : 'ক্যাটাগরি'}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {TOD_CATEGORIES.map((cat) => {
                    const selected = (activeRoom.todCategory ?? 'funny') === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          sendWs({
                            type: 'room:set_category',
                            category: cat.id as TodCategory,
                          })
                        }
                        className={`h-10 rounded-xl text-xs font-semibold transition-all ${
                          selected
                            ? 'bg-rose-500/20 border border-rose-400/55 text-rose-200'
                            : 'bg-[#0b0d13] border border-white/[0.08] text-zinc-400 hover:text-white'
                        } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = nameDraft.trim();
                  if (clean.length < 3) {
                    pushToast('error', 'Name must be at least 3 characters.');
                    return;
                  }
                  sendWs({ type: 'room:update_name', username: clean });
                  pushToast('success', 'Name updated.');
                }}
              >
                <label className="block text-[11px] font-semibold text-zinc-400 mb-2">
                  আপনার নাম
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    minLength={3}
                    maxLength={18}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Your name"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#0b0d13] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-[#f4b942]"
                  />
                  <button
                    type="submit"
                    className="h-10 px-3.5 rounded-xl mv-btn-secondary text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {activeRoom.players.map((p) => {
                const isRoomHost = p.id === activeRoom.hostId;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col items-center text-center p-4 rounded-2xl bg-[#0b0d13]/75 border transition-colors ${
                      p.ready ? 'border-emerald-400/35' : 'border-white/[0.08]'
                    }`}
                  >
                    <Avatar
                      avatarId={p.avatarId}
                      username={p.username}
                      size="lg"
                      status={p.connected ? 'online' : 'offline'}
                      showStatusDot
                      className="ring-2 ring-white/10"
                    />
                    <p className="mt-3 text-sm font-bold text-white truncate max-w-full">
                      {p.username}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      Lv {p.level}
                    </p>
                    <p
                      className={`mt-2 text-[11px] font-semibold ${
                        !p.connected
                          ? 'text-rose-400'
                          : p.ready
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                      }`}
                    >
                      {isRoomHost ? 'Host' : !p.connected ? 'Offline' : p.ready ? 'Ready' : 'Waiting'}
                    </p>
                  </div>
                );
              })}

              {Array.from({ length: Math.max(0, Math.min(4, maxPlayers - activeRoom.players.length)) }).map(
                (_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className="flex flex-col items-center justify-center text-center p-4 rounded-2xl border border-dashed border-white/[0.12] bg-[#0b0d13]/35 min-h-[152px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-white/[0.04] flex items-center justify-center text-zinc-600">
                      <Users className="w-4 h-4" />
                    </div>
                    <p className="mt-2.5 text-[11px] font-medium text-zinc-500">Open seat</p>
                  </div>
                ),
              )}
            </div>
            <p className="text-center text-xs text-zinc-500 mt-5">
              {activeRoom.players.length < 2
                ? 'Need at least 2 players to spin the bottle. Send the direct invite link above to friends.'
                : isHost
                  ? `${activeRoom.players.length} players ready in lobby — start whenever everyone is in.`
                  : 'Waiting for the host to start the game.'}
            </p>
          </div>
        ) : (
          <div className="relative z-10 py-9 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-6">
            {/* Player 1 */}
            <div className="flex flex-col items-center text-center p-6 rounded-2xl bg-[#0b0d13]/70 border border-white/[0.07]">
              <Avatar
                avatarId={user.avatarId}
                username={user.username}
                size="xl"
                status="online"
                showStatusDot
                className="ring-2 ring-white/10"
              />
              <p className="mt-4 font-display text-lg font-bold text-white">{user.username}</p>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">
                Lv {user.level} · {user.playerId}
              </p>
              <p className="mt-3 text-xs font-semibold text-emerald-400">
                {isHost ? 'Host' : 'Joined'}
              </p>
            </div>

            <div className="flex flex-col items-center justify-center">
              <span className="font-display text-lg font-bold tracking-widest text-zinc-500">VS</span>
            </div>

            {/* Player 2 */}
            {opponent ? (
              <div className="flex flex-col items-center text-center p-6 rounded-2xl bg-[#0b0d13]/70 border border-white/[0.07]">
                <Avatar
                  avatarId={opponent.avatarId}
                  username={opponent.username}
                  size="xl"
                  status={opponent.connected ? 'online' : 'offline'}
                  showStatusDot
                  className="ring-2 ring-white/10"
                />
                <p className="mt-4 font-display text-lg font-bold text-white">{opponent.username}</p>
                <p className="text-xs text-zinc-400 font-mono mt-0.5">
                  Lv {opponent.level} · {opponent.playerId}
                </p>
                <p
                  className={`mt-3 text-xs font-semibold ${
                    !opponent.connected ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {!opponent.connected ? 'Disconnected' : 'Joined'}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-6 rounded-2xl border border-dashed border-white/[0.14] bg-[#0b0d13]/40 min-h-[214px]">
                <div className="w-16 h-16 rounded-2xl bg-white/[0.04] flex items-center justify-center text-zinc-500">
                  <Users className="w-6 h-6" />
                </div>
                <p className="mt-4 text-sm font-semibold text-zinc-200">Waiting for opponent</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Send the invite link above or code <span className="font-mono text-zinc-300">{activeRoom.code}</span>
                </p>
              </div>
            )}
          </div>
        )}

        {/* Controls */}
        <div className="relative z-10 flex flex-col sm:flex-row items-center gap-3 pt-5 border-t border-white/[0.07]">
          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={startRoomMatch}
              className="w-full h-12 rounded-xl mv-btn-primary disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {!canStart
                  ? 'Waiting for player to join...'
                  : isParty
                    ? 'Start Party Game'
                    : 'Start Match'}
              </span>
            </button>
          ) : isParty ? (
            <button
              type="button"
              onClick={() => setReady(!me?.ready)}
              className={`w-full h-12 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                me?.ready
                  ? 'bg-emerald-500/14 border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/20'
                  : 'mv-btn-primary'
              }`}
            >
              {me?.ready ? 'Ready — Waiting for host' : 'Tap when Ready'}
            </button>
          ) : (
            <div className="w-full h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] text-sm font-medium text-zinc-300 flex items-center justify-center">
              Connected — waiting for host to start
            </div>
          )}
        </div>

        {/* Inline Friend Invites */}
        {canInviteMore && onlineFriends.length > 0 && (
          <div className="relative z-10 mt-7 pt-6 border-t border-white/[0.07]">
            <h3 className="text-xs font-semibold text-zinc-400 mb-3">Invite online friends</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {onlineFriends.map((friend) => (
                <div
                  key={friend.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0b0d13]/80 border border-white/[0.07]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar avatarId={friend.avatarId} username={friend.username} size="sm" status="online" showStatusDot />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{friend.username}</p>
                      <p className="text-[11px] text-zinc-400 font-mono">Lv {friend.level}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => inviteFriend(friend.id, activeRoom.gameId, activeRoom.bestOf)}
                    className="h-9 px-3.5 rounded-lg mv-btn-primary text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Invite</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
