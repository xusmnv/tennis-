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
export const PADDLE_HIT_HALF_WIDTH = 0.17;
export const PADDLE_HIT_REACH_X = 0.16;
export const PADDLE_HIT_MIN_Y = TABLE_SURFACE_Y - 0.1;
export const PADDLE_HIT_MAX_Y = TABLE_SURFACE_Y + 0.65;

export const PADDLE_MOVE_SPEED = 2.35; // m/s
export const BOT_MOVE_SPEED = 2.05; // m/s
export const GRAVITY = 8.8; // m/s^2
export const TABLE_RESTITUTION = 0.86;
export const WINNING_SCORE = 11;

export type PlayerSide = "left" | "right";
export type CharacterGender = "male" | "female";
export type PlayPhase = "serve_ready" | "serve_flight" | "rally" | "point_over";
export type SoundEvent =
  | "paddle_left"
  | "paddle_right"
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
  leftPaddleX: number;
  leftPaddleZ: number;
  rightPaddleX: number;
  rightPaddleZ: number;
  leftScore: number;
  rightScore: number;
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

export const getMatchWinner = (
  leftScore: number,
  rightScore: number
): PlayerSide | null => {
  if (leftScore >= WINNING_SCORE && leftScore - rightScore >= 2) return "left";
  if (rightScore >= WINNING_SCORE && rightScore - leftScore >= 2) return "right";
  return null;
};

export const initialGameState = (
  firstServer: PlayerSide = "left"
): GameState => {
  const startX = firstServer === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET;
  return {
    ballX: startX + (firstServer === "left" ? 0.14 : -0.14),
    ballY: TABLE_SURFACE_Y + 0.22,
    ballZ: 0,
    ballVX: 0,
    ballVY: 0,
    ballVZ: 0,
    leftPaddleX: -PADDLE_X_OFFSET,
    leftPaddleZ: 0,
    rightPaddleX: PADDLE_X_OFFSET,
    rightPaddleZ: 0,
    leftScore: 0,
    rightScore: 0,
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
        ? "Chap o'yinchi uzatadi (Click yoki Space)"
        : "O'ng o'yinchi uzatadi",
    winner: null,
  };
};

const prepareNextServe = (
  state: GameState,
  leftScore: number,
  rightScore: number,
  reasonText: string
): GameState => {
  const winner = getMatchWinner(leftScore, rightScore);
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
    leftScore,
    rightScore,
    currentServer: nextServer,
    phase: winner ? "point_over" : "serve_ready",
    lastHitter: null,
    serverSideBounces: 0,
    receiverSideBounces: 0,
    rallyBouncesOnTarget: 0,
    touchedNetOnServe: false,
    pointPauseTimer: 0,
    serveBotTimer: 0.85,
    lastEventText: reasonText,
    winner,
  };
};

/**
 * To'pni balistik egri chiziq bilan raqib stoliga qarab urish:
 * haqiqiy gravitatsiya bilan to'rdan oshib o'tadi va stol chetidan tashqariga urilsa Out bo'ladi.
 */
const computeBallisticShot = (
  fromX: number,
  fromY: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
  flightSpeedX: number
) => {
  const dir = targetX > fromX ? 1 : -1;
  const distX = Math.max(0.45, Math.abs(targetX - fromX));
  let speedX = Math.max(2.3, Math.min(5.6, flightSpeedX));
  let t = distX / speedX;

  // To'rdan oshib o'tish uchun minimal parvoz vaqti
  const tNet = Math.abs(0 - fromX) / speedX;
  const minPeakClearance = NET_TOP_Y + BALL_RADIUS + 0.04;
  let vy =
    (TABLE_SURFACE_Y + BALL_RADIUS - fromY + 0.5 * GRAVITY * t * t) / t;

  const yAtNet = fromY + vy * tNet - 0.5 * GRAVITY * tNet * tNet;
  if (yAtNet < minPeakClearance) {
    // Biroz balandroq yoy beramiz (yoki tezlikni ozgina kamaytiramiz)
    const boost = (minPeakClearance - yAtNet) / Math.max(0.12, tNet);
    vy += boost + 0.15;
    speedX *= 0.94;
  }

  t = distX / speedX;
  const vz = (targetZ - fromZ) / t;

  return {
    ballVX: dir * speedX,
    ballVY: vy,
    ballVZ: vz,
  };
};

