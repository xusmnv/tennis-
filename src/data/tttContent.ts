import type { BotDifficulty } from "../utils/gameHelpers";

export type ArenaId = "club" | "national" | "finals" | "glass";
export type MiniGameId = "none" | "accuracy" | "skittles" | "half_table";
export type ControlScheme = "swipe" | "classic";

export interface BatStats {
  speed: number; // 0.72 .. 1.18
  spin: number; // 0.68 .. 1.24
  control: number; // 0.80 .. 1.20
}

export interface BatDefinition {
  id: string;
  name: string;
  subtitle: string;
  cost: number;
  bladeColor: number;
  rubberColor: number;
  ringColor: number;
  statsDisplay: {
    speed: number; // 1..100
    spin: number;
    control: number;
  };
  stats: BatStats;
}

export const BATS: BatDefinition[] = [
  {
    id: "lost_and_found",
    name: "Lost & Found",
    subtitle: "Eski klub raketkasi • Challenge (Video 2!)",
    cost: 0,
    bladeColor: 0x92623a,
    rubberColor: 0x64748b,
    ringColor: 0x94a3b8,
    statsDisplay: { speed: 34, spin: 32, control: 45 },
    stats: { speed: 0.78, spin: 0.72, control: 0.85 },
  },
  {
    id: "club_classic",
    name: "Club Classic",
    subtitle: "Muvozanatli boshlang'ich raketka",
    cost: 0,
    bladeColor: 0xd97706,
    rubberColor: 0x0284c7,
    ringColor: 0x38bdf8,
    statsDisplay: { speed: 60, spin: 58, control: 72 },
    stats: { speed: 0.94, spin: 0.92, control: 1.0 },
  },
  {
    id: "spin_doctor",
    name: "Spin Doctor",
    subtitle: "Kuchli topspin va egri sidespin uchun",
    cost: 220,
    bladeColor: 0x6366f1,
    rubberColor: 0x9333ea,
    ringColor: 0xc084fc,
    statsDisplay: { speed: 70, spin: 90, control: 76 },
    stats: { speed: 1.0, spin: 1.12, control: 1.04 },
  },
  {
    id: "carbon_velocity",
    name: "Carbon Velocity",
    subtitle: "Karbon qatlamli tezkor smash raketkasi",
    cost: 420,
    bladeColor: 0x0f172a,
    rubberColor: 0x10b981,
    ringColor: 0x34d399,
    statsDisplay: { speed: 88, spin: 78, control: 74 },
    stats: { speed: 1.11, spin: 1.04, control: 1.02 },
  },
  {
    id: "dragon_flame",
    name: "Dragon Flame",
    subtitle: "Milliy liga chempionlari tanlovi",
    cost: 700,
    bladeColor: 0xb91c1c,
    rubberColor: 0xf97316,
    ringColor: 0xfacc15,
    statsDisplay: { speed: 92, spin: 91, control: 84 },
    stats: { speed: 1.14, spin: 1.15, control: 1.08 },
  },
  {
    id: "imperial_jade",
    name: "Imperial Jade",
    subtitle: "Jahon finali Pro darajadagi elit raketka",
    cost: 1100,
    bladeColor: 0xfacc15,
    rubberColor: 0x06b6d4,
    ringColor: 0xfef08a,
    statsDisplay: { speed: 97, spin: 96, control: 94 },
    stats: { speed: 1.18, spin: 1.22, control: 1.16 },
  },
];

export const getBatById = (id: string): BatDefinition =>
  BATS.find((b) => b.id === id) ?? BATS[1];

export interface CareerOpponent {
  id: string;
  order: number;
  name: string;
  title: string;
  tier: "Club" | "National" | "World Finals";
  countryFlag: string;
  difficulty: BotDifficulty;
  arena: ArenaId;
  bestOf: 1 | 3;
  isRobot?: boolean;
  isBoss?: boolean;
  styleTag: string;
  description: string;
  rewardCoins: number;
  noBoostBonusCoins: number;
  racketColor: number;
  auraColor: number;
}

