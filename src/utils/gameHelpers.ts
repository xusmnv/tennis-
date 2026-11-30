import type { BatStats, MiniGameId } from "../data/tttContent";

// Haqiqiy ITTF stol tennisi o'lchamlari (metrda, ping_pong_table.glb ga mos)
export const TABLE_HALF_LENGTH = 1.3725; // umumiy uzunlik 2.745 m (X o'qi)
export const TABLE_HALF_WIDTH = 0.7625; // umumiy kenglik 1.525 m (Z o'qi)
export const TABLE_SURFACE_Y = 0.728;
export const NET_TOP_Y = 0.878;
export const NET_HALF_WIDTH = 0.846;
export const NET_THICKNESS = 0.02;

export const BALL_RADIUS = 0.028;
export const PADDLE_X_OFFSET = 1.44;
export const PADDLE_MIN_X = 1.12;
export const PADDLE_MAX_X = 1.66;
export const PADDLE_MIN_Z = -0.96;
export const PADDLE_MAX_Z = 0.96;
export const PADDLE_HIT_HALF_WIDTH = 0.25;
export const PADDLE_HIT_REACH_X = 0.27;
export const PADDLE_HIT_MIN_Y = TABLE_SURFACE_Y - 0.14;
export const PADDLE_HIT_MAX_Y = TABLE_SURFACE_Y + 0.78;

export const PADDLE_MOVE_SPEED = 2.55; // m/s
export const BOT_MOVE_SPEED = 2.0; // m/s
export const GRAVITY = 8.8; // m/s^2
export const MAGNUS_COEFF = 0.0086; // Aylanish (Magnus effekti) koeffitsienti
export const TABLE_RESTITUTION = 0.86;
export const WINNING_SCORE = 11;

export const SWING_WINDOW = 0.28;
export const SLOW_MO_DURATION = 1.75;
export const SLOW_MO_SCALE = 0.22;

// Super / Boost qoidasi: ochko olib to'lish === to'pga teginish bilan to'lish * 2
export const SUPER_HIT_CHARGE = 15;
export const SUPER_POINT_CHARGE = SUPER_HIT_CHARGE * 2; // 30
export const SUPER_MAX = 100;

export const DEFAULT_BAT_STATS: BatStats = {
  speed: 1.0,
  spin: 1.0,
  control: 1.0,
};

export type PlayerSide = "left" | "right";
export type SwingKind = "power" | "soft" | "super";
export type PlayPhase = "serve_ready" | "serve_flight" | "rally" | "point_over";
export type BotDifficulty = "very_easy" | "easy" | "medium" | "hard" | "expert";
export type SpinPreset =
  | "normal"
  | "topspin"
  | "backspin"
  | "side_left"
  | "side_right";

export interface SwipeShotData {
  aimZ?: number; // -1 .. 1 (stoldagi chap/o'ng nishon)
  depthBias?: number; // -0.4 .. 0.4 (qisqa vs chuqur)
  powerScale?: number; // 0.55 .. 1.45 (swipe tezligi)
  topspinBias?: number; // -1 .. 1 (+ topspin, - kesma)
  sideSpinInput?: number; // -1 .. 1 (egri swipe)
}

export interface AccuracyTarget {
  x: number;
  z: number;
  radius: number;
}

export interface SkittlePin {
  id: number;
  x: number;
  z: number;
  y: number;
  knocked: boolean;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotZ: number;
}

export interface BotProfile {
  label: string;
  description: string;
  moveSpeed: number;
  reactionX: number;
  aimNoise: number;
  powerChance: number;
  superChance: number;
  aimCounterOffset: number;
  serveDelay: number;
  spinSkill: number;
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  very_easy: {
    label: "Very Easy",
    description: "Wiff Waff darajasi: sekin va ravon qaytaradi",
    moveSpeed: 1.15,
    reactionX: 0.22,
    aimNoise: 0.14,
    powerChance: 0.08,
    superChance: 0,
    aimCounterOffset: 0,
    serveDelay: 1.15,
    spinSkill: 0.05,
  },
  easy: {
    label: "Easy",
    description: "Klub darajasi: sekinroq reaksiya va kichik kesmalar",
    moveSpeed: 1.5,
    reactionX: -0.05,
    aimNoise: 0.085,
    powerChance: 0.25,
    superChance: 0.15,
    aimCounterOffset: 0.15,
    serveDelay: 1.0,
    spinSkill: 0.22,
  },
  medium: {
    label: "Medium",
    description: "Muvozanatli tezlik, topspin va o'rtacha aniqlik",
    moveSpeed: 2.0,
    reactionX: -0.55,
    aimNoise: 0.04,
    powerChance: 0.55,
    superChance: 0.45,
    aimCounterOffset: 0.35,
    serveDelay: 0.85,
    spinSkill: 0.5,
  },
  hard: {
    label: "Hard",
    description: "Milliy liga: tezkor reaksiya va burchakli egri zarbalar",
    moveSpeed: 2.65,
    reactionX: -1.45,
    aimNoise: 0.015,
    powerChance: 0.8,
    superChance: 0.75,
    aimCounterOffset: 0.68,
    serveDelay: 0.65,
    spinSkill: 0.82,
  },
  expert: {
    label: "Expert",
    description:
      "Kao Jianjun Boss darajasi: pro bashorat, kuchli sidespin va smash",
    moveSpeed: 3.35,
    reactionX: -1.85,
    aimNoise: 0.003,
    powerChance: 0.92,
    superChance: 1.0,
    aimCounterOffset: 0.92,
    serveDelay: 0.45,
    spinSkill: 1.0,
  },
};

export type SoundEvent =
  | "paddle_left_power"
  | "paddle_left_soft"
  | "paddle_left_super"
  | "paddle_right_power"
  | "paddle_right_soft"
  | "paddle_right_super"
  | "table_bounce"
  | "net_hit"
  | "point_left"
  | "point_right"
  | "let_serve"
  | "pin_hit"
  | "target_hit"
  | "target_bullseye";

export interface GameState {
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVX: number;
  ballVY: number;
  ballVZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  leftPaddleX: number;
  leftPaddleZ: number;
  rightPaddleX: number;
  rightPaddleZ: number;
  leftPaddleTilt: number;
  rightPaddleTilt: number;
  leftSwingTimer: number;
  rightSwingTimer: number;
  leftSwingKind: SwingKind;
  rightSwingKind: SwingKind;
  leftPendingSwipe: SwipeShotData | null;
  rightPendingSwipe: SwipeShotData | null;
  leftSuper: number;
  rightSuper: number;
  boostEnabled: boolean;
  superShotActive: boolean;
  leftScore: number;
  rightScore: number;
  leftSets: number;
  rightSets: number;
  bestOf: 1 | 3;
  currentSet: number;
  firstServer: PlayerSide;
  currentServer: PlayerSide;
  phase: PlayPhase;
  lastHitter: PlayerSide | null;
  serverSideBounces: number;
  receiverSideBounces: number;
  rallyBouncesOnTarget: number;
  touchedNetOnServe: boolean;
  pointPauseTimer: number;
  serveBotTimer: number;
  lastEventText: string;
  spinLabel: string;
  shotCallout: string;
  winner: PlayerSide | null;
  miniGame: MiniGameId;
  arcadeScore: number;
  arcadeStreak: number;
  arcadeBestStreak: number;
  arcadeBallsLeft: number;
  accuracyTarget: AccuracyTarget | null;
  skittlesPins: SkittlePin[];
  halfTableLane: "left" | "right";
}