export const launchServe = (
  state: GameState,
  side: PlayerSide,
  aimBias = 0
): StepResult => {
  if (state.phase !== "serve_ready" || state.currentServer !== side || state.winner) {
    return { state, events: [] };
  }

  const dir = side === "left" ? 1 : -1;
  const paddleX = side === "left" ? state.leftPaddleX : state.rightPaddleX;
  const paddleZ = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;

  const startX = paddleX + dir * 0.14;
  const startY = TABLE_SURFACE_Y + 0.24;
  const startZ = paddleZ;

  // Haqiqiy uzatish: avval o'z yarim stoliga uriladi (~0.62 m to'rdan oldin), so'ng to'rdan oshib raqib yarmiga tushadi
  const ownBounceX = -dir * 0.68;
  const ownBounceZ = Math.max(
    -TABLE_HALF_WIDTH + 0.16,
    Math.min(TABLE_HALF_WIDTH - 0.16, paddleZ * 0.5 + aimBias * 0.25)
  );
  const flightTimeToOwn = 0.23;
  const vx = (ownBounceX - startX) / flightTimeToOwn;
  const vz = (ownBounceZ - startZ) / flightTimeToOwn;
  const vy =
    (TABLE_SURFACE_Y +
      BALL_RADIUS -
      startY +
      0.5 * GRAVITY * flightTimeToOwn * flightTimeToOwn) /
    flightTimeToOwn;

  // Serve tezligini shunday tanlaymizki, sakragandan keyin to'rdan oshib raqib yarmiga tushsin
  return {
    state: {
      ...state,
      ballX: startX,
      ballY: startY,
      ballZ: startZ,
      ballVX: vx,
      ballVY: vy,
      ballVZ: vz,
      phase: "serve_flight",
      lastHitter: side,
      serverSideBounces: 0,
      receiverSideBounces: 0,
      rallyBouncesOnTarget: 0,
      touchedNetOnServe: false,
      lastEventText: "Uzatish amalga oshirildi!",
    },
    events: [side === "left" ? "paddle_left" : "paddle_right"],
  };
};

export const updateBotPaddle3D = (
  state: GameState,
  botSide: PlayerSide,
  dt: number
): { x: number; z: number } => {
  const curX = botSide === "left" ? state.leftPaddleX : state.rightPaddleX;
  const curZ = botSide === "left" ? state.leftPaddleZ : state.rightPaddleZ;

  const comingToBot =
    (botSide === "right" && state.ballVX > 0) ||
    (botSide === "left" && state.ballVX < 0);

  const targetZ =
    state.phase === "serve_ready" && state.currentServer === botSide
      ? 0.22 * Math.sin(performance.now() * 0.002)
      : comingToBot
        ? clampPaddleZ(state.ballZ)
        : 0;

  const dz = targetZ - curZ;
  const maxStep = BOT_MOVE_SPEED * dt;
  const nextZ =
    Math.abs(dz) <= maxStep ? targetZ : curZ + Math.sign(dz) * maxStep;

  return {
    x: clampPaddleX(curX, botSide),
    z: clampPaddleZ(nextZ),
  };
};

