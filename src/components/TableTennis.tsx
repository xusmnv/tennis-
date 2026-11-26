import React, { useEffect, useRef, useCallback } from "react";
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
  BALL_SIZE,
  PADDLE_SPEED,
  initialGameState,
  updateBall,
  GameState,
} from "../utils/gameHelpers";

interface TableTennisProps {
  player: "left" | "right";
  opponentReady: boolean;
  setMyPaddleY: (y: number) => void;
  myPaddleY: number;
  opponentPaddleY: number;
  setGameState: (state: GameState) => void;
  gameState: GameState;
  sendMessage: (data: any) => void;
  onScore: (scorer: "left" | "right") => void;
}

export const TableTennis: React.FC<TableTennisProps> = ({
  player,
  opponentReady,
  setMyPaddleY,
  myPaddleY,
  opponentPaddleY,
  setGameState,
  gameState,
  sendMessage,
  onScore,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const keysRef = useRef<{ [key: string]: boolean }>({});

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Fon
    ctx.fillStyle = "#1a1a2e";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Markaz chiziq
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 20]);
    ctx.beginPath();
    ctx.moveTo(CANVAS_WIDTH / 2, 0);
    ctx.lineTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);

    // Top
    ctx.fillStyle = "#e94560";
    ctx.beginPath();
    ctx.arc(
      gameState.ballX + BALL_SIZE / 2,
      gameState.ballY + BALL_SIZE / 2,
      BALL_SIZE / 2,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Rakettalar
    ctx.fillStyle = "#16213e";
    // Chap raket
    ctx.fillRect(0, gameState.leftPaddleY, PADDLE_WIDTH, PADDLE_HEIGHT);
    // O'ng raket
    ctx.fillRect(
      CANVAS_WIDTH - PADDLE_WIDTH,
      gameState.rightPaddleY,
      PADDLE_WIDTH,
      PADDLE_HEIGHT
    );

    // Score
    ctx.fillStyle = "#fff";
    ctx.font = "40px Arial";
    ctx.textAlign = "center";
    ctx.fillText(
      gameState.leftScore.toString(),
      CANVAS_WIDTH / 4,
      60
    );
    ctx.fillText(
      gameState.rightScore.toString(),
      (CANVAS_WIDTH * 3) / 4,
      60
    );
  }, [gameState]);

  const gameLoop = useCallback(() => {
    const newState = updateBall(gameState);
    setGameState(newState);
    draw();

    if (
      (newState.ballX < 0 || newState.ballX > CANVAS_WIDTH) &&
      newState.ballX !== gameState.ballX
    ) {
      // Ball ketib ketti (score ozgarishi)
      if (newState.leftScore > gameState.leftScore) {
        onScore("left");
      } else if (newState.rightScore > gameState.rightScore) {
        onScore("right");
      }
    }

    rafRef.current = requestAnimationFrame(gameLoop);
  }, [gameState, setGameState, onScore]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    draw();
  }, [draw]);

  useEffect(() => {
    if (!opponentReady) return;
    rafRef.current = requestAnimationFrame(gameLoop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [opponentReady, gameLoop]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  useEffect(() => {
    // Har bir frame-da tugmalarni tekshirib raketni harakatlantiramiz
    const handleInput = () => {
      let newY = myPaddleY;
      if (player === "left") {
        if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) {
          newY -= PADDLE_SPEED;
        }
        if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) {
          newY += PADDLE_SPEED;
        }
      } else {
        if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) {
          newY -= PADDLE_SPEED;
        }
        if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) {
          newY += PADDLE_SPEED;
        }
      }

      // Chegaralash
      newY = Math.max(0, Math.min(CANVAS_HEIGHT - PADDLE_HEIGHT, newY));

      if (newY !== myPaddleY) {
        setMyPaddleY(newY);
        sendMessage({ type: "paddle", y: newY, player });
      }
    };

    const inputInterval = setInterval(handleInput, 16); // ~60fps
    return () => clearInterval(inputInterval);
  }, [myPaddleY, player, sendMessage]);

  return (
    <div className="game-container">
      <canvas ref={canvasRef} className="game-canvas" />
      <div className="game-info">
        <div>Siz: {player === "left" ? "Chap" : "O'ng"}</div>
        <div>
          {opponentReady ? "Dosh tengda" : "Dosh kutilmoqda..."}
        </div>
      </div>
    </div>
  );
};

TableTennis.defaultProps = {
  opponentReady: false,
};