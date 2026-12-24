import React, { useState } from 'react';
import { ArrowRight, Loader2, ShieldCheck, Swords, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AVATAR_OPTIONS, HERO_ARENA_IMAGE } from '../lib/assets';
import { Avatar } from './Avatar';
import { BrandMark } from './Shell';

export function AuthScreen({ onClose }: { onClose?: () => void }) {
  const { login, signup, playAsGuest } = useApp();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [avatarId, setAvatarId] = useState('owl');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else {
        await signup({ email, username, password, avatarId });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setLoading(true);
    try {
      await playAsGuest(username.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090d] text-zinc-100 flex flex-col lg:flex-row">
      {/* Left Architectural Hero Showcase */}
      <div className="relative lg:w-[54%] min-h-[230px] sm:min-h-[290px] lg:min-h-screen flex flex-col justify-between overflow-hidden bg-[#0c0e14] border-b lg:border-b-0 lg:border-r border-white/[0.06]">
        <img
          src={HERO_ARENA_IMAGE}
          alt="MiniVerse Arena"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090d] via-[#08090d]/48 to-[#08090d]/35 lg:bg-gradient-to-r lg:from-[#08090d]/25 lg:via-[#08090d]/30 lg:to-[#08090d]" />

        <div className="relative z-10 p-5 sm:p-8 lg:p-14 flex items-center gap-3">
          <BrandMark className="w-7 h-7 sm:w-8 sm:h-8" />
          <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
            MiniVerse
          </span>
        </div>

        <div className="relative z-10 p-5 sm:p-8 lg:p-14 max-w-xl">
          <h1 className="font-display text-[28px] sm:text-5xl lg:text-[54px] font-bold text-white leading-[1.06] tracking-tight">
            Competitive multiplayer, built for speed.
          </h1>
          <p className="mt-3 sm:mt-4 text-xs sm:text-[15px] text-zinc-300/90 leading-relaxed max-w-md">
            Drop into live Quiz Battle, Rock Paper Scissors, and 2–8 player Truth or Dare rooms with friends worldwide.
          </p>

          <div className="mt-5 sm:mt-8 pt-4 sm:pt-6 border-t border-white/12 grid grid-cols-3 gap-3 sm:gap-6 text-[11px] sm:text-xs text-zinc-200">
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Swords className="w-3.5 h-3.5 text-[#f4b942] shrink-0" />
                <span className="truncate">Live Matches</span>
              </div>
              <p className="text-zinc-400 mt-0.5 hidden sm:block">Instant matchmaking</p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Users className="w-3.5 h-3.5 text-[#818cf8] shrink-0" />
                <span className="truncate">Private Rooms</span>
              </div>
              <p className="text-zinc-400 mt-0.5 hidden sm:block">6-char share codes</p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Fair Play</span>
              </div>
              <p className="text-zinc-400 mt-0.5 hidden sm:block">Server-validated</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="flex-1 flex items-center justify-center px-4 py-7 sm:p-10 lg:p-14 relative">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to game"
            className="absolute top-4 right-4 sm:top-6 sm:right-6 h-10 px-3.5 rounded-xl mv-btn-secondary text-xs font-semibold flex items-center gap-1.5 cursor-pointer z-20"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Back to Game</span>
          </button>
        )}
        <div className="w-full max-w-[420px] animate-fade-in-up">
          <div className="mb-7">
            <h2 className="font-display text-[26px] font-bold text-white tracking-tight">
              {mode === 'login' ? 'Sign in to MiniVerse' : 'Create your player'}
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400">
              {mode === 'login'
                ? 'Continue your rank, streaks, and friends list.'
                : 'Claim a unique username and Player ID.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0f1117] border border-white/[0.08] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`h-10 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#1b1f2c] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`h-10 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#1b1f2c] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Email, username, or Player ID
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com or MV-4829"
                  autoComplete="username"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0f1117] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] focus:ring-2 focus:ring-[#f4b942]/15 transition-all"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">Username</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={18}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ShadowApex"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0f1117] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] focus:ring-2 focus:ring-[#f4b942]/15 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0f1117] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] focus:ring-2 focus:ring-[#f4b942]/15 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-2">
                    Avatar ({AVATAR_OPTIONS.length})
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {AVATAR_OPTIONS.map((av) => (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setAvatarId(av.id)}
                        className={`p-1.5 rounded-xl border transition-all flex flex-col items-center gap-1 cursor-pointer ${
                          avatarId === av.id
                            ? 'border-[#f4b942] bg-[#f4b942]/12 shadow-[0_8px_18px_-10px_rgba(244,185,66,0.5)]'
                            : 'border-white/[0.08] bg-[#0f1117] hover:border-white/20'
                        }`}
                        title={av.label}
                      >
                        <Avatar avatarId={av.id} username={av.label} size="fill" />
                        <span
                          className={`text-[10px] font-medium truncate max-w-full ${
                            avatarId === av.id ? 'text-[#f4b942]' : 'text-zinc-500'
                          }`}
                        >
                          {av.label.split(' ').slice(-1)[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full h-11 px-3.5 rounded-xl bg-[#0f1117] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f4b942] focus:ring-2 focus:ring-[#f4b942]/15 transition-all"
              />
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl mv-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-3">
            <div className="flex-1 h-px bg-white/[0.07]" />
            <span className="text-[11px] text-zinc-500 font-medium">or</span>
            <div className="flex-1 h-px bg-white/[0.07]" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onClose ?? handleGuest}
            className="mt-4 w-full h-11 rounded-xl mv-btn-secondary font-medium text-sm cursor-pointer"
          >
            {onClose ? 'Continue without login' : 'Quick Play as Guest'}
          </button>
          <p className="mt-3 text-center text-[11.5px] text-zinc-500">
            Login is optional. Device progress is saved automatically.
          </p>
        </div>
      </div>
    </div>
  );
}