export interface StepResult {
  state: GameState;
  events: SoundEvent[];
}

export const clampPaddleZ = (z: number): number =>
  Math.max(PADDLE_MIN_Z, Math.min(PADDLE_MAX_Z, z));

export const clampPaddleX = (x: number, side: PlayerSide): number => {
  const absX = Math.max(PADDLE_MIN_X, Math.min(PADDLE_MAX_X, Math.abs(x)));
  return side === "left" ? -absX : absX;
};

export const clampTilt = (t: number): number => Math.max(-1, Math.min(1, t));

const clampSpin = (s: number): number => Math.max(-56, Math.min(56, s));

export const describeSpin = (
  ballVX: number,
  spinY: number,
  spinZ: number
): string => {
  const dir = ballVX >= 0 ? 1 : -1;
  const topspin = -dir * spinZ;
  if (Math.abs(spinY) > 16 && Math.abs(spinY) >= Math.abs(topspin)) {
    return spinY > 0 ? "🌀 Chap egri (Curve)" : "🌀 O'ng egri (Curve)";
  }
  if (topspin > 16) return "🔥 Topspin";
  if (topspin < -11) return "❄️ Kesma (Slice)";
  return "Tekis";
};

export const computeCurrentServer = (
  leftScore: number,
  rightScore: number,
  firstServer: PlayerSide
): PlayerSide => {
  const total = leftScore + rightScore;
  const other: PlayerSide = firstServer === "left" ? "right" : "left";

  if (leftScore >= 10 && rightScore >= 10) {
    return (total - 20) % 2 === 0 ? firstServer : other;
  }
  return Math.floor(total / 2) % 2 === 0 ? firstServer : other;
};

export const isDeuce = (leftScore: number, rightScore: number): boolean =>
  leftScore >= 10 && rightScore >= 10;

export const getSetWinner = (
  leftScore: number,
  rightScore: number
): PlayerSide | null => {
  if (leftScore >= WINNING_SCORE && leftScore - rightScore >= 2) return "left";
  if (rightScore >= WINNING_SCORE && rightScore - leftScore >= 2) return "right";
  return null;
};

export const getMatchWinner = getSetWinner;

export const createSkittleRack = (): SkittlePin[] => {
  const pins: SkittlePin[] = [];
  let id = 1;
  // Klassik 4-row uchburchak (1-2-3-4) raqib stolining orqa qismida
  const baseRows = [
    { x: 0.72, zs: [0] },
    { x: 0.86, zs: [-0.11, 0.11] },
    { x: 1.0, zs: [-0.22, 0, 0.22] },
    { x: 1.14, zs: [-0.33, -0.11, 0.11, 0.33] },
  ];
  for (const row of baseRows) {
    for (const z of row.zs) {
      pins.push({
        id: id++,
        x: row.x,
        z,
        y: TABLE_SURFACE_Y,
        knocked: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotZ: 0,
      });
    }
  }
  return pins;
};

export const createNextAccuracyTarget = (seed = 1): AccuracyTarget => {
  const pseudo1 = Math.abs(Math.sin(seed * 12.9898 + 4.1414) * 43758.5453) % 1;
  const pseudo2 = Math.abs(Math.sin(seed * 78.233 + 1.919) * 19341.231) % 1;
  return {
    x: 0.36 + pseudo1 * 0.82,
    z: (pseudo2 * 2 - 1) * 0.48,
    radius: 0.24,
  };
};

export interface InitialStateOptions {
  boostEnabled?: boolean;
  miniGame?: MiniGameId;
}

export const initialGameState = (
  firstServer: PlayerSide = "left",
  bestOf: 1 | 3 = 1,
  options: InitialStateOptions = {}
): GameState => {
  const miniGame = options.miniGame ?? "none";
  const boostEnabled =
    miniGame !== "none" ? false : (options.boostEnabled ?? true);
  const resolvedFirstServer: PlayerSide =
    miniGame !== "none" ? "right" : firstServer;
  const startX =
    resolvedFirstServer === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET;

  const ballsLeft =
    miniGame === "accuracy"
      ? 8
      : miniGame === "skittles"
        ? 10
        : miniGame === "half_table"
          ? 3
          : 0;

  return {
    ballX: startX + (resolvedFirstServer === "left" ? 0.14 : -0.14),
    ballY: TABLE_SURFACE_Y + 0.22,
    ballZ: 0,
    ballVX: 0,
    ballVY: 0,
    ballVZ: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    leftPaddleX: -PADDLE_X_OFFSET,
    leftPaddleZ: 0,
    rightPaddleX: PADDLE_X_OFFSET,
    rightPaddleZ: 0,
    leftPaddleTilt: 0,
    rightPaddleTilt: 0,
    leftSwingTimer: 0,
    rightSwingTimer: 0,
    leftSwingKind: "power",
    rightSwingKind: "power",
    leftPendingSwipe: null,
    rightPendingSwipe: null,
    leftSuper: 0,
    rightSuper: 0,
    boostEnabled,
    superShotActive: false,
    leftScore: 0,
    rightScore: 0,
    leftSets: 0,
    rightSets: 0,
    bestOf: miniGame !== "none" ? 1 : bestOf,
    currentSet: 1,
    firstServer: resolvedFirstServer,
    currentServer: resolvedFirstServer,
    phase: "serve_ready",
    lastHitter: null,
    serverSideBounces: 0,
    receiverSideBounces: 0,
    rallyBouncesOnTarget: 0,
    touchedNetOnServe: false,
    pointPauseTimer: 0,
    serveBotTimer: miniGame !== "none" ? 0.55 : 0.9,
    lastEventText:
      miniGame === "accuracy"
        ? "🎯 Wiff Waff to'p tashlaydi — halqalarga urib ochko yig'ing!"
        : miniGame === "skittles"
          ? "🎳 Keglilarga qarab swipe qiling!"
          : miniGame === "half_table"
            ? "🟦 Faqat yorug' yarim maydonga tushiring!"
            : resolvedFirstServer === "left"
              ? "Sizning uzatishingiz!"
              : "Raqib uzatadi",
    spinLabel: "Tekis",
    shotCallout: "",
    winner: null,
    miniGame,
    arcadeScore: 0,
    arcadeStreak: 0,
    arcadeBestStreak: 0,
    arcadeBallsLeft: ballsLeft,
    accuracyTarget:
      miniGame === "accuracy" ? createNextAccuracyTarget(1) : null,
    skittlesPins: miniGame === "skittles" ? createSkittleRack() : [],
    halfTableLane: "left",
  };
};

