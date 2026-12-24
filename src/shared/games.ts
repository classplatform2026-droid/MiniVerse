import type { AchievementDef, GameMeta } from './types';

export const GAME_REGISTRY: GameMeta[] = [
  {
    id: 'quiz-battle',
    name: 'Quiz Battle',
    tagline: 'Head-to-head rapid trivia · 7 rounds',
    players: '1v1 Live',
    avgDuration: '90 sec',
    accent: 'indigo',
    maxPlayers: 2,
    modes: [{ id: 'standard', label: '7 Questions' }],
  },
  {
    id: 'rps',
    name: 'Rock Paper Scissors',
    tagline: 'Simultaneous secret reveal duel',
    players: '1v1 Live',
    avgDuration: '60 sec',
    accent: 'amber',
    maxPlayers: 2,
    modes: [
      { id: 'bo3', label: 'Best of 3', bestOf: 3 },
      { id: 'bo5', label: 'Best of 5', bestOf: 5 },
    ],
  },
  {
    id: 'truth-or-dare',
    name: 'Truth or Dare',
    tagline: 'Spin wheel party mode · 2–8 players',
    players: '2–8 Live',
    avgDuration: '5–8 min',
    accent: 'rose',
    maxPlayers: 8,
    modes: [{ id: 'party', label: 'Spin Wheel' }],
  },
];

export const TOD_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'funny', label: 'Funny' },
  { id: 'friendship', label: 'Friendship' },
  { id: 'challenge', label: 'Challenge' },
  { id: 'personal', label: 'Personal' },
  { id: 'extreme', label: 'Extreme' },
] as const;

export const TOD_REACTIONS = ['😂', '🔥', '👏', '😱', '❤️', '💀'] as const;

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first match in MiniVerse',
    icon: 'trophy',
    xpReward: 75,
  },
  {
    id: 'quiz_victor',
    title: 'Mind Sharp',
    description: 'Win 3 Quiz Battle matches',
    icon: 'zap',
    xpReward: 120,
  },
  {
    id: 'rps_master',
    title: 'Outplayed',
    description: 'Win 3 Rock Paper Scissors duels',
    icon: 'shield',
    xpReward: 120,
  },
  {
    id: 'streak_3',
    title: 'Hot Streak',
    description: 'Reach a 3-match win streak',
    icon: 'flame',
    xpReward: 150,
  },
  {
    id: 'matches_10',
    title: 'Regular Competitor',
    description: 'Complete 10 total matches',
    icon: 'target',
    xpReward: 160,
  },
  {
    id: 'level_5',
    title: 'Rising Contender',
    description: 'Reach Player Level 5',
    icon: 'star',
    xpReward: 200,
  },
  {
    id: 'social_friend',
    title: 'Connected',
    description: 'Add your first friend',
    icon: 'users',
    xpReward: 80,
  },
  {
    id: 'daily_3',
    title: 'Dedicated',
    description: 'Claim 3 consecutive daily rewards',
    icon: 'calendar',
    xpReward: 100,
  },
];

export const DAILY_REWARD_SCHEDULE = [
  { day: 1, xp: 50 },
  { day: 2, xp: 75 },
  { day: 3, xp: 100 },
  { day: 4, xp: 130 },
  { day: 5, xp: 160 },
  { day: 6, xp: 200 },
  { day: 7, xp: 300 },
];

export const LEVEL_BASE_XP = 200;

export function computeLevelFromXp(totalXp: number) {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  let needed = LEVEL_BASE_XP;
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = LEVEL_BASE_XP + (level - 1) * 75;
  }
  return {
    level,
    xpCurrentLevel: remaining,
    xpForNextLevel: needed,
  };
}