export const CAREER_OPPONENTS: CareerOpponent[] = [
  {
    id: "wiff_waff",
    order: 1,
    name: "Wiff Waff",
    title: "Mashg'ulot Roboti",
    tier: "Club",
    countryFlag: "🤖",
    difficulty: "very_easy",
    arena: "club",
    bestOf: 1,
    isRobot: true,
    styleTag: "Teng & Yumshoq",
    description:
      "Table Tennis Touch klubining do'stona robot-murabbiyi. Swipe va spinni mashq qilish uchun ideal.",
    rewardCoins: 100,
    noBoostBonusCoins: 60,
    racketColor: 0x38bdf8,
    auraColor: 0x38bdf8,
  },
  {
    id: "tim_slice",
    order: 2,
    name: "Tim 'The Slice'",
    tier: "Club",
    title: "Klub himoyachisi",
    countryFlag: "🇬🇧",
    difficulty: "easy",
    arena: "club",
    bestOf: 1,
    styleTag: "Past Kesma (Chop)",
    description:
      "Past kesma va sekin uzatishlar bilan sizni xatoga undaydi.",
    rewardCoins: 140,
    noBoostBonusCoins: 90,
    racketColor: 0x10b981,
    auraColor: 0x10b981,
  },
  {
    id: "maya_chen",
    order: 3,
    name: "Maya Chen",
    title: "Klub Chempioni",
    tier: "Club",
    countryFlag: "🇸🇬",
    difficulty: "medium",
    arena: "club",
    bestOf: 1,
    styleTag: "Tezkor Topspin",
    description:
      "Klub bosqichining eng tez hujumchisi — oldindan joylashib burchaklarga javob qaytaring.",
    rewardCoins: 200,
    noBoostBonusCoins: 130,
    racketColor: 0xa855f7,
    auraColor: 0xc084fc,
  },
  {
    id: "viktor_novak",
    order: 4,
    name: "Viktor Novak",
    title: "Milliy Finalist",
    tier: "National",
    countryFlag: "🇨🇿",
    difficulty: "hard",
    arena: "national",
    bestOf: 3,
    styleTag: "Kuchli Smash",
    description:
      "Yuqori kelgan to'pni ayamasdan kuchli zarba bilan burchakka uradi.",
    rewardCoins: 300,
    noBoostBonusCoins: 200,
    racketColor: 0xef4444,
    auraColor: 0xf87171,
  },
  {
    id: "sofia_lind",
    order: 5,
    name: "Sofia Lind",
    title: "Yevropa Yulduzi",
    tier: "National",
    countryFlag: "🇸🇪",
    difficulty: "hard",
    arena: "national",
    bestOf: 3,
    styleTag: "Egri Sidespin",
    description:
      "Yon burashli xizmatlar va burchakma-burchak egri zarbalar ustasi.",
    rewardCoins: 380,
    noBoostBonusCoins: 260,
    racketColor: 0xec4899,
    auraColor: 0xf472b6,
  },
  {
    id: "kao_jianjun",
    order: 6,
    name: "Kao Jianjun",
    title: "FINAL BOSS • World Champion",
    tier: "World Finals",
    countryFlag: "🇨🇳",
    difficulty: "expert",
    arena: "finals",
    bestOf: 3,
    isBoss: true,
    styleTag: "King of Spin & Speed",
    description:
      "Afsonaviy yakuniy boss! Bo'sh burchaklarni oldindan sezadi, kuchli sidespin va smash beradi. Uni Boostsiz yenga olasizmi?",
    rewardCoins: 650,
    noBoostBonusCoins: 500,
    racketColor: 0xfacc15,
    auraColor: 0xf59e0b,
  },
];

export interface ArenaThemeConfig {
  id: ArenaId;
  name: string;
  subtitle: string;
  bgColor: number;
  fogColor: number;
  floorColor: number;
  ambientColor: number;
  ambientIntensity: number;
  spotColor: number;
  spotIntensity: number;
  rimGlowColor: number;
  glassTable?: boolean;
  bannerText: string;
}

export const ARENA_THEMES: Record<ArenaId, ArenaThemeConfig> = {
  club: {
    id: "club",
    name: "Clubhouse Lounge",
    subtitle: "Shinam klub zali va iliq yoritish",
    bgColor: 0x0b1324,
    fogColor: 0x0b1324,
    floorColor: 0x1e293b,
    ambientColor: 0xe0f2fe,
    ambientIntensity: 1.05,
    spotColor: 0xfff7ed,
    spotIntensity: 2.1,
    rimGlowColor: 0x38bdf8,
    bannerText: "CLUBHOUSE",
  },
  national: {
    id: "national",
    name: "Metro National Hall",
    subtitle: "Pro turnir zali",
    bgColor: 0x090f20,
    fogColor: 0x090f20,
    floorColor: 0x0f172a,
    ambientColor: 0xdbeafe,
    ambientIntensity: 0.92,
    spotColor: 0xffffff,
    spotIntensity: 2.35,
    rimGlowColor: 0x818cf8,
    bannerText: "NATIONAL TOUR",
  },
  finals: {
    id: "finals",
    name: "World Finals Arena",
    subtitle: "Qorong'u arena • Proyektor spotlight (Kao Jianjun)",
    bgColor: 0x040710,
    fogColor: 0x040710,
    floorColor: 0x060a14,
    ambientColor: 0x94a3b8,
    ambientIntensity: 0.65,
    spotColor: 0xfef3c7,
    spotIntensity: 2.85,
    rimGlowColor: 0xf59e0b,
    bannerText: "WORLD FINALS",
  },
  glass: {
    id: "glass",
    name: "Glass Table Studio",
    subtitle: "Shaffof kristall stol • Arcade rejimi",
    bgColor: 0x061826,
    fogColor: 0x061826,
    floorColor: 0x0c2438,
    ambientColor: 0xcffafe,
    ambientIntensity: 1.0,
    spotColor: 0xe0f2fe,
    spotIntensity: 2.3,
    rimGlowColor: 0x22d3ee,
    glassTable: true,
    bannerText: "GLASS TABLE",
  },
};