const prepareNextServe = (
  state: GameState,
  leftScore: number,
  rightScore: number,
  reasonText: string
): GameState => {
  const nextServer: PlayerSide =
    state.miniGame !== "none"
      ? "right"
      : computeCurrentServer(leftScore, rightScore, state.firstServer);
  const serveX = nextServer === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET;

  return {
    ...state,
    ballX: serveX + (nextServer === "left" ? 0.14 : -0.14),
    ballY: TABLE_SURFACE_Y + 0.22,
    ballZ: nextServer === "left" ? state.leftPaddleZ : state.rightPaddleZ,
    ballVX: 0,
    ballVY: 0,
    ballVZ: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    leftPendingSwipe: null,
    rightPendingSwipe: null,
    superShotActive: false,
    leftScore,
    rightScore,
    currentServer: nextServer,
    phase: state.winner ? "point_over" : "serve_ready",
    lastHitter: null,
    serverSideBounces: 0,
    receiverSideBounces: 0,
    rallyBouncesOnTarget: 0,
    touchedNetOnServe: false,
    pointPauseTimer: 0,
    serveBotTimer: state.miniGame !== "none" ? 0.5 : 0.85,
    lastEventText: reasonText,
    spinLabel: "Tekis",
  };
};

export const triggerPaddleSwing = (
  state: GameState,
  side: PlayerSide,
  kind: SwingKind,
  sideSpinBias = 0,
  swipeData?: SwipeShotData
): GameState => {
  const meter = side === "left" ? state.leftSuper : state.rightSuper;
  const resolvedKind: SwingKind =
    kind === "super" && (!state.boostEnabled || meter < SUPER_MAX)
      ? "power"
      : kind;

  const mergedSwipe: SwipeShotData | null = swipeData
    ? { ...swipeData }
    : sideSpinBias !== 0
      ? { sideSpinInput: sideSpinBias }
      : null;

  if (side === "left") {
    return {
      ...state,
      leftSwingTimer: SWING_WINDOW,
      leftSwingKind: resolvedKind,
      leftPendingSwipe: mergedSwipe,
      leftPaddleTilt:
        swipeData?.topspinBias !== undefined
          ? clampTilt(swipeData.topspinBias)
          : state.leftPaddleTilt,
    };
  }
  return {
    ...state,
    rightSwingTimer: SWING_WINDOW,
    rightSwingKind: resolvedKind,
    rightPendingSwipe: mergedSwipe,
    rightPaddleTilt:
      swipeData?.topspinBias !== undefined
        ? clampTilt(swipeData.topspinBias)
        : state.rightPaddleTilt,
  };
};

const computeBallisticShot = (
  fromX: number,
  fromY: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
  flightSpeedX: number,
  spinY: number,
  spinZ: number,
  netClearanceOffset = 0.04
) => {
  const dir = targetX > fromX ? 1 : -1;
  const distX = Math.max(0.45, Math.abs(targetX - fromX));
  let speedX = Math.max(2.2, Math.min(7.8, flightSpeedX));
  let t = distX / speedX;

  const effGravity = GRAVITY - spinZ * (dir * speedX) * MAGNUS_COEFF;
  const safeGravity = Math.max(4.4, Math.min(13.8, effGravity));

  const tNet = Math.abs(0 - fromX) / speedX;
  const minPeakClearance = NET_TOP_Y + BALL_RADIUS + netClearanceOffset;
  let vy =
    (TABLE_SURFACE_Y + BALL_RADIUS - fromY + 0.5 * safeGravity * t * t) / t;

  const yAtNet = fromY + vy * tNet - 0.5 * safeGravity * tNet * tNet;
  if (yAtNet < minPeakClearance) {
    const boost = (minPeakClearance - yAtNet) / Math.max(0.1, tNet);
    vy += boost + 0.13;
    speedX *= 0.94;
  }

  t = distX / speedX;
  const vz =
    (targetZ - fromZ) / t + spinY * dir * speedX * MAGNUS_COEFF * t * 0.16;

  return {
    ballVX: dir * speedX,
    ballVY: vy,
    ballVZ: vz,
  };
};

export const launchServe = (
  state: GameState,
  side: PlayerSide,
  aimBias = 0,
  kind: SwingKind = "power",
  sideSpinInput = 0,
  swipeData?: SwipeShotData,
  batStats: BatStats = DEFAULT_BAT_STATS
): StepResult => {
  if (
    state.phase !== "serve_ready" ||
    state.currentServer !== side ||
    state.winner
  ) {
    return { state, events: [] };
  }

  const meter = side === "left" ? state.leftSuper : state.rightSuper;
  const isSuper =
    state.boostEnabled && kind === "super" && meter >= SUPER_MAX;
  const resolvedKind: SwingKind = isSuper
    ? "super"
    : kind === "soft"
      ? "soft"
      : "power";

  const dir = side === "left" ? 1 : -1;
  const paddleX = side === "left" ? state.leftPaddleX : state.rightPaddleX;
  const paddleZ = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;
  const paddleTilt =
    swipeData?.topspinBias !== undefined
      ? clampTilt(swipeData.topspinBias)
      : side === "left"
        ? state.leftPaddleTilt
        : state.rightPaddleTilt;

  const resolvedAim =
    swipeData?.aimZ !== undefined ? swipeData.aimZ : aimBias;
  const resolvedSideSpin =
    swipeData?.sideSpinInput !== undefined
      ? swipeData.sideSpinInput
      : sideSpinInput;

  const startX = paddleX + dir * 0.14;
  const startY = TABLE_SURFACE_Y + 0.24;
  const startZ = paddleZ;

  const ownBounceX = resolvedKind === "soft" ? -dir * 0.55 : -dir * 0.7;
  const ownBounceZ = Math.max(
    -TABLE_HALF_WIDTH + 0.14,
    Math.min(TABLE_HALF_WIDTH - 0.14, paddleZ * 0.35 + resolvedAim * 0.42)
  );
  const flightTimeToOwn =
    (resolvedKind === "soft" ? 0.26 : 0.21) /
    Math.max(0.85, Math.min(1.2, side === "left" ? batStats.speed : 1));
  const vx = (ownBounceX - startX) / flightTimeToOwn;
  const vz = (ownBounceZ - startZ) / flightTimeToOwn;
  const vy =
    (TABLE_SURFACE_Y +
      BALL_RADIUS -
      startY +
      0.5 * GRAVITY * flightTimeToOwn * flightTimeToOwn) /
    flightTimeToOwn;

  const spinMult = side === "left" ? batStats.spin : 1;
  const topspin =
    ((resolvedKind === "super" ? 26 : resolvedKind === "soft" ? -8 : 12) +
      paddleTilt * 24) *
    spinMult;
  const spinZ = clampSpin(-dir * topspin);
  const spinY = clampSpin(-dir * resolvedSideSpin * 28 * spinMult);
  const spinX = clampSpin(spinY * 0.35);

  const nextLeftSuper =
    side === "left" && state.boostEnabled
      ? isSuper
        ? 0
        : Math.min(SUPER_MAX, state.leftSuper + SUPER_HIT_CHARGE)
      : state.leftSuper;
  const nextRightSuper =
    side === "right" && state.boostEnabled
      ? isSuper
        ? 0
        : Math.min(SUPER_MAX, state.rightSuper + SUPER_HIT_CHARGE)
      : state.rightSuper;

  const soundEv: SoundEvent =
    side === "left"
      ? resolvedKind === "super"
        ? "paddle_left_super"
        : resolvedKind === "soft"
          ? "paddle_left_soft"
          : "paddle_left_power"
      : resolvedKind === "super"
        ? "paddle_right_super"
        : resolvedKind === "soft"
          ? "paddle_right_soft"
          : "paddle_right_power";

  const callout =
    side === "left"
      ? isSuper
        ? "⚡ BOOST SERVE!"
        : Math.abs(resolvedSideSpin) > 0.45
          ? "🌀 CURVE SERVE!"
          : ""
      : "";

  return {
    state: {
      ...state,
      ballX: startX,
      ballY: startY,
      ballZ: startZ,
      ballVX: vx,
      ballVY: vy,
      ballVZ: vz,
      spinX,
      spinY,
      spinZ,
      leftSwingTimer: side === "left" ? SWING_WINDOW : state.leftSwingTimer,
      rightSwingTimer: side === "right" ? SWING_WINDOW : state.rightSwingTimer,
      leftSwingKind: side === "left" ? resolvedKind : state.leftSwingKind,
      rightSwingKind: side === "right" ? resolvedKind : state.rightSwingKind,
      leftPendingSwipe: side === "left" && swipeData ? swipeData : null,
      rightPendingSwipe: side === "right" && swipeData ? swipeData : null,
      leftSuper: nextLeftSuper,
      rightSuper: nextRightSuper,
      superShotActive: isSuper,
      phase: "serve_flight",
      lastHitter: side,
      serverSideBounces: 0,
      receiverSideBounces: 0,
      rallyBouncesOnTarget: 0,
      touchedNetOnServe: false,
      lastEventText: isSuper
        ? "⚡ SUPER BOOST UZATISH!"
        : resolvedKind === "soft"
          ? "Sekin uzatish amalga oshirildi"
          : "Tezkor uzatish!",
      spinLabel: describeSpin(vx, spinY, spinZ),
      shotCallout: callout,
    },
    events: [soundEv],
  };
};

