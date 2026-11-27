import { useState, useEffect, useCallback, useRef, type FormEvent } from "react";
import { useAuth } from "../context/useAuth";
import { database } from "../firebase";
import { ref, onValue, remove, set } from "firebase/database";
import { Header } from "../components/Header";
import { InviteForm } from "../components/InviteForm";
import {
  WebRTCConnection,
  type GameMessage,
} from "../components/WebRTCConnection";
import { TableTennis3D, type CameraPreset } from "../components/TableTennis3D";
import {
  CANVAS_HEIGHT,
  PADDLE_HEIGHT,
  WINNING_SCORE,
  type GameState,
} from "../utils/gameHelpers";

interface InviteItem {
  id: string;
  from: string;
  fromEmail: string;
  roomId: string;
  createdAt?: number;
}

export const GamePage = () => {
  const { user } = useAuth();
  const [mode, setMode] = useState<"idle" | "online" | "bot">("idle");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [joinRoomInput, setJoinRoomInput] = useState("");
  const [isInitiator, setIsInitiator] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] =
    useState<RTCPeerConnectionState>("new");
  const [opponentReady, setOpponentReady] = useState(false);
  const [myReady, setMyReady] = useState(false);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [player, setPlayer] = useState<"left" | "right">("left");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("player");
  const [scores, setScores] = useState({ left: 0, right: 0 });
  const [winner, setWinner] = useState<"left" | "right" | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);

  const sendRef = useRef<((payload: GameMessage) => void) | null>(null);
  const opponentPaddleYRef = useRef((CANVAS_HEIGHT - PADDLE_HEIGHT) / 2);
  const remoteStateRef = useRef<GameState | null>(null);
  const myReadyRef = useRef(false);

  useEffect(() => {
    myReadyRef.current = myReady;
  }, [myReady]);

  useEffect(() => {
    if (!user) return;
    const userRef = ref(database, `users/${user.uid}`);
    set(userRef, {
      email: user.email,
      uid: user.uid,
      updatedAt: Date.now(),
    }).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const invitesRef = ref(database, `invites/${user.uid}`);
    const unsub = onValue(invitesRef, (snapshot) => {
      const list: InviteItem[] = [];
      snapshot.forEach((child) => {
        const val = child.val();
        if (child.key && val) {
          list.push({ id: child.key, ...val });
        }
      });
      setInvites(list);
    });
    return () => unsub();
  }, [user]);

  const resetRoomState = useCallback(() => {
    setConnected(false);
    setConnectionState("new");
    setOpponentReady(false);
    setMyReady(false);
    setScores({ left: 0, right: 0 });
    setWinner(null);
    setResetSignal((n) => n + 1);
    opponentPaddleYRef.current = (CANVAS_HEIGHT - PADDLE_HEIGHT) / 2;
    remoteStateRef.current = null;
  }, []);

  const enterOnlineRoom = useCallback(
    (nextRoomId: string, initiator: boolean, nextStatus: string) => {
      resetRoomState();
      setMode("online");
      setRoomId(nextRoomId);
      setIsInitiator(initiator);
      setPlayer(initiator ? "left" : "right");
      setStatus(nextStatus);
    },
    [resetRoomState]
  );

  const acceptInvite = async (invite: InviteItem) => {
    if (!user) return;
    enterOnlineRoom(
      invite.roomId,
      false,
      "Taklif qabul qilindi, WebRTC ulanishi kutilmoqda..."
    );
    await remove(ref(database, `invites/${user.uid}/${invite.id}`)).catch(
      () => {}
    );
  };

  const rejectInvite = (invite: InviteItem) => {
    if (!user) return;
    remove(ref(database, `invites/${user.uid}/${invite.id}`)).catch(() => {});
  };

  const createRoom = () => {
    if (!user) return;
    const id = `room_${user.uid}_${Date.now()}`;
    enterOnlineRoom(
      id,
      true,
      "Xona yaratildi! Xona ID'ni do'stingizga yuboring."
    );
  };

  const joinRoomById = (e: FormEvent) => {
    e.preventDefault();
    const id = joinRoomInput.trim();
    if (!id) return;
    setJoinRoomInput("");
    enterOnlineRoom(id, false, "Xonaga qo'shilindi, ulanish kutilmoqda...");
  };

  const startBotMode = () => {
    resetRoomState();
    setRoomId(null);
    setMode("bot");
    setPlayer("left");
    setMyReady(true);
    setOpponentReady(true);
    setStatus("3D Bot bilan mashq rejimi");
  };

  const leaveMatch = () => {
    resetRoomState();
    setRoomId(null);
    setMode("idle");
    setStatus("");
  };

  const sendGameMessage = useCallback((payload: GameMessage) => {
    sendRef.current?.(payload);
  }, []);

  const handleRegisterSend = useCallback(
    (fn: ((payload: GameMessage) => void) | null) => {
      sendRef.current = fn;
    },
    []
  );

  const handleDataChannelOpen = useCallback(() => {
    setConnected(true);
    setStatus("Ulandi! O'yinni boshlash uchun 'Tayyor bo'lish' ni bosing.");
    if (myReadyRef.current) {
      sendRef.current?.({ type: "ready", ready: true });
    }
  }, []);

  const handleDataChannelClose = useCallback(() => {
    setConnected(false);
    setOpponentReady(false);
    setStatus("Raqib bilan aloqa uzildi.");
  }, []);

  const handleDataChannelMessage = useCallback((msg: GameMessage) => {
    if (msg.type === "ready") {
      setOpponentReady(msg.ready);
      if (msg.ready && myReadyRef.current) {
        sendRef.current?.({ type: "ready", ready: true });
      }
    } else if (msg.type === "paddle") {
      opponentPaddleYRef.current = msg.y;
    } else if (msg.type === "state") {
      remoteStateRef.current = msg.state;
    } else if (msg.type === "restart") {
      setScores({ left: 0, right: 0 });
      setWinner(null);
      setResetSignal((n) => n + 1);
    }
  }, []);

  const handleReady = () => {
    setMyReady(true);
    sendGameMessage({ type: "ready", ready: true });
  };

  const handleRestart = () => {
    setScores({ left: 0, right: 0 });
    setWinner(null);
    setResetSignal((n) => n + 1);
    if (mode === "online") {
      sendGameMessage({ type: "restart" });
    }
  };

  const handleScoreChange = useCallback(
    (
      leftScore: number,
      rightScore: number,
      matchWinner: "left" | "right" | null
    ) => {
      setScores({ left: leftScore, right: rightScore });
      setWinner(matchWinner);
    },
    []
  );

  const copyRoomId = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (!user) {
    return null;
  }

  const isGameActive =
    mode === "bot" || (mode === "online" && connected && myReady && opponentReady);

  return (
    <>
      <Header />
      <main className="game-page">
        {mode !== "idle" ? (
          <div className="game-wrap">
            {mode === "online" && roomId && (
              <>
                <WebRTCConnection
                  roomId={roomId}
                  isInitiator={isInitiator}
                  onConnectionStateChange={setConnectionState}
                  onDataChannelMessage={handleDataChannelMessage}
                  onDataChannelOpen={handleDataChannelOpen}
                  onDataChannelClose={handleDataChannelClose}
                  onRegisterSend={handleRegisterSend}
                  onError={setStatus}
                />

                <div className="room-info">
                  <span>
                    <strong>Xona ID:</strong> <code>{roomId}</code>
                  </span>
                  <button
                    type="button"
                    onClick={copyRoomId}
                    className="btn-secondary"
                  >
                    {copied ? "Nusxalandi ✓" : "Nusxalash"}
                  </button>
                  <span className={connected ? "connected" : "disconnected"}>
                    {connected
                      ? "✓ P2P Ulandi"
                      : `○ Ulanmoqda (${connectionState})...`}
                  </span>
                </div>
              </>
            )}

            <div className="game-controls">
              {mode === "online" && (
                <button
                  onClick={handleReady}
                  disabled={!connected || myReady}
                  className="btn-ready"
                >
                  {myReady ? "Tayyorsiz ✓" : "Tayyor bo'lish"}
                </button>
              )}
              {winner && (
                <button onClick={handleRestart} className="btn-ready">
                  Qayta o'ynash
                </button>
              )}
              <button onClick={leaveMatch} className="btn-secondary">
                Lobbyga qaytish
              </button>
              {status && <span className="game-status">{status}</span>}
            </div>

            {isGameActive && (
              <div className="camera-switcher" role="group" aria-label="Kamera burchagi">
                <button
                  type="button"
                  className={
                    cameraPreset === "player"
                      ? "btn-cam btn-cam-active"
                      : "btn-cam"
                  }
                  onClick={() => setCameraPreset("player")}
                >
                  🎥 3D O'yinchi
                </button>
                <button
                  type="button"
                  className={
                    cameraPreset === "broadcast"
                      ? "btn-cam btn-cam-active"
                      : "btn-cam"
                  }
                  onClick={() => setCameraPreset("broadcast")}
                >
                  🏟️ 3D Yon ko'rinish
                </button>
                <button
                  type="button"
                  className={
                    cameraPreset === "top" ? "btn-cam btn-cam-active" : "btn-cam"
                  }
                  onClick={() => setCameraPreset("top")}
                >
                  🔝 Yuqori 3D
                </button>
              </div>
            )}

            {winner && (
              <div className="winner-banner">
                🏆{" "}
                {winner === "left"
                  ? "Chap o'yinchi g'olib bo'ldi!"
                  : mode === "bot"
                    ? "Bot g'olib bo'ldi!"
                    : "O'ng o'yinchi g'olib bo'ldi!"}
              </div>
            )}

            {isGameActive ? (
              <TableTennis3D
                mode={mode === "bot" ? "bot" : "online"}
                player={player}
                active={!winner}
                resetSignal={resetSignal}
                cameraPreset={cameraPreset}
                opponentPaddleYRef={opponentPaddleYRef}
                remoteStateRef={remoteStateRef}
                sendMessage={sendGameMessage}
                onScoreChange={handleScoreChange}
              />
            ) : !connected ? (
              <div className="waiting-ready">
                Raqib ulanishi kutilmoqda... (Xona ID ni do'stingizga yuboring)
              </div>
            ) : !myReady ? (
              <div className="waiting-ready">
                Ulanish tayyor! Iltimos, &quot;Tayyor bo'lish&quot; tugmasini bosing.
              </div>
            ) : (
              <div className="waiting-ready">
                Raqibning &quot;Tayyor bo'lish&quot; tugmasini bosishi kutilmoqda...
              </div>
            )}

            <div className="scores">
              <div>
                <strong>Chap:</strong> {scores.left}
              </div>
              <div className="score-target">({WINNING_SCORE} ochkogacha)</div>
              <div>
                <strong>{mode === "bot" ? "Bot" : "O'ng"}:</strong>{" "}
                {scores.right}
              </div>
            </div>
          </div>
        ) : (
          <div className="lobby">
            <InviteForm
              onInviteSent={(createdRoomId, inviteeEmail) =>
                enterOnlineRoom(
                  createdRoomId,
                  true,
                  `${inviteeEmail} ga taklif yuborildi. Ulanish kutilmoqda...`
                )
              }
            />

            <div className="invites-list">
              <h3>Kutilayotgan takliflar</h3>
              {invites.length === 0 ? (
                <p>Hozircha takliflar yo'q</p>
              ) : (
                <ul>
                  {invites.map((inv) => (
                    <li key={inv.id}>
                      <span>{inv.fromEmail} sizni o'yinga taklif qildi</span>
                      <div>
                        <button
                          onClick={() => acceptInvite(inv)}
                          className="btn-accept"
                        >
                          Qabul
                        </button>
                        <button
                          onClick={() => rejectInvite(inv)}
                          className="btn-reject"
                        >
                          Rad etish
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="start-section">
              <h3>Yangi o'yinni boshlash (3D)</h3>
              <div className="lobby-actions">
                <button onClick={createRoom} className="btn-primary">
                  O'yin xonasini yaratish
                </button>
                <button onClick={startBotMode} className="btn-secondary-lg">
                  🤖 Bot bilan 3D o'ynash (1 kishilik mashq)
                </button>
              </div>

              <form onSubmit={joinRoomById} className="join-room-form">
                <input
                  type="text"
                  placeholder="Xona ID kiriting (masalan: room_...)"
                  value={joinRoomInput}
                  onChange={(e) => setJoinRoomInput(e.target.value)}
                />
                <button type="submit" className="btn-secondary">
                  Qo'shilish
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </>
  );
};
