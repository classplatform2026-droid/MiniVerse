import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Crown,
  Flame,
  MessageCircle,
  MessageCircleQuestion,
  Mic,
  Plus,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { sfx } from '../../lib/sound';
import { TOD_CATEGORIES, TOD_REACTIONS } from '../../shared/games';
import type { RoomPlayer, TodCategory, TodChoice, TodMatchState } from '../../shared/types';
import { Avatar } from '../Avatar';
import { useConfirm } from '../ConfirmDialog';

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/jpeg', 0.72);
        if (out.length > 680_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.52));
        } else {
          resolve(out);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function SpinBottleTable({
  players,
  spinAngle,
  spinning,
  canSpin,
  selectedPlayerId,
  onSpin,
}: {
  players: RoomPlayer[];
  spinAngle: number;
  spinning: boolean;
  canSpin: boolean;
  selectedPlayerId: string | null;
  onSpin: () => void;
}) {
  const count = Math.max(1, players.length);
  const segAngle = 360 / count;

  return (
    <div className="relative w-[min(82vw,330px)] h-[min(82vw,330px)] sm:w-[340px] sm:h-[340px] mx-auto flex items-center justify-center">
      {/* Table Surface Ring */}
      <div className="absolute inset-4 rounded-full bg-gradient-to-b from-[#171a26] to-[#0d0f17] border border-white/[0.1] shadow-[inset_0_12px_40px_rgba(0,0,0,0.85),0_20px_55px_-25px_rgba(244,63,94,0.45)]" />
      <div className="absolute inset-11 rounded-full border border-dashed border-white/[0.08]" />

      {/* Players Seated Around the Table */}
      {players.map((p, idx) => {
        const angleDeg = idx * segAngle;
        const rad = ((angleDeg - 90) * Math.PI) / 180;
        const xPct = 50 + Math.cos(rad) * 41;
        const yPct = 50 + Math.sin(rad) * 41;
        const isPicked = !spinning && selectedPlayerId === p.id;
        return (
          <div
            key={p.id}
            style={{ left: `${xPct}%`, top: `${yPct}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-10 w-16"
          >
            <Avatar
              avatarId={p.avatarId}
              username={p.username}
              size="sm"
              status={p.connected ? 'online' : 'offline'}
              showStatusDot
              className={`transition-all ${
                isPicked ? 'ring-2 ring-[#f4b942] scale-110 shadow-[0_0_18px_rgba(244,185,66,0.55)]' : 'ring-1 ring-white/15'
              }`}
            />
            <span className="mt-1 text-[10.5px] font-semibold text-zinc-200 bg-[#090a0f]/85 px-1.5 py-0.5 rounded-md truncate max-w-[68px]">
              {p.username}
            </span>
          </div>
        );
      })}

      {/* Rotating Virtual Glass Bottle */}
      <button
        type="button"
        disabled={!canSpin || spinning}
        onClick={onSpin}
        aria-label="Spin the bottle"
        className={`relative z-20 w-28 h-28 flex items-center justify-center rounded-full focus:outline-none ${
          canSpin && !spinning ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform' : 'cursor-default'
        }`}
      >
        <div
          className="w-full h-full flex items-center justify-center"
          style={{
            transform: `rotate(${spinAngle}deg)`,
            transition: spinning
              ? 'transform 3.8s cubic-bezier(0.12, 0.86, 0.16, 1)'
              : 'transform 0.35s ease-out',
          }}
        >
          <svg viewBox="0 0 80 140" className="w-[62px] h-[112px] sm:w-[68px] sm:h-[124px] drop-shadow-[0_12px_20px_rgba(0,0,0,0.8)]">
            {/* Bottle neck & cap (points up to 12 o'clock) */}
            <rect x="33" y="4" width="14" height="10" rx="3" fill="#f4b942" />
            <path
              d="M34 14 H46 L48 42 C56 48 60 58 60 72 V116 C60 126 53 132 40 132 C27 132 20 126 20 116 V72 C20 58 24 48 32 42 Z"
              fill="url(#todBottleGrad)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="2"
            />
            {/* Glass shine */}
            <path d="M30 56 C27 68 27 98 29 116" stroke="rgba(255,255,255,0.35)" strokeWidth="3" strokeLinecap="round" fill="none" />
            {/* Center label */}
            <rect x="24" y="76" width="32" height="24" rx="5" fill="#090a0f" opacity="0.88" />
            <text x="40" y="92" textAnchor="middle" fill="#f4b942" fontSize="11" fontWeight="700" fontFamily="sans-serif">
              T/D
            </text>
            {/* Pointer glow on cap */}
            <circle cx="40" cy="9" r="3" fill="#08090d" />
            <defs>
              <linearGradient id="todBottleGrad" x1="20" y1="14" x2="60" y2="132" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="52%" stopColor="#be123c" />
                <stop offset="100%" stopColor="#4c0519" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </button>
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
  const confirmAction = useConfirm();

  const [now, setNow] = useState(Date.now());
  const [answerText, setAnswerText] = useState('');
  const [chatText, setChatText] = useState('');
  const [showAddPrompt, setShowAddPrompt] = useState(false);
  const [newType, setNewType] = useState<TodChoice>('truth');
  const [newCat, setNewCat] = useState<TodCategory>(state.selectedCategory);
  const [newText, setNewText] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [playersOpen, setPlayersOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const lastSpinNonceRef = useRef(state.spinNonce);
  const lastPhaseRef = useRef(state.phase);

  // Sync clock tick for smooth countdown timer
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (state.spinNonce !== lastSpinNonceRef.current) {
      lastSpinNonceRef.current = state.spinNonce;
      sfx.lockIn();
    }
    if (lastPhaseRef.current !== state.phase) {
      if (state.phase === 'choose') sfx.correct();
      else if (state.phase === 'respond') {
        sfx.tap();
        setAnswerText('');
      } else if (state.phase === 'voting') sfx.lockIn();
      else if (state.phase === 'turn_result') {
        if (state.lastOutcome === 'passed') sfx.correct();
        else sfx.tap();
      } else if (state.phase === 'finished') sfx.win();
      lastPhaseRef.current = state.phase;
    }
  }, [state.spinNonce, state.phase, state.lastOutcome]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.chatMessages.length]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  if (!user || !activeRoom) return null;

  const players = activeRoom.players;
  const effectiveHostId = state.hostId || activeRoom.hostId;
  const isHost = effectiveHostId === user.id;
  const selectedPlayer = players.find((p) => p.id === state.selectedPlayerId) ?? null;
  const spinnerPlayer = players.find((p) => p.id === state.spinnerPlayerId) ?? null;
  const isMySpinTurn = user.id === state.spinnerPlayerId || isHost;
  const isMyTurn = user.id === state.selectedPlayerId;
  const myStats = state.playerStats[user.id];
  const mySkipsLeft = myStats?.skipsLeft ?? state.maxSkipsPerPlayer;
  const myVote = state.votes[user.id];

  const remainingMs = state.phaseEndsAt > 0 ? Math.max(0, state.phaseEndsAt - now) : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const totalPhaseMs =
    state.phase === 'respond' ? 60000 : state.phase === 'choose' || state.phase === 'voting' ? 30000 : 1;
  const timerPct = state.phaseEndsAt > 0 ? Math.min(100, Math.round((remainingMs / totalPhaseMs) * 100)) : 0;

  const passCount = Object.values(state.votes).filter((v) => v === 'pass').length;
  const failCount = Object.values(state.votes).filter((v) => v === 'fail').length;
  const totalVoteCount = passCount + failCount;
  const livePassPct = totalVoteCount > 0 ? Math.round((passCount / totalVoteCount) * 100) : 0;
  const maxRoundPts = state.selectedChoice === 'dare' ? 20 : 10;

  const rankedPlayers = [...players].sort(
    (a, b) => (state.playerStats[b.id]?.score ?? 0) - (state.playerStats[a.id]?.score ?? 0),
  );

  const handleSpin = () => {
    if (state.phase !== 'idle' || !isMySpinTurn) return;
    sendWs({ type: 'game:action', action: { kind: 'tod_spin' } });
  };

  const handleChoice = (choice: TodChoice) => {
    if (!isMyTurn) return;
    sfx.lockIn();
    sendWs({ type: 'game:action', action: { kind: 'tod_choose', choice } });
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = answerText.trim();
    if (!cleaned || !isMyTurn) return;
    sfx.lockIn();
    sendWs({ type: 'game:action', action: { kind: 'tod_submit', answerType: 'text', text: cleaned } });
    setAnswerText('');
  };

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isMyTurn) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      sendWs({ type: 'game:action', action: { kind: 'tod_submit', answerType: 'photo', mediaUrl: dataUrl } });
      sfx.lockIn();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const stopRecording = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startVoiceRecording = async () => {
    if (!isMyTurn || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      pushToast('error', 'Voice recording is not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      mediaChunksRef.current = [];
      setRecordSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 480_000) {
          pushToast('error', 'Voice note too long — keep it under 12 seconds.');
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const url = String(reader.result || '');
          if (url.startsWith('data:audio/')) {
            sendWs({ type: 'game:action', action: { kind: 'tod_submit', answerType: 'voice', mediaUrl: url } });
            sfx.lockIn();
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      let sec = 0;
      recordTimerRef.current = setInterval(() => {
        sec += 1;
        setRecordSec(sec);
        if (sec >= 12) stopRecording();
      }, 1000);
    } catch {
      pushToast('error', 'Microphone permission denied.');
      setRecording(false);
    }
  };

  const handleSkip = () => {
    if ((!isMyTurn && !isHost) || (isMyTurn && mySkipsLeft <= 0)) return;
    sfx.tap();
    sendWs({ type: 'game:action', action: { kind: 'tod_skip' } });
  };

  const handleVote = (vote: 'pass' | 'fail') => {
    if (isMyTurn) return;
    sfx.tap();
    sendWs({ type: 'game:action', action: { kind: 'tod_vote', vote } });
  };

  const handleChatSend = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatText.trim();
    if (!cleaned) return;
    sendWs({ type: 'game:action', action: { kind: 'tod_chat', text: cleaned } });
    setChatText('');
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
    pushToast('success', 'Custom question added.');
  };

  const showTimerBar = state.phase === 'choose' || state.phase === 'respond' || state.phase === 'voting';

  return (
    <div className="space-y-4 animate-fade-in-up relative">
      {/* Floating Live Reactions */}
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
      <div className="rounded-2xl bg-[#10131b]/90 border border-white/[0.08] px-3 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() =>
            confirmAction({
              title: state.phase === 'finished' ? 'Leave room?' : 'Exit game?',
              description:
                state.phase === 'finished'
                  ? undefined
                  : isHost
                    ? 'Another player will become host if you leave.'
                    : 'You can rejoin within 30s if you reconnect.',
              confirmLabel: 'Exit',
              cancelLabel: 'Stay',
              onConfirm: leaveRoom,
            })
          }
          className="h-9 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
          <span className="px-2 py-0.5 rounded-md bg-rose-500/12 border border-rose-400/25 text-rose-300 font-semibold capitalize">
            {state.selectedCategory}
          </span>
          <span className="text-zinc-300">
            R{Math.min(state.turn, state.maxTurns)}/{state.maxTurns}
          </span>
          <span className="text-zinc-600">·</span>
          <span className="text-[#f4b942]">Skip {mySkipsLeft}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setNewCat(state.selectedCategory);
              setShowAddPrompt(true);
            }}
            className="h-9 px-2.5 sm:px-3 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#f4b942]" />
            <span className="hidden sm:inline">Add Prompt</span>
          </button>
          {isHost && state.phase !== 'finished' && (
            <button
              type="button"
              onClick={() =>
                confirmAction({
                  title: 'End game for everyone?',
                  description: 'The current game will finish and show results.',
                  confirmLabel: 'End',
                  cancelLabel: 'Cancel',
                  onConfirm: () => sendWs({ type: 'game:action', action: { kind: 'tod_end_game' } }),
                })
              }
              className="h-9 px-2.5 sm:px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/18 border border-rose-400/25 text-xs font-semibold text-rose-300 cursor-pointer transition-colors"
            >
              End
            </button>
          )}
        </div>
      </div>

      {/* Category Switcher (Host only) */}
      {isHost && state.phase !== 'finished' && (
        <div className="flex items-center justify-center sm:justify-start">
          <div className="inline-flex p-1 rounded-xl bg-[#0e1118] border border-white/[0.07] gap-1">
            {TOD_CATEGORIES.map((cat) => {
              const active = state.selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    sendWs({
                      type: 'game:action',
                      action: { kind: 'tod_set_category', category: cat.id as TodCategory },
                    })
                  }
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-rose-500/20 border border-rose-400/45 text-rose-200'
                      : 'border border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Layout: 1. Main Game Screen -> 2. Live Chat -> 3. Players Dropdown */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 sm:gap-5 items-start">
        {/* Left / First: Virtual Bottle & Active Stage */}
        <div className="rounded-3xl mv-panel p-4 sm:p-7 min-h-[420px] sm:min-h-[470px] flex flex-col justify-between relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[220px] rounded-full blur-3xl opacity-16 bg-rose-500"
          />

          {/* Server-Synced Timer Bar */}
          {showTimerBar && (
            <div className="relative z-10 mb-4">
              <div className="flex items-center justify-between text-xs font-mono mb-1.5">
                <span className="text-zinc-400">
                  {state.phase === 'choose'
                    ? 'বাছাই করার সময়'
                    : state.phase === 'respond'
                      ? 'উত্তর / Dare করার সময়'
                      : 'ভোট দেওয়ার সময়'}
                </span>
                <span
                  className={`flex items-center gap-1 font-bold tabular-nums ${
                    remainingSec <= 10 ? 'text-rose-400' : remainingSec <= 20 ? 'text-[#f4b942]' : 'text-emerald-400'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {remainingSec}s
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    remainingSec <= 10 ? 'bg-rose-500' : remainingSec <= 20 ? 'bg-[#f4b942]' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Stage Content */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center">
            {/* IDLE & SPINNING: Virtual Bottle */}
            {(state.phase === 'idle' || state.phase === 'spinning') && (
              <div className="flex flex-col items-center w-full">
                <div className="text-center mb-3">
                  <p className="text-xs font-mono text-rose-300">
                    {state.phase === 'spinning'
                      ? 'বোতল ঘুরছে...'
                      : isMySpinTurn
                        ? 'বোতলটি ঘোরান'
                        : `${spinnerPlayer?.username ?? 'Host'} বোতল ঘোরাচ্ছেন...`}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                    {state.phase === 'spinning' ? 'কার পালা?' : 'Spin the Bottle'}
                  </h2>
                </div>

                <SpinBottleTable
                  players={players}
                  spinAngle={state.spinAngle}
                  spinning={state.phase === 'spinning'}
                  canSpin={state.phase === 'idle' && isMySpinTurn}
                  selectedPlayerId={state.selectedPlayerId}
                  onSpin={handleSpin}
                />

                {state.phase === 'idle' && isMySpinTurn && (
                  <button
                    type="button"
                    onClick={handleSpin}
                    className="mt-4 h-11 px-7 rounded-xl mv-btn-primary text-sm font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>বোতল ঘোরাও</span>
                  </button>
                )}
              </div>
            )}

            {/* CHOOSE TRUTH OR DARE */}
            {state.phase === 'choose' && selectedPlayer && (
              <div className="w-full max-w-md text-center animate-pop-in">
                <Avatar
                  avatarId={selectedPlayer.avatarId}
                  username={selectedPlayer.username}
                  size="xl"
                  className="mx-auto ring-2 ring-[#f4b942]/60"
                />
                <h2 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-white">
                  {selectedPlayer.username}
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  {isMyTurn ? 'Truth নাকি Dare বেছে নিন!' : 'Truth বা Dare বাছছে...'}
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    disabled={!isMyTurn}
                    onClick={() => handleChoice('truth')}
                    className={`p-6 rounded-2xl border text-center transition-all flex flex-col items-center gap-2.5 ${
                      isMyTurn
                        ? 'bg-indigo-500/15 border-indigo-400/50 hover:bg-indigo-500/25 text-white cursor-pointer active:scale-95'
                        : 'bg-[#0f121a] border-white/[0.06] text-zinc-500 cursor-default'
                    }`}
                  >
                    <MessageCircleQuestion className="w-8 h-8 text-indigo-300" />
                    <span className="font-display text-xl font-bold">Truth</span>
                    <span className="text-[11px] font-mono text-zinc-400">+10 pts</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isMyTurn}
                    onClick={() => handleChoice('dare')}
                    className={`p-6 rounded-2xl border text-center transition-all flex flex-col items-center gap-2.5 ${
                      isMyTurn
                        ? 'bg-rose-500/15 border-rose-400/50 hover:bg-rose-500/25 text-white cursor-pointer active:scale-95'
                        : 'bg-[#0f121a] border-white/[0.06] text-zinc-500 cursor-default'
                    }`}
                  >
                    <Flame className="w-8 h-8 text-rose-400" />
                    <span className="font-display text-xl font-bold">Dare</span>
                    <span className="text-[11px] font-mono text-zinc-400">+20 pts</span>
                  </button>
                </div>

                {(isMyTurn || isHost) && (
                  <button
                    type="button"
                    disabled={isMyTurn && mySkipsLeft <= 0}
                    onClick={handleSkip}
                    className="mt-4 h-10 px-5 rounded-xl mv-btn-secondary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip (-25 pts · {mySkipsLeft} বাকি)</span>
                  </button>
                )}
              </div>
            )}

            {/* RESPOND: Truth text OR Dare photo/voice/Done */}
            {state.phase === 'respond' && selectedPlayer && state.currentPrompt && (
              <div className="w-full max-w-xl animate-pop-in">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar avatarId={selectedPlayer.avatarId} username={selectedPlayer.username} size="sm" />
                    <span className="text-sm font-semibold text-white truncate">
                      {selectedPlayer.username}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-mono font-bold uppercase ${
                      state.selectedChoice === 'dare' ? 'text-rose-400' : 'text-indigo-300'
                    }`}
                  >
                    {state.selectedChoice} · {state.currentPrompt.category}
                  </span>
                </div>

                <div
                  className={`rounded-2xl p-6 sm:p-7 border text-center ${
                    state.selectedChoice === 'dare'
                      ? 'bg-rose-500/[0.08] border-rose-400/35'
                      : 'bg-indigo-500/[0.08] border-indigo-400/35'
                  }`}
                >
                  <p className="font-display text-lg sm:text-2xl font-bold text-white leading-snug">
                    {state.currentPrompt.text}
                  </p>
                </div>

                {isMyTurn ? (
                  <div className="mt-5 space-y-3">
                    {state.selectedChoice === 'truth' ? (
                      <form onSubmit={handleSubmitText} className="space-y-2.5">
                        <textarea
                          rows={3}
                          maxLength={300}
                          required
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          placeholder="আপনার Truth-এর উত্তর এখানে লিখুন..."
                          className="w-full p-3.5 rounded-xl bg-[#0b0d13] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] resize-none"
                        />
                        <div className="flex gap-2.5">
                          <button
                            type="submit"
                            className="flex-1 h-12 rounded-xl mv-btn-primary text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            <span>উত্তর পাঠান</span>
                          </button>
                          <button
                            type="button"
                            disabled={mySkipsLeft <= 0}
                            onClick={handleSkip}
                            className="h-12 px-4 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                          >
                            <SkipForward className="w-4 h-4" />
                            <span>Skip (-25)</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-2.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={handlePhotoPicked}
                        />
                        <div className="grid grid-cols-3 gap-2.5">
                          <button
                            type="button"
                            disabled={uploadingPhoto || recording}
                            onClick={() => fileInputRef.current?.click()}
                            className="h-14 rounded-xl mv-btn-secondary text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Camera className="w-4 h-4 text-[#f4b942]" />
                            <span>{uploadingPhoto ? 'Uploading...' : 'ছবি'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={recording ? stopRecording : startVoiceRecording}
                            className={`h-14 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer border transition-all ${
                              recording
                                ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                                : 'mv-btn-secondary text-white'
                            }`}
                          >
                            {recording ? (
                              <>
                                <Square className="w-4 h-4 fill-current" />
                                <span>Stop ({recordSec}s)</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-4 h-4 text-rose-400" />
                                <span>ভয়েস</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={recording}
                            onClick={() => {
                              sfx.lockIn();
                              sendWs({ type: 'game:action', action: { kind: 'tod_submit', answerType: 'done' } });
                            }}
                            className="h-14 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#06110d] text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>Done</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={mySkipsLeft <= 0 || recording}
                          onClick={handleSkip}
                          className="w-full h-10 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                          <span>Skip (-25 pts · {mySkipsLeft} বাকি)</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-5 text-center text-xs text-zinc-400">
                    {selectedPlayer.username} {state.selectedChoice === 'truth' ? 'উত্তর লিখছেন...' : 'Dare সম্পন্ন করছেন...'}
                  </p>
                )}
              </div>
            )}

            {/* VOTING: Show submission + Pass / Fail */}
            {state.phase === 'voting' && selectedPlayer && state.currentSubmission && (
              <div className="w-full max-w-xl animate-pop-in space-y-4">
                <div className="text-center">
                  <p className="text-xs font-mono text-[#f4b942] uppercase">ভোট দিন · পাস নাকি ফেল?</p>
                  <p className="text-sm text-zinc-300 mt-1">{state.currentPrompt?.text}</p>
                </div>

                {/* Submitted Proof */}
                <div className="rounded-2xl bg-[#0b0d13] border border-white/[0.1] p-5 text-center space-y-3">
                  <p className="text-xs text-zinc-400 font-semibold">{selectedPlayer.username}-এর জমা:</p>
                  {state.currentSubmission.type === 'text' && (
                    <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                      “{state.currentSubmission.text}”
                    </p>
                  )}
                  {state.currentSubmission.type === 'photo' && state.currentSubmission.mediaUrl && (
                    <img
                      src={state.currentSubmission.mediaUrl}
                      alt="Dare proof"
                      className="max-h-64 mx-auto rounded-xl border border-white/[0.08] object-contain"
                    />
                  )}
                  {state.currentSubmission.type === 'voice' && state.currentSubmission.mediaUrl && (
                    <audio
                      controls
                      src={state.currentSubmission.mediaUrl}
                      className="w-full max-w-sm mx-auto"
                    />
                  )}
                  {state.currentSubmission.type === 'done' && (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-bold text-sm">
                      <Check className="w-4 h-4" />
                      <span>Dare সম্পন্ন (Done)!</span>
                    </div>
                  )}
                </div>

                {/* Live Vote Percentage Preview */}
                {totalVoteCount > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-emerald-400 font-semibold">পাস {livePassPct}%</span>
                      <span className="text-[#f4b942] font-semibold">
                        +{Math.round(maxRoundPts * (livePassPct / 100))} pts
                      </span>
                      <span className="text-rose-400 font-semibold">ফেল {100 - livePassPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-rose-500/35 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${livePassPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Pass / Fail Vote Controls */}
                {!isMyTurn ? (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleVote('pass')}
                      className={`h-14 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all border ${
                        myVote === 'pass'
                          ? 'bg-emerald-500 text-[#06110d] border-emerald-400'
                          : 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/22'
                      }`}
                    >
                      <ThumbsUp className="w-4 h-4" />
                      <span>পাস ({passCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVote('fail')}
                      className={`h-14 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all border ${
                        myVote === 'fail'
                          ? 'bg-rose-500 text-white border-rose-400'
                          : 'bg-rose-500/12 border-rose-400/35 text-rose-300 hover:bg-rose-500/22'
                      }`}
                    >
                      <ThumbsDown className="w-4 h-4" />
                      <span>ফেল ({failCount})</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-center text-xs font-mono text-zinc-400">
                    অন্যরা ভোট দিচ্ছে... পাস: <span className="text-emerald-400 font-bold">{passCount}</span> · ফেল:{' '}
                    <span className="text-rose-400 font-bold">{failCount}</span>
                  </div>
                )}
              </div>
            )}

            {/* TURN RESULT */}
            {state.phase === 'turn_result' && selectedPlayer && (
              <div className="text-center animate-pop-in">
                <div
                  className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-4 border ${
                    state.lastOutcome === 'passed'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-400'
                      : 'bg-rose-500/12 border-rose-400/30 text-rose-300'
                  }`}
                >
                  {state.lastOutcome === 'passed' ? (
                    <ThumbsUp className="w-8 h-8" />
                  ) : state.lastOutcome === 'failed' ? (
                    <ThumbsDown className="w-8 h-8" />
                  ) : (
                    <SkipForward className="w-7 h-7" />
                  )}
                </div>
                <h3 className="font-display text-3xl font-bold text-white">
                  {state.lastOutcome === 'passed'
                    ? 'পাস!'
                    : state.lastOutcome === 'failed'
                      ? 'ফেল!'
                      : state.lastOutcome === 'timeout'
                        ? 'সময় শেষ!'
                        : 'Skip!'}
                </h3>
                <p className="mt-2 text-sm text-zinc-300">
                  {selectedPlayer.username}{' '}
                  <span
                    className={`font-mono font-bold ${
                      state.lastPoints < 0 ? 'text-rose-400' : state.lastPoints > 0 ? 'text-emerald-400' : 'text-zinc-400'
                    }`}
                  >
                    {state.lastPoints > 0 ? `+${state.lastPoints}` : state.lastPoints} pts
                  </span>
                </p>
                {state.lastVoteSummary && (state.lastVoteSummary.pass > 0 || state.lastVoteSummary.fail > 0) && (
                  <p className="mt-1 text-xs font-mono text-zinc-500">
                    পাস {state.lastVoteSummary.passPct}% ({state.lastVoteSummary.pass} পাস · {state.lastVoteSummary.fail} ফেল)
                  </p>
                )}
              </div>
            )}

            {/* FINAL RESULTS */}
            {state.phase === 'finished' && (
              <div className="w-full max-w-md text-center animate-pop-in">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-[#f4b942]/18 border border-[#f4b942]/40 text-[#f4b942] flex items-center justify-center mb-4">
                  <Trophy className="w-8 h-8" />
                </div>
                <h2 className="font-display text-3xl font-bold text-white">
                  {state.isDraw ? 'ড্র!' : `${rankedPlayers[0]?.username} জিতেছেন!`}
                </h2>
                <p className="mt-1.5 text-sm text-[#f4b942] font-semibold">
                  +{lastMatchMeta?.xpEarned ?? state.xpEarned[user.id] ?? 0} XP
                </p>

                <div className="mt-5 rounded-2xl bg-[#0b0d13]/80 border border-white/[0.07] divide-y divide-white/[0.06] text-left">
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

                <div className="mt-6 flex gap-3">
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
                    onClick={() =>
                      confirmAction({
                        title: 'Leave room?',
                        confirmLabel: 'Leave',
                        cancelLabel: 'Stay',
                        onConfirm: leaveRoom,
                      })
                    }
                    className="flex-1 h-12 rounded-xl mv-btn-secondary text-sm font-medium cursor-pointer"
                  >
                    Exit
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Emoji Reactions */}
          {state.phase !== 'finished' && (
            <div className="relative z-10 mt-5 pt-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-center gap-2">
              {TOD_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleReaction(emoji)}
                  className="w-10 h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-lg transition-transform active:scale-90 cursor-pointer flex items-center justify-center"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right / Below: 2. Live Chat -> 3. Players Dropdown */}
        <aside className="space-y-3.5">
          {/* 2. Live Room Chat (Truth answers & banter) */}
          <div className="rounded-3xl mv-panel flex flex-col h-[310px] sm:h-[340px] lg:h-[380px] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] bg-white/[0.015] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#f4b942]/12 border border-[#f4b942]/25 flex items-center justify-center text-[#f4b942]">
                  <MessageCircle className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-xs font-semibold text-white tracking-wide">Live Chat</h3>
              </div>
              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                {state.chatMessages.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 text-xs">
              {state.chatMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-zinc-500 text-[11.5px]">
                  চ্যাটে প্রথম মেসেজ দিন...
                </div>
              ) : (
                state.chatMessages.map((m) => {
                  const isMine = m.userId === user.id;
                  if (m.kind === 'system') {
                    return (
                      <div key={m.id} className="flex items-center gap-2 py-0.5">
                        <span className="flex-1 h-px bg-white/[0.06]" />
                        <span className="text-[10.5px] text-zinc-500 text-center max-w-[82%] leading-snug">
                          {m.text}
                        </span>
                        <span className="flex-1 h-px bg-white/[0.06]" />
                      </div>
                    );
                  }
                  if (m.kind === 'truth_answer') {
                    return (
                      <div
                        key={m.id}
                        className="p-2.5 rounded-2xl bg-indigo-500/12 border border-indigo-400/25 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-semibold text-indigo-300">{m.username}</span>
                          <span className="text-[9.5px] font-mono uppercase tracking-wider text-indigo-300/80">
                            Truth Answer
                          </span>
                        </div>
                        <p className="text-zinc-100 leading-relaxed break-words">{m.text}</p>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[10px] font-semibold text-zinc-400 px-1 mb-0.5">
                        {isMine ? 'You' : m.username}
                      </span>
                      <div
                        className={`max-w-[88%] px-3 py-2 rounded-2xl leading-relaxed break-words ${
                          isMine
                            ? 'bg-[#f4b942]/16 border border-[#f4b942]/30 text-zinc-100 rounded-tr-sm'
                            : 'bg-white/[0.05] border border-white/[0.08] text-zinc-200 rounded-tl-sm'
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleChatSend}
              className="p-2.5 border-t border-white/[0.07] bg-[#0b0d13]/60 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={220}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="চ্যাটে লিখুন..."
                className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-[#11141c] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] transition-colors"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="w-10 h-10 rounded-xl mv-btn-primary flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* 3. Collapsible Players Dropdown Menu */}
          <div className="rounded-3xl mv-panel overflow-hidden">
            <button
              type="button"
              onClick={() => setPlayersOpen((prev) => !prev)}
              aria-expanded={playersOpen}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-zinc-200 shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-white">Players</h3>
                    <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                      {players.length}/8
                    </span>
                  </div>
                  {rankedPlayers[0] && (
                    <p className="text-[10.5px] text-zinc-400 truncate mt-0.5">
                      Top: <span className="text-zinc-200 font-medium">{rankedPlayers[0].username}</span>{' '}
                      <span className="font-mono text-[#f4b942]">
                        ({state.playerStats[rankedPlayers[0].id]?.score ?? 0} pts)
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:flex -space-x-2">
                  {rankedPlayers.slice(0, 3).map((p) => (
                    <Avatar
                      key={p.id}
                      avatarId={p.avatarId}
                      username={p.username}
                      size="xs"
                      className="ring-2 ring-[#0e1118]"
                    />
                  ))}
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-zinc-400 transition-transform duration-200 ${
                    playersOpen ? 'rotate-180 text-white' : ''
                  }`}
                />
              </div>
            </button>

            {playersOpen && (
              <div className="border-t border-white/[0.06] divide-y divide-white/[0.05] max-h-64 overflow-y-auto animate-fade-in-up">
                {rankedPlayers.map((p, idx) => {
                  const st = state.playerStats[p.id];
                  const score = st?.score ?? 0;
                  const isSelected = p.id === state.selectedPlayerId && state.phase !== 'idle';
                  const isHostRow = p.id === effectiveHostId;
                  return (
                    <div
                      key={p.id}
                      className={`px-4 py-2.5 flex items-center justify-between gap-2.5 ${
                        isSelected ? 'bg-rose-500/[0.1] border-l-2 border-rose-400' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 text-[11px] font-mono text-zinc-500 tabular-nums text-center shrink-0">
                          {idx + 1}
                        </span>
                        <Avatar
                          avatarId={p.avatarId}
                          username={p.username}
                          size="xs"
                          status={p.connected ? 'online' : 'offline'}
                          showStatusDot
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate flex items-center gap-1">
                            {(isHostRow || (idx === 0 && score > 0)) && (
                              <Crown
                                className={`w-3 h-3 shrink-0 ${
                                  isHostRow ? 'text-[#f4b942]' : 'text-emerald-400'
                                }`}
                              />
                            )}
                            <span className="truncate">{p.username}</span>
                          </p>
                          <p className="text-[10.5px] font-mono text-zinc-400">
                            {!p.connected
                              ? 'Reconnecting...'
                              : isSelected
                                ? 'Current turn'
                                : `Skip: ${st?.skipsLeft ?? state.maxSkipsPerPlayer}`}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg font-mono text-xs font-bold tabular-nums shrink-0 ${
                          score > 0
                            ? 'bg-emerald-500/12 text-emerald-300'
                            : score < 0
                              ? 'bg-rose-500/14 text-rose-300'
                              : 'bg-white/[0.05] text-zinc-300'
                        }`}
                      >
                        {score > 0 ? `+${score}` : score}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Add Custom Question Modal */}
      {showAddPrompt && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm overflow-y-auto overscroll-contain"
          onClick={() => setShowAddPrompt(false)}
        >
          <div className="min-h-full flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-auto sm:my-auto w-full max-w-md max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-t-3xl sm:rounded-3xl mv-panel p-5 sm:p-6 pb-safe animate-pop-in"
            >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-white">Add Custom Prompt</h3>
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
                    className={`h-9 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      newType === t
                        ? t === 'dare'
                          ? 'bg-rose-500 text-white'
                          : 'bg-[#6366f1] text-white'
                        : 'text-zinc-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {TOD_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setNewCat(c.id as TodCategory)}
                    className={`h-9 rounded-lg text-xs font-semibold cursor-pointer ${
                      newCat === c.id
                        ? 'bg-[#f4b942] text-[#090a0e]'
                        : 'bg-[#0b0d13] border border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                maxLength={180}
                required
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="প্রশ্ন বা Dare লিখুন..."
                className="w-full p-3.5 rounded-xl bg-[#0b0d13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] resize-none"
              />
              <button type="submit" className="w-full h-11 rounded-xl mv-btn-primary text-sm font-bold cursor-pointer">
                Add to Room Deck
              </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