/**
 * Table Tennis Touch uslubidagi aqlli footwork yordamchisi:
 * To'p kelayotganda raketkani to'p yo'nalishiga yumshoq moslashtiradi,
 * lekin hech qachon o'yinchi o'rniga avto-zarba bermaydi (swipe/click shart!).
 */
export const computeAutoAssistPaddleZ = (
  state: GameState,
  side: PlayerSide,
  currentZ: number,
  dt: number,
  strength = 1.0
): number => {
  if (strength <= 0) return currentZ;
  const comingToMe =
    (side === "left" && state.ballVX < -0.15) ||
    (side === "right" && state.ballVX > 0.15);

  let targetZ = 0;
  if (comingToMe) {
    const px = side === "left" ? state.leftPaddleX : state.rightPaddleX;
    const t = Math.min(0.42, Math.abs(px - state.ballX) / Math.max(1.0, Math.abs(state.ballVX)));
    const curveShift = -state.spinY * state.ballVX * MAGNUS_COEFF * 0.4 * t * t;
    targetZ = clampPaddleZ(state.ballZ + state.ballVZ * t * 0.72 + curveShift);
  } else if (state.phase === "serve_ready" && state.currentServer === side) {
    return currentZ;
  } else {
    targetZ = state.ballZ * 0.25;
  }

  const diff = targetZ - currentZ;
  const maxStep = 3.2 * strength * dt;
  if (Math.abs(diff) <= maxStep) return targetZ;
  return clampPaddleZ(currentZ + Math.sign(diff) * maxStep);
};

export const updateBotPaddle3D = (
  state: GameState,
  botSide: PlayerSide,
  dt: number,
  difficulty: BotDifficulty = "medium"
): { x: number; z: number; tilt: number; swingKind: SwingKind | null } => {
  const profile = BOT_PROFILES[difficulty];
  const curX = botSide === "left" ? state.leftPaddleX : state.rightPaddleX;
  const curZ = botSide === "left" ? state.leftPaddleZ : state.rightPaddleZ;

  // Skittles rejimida robot keglilarni to'sib qo'ymaydi — chetda turadi!
  if (state.miniGame === "skittles" && state.phase === "rally") {
    const idleZ = 0.85;
    const step = 2.6 * dt;
    const nextZ =
      Math.abs(idleZ - curZ) <= step
        ? idleZ
        : curZ + Math.sign(idleZ - curZ) * step;
    return { x: clampPaddleX(curX, botSide), z: clampPaddleZ(nextZ), tilt: 0, swingKind: null };
  }

  const isArcadeRally =
    state.miniGame === "accuracy" || state.miniGame === "half_table";
  const effectiveSpeed = isArcadeRally ? 3.2 : profile.moveSpeed;
  const effectiveNoise = isArcadeRally ? 0.01 : profile.aimNoise;

  const comingToBot =
    (botSide === "right" && state.ballVX > 0) ||
    (botSide === "left" && state.ballVX < 0);

  const shouldTrack =
    comingToBot &&
    (isArcadeRally ||
      (botSide === "right"
        ? state.ballX >= profile.reactionX
        : state.ballX <= -profile.reactionX));

  let desiredZ = 0;
  if (state.phase === "serve_ready" && state.currentServer === botSide) {
    desiredZ = state.miniGame !== "none" ? 0 : 0.28 * Math.sin(Date.now() * 0.002);
  } else if (shouldTrack) {
    const timeToBot =
      Math.abs(curX - state.ballX) / Math.max(0.8, Math.abs(state.ballVX));
    const curveShift =
      -state.spinY * state.ballVX * MAGNUS_COEFF * 0.5 * timeToBot * timeToBot;
    const predictedZ =
      isArcadeRally || difficulty === "hard" || difficulty === "expert"
        ? state.ballZ +
          state.ballVZ * Math.min(0.45, timeToBot * 0.65) +
          curveShift * 0.5
        : state.ballZ;
    const wobble = Math.sin(Date.now() * 0.0035) * effectiveNoise;
    desiredZ = clampPaddleZ(predictedZ + wobble);
  }

  const dz = desiredZ - curZ;
  const maxStep = effectiveSpeed * dt;
  const nextZ =
    Math.abs(dz) <= maxStep ? desiredZ : curZ + Math.sign(dz) * maxStep;

  let swingKind: SwingKind | null = null;
  const botTimer =
    botSide === "left" ? state.leftSwingTimer : state.rightSwingTimer;
  const botSuper = botSide === "left" ? state.leftSuper : state.rightSuper;

  if (
    state.phase === "rally" &&
    state.rallyBouncesOnTarget >= 1 &&
    comingToBot &&
    botTimer <= 0 &&
    Math.abs(state.ballX - curX) <= PADDLE_HIT_REACH_X &&
    Math.abs(state.ballZ - nextZ) <=
      (isArcadeRally ? PADDLE_HIT_HALF_WIDTH * 1.4 : PADDLE_HIT_HALF_WIDTH)
  ) {
    if (isArcadeRally) {
      swingKind = "soft";
    } else if (
      state.boostEnabled &&
      botSuper >= SUPER_MAX &&
      Math.random() < profile.superChance
    ) {
      swingKind = "super";
    } else {
      swingKind = Math.random() < profile.powerChance ? "power" : "soft";
    }
  }

  const botTilt = isArcadeRally
    ? 0.1
    : profile.spinSkill *
      (swingKind === "soft" ? -0.65 : 0.75) *
      (Math.sin(Date.now() * 0.002) > -0.3 ? 1 : -0.5);

  return {
    x: clampPaddleX(curX, botSide),
    z: clampPaddleZ(nextZ),
    tilt: clampTilt(botTilt),
    swingKind,
  };
};

