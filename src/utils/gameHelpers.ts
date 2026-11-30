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
export const PADDLE_HIT_HALF_WIDTH = 0.22;
export const PADDLE_HIT_REACH_X = 0.24;
export const PADDLE_HIT_MIN_Y = TABLE_SURFACE_Y - 0.12;
export const PADDLE_HIT_MAX_Y = TABLE_SURFACE_Y + 0.72;

export const PADDLE_MOVE_SPEED = 2.45; // m/s
export const BOT_MOVE_SPEED = 1.95; // m/s
export const GRAVITY = 8.8; // m/s^2
export const MAGNUS_COEFF = 0.0082; // Aylanish (Magnus effekti) koeffitsienti
export const TABLE_RESTITUTION = 0.86;
export const WINNING_SCORE = 11;

export const SWING_WINDOW = 0.24;
export const SLOW_MO_DURATION = 1.85;
export const SLOW_MO_SCALE = 0.22;

// Super Udar qoidasi: ochko olib to'lish === to'pga teginish bilan to'lish * 2
export const SUPER_HIT_CHARGE = 15;
export const SUPER_POINT_CHARGE = SUPER_HIT_CHARGE * 2; // 30
export const SUPER_MAX = 100;

export type PlayerSide = "left" | "right";
export type SwingKind = "power" | "soft" | "super";
export type PlayPhase = "serve_ready" | "serve_flight" | "rally" | "point_over";
export type BotDifficulty = "very_easy" | "easy" | "medium" | "hard" | "expert";
export type SpinPreset = "normal" | "topspin" | "backspin" | "side_left" | "side_right";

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
    description: "Juda sekin harakatlanadi va faqat yumshoq qaytaradi",
    moveSpeed: 1.05,
    reactionX: 0.28,
    aimNoise: 0.15,
    powerChance: 0.05,
    superChance: 0,
    aimCounterOffset: 0,
    serveDelay: 1.25,
    spinSkill: 0,
  },
  easy: {
    label: "Easy",
    description: "Sekinroq reaksiya va kichik xatoliklar bilan o'ynaydi",
    moveSpeed: 1.45,
    reactionX: -0.05,
    aimNoise: 0.085,
    powerChance: 0.25,
    superChance: 0.15,
    aimCounterOffset: 0.15,
    serveDelay: 1.05,
    spinSkill: 0.2,
  },
  medium: {
    label: "Medium",
    description: "Muvozanatli tezlik, yengil burash va o'rtacha aniqlik",
    moveSpeed: 1.95,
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
    description: "Tezkor reaksiya, burchaklarga kuchli va burilgan zarbalar",
    moveSpeed: 2.55,
    reactionX: -1.45,
    aimNoise: 0.015,
    powerChance: 0.8,
    superChance: 0.75,
    aimCounterOffset: 0.65,
    serveDelay: 0.65,
    spinSkill: 0.8,
  },
  expert: {
    label: "Expert",
    description: "Pro daraja: to'pni oldindan bashorat qiladi, kuchli burash va Super Udar",
    moveSpeed: 3.25,
    reactionX: -1.8,
    aimNoise: 0.003,
    powerChance: 0.9,
    superChance: 1.0,
    aimCounterOffset: 0.9,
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
  | "let_serve";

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
  leftPaddleTilt: number; // -1 (kesma/backspin) .. +1 (topspin)
  rightPaddleTilt: number;
  leftSwingTimer: number;
  rightSwingTimer: number;
  leftSwingKind: SwingKind;
  rightSwingKind: SwingKind;
  leftSuper: number;
  rightSuper: number;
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
  winner: PlayerSide | null;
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

const clampSpin = (s: number): number => Math.max(-52, Math.min(52, s));

export const describeSpin = (
  ballVX: number,
  spinY: number,
  spinZ: number
): string => {
  const dir = ballVX >= 0 ? 1 : -1;
  const topspin = -dir * spinZ;
  if (Math.abs(spinY) > 18 && Math.abs(spinY) >= Math.abs(topspin)) {
    return spinY > 0 ? "🌀 Chapga burish" : "🌀 O'ngga burish";
  }
  if (topspin > 16) return "🔥 Topspin";
  if (topspin < -12) return "❄️ Kesma (Backspin)";
  return "Tekis";
};

/**
 * ITTF qoidasi: har bir o'yinchi ketma-ket 2 marta uzatadi;
 * 10:10 (Deuce) dan boshlab har 1 ochkoda almashadi.
 */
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

// Backwards-compatible alias
export const getMatchWinner = getSetWinner;

export const initialGameState = (
  firstServer: PlayerSide = "left",
  bestOf: 1 | 3 = 1
): GameState => {
  const startX = firstServer === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET;
  return {
    ballX: startX + (firstServer === "left" ? 0.14 : -0.14),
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
    leftSuper: 0,
    rightSuper: 0,
    superShotActive: false,
    leftScore: 0,
    rightScore: 0,
    leftSets: 0,
    rightSets: 0,
    bestOf,
    currentSet: 1,
    firstServer,
    currentServer: firstServer,
    phase: "serve_ready",
    lastHitter: null,
    serverSideBounces: 0,
    receiverSideBounces: 0,
    rallyBouncesOnTarget: 0,
    touchedNetOnServe: false,
    pointPauseTimer: 0,
    serveBotTimer: 0.9,
    lastEventText:
      firstServer === "left"
        ? "Chap o'yinchi uzatadi"
        : "O'ng o'yinchi uzatadi",
    spinLabel: "Tekis",
    winner: null,
  };
};

const prepareNextServe = (
  state: GameState,
  leftScore: number,
  rightScore: number,
  reasonText: string
): GameState => {
  const nextServer = computeCurrentServer(
    leftScore,
    rightScore,
    state.firstServer
  );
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
    serveBotTimer: 0.85,
    lastEventText: reasonText,
    spinLabel: "Tekis",
  };
};

