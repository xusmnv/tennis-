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
import { detectDeviceKind, type DeviceKind } from "../utils/deviceDetection";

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
  const [volume, setVolume] = useState(0.8);
  const [mouseSensitivity, setMouseSensitivity] = useState(1.0);

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [autoDeviceKind, setAutoDeviceKind] = useState<DeviceKind>(() =>
    detectDeviceKind()
  );
  const [deviceOverride, setDeviceOverride] = useState<"auto" | DeviceKind>(
    "auto"
  );
  const [botPaused, setBotPaused] = useState(false);
  const [onlinePauseSeconds, setOnlinePauseSeconds] = useState<number | null>(
    null
  );
  const [onlinePausedBy, setOnlinePausedBy] = useState("");
  const [pauseNotice, setPauseNotice] = useState("");

  const gameStageRef = useRef<HTMLDivElement>(null);
  const lockPointerRef = useRef<(() => void) | null>(null);
  const swingFnRef = useRef<((kind: SwingKind) => void) | null>(null);

  const effectiveDevice: DeviceKind =
    deviceOverride === "auto" ? autoDeviceKind : deviceOverride;
  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;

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
  const noticeTimerRef = useRef<number | null>(null);
  const hudRef = useRef(hud);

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

  useEffect(() => {
    hudRef.current = hud;
  }, [hud]);

  const clearTossTimers = useCallback(() => {
    for (const id of tossTimersRef.current) {
      window.clearTimeout(id);
    }
    tossTimersRef.current = [];
  }, []);

  useEffect(() => clearTossTimers, [clearTossTimers]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const showPauseNotice = useCallback((msg: string) => {
    setPauseNotice(msg);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setPauseNotice("");
    }, 2600);
  }, []);

  // Qurilmani (Telefon vs PC/Noutbuk) avtomatik aniqlash
  useEffect(() => {
    const updateDevice = () => setAutoDeviceKind(detectDeviceKind());
    updateDevice();
    window.addEventListener("resize", updateDevice);
    const mq = window.matchMedia?.("(pointer: coarse)");
    mq?.addEventListener?.("change", updateDevice);
    return () => {
      window.removeEventListener("resize", updateDevice);
      mq?.removeEventListener?.("change", updateDevice);
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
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
      if (!document.fullscreenElement && !isPseudoFullscreen) {
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else {
          setIsPseudoFullscreen(true);
        }
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        setIsPseudoFullscreen(false);
      }
    } catch {
      // iOS Safari kabi brauzerlarda CSS to'liq ekran rejimiga o'tish
      setIsPseudoFullscreen((prev) => !prev);
    }
  }, [isPseudoFullscreen]);

  // F tugmasi bilan Full Screen yoqish / o'chirish
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tossPhase !== "playing") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tossPhase, toggleFullscreen]);

  // Online 30 soniyalik teskari sanoq taymeri
  useEffect(() => {
    if (onlinePauseSeconds === null) return;
    if (onlinePauseSeconds <= 0) {
      const t = window.setTimeout(() => {
        setOnlinePauseSeconds(null);
        setOnlinePausedBy("");
      }, 0);
      return () => window.clearTimeout(t);
    }

    if (onlinePauseSeconds <= 5) {
      soundEngine.playCountdownTick();
    }

    const timer = window.setTimeout(() => {
      setOnlinePauseSeconds((s) => (s !== null ? Math.max(0, s - 1) : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [onlinePauseSeconds]);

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
    setBotPaused(false);
    setOnlinePauseSeconds(null);
    setOnlinePausedBy("");
    setPauseNotice("");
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
      setBotPaused(false);
      setOnlinePauseSeconds(null);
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
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setIsPseudoFullscreen(false);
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
    setOnlinePauseSeconds(null);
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
      } else if (msg.type === "pause") {
        if (msg.paused) {
          setOnlinePauseSeconds(30);
          setOnlinePausedBy(msg.by || "Raqib");
        } else {
          setOnlinePauseSeconds(null);
          setOnlinePausedBy("");
        }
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

  // Esc bosilganda Bot rejimida istalgan vaqt sozlamalar, Online rejimida esa faqat ochko olinganda 30s pauza
  const handleEscapeAction = useCallback(() => {
    if (tossPhase !== "playing" || hudRef.current.winner) return;

    if (mode === "bot") {
      setBotPaused((prev) => !prev);
      return;
    }

    if (mode === "online") {
      if (onlinePauseSeconds !== null) {
        setOnlinePauseSeconds(null);
        setOnlinePausedBy("");
        sendRef.current?.({
          type: "pause",
          paused: false,
          by: playerNameRef.current,
        });
        return;
      }

      const phase = hudRef.current.phase;
      if (phase === "point_over" || phase === "serve_ready") {
        setOnlinePauseSeconds(30);
        setOnlinePausedBy(playerNameRef.current);
        sendRef.current?.({
          type: "pause",
          paused: true,
          by: playerNameRef.current,
        });
      } else {
        showPauseNotice(
          "⚠️ Online o'yinda pauza faqat ochko olinganda (to'p to'xtaganda) mumkin!"
        );
      }
    }
  }, [mode, tossPhase, onlinePauseSeconds, showPauseNotice]);

  const handleResumePlay = () => {
    if (mode === "bot") {
      setBotPaused(false);
    } else if (mode === "online" && onlinePauseSeconds !== null) {
      setOnlinePauseSeconds(null);
      setOnlinePausedBy("");
      sendGameMessage({
        type: "pause",
        paused: false,
        by: playerNameRef.current,
      });
    }
    lockPointerRef.current?.();
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    soundEngine.setVolume(nextVol);
    if (nextVol > 0 && muted) {
      setMuted(false);
      soundEngine.setMuted(false);
    }
  };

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
    setBotPaused(false);
    setOnlinePauseSeconds(null);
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

  const isGamePaused =
    (mode === "bot" && botPaused) ||
    (mode === "online" && onlinePauseSeconds !== null);
  const mySuper = player === "left" ? hud.leftSuper : hud.rightSuper;
  const isMyServe =
    hud.phase === "serve_ready" && hud.currentServer === player && !hud.winner;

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
                  Qayta o&apos;ynash (Qur&apos;a)
                </button>
              )}
              <button onClick={leaveMatch} className="btn-secondary">
                Lobbyga qaytish
              </button>
              {status && <span className="game-status">{status}</span>}
            </div>

            {tossPhase === "idle" && (
              <div className="character-select-card">
                <div className="device-detected-badge">
                  {effectiveDevice === "mobile"
                    ? "📱 Telefon rejimi avtomatik aniqlandi"
                    : "💻 Noutbuk / Kompyuter rejimi aniqlandi"}
                </div>
                <h3>O&apos;yinga tayyorgarlik</h3>
                <p className="select-hint">
                  {effectiveDevice === "mobile"
                    ? "Ekranni barmoq bilan suring • O'ngdagi tugmalar bilan Udar / Sekin / Super Udar bering"
                    : "Chap Click: Kuchli zarba • O'ng Click: Sekin qaytarish • Space + Click: Super Udar • F: To'liq ekran • Esc: Pauza/Sozlamalar"}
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
                    {isFullscreen
                      ? "✕ Oddiy ekran"
                      : effectiveDevice === "mobile"
                        ? "⛶ To'liq ekran"
                        : "⛶ To'liq ekran (F)"}
                  </button>
                  <button
                    type="button"
                    className={isGamePaused ? "btn-cam btn-cam-active" : "btn-cam"}
                    onClick={handleEscapeAction}
                  >
                    {mode === "bot"
                      ? effectiveDevice === "mobile"
                        ? "⚙️ Sozlamalar"
                        : "⚙️ Sozlamalar (Esc)"
                      : effectiveDevice === "mobile"
                        ? "⏸️ Pauza"
                        : "⏸️ Pauza (Esc)"}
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
                    {isMyServe &&
                      (effectiveDevice === "mobile"
                        ? " (Uzatish tugmasini bosing!)"
                        : " (Chap/O'ng Click!)")}
                  </span>
                  {effectiveDevice === "pc" &&
                    !isPointerLocked &&
                    !isGamePaused &&
                    !hud.winner && (
                      <button
                        type="button"
                        className="lock-hint-pill"
                        onClick={() => lockPointerRef.current?.()}
                      >
                        🖱️ Sichqonchani yashirish / qulflash uchun bosing
                      </button>
                    )}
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

                {pauseNotice && (
                  <div className="pause-notice-toast">{pauseNotice}</div>
                )}

                <div className="viewport-wrap">
                  <TableTennis3D
                    mode={mode === "bot" ? "bot" : "online"}
                    botDifficulty={botDifficulty}
                    deviceKind={effectiveDevice}
                    player={player}
                    firstServer={firstServer}
                    leftName={leftName}
                    rightName={rightName}
                    active={!hud.winner}
                    paused={isGamePaused}
                    mouseSensitivity={mouseSensitivity}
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
                    onPointerLockChange={setIsPointerLocked}
                    onEscapeAction={handleEscapeAction}
                    onRegisterLockFn={(fn) => {
                      lockPointerRef.current = fn;
                    }}
                    onRegisterSwingFn={(fn) => {
                      swingFnRef.current = fn;
                    }}
                  />

                  {/* Bot Sozlamalar & Pauza yoki Online 30s Pauza Modal */}
                  {isGamePaused && (
                    <div className="pause-modal-backdrop">
                      <div className="pause-modal-card">
                        {mode === "online" && onlinePauseSeconds !== null ? (
                          <>
                            <h3>⏸️ Online Pauza</h3>
                            <p className="pause-sub">
                              Pauza qo&apos;ydi: <strong>{onlinePausedBy}</strong>
                            </p>
                            <div className="pause-countdown-badge">
                              ⏳ {onlinePauseSeconds} soniya
                            </div>
                          </>
                        ) : (
                          <>
                            <h3>⚙️ Pauza &amp; Sozlamalar</h3>
                            <p className="pause-sub">
                              Sichqoncha bo&apos;shatildi — sozlamalarni o&apos;zgartiring
                            </p>
                          </>
                        )}

                        <div className="settings-group">
                          <span className="settings-label">🎥 Kamera burchagi</span>
                          <div className="settings-cam-grid">
                            <button
                              type="button"
                              className={
                                cameraPreset === "firstPerson"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setCameraPreset("firstPerson")}
                            >
                              👁️ 1-shaxs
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
                              🎥 3-shaxs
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
                              🏟️ Yon
                            </button>
                            <button
                              type="button"
                              className={
                                cameraPreset === "top"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setCameraPreset("top")}
                            >
                              🔝 Yuqori
                            </button>
                          </div>
                        </div>

                        <div className="settings-group">
                          <label
                            htmlFor="mouse-sens-slider"
                            className="settings-label"
                          >
                            {effectiveDevice === "mobile"
                              ? "📱 Sensor sezgirligi: "
                              : "🖱️ Sichqoncha sezgirligi: "}
                            <strong>{mouseSensitivity.toFixed(1)}x</strong>
                          </label>
                          <input
                            id="mouse-sens-slider"
                            type="range"
                            min={0.3}
                            max={2.5}
                            step={0.1}
                            value={mouseSensitivity}
                            onChange={(e) =>
                              setMouseSensitivity(parseFloat(e.target.value))
                            }
                            className="settings-slider"
                          />
                        </div>

                        <div className="settings-group">
                          <span className="settings-label">
                            📲 Boshqaruv rejimi (
                            {effectiveDevice === "mobile" ? "Telefon" : "PC"})
                          </span>
                          <div className="settings-device-grid">
                            <button
                              type="button"
                              className={
                                deviceOverride === "auto"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setDeviceOverride("auto")}
                            >
                              Avto ({autoDeviceKind === "mobile" ? "📱" : "💻"})
                            </button>
                            <button
                              type="button"
                              className={
                                deviceOverride === "pc"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setDeviceOverride("pc")}
                            >
                              💻 Kompyuter
                            </button>
                            <button
                              type="button"
                              className={
                                deviceOverride === "mobile"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setDeviceOverride("mobile")}
                            >
                              📱 Telefon
                            </button>
                          </div>
                        </div>

                        <div className="settings-group">
                          <label
                            htmlFor="volume-slider"
                            className="settings-label"
                          >
                            🔊 Ovoz balandligi:{" "}
                            <strong>
                              {muted ? "O'chiq" : `${Math.round(volume * 100)}%`}
                            </strong>
                          </label>
                          <input
                            id="volume-slider"
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={muted ? 0 : volume}
                            onChange={(e) =>
                              handleVolumeChange(parseFloat(e.target.value))
                            }
                            className="settings-slider"
                          />
                        </div>

                        <div className="pause-actions">
                          <button
                            type="button"
                            onClick={handleResumePlay}
                            className="btn-ready"
                          >
                            ▶ Davom etish
                          </button>
                          {mode === "bot" && (
                            <button
                              type="button"
                              onClick={handleRestart}
                              className="btn-secondary"
                            >
                              🔄 Qayta boshlash
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={leaveMatch}
                            className="btn-secondary"
                          >
                            Lobbyga chiqish
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Telefon (Mobile) uchun bosh barmoq boshqaruv tugmalari */}
                {effectiveDevice === "mobile" && !isGamePaused && !hud.winner && (
                  <div className="mobile-controls-bar">
                    <div className="mobile-drag-hint">
                      👆 Maydonda barmoqni surib raketkani boshqaring
                    </div>
                    <div className="mobile-action-buttons">
                      <button
                        type="button"
                        className="btn-mobile-action btn-mobile-soft"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          swingFnRef.current?.("soft");
                        }}
                      >
                        🪶 {isMyServe ? "Sekin uzatish" : "Sekin"}
                      </button>
                      <button
                        type="button"
                        className="btn-mobile-action btn-mobile-power"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          swingFnRef.current?.("power");
                        }}
                      >
                        💥 {isMyServe ? "Uzatish" : "UDAR!"}
                      </button>
                      <button
                        type="button"
                        disabled={mySuper < SUPER_MAX}
                        className={`btn-mobile-action btn-mobile-super ${
                          mySuper >= SUPER_MAX ? "btn-mobile-super-ready" : ""
                        }`}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (mySuper >= SUPER_MAX) {
                            swingFnRef.current?.("super");
                          }
                        }}
                      >
                        ⚡{" "}
                        {mySuper >= SUPER_MAX
                          ? "SUPER UDAR!"
                          : `Super ${Math.round(mySuper)}%`}
                      </button>
                    </div>
                  </div>
                )}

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
                        {effectiveDevice === "mobile"
                          ? "TAYYOR! ⚡ SUPER UDAR tugmasini bosing!"
                          : "TAYYOR! SPACE ushlab turib Sichqonchani bosing!"}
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
                        {effectiveDevice === "mobile"
                          ? "TAYYOR! ⚡ SUPER UDAR tugmasini bosing!"
                          : "TAYYOR! SPACE ushlab turib Sichqonchani bosing!"}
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