export const stepPhysics = (
  state: GameState,
  dtRaw: number,
  leftPaddleVZ = 0,
  rightPaddleVZ = 0,
  botRightDifficulty?: BotDifficulty,
  leftSideSpinInput = 0,
  rightSideSpinInput = 0,
  leftBatStats: BatStats = DEFAULT_BAT_STATS
): StepResult => {
  const dt = Math.min(0.033, Math.max(0.001, dtRaw));
  const events: SoundEvent[] = [];

  let leftSwingTimer = Math.max(0, state.leftSwingTimer - dt);
  let rightSwingTimer = Math.max(0, state.rightSwingTimer - dt);

  // Kegli (Skittles) ag'darilgan zarrachalar animatsiyasini yangilash
  let skittlesPins = state.skittlesPins;
  if (state.miniGame === "skittles" && skittlesPins.length > 0) {
    let changed = false;
    const updated = skittlesPins.map((pin) => {
      if (!pin.knocked) return pin;
      if (pin.y < -0.5) return pin;
      changed = true;
      const ny = pin.y + pin.vy * dt;
      const nvy = pin.vy - GRAVITY * 0.9 * dt;
      const nx = pin.x + pin.vx * dt;
      const nz = pin.z + pin.vz * dt;
      const overTbl =
        Math.abs(nx) <= TABLE_HALF_LENGTH && Math.abs(nz) <= TABLE_HALF_WIDTH;
      let resolvedY = ny;
      let resolvedVY = nvy;
      if (overTbl && resolvedY < TABLE_SURFACE_Y) {
        resolvedY = TABLE_SURFACE_Y;
        resolvedVY = Math.abs(nvy) * 0.25;
      }
      return {
        ...pin,
        x: nx,
        y: resolvedY,
        z: nz,
        vx: pin.vx * 0.98,
        vy: resolvedVY,
        vz: pin.vz * 0.98,
        rotX: pin.rotX + pin.vz * dt * 6.5,
        rotZ: pin.rotZ - pin.vx * dt * 6.5,
      };
    });
    if (changed) {
      skittlesPins = updated;
    }
  }

  if (state.phase === "point_over") {
    const dtSlow = dt * SLOW_MO_SCALE;
    let { ballX, ballY, ballZ, ballVX, ballVY, ballVZ } = state;
    ballVY -= GRAVITY * dtSlow;
    ballX += ballVX * dtSlow;
    ballY += ballVY * dtSlow;
    ballZ += ballVZ * dtSlow;

    const onTable =
      Math.abs(ballX) <= TABLE_HALF_LENGTH &&
      Math.abs(ballZ) <= TABLE_HALF_WIDTH;
    if (onTable && ballY - BALL_RADIUS <= TABLE_SURFACE_Y && ballVY < 0) {
      ballY = TABLE_SURFACE_Y + BALL_RADIUS;
      ballVY = -ballVY * 0.65;
    } else if (ballY - BALL_RADIUS <= 0) {
      ballY = BALL_RADIUS;
      ballVY = Math.abs(ballVY) * 0.45;
      ballVX *= 0.85;
      ballVZ *= 0.85;
    }

    if (state.winner) {
      return {
        state: {
          ...state,
          skittlesPins,
          ballX,
          ballY,
          ballZ,
          ballVX,
          ballVY,
          ballVZ,
          leftSwingTimer,
          rightSwingTimer,
          pointPauseTimer: Math.max(0, state.pointPauseTimer - dt),
        },
        events,
      };
    }

    const nextTimer = state.pointPauseTimer - dt;
    if (nextTimer <= 0) {
      return {
        state: prepareNextServe(
          {
            ...state,
            skittlesPins,
            leftSwingTimer,
            rightSwingTimer,
          },
          state.leftScore,
          state.rightScore,
          state.lastEventText
        ),
        events,
      };
    }

    return {
      state: {
        ...state,
        skittlesPins,
        ballX,
        ballY,
        ballZ,
        ballVX,
        ballVY,
        ballVZ,
        leftSwingTimer,
        rightSwingTimer,
        pointPauseTimer: nextTimer,
      },
      events,
    };
  }

  if (state.winner) {
    return {
      state: { ...state, skittlesPins, leftSwingTimer, rightSwingTimer },
      events,
    };
  }

  if (state.phase === "serve_ready") {
    const serveX =
      state.currentServer === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET;
    const serveZ =
      state.currentServer === "left" ? state.leftPaddleZ : state.rightPaddleZ;
    const bob = Math.sin(Date.now() * 0.006) * 0.035;
    return {
      state: {
        ...state,
        skittlesPins,
        ballX: serveX + (state.currentServer === "left" ? 0.14 : -0.14),
        ballY: TABLE_SURFACE_Y + 0.22 + bob,
        ballZ: serveZ,
        leftSwingTimer,
        rightSwingTimer,
        serveBotTimer: Math.max(0, state.serveBotTimer - dt),
      },
      events,
    };
  }

  let {
    ballX,
    ballY,
    ballZ,
    ballVX,
    ballVY,
    ballVZ,
    spinX,
    spinY,
    spinZ,
    leftSuper,
    rightSuper,
    superShotActive,
    phase,
    lastHitter,
    serverSideBounces,
    receiverSideBounces,
    rallyBouncesOnTarget,
    touchedNetOnServe,
    arcadeScore,
    arcadeStreak,
    arcadeBestStreak,
    arcadeBallsLeft,
    accuracyTarget,
    halfTableLane,
    shotCallout,
  } = state;

  const prevX = ballX;

  // Haqiqiy 3D Magnus kuchi
  const magAX = (spinY * ballVZ - spinZ * ballVY) * MAGNUS_COEFF;
  const magAY = (spinZ * ballVX - spinX * ballVZ) * MAGNUS_COEFF;
  const magAZ = (spinX * ballVY - spinY * ballVX) * MAGNUS_COEFF;

  ballVX += magAX * dt;
  ballVY += (magAY - GRAVITY) * dt;
  ballVZ += magAZ * dt;

  const airDrag = Math.pow(0.993, dt * 60);
  ballVX *= airDrag;
  ballVZ *= airDrag;
  const spinDrag = Math.pow(0.996, dt * 60);
  spinX *= spinDrag;
  spinY *= spinDrag;
  spinZ *= spinDrag;

  ballX += ballVX * dt;
  ballY += ballVY * dt;
  ballZ += ballVZ * dt;

  const awardPoint = (winnerSide: PlayerSide, reason: string): StepResult => {
    if (state.miniGame !== "none") {
      const nextBalls = Math.max(0, arcadeBallsLeft - 1);
      const finished = nextBalls <= 0;
      const nextStreak = winnerSide === "left" ? arcadeStreak : 0;
      return {
        state: {
          ...state,
          skittlesPins,
          accuracyTarget,
          halfTableLane,
          arcadeScore,
          arcadeStreak: nextStreak,
          arcadeBestStreak,
          arcadeBallsLeft: nextBalls,
          shotCallout,
          ballX,
          ballY,
          ballZ,
          ballVX,
          ballVY,
          ballVZ,
          spinX,
          spinY,
          spinZ,
          leftSwingTimer,
          rightSwingTimer,
          phase: "point_over",
          pointPauseTimer: finished ? 0.6 : 0.7,
          lastEventText: finished
            ? `🏁 Mini-o'yin yakunlandi! Natija: ${arcadeScore} ball`
            : `${reason} (Qoldi: ${nextBalls})`,
          winner: finished ? "left" : null,
        },
        events,
      };
    }

    let leftScore = state.leftScore + (winnerSide === "left" ? 1 : 0);
    let rightScore = state.rightScore + (winnerSide === "right" ? 1 : 0);

    const nextLeftSuper =
      state.boostEnabled && winnerSide === "left"
        ? Math.min(SUPER_MAX, leftSuper + SUPER_POINT_CHARGE)
        : leftSuper;
    const nextRightSuper =
      state.boostEnabled && winnerSide === "right"
        ? Math.min(SUPER_MAX, rightSuper + SUPER_POINT_CHARGE)
        : rightSuper;

    events.push(winnerSide === "left" ? "point_left" : "point_right");

    const setWinner = getSetWinner(leftScore, rightScore);
    let leftSets = state.leftSets;
    let rightSets = state.rightSets;
    let currentSet = state.currentSet;
    let firstServer = state.firstServer;
    let matchWinner: PlayerSide | null = null;
    let finalReason = reason;

    if (setWinner) {
      if (setWinner === "left") leftSets += 1;
      else rightSets += 1;

      const setsNeeded = state.bestOf === 3 ? 2 : 1;
      if (leftSets >= setsNeeded || rightSets >= setsNeeded) {
        matchWinner = setWinner;
      } else {
        currentSet += 1;
        leftScore = 0;
        rightScore = 0;
        firstServer = state.firstServer === "left" ? "right" : "left";
        finalReason = `${currentSet - 1}-set tugadi! ${currentSet}-set boshlanmoqda`;
      }
    }

    return {
      state: {
        ...state,
        skittlesPins,
        ballX,
        ballY,
        ballZ,
        ballVX,
        ballVY,
        ballVZ,
        spinX,
        spinY,
        spinZ,
        leftSwingTimer,
        rightSwingTimer,
        leftSuper: nextLeftSuper,
        rightSuper: nextRightSuper,
        superShotActive,
        leftScore,
        rightScore,
        leftSets,
        rightSets,
        currentSet,
        firstServer,
        shotCallout:
          winnerSide === "left" ? "OCHKO! ⭐" : shotCallout,
        phase: "point_over",
        pointPauseTimer: SLOW_MO_DURATION,
        lastEventText: finalReason,
        winner: matchWinner,
      },
      events,
    };
  };

  // Skittles (Kegli) bilan to'qnashuv (faqat o'yinchi tarafidan urilganda)
  if (
    state.miniGame === "skittles" &&
    phase === "rally" &&
    lastHitter === "left" &&
    ballY <= TABLE_SURFACE_Y + 0.16
  ) {
    let anyHit = false;
    skittlesPins = skittlesPins.map((pin) => {
      if (pin.knocked) return pin;
      const dx = pin.x - ballX;
      const dz = pin.z - ballZ;
      if (dx * dx + dz * dz <= 0.088 * 0.088) {
        anyHit = true;
        arcadeStreak += 1;
        arcadeBestStreak = Math.max(arcadeBestStreak, arcadeStreak);
        const pts = 120 + arcadeStreak * 30;
        arcadeScore += pts;
        shotCallout = `🎳 +${pts}`;
        events.push("pin_hit");
        return {
          ...pin,
          knocked: true,
          vx: Math.max(1.2, Math.abs(ballVX) * 0.55),
          vy: 1.35 + Math.random() * 0.5,
          vz: ballVZ * 0.65 + (dz >= 0 ? 0.5 : -0.5),
        };
      }
      return pin;
    });

    if (anyHit && skittlesPins.every((p) => p.knocked)) {
      arcadeScore += 400;
      shotCallout = "🏆 BARCHA KEGLI! +400";
      if (arcadeBallsLeft > 1) {
        skittlesPins = createSkittleRack();
      }
    }
  }

  // 1. To'r bilan to'qnashuv
  const crossedNet =
    (prevX < -NET_THICKNESS && ballX >= -NET_THICKNESS) ||
    (prevX > NET_THICKNESS && ballX <= NET_THICKNESS) ||
    Math.abs(ballX) <= NET_THICKNESS;

  if (
    crossedNet &&
    Math.abs(ballZ) <= NET_HALF_WIDTH &&
    ballY - BALL_RADIUS <= NET_TOP_Y &&
    ballY + BALL_RADIUS >= TABLE_SURFACE_Y
  ) {
    events.push("net_hit");
    if (ballY >= NET_TOP_Y - 0.04) {
      ballVX *= 0.6;
      ballVY = Math.max(0.85, Math.abs(ballVY) * 0.42);
      ballX = ballVX >= 0 ? NET_THICKNESS + 0.01 : -NET_THICKNESS - 0.01;
      if (phase === "serve_flight") {
        touchedNetOnServe = true;
      }
    } else {
      ballVX = -ballVX * 0.25;
      ballVY *= 0.35;
      ballVZ *= 0.5;
      ballX = prevX < 0 ? -NET_THICKNESS - 0.015 : NET_THICKNESS + 0.015;
    }
  }

  // 2. Stol yuzasiga urilish + Spin ta'siri + Mini-Game tekshiruvlari
  const onTableSurface =
    Math.abs(ballX) <= TABLE_HALF_LENGTH &&
    Math.abs(ballZ) <= TABLE_HALF_WIDTH;

  if (onTableSurface && ballY - BALL_RADIUS <= TABLE_SURFACE_Y && ballVY < 0) {
    ballY = TABLE_SURFACE_Y + BALL_RADIUS;

    const dir = ballVX >= 0 ? 1 : -1;
    const topspinAmt = -dir * spinZ;

    const bounceRestitution = Math.max(
      0.74,
      Math.min(0.94, TABLE_RESTITUTION - topspinAmt * 0.0018)
    );
    ballVY = -ballVY * bounceRestitution;
    ballVX += dir * topspinAmt * 0.011;
    ballVZ += spinY * 0.014;

    spinX *= 0.85;
    spinY *= 0.82;
    spinZ *= 0.82;

    events.push("table_bounce");

    const bouncedSide: PlayerSide = ballX < 0 ? "left" : "right";

    if (phase === "serve_flight") {
      if (bouncedSide === state.currentServer) {
        serverSideBounces += 1;
        if (serverSideBounces > 1) {
          const opp: PlayerSide =
            state.currentServer === "left" ? "right" : "left";
          return awardPoint(opp, "Uzatish xatosi: o'z maydonida 2 marta sakradi");
        }
        const serveDir = state.currentServer === "left" ? 1 : -1;
        const speedX =
          state.miniGame !== "none"
            ? 3.1
            : state.leftSwingKind === "super" || state.rightSwingKind === "super"
              ? 4.7
              : state.leftSwingKind === "soft" ||
                  state.rightSwingKind === "soft"
                ? 2.55
                : 3.35;
        const targetX =
          state.miniGame !== "none"
            ? serveDir * 0.72
            : serveDir * (speedX < 2.8 ? 0.62 : 0.9);
        const targetZ =
          state.miniGame !== "none"
            ? 0
            : Math.max(
                -TABLE_HALF_WIDTH + 0.14,
                Math.min(TABLE_HALF_WIDTH - 0.14, ballZ + ballVZ * 0.35)
              );
        const shot = computeBallisticShot(
          ballX,
          ballY,
          ballZ,
          targetX,
          targetZ,
          speedX,
          spinY,
          spinZ,
          0.05
        );
        ballVX = shot.ballVX;
        ballVY = shot.ballVY;
        ballVZ = shot.ballVZ;
      } else {
        if (serverSideBounces === 0) {
          const opp: PlayerSide =
            state.currentServer === "left" ? "right" : "left";
          return awardPoint(
            opp,
            "Uzatish xatosi: avval o'z maydoningizga tushishi shart"
          );
        }
        receiverSideBounces += 1;
        if (touchedNetOnServe && receiverSideBounces === 1) {
          events.push("let_serve");
          return {
            state: prepareNextServe(
              {
                ...state,
                skittlesPins,
                leftSwingTimer,
                rightSwingTimer,
                leftSuper,
                rightSuper,
              },
              state.leftScore,
              state.rightScore,
              "LET! To'p to'rga tegdi — qayta uzatish"
            ),
            events,
          };
        }
        if (receiverSideBounces >= 2) {
          return awardPoint(
            state.currentServer,
            "Eys! Raqib uzatishni qaytara olmadi"
          );
        }
        phase = "rally";
        rallyBouncesOnTarget = 1;
      }
    } else if (phase === "rally") {
      if (bouncedSide === lastHitter) {
        const opp: PlayerSide = lastHitter === "left" ? "right" : "left";
        return awardPoint(opp, "Xato: to'p o'z maydoningizga tushdi");
      }

      // Mini-O'yin natijasini tekshirish (o'yinchi raqib stoliga tushirganda!)
      if (bouncedSide === "right" && lastHitter === "left" && rallyBouncesOnTarget === 0) {
        if (state.miniGame === "accuracy" && accuracyTarget) {
          const d = Math.hypot(
            ballX - accuracyTarget.x,
            ballZ - accuracyTarget.z
          );
          if (d <= accuracyTarget.radius) {
            arcadeStreak += 1;
            arcadeBestStreak = Math.max(arcadeBestStreak, arcadeStreak);
            const mult = Math.min(4, 1 + Math.floor((arcadeStreak - 1) / 2));
            const isBull = d <= accuracyTarget.radius * 0.38;
            const basePts = isBull
              ? 300
              : d <= accuracyTarget.radius * 0.72
                ? 150
                : 75;
            const gained = basePts * mult;
            arcadeScore += gained;
            shotCallout = isBull
              ? `🎯 BULLSEYE +${gained}!`
              : `🎯 +${gained} (${mult}x)`;
            events.push(isBull ? "target_bullseye" : "target_hit");
            accuracyTarget = createNextAccuracyTarget(
              arcadeScore + arcadeStreak + Math.round(ballX * 100)
            );
          } else {
            arcadeStreak = 0;
            shotCallout = "Nishondan chetga";
          }
        } else if (state.miniGame === "half_table") {
          const inLane =
            halfTableLane === "left" ? ballZ <= 0.03 : ballZ >= -0.03;
          if (!inLane) {
            arcadeStreak = 0;
            shotCallout = "❌ YORUG' YO'LAKDAN CHIQDI!";
            return awardPoint("right", "❌ Yarim stol chizig'idan chiqdingiz!");
          }
          arcadeStreak += 1;
          arcadeBestStreak = Math.max(arcadeBestStreak, arcadeStreak);
          const gained = 100 + arcadeStreak * 25;
          arcadeScore += gained;
          if (arcadeStreak % 4 === 0) {
            halfTableLane = halfTableLane === "left" ? "right" : "left";
            shotCallout = `🔄 YO'LAK ALMASHTI! +${gained}`;
          } else {
            shotCallout = `🟦 +${gained} (${arcadeStreak}x)`;
          }
          events.push("target_hit");
        }
      }

      rallyBouncesOnTarget += 1;
      if (rallyBouncesOnTarget >= 2) {
        const scorer =
          lastHitter ?? (bouncedSide === "left" ? "right" : "left");
        return awardPoint(
          scorer,
          state.miniGame === "skittles" ? "Zarba bajarildi!" : "To'p 2 marta sakradi!"
        );
      }
    }
  }

  // 3. Raketka zarbasi (Swipe + Bat Stats + Boost)
  const checkPaddleStrike = (side: PlayerSide): boolean => {
    if (lastHitter === side) return false;
    if (phase === "serve_flight") return false;
    if (rallyBouncesOnTarget < 1) return false;

    const swingTimer = side === "left" ? leftSwingTimer : rightSwingTimer;
    const swingKind =
      side === "left" ? state.leftSwingKind : state.rightSwingKind;
    if (swingTimer <= 0) return false;

    const controlFactor = side === "left" ? leftBatStats.control : 1;
    const reachX = PADDLE_HIT_REACH_X * (0.94 + controlFactor * 0.14);
    const halfWidth = PADDLE_HIT_HALF_WIDTH * (0.94 + controlFactor * 0.14);

    const px = side === "left" ? state.leftPaddleX : state.rightPaddleX;
    const pz = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;
    const pVZ = side === "left" ? leftPaddleVZ : rightPaddleVZ;
    const tilt = side === "left" ? state.leftPaddleTilt : state.rightPaddleTilt;
    const pendingSwipe =
      side === "left" ? state.leftPendingSwipe : state.rightPendingSwipe;
    const sideInput =
      pendingSwipe?.sideSpinInput ??
      (side === "left" ? leftSideSpinInput : rightSideSpinInput);

    const movingTowardPaddle = side === "left" ? ballVX < 0 : ballVX > 0;
    if (!movingTowardPaddle) return false;

    const inX = Math.abs(ballX - px) <= reachX;
    const inZ = Math.abs(ballZ - pz) <= halfWidth;
    const inY = ballY >= PADDLE_HIT_MIN_Y && ballY <= PADDLE_HIT_MAX_Y;
    if (!inX || !inZ || !inY) return false;

    const meter = side === "left" ? leftSuper : rightSuper;
    const isSuper =
      state.boostEnabled && swingKind === "super" && meter >= SUPER_MAX;
    const effectiveKind: SwingKind = isSuper
      ? "super"
      : swingKind === "soft"
        ? "soft"
        : "power";

    const dir = side === "left" ? 1 : -1;
    const batSpeed = side === "left" ? leftBatStats.speed : 1;
    const batSpin = side === "left" ? leftBatStats.spin : 1;
    const offsetZ = Math.max(-1, Math.min(1, (ballZ - pz) / halfWidth));
    const swingFactor = Math.min(1.5, Math.abs(pVZ) * 0.25);

    const topspinBias = pendingSwipe?.topspinBias ?? tilt;
    const baseTopspin =
      effectiveKind === "super" ? 30 : effectiveKind === "soft" ? -8 : 14;
    const incomingTopspin = dir * spinZ;
    const nextTopspin =
      (baseTopspin + topspinBias * 28 + incomingTopspin * 0.2) * batSpin;
    const nextSpinZ = clampSpin(-dir * nextTopspin);
    const nextSpinY = clampSpin(
      -dir * (pVZ * 8.5 + offsetZ * 9 + sideInput * 30) * batSpin
    );
    const nextSpinX = clampSpin(nextSpinY * 0.35);

    const swipePower = pendingSwipe?.powerScale ?? 1.0;
    const highBallSmash =
      ballY >= TABLE_SURFACE_Y + 0.26 &&
      effectiveKind !== "soft" &&
      swipePower >= 1.08;

    let speedX = (4.6 + swingFactor * 0.75) * swipePower * batSpeed;
    let targetX =
      dir *
      (0.88 +
        Math.min(0.45, Math.abs(swipePower - 0.8) * 0.45) +
        (pendingSwipe?.depthBias ?? 0));
    targetX =
      dir > 0
        ? Math.max(0.35, Math.min(1.26, targetX))
        : Math.min(-0.35, Math.max(-1.26, targetX));

    let aimZ =
      pendingSwipe?.aimZ !== undefined
        ? pendingSwipe.aimZ * (TABLE_HALF_WIDTH - 0.1)
        : ballZ + offsetZ * 0.65 + pVZ * 0.14;
    let clearance = highBallSmash ? 0.025 : 0.036;

    if (effectiveKind === "soft") {
      speedX = (2.75 + Math.abs(offsetZ) * 0.22) * Math.min(1.05, batSpeed);
      if (pendingSwipe?.depthBias === undefined) {
        targetX = dir * (0.58 + Math.abs(offsetZ) * 0.16);
      }
      if (pendingSwipe?.aimZ === undefined) {
        aimZ = ballZ + offsetZ * 0.34 + pVZ * 0.08;
      }
      clearance = 0.095;
    } else if (effectiveKind === "super") {
      speedX = (6.35 + swingFactor * 0.5) * batSpeed;
      targetX = dir * 1.12;
      clearance = 0.022;
    }

    if (side === "right" && state.miniGame !== "none") {
      // Wiff Waff mini-o'yinlarda markazga qulay va barqaror qaytaradi
      speedX = 2.75;
      targetX = -0.85;
      aimZ = 0;
      clearance = 0.1;
    } else if (side === "right" && botRightDifficulty) {
      const botProfile = BOT_PROFILES[botRightDifficulty];
      if (botProfile.aimCounterOffset > 0) {
        const awayZ = state.leftPaddleZ >= 0 ? -0.58 : 0.58;
        aimZ =
          aimZ * (1 - botProfile.aimCounterOffset) +
          awayZ * botProfile.aimCounterOffset;
      }
    }

    const shot = computeBallisticShot(
      ballX,
      ballY,
      ballZ,
      targetX,
      aimZ,
      speedX,
      nextSpinY,
      nextSpinZ,
      clearance
    );

    ballVX = shot.ballVX;
    ballVY = shot.ballVY;
    ballVZ = shot.ballVZ;
    spinX = nextSpinX;
    spinY = nextSpinY;
    spinZ = nextSpinZ;
    ballX = px + dir * (PADDLE_HIT_REACH_X * 0.52);
    lastHitter = side;
    rallyBouncesOnTarget = 0;
    superShotActive = isSuper;

    if (side === "left") {
      if (isSuper) shotCallout = "⚡ BOOST SMASH!";
      else if (highBallSmash) shotCallout = "💥 SMASH!";
      else if (Math.abs(nextSpinY) > 18) shotCallout = "🌀 EGRI ZARBA!";
      else if (nextTopspin > 22) shotCallout = "🔥 TOPSPIN!";
      else if (nextTopspin < -10) shotCallout = "❄️ KESMA!";
      else shotCallout = "";
    }

    if (side === "left") {
      leftSwingTimer = 0;
      if (state.boostEnabled) {
        leftSuper = isSuper
          ? 0
          : Math.min(SUPER_MAX, leftSuper + SUPER_HIT_CHARGE);
      }
    } else {
      rightSwingTimer = 0;
      if (state.boostEnabled) {
        rightSuper = isSuper
          ? 0
          : Math.min(SUPER_MAX, rightSuper + SUPER_HIT_CHARGE);
      }
    }

    events.push(
      side === "left"
        ? effectiveKind === "super"
          ? "paddle_left_super"
          : effectiveKind === "soft"
            ? "paddle_left_soft"
            : "paddle_left_power"
        : effectiveKind === "super"
          ? "paddle_right_super"
          : effectiveKind === "soft"
            ? "paddle_right_soft"
            : "paddle_right_power"
    );
    return true;
  };

  if (!checkPaddleStrike("left")) {
    checkPaddleStrike("right");
  }

  // 4. Polga tushish yoki chiziqdan chiqish (Out!)
  if (ballY - BALL_RADIUS <= 0) {
    ballY = BALL_RADIUS;
    if (phase === "serve_flight") {
      const opp: PlayerSide = state.currentServer === "left" ? "right" : "left";
      if (serverSideBounces === 1 && receiverSideBounces === 1) {
        return awardPoint(state.currentServer, "Raqib uzatishni qaytara olmadi!");
      }
      return awardPoint(opp, "Uzatish stoldan tashqariga (Out) ketdi");
    }

    const striker = lastHitter;
    if (!striker) {
      return awardPoint("right", "To'p maydondan chiqib ketdi");
    }
    const opponent: PlayerSide = striker === "left" ? "right" : "left";
    if (rallyBouncesOnTarget === 1) {
      return awardPoint(striker, "Ajoyib zarba! Raqib ulgurmadi");
    }
    return awardPoint(opponent, "Out! To'p stolga tegmasdan tashqariga chiqdi");
  }

  if (Math.abs(ballZ) > 2.05 || Math.abs(ballX) > 2.35) {
    const striker = lastHitter ?? state.currentServer;
    const opponent: PlayerSide = striker === "left" ? "right" : "left";
    if (rallyBouncesOnTarget === 1 && phase === "rally") {
      return awardPoint(
        striker,
        superShotActive ? "⚡ SUPER BOOST OCHKOSI!" : "Kuchli burchak zarbasi!"
      );
    }
    return awardPoint(opponent, "Out! To'p tashqariga chiqdi");
  }

  return {
    state: {
      ...state,
      skittlesPins,
      accuracyTarget,
      halfTableLane,
      arcadeScore,
      arcadeStreak,
      arcadeBestStreak,
      shotCallout,
      ballX,
      ballY,
      ballZ,
      ballVX,
      ballVY,
      ballVZ,
      spinX,
      spinY,
      spinZ,
      leftSwingTimer,
      rightSwingTimer,
      leftSuper,
      rightSuper,
      superShotActive,
      phase,
      lastHitter,
      serverSideBounces,
      receiverSideBounces,
      rallyBouncesOnTarget,
      touchedNetOnServe,
      spinLabel: describeSpin(ballVX, spinY, spinZ),
    },
    events,
  };
};