export const triggerPaddleSwing = (
  state: GameState,
  side: PlayerSide,
  kind: SwingKind,
  sideSpinBias = 0
): GameState => {
  const meter = side === "left" ? state.leftSuper : state.rightSuper;
  const resolvedKind: SwingKind =
    kind === "super" && meter < SUPER_MAX ? "power" : kind;

  if (side === "left") {
    return {
      ...state,
      leftSwingTimer: SWING_WINDOW,
      leftSwingKind: resolvedKind,
      leftPaddleTilt:
        sideSpinBias !== 0 ? state.leftPaddleTilt : state.leftPaddleTilt,
    };
  }
  return {
    ...state,
    rightSwingTimer: SWING_WINDOW,
    rightSwingKind: resolvedKind,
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
  let speedX = Math.max(2.2, Math.min(7.2, flightSpeedX));
  let t = distX / speedX;

  // Magnus kuchini hisobga olib vertikal va gorizontal tezlikni moslash
  const effGravity = GRAVITY - spinZ * (dir * speedX) * MAGNUS_COEFF;
  const safeGravity = Math.max(4.5, Math.min(13.5, effGravity));

  const tNet = Math.abs(0 - fromX) / speedX;
  const minPeakClearance = NET_TOP_Y + BALL_RADIUS + netClearanceOffset;
  let vy =
    (TABLE_SURFACE_Y + BALL_RADIUS - fromY + 0.5 * safeGravity * t * t) / t;

  const yAtNet = fromY + vy * tNet - 0.5 * safeGravity * tNet * tNet;
  if (yAtNet < minPeakClearance) {
    const boost = (minPeakClearance - yAtNet) / Math.max(0.1, tNet);
    vy += boost + 0.14;
    speedX *= 0.94;
  }

  t = distX / speedX;
  // Sidespin Magnus burilishini qisman oldindan qo'shib, qolgan qismini havoda burish
  const vz = (targetZ - fromZ) / t + (spinY * dir * speedX * MAGNUS_COEFF * t) * 0.18;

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
  sideSpinInput = 0
): StepResult => {
  if (
    state.phase !== "serve_ready" ||
    state.currentServer !== side ||
    state.winner
  ) {
    return { state, events: [] };
  }

  const meter = side === "left" ? state.leftSuper : state.rightSuper;
  const isSuper = kind === "super" && meter >= SUPER_MAX;
  const resolvedKind: SwingKind = isSuper
    ? "super"
    : kind === "soft"
      ? "soft"
      : "power";

  const dir = side === "left" ? 1 : -1;
  const paddleX = side === "left" ? state.leftPaddleX : state.rightPaddleX;
  const paddleZ = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;
  const paddleTilt =
    side === "left" ? state.leftPaddleTilt : state.rightPaddleTilt;

  const startX = paddleX + dir * 0.14;
  const startY = TABLE_SURFACE_Y + 0.24;
  const startZ = paddleZ;

  const ownBounceX = resolvedKind === "soft" ? -dir * 0.55 : -dir * 0.7;
  const ownBounceZ = Math.max(
    -TABLE_HALF_WIDTH + 0.16,
    Math.min(TABLE_HALF_WIDTH - 0.16, paddleZ * 0.5 + aimBias * 0.25)
  );
  const flightTimeToOwn = resolvedKind === "soft" ? 0.26 : 0.21;
  const vx = (ownBounceX - startX) / flightTimeToOwn;
  const vz = (ownBounceZ - startZ) / flightTimeToOwn;
  const vy =
    (TABLE_SURFACE_Y +
      BALL_RADIUS -
      startY +
      0.5 * GRAVITY * flightTimeToOwn * flightTimeToOwn) /
    flightTimeToOwn;

  const topspin =
    (resolvedKind === "super" ? 26 : resolvedKind === "soft" ? -8 : 12) +
    paddleTilt * 24;
  const spinZ = clampSpin(-dir * topspin);
  const spinY = clampSpin(-dir * sideSpinInput * 26);
  const spinX = clampSpin(spinY * 0.35);

  const nextLeftSuper =
    side === "left"
      ? isSuper
        ? 0
        : Math.min(SUPER_MAX, state.leftSuper + SUPER_HIT_CHARGE)
      : state.leftSuper;
  const nextRightSuper =
    side === "right"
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
        ? "⚡ SUPER UZATISH!"
        : resolvedKind === "soft"
          ? "Sekin uzatish amalga oshirildi"
          : "Tezkor uzatish!",
      spinLabel: describeSpin(vx, spinY, spinZ),
    },
    events: [soundEv],
  };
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

  const comingToBot =
    (botSide === "right" && state.ballVX > 0) ||
    (botSide === "left" && state.ballVX < 0);

  const shouldTrack =
    comingToBot &&
    (botSide === "right"
      ? state.ballX >= profile.reactionX
      : state.ballX <= -profile.reactionX);

  let desiredZ = 0;
  if (state.phase === "serve_ready" && state.currentServer === botSide) {
    desiredZ = 0.28 * Math.sin(Date.now() * 0.002);
  } else if (shouldTrack) {
    const timeToBot =
      Math.abs(curX - state.ballX) / Math.max(0.8, Math.abs(state.ballVX));
    // Hard/Expert botlar sidespin burilishini ham taxmin qiladi
    const curveShift = -state.spinY * state.ballVX * MAGNUS_COEFF * 0.5 * timeToBot * timeToBot;
    const predictedZ =
      difficulty === "hard" || difficulty === "expert"
        ? state.ballZ +
          state.ballVZ * Math.min(0.45, timeToBot * 0.65) +
          curveShift * 0.5
        : state.ballZ;
    const wobble = Math.sin(Date.now() * 0.0035) * profile.aimNoise;
    desiredZ = clampPaddleZ(predictedZ + wobble);
  }

  const dz = desiredZ - curZ;
  const maxStep = profile.moveSpeed * dt;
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
    Math.abs(state.ballZ - nextZ) <= PADDLE_HIT_HALF_WIDTH
  ) {
    if (botSuper >= SUPER_MAX && Math.random() < profile.superChance) {
      swingKind = "super";
    } else {
      swingKind = Math.random() < profile.powerChance ? "power" : "soft";
    }
  }

  const botTilt =
    profile.spinSkill *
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
  rightSideSpinInput = 0
): StepResult => {
  const dt = Math.min(0.033, Math.max(0.001, dtRaw));
  const events: SoundEvent[] = [];

  let leftSwingTimer = Math.max(0, state.leftSwingTimer - dt);
  let rightSwingTimer = Math.max(0, state.rightSwingTimer - dt);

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
    return { state: { ...state, leftSwingTimer, rightSwingTimer }, events };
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
  } = state;

  const prevX = ballX;

  // Haqiqiy 3D Magnus kuchi (burilgan to'p havoda egiladi va pastga/yuqoriga tortiladi!)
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
    let leftScore = state.leftScore + (winnerSide === "left" ? 1 : 0);
    let rightScore = state.rightScore + (winnerSide === "right" ? 1 : 0);

    const nextLeftSuper =
      winnerSide === "left"
        ? Math.min(SUPER_MAX, leftSuper + SUPER_POINT_CHARGE)
        : leftSuper;
    const nextRightSuper =
      winnerSide === "right"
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
        // Keyingi setga o'tish (ITTF bo'yicha birinchi uzatuvchi almashadi)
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
        phase: "point_over",
        pointPauseTimer: SLOW_MO_DURATION,
        lastEventText: finalReason,
        winner: matchWinner,
      },
      events,
    };
  };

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
    if (ballY >= NET_TOP_Y - 0.038) {
      ballVX *= 0.58;
      ballVY = Math.max(0.8, Math.abs(ballVY) * 0.4);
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

  // 2. Stol yuzasiga urilish + Spin ta'siri
  const onTableSurface =
    Math.abs(ballX) <= TABLE_HALF_LENGTH &&
    Math.abs(ballZ) <= TABLE_HALF_WIDTH;

  if (onTableSurface && ballY - BALL_RADIUS <= TABLE_SURFACE_Y && ballVY < 0) {
    ballY = TABLE_SURFACE_Y + BALL_RADIUS;

    const dir = ballVX >= 0 ? 1 : -1;
    const topspinAmt = -dir * spinZ; // >0 topspin, <0 backspin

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
          state.leftSwingKind === "super" || state.rightSwingKind === "super"
            ? 4.6
            : state.leftSwingKind === "soft" || state.rightSwingKind === "soft"
              ? 2.55
              : 3.35;
        const targetX = serveDir * (speedX < 2.8 ? 0.62 : 0.9);
        const targetZ = Math.max(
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
      rallyBouncesOnTarget += 1;
      if (rallyBouncesOnTarget >= 2) {
        const scorer =
          lastHitter ?? (bouncedSide === "left" ? "right" : "left");
        return awardPoint(scorer, "To'p 2 marta sakradi!");
      }
    }
  }

  // 3. Raketka zarbasi + Raketkani burib to'pni aylantirish
  const checkPaddleStrike = (side: PlayerSide): boolean => {
    if (lastHitter === side) return false;
    if (phase === "serve_flight") return false;
    if (rallyBouncesOnTarget < 1) return false;

    const swingTimer = side === "left" ? leftSwingTimer : rightSwingTimer;
    const swingKind =
      side === "left" ? state.leftSwingKind : state.rightSwingKind;
    if (swingTimer <= 0) return false;

    const px = side === "left" ? state.leftPaddleX : state.rightPaddleX;
    const pz = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;
    const pVZ = side === "left" ? leftPaddleVZ : rightPaddleVZ;
    const tilt = side === "left" ? state.leftPaddleTilt : state.rightPaddleTilt;
    const sideInput = side === "left" ? leftSideSpinInput : rightSideSpinInput;

    const movingTowardPaddle = side === "left" ? ballVX < 0 : ballVX > 0;
    if (!movingTowardPaddle) return false;

    const inX = Math.abs(ballX - px) <= PADDLE_HIT_REACH_X;
    const inZ = Math.abs(ballZ - pz) <= PADDLE_HIT_HALF_WIDTH;
    const inY = ballY >= PADDLE_HIT_MIN_Y && ballY <= PADDLE_HIT_MAX_Y;
    if (!inX || !inZ || !inY) return false;

    const meter = side === "left" ? leftSuper : rightSuper;
    const isSuper = swingKind === "super" && meter >= SUPER_MAX;
    const effectiveKind: SwingKind = isSuper
      ? "super"
      : swingKind === "soft"
        ? "soft"
        : "power";

    const dir = side === "left" ? 1 : -1;
    const offsetZ = Math.max(
      -1,
      Math.min(1, (ballZ - pz) / PADDLE_HIT_HALF_WIDTH)
    );
    const swingFactor = Math.min(1.5, Math.abs(pVZ) * 0.25);

    // Yangi aylanishni hisoblash: raketka burilishi (tilt) + yon harakat (pVZ) + kiruvchi aylanish
    const baseTopspin =
      effectiveKind === "super" ? 30 : effectiveKind === "soft" ? -8 : 14;
    const incomingTopspin = dir * spinZ; // raqibning topspin/kesmasi qisman qaytadi
    const nextTopspin = baseTopspin + tilt * 28 + incomingTopspin * 0.2;
    const nextSpinZ = clampSpin(-dir * nextTopspin);
    const nextSpinY = clampSpin(
      -dir * (pVZ * 9.5 + offsetZ * 10 + sideInput * 28)
    );
    const nextSpinX = clampSpin(nextSpinY * 0.35);

    let speedX = 4.65 + swingFactor * 0.85;
    let targetX =
      dir *
      (0.88 + Math.min(0.45, swingFactor * 0.28 + Math.abs(offsetZ) * 0.14));
    let aimZ = ballZ + offsetZ * 0.65 + pVZ * 0.15;
    let clearance = 0.035;

    if (effectiveKind === "soft") {
      speedX = 2.75 + Math.abs(offsetZ) * 0.25;
      targetX = dir * (0.58 + Math.abs(offsetZ) * 0.18);
      aimZ = ballZ + offsetZ * 0.36 + pVZ * 0.08;
      clearance = 0.095;
    } else if (effectiveKind === "super") {
      speedX = 6.4 + swingFactor * 0.6;
      targetX = dir * (1.06 + Math.min(0.24, Math.abs(offsetZ) * 0.12));
      aimZ = ballZ + offsetZ * 0.56 + pVZ * 0.12;
      clearance = 0.022;
    }

    if (side === "right" && botRightDifficulty) {
      const botProfile = BOT_PROFILES[botRightDifficulty];
      if (botProfile.aimCounterOffset > 0) {
        const awayZ = state.leftPaddleZ >= 0 ? -0.56 : 0.56;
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
      leftSwingTimer = 0;
      leftSuper = isSuper
        ? 0
        : Math.min(SUPER_MAX, leftSuper + SUPER_HIT_CHARGE);
    } else {
      rightSwingTimer = 0;
      rightSuper = isSuper
        ? 0
        : Math.min(SUPER_MAX, rightSuper + SUPER_HIT_CHARGE);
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

  // 4. Polga tushish yoki yon/orqa chegaradan chiqish (Out!)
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
        superShotActive ? "⚡ SUPER UDAR OCHKOSI!" : "Kuchli burchak zarbasi!"
      );
    }
    return awardPoint(opponent, "Out! To'p tashqariga chiqdi");
  }

  return {
    state: {
      ...state,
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