export const stepPhysics = (
  state: GameState,
  dtRaw: number,
  leftPaddleVZ = 0,
  rightPaddleVZ = 0
): StepResult => {
  const dt = Math.min(0.033, Math.max(0.001, dtRaw));
  const events: SoundEvent[] = [];

  if (state.winner) {
    return { state, events };
  }

  if (state.phase === "point_over") {
    const nextTimer = state.pointPauseTimer - dt;
    if (nextTimer <= 0) {
      return {
        state: prepareNextServe(
          state,
          state.leftScore,
          state.rightScore,
          state.lastEventText
        ),
        events,
      };
    }
    return {
      state: { ...state, pointPauseTimer: nextTimer },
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
        ballX: serveX + (state.currentServer === "left" ? 0.14 : -0.14),
        ballY: TABLE_SURFACE_Y + 0.22 + bob,
        ballZ: serveZ,
        serveBotTimer: Math.max(0, state.serveBotTimer - dt),
      },
      events,
    };
  }

  // Haqiqiy 3D gravitatsiya va harakat
  let {
    ballX,
    ballY,
    ballZ,
    ballVX,
    ballVY,
    ballVZ,
    phase,
    lastHitter,
    serverSideBounces,
    receiverSideBounces,
    rallyBouncesOnTarget,
    touchedNetOnServe,
  } = state;

  const prevX = ballX;
  ballVY -= GRAVITY * dt;
  const airDrag = Math.pow(0.992, dt * 60);
  ballVX *= airDrag;
  ballVZ *= airDrag;

  ballX += ballVX * dt;
  ballY += ballVY * dt;
  ballZ += ballVZ * dt;

  const awardPoint = (winnerSide: PlayerSide, reason: string): StepResult => {
    const leftScore = state.leftScore + (winnerSide === "left" ? 1 : 0);
    const rightScore = state.rightScore + (winnerSide === "right" ? 1 : 0);
    events.push(winnerSide === "left" ? "point_left" : "point_right");

    const matchWinner = getMatchWinner(leftScore, rightScore);
    return {
      state: {
        ...state,
        ballX,
        ballY,
        ballZ,
        ballVX,
        ballVY,
        ballVZ,
        leftScore,
        rightScore,
        phase: "point_over",
        pointPauseTimer: matchWinner ? 0 : 1.05,
        lastEventText: reason,
        winner: matchWinner,
      },
      events,
    };
  };

  // 1. To'r bilan to'qnashuv (x = 0)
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
      // To'rning yuqori lentasiga tegdi
      ballVX *= 0.58;
      ballVY = Math.max(0.8, Math.abs(ballVY) * 0.4);
      ballX = ballVX >= 0 ? NET_THICKNESS + 0.01 : -NET_THICKNESS - 0.01;
      if (phase === "serve_flight") {
        touchedNetOnServe = true;
      }
    } else {
      // To'rning o'ziga urilib qaytdi
      ballVX = -ballVX * 0.25;
      ballVY *= 0.35;
      ballVZ *= 0.5;
      ballX = prevX < 0 ? -NET_THICKNESS - 0.015 : NET_THICKNESS + 0.015;
    }
  }

  // 2. Stol yuzasiga urilish (FAKAT stol chegarasi ichida! Yonlarda ko'rinmas devor YO'Q!)
  const onTableSurface =
    Math.abs(ballX) <= TABLE_HALF_LENGTH &&
    Math.abs(ballZ) <= TABLE_HALF_WIDTH;

  if (onTableSurface && ballY - BALL_RADIUS <= TABLE_SURFACE_Y && ballVY < 0) {
    ballY = TABLE_SURFACE_Y + BALL_RADIUS;
    ballVY = -ballVY * TABLE_RESTITUTION;
    events.push("table_bounce");

    const bouncedSide: PlayerSide = ballX < 0 ? "left" : "right";

    if (phase === "serve_flight") {
      if (bouncedSide === state.currentServer) {
        serverSideBounces += 1;
        if (serverSideBounces > 1) {
          const opp: PlayerSide =
            state.currentServer === "left" ? "right" : "left";
          return awardPoint(opp, "Uzatish xatosi: to'p o'z maydonida 2 marta sakradi");
        }
        // Serve o'z yarmidan sakragach to'rdan oshib raqib yarmiga uchadi
        const dir = state.currentServer === "left" ? 1 : -1;
        const speedX = Math.max(3.1, Math.abs(ballVX));
        const targetX = dir * 0.85;
        const targetZ = Math.max(
          -TABLE_HALF_WIDTH + 0.14,
          Math.min(TABLE_HALF_WIDTH - 0.14, ballZ + ballVZ * 0.35)
        );
        const t = Math.abs(targetX - ballX) / speedX;
        ballVX = dir * speedX;
        ballVY =
          (TABLE_SURFACE_Y + BALL_RADIUS - ballY + 0.5 * GRAVITY * t * t) / t;
        ballVZ = (targetZ - ballZ) / t;
      } else {
        if (serverSideBounces === 0) {
          const opp: PlayerSide =
            state.currentServer === "left" ? "right" : "left";
          return awardPoint(opp, "Uzatish xatosi: avval o'z maydoningizga tushishi shart");
        }
        receiverSideBounces += 1;
        if (touchedNetOnServe && receiverSideBounces === 1) {
          events.push("let_serve");
          return {
            state: prepareNextServe(
              state,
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
        // Legal uzatish qabul qilindi -> rally bosqichi boshlanadi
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
        const scorer = lastHitter ?? (bouncedSide === "left" ? "right" : "left");
        return awardPoint(scorer, "To'p 2 marta sakradi!");
      }
    }
  }

  // 3. Raketka zarbasi (faqat to'p raqib yarmida 1 marta sakragandan keyin urish mumkin!)
  const checkPaddleStrike = (side: PlayerSide): boolean => {
    if (lastHitter === side) return false;
    if (phase === "serve_flight") return false;
    if (rallyBouncesOnTarget < 1) return false;

    const px = side === "left" ? state.leftPaddleX : state.rightPaddleX;
    const pz = side === "left" ? state.leftPaddleZ : state.rightPaddleZ;
    const pVZ = side === "left" ? leftPaddleVZ : rightPaddleVZ;

    const movingTowardPaddle = side === "left" ? ballVX < 0 : ballVX > 0;
    if (!movingTowardPaddle) return false;

    const inX = Math.abs(ballX - px) <= PADDLE_HIT_REACH_X;
    const inZ = Math.abs(ballZ - pz) <= PADDLE_HIT_HALF_WIDTH;
    const inY = ballY >= PADDLE_HIT_MIN_Y && ballY <= PADDLE_HIT_MAX_Y;

    if (!inX || !inZ || !inY) return false;

    const dir = side === "left" ? 1 : -1;
    const offsetZ = Math.max(
      -1,
      Math.min(1, (ballZ - pz) / PADDLE_HIT_HALF_WIDTH)
    );
    const swingFactor = Math.min(1.5, Math.abs(pVZ) * 0.25);

    // Z bo'ylab burchak va raketka harakati ta'siri (juda keskin burilsa Out bo'lishi mumkin!)
    const aimZ = ballZ + offsetZ * 0.62 + pVZ * 0.16;
    const targetX = dir * (0.72 + Math.min(0.62, swingFactor * 0.35 + Math.abs(offsetZ) * 0.15));
    const speedX = 3.55 + swingFactor * 1.15;

    const shot = computeBallisticShot(
      ballX,
      ballY,
      ballZ,
      targetX,
      aimZ,
      speedX
    );

    ballVX = shot.ballVX;
    ballVY = shot.ballVY;
    ballVZ = shot.ballVZ;
    ballX = px + dir * (PADDLE_HIT_REACH_X * 0.55);
    lastHitter = side;
    rallyBouncesOnTarget = 0;
    events.push(side === "left" ? "paddle_left" : "paddle_right");
    return true;
  };

  if (!checkPaddleStrike("left")) {
    checkPaddleStrike("right");
  }

  // 4. Polga tushish yoki stoldan tashqariga chiqib ketish (ko'rinmas devor yo'q!)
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

  // Agar to'p yon chiziqdan ancha uzoqqa uchib ketgan bo'lsa ham darhol Out hisoblash (uzoq kutmaslik uchun)
  if (Math.abs(ballZ) > 2.2 || Math.abs(ballX) > 2.5) {
    const striker = lastHitter ?? state.currentServer;
    const opponent: PlayerSide = striker === "left" ? "right" : "left";
    if (rallyBouncesOnTarget === 1 && phase === "rally") {
      return awardPoint(striker, "Kuchli burchak zarbasi!");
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
      phase,
      lastHitter,
      serverSideBounces,
      receiverSideBounces,
      rallyBouncesOnTarget,
      touchedNetOnServe,
    },
    events,
  };
};
