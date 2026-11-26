export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 400;
export const PADDLE_WIDTH = 10;
export const PADDLE_HEIGHT = 80;
export const BALL_SIZE = 10;
export const PADDLE_SPEED = 7;
export const BALL_SPEED = 5;

export interface GameState {
  ballX: number;
  ballY: number;
  ballVX: number;
  ballVY: number;
  leftPaddleY: number;
  rightPaddleY: number;
  leftScore: number;
  rightScore: number;
  player: "left" | "right";
  opponentReady: boolean;
}

export const initialGameState = (player: "left" | "right"): GameState => ({
  ballX: CANVAS_WIDTH / 2,
  ballY: CANVAS_HEIGHT / 2,
  ballVX: BALL_SPEED * (Math.random() > 0.5 ? 1 : -1),
  ballVY: BALL_SPEED * (Math.random() > 0.5 ? 1 : -1),
  leftPaddleY: CANVAS_HEIGHT / 2 - PADDLE_HEIGHT / 2,
  rightPaddleY: CANVAS_HEIGHT / 2 - PADDLE_HEIGHT / 2,
  leftScore: 0,
  rightScore: 0,
  player,
  opponentReady: false,
});

export const updateBall = (state: GameState): GameState => {
  let { ballX, ballY, ballVX, ballVY, leftPaddleY, rightPaddleY, leftScore, rightScore } = state;

  ballX += ballVX;
  ballY += ballVY;

  // Top tepada yoki pastda sarib ketmasligi uchun
  if (ballY <= 0 || ballY >= CANVAS_HEIGHT - BALL_SIZE) {
    ballVY = -ballVY;
  }

  // Chap raketga toqrash
  if (
    ballX <= PADDLE_WIDTH &&
    ballY >= leftPaddleY &&
    ballY <= leftPaddleY + PADDLE_HEIGHT
  ) {
    ballVX = -ballVX;
    ballX = PADDLE_WIDTH;
    // Boshqalash kutish masalan: qarama-qarshi yo'nalishda tezlash
    ballVX *= 1.1;
    ballVY *= 1.1;
  }

  // O'ng raketga toqrash
  if (
    ballX >= CANVAS_WIDTH - PADDLE_WIDTH - BALL_SIZE &&
    ballY >= rightPaddleY &&
    ballY <= rightPaddleY + PADDLE_HEIGHT
  ) {
    ballVX = -ballVX;
    ballX = CANVAS_WIDTH - PADDLE_WIDTH - BALL_SIZE;
    ballVX *= 1.1;
    ballVY *= 1.1;
  }

  // Ball chap tomonga ketdi -> o'ng yutadi
  if (ballX < 0) {
    rightScore += 1;
    ballX = CANVAS_WIDTH / 2;
    ballY = CANVAS_HEIGHT / 2;
    ballVX = -BALL_SPEED;
    ballVY = BALL_SPEED * (Math.random() > 0.5 ? 1 : -1);
  }

  // Ball o'ng tomonga ketdi -> chap yutadi
  if (ballX > CANVAS_WIDTH) {
    leftScore += 1;
    ballX = CANVAS_WIDTH / 2;
    ballY = CANVAS_HEIGHT / 2;
    ballVX = BALL_SPEED;
    ballVY = BALL_SPEED * (Math.random() > 0.5 ? 1 : -1);
  }

  return {
    ...state,
    ballX,
    ballY,
    ballVX,
    ballVY,
    leftScore,
    rightScore,
  };
};