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
  type SwipeShotData,
  type SwingKind,
} from "../utils/gameHelpers";
import {
  ARENA_THEMES,
  BATS,
  CAREER_OPPONENTS,
  MINI_GAMES,
  getBatById,
  loadCareerProgress,
  saveCareerProgress,
  type ArenaId,
  type CareerOpponent,
  type CareerProgress,
  type ControlScheme,
  type MiniGameId,
} from "../data/tttContent";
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
type MenuScreen =
  | "home"
  | "career"
  | "arcade"
  | "bats"
  | "bot_setup"
  | "online_lobby"
  | "settings"
  | "rules";

const SETTINGS_STORAGE_KEY = "stol_tennis_settings_v2";

interface SavedSettings {
  cameraPreset: CameraPreset;
  mouseSensitivity: number;
  volume: number;
  muted: boolean;
  deviceOverride: "auto" | DeviceKind;
  controlScheme: ControlScheme;
  autoFootwork: boolean;
  ghostPaddle: boolean;
}

const loadSavedSettings = (): SavedSettings => {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedSettings>;
      return {
        cameraPreset: parsed.cameraPreset ?? "player",
        mouseSensitivity:
          typeof parsed.mouseSensitivity === "number"
            ? parsed.mouseSensitivity
            : 1.0,
        volume: typeof parsed.volume === "number" ? parsed.volume : 0.8,
        muted: Boolean(parsed.muted),
        deviceOverride: parsed.deviceOverride ?? "auto",
        controlScheme: parsed.controlScheme ?? "swipe",
        autoFootwork: parsed.autoFootwork ?? true,
        ghostPaddle: parsed.ghostPaddle ?? true,
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return {
    cameraPreset: "player",
    mouseSensitivity: 1.0,
    volume: 0.8,
    muted: false,
    deviceOverride: "auto",
    controlScheme: "swipe",
    autoFootwork: true,
    ghostPaddle: true,
  };
};

interface MatchRewardSummary {
  coinsEarned: number;
  noBoostMedal?: boolean;
  underdogBat?: boolean;
  newRecord?: boolean;
}

const EMPTY_HUD = (
  bestOf: 1 | 3 = 1,
  boostEnabled = true,
  miniGame: MiniGameId = "none"
): HudSnapshot => ({
  leftScore: 0,
  rightScore: 0,
  leftSets: 0,
  rightSets: 0,
  currentSet: 1,
  bestOf,
  leftSuper: 0,
  rightSuper: 0,
  currentServer: "left",
  phase: "serve_ready",
  deuce: false,
  lastEventText: "",
  spinLabel: "Tekis",
  shotCallout: "",
  boostEnabled,
  miniGame,
  arcadeScore: 0,
  arcadeStreak: 0,
  arcadeBestStreak: 0,
  arcadeBallsLeft: 0,
  winner: null,
});

export const GamePage = () => {
  const { user } = useAuth();
  const defaultName = user?.email ? user.email.split("@")[0] : "O'yinchi";

  const [menuScreen, setMenuScreen] = useState<MenuScreen>("home");
  const [career, setCareer] = useState<CareerProgress>(() =>
    loadCareerProgress()
  );
  const [careerBoostEnabled, setCareerBoostEnabled] = useState(false);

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

  const [matchArena, setMatchArena] = useState<ArenaId>("club");
  const [matchBoostEnabled, setMatchBoostEnabled] = useState(true);
  const [matchMiniGame, setMatchMiniGame] = useState<MiniGameId>("none");
  const [activeCareerOpponent, setActiveCareerOpponent] =
    useState<CareerOpponent | null>(null);
  const [quickArena, setQuickArena] = useState<ArenaId>("club");
  const [rewardSummary, setRewardSummary] = useState<MatchRewardSummary | null>(
    null
  );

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
  const [controlScheme, setControlScheme] = useState<ControlScheme>(
    () => loadSavedSettings().controlScheme
  );
  const [autoFootwork, setAutoFootwork] = useState(
    () => loadSavedSettings().autoFootwork
  );
  const [ghostPaddle, setGhostPaddle] = useState(
    () => loadSavedSettings().ghostPaddle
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
  const rewardClaimedRef = useRef(false);

  const effectiveDevice: DeviceKind =
    deviceOverride === "auto" ? autoDeviceKind : deviceOverride;
  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;
  const equippedBat = getBatById(career.equippedBatId);

  const [hud, setHud] = useState<HudSnapshot>(() => EMPTY_HUD(1, true, "none"));

  const [resetSignal, setResetSignal] = useState(0);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);

  const sendRef = useRef<((payload: GameMessage) => void) | null>(null);
  const opponentPaddleRef = useRef({ x: PADDLE_X_OFFSET, z: 0, tilt: 0 });
  const pendingServeRef = useRef<{
    aimBias: number;
    kind: SwingKind;
    sideSpin: number;
    swipe?: SwipeShotData;
  } | null>(null);
  const pendingSwingRef = useRef<{
    kind: SwingKind;
    sideSpin: number;
    swipe?: SwipeShotData;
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
          controlScheme,
          autoFootwork,
          ghostPaddle,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    cameraPreset,
    mouseSensitivity,
    volume,
    muted,
    deviceOverride,
    controlScheme,
    autoFootwork,
    ghostPaddle,
  ]);

  useEffect(() => {
    saveCareerProgress(career);
  }, [career]);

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

  const handleHudUpdate = useCallback(
    (nextHud: HudSnapshot) => {
      setHud(nextHud);

      if (!nextHud.winner) {
        rewardClaimedRef.current = false;
        return;
      }
      if (rewardClaimedRef.current) return;
      rewardClaimedRef.current = true;

      if (nextHud.miniGame !== "none") {
        const mg = nextHud.miniGame;
        const coinsEarned = Math.max(15, Math.round(nextHud.arcadeScore / 12));
        const prevBest = career.miniGameHighScores[mg] ?? 0;
        const isRecord = nextHud.arcadeScore > prevBest;
        setCareer((prev) => ({
          ...prev,
          coins: prev.coins + coinsEarned,
          miniGameHighScores: {
            ...prev.miniGameHighScores,
            [mg]: Math.max(prev.miniGameHighScores[mg] ?? 0, nextHud.arcadeScore),
          },
        }));
        setRewardSummary({ coinsEarned, newRecord: isRecord });
        return;
      }

      if (nextHud.winner === playerRef.current) {
        const isNoBoost = !matchBoostEnabled;
        const isLostAndFound = career.equippedBatId === "lost_and_found";

        if (activeCareerOpponent) {
          const base = activeCareerOpponent.rewardCoins;
          const bonus = isNoBoost ? activeCareerOpponent.noBoostBonusCoins : 0;
          const coinsEarned = base + bonus;
          setCareer((prev) => ({
            ...prev,
            coins: prev.coins + coinsEarned,
            beatenOpponents: prev.beatenOpponents.includes(
              activeCareerOpponent.id
            )
              ? prev.beatenOpponents
              : [...prev.beatenOpponents, activeCareerOpponent.id],
            noBoostOpponents:
              isNoBoost &&
              !prev.noBoostOpponents.includes(activeCareerOpponent.id)
                ? [...prev.noBoostOpponents, activeCareerOpponent.id]
                : prev.noBoostOpponents,
          }));
          setRewardSummary({
            coinsEarned,
            noBoostMedal: isNoBoost,
            underdogBat: isLostAndFound,
          });
        } else {
          const base = mode === "online" ? 150 : 80;
          const bonus = isNoBoost ? 40 : 0;
          const coinsEarned = base + bonus;
          setCareer((prev) => ({ ...prev, coins: prev.coins + coinsEarned }));
          setRewardSummary({
            coinsEarned,
            noBoostMedal: isNoBoost,
            underdogBat: isLostAndFound,
          });
        }
      } else {
        const coinsEarned = 20;
        setCareer((prev) => ({ ...prev, coins: prev.coins + coinsEarned }));
        setRewardSummary({ coinsEarned });
      }
    },
    [
      activeCareerOpponent,
      career.equippedBatId,
      career.miniGameHighScores,
      matchBoostEnabled,
      mode,
    ]
  );

  const resetRoomState = useCallback(() => {
    clearTossTimers();
    rewardClaimedRef.current = false;
    setRewardSummary(null);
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
    setHud(EMPTY_HUD(bestOfRef.current, true, "none"));
    setResetSignal((n) => n + 1);
    opponentPaddleRef.current = { x: PADDLE_X_OFFSET, z: 0, tilt: 0 };
    pendingServeRef.current = null;
    pendingSwingRef.current = null;
    remoteStateRef.current = null;
  }, [clearTossTimers]);

  const runCoinToss = useCallback(
    (winnerSide: PlayerSide, skipToss = false) => {
      clearTossTimers();
      rewardClaimedRef.current = false;
      setRewardSummary(null);
      soundEngine.unlock();
      setBotPaused(false);
      setOnlinePauseSeconds(null);
      setFirstServer(winnerSide);

      if (skipToss) {
        setResetSignal((n) => n + 1);
        setTossPhase("playing");
        return;
      }

      soundEngine.playCoinToss();
      setTossPhase("tossing");

      const t1 = window.setTimeout(() => {
        soundEngine.playCoinToss();
        setTossPhase("revealed");
      }, 1400);

      const t2 = window.setTimeout(() => {
        setResetSignal((n) => n + 1);
        setTossPhase("playing");
      }, 2500);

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
      setActiveCareerOpponent(null);
      setMatchMiniGame("none");
      setMatchArena("national");
      setMatchBoostEnabled(true);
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
    setActiveCareerOpponent(null);
    setMatchMiniGame("none");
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
        if (
          msg.boostEnabled !== undefined &&
          playerRef.current === "right"
        ) {
          setMatchBoostEnabled(msg.boostEnabled);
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
          swipe: msg.swipe,
        };
      } else if (msg.type === "swing") {
        pendingSwingRef.current = {
          kind: msg.kind,
          sideSpin: msg.sideSpin,
          swipe: msg.swipe,
        };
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

  const launchCareerOpponent = (opp: CareerOpponent) => {
    soundEngine.unlock();
    resetRoomState();
    setRoomId(null);
    setActiveCareerOpponent(opp);
    setBotDifficulty(opp.difficulty);
    setBestOf(opp.bestOf);
    setMatchArena(opp.arena);
    setMatchBoostEnabled(careerBoostEnabled);
    setMatchMiniGame("none");
    setMode("bot");
    setPlayer("left");
    setOpponentName(`${opp.countryFlag} ${opp.name}`);
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    runCoinToss(side);
  };

  const launchMiniGame = (mgId: Exclude<MiniGameId, "none">) => {
    const meta = MINI_GAMES.find((m) => m.id === mgId) ?? MINI_GAMES[0];
    soundEngine.unlock();
    resetRoomState();
    setRoomId(null);
    setActiveCareerOpponent(null);
    setBotDifficulty("very_easy");
    setBestOf(1);
    setMatchArena(meta.arena);
    setMatchBoostEnabled(false);
    setMatchMiniGame(mgId);
    setMode("bot");
    setPlayer("left");
    setOpponentName("🤖 Wiff Waff");
    runCoinToss("right", true);
  };

  const launchQuickBotFromMenu = () => {
    soundEngine.unlock();
    resetRoomState();
    setRoomId(null);
    setActiveCareerOpponent(null);
    setMatchArena(quickArena);
    setMatchBoostEnabled(true);
    setMatchMiniGame("none");
    setMode("bot");
    setPlayer("left");
    setOpponentName(`Bot (${BOT_PROFILES[botDifficulty].label})`);
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    runCoinToss(side);
  };

  const buyOrEquipBat = (batId: string) => {
    const bat = getBatById(batId);
    if (career.unlockedBats.includes(bat.id)) {
      setCareer((prev) => ({ ...prev, equippedBatId: bat.id }));
      soundEngine.unlock();
      soundEngine.playTargetHit(false);
      return;
    }
    if (career.coins < bat.cost) return;
    setCareer((prev) => ({
      ...prev,
      coins: prev.coins - bat.cost,
      unlockedBats: [...prev.unlockedBats, bat.id],
      equippedBatId: bat.id,
    }));
    soundEngine.unlock();
    soundEngine.playSuperReady();
  };

  const handleReady = () => {
    soundEngine.unlock();
    sendGameMessage({
      type: "playerInfo",
      name: playerName.trim() || defaultName,
      bestOf: player === "left" ? bestOf : undefined,
      boostEnabled: player === "left" ? matchBoostEnabled : undefined,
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
    if (matchMiniGame !== "none") {
      runCoinToss("right", true);
      return;
    }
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
  const resolvedRightFallback = activeCareerOpponent
    ? `${activeCareerOpponent.countryFlag} ${activeCareerOpponent.name}`
    : matchMiniGame !== "none"
      ? "🤖 Wiff Waff"
      : `Bot (${BOT_PROFILES[botDifficulty].label})`;

  const leftName = player === "left" ? resolvedMyName : opponentName;
  const rightName =
    mode === "bot"
      ? resolvedRightFallback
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

  const currentMiniMeta =
    matchMiniGame !== "none"
      ? MINI_GAMES.find((m) => m.id === matchMiniGame)
      : null;

  const opponentIsRobot =
    Boolean(activeCareerOpponent?.isRobot) || matchMiniGame !== "none";
  const opponentIsBoss = Boolean(activeCareerOpponent?.isBoss);
  const opponentRacketColor = activeCareerOpponent?.racketColor ?? 0xf43f5e;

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
                  {ARENA_THEMES[matchArena].name} •{" "}
                  {bestOf === 3 ? "BO3" : "BO1"}
                  {!matchBoostEnabled && " • 🛡️ Boostsiz"}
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
                {/* Table Tennis Touch Minimal Broadcast Scoreboard */}
                <div className="broadcast-scoreboard">
                  {hud.miniGame !== "none" ? (
                    <>
                      <div className="sb-player sb-left">
                        <span className="sb-name">
                          {currentMiniMeta?.icon} {currentMiniMeta?.name}
                        </span>
                        <span className="sb-score">{hud.arcadeScore}</span>
                      </div>
                      <div className="sb-center">
                        <span className="sb-set-badge">
                          SERIYA: {hud.arcadeStreak}x (Best:{" "}
                          {hud.arcadeBestStreak})
                        </span>
                        <span className="sb-spin-badge">{hud.spinLabel}</span>
                      </div>
                      <div className="sb-player sb-right">
                        <span className="sb-sets">
                          🎱 Qoldi: {hud.arcadeBallsLeft}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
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
                          {ARENA_THEMES[matchArena].bannerText} •{" "}
                          {hud.bestOf === 3
                            ? `${hud.currentSet}-SET`
                            : `${WINNING_SCORE} OCHKO`}
                        </span>
                        <div className="sb-sub-pills">
                          <span className="sb-spin-badge">{hud.spinLabel}</span>
                          {!matchBoostEnabled && (
                            <span className="sb-noboost-badge">
                              🛡️ BOOSTSIZ
                            </span>
                          )}
                          {hud.deuce && <span className="sb-deuce">DEUCE</span>}
                        </div>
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
                    </>
                  )}
                </div>

                {/* Kamera + Boshqaruv rejimi + Full Screen + Pauza */}
                <div
                  className="camera-switcher"
                  role="group"
                  aria-label="O'yin boshqaruvi"
                >
                  <button
                    type="button"
                    className={
                      cameraPreset === "player"
                        ? "btn-cam btn-cam-active"
                        : "btn-cam"
                    }
                    onClick={() => setCameraPreset("player")}
                  >
                    🎥 TTT Kamera
                  </button>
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
                      controlScheme === "swipe"
                        ? "btn-cam btn-cam-active"
                        : "btn-cam"
                    }
                    onClick={() =>
                      setControlScheme((s) =>
                        s === "swipe" ? "classic" : "swipe"
                      )
                    }
                    title="Swipe yoki Klassik sichqoncha qulfi"
                  >
                    {controlScheme === "swipe" ? "☝️ TTT Swipe" : "🖱️ Klassik"}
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

                {/* Jonli holat & ko'rsatma */}
                <div className="rules-status-bar">
                  {hud.lastEventText && (
                    <span className="event-pill">{hud.lastEventText}</span>
                  )}
                  {hud.phase === "point_over" &&
                    !hud.winner &&
                    hud.miniGame === "none" && (
                      <span className="slowmo-pill">🎬 Slow-Motion Replay</span>
                    )}
                  {controlScheme === "classic" &&
                    effectiveDevice === "pc" &&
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
                    arena={matchArena}
                    controlScheme={controlScheme}
                    autoFootwork={autoFootwork}
                    boostEnabled={matchBoostEnabled}
                    miniGame={matchMiniGame}
                    equippedBat={equippedBat}
                    opponentIsRobot={opponentIsRobot}
                    opponentIsBoss={opponentIsBoss}
                    opponentRacketColor={opponentRacketColor}
                    ghostPaddle={ghostPaddle}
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
                    onHudUpdate={handleHudUpdate}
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

                  {/* G'olib / Mini-o'yin natija oynasi */}
                  {winnerName && (
                    <div className="pause-modal-backdrop">
                      <div className="pause-modal-card winner-modal-card">
                        <div className="winner-trophy">
                          {hud.miniGame !== "none"
                            ? "🎯"
                            : hud.winner === player
                              ? "🏆"
                              : "🥈"}
                        </div>
                        <h2 className="winner-title">
                          {hud.miniGame !== "none"
                            ? `NATIJA: ${hud.arcadeScore} BALL`
                            : `${winnerName} WIN!`}
                        </h2>
                        <p className="pause-sub">
                          {hud.miniGame !== "none" ? (
                            <>
                              Eng yaxshi seriya:{" "}
                              <strong>{hud.arcadeBestStreak}x</strong>
                              {rewardSummary?.newRecord && (
                                <span className="reward-pill">
                                  ⭐ YANGI REKORD!
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              Yakuniy hisob:{" "}
                              <strong>
                                {leftName} {hud.leftScore} — {hud.rightScore}{" "}
                                {rightName}
                              </strong>
                              {hud.bestOf === 3 &&
                                ` (Setlar: ${hud.leftSets}:${hud.rightSets})`}
                            </>
                          )}
                        </p>

                        {rewardSummary && (
                          <div className="reward-badges-row">
                            <span className="reward-pill">
                              🪙 +{rewardSummary.coinsEarned} tanga
                            </span>
                            {rewardSummary.noBoostMedal && (
                              <span className="reward-pill reward-pill-gold">
                                🛡️ NO BOOST MEDAL!
                              </span>
                            )}
                            {rewardSummary.underdogBat && (
                              <span className="reward-pill reward-pill-gold">
                                🏓 Lost &amp; Found Challenge!
                              </span>
                            )}
                          </div>
                        )}

                        <div className="pause-actions">
                          <button
                            type="button"
                            onClick={handleRestart}
                            className="btn-ready"
                          >
                            🔄 Qayta o&apos;ynash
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

                  {/* Pauza / Sozlamalar Modal */}
                  {isGamePaused && !winnerName && (
                    <div className="pause-modal-backdrop">
                      <div className="pause-modal-card">
                        {mode === "online" && onlinePauseSeconds !== null ? (
                          <>
                            <h3>⏸️ Online Pauza</h3>
                            <p className="pause-sub">
                              Pauza qo&apos;ydi:{" "}
                              <strong>{onlinePausedBy}</strong>
                            </p>
                            <div className="pause-countdown-badge">
                              ⏳ {onlinePauseSeconds} soniya
                            </div>
                          </>
                        ) : (
                          <>
                            <h3>⚙️ Pauza &amp; Sozlamalar</h3>
                            <p className="pause-sub">
                              Raketka: <strong>{equippedBat.name}</strong>
                            </p>
                          </>
                        )}

                        <div className="settings-group">
                          <span className="settings-label">
                            ☝️ Zarba boshqaruvi
                          </span>
                          <div className="settings-device-grid">
                            <button
                              type="button"
                              className={
                                controlScheme === "swipe"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setControlScheme("swipe")}
                            >
                              ☝️ TTT Swipe
                            </button>
                            <button
                              type="button"
                              className={
                                controlScheme === "classic"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setControlScheme("classic")}
                            >
                              🖱️ Klassik
                            </button>
                            <button
                              type="button"
                              className={
                                autoFootwork
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setAutoFootwork((v) => !v)}
                            >
                              🦶 Avto-joy: {autoFootwork ? "ON" : "OFF"}
                            </button>
                          </div>
                        </div>

                        <div className="settings-group">
                          <span className="settings-label">
                            🎥 Kamera &amp; Shaffof raketka
                          </span>
                          <div className="settings-cam-grid">
                            <button
                              type="button"
                              className={
                                cameraPreset === "player"
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setCameraPreset("player")}
                            >
                              🎥 TTT
                            </button>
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
                                ghostPaddle
                                  ? "btn-cam btn-cam-active"
                                  : "btn-cam"
                              }
                              onClick={() => setGhostPaddle((v) => !v)}
                            >
                              👻 Shaffof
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
                          <label htmlFor="volume-slider" className="settings-label">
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

                {/* Pastki To'p Burish (Spin Preset) paneli */}
                {!isGamePaused && !hud.winner && (
                  <div
                    className="spin-selector-bar"
                    role="group"
                    aria-label="To'p burish turi"
                  >
                    <span className="spin-bar-label">
                      {controlScheme === "swipe"
                        ? "☝️ Maydonda egri swipe qiling yoki tanlang:"
                        : "🌀 Raketka burish (Q/E, G'ildirak):"}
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

                {/* Telefon / Quick Tap tugmalari */}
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
                        🪶 {isMyServe ? "Sekin uzatish" : "Kesma"}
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
                      {hud.boostEnabled ? (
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
                            ? "BOOST UDAR!"
                            : `Boost ${Math.round(mySuper)}%`}
                        </button>
                      ) : (
                        <div className="btn-mobile-action btn-mobile-noboost">
                          🛡️ Boostsiz
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Super / Boost ko'rsatkichlari */}
                {hud.miniGame === "none" &&
                  (hud.boostEnabled ? (
                    <div className="super-meters-row">
                      <div
                        className={`super-meter-box ${
                          hud.leftSuper >= SUPER_MAX ? "super-ready" : ""
                        }`}
                      >
                        <div className="super-meter-head">
                          <span>⚡ {leftName} Boost</span>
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
                              ? "TAYYOR! ⚡ BOOST UDAR bosing!"
                              : "TAYYOR! SPACE ushlab turib Swipe/Click qiling!"}
                          </div>
                        )}
                      </div>

                      <div
                        className={`super-meter-box ${
                          hud.rightSuper >= SUPER_MAX ? "super-ready" : ""
                        }`}
                      >
                        <div className="super-meter-head">
                          <span>⚡ {rightName} Boost</span>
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
                              ? "TAYYOR! ⚡ BOOST UDAR bosing!"
                              : "TAYYOR! SPACE ushlab turib Swipe/Click qiling!"}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="noboost-challenge-banner">
                      🛡️ <strong>Boostsiz Toza Bellashuv (Clean Challenge)</strong>{" "}
                      — G&apos;alaba uchun maxsus medal va bonus tanga beriladi!
                    </div>
                  ))}
              </div>
            )}
          </div>
        ) : (
          <div className="menu-shell">
            {menuScreen === "home" && (
              <div className="main-menu-card">
                <div className="clubhouse-topbar">
                  <span className="device-detected-badge">
                    {effectiveDevice === "mobile"
                      ? "📱 Telefon rejimi"
                      : "💻 Kompyuter rejimi"}{" "}
                    • {controlScheme === "swipe" ? "☝️ TTT Swipe" : "🖱️ Klassik"}
                  </span>
                  <div className="clubhouse-wallet">
                    <span className="wallet-pill">🪙 {career.coins}</span>
                    <span className="wallet-pill">
                      🛡️ {career.noBoostOpponents.length}/{CAREER_OPPONENTS.length}
                    </span>
                  </div>
                </div>

                <h2 className="menu-hero-title">🏓 TABLE TENNIS TOUCH 3D</h2>
                <p className="menu-hero-sub">
                  Karyera (Kao Jianjun Boss • Boostsiz sinov), Wiff Waff
                  Mini-O&apos;yinlari, Egri Swipe fizikasi va Online 3D arena
                </p>

                <div className="equipped-bat-banner">
                  <div className="bat-banner-info">
                    <strong>🏓 {equippedBat.name}</strong>
                    <span>{equippedBat.subtitle}</span>
                  </div>
                  <div className="bat-mini-stats">
                    <span>⚡ {equippedBat.statsDisplay.speed}</span>
                    <span>🌀 {equippedBat.statsDisplay.spin}</span>
                    <span>🎯 {equippedBat.statsDisplay.control}</span>
                  </div>
                </div>

                <div className="menu-tiles">
                  <button
                    type="button"
                    className="menu-tile menu-tile-primary"
                    onClick={() => setMenuScreen("career")}
                  >
                    <span className="tile-icon">🏆</span>
                    <div className="tile-text">
                      <strong>Karyera (Club → Kao Jianjun)</strong>
                      <span>
                        {career.beatenOpponents.length}/{CAREER_OPPONENTS.length}{" "}
                        g&apos;alaba • Boostsiz Challenge!
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("arcade")}
                  >
                    <span className="tile-icon">🎯</span>
                    <div className="tile-text">
                      <strong>Mini-O&apos;yinlar (Wiff Waff)</strong>
                      <span>Accuracy Zones, Skittles &amp; Half Table</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("bot_setup")}
                  >
                    <span className="tile-icon">🤖</span>
                    <div className="tile-text">
                      <strong>Tezkor Bot Match</strong>
                      <span>5 daraja + 4 xil Arena mavzusi</span>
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
                        Online P2P Arena
                        {invites.length > 0 && ` (${invites.length})`}
                      </strong>
                      <span>Do&apos;stingiz bilan jonli 1v1 bellashuv</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("bats")}
                  >
                    <span className="tile-icon">🏓</span>
                    <div className="tile-text">
                      <strong>Raketkalar Do&apos;koni</strong>
                      <span>Lost &amp; Found → Imperial Jade (Statlar)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="menu-tile"
                    onClick={() => setMenuScreen("settings")}
                  >
                    <span className="tile-icon">⚙️</span>
                    <div className="tile-text">
                      <strong>Sozlamalar &amp; Qoidalar</strong>
                      <span>Swipe, Kamera, Ovoz va Qo&apos;llanma</span>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {menuScreen === "career" && (
              <div className="character-select-card career-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>🏆 Karyera &amp; World Boss</h3>
                  <span className="wallet-pill">🪙 {career.coins}</span>
                </div>

                <div className="career-boost-toggle-row">
                  <button
                    type="button"
                    className={
                      !careerBoostEnabled
                        ? "btn-diff btn-diff-active"
                        : "btn-diff"
                    }
                    onClick={() => setCareerBoostEnabled(false)}
                  >
                    🛡️ Boostsiz (Kao Challenge +Bonus)
                  </button>
                  <button
                    type="button"
                    className={
                      careerBoostEnabled
                        ? "btn-diff btn-diff-active"
                        : "btn-diff"
                    }
                    onClick={() => setCareerBoostEnabled(true)}
                  >
                    ⚡ Boost Yoqilgan
                  </button>
                </div>

                <div className="career-roster">
                  {CAREER_OPPONENTS.map((opp) => {
                    const beaten = career.beatenOpponents.includes(opp.id);
                    const noBoostDone = career.noBoostOpponents.includes(opp.id);
                    return (
                      <div
                        key={opp.id}
                        className={`career-opp-card ${
                          opp.isBoss ? "career-opp-boss" : ""
                        }`}
                      >
                        <div className="opp-top">
                          <span className="opp-flag">{opp.countryFlag}</span>
                          <div className="opp-title-col">
                            <strong>
                              {opp.order}. {opp.name}
                            </strong>
                            <span className="opp-tier">
                              {opp.tier} • {opp.title} •{" "}
                              {opp.bestOf === 3 ? "BO3" : "BO1"}
                            </span>
                          </div>
                          <div className="opp-badges">
                            {beaten && (
                              <span className="badge-beaten">✓ Yengilgan</span>
                            )}
                            {noBoostDone && (
                              <span className="badge-noboost">
                                🛡️ NO BOOST
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="opp-desc">{opp.description}</p>
                        <div className="opp-footer">
                          <span className="opp-style">⚡ {opp.styleTag}</span>
                          <button
                            type="button"
                            className={
                              opp.isBoss ? "btn-ready" : "btn-secondary"
                            }
                            onClick={() => launchCareerOpponent(opp)}
                          >
                            ▶ O&apos;ynash (+{opp.rewardCoins}
                            {!careerBoostEnabled
                              ? `+${opp.noBoostBonusCoins}`
                              : ""}{" "}
                            🪙)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {menuScreen === "arcade" && (
              <div className="character-select-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>🎯 Mini-O&apos;yinlar (Wiff Waff Arcade)</h3>
                  <span className="wallet-pill">🪙 {career.coins}</span>
                </div>

                <div className="career-roster">
                  {MINI_GAMES.map((mg) => {
                    const best = career.miniGameHighScores[mg.id] ?? 0;
                    return (
                      <div key={mg.id} className="career-opp-card">
                        <div className="opp-top">
                          <span className="opp-flag">{mg.icon}</span>
                          <div className="opp-title-col">
                            <strong>{mg.name}</strong>
                            <span className="opp-tier">
                              {mg.subtitle} • {ARENA_THEMES[mg.arena].name}
                            </span>
                          </div>
                          <span className="badge-beaten">Rekord: {best}</span>
                        </div>
                        <p className="opp-desc">{mg.rules}</p>
                        <div className="opp-footer">
                          <span className="opp-style">
                            🎯 Maqsad: {mg.targetScore}+ ball
                          </span>
                          <button
                            type="button"
                            className="btn-ready"
                            onClick={() => launchMiniGame(mg.id)}
                          >
                            ▶ Boshlash
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {menuScreen === "bats" && (
              <div className="character-select-card">
                <div className="submenu-header">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("home")}
                  >
                    ← Bosh menyu
                  </button>
                  <h3>🏓 Raketkalar Do&apos;koni</h3>
                  <span className="wallet-pill">🪙 {career.coins}</span>
                </div>

                <div className="bats-grid">
                  {BATS.map((bat) => {
                    const owned = career.unlockedBats.includes(bat.id);
                    const equipped = career.equippedBatId === bat.id;
                    const canAfford = career.coins >= bat.cost;
                    return (
                      <div
                        key={bat.id}
                        className={`bat-card ${equipped ? "bat-card-equipped" : ""}`}
                      >
                        <div className="bat-card-head">
                          <span
                            className="bat-swatch"
                            style={{
                              background: `#${bat.rubberColor
                                .toString(16)
                                .padStart(6, "0")}`,
                              borderColor: `#${bat.bladeColor
                                .toString(16)
                                .padStart(6, "0")}`,
                            }}
                          />
                          <div>
                            <strong>{bat.name}</strong>
                            <div className="bat-sub">{bat.subtitle}</div>
                          </div>
                        </div>

                        <div className="bat-stat-bars">
                          <div className="stat-row">
                            <span>Tezlik</span>
                            <div className="stat-track">
                              <div
                                className="stat-fill"
                                style={{ width: `${bat.statsDisplay.speed}%` }}
                              />
                            </div>
                            <span>{bat.statsDisplay.speed}</span>
                          </div>
                          <div className="stat-row">
                            <span>Spin</span>
                            <div className="stat-track">
                              <div
                                className="stat-fill stat-fill-spin"
                                style={{ width: `${bat.statsDisplay.spin}%` }}
                              />
                            </div>
                            <span>{bat.statsDisplay.spin}</span>
                          </div>
                          <div className="stat-row">
                            <span>Nazorat</span>
                            <div className="stat-track">
                              <div
                                className="stat-fill stat-fill-ctrl"
                                style={{
                                  width: `${bat.statsDisplay.control}%`,
                                }}
                              />
                            </div>
                            <span>{bat.statsDisplay.control}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!owned && !canAfford}
                          className={
                            equipped
                              ? "btn-ready"
                              : owned
                                ? "btn-secondary"
                                : "btn-primary"
                          }
                          onClick={() => buyOrEquipBat(bat.id)}
                        >
                          {equipped
                            ? "✓ Tanlangan"
                            : owned
                              ? "Tanlash"
                              : `Olish • 🪙 ${bat.cost}`}
                        </button>
                      </div>
                    );
                  })}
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
                  <h3>🤖 Tezkor Bot Match</h3>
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
                  <span className="difficulty-label">🏟️ Arena mavzusi</span>
                  <div className="format-grid">
                    {(["club", "national", "finals", "glass"] as ArenaId[]).map(
                      (aId) => (
                        <button
                          key={aId}
                          type="button"
                          className={
                            quickArena === aId
                              ? "btn-diff btn-diff-active"
                              : "btn-diff"
                          }
                          onClick={() => setQuickArena(aId)}
                        >
                          {ARENA_THEMES[aId].name}
                        </button>
                      )
                    )}
                  </div>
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
                  onClick={launchQuickBotFromMenu}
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
                  <h3>⚙️ Sozlamalar &amp; Qoidalar</h3>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMenuScreen("rules")}
                  >
                    📖 Qo&apos;llanma
                  </button>
                </div>

                <div className="settings-group">
                  <span className="settings-label">☝️ Zarba boshqaruvi</span>
                  <div className="settings-device-grid">
                    <button
                      type="button"
                      className={
                        controlScheme === "swipe"
                          ? "btn-cam btn-cam-active"
                          : "btn-cam"
                      }
                      onClick={() => setControlScheme("swipe")}
                    >
                      ☝️ TTT Swipe
                    </button>
                    <button
                      type="button"
                      className={
                        controlScheme === "classic"
                          ? "btn-cam btn-cam-active"
                          : "btn-cam"
                      }
                      onClick={() => setControlScheme("classic")}
                    >
                      🖱️ Klassik
                    </button>
                    <button
                      type="button"
                      className={
                        autoFootwork ? "btn-cam btn-cam-active" : "btn-cam"
                      }
                      onClick={() => setAutoFootwork((v) => !v)}
                    >
                      🦶 Avto-joy: {autoFootwork ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>

                <div className="settings-group">
                  <span className="settings-label">🎥 Kamera burchagi</span>
                  <div className="settings-cam-grid">
                    <button
                      type="button"
                      className={
                        cameraPreset === "player"
                          ? "btn-cam btn-cam-active"
                          : "btn-cam"
                      }
                      onClick={() => setCameraPreset("player")}
                    >
                      🎥 TTT
                    </button>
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
                        ghostPaddle ? "btn-cam btn-cam-active" : "btn-cam"
                      }
                      onClick={() => setGhostPaddle((v) => !v)}
                    >
                      👻 Shaffof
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
                    onClick={() => setMenuScreen("settings")}
                  >
                    ← Sozlamalar
                  </button>
                  <h3>📖 Boshqaruv &amp; Qoidalar</h3>
                </div>

                <div className="rules-guide-grid">
                  <div className="guide-box">
                    <h4>☝️ Table Tennis Touch Swipe (PC va Telefon)</h4>
                    <ul>
                      <li>
                        <strong>Oldinga tez silting:</strong> Kuchli topspin
                        zarba &amp; Smash
                      </li>
                      <li>
                        <strong>Egri yoy chizib silting:</strong> Chap/o&apos;ng
                        havoda buriladigan Sidespin
                      </li>
                      <li>
                        <strong>Orqaga / pastga silting:</strong> Past Kesma
                        (Slice)
                      </li>
                      <li>
                        <strong>PC qisqa click:</strong> Chap click = Udar,
                        O&apos;ng click = Sekin
                      </li>
                    </ul>
                  </div>

                  <div className="guide-box">
                    <h4>🏆 Karyera, Kao Jianjun va Boostsiz Sinov</h4>
                    <ul>
                      <li>
                        Wiff Waff &amp; klub raqiblaridan boshlab World Boss{" "}
                        <strong>Kao Jianjun</strong>gacha yuting
                      </li>
                      <li>
                        <strong>🛡️ Boostsiz Rejim:</strong> Boostsiz yengib
                        qo&apos;shimcha tanga va medal oling
                      </li>
                      <li>
                        <strong>Raketkalar Do&apos;koni:</strong> Tangalar bilan
                        tezlik va spini yuqori raketkalar oching
                      </li>
                    </ul>
                  </div>

                  <div className="guide-box">
                    <h4>🎯 Wiff Waff Mini-O&apos;yinlari</h4>
                    <ul>
                      <li>
                        <strong>Accuracy Zones:</strong> Oltin markaz +300,
                        seriya bilan x4 gacha ko&apos;payadi
                      </li>
                      <li>
                        <strong>Skittles:</strong> 10 ta keglini kam to&apos;pda
                        ag&apos;daring
                      </li>
                      <li>
                        <strong>Half Table:</strong> Faqat porlagan yarim
                        maydon ichida o&apos;ynang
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
