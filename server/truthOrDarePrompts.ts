import type { TodCategory, TodChoice } from '../src/shared/types.ts';

export interface TodPromptSeed {
  id: string;
  type: TodChoice;
  category: TodCategory;
  text: string;
}

export const TOD_PROMPT_BANK: TodPromptSeed[] = [
  // ================= FRIENDS - Truth =================
  { id: 't_fri_1', type: 'truth', category: 'friends', text: 'এই গ্রুপে কার উপর সবচেয়ে বেশি ভরসা করো এবং কেন?' },
  { id: 't_fri_2', type: 'truth', category: 'friends', text: 'বন্ধুদের সাথে সবচেয়ে মজার বা পাগলাটে স্মৃতি কোনটা?' },
  { id: 't_fri_3', type: 'truth', category: 'friends', text: 'এই রুমে কে সবচেয়ে বেশি দেরি করে আসে কিন্তু তবুও সবার প্রিয়?' },
  { id: 't_fri_4', type: 'truth', category: 'friends', text: 'কোন বন্ধুর কাছ থেকে কখনো কোনো সিক্রেট লুকিয়েছ?' },
  { id: 't_fri_5', type: 'truth', category: 'friends', text: 'আমরা সবাই মিলে একটা ব্যবসায় নামলে কে সিইও হবে আর কে সব গুবলেট করবে?' },
  { id: 't_fri_6', type: 'truth', category: 'friends', text: 'বন্ধুদের কোন কথাটা মনে হলে এখনো হাসি পায়?' },
  { id: 't_fri_7', type: 'truth', category: 'friends', text: 'যদি হঠাৎ একটা দ্বীপে আটকে পড়ো, এই গ্রুপ থেকে কাকে সাথে নেবে?' },
  { id: 't_fri_8', type: 'truth', category: 'friends', text: 'তোমার সবচেয়ে লজ্জার মেসেজ বা ভুল কল কোনটা ছিল?' },
  { id: 't_fri_9', type: 'truth', category: 'friends', text: 'বন্ধুদের মধ্যে কার স্টাইল বা স্বভাব তোমার দারুণ লাগে?' },
  { id: 't_fri_10', type: 'truth', category: 'friends', text: 'রেস্টুরেন্টে বিল দেওয়ার সময় তুমি সত্যিই কী ভাবো?' },

  // ================= FRIENDS - Dare =================
  { id: 'd_fri_1', type: 'dare', category: 'friends', text: 'গ্রুপের একজন বন্ধুর জন্য দারুণ একটা প্রশংসামূলক ভয়েস মেসেজ বা লাইন পাঠাও।' },
  { id: 'd_fri_2', type: 'dare', category: 'friends', text: 'তোমার পাশে বা সামনের যেকোনো মজার জিনিসের ছবি তুলে পাঠাও!' },
  { id: 'd_fri_3', type: 'dare', category: 'friends', text: 'এই গ্রুপের সবার জন্য আলাদা একটা সুপারহিরো নিকনেম দিয়ে চ্যাটে লেখো বা ভয়েস পাঠাও।' },
  { id: 'd_fri_4', type: 'dare', category: 'friends', text: 'নিজের প্রিয় গানের ২ লাইন গেয়ে ভয়েস নোট পাঠাও।' },
  { id: 'd_fri_5', type: 'dare', category: 'friends', text: 'একটা মজার পোজে হাত বা থাম্বস-আপের ছবি তুলে পাঠাও।' },
  { id: 'd_fri_6', type: 'dare', category: 'friends', text: 'ভয়েস নোটে বলো — কেন তুমি এই গ্রুপের সবচেয়ে সেরা প্লেয়ার!' },
  { id: 'd_fri_7', type: 'dare', category: 'friends', text: 'একটা মজার জিভ-জড়ানো (tongue twister) কথা দ্রুত ৩ বার বলে ভয়েস পাঠাও।' },
  { id: 'd_fri_8', type: 'dare', category: 'friends', text: 'তোমার চা/কফি/পানির গ্লাস বা মগের একটা স্টাইলিশ ছবি তুলে পাঠাও।' },
  { id: 'd_fri_9', type: 'dare', category: 'friends', text: 'এখন যে বন্ধু সবার উপরে স্কোর করেছে, তার নামে একটি মজার টিভি নিউজ রিপোর্ট বলে ভয়েস পাঠাও।' },
  { id: 'd_fri_10', type: 'dare', category: 'friends', text: 'দুই হাত তুলে ১০ সেকেন্ড স্ট্যাচু হয়ে থাকো, তারপর Done চাপো বা ছবি পাঠাও।' },

  // ================= FAMILY - Truth =================
  { id: 't_fam_1', type: 'truth', category: 'family', text: 'ছোটবেলায় বাসায় করা সবচেয়ে মজার দুষ্টুমি কী ছিল?' },
  { id: 't_fam_2', type: 'truth', category: 'family', text: 'বাসায় কার রান্না তোমার সবচেয়ে প্রিয়?' },
  { id: 't_fam_3', type: 'truth', category: 'family', text: 'কোন খাবারের নাম শুনলেই তুমি সব কাজ ফেলে দৌড়াও?' },
  { id: 't_fam_4', type: 'truth', category: 'family', text: 'পরিবারের সাথে কাটানো সবচেয়ে সুন্দর একটা দিন কোনটা?' },
  { id: 't_fam_5', type: 'truth', category: 'family', text: 'ছোটবেলায় কোন কার্টুন বা টিভি শো না দেখলে ভাত খেতে না?' },
  { id: 't_fam_6', type: 'truth', category: 'family', text: 'বাসার মধ্যে সবচেয়ে বেশি বকা খেয়েছ কোন কাজের জন্য?' },
  { id: 't_fam_7', type: 'truth', category: 'family', text: 'পরিবারের কোন সদস্য সবচেয়ে বেশি হাসাতে পারে?' },
  { id: 't_fam_8', type: 'truth', category: 'family', text: 'সবচেয়ে প্রিয় পারিবারিক উৎসব বা ছুটির দিন কোনটা?' },
  { id: 't_fam_9', type: 'truth', category: 'family', text: 'তোমার কোন একটা গোপন প্রতিভা আছে যেটা অনেকেই জানে না?' },
  { id: 't_fam_10', type: 'truth', category: 'family', text: 'আগামী ১ বছরে কোন একটা ভালো অভ্যাস তুমি গড়ে তুলতে চাও?' },

  // ================= FAMILY - Dare =================
  { id: 'd_fam_1', type: 'dare', category: 'family', text: 'তোমার রুমের সবচেয়ে পরিষ্কার কোণাটার ছবি তুলে পাঠাও!' },
  { id: 'd_fam_2', type: 'dare', category: 'family', text: 'ছোটবেলার মতো মিষ্টি গলায় "আমার খুব ক্ষুধা লেগেছে" বলে ভয়েস পাঠাও।' },
  { id: 'd_fam_3', type: 'dare', category: 'family', text: 'তোমার প্রিয় খাবার বা স্ন্যাকস হাতে থাকলে সেটার ছবি তুলে পাঠাও (না থাকলে Done চাপো)।' },
  { id: 'd_fam_4', type: 'dare', category: 'family', text: 'পরিবারের যেকোনো একজনকে ধন্যবাদ জানিয়ে সুন্দর একটা ভয়েস লাইন পাঠাও।' },
  { id: 'd_fam_5', type: 'dare', category: 'family', text: 'এক গ্লাস পানি খেয়ে একটা ফিটনেস রিভিউ দিয়ে Done চাপো বা ভয়েস পাঠাও।' },
  { id: 'd_fam_6', type: 'dare', category: 'family', text: 'দাঁড়িয়ে ১০ বার হালকা স্ট্রেচ বা জাম্পিং জ্যাক করো, তারপর Done চাপো।' },
  { id: 'd_fam_7', type: 'dare', category: 'family', text: 'একটি সুন্দর প্রবচন বা ছড়া নাটকীয় গলায় বলে ভয়েস পাঠাও।' },
  { id: 'd_fam_8', type: 'dare', category: 'family', text: 'তোমার হাতের কাছে থাকা যেকোনো ৩টি রঙিন জিনিস একসাথে সাজিয়ে ছবি পাঠাও।' },
  { id: 'd_fam_9', type: 'dare', category: 'family', text: 'তোমার পছন্দের একটি ছবির বা বইয়ের মলাটের ছবি তুলে পাঠাও।' },
  { id: 'd_fam_10', type: 'dare', category: 'family', text: 'জানালা দিয়ে বাইরের আকাশ বা দৃশ্যের একটি ছবি তুলে পাঠাও।' },

  // ================= FUNNY - Truth =================
  { id: 't_fun_1', type: 'truth', category: 'funny', text: 'একটা অদ্ভুত অভ্যাস বলো যেটা একা থাকলে তুমি মাঝে মাঝেই করো!' },
  { id: 't_fun_2', type: 'truth', category: 'funny', text: 'কোন খাবার দুটো মিশিয়ে খেলে সবাই পাগল বলবে, কিন্তু তোমার পছন্দ?' },
  { id: 't_fun_3', type: 'truth', category: 'funny', text: 'সকালে অ্যালার্ম বন্ধ করে সর্বোচ্চ কত ঘণ্টা বেশি ঘুমিয়েছ?' },
  { id: 't_fun_4', type: 'truth', category: 'funny', text: 'ফোন হাতে নিয়ে ফোনই খুঁজেছ — এমন ঘটনা কয়বার ঘটেছে?' },
  { id: 't_fun_5', type: 'truth', category: 'funny', text: 'তোমার দেখা সবচেয়ে হাস্যকর স্বপ্ন কোনটা?' },
  { id: 't_fun_6', type: 'truth', category: 'funny', text: 'কোন কার্টুন চরিত্রের সাথে তোমার স্বভাব হুবহু মিলে যায়?' },
  { id: 't_fun_7', type: 'truth', category: 'funny', text: 'অটোকরেক্টের কারণে কোনো হাস্যকর ভুল মেসেজ পাঠিয়েছিলে?' },
  { id: 't_fun_8', type: 'truth', category: 'funny', text: 'রাস্তায় হাঁটতে গিয়ে নিজেই নিজেকে নিয়ে হেসেছ এমন ঘটনা বলো!' },
  { id: 't_fun_9', type: 'truth', category: 'funny', text: 'একটা ফালতু মুভি বা নাটক বলো যেটা তুমি লুকিয়ে পুরোটা দেখেছ।' },
  { id: 't_fun_10', type: 'truth', category: 'funny', text: 'চশমা, চাবি বা মোবাইল — সবচেয়ে অদ্ভুত কোন জায়গায় খুঁজে পেয়েছ?' },

  // ================= FUNNY - Dare =================
  { id: 'd_fun_1', type: 'dare', category: 'funny', text: 'একজন ভিলেনের মতো গম্ভীর ও হাস্যকর হাসি দিয়ে ভয়েস নোট পাঠাও!' },
  { id: 'd_fun_2', type: 'dare', category: 'funny', text: 'তোমার ফোনের চার্জারকে ধন্যবাদ জানিয়ে অস্কার স্পিচ দাও (ভয়েস বা চ্যাটে)।' },
  { id: 'd_fun_3', type: 'dare', category: 'funny', text: 'একটা চামচ, বালিশ বা কলমের মজার টিভি বিজ্ঞাপন করে ভয়েস পাঠাও।' },
  { id: 'd_fun_4', type: 'dare', category: 'funny', text: 'যেকোনো একটি প্রাণীর (বিড়াল/মোরগ/ব্যাঙ) নকল আওয়াজ করে ভয়েস পাঠাও।' },
  { id: 'd_fun_5', type: 'dare', category: 'funny', text: 'একটি সাদা কাগজে চোখ বন্ধ করে একটা মুখ আঁকো আর ছবি তুলে পাঠাও!' },
  { id: 'd_fun_6', type: 'dare', category: 'funny', text: 'তোমার সবচেয়ে মজার একটি "অবস্থা" দেখিয়ে শুধুমাত্র জুতা/মোজা বা হাতের ছবি পাঠাও।' },
  { id: 'd_fun_7', type: 'dare', category: 'funny', text: 'স্লো-মোশনে সিনেমার নায়কের মতো ৩ সেকেন্ড হেঁটে আসো, তারপর Done চাপো।' },
  { id: 'd_fun_8', type: 'dare', category: 'funny', text: 'রোবটের গলায় কথা বলে সবাইকে "শুভ রাত্রি" বা "হ্যালো" জানিয়ে ভয়েস পাঠাও।' },
  { id: 'd_fun_9', type: 'dare', category: 'funny', text: 'নিজের নাম উল্টো করে বানান করে ভয়েস নোটে শোনাও।' },
  { id: 'd_fun_10', type: 'dare', category: 'funny', text: 'ফানি ক্যাপশনসহ রুমের সবচেয়ে অদ্ভুত জিনিসের ছবি তুলে পাঠাও!' },
];
