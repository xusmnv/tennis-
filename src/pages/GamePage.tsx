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
  type SpinPreset,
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
type MenuScreen = "home" | "bot_setup" | "online_lobby" | "settings" | "rules";

const SETTINGS_STORAGE_KEY = "stol_tennis_settings_v1";

interface SavedSettings {
  cameraPreset: CameraPreset;
  mouseSensitivity: number;
  volume: number;
  muted: boolean;
  deviceOverride: "auto" | DeviceKind;
}

const loadSavedSettings = (): SavedSettings => {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedSettings>;
      return {
        cameraPreset: parsed.cameraPreset ?? "firstPerson",
        mouseSensitivity:
          typeof parsed.mouseSensitivity === "number"
            ? parsed.mouseSensitivity
            : 1.0,
        volume: typeof parsed.volume === "number" ? parsed.volume : 0.8,
        muted: Boolean(parsed.muted),
        deviceOverride: parsed.deviceOverride ?? "auto",
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return {
    cameraPreset: "firstPerson",
    mouseSensitivity: 1.0,
    volume: 0.8,
    muted: false,
    deviceOverride: "auto",
  };
};

export const GamePage = () => {
  const { user } = useAuth();
  const defaultName = user?.email ? user.email.split("@")[0] : "O'yinchi";

  const [menuScreen, setMenuScreen] = useState<MenuScreen>("home");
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
  const [bestOf, setBestOf] = useState<1 | 3>(1);
  const [spinPreset, setSpinPreset] = useState<SpinPreset>("normal");

  const [tossPhase, setTossPhase] = useState<TossPhase>("idle");
  const [firstServer, setFirstServer] = useState<PlayerSide>("left");

  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [player, setPlayer] = useState<PlayerSide>("left");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(
    () => loadSavedSettings().cameraPreset
  );
  const [muted, setMuted] = useState(() => loadSavedSettings().muted);
  const [volume, setVolume] = useState(() => loadSavedSettings().volume);
  const [mouseSensitivity, setMouseSensitivity] = useState(
    () => loadSavedSettings().mouseSensitivity
  );
  const [deviceOverride, setDeviceOverride] = useState<"auto" | DeviceKind>(
    () => loadSavedSettings().deviceOverride
  );

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [autoDeviceKind, setAutoDeviceKind] = useState<DeviceKind>(() =>
    detectDeviceKind()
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
    leftSets: 0,
    rightSets: 0,
    currentSet: 1,
    bestOf: 1,
    leftSuper: 0,
    rightSuper: 0,
    currentServer: "left",
    phase: "serve_ready",
    deuce: false,
    lastEventText: "",
    spinLabel: "Tekis",
    winner: null,
  });

  const [resetSignal, setResetSignal] = useState(0);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);

  const sendRef = useRef<((payload: GameMessage) => void) | null>(null);
  const opponentPaddleRef = useRef({ x: PADDLE_X_OFFSET, z: 0, tilt: 0 });
  const pendingServeRef = useRef<{
    aimBias: number;
    kind: SwingKind;
    sideSpin: number;
  } | null>(null);
  const pendingSwingRef = useRef<{
    kind: SwingKind;
    sideSpin: number;
  } | null>(null);
  const remoteStateRef = useRef<{
    state: GameState;
    events: SoundEvent[];
    seq: number;
  } | null>(null);
  const remoteSeqRef = useRef(0);

  const myReadyRef = useRef(false);
  const opponentReadyRef = useRef(false);
  const playerNameRef = useRef(defaultName);
  const bestOfRef = useRef<1 | 3>(1);
  const playerRef = useRef<PlayerSide>("left");
  const tossTimersRef = useRef<number[]>([]);
  const noticeTimerRef = useRef<number | null>(null);
  const hudRef = useRef(hud);

  useEffect(() => {
    soundEngine.setVolume(volume);
    soundEngine.setMuted(muted);
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          cameraPreset,
          mouseSensitivity,
          volume,
          muted,
          deviceOverride,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [cameraPreset, mouseSensitivity, volume, muted, deviceOverride]);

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
    bestOfRef.current = bestOf;
  }, [bestOf]);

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
      setIsPseudoFullscreen((prev) => !prev);
    }
  }, [isPseudoFullscreen]);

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
    setSpinPreset("normal");
    myReadyRef.current = false;
    opponentReadyRef.current = false;
    setTossPhase("idle");
    setFirstServer("left");
    setHud({
      leftScore: 0,
      rightScore: 0,
      leftSets: 0,
      rightSets: 0,
      currentSet: 1,
      bestOf: bestOfRef.current,
      leftSuper: 0,
      rightSuper: 0,
      currentServer: "left",
      phase: "serve_ready",
      deuce: false,
      lastEventText: "",
      spinLabel: "Tekis",
      winner: null,
    });
    setResetSignal((n) => n + 1);
    opponentPaddleRef.current = { x: PADDLE_X_OFFSET, z: 0, tilt: 0 };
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
        tilt: 0,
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

  const leaveMatch = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setIsPseudoFullscreen(false);
    resetRoomState();
    setRoomId(null);
    setMode("idle");
    setMenuScreen("home");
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
    setStatus("Ulandi! Tayyor bo'lish tugmasini bosing.");
    sendRef.current?.({
      type: "playerInfo",
      name: playerNameRef.current,
      bestOf: playerRef.current === "left" ? bestOfRef.current : undefined,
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
        if (msg.bestOf && playerRef.current === "right") {
          setBestOf(msg.bestOf);
        }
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
        pendingServeRef.current = {
          aimBias: msg.aimBias,
          kind: msg.kind,
          sideSpin: msg.sideSpin,
        };
      } else if (msg.type === "swing") {
        pendingSwingRef.current = { kind: msg.kind, sideSpin: msg.sideSpin };
      } else if (msg.type === "paddle") {
        opponentPaddleRef.current = { x: msg.x, z: msg.z, tilt: msg.tilt };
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
        bestOf: player === "left" ? bestOf : undefined,
      });
    }
  };

  const launchBotFromMenu = () => {
    soundEngine.unlock();
    resetRoomState();
    setRoomId(null);
    setMode("bot");
    setPlayer("left");
    setOpponentName(`Bot (${BOT_PROFILES[botDifficulty].label})`);
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    runCoinToss(side);
  };

  const handleReady = () => {
    soundEngine.unlock();
    sendGameMessage({
      type: "playerInfo",
      name: playerName.trim() || defaultName,
      bestOf: player === "left" ? bestOf : undefined,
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
            )}

            {tossPhase !== "playing" && (
              <>
                {mode === "online" && roomId && (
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
                )}

                <div className="game-controls">
                  <button onClick={leaveMatch} className="btn-secondary">
                    ← Bosh menyuga qaytish
                  </button>
                  {status && <span className="game-status">{status}</span>}
                </div>
              </>
            )}

            {tossPhase === "idle" && (
              <div className="character-select-card">
                <div className="device-detected-badge">
                  {effectiveDevice === "mobile"
                    ? "📱 Telefon rejimi aniqlandi"
                    : "💻 Noutbuk / PC rejimi aniqlandi"}
                </div>
                <h3>Online Matchga Tayyorgarlik</h3>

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

                {player === "left" && (
                  <div className="format-section">
                    <span className="difficulty-label">🏆 O&apos;yin formati</span>
                    <div className="format-grid">
                      <button
                        type="button"
                        className={
                          bestOf === 1 ? "btn-diff btn-diff-active" : "btn-diff"
                        }
                        onClick={() => setBestOf(1)}
                      >
                        1 Set (Tezkor)
                      </button>
                      <button
                        type="button"
                        className={
                          bestOf === 3 ? "btn-diff btn-diff-active" : "btn-diff"
                        }
                        onClick={() => setBestOf(3)}
                      >
                        3 Setdan 2 g&apos;alaba (Pro)
                      </button>
                    </div>
                  </div>
                )}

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
                  {leftName} vs {rightName} •{" "}
                  {bestOf === 3 ? "3 setlik match" : "1 setlik match"}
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
                {/* Haqiqiy Broadcast Scoreboard */}
                <div className="broadcast-scoreboard">
                  <div className="sb-player sb-left">
                    <span
                      className={`sb-serve-dot ${
                        hud.currentServer === "left" && !hud.winner
                          ? "sb-serve-active"
                          : ""
                      }`}
                      title="Uzatish navbati"
                    />
                    <span className="sb-name">{leftName}</span>
                    {hud.bestOf === 3 && (
                      <span className="sb-sets">{hud.leftSets}</span>
                    )}
                    <span className="sb-score">{hud.leftScore}</span>
                  </div>

                  <div className="sb-center">
                    <span className="sb-set-badge">
                      {hud.bestOf === 3
                        ? `${hud.currentSet}-SET / BO3`
                        : `${WINNING_SCORE} OCHKO`}
                    </span>
                    <span className="sb-spin-badge">{hud.spinLabel}</span>
                    {hud.deuce && <span className="sb-deuce">DEUCE</span>}
                  </div>

                  <div className="sb-player sb-right">
                    <span className="sb-score">{hud.rightScore}</span>
                    {hud.bestOf === 3 && (
                      <span className="sb-sets">{hud.rightSets}</span>
                    )}
                    <span className="sb-name">{rightName}</span>
                    <span
                      className={`sb-serve-dot ${
                        hud.currentServer === "right" && !hud.winner
                          ? "sb-serve-active"
                          : ""
                      }`}
                      title="Uzatish navbati"
                    />
                  </div>
                </div>

                {/* Kamera + Full Screen + Pauza + Menyu paneli */}
                <div
                  className="camera-switcher"
                  role="group"
                  aria-label="O'yin boshqaruvi"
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
                      cameraPreset === "top" ? "btn-cam btn-cam-active" : "btn-cam"
                    }
                    onClick={() => setCameraPreset("top")}
                  >
                    🔝 Yuqori
                  </button>
                  <button
                    type="button"
                    className={
                      isFullscreen ? "btn-cam btn-cam-active" : "btn-cam"
                    }
                    onClick={toggleFullscreen}
                  >
                    {isFullscreen
                      ? "✕ Oddiy"
                      : effectiveDevice === "mobile"
                        ? "⛶ Full"
                        : "⛶ Full (F)"}
                  </button>
                  <button
                    type="button"
                    className={isGamePaused ? "btn-cam btn-cam-active" : "btn-cam"}
                    onClick={handleEscapeAction}
                  >
                    {mode === "bot"
                      ? effectiveDevice === "mobile"
                        ? "⚙️ Pauza"
                        : "⚙️ Pauza (Esc)"
                      : effectiveDevice === "mobile"
                        ? "⏸️ Pauza"
                        : "⏸️ Pauza (Esc)"}
                  </button>
                  {!isFullscreen && (
                    <button
                      type="button"
                      className="btn-cam"
                      onClick={leaveMatch}
                    >
                      🏠 Menyu
                    </button>
                  )}
                </div>

                {/* Jonli holat + Pointer Lock + Slow-Mo */}
                <div className="rules-status-bar">
                  {hud.lastEventText && (
                    <span className="event-pill">{hud.lastEventText}</span>
                  )}
                  {hud.phase === "point_over" && !hud.winner && (
                    <span className="slowmo-pill">🎬 Slow-Motion Replay</span>
                  )}
                  {effectiveDevice === "pc" &&
                    !isPointerLocked &&
                    !isGamePaused &&
                    !hud.winner && (
                      <button
                        type="button"
                        className="lock-hint-pill"
                        onClick={() => lockPointerRef.current?.()}
                      >
                        🖱️ Sichqonchani qulflash (Esc — chiqish)
                      </button>
                    )}
                </div>

                {pauseNotice && (
                  <div className="pause-notice-toast">{pauseNotice}</div>
                )}

                <div className="viewport-wrap">
                  <TableTennis3D
                    mode={mode === "bot" ? "bot" : "online"}
                    botDifficulty={botDifficulty}
                    bestOf={bestOf}
                    spinPreset={spinPreset}
                    deviceKind={effectiveDevice}
                    player={player}
                    firstServer={firstServer}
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

                  {/* G'olib ekrani overlay */}
                  {winnerName && (
                    <div className="pause-modal-backdrop">
                      <div className="pause-modal-card winner-modal-card">
                        <div className="winner-trophy">🏆</div>
                        <h2 className="winner-title">{winnerName} WIN!</h2>
                        <p className="pause-sub">
                          Yakuniy hisob:{" "}
                          <strong>
                            {leftName} {hud.leftScore} — {hud.rightScore}{" "}
                            {rightName}
                          </strong>
                          {hud.bestOf === 3 &&
                            ` (Setlar: ${hud.leftSets}:${hud.rightSets})`}
                        </p>
                        <div className="pause-actions">
                          <button
                            type="button"
                            onClick={handleRestart}
                            className="btn-ready"
                          >
                            🔄 Qayta o&apos;ynash (Qur&apos;a)
                          </button>
                          <button
                            type="button"
                            onClick={leaveMatch}
                            className="btn-secondary"
                          >
                            🏠 Bosh menyu
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bot Sozlamalar & Pauza yoki Online 30s Pauza Modal */}
                  {isGamePaused && !winnerName && (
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
                              💻 PC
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
                            🏠 Bosh menyu
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* To'p burish (Spin / Raketka burchagi) paneli - PC va Telefon uchun */}
                {!isGamePaused && !hud.winner && (
                  <div
                    className="spin-selector-bar"
                    role="group"
                    aria-label="To'p burish turi"
                  >
                    <span className="spin-bar-label">
                      🌀 Raketka burish{effectiveDevice === "pc" ? " (Q/E, G'ildirak)" : ""}:
                    </span>
                    {(
                      [
                        { id: "normal", label: "Tekis" },
                        { id: "topspin", label: "🔥 Topspin" },
                        { id: "backspin", label: "❄️ Kesma" },
                        { id: "side_left", label: "↺ Chap" },
                        { id: "side_right", label: "↻ O'ng" },
                      ] as Array<{ id: SpinPreset; label: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={
                          spinPreset === item.id
                            ? "btn-spin btn-spin-active"
                            : "btn-spin"
                        }
                        onPointerDown={(e) => {
                          e.preventDefault();
                          setSpinPreset(item.id);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Telefon (Mobile) uchun bosh barmoq boshqaruv tugmalari */}
                {effectiveDevice === "mobile" && !isGamePaused && !hud.winner && (
                  <div className="mobile-controls-bar">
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
                        💥 {isMyServe ? "Uzatish!" : "UDAR!"}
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
              </div>
            )}
          </div>
        ) : (
          <div className="menu-shell">
            {menuScreen === "home" && (
              <div className="main-menu-card">
                <div className="device-detected-badge">
                  {effectiveDevice === "mobile"
                    ? "📱 Telefon (Sensor) rejimi"
                    : "💻 Noutbuk / Kompyuter rejimi"}
                </div>
                <h2 className="menu-hero-title">🏓 STOL TENNIS 3D</h2>
                <p className="menu-hero-sub">
                  Real 3D fizika, raketka burish (spin), Super Udar va jonli
                  online bellashuv
                </p>

                <div className="menu-tiles">
                  <button
                    type="button"
                    className="menu-tile menu-tile-primary"
                    onClick={() => setMenuScreen("bot_setup")}
                  >
                    <span className="tile-icon">🤖</span>
                    <div className="tile-text">
                      <strong>Bot bilan o&apos;ynash</strong>
                      <span>5 ta daraja (Very Easy → Expert) • Tezkor match</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("online_lobby")}
                  >
                    <span className="tile-icon">🌐</span>
                    <div className="tile-text">
                      <strong>
                        Online O&apos;yin
                        {invites.length > 0 && ` (${invites.length} taklif)`}
                      </strong>
                      <span>Do&apos;stingizni taklif qiling yoki xona oching</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("settings")}
                  >
                    <span className="tile-icon">⚙️</span>
                    <div className="tile-text">
                      <strong>Sozlamalar</strong>
                      <span>Kamera, sezgirlik, ovoz va boshqaruv</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("rules")}
                  >
                    <span className="tile-icon">📖</span>
                    <div className="tile-text">
                      <strong>Boshqaruv &amp; Qoidalar</strong>
                      <span>Spin burish, Super Udar va ITTF qoidalari</span>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {menuScreen === "bot_setup" && (
              <div className="character-select-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>🤖 Bot bilan o&apos;yin</h3>
                </div>

                <div className="form-group name-input-wrap">
                  <label htmlFor="bot-player-name">O&apos;yinchi ismingiz</label>
                  <input
                    id="bot-player-name"
                    type="text"
                    maxLength={24}
                    placeholder="Ismingizni kiriting"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                  />
                </div>

                <div className="difficulty-section">
                  <span className="difficulty-label">Bot darajasi</span>
                  <div className="difficulty-grid">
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

                <div className="format-section">
                  <span className="difficulty-label">🏆 Match formati</span>
                  <div className="format-grid">
                    <button
                      type="button"
                      className={
                        bestOf === 1 ? "btn-diff btn-diff-active" : "btn-diff"
                      }
                      onClick={() => setBestOf(1)}
                    >
                      1 Set (11 ochko)
                    </button>
                    <button
                      type="button"
                      className={
                        bestOf === 3 ? "btn-diff btn-diff-active" : "btn-diff"
                      }
                      onClick={() => setBestOf(3)}
                    >
                      3 Setdan 2 g&apos;alaba
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={launchBotFromMenu}
                  className="btn-ready start-match-btn"
                >
                  🪙 Qur&apos;a tashlash va boshlash
                </button>
              </div>
            )}

            {menuScreen === "online_lobby" && (
              <div className="lobby">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>🌐 Online Arena</h3>
                </div>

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
                    <p>Hozircha takliflar yo&apos;q</p>
                  ) : (
                    <ul>
                      {invites.map((inv) => (
                        <li key={inv.id}>
                          <span>{inv.fromEmail} sizni o&apos;yinga taklif qildi</span>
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
                  <h3>Xona orqali ulanish</h3>
                  <button onClick={createRoom} className="btn-primary">
                    Yangi o&apos;yin xonasini yaratish
                  </button>

                  <form onSubmit={joinRoomById} className="join-room-form">
                    <input
                      type="text"
                      placeholder="Xona ID kiriting (masalan: room_...)"
                      value={joinRoomInput}
                      onChange={(e) => setJoinRoomInput(e.target.value)}
                    />
                    <button type="submit" className="btn-secondary">
                      Qo&apos;shilish
                    </button>
                  </form>
                </div>
              </div>
            )}

            {menuScreen === "settings" && (
              <div className="character-select-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>⚙️ Sozlamalar</h3>
                </div>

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
                  <label htmlFor="menu-sens-slider" className="settings-label">
                    🖱️/📱 Sezgirlik:{" "}
                    <strong>{mouseSensitivity.toFixed(1)}x</strong>
                  </label>
                  <input
                    id="menu-sens-slider"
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
                  <label htmlFor="menu-vol-slider" className="settings-label">
                    🔊 Ovoz balandligi:{" "}
                    <strong>
                      {muted ? "O'chiq" : `${Math.round(volume * 100)}%`}
                    </strong>
                  </label>
                  <input
                    id="menu-vol-slider"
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

                <div className="settings-group">
                  <span className="settings-label">📲 Qurilma rejimi</span>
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
                      💻 PC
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
              </div>
            )}

            {menuScreen === "rules" && (
              <div className="character-select-card rules-guide-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>📖 Boshqaruv &amp; Qoidalar</h3>
                </div>

                <div className="rules-guide-grid">
                  <div className="guide-box">
                    <h4>💻 Kompyuter / Noutbuk</h4>
                    <ul>
                      <li>Sichqoncha bilan raketkani boshqaring</li>
                      <li>
                        <strong>Chap Click:</strong> Kuchli zarba •{" "}
                        <strong>O&apos;ng Click:</strong> Sekin qaytarish
                      </li>
                      <li>
                        <strong>G&apos;ildirak / Q, E:</strong> Raketkani burish
                        (Topspin / Kesma)
                      </li>
                      <li>
                        <strong>Space + Click:</strong> ⚡ Super Udar (100% da)
                      </li>
                      <li>
                        <strong>F:</strong> Full Screen • <strong>Esc:</strong>{" "}
                        Pauza / Sozlamalar
                      </li>
                    </ul>
                  </div>

                  <div className="guide-box">
                    <h4>📱 Telefon (Sensor)</h4>
                    <ul>
                      <li>Maydonda barmoqni surib raketkani harakatlantiring</li>
                      <li>
                        <strong>💥 UDAR / 🪶 Sekin:</strong> pastdagi tugmalar
                      </li>
                      <li>
                        <strong>🌀 Burish tugmalari:</strong> Topspin, Kesma,
                        Chap/O&apos;ng
                      </li>
                      <li>
                        <strong>⚡ SUPER UDAR:</strong> 100% to&apos;lganda bir
                        bosing
                      </li>
                    </ul>
                  </div>

                  <div className="guide-box">
                    <h4>🏓 Haqiqiy Stol Tennisi Qoidalari</h4>
                    <ul>
                      <li>
                        To&apos;p uzatishda avval o&apos;z yarmingizga, keyin
                        raqib yarmiga tushishi shart
                      </li>
                      <li>
                        Stol yonlarida devor yo&apos;q — chiziqdan chiqsa{" "}
                        <strong>Out</strong>
                      </li>
                      <li>
                        11 ochkogacha o&apos;ynaladi (10:10 dan 2 ochko farq —{" "}
                        <strong>Deuce</strong>)
                      </li>
                      <li>
                        Super Udar: to&apos;pga teginish +15%, ochko olish +30%
                        (2 barobar!)
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </>
  );
};
