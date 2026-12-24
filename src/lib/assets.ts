import type { GameId } from '../shared/types';

export const HERO_ARENA_IMAGE = '/src/assets/images/hero_miniverse_arena_1798088687126.jpg';

export const GAME_IMAGES: Record<GameId, string> = {
  'quiz-battle': '/src/assets/images/game_quiz_battle_1798088687423.jpg',
  rps: '/src/assets/images/game_rps_duel_1798088688495.jpg',
  'truth-or-dare': '/src/assets/images/game_truth_or_dare_1798089592737.jpg',
};

export interface AvatarOption {
  id: string;
  label: string;
  image?: string;
  accent: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'owl', label: 'Vortex Owl', image: '/src/assets/images/avatar_vortex_1798088687393.jpg', accent: '#6366F1' },
  { id: 'phoenix', label: 'Ember Crest', image: '/src/assets/images/avatar_ember_1798088687157.jpg', accent: '#F5B73B' },
  { id: 'wolf', label: 'Prism Wolf', image: '/src/assets/images/avatar_prism_1798088687176.jpg', accent: '#10B981' },
  { id: 'hex', label: 'Viper Crest', image: '/src/assets/images/avatar_viper_crest_1798089945349.jpg', accent: '#F43F5E' },
  { id: 'crown', label: 'Apex Lion', image: '/src/assets/images/avatar_apex_lion_1798089943993.jpg', accent: '#F5B73B' },
  { id: 'prism', label: 'Cyber Falcon', image: '/src/assets/images/avatar_cyber_falcon_1798089942698.jpg', accent: '#38BDF8' },
  { id: 'dragon', label: 'Obsidian Dragon', image: '/src/assets/images/avatar_obsidian_dragon_1798089945062.jpg', accent: '#F97316' },
  { id: 'panther', label: 'Shadow Panther', image: '/src/assets/images/avatar_shadow_panther_1798089945333.jpg', accent: '#A855F7' },
  { id: 'fox', label: 'Aether Fox', image: '/src/assets/images/avatar_aether_fox_1798089945819.jpg', accent: '#FB7185' },
];

export function getAvatarOption(id: string): AvatarOption {
  return AVATAR_OPTIONS.find((a) => a.id === id) ?? AVATAR_OPTIONS[0];
}
