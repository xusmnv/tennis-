import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import { useAuth } from "../context/useAuth";
import { database } from "../firebase";
import { ref, onValue, remove, set } from "firebase/database";
import { Header } from "../components/Header";
import { InviteForm } from "../components/InviteForm";
import {
  WebRTCConnection,
  type GameMessage,
} from "../components/WebRTCConnection";
import {
  TableTennis3D,
  type CameraPreset,
  type HudSnapshot,
} from "../components/TableTennis3D";
import {
  BOT_PROFILES,
  PADDLE_X_OFFSET,
  SUPER_MAX,
  WINNING_SCORE,
  type BotDifficulty,
  type GameState,
  type PlayerSide,
  type SoundEvent,
  type SwingKind,
} from "../utils/gameHelpers";
import { soundEngine } from "../utils/soundEffects";

interface InviteItem {
  id: string;
  from: string;
  fromEmail: string;
  roomId: string;
  createdAt?: number;
}

type TossPhase = "idle" | "tossing" | "revealed" | "playing";

export const GamePage = () => {
  const { user } = useAuth();
  const defaultName = user?.email ? user.email.split("@")[0] : "O'yinchi";

  const [mode, setMode] = useState<"idle" | "online" | "bot">("idle");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [joinRoomInput, setJoinRoomInput] = useState("");
  const [isInitiator, setIsInitiator] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] =
    useState<RTCPeerConnectionState>("new");
  const [opponentReady, setOpponentReady] = useState(false);
  const [myReady, setMyReady] = useState(false);

  const [playerName, setPlayerName] = useState(defaultName);
  const [opponentName, setOpponentName] = useState("Raqib");
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>("medium");

  const [tossPhase, setTossPhase] = useState<TossPhase>("idle");
  const [firstServer, setFirstServer] = useState<PlayerSide>("left");

  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [player, setPlayer] = useState<PlayerSide>("left");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("firstPerson");
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const gameStageRef = useRef<HTMLDivElement>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    leftScore: 0,
    rightScore: 0,
    leftSuper: 0,
    rightSuper: 0,
    currentServer: "left",
    phase: "serve_ready",
    deuce: false,
    lastEventText: "",
    winner: null,
  });

  const [resetSignal, setResetSignal] = useState(0);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);

  const sendRef = useRef<((payload: GameMessage) => void) | null>(null);
  const opponentPaddleRef = useRef({ x: PADDLE_X_OFFSET, z: 0 });
  const pendingServeRef = useRef<{ aimBias: number; kind: SwingKind } | null>(
    null
  );
  const pendingSwingRef = useRef<SwingKind | null>(null);
  const remoteStateRef = useRef<{
    state: GameState;
    events: SoundEvent[];
    seq: number;
  } | null>(null);
  const remoteSeqRef = useRef(0);

  const myReadyRef = useRef(false);
  const opponentReadyRef = useRef(false);
  const playerNameRef = useRef(defaultName);
  const playerRef = useRef<PlayerSide>("left");
  const tossTimersRef = useRef<number[]>([]);

  useEffect(() => {
    myReadyRef.current = myReady;
  }, [myReady]);

  useEffect(() => {
    opponentReadyRef.current = opponentReady;
  }, [opponentReady]);

  useEffect(() => {
    playerNameRef.current = playerName.trim() || defaultName;
  }, [playerName, defaultName]);

  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  const clearTossTimers = useCallback(() => {
    for (const id of tossTimersRef.current) {
      window.clearTimeout(id);
    }
    tossTimersRef.current = [];
  }, []);

  useEffect(() => clearTossTimers, [clearTossTimers]);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const target = gameStageRef.current;
    if (!target) return;
    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Brauzer ruxsat bermasa jimgina o'tkazib yuborish
    }
  }, []);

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
    clearTossTimers();
    setConnected(false);
    setConnectionState("new");
    setOpponentReady(false);
    setMyReady(false);
    myReadyRef.current = false;
    opponentReadyRef.current = false;
    setTossPhase("idle");
    setFirstServer("left");
    setHud({
      leftScore: 0,
      rightScore: 0,
      leftSuper: 0,
      rightSuper: 0,
      currentServer: "left",
      phase: "serve_ready",
      deuce: false,
      lastEventText: "",
      winner: null,
    });
    setResetSignal((n) => n + 1);
    opponentPaddleRef.current = { x: PADDLE_X_OFFSET, z: 0 };
    pendingServeRef.current = null;
    pendingSwingRef.current = null;
    remoteStateRef.current = null;
  }, [clearTossTimers]);

  const runCoinToss = useCallback(
    (winnerSide: PlayerSide) => {
      clearTossTimers();
      soundEngine.unlock();
      soundEngine.playCoinToss();
      setFirstServer(winnerSide);
      setTossPhase("tossing");

      const t1 = window.setTimeout(() => {
        soundEngine.playCoinToss();
        setTossPhase("revealed");
      }, 1500);

      const t2 = window.setTimeout(() => {
        setResetSignal((n) => n + 1);
        setTossPhase("playing");
      }, 2700);

      tossTimersRef.current.push(t1, t2);
    },
    [clearTossTimers]
  );

  const triggerHostOnlineToss = useCallback(() => {
    if (
      playerRef.current !== "left" ||
      !myReadyRef.current ||
      !opponentReadyRef.current
    ) {
      return;
    }
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    sendRef.current?.({ type: "toss", firstServer: side });
    runCoinToss(side);
  }, [runCoinToss]);

  const enterOnlineRoom = useCallback(
    (nextRoomId: string, initiator: boolean, nextStatus: string) => {
      resetRoomState();
      setMode("online");
      setRoomId(nextRoomId);
      setIsInitiator(initiator);
      setPlayer(initiator ? "left" : "right");
      setOpponentName("Raqib");
      opponentPaddleRef.current = {
        x: initiator ? PADDLE_X_OFFSET : -PADDLE_X_OFFSET,
        z: 0,
      };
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
    setOpponentName(`Bot (${BOT_PROFILES[botDifficulty].label})`);
    setStatus("Ismingiz va Bot darajasini tanlang, so'ng Qur'a tashlang");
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
    setStatus("Ulandi! Ismingizni kiriting va 'Tayyor bo'lish' ni bosing.");
    sendRef.current?.({
      type: "playerInfo",
      name: playerNameRef.current,
    });
    if (myReadyRef.current) {
      sendRef.current?.({ type: "ready", ready: true });
    }
  }, []);

  const handleDataChannelClose = useCallback(() => {
    setConnected(false);
    setOpponentReady(false);
    opponentReadyRef.current = false;
    setTossPhase("idle");
    setStatus("Raqib bilan aloqa uzildi.");
  }, []);

  const handleDataChannelMessage = useCallback(
    (msg: GameMessage) => {
      if (msg.type === "playerInfo") {
        setOpponentName(msg.name || "Raqib");
      } else if (msg.type === "ready") {
        opponentReadyRef.current = msg.ready;
        setOpponentReady(msg.ready);
        if (msg.ready && myReadyRef.current) {
          sendRef.current?.({ type: "ready", ready: true });
          triggerHostOnlineToss();
        }
      } else if (msg.type === "toss") {
        runCoinToss(msg.firstServer);
      } else if (msg.type === "serve") {
        pendingServeRef.current = { aimBias: msg.aimBias, kind: msg.kind };
      } else if (msg.type === "swing") {
        pendingSwingRef.current = msg.kind;
      } else if (msg.type === "paddle") {
        opponentPaddleRef.current = { x: msg.x, z: msg.z };
      } else if (msg.type === "state") {
        remoteSeqRef.current += 1;
        remoteStateRef.current = {
          state: msg.state,
          events: msg.events,
          seq: remoteSeqRef.current,
        };
      } else if (msg.type === "restart") {
        if (playerRef.current === "left") {
          triggerHostOnlineToss();
        } else {
          setTossPhase("idle");
        }
      }
    },
    [runCoinToss, triggerHostOnlineToss]
  );

  const handleNameChange = (value: string) => {
    setPlayerName(value);
    if (mode === "online" && connected) {
      sendGameMessage({
        type: "playerInfo",
        name: value.trim() || defaultName,
      });
    }
  };

  const handleStartBotMatch = () => {
    soundEngine.unlock();
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    runCoinToss(side);
  };

  const handleReady = () => {
    soundEngine.unlock();
    sendGameMessage({
      type: "playerInfo",
      name: playerName.trim() || defaultName,
    });
    myReadyRef.current = true;
    setMyReady(true);
    sendGameMessage({ type: "ready", ready: true });
    triggerHostOnlineToss();
  };

  const handleRestart = () => {
    soundEngine.unlock();
    if (mode === "bot") {
      const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
      runCoinToss(side);
    } else if (mode === "online") {
      if (player === "left") {
        triggerHostOnlineToss();
      } else {
        setTossPhase("idle");
        sendGameMessage({ type: "restart" });
      }
    }
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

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

  const resolvedMyName = playerName.trim() || defaultName;
  const resolvedBotName = `Bot (${BOT_PROFILES[botDifficulty].label})`;
  const leftName = player === "left" ? resolvedMyName : opponentName;
  const rightName =
    mode === "bot"
      ? resolvedBotName
      : player === "right"
        ? resolvedMyName
        : opponentName;
  const winnerName =
    hud.winner === "left"
      ? leftName
      : hud.winner === "right"
        ? rightName
        : null;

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
              <button
                type="button"
                onClick={toggleMute}
                className="btn-secondary"
              >
                {muted ? "🔇 Ovoz o'chiq" : "🔊 Ovoz yoqilgan"}
              </button>
              {hud.winner && (
                <button onClick={handleRestart} className="btn-ready">
                  Qayta o'ynash (Qur'a)
                </button>
              )}
              <button onClick={leaveMatch} className="btn-secondary">
                Lobbyga qaytish
              </button>
              {status && <span className="game-status">{status}</span>}
            </div>

            {tossPhase === "idle" && (
              <div className="character-select-card">
                <h3>O&apos;yinga tayyorgarlik</h3>
                <p className="select-hint">
                  Chap Click: Kuchli zarba • O&apos;ng Click: Sekin qaytarish •
                  Hech nima bosilmasa to&apos;p o&apos;tib ketadi • Space + Click:
                  Super Udar
                </p>

                <div className="form-group name-input-wrap">
                  <label htmlFor="player-name-input">O&apos;yinchi ismingiz</label>
                  <input
                    id="player-name-input"
                    type="text"
                    maxLength={24}
                    placeholder="Ismingizni kiriting"
                    value={playerName}
                    onChange={(e) => handleNameChange(e.target.value)}
                  />
                </div>

                {mode === "bot" && (
                  <div className="difficulty-section">
                    <span className="difficulty-label">
                      🤖 Bot qiyinchilik darajasi
                    </span>
                    <div
                      className="difficulty-grid"
                      role="group"
                      aria-label="Bot darajasi"
                    >
                      {(
                        [
                          "very_easy",
                          "easy",
                          "medium",
                          "hard",
                          "expert",
                        ] as BotDifficulty[]
                      ).map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => setBotDifficulty(level)}
                          className={
                            botDifficulty === level
                              ? "btn-diff btn-diff-active"
                              : "btn-diff"
                          }
                        >
                          {BOT_PROFILES[level].label}
                        </button>
                      ))}
                    </div>
                    <p className="diff-desc">
                      {BOT_PROFILES[botDifficulty].description}
                    </p>
                  </div>
                )}

                {mode === "bot" ? (
                  <button
                    type="button"
                    onClick={handleStartBotMatch}
                    className="btn-ready start-match-btn"
                  >
                    🪙 Qur&apos;a tashlash va boshlash
                  </button>
                ) : (
                  <div className="online-ready-row">
                    <button
                      type="button"
                      disabled={!connected || myReady}
                      onClick={handleReady}
                      className="btn-ready"
                    >
                      {myReady ? "Tayyorsiz ✓" : "Tayyor bo'lish"}
                    </button>
                    <span className="ready-hint">
                      {!connected
                        ? "Raqib P2P ulanishi kutilmoqda..."
                        : !myReady
                          ? "Boshlash uchun 'Tayyor bo'lish' tugmasini bosing"
                          : !opponentReady
                            ? "Raqibning 'Tayyor bo'lish' bosishi kutilmoqda..."
                            : "Qur'a tashlanmoqda..."}
                    </span>
                  </div>
                )}
              </div>
            )}

            {(tossPhase === "tossing" || tossPhase === "revealed") && (
              <div className="coin-toss-card">
                <div
                  className={
                    tossPhase === "tossing"
                      ? "coin-disc coin-spinning"
                      : "coin-disc"
                  }
                >
                  🪙
                </div>
                <h3>
                  {tossPhase === "tossing"
                    ? "Qur'a tashlanmoqda..."
                    : `Qur'a natijasi: ${
                        firstServer === "left" ? leftName : rightName
                      } birinchi uzatadi!`}
                </h3>
                <p>
                  {leftName} vs {rightName}
                </p>
              </div>
            )}

            {tossPhase === "playing" && (
              <div
                ref={gameStageRef}
                className={
                  isFullscreen ? "game-stage game-stage-fullscreen" : "game-stage"
                }
              >
                <div
                  className="camera-switcher"
                  role="group"
                  aria-label="Kamera burchagi"
                >
                  <button
                    type="button"
                    className={
                      cameraPreset === "firstPerson"
                        ? "btn-cam btn-cam-active"
                        : "btn-cam"
                    }
                    onClick={() => setCameraPreset("firstPerson")}
                  >
                    👁️ 1-shaxs (First Person)
                  </button>
                  <button
                    type="button"
                    className={
                      cameraPreset === "player"
                        ? "btn-cam btn-cam-active"
                        : "btn-cam"
                    }
                    onClick={() => setCameraPreset("player")}
                  >
                    🎥 3-shaxs (O&apos;yinchi)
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
                    🏟️ Yon ko&apos;rinish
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
                  <button
                    type="button"
                    className={
                      isFullscreen ? "btn-cam btn-cam-active" : "btn-cam"
                    }
                    onClick={toggleFullscreen}
                  >
                    {isFullscreen ? "✕ Oddiy ekran" : "⛶ To'liq ekran"}
                  </button>
                  {isFullscreen && hud.winner && (
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="btn-ready"
                    >
                      Qayta o&apos;ynash (Qur&apos;a)
                    </button>
                  )}
                </div>

                {winnerName && (
                  <div className="winner-banner">🏆 {winnerName} WIN!</div>
                )}

                <div className="rules-status-bar">
                  <span className="serve-pill">
                    🏓 Uzatish:{" "}
                    <strong>
                      {hud.currentServer === "left" ? leftName : rightName}
                    </strong>
                    {hud.currentServer === player &&
                      hud.phase === "serve_ready" &&
                      !hud.winner &&
                      " (Chap/O'ng Click!)"}
                  </span>
                  {hud.phase === "point_over" && !hud.winner && (
                    <span className="slowmo-pill">
                      🎬 Slow-Motion Replay...
                    </span>
                  )}
                  {hud.deuce && (
                    <span className="deuce-pill">
                      🔥 DEUCE (2 ochko farq • 1 ta uzatishdan almashadi)
                    </span>
                  )}
                  {hud.lastEventText && (
                    <span className="event-pill">{hud.lastEventText}</span>
                  )}
                </div>

                <TableTennis3D
                  mode={mode === "bot" ? "bot" : "online"}
                  botDifficulty={botDifficulty}
                  player={player}
                  firstServer={firstServer}
                  leftName={leftName}
                  rightName={rightName}
                  active={!hud.winner}
                  resetSignal={resetSignal}
                  cameraPreset={cameraPreset}
                  opponentPaddleRef={opponentPaddleRef}
                  pendingServeRef={pendingServeRef}
                  pendingSwingRef={pendingSwingRef}
                  remoteStateRef={remoteStateRef}
                  sendMessage={sendGameMessage}
                  onHudUpdate={setHud}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                />

                {/* Pastki Super Udar ko'rsatkichlari */}
                <div className="super-meters-row">
                  <div
                    className={`super-meter-box ${
                      hud.leftSuper >= SUPER_MAX ? "super-ready" : ""
                    }`}
                  >
                    <div className="super-meter-head">
                      <span>⚡ {leftName} Super Udar</span>
                      <span>{Math.round(hud.leftSuper)}%</span>
                    </div>
                    <div className="super-meter-track">
                      <div
                        className="super-meter-fill super-fill-left"
                        style={{ width: `${Math.min(100, hud.leftSuper)}%` }}
                      />
                    </div>
                    {hud.leftSuper >= SUPER_MAX && player === "left" && (
                      <div className="super-ready-hint">
                        TAYYOR! SPACE ushlab turib Sichqonchani bosing!
                      </div>
                    )}
                  </div>

                  <div
                    className={`super-meter-box ${
                      hud.rightSuper >= SUPER_MAX ? "super-ready" : ""
                    }`}
                  >
                    <div className="super-meter-head">
                      <span>⚡ {rightName} Super Udar</span>
                      <span>{Math.round(hud.rightSuper)}%</span>
                    </div>
                    <div className="super-meter-track">
                      <div
                        className="super-meter-fill super-fill-right"
                        style={{ width: `${Math.min(100, hud.rightSuper)}%` }}
                      />
                    </div>
                    {hud.rightSuper >= SUPER_MAX && player === "right" && (
                      <div className="super-ready-hint">
                        TAYYOR! SPACE ushlab turib Sichqonchani bosing!
                      </div>
                    )}
                  </div>
                </div>

                <div className="scores">
                  <div>
                    <strong>{leftName}:</strong> {hud.leftScore}
                  </div>
                  <div className="score-target">
                    ({WINNING_SCORE} ochko • 2 farq)
                  </div>
                  <div>
                    <strong>{rightName}:</strong> {hud.rightScore}
                  </div>
                </div>
              </div>
            )}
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
              <h3>Yangi 3D o'yinni boshlash</h3>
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
