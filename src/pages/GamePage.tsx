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
  PADDLE_X_OFFSET,
  WINNING_SCORE,
  type CharacterGender,
  type GameState,
  type PlayerSide,
  type SoundEvent,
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
  const [mode, setMode] = useState<"idle" | "online" | "bot">("idle");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [joinRoomInput, setJoinRoomInput] = useState("");
  const [isInitiator, setIsInitiator] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] =
    useState<RTCPeerConnectionState>("new");
  const [opponentReady, setOpponentReady] = useState(false);
  const [myReady, setMyReady] = useState(false);

  // Qahramon tanlash (ikkalasi bir xil jinsni tanlay olmaydi)
  const [myCharacter, setMyCharacter] = useState<CharacterGender | null>(null);
  const [opponentCharacter, setOpponentCharacter] =
    useState<CharacterGender | null>(null);

  // Qur'a tashlash (kim birinchi uzatishini aniqlash)
  const [tossPhase, setTossPhase] = useState<TossPhase>("idle");
  const [firstServer, setFirstServer] = useState<PlayerSide>("left");

  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [player, setPlayer] = useState<PlayerSide>("left");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("firstPerson");
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    leftScore: 0,
    rightScore: 0,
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
  const pendingServeBiasRef = useRef<number | null>(null);
  const remoteStateRef = useRef<{
    state: GameState;
    events: SoundEvent[];
    seq: number;
  } | null>(null);
  const remoteSeqRef = useRef(0);

  const myReadyRef = useRef(false);
  const opponentReadyRef = useRef(false);
  const myCharacterRef = useRef<CharacterGender | null>(null);
  const opponentCharacterRef = useRef<CharacterGender | null>(null);
  const playerRef = useRef<PlayerSide>("left");
  const tossTimersRef = useRef<number[]>([]);

  useEffect(() => {
    myReadyRef.current = myReady;
  }, [myReady]);

  useEffect(() => {
    opponentReadyRef.current = opponentReady;
  }, [opponentReady]);

  useEffect(() => {
    myCharacterRef.current = myCharacter;
  }, [myCharacter]);

  useEffect(() => {
    opponentCharacterRef.current = opponentCharacter;
  }, [opponentCharacter]);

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
    setMyCharacter(null);
    setOpponentCharacter(null);
    setTossPhase("idle");
    setFirstServer("left");
    setHud({
      leftScore: 0,
      rightScore: 0,
      currentServer: "left",
      phase: "serve_ready",
      deuce: false,
      lastEventText: "",
      winner: null,
    });
    setResetSignal((n) => n + 1);
    opponentPaddleRef.current = { x: PADDLE_X_OFFSET, z: 0 };
    pendingServeBiasRef.current = null;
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
      }, 1600);

      const t2 = window.setTimeout(() => {
        setResetSignal((n) => n + 1);
        setTossPhase("playing");
      }, 2900);

      tossTimersRef.current.push(t1, t2);
    },
    [clearTossTimers]
  );

  const triggerHostOnlineToss = useCallback(() => {
    if (
      playerRef.current !== "left" ||
      !myReadyRef.current ||
      !opponentReadyRef.current ||
      !myCharacterRef.current ||
      !opponentCharacterRef.current ||
      myCharacterRef.current === opponentCharacterRef.current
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
    setStatus("Avval qahramoningizni tanlang (Bot qarama-qarshi jinsni oladi)");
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
    setStatus("Ulandi! Qahramoningizni tanlang va 'Tayyor bo'lish' ni bosing.");
    if (myCharacterRef.current) {
      sendRef.current?.({
        type: "character",
        character: myCharacterRef.current,
      });
    }
    if (myReadyRef.current) {
      sendRef.current?.({ type: "ready", ready: true });
    }
  }, []);

  const handleDataChannelClose = useCallback(() => {
    setConnected(false);
    setOpponentReady(false);
    setTossPhase("idle");
    setStatus("Raqib bilan aloqa uzildi.");
  }, []);

  const handleDataChannelMessage = useCallback(
    (msg: GameMessage) => {
      if (msg.type === "character") {
        opponentCharacterRef.current = msg.character;
        setOpponentCharacter(msg.character);
        // Agar ikkala o'yinchi bir vaqtda bir xil jinsni bosgan bo'lsa, guest boshqa jinsni tanlashi kerak
        if (
          myCharacterRef.current === msg.character &&
          playerRef.current === "right"
        ) {
          myCharacterRef.current = null;
          myReadyRef.current = false;
          setMyCharacter(null);
          setMyReady(false);
          sendRef.current?.({ type: "ready", ready: false });
          setStatus(
            "Raqib ham shu qahramonni tanladi! Iltimos, boshqa jinsni tanlang."
          );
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
        pendingServeBiasRef.current = msg.aimBias;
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

  const selectCharacter = (gender: CharacterGender) => {
    soundEngine.unlock();
    if (mode === "online" && opponentCharacter === gender) {
      return; // Ikkala o'yinchi bir xil jinsni tanlay olmaydi!
    }
    myCharacterRef.current = gender;
    setMyCharacter(gender);
    if (mode === "bot") {
      const oppGender = gender === "male" ? "female" : "male";
      opponentCharacterRef.current = oppGender;
      setOpponentCharacter(oppGender);
    } else {
      sendGameMessage({ type: "character", character: gender });
    }
  };

  const handleStartBotMatch = () => {
    if (!myCharacter || !opponentCharacter) return;
    const side: PlayerSide = Math.random() < 0.5 ? "left" : "right";
    runCoinToss(side);
  };

  const handleReady = () => {
    soundEngine.unlock();
    if (!myCharacter || myCharacter === opponentCharacter) return;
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

  const leftCharacter: CharacterGender =
    player === "left"
      ? myCharacter ?? "male"
      : opponentCharacter ?? "male";
  const rightCharacter: CharacterGender =
    player === "right"
      ? myCharacter ?? "female"
      : opponentCharacter ?? "female";

  const canStartOnlineReady =
    connected &&
    myCharacter !== null &&
    (opponentCharacter === null || opponentCharacter !== myCharacter) &&
    !myReady;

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
                <h3>O'yinchi qahramonini tanlang</h3>
                <p className="select-hint">
                  Qoida: ikkala o'yinchi bir xil jinsdagi qahramonni tanlay olmaydi!
                </p>

                <div className="character-grid">
                  <button
                    type="button"
                    disabled={mode === "online" && opponentCharacter === "male"}
                    onClick={() => selectCharacter("male")}
                    className={`char-card ${
                      myCharacter === "male" ? "char-card-selected" : ""
                    }`}
                  >
                    <span className="char-emoji">🧑</span>
                    <strong>Erkak tennischi</strong>
                    <span className="char-sub">bola-tennis.glb</span>
                    {mode === "online" && opponentCharacter === "male" && (
                      <span className="char-taken">Raqib tanlagan</span>
                    )}
                    {mode === "bot" && myCharacter === "female" && (
                      <span className="char-bot">Bot tanlovi</span>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={mode === "online" && opponentCharacter === "female"}
                    onClick={() => selectCharacter("female")}
                    className={`char-card ${
                      myCharacter === "female" ? "char-card-selected" : ""
                    }`}
                  >
                    <span className="char-emoji">👩</span>
                    <strong>Ayol tennischi</strong>
                    <span className="char-sub">girl-tennis.glb</span>
                    {mode === "online" && opponentCharacter === "female" && (
                      <span className="char-taken">Raqib tanlagan</span>
                    )}
                    {mode === "bot" && myCharacter === "male" && (
                      <span className="char-bot">Bot tanlovi</span>
                    )}
                  </button>
                </div>

                {mode === "bot" ? (
                  <button
                    type="button"
                    disabled={!myCharacter}
                    onClick={handleStartBotMatch}
                    className="btn-ready start-match-btn"
                  >
                    🪙 Qur'a tashlash va boshlash
                  </button>
                ) : (
                  <div className="online-ready-row">
                    <button
                      type="button"
                      disabled={!canStartOnlineReady}
                      onClick={handleReady}
                      className="btn-ready"
                    >
                      {myReady ? "Tayyorsiz ✓" : "Tayyor bo'lish"}
                    </button>
                    <span className="ready-hint">
                      {!connected
                        ? "Raqib P2P ulanishi kutilmoqda..."
                        : !myCharacter
                          ? "Avval Erkak yoki Ayol qahramonni tanlang"
                          : !opponentCharacter
                            ? "Raqibning qahramon tanlashi kutilmoqda..."
                            : !myReady
                              ? "Endi 'Tayyor bo'lish' tugmasini bosing"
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
                        firstServer === "left"
                          ? "Chap o'yinchi"
                          : mode === "bot"
                            ? "Bot"
                            : "O'ng o'yinchi"
                      } birinchi uzatadi!`}
                </h3>
                <p>
                  Chap: {leftCharacter === "female" ? "👩 Ayol" : "🧑 Erkak"} •{" "}
                  {mode === "bot" ? "Bot" : "O'ng"}:{" "}
                  {rightCharacter === "female" ? "👩 Ayol" : "🧑 Erkak"}
                </p>
              </div>
            )}

            {tossPhase === "playing" && (
              <>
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
                    🎥 3-shaxs (O'yinchi)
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
                    🏟️ Yon ko'rinish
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

                {hud.winner && (
                  <div className="winner-banner">
                    🏆{" "}
                    {hud.winner === "left"
                      ? "Chap o'yinchi g'olib bo'ldi!"
                      : mode === "bot"
                        ? "Bot g'olib bo'ldi!"
                        : "O'ng o'yinchi g'olib bo'ldi!"}
                  </div>
                )}

                <div className="rules-status-bar">
                  <span className="serve-pill">
                    🏓 Uzatish:{" "}
                    <strong>
                      {hud.currentServer === "left"
                        ? "Chap"
                        : mode === "bot"
                          ? "Bot"
                          : "O'ng"}
                    </strong>
                    {hud.currentServer === player &&
                      hud.phase === "serve_ready" &&
                      !hud.winner &&
                      " (Click yoki Space!)"}
                  </span>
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
                  player={player}
                  firstServer={firstServer}
                  leftCharacter={leftCharacter}
                  rightCharacter={rightCharacter}
                  active={!hud.winner}
                  resetSignal={resetSignal}
                  cameraPreset={cameraPreset}
                  opponentPaddleRef={opponentPaddleRef}
                  pendingServeBiasRef={pendingServeBiasRef}
                  remoteStateRef={remoteStateRef}
                  sendMessage={sendGameMessage}
                  onHudUpdate={setHud}
                />

                <div className="scores">
                  <div>
                    <strong>
                      Chap ({leftCharacter === "female" ? "👩" : "🧑"}):
                    </strong>{" "}
                    {hud.leftScore}
                  </div>
                  <div className="score-target">
                    ({WINNING_SCORE} ochko • 2 farq)
                  </div>
                  <div>
                    <strong>
                      {mode === "bot" ? "Bot" : "O'ng"} (
                      {rightCharacter === "female" ? "👩" : "🧑"}):
                    </strong>{" "}
                    {hud.rightScore}
                  </div>
                </div>
              </>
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