export interface MiniGameMeta {
  id: Exclude<MiniGameId, "none">;
  name: string;
  icon: string;
  subtitle: string;
  rules: string;
  arena: ArenaId;
  targetScore: number;
}

export const MINI_GAMES: MiniGameMeta[] = [
  {
    id: "accuracy",
    name: "Accuracy Zones",
    icon: "🎯",
    subtitle: "Nishon halqalariga aniq tushiring",
    rules:
      "Stol ustidagi porloq halqalarga zarba bering: Oltin markaz +300, Ko'k +150, Cheti +75. Ketma-ket aniq zarbalar combo beradi (12 to'p).",
    arena: "club",
    targetScore: 1500,
  },
  {
    id: "skittles",
    name: "Skittles (Kegli)",
    icon: "🎳",
    subtitle: "Stol ustidagi keglilarni yiqiting",
    rules:
      "Wiff Waff uzatgan to'plarni burib yo'naltiring va raqib tarafdagi 10 ta keglini iloji boricha kam to'p sarflab ag'daring!",
    arena: "national",
    targetScore: 1200,
  },
  {
    id: "half_table",
    name: "Half Table (Yarim Stol)",
    icon: "🟦",
    subtitle: "Faqat yoritilgan chiziq ichida o'ynang",
    rules:
      "Faqat yorug' yarim maydonga tushirishga ruxsat beriladi! Chiziqdan chiqmasdan uzoq seriya qilib rekord qo'ying (Glass Table).",
    arena: "glass",
    targetScore: 900,
  },
];

export const CAREER_STORAGE_KEY = "ttt_career_progress_v1";

export interface CareerProgress {
  coins: number;
  unlockedBats: string[];
  equippedBatId: string;
  beatenOpponents: string[];
  noBoostOpponents: string[];
  miniGameHighScores: Record<Exclude<MiniGameId, "none">, number>;
}

export const defaultCareerProgress = (): CareerProgress => ({
  coins: 120,
  unlockedBats: ["lost_and_found", "club_classic"],
  equippedBatId: "club_classic",
  beatenOpponents: [],
  noBoostOpponents: [],
  miniGameHighScores: {
    accuracy: 0,
    skittles: 0,
    half_table: 0,
  },
});

export const loadCareerProgress = (): CareerProgress => {
  try {
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return defaultCareerProgress();
    const parsed = JSON.parse(raw) as Partial<CareerProgress>;
    const def = defaultCareerProgress();
    return {
      coins: typeof parsed.coins === "number" ? parsed.coins : def.coins,
      unlockedBats:
        Array.isArray(parsed.unlockedBats) && parsed.unlockedBats.length > 0
          ? Array.from(
              new Set(["lost_and_found", "club_classic", ...parsed.unlockedBats])
            )
          : def.unlockedBats,
      equippedBatId:
        typeof parsed.equippedBatId === "string"
          ? parsed.equippedBatId
          : def.equippedBatId,
      beatenOpponents: Array.isArray(parsed.beatenOpponents)
        ? parsed.beatenOpponents
        : [],
      noBoostOpponents: Array.isArray(parsed.noBoostOpponents)
        ? parsed.noBoostOpponents
        : [],
      miniGameHighScores: {
        accuracy: parsed.miniGameHighScores?.accuracy ?? 0,
        skittles: parsed.miniGameHighScores?.skittles ?? 0,
        half_table: parsed.miniGameHighScores?.half_table ?? 0,
      },
    };
  } catch {
    return defaultCareerProgress();
  }
};

export const saveCareerProgress = (progress: CareerProgress): void => {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
};
