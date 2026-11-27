import { useEffect, useRef, type MutableRefObject } from "react";
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
  BALL_SIZE,
  PADDLE_SPEED,
  clampPaddleY,
  initialGameState,
  updateBall,
  updateBotPaddle,
  type GameState,
} from "../utils/gameHelpers";
import type { GameMessage } from "./WebRTCConnection";

interface TableTennisProps {
  mode: "online" | "bot";
  player: "left" | "right";
  active: boolean;
  resetSignal: number;
  opponentPaddleYRef: MutableRefObject<number>;
  remoteStateRef: MutableRefObject<GameState | null>;
  sendMessage: (data: GameMessage) => void;
  onScoreChange: (
    leftScore: number,
    rightScore: number,
    winner: "left" | "right" | null
  ) => void;
}

const drawScene = (ctx: CanvasRenderingContext2D, state: GameState) => {
  // Stol foni
  ctx.fillStyle = "#0f2942";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Tashqi oq chiziq
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, CANVAS_WIDTH - 4, CANVAS_HEIGHT - 4);

  // Markaziy to'r chizig'i
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH / 2, 0);
  ctx.lineTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT);
  ctx.stroke();
  ctx.setLineDash([]);

  // Ochko ko'rsatkichlari
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.font = "bold 42px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(state.leftScore), CANVAS_WIDTH / 4, 56);
  ctx.fillText(String(state.rightScore), (CANVAS_WIDTH * 3) / 4, 56);

  // Chap raketka
  ctx.fillStyle = "#38bdf8";
  ctx.beginPath();
  ctx.roundRect(
    PADDLE_MARGIN,
    state.leftPaddleY,
    PADDLE_WIDTH,
    PADDLE_HEIGHT,
    6
  );
  ctx.fill();

  // O'ng raketka
  ctx.fillStyle = "#f43f5e";
  ctx.beginPath();
  ctx.roundRect(
    CANVAS_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH,
    state.rightPaddleY,
    PADDLE_WIDTH,
    PADDLE_HEIGHT,
    6
  );
  ctx.fill();

  // To'p
  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.arc(
    state.ballX + BALL_SIZE / 2,
    state.ballY + BALL_SIZE / 2,
    BALL_SIZE / 2,
    0,
    Math.PI * 2
  );
  ctx.fill();
};

export const TableTennis = ({
  mode,
  player,
  active,
  resetSignal,
  opponentPaddleYRef,
  remoteStateRef,
  sendMessage,
  onScoreChange,
}: TableTennisProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const myPaddleYRef = useRef((CANVAS_HEIGHT - PADDLE_HEIGHT) / 2);
  const localStateRef = useRef<GameState>(initialGameState());
  const lastReportedRef = useRef({
    left: 0,
    right: 0,
    winner: null as "left" | "right" | null,
  });

  const sendMessageRef = useRef(sendMessage);
  const onScoreChangeRef = useRef(onScoreChange);

  useEffect(() => {
    sendMessageRef.current = sendMessage;
    onScoreChangeRef.current = onScoreChange;
  });

  useEffect(() => {
    const fresh = initialGameState();
    localStateRef.current = fresh;
    remoteStateRef.current = null;
    myPaddleYRef.current = (CANVAS_HEIGHT - PADDLE_HEIGHT) / 2;
    lastReportedRef.current = { left: 0, right: 0, winner: null };
    onScoreChangeRef.current(0, 0, null);
  }, [resetSignal, remoteStateRef]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "ArrowUp" || e.code === "ArrowDown") {
        e.preventDefault();
      }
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
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const tick = () => {
      if (active) {
        // O'z raketkamizni klaviatura yordamida boshqarish
        let nextPaddleY = myPaddleYRef.current;
        if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) {
          nextPaddleY -= PADDLE_SPEED;
        }
        if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) {
          nextPaddleY += PADDLE_SPEED;
        }
        nextPaddleY = clampPaddleY(nextPaddleY);

        if (nextPaddleY !== myPaddleYRef.current) {
          myPaddleYRef.current = nextPaddleY;
          if (mode === "online") {
            sendMessageRef.current({ type: "paddle", y: nextPaddleY });
          }
        }
      }

      let currentState = localStateRef.current;

      if (mode === "online" && player === "right") {
        // O'ng o'yinchi: hostdan kelgan holatni o'z raketkamiz bilan birlashtirib chizamiz
        const base = remoteStateRef.current ?? currentState;
        currentState = {
          ...base,
          rightPaddleY: myPaddleYRef.current,
        };
        localStateRef.current = currentState;
      } else if (active) {
        const rightY =
          mode === "bot"
            ? updateBotPaddle(currentState)
            : opponentPaddleYRef.current;

        const updated = updateBall({
          ...currentState,
          leftPaddleY: myPaddleYRef.current,
          rightPaddleY: rightY,
        });
        localStateRef.current = updated;
        currentState = updated;

        if (mode === "online") {
          sendMessageRef.current({ type: "state", state: updated });
        }
      }

      const prev = lastReportedRef.current;
      if (
        prev.left !== currentState.leftScore ||
        prev.right !== currentState.rightScore ||
        prev.winner !== currentState.winner
      ) {
        lastReportedRef.current = {
          left: currentState.leftScore,
          right: currentState.rightScore,
          winner: currentState.winner,
        };
        onScoreChangeRef.current(
          currentState.leftScore,
          currentState.rightScore,
          currentState.winner
        );
      }

      drawScene(ctx, currentState);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, mode, player, opponentPaddleYRef, remoteStateRef]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleY = CANVAS_HEIGHT / rect.height;
    const pointerY = (e.clientY - rect.top) * scaleY - PADDLE_HEIGHT / 2;
    const clamped = clampPaddleY(pointerY);

    if (clamped !== myPaddleYRef.current) {
      myPaddleYRef.current = clamped;
      if (mode === "online") {
        sendMessageRef.current({ type: "paddle", y: clamped });
      }
    }
  };

  return (
    <div className="game-container">
      <canvas
        ref={canvasRef}
        className="game-canvas"
        onPointerMove={handlePointerMove}
      />
      <div className="game-info">
        <div>
          Siz:{" "}
          {mode === "bot"
            ? "Chap (Botga qarshi)"
            : player === "left"
              ? "Chap"
              : "O'ng"}
        </div>
        <div>Boshqaruv: W/S, ↑/↓ yoki sichqoncha</div>
      </div>
    </div>
  );
};
