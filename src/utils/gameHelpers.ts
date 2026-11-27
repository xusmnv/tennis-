export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 400;
export const PADDLE_MARGIN = 14;
export const PADDLE_WIDTH = 12;
export const PADDLE_HEIGHT = 80;
export const BALL_SIZE = 12;
export const PADDLE_SPEED = 7;
export const BOT_SPEED = 4.6;
export const BALL_SPEED = 5;
export const MAX_BALL_SPEED = 11;
export const WINNING_SCORE = 11;

export interface GameState {
  ballX: number;
  ballY: number;
  ballVX: number;
  ballVY: number;
  leftPaddleY: number;
  rightPaddleY: number;
  leftScore: number;
  rightScore: number;
  winner: "left" | "right" | null;
}

export const clampPaddleY = (y: number): number =>
  Math.max(0, Math.min(CANVAS_HEIGHT - PADDLE_HEIGHT, y));

const createServeVelocity = (direction: 1 | -1) => {
  const angle = (Math.random() - 0.5) * (Math.PI / 3); // [-30deg, +30deg]
  return {
    ballVX: Math.cos(angle) * BALL_SPEED * direction,
    ballVY: Math.sin(angle) * BALL_SPEED,
  };
};

export const initialGameState = (): GameState => {
  const direction: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
  const { ballVX, ballVY } = createServeVelocity(direction);

  return {
    ballX: (CANVAS_WIDTH - BALL_SIZE) / 2,
    ballY: (CANVAS_HEIGHT - BALL_SIZE) / 2,
    ballVX,
    ballVY,
    leftPaddleY: (CANVAS_HEIGHT - PADDLE_HEIGHT) / 2,
    rightPaddleY: (CANVAS_HEIGHT - PADDLE_HEIGHT) / 2,
    leftScore: 0,
    rightScore: 0,
    winner: null,
  };
};

export const updateBotPaddle = (state: GameState): number => {
  const paddleCenter = state.rightPaddleY + PADDLE_HEIGHT / 2;
  const targetY =
    state.ballVX > 0
      ? state.ballY + BALL_SIZE / 2
      : CANVAS_HEIGHT / 2;
  const diff = targetY - paddleCenter;

  if (Math.abs(diff) <= 4) {
    return state.rightPaddleY;
  }

  const step = Math.sign(diff) * Math.min(BOT_SPEED, Math.abs(diff));
  return clampPaddleY(state.rightPaddleY + step);
};

export const updateBall = (state: GameState): GameState => {
  if (state.winner) {
    return state;
  }

  let {
    ballX,
    ballY,
    ballVX,
    ballVY,
    leftScore,
    rightScore,
  } = state;
  let winner: "left" | "right" | null = state.winner;
  const { leftPaddleY, rightPaddleY } = state;

  ballX += ballVX;
  ballY += ballVY;

  // Yuqori va pastki devorlardan sakrash
  if (ballY <= 0) {
    ballY = 0;
    ballVY = Math.abs(ballVY);
  } else if (ballY >= CANVAS_HEIGHT - BALL_SIZE) {
    ballY = CANVAS_HEIGHT - BALL_SIZE;
    ballVY = -Math.abs(ballVY);
  }

  // Chap raketga urilish
  const leftPaddleRight = PADDLE_MARGIN + PADDLE_WIDTH;
  if (
    ballVX < 0 &&
    ballX <= leftPaddleRight &&
    ballX + BALL_SIZE >= PADDLE_MARGIN &&
    ballY + BALL_SIZE >= leftPaddleY &&
    ballY <= leftPaddleY + PADDLE_HEIGHT
  ) {
    const hitOffset =
      (ballY + BALL_SIZE / 2 - (leftPaddleY + PADDLE_HEIGHT / 2)) /
      (PADDLE_HEIGHT / 2);
    const clampedHit = Math.max(-1, Math.min(1, hitOffset));
    const nextSpeed = Math.min(
      MAX_BALL_SPEED,
      Math.hypot(ballVX, ballVY) * 1.06
    );
    const angle = clampedHit * (Math.PI / 4);

    ballVX = Math.cos(angle) * nextSpeed;
    ballVY = Math.sin(angle) * nextSpeed;
    ballX = leftPaddleRight;
  }

  // O'ng raketga urilish
  const rightPaddleLeft = CANVAS_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH;
  if (
    ballVX > 0 &&
    ballX + BALL_SIZE >= rightPaddleLeft &&
    ballX <= CANVAS_WIDTH - PADDLE_MARGIN &&
    ballY + BALL_SIZE >= rightPaddleY &&
    ballY <= rightPaddleY + PADDLE_HEIGHT
  ) {
    const hitOffset =
      (ballY + BALL_SIZE / 2 - (rightPaddleY + PADDLE_HEIGHT / 2)) /
      (PADDLE_HEIGHT / 2);
    const clampedHit = Math.max(-1, Math.min(1, hitOffset));
    const nextSpeed = Math.min(
      MAX_BALL_SPEED,
      Math.hypot(ballVX, ballVY) * 1.06
    );
    const angle = clampedHit * (Math.PI / 4);

    ballVX = -Math.cos(angle) * nextSpeed;
    ballVY = Math.sin(angle) * nextSpeed;
    ballX = rightPaddleLeft - BALL_SIZE;
  }

  // To'p chap tomondan chiqib ketdi -> o'ng ochko oladi
  if (ballX + BALL_SIZE < 0) {
    rightScore += 1;
    ballX = (CANVAS_WIDTH - BALL_SIZE) / 2;
    ballY = (CANVAS_HEIGHT - BALL_SIZE) / 2;
    if (rightScore >= WINNING_SCORE) {
      winner = "right";
      ballVX = 0;
      ballVY = 0;
    } else {
      const serve = createServeVelocity(-1);
      ballVX = serve.ballVX;
      ballVY = serve.ballVY;
    }
  }

  // To'p o'ng tomondan chiqib ketdi -> chap ochko oladi
  if (ballX > CANVAS_WIDTH) {
    leftScore += 1;
    ballX = (CANVAS_WIDTH - BALL_SIZE) / 2;
    ballY = (CANVAS_HEIGHT - BALL_SIZE) / 2;
    if (leftScore >= WINNING_SCORE) {
      winner = "left";
      ballVX = 0;
      ballVY = 0;
    } else {
      const serve = createServeVelocity(1);
      ballVX = serve.ballVX;
      ballVY = serve.ballVY;
    }
  }

  return {
    ballX,
    ballY,
    ballVX,
    ballVY,
    leftPaddleY,
    rightPaddleY,
    leftScore,
    rightScore,
    winner,
  };
};
