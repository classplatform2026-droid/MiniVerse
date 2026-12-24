const SOUND_PREF_KEY = 'miniverse_sound_enabled';

let soundEnabled = true;
try {
  const saved = window.localStorage.getItem(SOUND_PREF_KEY);
  if (saved === 'false') soundEnabled = false;
} catch {
  soundEnabled = true;
}

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (!soundEnabled) return null;
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(next: boolean) {
  soundEnabled = next;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, String(next));
  } catch {
    // ignore
  }
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.06, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  tap: () => playTone(520, 0.07, 'triangle', 0.045),
  lockIn: () => {
    playTone(440, 0.08, 'triangle', 0.05);
    playTone(660, 0.1, 'triangle', 0.05, 0.06);
  },
  correct: () => {
    playTone(587, 0.12, 'sine', 0.065);
    playTone(880, 0.2, 'sine', 0.065, 0.08);
  },
  wrong: () => {
    playTone(210, 0.18, 'sawtooth', 0.035);
    playTone(160, 0.22, 'sawtooth', 0.03, 0.1);
  },
  win: () => {
    playTone(523.25, 0.14, 'triangle', 0.06);
    playTone(659.25, 0.14, 'triangle', 0.06, 0.09);
    playTone(783.99, 0.18, 'triangle', 0.06, 0.18);
    playTone(1046.5, 0.34, 'sine', 0.07, 0.28);
  },
  lose: () => {
    playTone(392, 0.18, 'triangle', 0.05);
    playTone(311, 0.22, 'triangle', 0.05, 0.12);
    playTone(246, 0.3, 'triangle', 0.045, 0.25);
  },
  invite: () => {
    playTone(698, 0.1, 'sine', 0.05);
    playTone(932, 0.18, 'sine', 0.05, 0.09);
  },
};
