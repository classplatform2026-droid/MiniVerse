import type { TodCategory, TodChoice } from '../src/shared/types.ts';

export interface TodPromptSeed {
  id: string;
  type: TodChoice;
  category: Exclude<TodCategory, 'all'>;
  text: string;
}

export const TOD_PROMPT_BANK: TodPromptSeed[] = [
  // FUNNY - Truth
  { id: 't_fun_1', type: 'truth', category: 'funny', text: 'What is the funniest misunderstanding you have ever been part of?' },
  { id: 't_fun_2', type: 'truth', category: 'funny', text: 'If you could only eat one weird food combination for a week, what would it be?' },
  { id: 't_fun_3', type: 'truth', category: 'funny', text: 'What is the most embarrassing autocorrect text you accidentally sent?' },
  { id: 't_fun_4', type: 'truth', category: 'funny', text: 'Which cartoon or movie character do you secretly relate to the most?' },
  { id: 't_fun_5', type: 'truth', category: 'funny', text: 'What is a silly habit you still have when nobody is watching?' },
  { id: 't_fun_6', type: 'truth', category: 'funny', text: 'What is the worst haircut or outfit phase you ever went through?' },

  // FUNNY - Dare
  { id: 'd_fun_1', type: 'dare', category: 'funny', text: 'Speak in a dramatic movie trailer voice until your next turn.' },
  { id: 'd_fun_2', type: 'dare', category: 'funny', text: 'Send a funny one-word reply using only emojis in chat for this round.' },
  { id: 'd_fun_3', type: 'dare', category: 'funny', text: 'Invent a brand-new catchy slogan for a boring household item like a spoon.' },
  { id: 'd_fun_4', type: 'dare', category: 'funny', text: 'Imitate a famous cartoon laugh or animal sound right now.' },
  { id: 'd_fun_5', type: 'dare', category: 'funny', text: 'Give an Oscar acceptance speech thanking your phone charger.' },
  { id: 'd_fun_6', type: 'dare', category: 'funny', text: 'Tell the group your best (or worst) dad joke with total confidence.' },

  // FRIENDSHIP - Truth
  { id: 't_fri_1', type: 'truth', category: 'friendship', text: 'What quality do you appreciate most in a close friend?' },
  { id: 't_fri_2', type: 'truth', category: 'friendship', text: 'Who in this group would you pick first to survive a deserted island?' },
  { id: 't_fri_3', type: 'truth', category: 'friendship', text: 'What is one unforgettable memory you have with a friend?' },
  { id: 't_fri_4', type: 'truth', category: 'friendship', text: 'Who is most likely to arrive 30 minutes late and still bring snacks?' },
  { id: 't_fri_5', type: 'truth', category: 'friendship', text: 'What is the nicest unexpected thing a friend has ever done for you?' },
  { id: 't_fri_6', type: 'truth', category: 'friendship', text: 'If your friend group started a band, what would the band name be?' },

  // FRIENDSHIP - Dare
  { id: 'd_fri_1', type: 'dare', category: 'friendship', text: 'Give a genuine compliment to the player sitting above you in the list.' },
  { id: 'd_fri_2', type: 'dare', category: 'friendship', text: 'Give every player in the room a cool superhero nickname.' },
  { id: 'd_fri_3', type: 'dare', category: 'friendship', text: 'Send a quick appreciative message to a friend outside this game.' },
  { id: 'd_fri_4', type: 'dare', category: 'friendship', text: 'Describe your dream group trip destination and convince everyone to join.' },
  { id: 'd_fri_5', type: 'dare', category: 'friendship', text: 'Say one thing you admire about the player who spun the wheel before you.' },
  { id: 'd_fri_6', type: 'dare', category: 'friendship', text: 'Pick two players and cast them in a buddy-comedy movie plot.' },

  // CHALLENGE - Truth
  { id: 't_cha_1', type: 'truth', category: 'challenge', text: 'What is a skill you have always wanted to master but never started?' },
  { id: 't_cha_2', type: 'truth', category: 'challenge', text: 'What is the hardest goal you pushed yourself to finish recently?' },
  { id: 't_cha_3', type: 'truth', category: 'challenge', text: 'What is a popular opinion you strongly disagree with?' },
  { id: 't_cha_4', type: 'truth', category: 'challenge', text: 'If you had to give up your phone or music for a full week, which stays?' },
  { id: 't_cha_5', type: 'truth', category: 'challenge', text: 'What is the biggest risk you took that paid off?' },
  { id: 't_cha_6', type: 'truth', category: 'challenge', text: 'What is one rule you think every school or workplace should add?' },

  // CHALLENGE - Dare
  { id: 'd_cha_1', type: 'dare', category: 'challenge', text: 'Do 12 quick jumping jacks or desk stretches before clicking Complete.' },
  { id: 'd_cha_2', type: 'dare', category: 'challenge', text: 'Name 5 countries that start with the letter S in under 10 seconds.' },
  { id: 'd_cha_3', type: 'dare', category: 'challenge', text: 'Recite the alphabet backwards from Z to M without checking.' },
  { id: 'd_cha_4', type: 'dare', category: 'challenge', text: 'Balance a book or pillow on your head for 15 seconds straight.' },
  { id: 'd_cha_5', type: 'dare', category: 'challenge', text: 'Say a tongue twister three times fast without tripping over a word.' },
  { id: 'd_cha_6', type: 'dare', category: 'challenge', text: 'Spell your full username backwards out loud.' },

  // PERSONAL - Truth
  { id: 't_per_1', type: 'truth', category: 'personal', text: 'What song instantly boosts your mood no matter what kind of day you had?' },
  { id: 't_per_2', type: 'truth', category: 'personal', text: 'What is a small daily moment that makes you genuinely happy?' },
  { id: 't_per_3', type: 'truth', category: 'personal', text: 'What is one lesson you learned the hard way that changed you?' },
  { id: 't_per_4', type: 'truth', category: 'personal', text: 'What country or city is at the very top of your travel bucket list?' },
  { id: 't_per_5', type: 'truth', category: 'personal', text: 'What is a dream you hope to achieve within the next three years?' },
  { id: 't_per_6', type: 'truth', category: 'personal', text: 'Who is someone in your life who inspires you the most?' },

  // PERSONAL - Dare
  { id: 'd_per_1', type: 'dare', category: 'personal', text: 'Share the most recent photo description or song you saved on your phone.' },
  { id: 'd_per_2', type: 'dare', category: 'personal', text: 'Name three things you are genuinely grateful for right now.' },
  { id: 'd_per_3', type: 'dare', category: 'personal', text: 'Share a piece of advice you would give your younger self.' },
  { id: 'd_per_4', type: 'dare', category: 'personal', text: 'Describe your ideal calm weekend morning in three sentences.' },
  { id: 'd_per_5', type: 'dare', category: 'personal', text: 'Reveal a hidden talent or hobby most people here do not know about.' },
  { id: 'd_per_6', type: 'dare', category: 'personal', text: 'Pick a movie that changed how you think and pitch it in one line.' },

  // EXTREME (Safe, bold & appropriate) - Truth
  { id: 't_ext_1', type: 'truth', category: 'extreme', text: 'What is the boldest thing you have ever volunteered to do in front of a crowd?' },
  { id: 't_ext_2', type: 'truth', category: 'extreme', text: 'If you had to live without social media for 90 days, what would break you first?' },
  { id: 't_ext_3', type: 'truth', category: 'extreme', text: 'What is the wildest harmless prank you ever witnessed or pulled off?' },
  { id: 't_ext_4', type: 'truth', category: 'extreme', text: 'What is a hot take about gaming or movies that always starts a debate?' },
  { id: 't_ext_5', type: 'truth', category: 'extreme', text: 'Would you sky-dive tomorrow for free if a friend jumped right after you?' },
  { id: 't_ext_6', type: 'truth', category: 'extreme', text: 'What is the longest streak you ever stayed awake for, and why?' },

  // EXTREME (Safe, bold & appropriate) - Dare
  { id: 'd_ext_1', type: 'dare', category: 'extreme', text: 'Hold a confident plank or wall-sit for 30 seconds right now.' },
  { id: 'd_ext_2', type: 'dare', category: 'extreme', text: 'Freestyle a 4-line hype rap about the player currently in 1st place.' },
  { id: 'd_ext_3', type: 'dare', category: 'extreme', text: 'Sing the chorus of your favorite song loudly with zero hesitation.' },
  { id: 'd_ext_4', type: 'dare', category: 'extreme', text: 'Let the group choose a bold avatar change for you until next match.' },
  { id: 'd_ext_5', type: 'dare', category: 'extreme', text: 'Talk like a sports commentator narrating every move in this game for 2 turns.' },
  { id: 'd_ext_6', type: 'dare', category: 'extreme', text: 'Do your best slow-motion action-hero entrance across the room.' },
];
