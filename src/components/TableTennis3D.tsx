import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  BALL_RADIUS,
  BOT_PROFILES,
  DEFAULT_BAT_STATS,
  NET_HALF_WIDTH,
  NET_TOP_Y,
  PADDLE_MOVE_SPEED,
  PADDLE_X_OFFSET,
  SLOW_MO_SCALE,
  SUPER_MAX,
  TABLE_HALF_LENGTH,
  TABLE_HALF_WIDTH,
  TABLE_SURFACE_Y,
  clampPaddleX,
  clampPaddleZ,
  clampTilt,
  computeAutoAssistPaddleZ,
  initialGameState,
  isDeuce,
  launchServe,
  stepPhysics,
  triggerPaddleSwing,
  updateBotPaddle3D,
  type BotDifficulty,
  type GameState,
  type PlayPhase,
  type PlayerSide,
  type SoundEvent,
  type SpinPreset,
  type SwipeShotData,
  type SwingKind,
} from "../utils/gameHelpers";
import {
  ARENA_THEMES,
  getBatById,
  type ArenaId,
  type BatDefinition,
  type ControlScheme,
  type MiniGameId,
} from "../data/tttContent";
import { soundEngine } from "../utils/soundEffects";
import type { DeviceKind } from "../utils/deviceDetection";
import type { GameMessage } from "./WebRTCConnection";

export type CameraPreset = "firstPerson" | "player" | "broadcast" | "top";

export interface HudSnapshot {
  leftScore: number;
  rightScore: number;
  leftSets: number;
  rightSets: number;
  currentSet: number;
  bestOf: 1 | 3;
  leftSuper: number;
  rightSuper: number;
  currentServer: PlayerSide;
  phase: PlayPhase;
  deuce: boolean;
  lastEventText: string;
  spinLabel: string;
  shotCallout: string;
  boostEnabled: boolean;
  miniGame: MiniGameId;
  arcadeScore: number;
  arcadeStreak: number;
  arcadeBestStreak: number;
  arcadeBallsLeft: number;
  winner: PlayerSide | null;
}

interface TableTennis3DProps {
  mode: "online" | "bot";
  botDifficulty: BotDifficulty;
  bestOf: 1 | 3;
  spinPreset: SpinPreset;
  arena?: ArenaId;
  controlScheme?: ControlScheme;
  autoFootwork?: boolean;
  boostEnabled?: boolean;
  miniGame?: MiniGameId;
  equippedBat?: BatDefinition;
  opponentIsRobot?: boolean;
  opponentIsBoss?: boolean;
  opponentRacketColor?: number;
  ghostPaddle?: boolean;
  deviceKind: DeviceKind;
  player: PlayerSide;
  firstServer: PlayerSide;
  active: boolean;
  paused: boolean;
  mouseSensitivity: number;
  resetSignal: number;
  cameraPreset: CameraPreset;
  opponentPaddleRef: MutableRefObject<{ x: number; z: number; tilt: number }>;
  pendingServeRef: MutableRefObject<{
    aimBias: number;
    kind: SwingKind;
    sideSpin: number;
    swipe?: SwipeShotData;
  } | null>;
  pendingSwingRef: MutableRefObject<{
    kind: SwingKind;
    sideSpin: number;
    swipe?: SwipeShotData;
  } | null>;
  remoteStateRef: MutableRefObject<{
    state: GameState;
    events: SoundEvent[];
    seq: number;
  } | null>;
  sendMessage: (data: GameMessage) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onEscapeAction?: () => void;
  onRegisterLockFn?: (lockFn: (() => void) | null) => void;
  onRegisterSwingFn?: (swingFn: ((kind: SwingKind) => void) | null) => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

const TRAIL_COUNT = 14;
const PARTICLE_COUNT = 26;
const MAX_PINS = 10;

const gltfLoader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Object3D>>();

const loadModelCached = (url: string): Promise<THREE.Object3D> => {
  const existing = modelCache.get(url);
  if (existing) return existing;

  const promise = new Promise<THREE.Object3D>((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => {
        modelCache.delete(url);
        reject(err);
      }
    );
  });
  modelCache.set(url, promise);
  return promise;
};

const createFallbackTable = (): THREE.Group => {
  const group = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_HALF_LENGTH * 2, 0.05, TABLE_HALF_WIDTH * 2),
    new THREE.MeshStandardMaterial({ color: 0x134e6f, roughness: 0.4 })
  );
  top.position.y = TABLE_SURFACE_Y - 0.025;
  top.receiveShadow = true;
  group.add(top);

  const net = new THREE.Mesh(
    new THREE.BoxGeometry(
      0.015,
      NET_TOP_Y - TABLE_SURFACE_Y,
      NET_HALF_WIDTH * 2
    ),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.55,
    })
  );
  net.position.y = (TABLE_SURFACE_Y + NET_TOP_Y) / 2;
  group.add(net);
  return group;
};

const prepareTableModel = (source: THREE.Object3D): THREE.Group => {
  const clone = source.clone(true);
  clone.rotation.y = Math.PI / 2;
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    }
  });
  const wrapper = new THREE.Group();
  wrapper.add(clone);
  return wrapper;
};

const prepareRacketModel = (
  source: THREE.Object3D,
  side: PlayerSide,
  translucent: boolean,
  tintHex?: number
): THREE.Group => {
  const clone = source.clone(true);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = !translucent;
      obj.receiveShadow = false;
      if (obj.material instanceof THREE.Material) {
        const mat = obj.material.clone();
        if (translucent) {
          mat.transparent = true;
          mat.opacity = 0.72;
          mat.depthWrite = false;
        }
        if (tintHex !== undefined && "emissive" in mat) {
          const std = mat as THREE.MeshStandardMaterial;
          std.emissive.setHex(tintHex);
          std.emissiveIntensity = 0.14;
        }
        obj.material = mat;
      }
    }
  });

  const box = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  box.getCenter(center);

  clone.position.set(-center.x - 0.025, -center.y, -center.z);

  const alignGroup = new THREE.Group();
  alignGroup.add(clone);
  alignGroup.rotation.z = Math.PI / 2;
  alignGroup.scale.setScalar(1.42);

  const root = new THREE.Group();
  root.add(alignGroup);
  if (side === "right") {
    root.rotation.y = Math.PI;
  }
  return root;
};

const createFallbackRacket = (
  rubberColor: number,
  bladeColor: number,
  translucent: boolean
): THREE.Group => {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.092, 0.092, 0.018, 22),
    new THREE.MeshStandardMaterial({
      color: rubberColor,
      roughness: 0.35,
      transparent: translucent,
      opacity: translucent ? 0.72 : 1,
      depthWrite: !translucent,
    })
  );
  blade.rotation.z = Math.PI / 2;
  blade.castShadow = !translucent;
  g.add(blade);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.092, 0.008, 8, 24),
    new THREE.MeshStandardMaterial({
      color: bladeColor,
      roughness: 0.45,
      transparent: translucent,
      opacity: translucent ? 0.78 : 1,
    })
  );
  rim.rotation.y = Math.PI / 2;
  g.add(rim);

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.019, 0.12, 12),
    new THREE.MeshStandardMaterial({
      color: bladeColor,
      roughness: 0.6,
      transparent: translucent,
      opacity: translucent ? 0.78 : 1,
    })
  );
  handle.position.y = -0.13;
  g.add(handle);
  return g;
};

const createSkittlePinMesh = (): THREE.Group => {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, 0.105, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 })
  );
  body.position.y = 0.052;
  body.castShadow = true;
  g.add(body);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.018, 0.02, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
  );
  neck.position.y = 0.105;
  g.add(neck);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.017, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
  );
  head.position.y = 0.124;
  g.add(head);
  return g;
};

const createWiffWaffRobot = (): {
  group: THREE.Group;
  visorMat: THREE.MeshBasicMaterial;
  headGroup: THREE.Group;
} => {
  const group = new THREE.Group();
  const headGroup = new THREE.Group();

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 20, 16),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.45,
      roughness: 0.25,
    })
  );
  shell.scale.set(0.95, 0.85, 1.05);
  headGroup.add(shell);

  const visorBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.08, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 })
  );
  visorBand.position.set(-0.08, 0.01, 0);
  headGroup.add(visorBand);

  const visorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const leftEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 10),
    visorMat
  );
  leftEye.position.set(-0.155, 0.015, -0.05);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 10),
    visorMat
  );
  rightEye.position.set(-0.155, 0.015, 0.05);
  headGroup.add(rightEye);

  const antennaStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.008, 0.1, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
  );
  antennaStem.position.set(0, 0.17, 0);
  headGroup.add(antennaStem);

  const antennaTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  antennaTip.position.set(0, 0.22, 0);
  headGroup.add(antennaTip);

  group.add(headGroup);

  const hoverRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.014, 8, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    })
  );
  hoverRing.rotation.x = Math.PI / 2;
  hoverRing.position.y = -0.19;
  group.add(hoverRing);

  return { group, visorMat, headGroup };
};

const getPresetSpinValues = (
  preset: SpinPreset
): { tilt: number; sideSpin: number } => {
  if (preset === "topspin") return { tilt: 0.9, sideSpin: 0 };
  if (preset === "backspin") return { tilt: -0.9, sideSpin: 0 };
  if (preset === "side_left") return { tilt: 0.25, sideSpin: 1.0 };
  if (preset === "side_right") return { tilt: 0.25, sideSpin: -1.0 };
  return { tilt: 0, sideSpin: 0 };
};

const makeHudSnapshot = (s: GameState): HudSnapshot => ({
  leftScore: s.leftScore,
  rightScore: s.rightScore,
  leftSets: s.leftSets,
  rightSets: s.rightSets,
  currentSet: s.currentSet,
  bestOf: s.bestOf,
  leftSuper: s.leftSuper,
  rightSuper: s.rightSuper,
  currentServer: s.currentServer,
  phase: s.phase,
  deuce: isDeuce(s.leftScore, s.rightScore),
  lastEventText: s.lastEventText,
  spinLabel: s.spinLabel,
  shotCallout: s.shotCallout,
  boostEnabled: s.boostEnabled,
  miniGame: s.miniGame,
  arcadeScore: s.arcadeScore,
  arcadeStreak: s.arcadeStreak,
  arcadeBestStreak: s.arcadeBestStreak,
  arcadeBallsLeft: s.arcadeBallsLeft,
  winner: s.winner,
});

export const TableTennis3D = ({
  mode,
  botDifficulty,
  bestOf,
  spinPreset,
  arena = "club",
  controlScheme = "swipe",
  autoFootwork = true,
  boostEnabled = true,
  miniGame = "none",
  equippedBat = getBatById("club_classic"),
  opponentIsRobot = false,
  opponentIsBoss = false,
  opponentRacketColor = 0xf43f5e,
  ghostPaddle = true,
  deviceKind,
  player,
  firstServer,
  active,
  paused,
  mouseSensitivity,
  resetSignal,
  cameraPreset,
  opponentPaddleRef,
  pendingServeRef,
  pendingSwingRef,
  remoteStateRef,
  sendMessage,
  onHudUpdate,
  isFullscreen = false,
  onToggleFullscreen,
  onPointerLockChange,
  onEscapeAction,
  onRegisterLockFn,
  onRegisterSwingFn,
}: TableTennis3DProps) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const myPaddleRef = useRef({
    x: player === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET,
    z: 0,
    tilt: 0,
  });
  const sideSpinRef = useRef(0);
  const localStateRef = useRef<GameState>(
    initialGameState(firstServer, bestOf, { boostEnabled, miniGame })
  );
  const lastRemoteSeqRef = useRef(-1);
  const localVisualSwingRef = useRef<{ timer: number; kind: SwingKind }>({
    timer: 0,
    kind: "power",
  });
  const isPointerLockedRef = useRef(false);
  const lastEscTimeRef = useRef(0);

  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [fps, setFps] = useState(60);
  const [swipePath, setSwipePath] = useState<string>("");
  const [calloutText, setCalloutText] = useState<string>("");
  const swipeHideTimerRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<number | null>(null);

  const activeRef = useRef(active);
  const pausedRef = useRef(paused);
  const modeRef = useRef(mode);
  const botDifficultyRef = useRef(botDifficulty);
  const deviceKindRef = useRef(deviceKind);
  const playerRef = useRef(player);
  const cameraPresetRef = useRef(cameraPreset);
  const controlSchemeRef = useRef(controlScheme);
  const autoFootworkRef = useRef(autoFootwork);
  const equippedBatRef = useRef(equippedBat);
  const sensitivityRef = useRef(mouseSensitivity);
  const sendMessageRef = useRef(sendMessage);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onPointerLockChangeRef = useRef(onPointerLockChange);
  const onEscapeActionRef = useRef(onEscapeAction);
  const onRegisterLockFnRef = useRef(onRegisterLockFn);
  const onRegisterSwingFnRef = useRef(onRegisterSwingFn);

  // Arena visual customization refs updated dynamically without recreating WebGL
  const arenaConfigRef = useRef({
    arena,
    equippedBat,
    opponentIsRobot,
    opponentIsBoss,
    opponentRacketColor,
    ghostPaddle,
  });

  useEffect(() => {
    const presetVals = getPresetSpinValues(spinPreset);
    myPaddleRef.current.tilt = presetVals.tilt;
    sideSpinRef.current = presetVals.sideSpin;
  }, [spinPreset]);

  useEffect(() => {
    activeRef.current = active;
    pausedRef.current = paused;
    modeRef.current = mode;
    botDifficultyRef.current = botDifficulty;
    deviceKindRef.current = deviceKind;
    playerRef.current = player;
    cameraPresetRef.current = cameraPreset;
    controlSchemeRef.current = controlScheme;
    autoFootworkRef.current = autoFootwork;
    equippedBatRef.current = equippedBat;
    sensitivityRef.current = mouseSensitivity;
    sendMessageRef.current = sendMessage;
    onHudUpdateRef.current = onHudUpdate;
    onPointerLockChangeRef.current = onPointerLockChange;
    onEscapeActionRef.current = onEscapeAction;
    onRegisterLockFnRef.current = onRegisterLockFn;
    onRegisterSwingFnRef.current = onRegisterSwingFn;
    arenaConfigRef.current = {
      arena,
      equippedBat,
      opponentIsRobot,
      opponentIsBoss,
      opponentRacketColor,
      ghostPaddle,
    };
  });

  useEffect(() => {
    if (paused && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [paused]);

  useEffect(() => {
    const fresh = initialGameState(firstServer, bestOf, {
      boostEnabled,
      miniGame,
    });
    localStateRef.current = fresh;
    remoteStateRef.current = null;
    lastRemoteSeqRef.current = -1;
    myPaddleRef.current = {
      x: player === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET,
      z: 0,
      tilt: myPaddleRef.current.tilt,
    };
    onHudUpdateRef.current(makeHudSnapshot(fresh));
  }, [
    resetSignal,
    firstServer,
    bestOf,
    boostEnabled,
    miniGame,
    player,
    remoteStateRef,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      soundEngine.unlock();
      if (
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight" ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }
      if (e.code === "Escape") {
        const now = performance.now();
        if (now - lastEscTimeRef.current > 120) {
          lastEscTimeRef.current = now;
          onEscapeActionRef.current?.();
        }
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
      if (swipeHideTimerRef.current) {
        window.clearTimeout(swipeHideTimerRef.current);
      }
      if (calloutTimerRef.current) {
        window.clearTimeout(calloutTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 880;
    const height = container.clientHeight || 495;

    const initialTheme = ARENA_THEMES[arenaConfigRef.current.arena];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialTheme.bgColor);
    scene.fog = new THREE.FogExp2(initialTheme.fogColor, 0.036);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 60);
    camera.position.set(-2.35, 1.56, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Arena yoritish va projektorlar
    const ambientLight = new THREE.AmbientLight(
      initialTheme.ambientColor,
      initialTheme.ambientIntensity
    );
    scene.add(ambientLight);
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0f172a, 0.8);
    hemi.position.set(0, 6, 0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(
      initialTheme.spotColor,
      initialTheme.spotIntensity
    );
    keyLight.position.set(0.8, 4.8, 1.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 11;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -2.4;
    scene.add(keyLight);

    // Tepada osilgan arena projektor chiroqlari
    const lightRigMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const lightBar1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.04, 0.14),
      lightRigMat
    );
    lightBar1.position.set(0, 3.15, -0.45);
    scene.add(lightBar1);
    const lightBar2 = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.04, 0.14),
      lightRigMat
    );
    lightBar2.position.set(0, 3.15, 0.45);
    scene.add(lightBar2);

    // Pol + arena nuri
    const floorMat = new THREE.MeshStandardMaterial({
      color: initialTheme.floorColor,
      roughness: 0.72,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const arenaFloorGlowMat = new THREE.MeshBasicMaterial({
      color: initialTheme.rimGlowColor,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
    });
    const arenaFloorGlow = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.05, 48),
      arenaFloorGlowMat
    );
    arenaFloorGlow.rotation.x = -Math.PI / 2;
    arenaFloorGlow.position.y = 0.003;
    scene.add(arenaFloorGlow);

    // Stol modeli + Glass Table qatlami
    const tableSlot = new THREE.Group();
    tableSlot.add(createFallbackTable());
    scene.add(tableSlot);

    const glassOverlayMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: initialTheme.glassTable ? 0.34 : 0,
      roughness: 0.08,
      metalness: 0.15,
    });
    const glassOverlayMesh = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_HALF_LENGTH * 2, 0.012, TABLE_HALF_WIDTH * 2),
      glassOverlayMat
    );
    glassOverlayMesh.position.y = TABLE_SURFACE_Y + 0.002;
    glassOverlayMesh.visible = Boolean(initialTheme.glassTable);
    scene.add(glassOverlayMesh);

    // Half-Table mini-game porloq yarim maydon belgisi
    const halfLaneMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const halfLaneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_HALF_LENGTH, TABLE_HALF_WIDTH),
      halfLaneMat
    );
    halfLaneMesh.rotation.x = -Math.PI / 2;
    halfLaneMesh.position.set(
      TABLE_HALF_LENGTH / 2,
      TABLE_SURFACE_Y + 0.005,
      -TABLE_HALF_WIDTH / 2
    );
    halfLaneMesh.visible = false;
    scene.add(halfLaneMesh);

    // Accuracy Zones konsentrik nishon halqalari
    const targetGroup = new THREE.Group();
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const midRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const bullRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const targetOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 32),
      outerRingMat
    );
    targetOuter.rotation.x = -Math.PI / 2;
    const targetMid = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.165, 32),
      midRingMat
    );
    targetMid.rotation.x = -Math.PI / 2;
    const targetBull = new THREE.Mesh(
      new THREE.CircleGeometry(0.088, 28),
      bullRingMat
    );
    targetBull.rotation.x = -Math.PI / 2;
    targetGroup.add(targetOuter, targetMid, targetBull);
    targetGroup.visible = false;
    scene.add(targetGroup);

    // Skittles (10 ta kegli pool)
    const pinGroups: THREE.Group[] = [];
    for (let i = 0; i < MAX_PINS; i++) {
      const p = createSkittlePinMesh();
      p.visible = false;
      scene.add(p);
      pinGroups.push(p);
    }

    // Wiff Waff Robot va Kao Jianjun Boss aurası
    const wiffWaff = createWiffWaffRobot();
    wiffWaff.group.position.set(PADDLE_X_OFFSET + 0.56, 1.08, 0);
    wiffWaff.group.visible = false;
    scene.add(wiffWaff.group);

    const bossAuraMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const bossAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 36),
      bossAuraMat
    );
    bossAuraRing.rotation.x = -Math.PI / 2;
    bossAuraRing.position.set(PADDLE_X_OFFSET, 0.01, 0);
    bossAuraRing.visible = false;
    scene.add(bossAuraRing);

    // To'r chaqnashi
    const netFlashMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const netFlashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(NET_HALF_WIDTH * 2, NET_TOP_Y - TABLE_SURFACE_Y),
      netFlashMat
    );
    netFlashMesh.rotation.y = Math.PI / 2;
    netFlashMesh.position.set(0, (TABLE_SURFACE_Y + NET_TOP_Y) / 2, 0);
    scene.add(netFlashMesh);

    // To'p va aylanish chizig'i
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x713f12,
      emissiveIntensity: 0.28,
      roughness: 0.22,
    });
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 18, 18),
      ballMat
    );
    ballMesh.castShadow = true;

    const ballSeamMat = new THREE.MeshBasicMaterial({ color: 0xea580c });
    const ballSeam = new THREE.Mesh(
      new THREE.TorusGeometry(BALL_RADIUS * 1.01, 0.0028, 6, 20),
      ballSeamMat
    );
    ballMesh.add(ballSeam);
    scene.add(ballMesh);

    const superHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0,
    });
    const superHalo = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.05, 14, 14),
      superHaloMat
    );
    scene.add(superHalo);

    // Dinamik rangli harakat izi (Spin + Boost ranglari!)
    const trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.85, 10, 10);
    const trailMeshes: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
    }> = [];
    const trailPositions: THREE.Vector3[] = [];
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(trailGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      trailMeshes.push({ mesh, mat });
      trailPositions.push(new THREE.Vector3(0, TABLE_SURFACE_Y + 0.2, 0));
    }

    // Zarba va sakrash uchqunlari
    const particleGeo = new THREE.SphereGeometry(0.011, 6, 6);
    const particles: BurstParticle[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
      });
    }

    const spawnBurst = (
      x: number,
      y: number,
      z: number,
      colorHex: number,
      count: number,
      speedScale: number
    ) => {
      let spawned = 0;
      for (let i = 0; i < particles.length && spawned < count; i++) {
        const p = particles[i];
        if (p.life > 0) continue;
        const theta = Math.random() * Math.PI * 2;
        const up = 0.3 + Math.random() * 1.1;
        const spd = (0.45 + Math.random() * 0.85) * speedScale;
        p.mesh.position.set(x, y, z);
        p.vx = Math.cos(theta) * spd;
        p.vy = up * spd * 0.7;
        p.vz = Math.sin(theta) * spd;
        p.maxLife = 0.24 + Math.random() * 0.16;
        p.life = p.maxLife;
        p.mat.color.setHex(colorHex);
        p.mat.opacity = 0.95;
        p.mesh.scale.setScalar(1);
        p.mesh.visible = true;
        spawned += 1;
      }
    };

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * 1.25, 16),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.45,
      })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = TABLE_SURFACE_Y + 0.002;
    scene.add(ballShadow);

    const bounceRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const bounceRing = new THREE.Mesh(
      new THREE.RingGeometry(0.022, 0.044, 24),
      bounceRingMat
    );
    bounceRing.rotation.x = -Math.PI / 2;
    bounceRing.position.y = TABLE_SURFACE_Y + 0.003;
    scene.add(bounceRing);

    // Ikki o'yinchining 3D raketkalari (Table Tennis Touch shaffof bat + custom dizayn)
    const leftRacketAnchor = new THREE.Group();
    const rightRacketAnchor = new THREE.Group();
    const leftRacketSlot = new THREE.Group();
    const rightRacketSlot = new THREE.Group();

    const rebuildFallbackRackets = () => {
      const cfg = arenaConfigRef.current;
      leftRacketSlot.clear();
      rightRacketSlot.clear();
      leftRacketSlot.add(
        createFallbackRacket(
          cfg.equippedBat.rubberColor,
          cfg.equippedBat.bladeColor,
          cfg.ghostPaddle
        )
      );
      rightRacketSlot.add(
        createFallbackRacket(cfg.opponentRacketColor, 0xe2e8f0, false)
      );
    };
    rebuildFallbackRackets();

    const leftRingMat = new THREE.MeshBasicMaterial({
      color: arenaConfigRef.current.equippedBat.ringColor,
      transparent: true,
      opacity: 0.78,
    });
    const leftRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.094, 0.006, 8, 24),
      leftRingMat
    );
    leftRing.rotation.y = Math.PI / 2;
    leftRacketAnchor.add(leftRing);

    const rightRingMat = new THREE.MeshBasicMaterial({
      color: arenaConfigRef.current.opponentRacketColor,
      transparent: true,
      opacity: 0.78,
    });
    const rightRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.094, 0.006, 8, 24),
      rightRingMat
    );
    rightRing.rotation.y = Math.PI / 2;
    rightRacketAnchor.add(rightRing);

    leftRacketAnchor.add(leftRacketSlot);
    rightRacketAnchor.add(rightRacketSlot);
    scene.add(leftRacketAnchor);
    scene.add(rightRacketAnchor);

    let disposed = false;
    let loadedCounter = 0;
    let cachedRacketScene: THREE.Object3D | null = null;

    const markLoaded = () => {
      if (!disposed) {
        loadedCounter += 1;
        setAssetsLoaded(loadedCounter);
      }
    };

    const applyRacketModelsFromCache = () => {
      if (!cachedRacketScene || disposed) return;
      const cfg = arenaConfigRef.current;
      leftRacketSlot.clear();
      rightRacketSlot.clear();
      leftRacketSlot.add(
        prepareRacketModel(
          cachedRacketScene,
          "left",
          cfg.ghostPaddle,
          cfg.equippedBat.ringColor
        )
      );
      rightRacketSlot.add(
        prepareRacketModel(
          cachedRacketScene,
          "right",
          false,
          cfg.opponentRacketColor
        )
      );
    };

    loadModelCached("/models/ping-pong-table.glb")
      .then((sceneObj) => {
        if (disposed) return;
        tableSlot.clear();
        tableSlot.add(prepareTableModel(sceneObj));
        markLoaded();
      })
      .catch(() => {});

    loadModelCached("/models/tennis-racket.glb")
      .then((sceneObj) => {
        if (disposed) return;
        cachedRacketScene = sceneObj;
        applyRacketModelsFromCache();
        markLoaded();
      })
      .catch(() => {});

    // Pointer Lock boshqaruvi
    const lockPointer = () => {
      if (
        pausedRef.current ||
        !activeRef.current ||
        deviceKindRef.current === "mobile" ||
        controlSchemeRef.current === "swipe"
      ) {
        return;
      }
      const el = renderer.domElement;
      if (document.pointerLockElement === el) return;
      try {
        const res = el.requestPointerLock?.() as unknown as
          | Promise<void>
          | undefined;
        if (res && typeof res.catch === "function") {
          res.catch(() => {});
        }
      } catch {
        // Ignore pointer lock denial
      }
    };

    const showCallout = (text: string) => {
      if (!text) return;
      setCalloutText(text);
      if (calloutTimerRef.current) {
        window.clearTimeout(calloutTimerRef.current);
      }
      calloutTimerRef.current = window.setTimeout(() => {
        setCalloutText("");
      }, 900);
    };

    const executePlayerSwing = (
      requestedKind: SwingKind,
      swipeData?: SwipeShotData
    ) => {
      soundEngine.unlock();
      if (!activeRef.current || pausedRef.current) return;
      const cur = localStateRef.current;
      if (cur.phase === "point_over" || cur.winner) return;

      const myMeter =
        playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
      const swingKind: SwingKind =
        requestedKind === "super" && (!cur.boostEnabled || myMeter < SUPER_MAX)
          ? "power"
          : requestedKind;

      const sideSpin =
        swipeData?.sideSpinInput !== undefined
          ? swipeData.sideSpinInput
          : sideSpinRef.current;

      if (swipeData?.topspinBias !== undefined) {
        myPaddleRef.current.tilt = clampTilt(swipeData.topspinBias);
      }

      if (
        cur.phase === "serve_ready" &&
        cur.currentServer === playerRef.current
      ) {
        const aimBias =
          swipeData?.aimZ !== undefined
            ? swipeData.aimZ
            : Math.max(-1, Math.min(1, myPaddleRef.current.z / 0.65));
        if (modeRef.current === "online" && playerRef.current === "right") {
          sendMessageRef.current({
            type: "serve",
            aimBias,
            kind: swingKind,
            sideSpin,
            swipe: swipeData,
          });
        } else {
          const res = launchServe(
            cur,
            playerRef.current,
            aimBias,
            swingKind,
            sideSpin,
            swipeData,
            equippedBatRef.current.stats
          );
          localStateRef.current = res.state;
          soundEngine.playPaddleHit(swingKind);
          if (res.state.shotCallout) {
            showCallout(res.state.shotCallout);
          }
        }
        localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
        return;
      }

      localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
      if (modeRef.current === "online" && playerRef.current === "right") {
        sendMessageRef.current({
          type: "swing",
          kind: swingKind,
          sideSpin,
          swipe: swipeData,
        });
      } else {
        localStateRef.current = triggerPaddleSwing(
          cur,
          playerRef.current,
          swingKind,
          sideSpin,
          swipeData
        );
      }
    };

    onRegisterLockFnRef.current?.(lockPointer);
    onRegisterSwingFnRef.current?.((k) => executePlayerSwing(k));

    const handlePointerLockChange = () => {
      const nowLocked = document.pointerLockElement === renderer.domElement;
      const wasLocked = isPointerLockedRef.current;
      isPointerLockedRef.current = nowLocked;
      onPointerLockChangeRef.current?.(nowLocked);

      if (wasLocked && !nowLocked && !pausedRef.current) {
        const now = performance.now();
        if (now - lastEscTimeRef.current > 120) {
          lastEscTimeRef.current = now;
          onEscapeActionRef.current?.();
        }
      }
    };
    document.addEventListener("pointerlockchange", handlePointerLockChange);

    // Table Tennis Touch Swipe & Classic Pointer harakati
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const tablePlane = new THREE.Plane(
      new THREE.Vector3(0, 1, 0),
      -TABLE_SURFACE_Y
    );
    const intersectPt = new THREE.Vector3();
    const activeStroke: {
      pointerId: number | null;
      button: number;
      points: SwipePoint[];
      triggered: boolean;
      lastX: number;
      lastY: number;
    } = {
      pointerId: null,
      button: 0,
      points: [],
      triggered: false,
      lastX: 0,
      lastY: 0,
    };

    const computeSwipeShot = (
      pts: SwipePoint[],
      rect: DOMRect,
      button: number
    ): { kind: SwingKind; swipe: SwipeShotData; callout: string } | null => {
      if (pts.length < 2) return null;
      const first = pts[0];
      const last = pts[pts.length - 1];
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 22) return null;

      const dur = Math.max(0.065, Math.min(0.45, (last.t - first.t) / 1000));
      const speedPx = dist / dur;
      const preset = cameraPresetRef.current;
      const mySide = playerRef.current;
      const isOnline = modeRef.current === "online";

      // Egri swipe chizig'idan sidespin burilishini hisoblash
      const mid = pts[Math.floor(pts.length / 2)];
      const cross = (mid.x - first.x) * dy - (mid.y - first.y) * dx;
      const curvature = cross / (dist * 26);

      const isForwardView = preset === "firstPerson" || preset === "player";
      const viewSign = isOnline && mySide === "right" ? -1 : 1;

      const isDownChop =
        isForwardView && dy > 20 && Math.abs(dy) >= Math.abs(dx) * 0.55;

      let aimZ = 0;
      let depthBias = 0;
      let topspinBias = 0;
      let sideSpinInput = 0;

      if (isForwardView) {
        const horizNorm = Math.max(
          -1,
          Math.min(1, dx / Math.max(120, rect.width * 0.24))
        );
        aimZ = Math.max(-0.92, Math.min(0.92, horizNorm * viewSign));
        depthBias = Math.max(-0.28, Math.min(0.32, (-dy / rect.height) * 0.85));
        topspinBias = isDownChop
          ? -0.85
          : Math.max(
              -0.5,
              Math.min(0.95, (-dy / Math.max(90, rect.height * 0.26)) * 0.9)
            );
        sideSpinInput = Math.max(
          -1,
          Math.min(1, (-curvature * 0.85 + horizNorm * 0.55) * viewSign)
        );
      } else {
        const vertNorm = Math.max(
          -1,
          Math.min(1, dy / Math.max(100, rect.height * 0.25))
        );
        aimZ = vertNorm;
        depthBias = Math.max(-0.28, Math.min(0.3, (dx / rect.width) * 0.7));
        topspinBias = Math.max(-0.75, Math.min(0.95, (dx / rect.width) * 1.1));
        sideSpinInput = Math.max(-1, Math.min(1, curvature + vertNorm * 0.45));
      }

      const normSpeed = speedPx / Math.max(360, rect.height * 0.95);
      const powerScale = isDownChop
        ? 0.74
        : Math.max(0.84, Math.min(1.38, 0.78 + normSpeed * 0.48));

      const cur = localStateRef.current;
      const myMeter = mySide === "left" ? cur.leftSuper : cur.rightSuper;
      const wantsSuper =
        cur.boostEnabled &&
        Boolean(keysRef.current["Space"]) &&
        myMeter >= SUPER_MAX;

      const kind: SwingKind = wantsSuper
        ? "super"
        : button === 2 || isDownChop
          ? "soft"
          : "power";

      const callout = wantsSuper
        ? "⚡ BOOST SWIPE!"
        : Math.abs(sideSpinInput) > 0.5
          ? "🌀 CURVE!"
          : isDownChop
            ? "❄️ SLICE!"
            : normSpeed > 1.25
              ? "💥 FAST SMASH!"
              : "";

      return {
        kind,
        swipe: {
          aimZ,
          depthBias,
          powerScale,
          topspinBias,
          sideSpinInput,
        },
        callout,
      };
    };

    const renderSwipeOverlay = (pts: SwipePoint[], rect: DOMRect) => {
      if (pts.length < 2) {
        setSwipePath("");
        return;
      }
      const d = pts
        .map((p, idx) => {
          const px = Math.round(p.x - rect.left);
          const py = Math.round(p.y - rect.top);
          return `${idx === 0 ? "M" : "L"}${px},${py}`;
        })
        .join(" ");
      setSwipePath(d);
      if (swipeHideTimerRef.current) {
        window.clearTimeout(swipeHideTimerRef.current);
      }
      swipeHideTimerRef.current = window.setTimeout(() => {
        setSwipePath("");
      }, 240);
    };

    const movePaddleByDelta = (deltaX: number, deltaY: number, scale: number) => {
      const preset = cameraPresetRef.current;
      const mySide = playerRef.current;
      const isOnline = modeRef.current === "online";

      let dz = 0;
      let dx = 0;
      if (preset === "firstPerson" || preset === "player") {
        const sign = mySide === "right" && isOnline ? -1 : 1;
        dz = deltaX * scale * sign;
        dx = -deltaY * scale * 0.8 * sign;
      } else {
        dx = deltaX * scale;
        dz = deltaY * scale;
      }

      const nextZ = clampPaddleZ(myPaddleRef.current.z + dz);
      const nextX = clampPaddleX(myPaddleRef.current.x + dx, mySide);
      if (
        Math.abs(nextZ - myPaddleRef.current.z) > 0.001 ||
        Math.abs(nextX - myPaddleRef.current.x) > 0.001
      ) {
        myPaddleRef.current = {
          x: nextX,
          z: nextZ,
          tilt: myPaddleRef.current.tilt,
        };
        if (isOnline) {
          sendMessageRef.current({
            type: "paddle",
            x: nextX,
            z: nextZ,
            tilt: myPaddleRef.current.tilt,
          });
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeRef.current || pausedRef.current) return;

      const sens = sensitivityRef.current;
      const preset = cameraPresetRef.current;
      const mySide = playerRef.current;
      const isOnline = modeRef.current === "online";
      const rect = renderer.domElement.getBoundingClientRect();

      // Swipe rejimida bosib surilayotgan chiziqni kuzatish (PC drag + Telefon touch)
      if (
        activeStroke.pointerId === e.pointerId &&
        controlSchemeRef.current === "swipe"
      ) {
        activeStroke.points.push({
          x: e.clientX,
          y: e.clientY,
          t: performance.now(),
        });
        if (activeStroke.points.length > 24) {
          activeStroke.points.shift();
        }
        renderSwipeOverlay(activeStroke.points, rect);

        if (!autoFootworkRef.current) {
          const dX = e.clientX - activeStroke.lastX;
          const dY = e.clientY - activeStroke.lastY;
          movePaddleByDelta(dX, dY, 0.0042 * sens);
        }
        activeStroke.lastX = e.clientX;
        activeStroke.lastY = e.clientY;

        // Tez swipe darhol zarbani faollashtiradi (barmoq ko'tarilishini kutmasdan!)
        if (!activeStroke.triggered && activeStroke.points.length >= 3) {
          const first = activeStroke.points[0];
          const dist = Math.hypot(e.clientX - first.x, e.clientY - first.y);
          if (dist >= 36) {
            const shot = computeSwipeShot(
              activeStroke.points,
              rect,
              activeStroke.button
            );
            if (shot) {
              activeStroke.triggered = true;
              executePlayerSwing(shot.kind, shot.swipe);
              if (shot.callout) showCallout(shot.callout);
            }
          }
        }
        return;
      }

      if (e.pointerType === "touch") {
        if (activeStroke.pointerId === e.pointerId) {
          const dX = e.clientX - activeStroke.lastX;
          const dY = e.clientY - activeStroke.lastY;
          activeStroke.lastX = e.clientX;
          activeStroke.lastY = e.clientY;
          movePaddleByDelta(dX, dY, 0.0046 * sens);
        }
        return;
      }

      if (document.pointerLockElement === renderer.domElement) {
        if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
        movePaddleByDelta(e.movementX, e.movementY, 0.0028 * sens);
        return;
      }

      // Klassik erkin sichqoncha bilan raketka pozitsiyasi
      if (!autoFootworkRef.current || controlSchemeRef.current === "classic") {
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNdc, camera);
        let nextZ: number | null = null;
        let nextX: number | null = null;

        if (raycaster.ray.intersectPlane(tablePlane, intersectPt)) {
          nextZ = intersectPt.z * Math.min(1.5, Math.max(0.6, sens));
          const sideSign = mySide === "left" ? -1 : 1;
          const clampedDepth = Math.max(
            1.18,
            Math.min(1.62, Math.abs(intersectPt.x))
          );
          if (sideSign * intersectPt.x > 0.8) {
            nextX = sideSign * clampedDepth;
          }
        } else if (preset === "firstPerson" || preset === "player") {
          const sign = isOnline && mySide === "right" ? -1 : 1;
          nextZ = pointerNdc.x * 0.96 * sign * Math.min(1.5, Math.max(0.6, sens));
        }

        if (nextZ !== null) {
          const clampedZ = clampPaddleZ(nextZ);
          const clampedX =
            nextX !== null ? clampPaddleX(nextX, mySide) : myPaddleRef.current.x;

          if (
            Math.abs(clampedZ - myPaddleRef.current.z) > 0.002 ||
            Math.abs(clampedX - myPaddleRef.current.x) > 0.002
          ) {
            myPaddleRef.current = {
              x: clampedX,
              z: clampedZ,
              tilt: myPaddleRef.current.tilt,
            };
            if (isOnline) {
              sendMessageRef.current({
                type: "paddle",
                x: clampedX,
                z: clampedZ,
                tilt: myPaddleRef.current.tilt,
              });
            }
          }
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (!activeRef.current || pausedRef.current) return;

      if (controlSchemeRef.current === "swipe") {
        activeStroke.pointerId = e.pointerId;
        activeStroke.button = e.button;
        activeStroke.triggered = false;
        activeStroke.lastX = e.clientX;
        activeStroke.lastY = e.clientY;
        activeStroke.points = [
          { x: e.clientX, y: e.clientY, t: performance.now() },
        ];
        return;
      }

      if (e.pointerType === "touch" || deviceKindRef.current === "mobile") {
        activeStroke.pointerId = e.pointerId;
        activeStroke.lastX = e.clientX;
        activeStroke.lastY = e.clientY;
        return;
      }

      lockPointer();

      const cur = localStateRef.current;
      const baseKind: SwingKind = e.button === 2 ? "soft" : "power";
      const myMeter =
        playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
      const wantsSuper =
        cur.boostEnabled &&
        Boolean(keysRef.current["Space"]) &&
        myMeter >= SUPER_MAX;
      executePlayerSwing(wantsSuper ? "super" : baseKind);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (activeStroke.pointerId !== e.pointerId) return;

      if (
        controlSchemeRef.current === "swipe" &&
        !activeStroke.triggered &&
        activeRef.current &&
        !pausedRef.current
      ) {
        const rect = renderer.domElement.getBoundingClientRect();
        const shot = computeSwipeShot(
          activeStroke.points,
          rect,
          activeStroke.button
        );
        if (shot) {
          executePlayerSwing(shot.kind, shot.swipe);
          if (shot.callout) showCallout(shot.callout);
        } else if (e.pointerType !== "touch") {
          // Kompyuterda tezkor click bosilganda ham zarba bersin
          const cur = localStateRef.current;
          const baseKind: SwingKind =
            activeStroke.button === 2 ? "soft" : "power";
          const myMeter =
            playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
          const wantsSuper =
            cur.boostEnabled &&
            Boolean(keysRef.current["Space"]) &&
            myMeter >= SUPER_MAX;
          executePlayerSwing(wantsSuper ? "super" : baseKind);
        }
      }
      activeStroke.pointerId = null;
      activeStroke.points = [];
      activeStroke.triggered = false;
    };

    const handleWheel = (e: WheelEvent) => {
      if (!activeRef.current || pausedRef.current) return;
      e.preventDefault();
      const nextTilt = clampTilt(
        myPaddleRef.current.tilt + (e.deltaY < 0 ? 0.2 : -0.2)
      );
      if (nextTilt !== myPaddleRef.current.tilt) {
        myPaddleRef.current.tilt = nextTilt;
        if (modeRef.current === "online") {
          sendMessageRef.current({
            type: "paddle",
            x: myPaddleRef.current.x,
            z: myPaddleRef.current.z,
            tilt: nextTilt,
          });
        }
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointercancel", handlePointerUp);
    renderer.domElement.addEventListener("wheel", handleWheel, { passive: false });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 880;
      const h = container.clientHeight || 495;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => handleResize())
        : null;
    resizeObserver?.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsClock = lastTime;
    let leftHitImpulse = 0;
    let rightHitImpulse = 0;
    let bounceRingAlpha = 0;
    let netFlashAlpha = 0;
    let shakeIntensity = 0;
    let prevLeftZ = 0;
    let prevRightZ = 0;
    let lastHudKey = "";
    let prevWinner: PlayerSide | null = null;
    let prevMySuper = 0;
    let orbitAngle = 0.6;
    let trailIndex = 0;
    let trailTimer = 0;
    let lastAppliedAppearanceKey = "";

    const targetCamPos = new THREE.Vector3(-2.35, 1.56, 0);
    const targetLookAt = new THREE.Vector3(0.35, 0.78, 0);
    const currentLookAt = new THREE.Vector3(0.35, 0.78, 0);

    const handleEvents = (events: SoundEvent[], state: GameState) => {
      for (const ev of events) {
        if (ev === "paddle_left_power") {
          leftHitImpulse = 1;
          shakeIntensity = Math.max(shakeIntensity, 0.014);
          soundEngine.playPaddleHit("power");
          spawnBurst(
            state.ballX,
            state.ballY,
            state.ballZ,
            arenaConfigRef.current.equippedBat.ringColor,
            8,
            1.4
          );
          if (state.shotCallout) showCallout(state.shotCallout);
        } else if (ev === "paddle_left_soft") {
          leftHitImpulse = 0.55;
          soundEngine.playPaddleHit("soft");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xe0f2fe, 4, 0.7);
          if (state.shotCallout) showCallout(state.shotCallout);
        } else if (ev === "paddle_left_super") {
          leftHitImpulse = 1.5;
          shakeIntensity = 0.058;
          soundEngine.playPaddleHit("super");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xf97316, 18, 2.4);
          showCallout("⚡ BOOST SMASH!");
        } else if (ev === "paddle_right_power") {
          rightHitImpulse = 1;
          shakeIntensity = Math.max(shakeIntensity, 0.014);
          soundEngine.playPaddleHit("power");
          spawnBurst(
            state.ballX,
            state.ballY,
            state.ballZ,
            arenaConfigRef.current.opponentRacketColor,
            8,
            1.4
          );
        } else if (ev === "paddle_right_soft") {
          rightHitImpulse = 0.55;
          soundEngine.playPaddleHit("soft");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xffe4e6, 4, 0.7);
        } else if (ev === "paddle_right_super") {
          rightHitImpulse = 1.5;
          shakeIntensity = 0.058;
          soundEngine.playPaddleHit("super");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xf97316, 18, 2.4);
        } else if (ev === "table_bounce") {
          soundEngine.playTableBounce(1);
          bounceRing.position.set(
            state.ballX,
            TABLE_SURFACE_Y + 0.004,
            state.ballZ
          );
          bounceRingAlpha = 0.9;
          bounceRing.scale.setScalar(1);
          spawnBurst(
            state.ballX,
            TABLE_SURFACE_Y + 0.02,
            state.ballZ,
            0xfef08a,
            5,
            0.8
          );
        } else if (ev === "net_hit") {
          soundEngine.playNetHit();
          netFlashAlpha = 0.75;
          spawnBurst(0, state.ballY, state.ballZ, 0x94a3b8, 6, 0.9);
        } else if (ev === "pin_hit") {
          soundEngine.playPinHit();
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xef4444, 14, 1.8);
          if (state.shotCallout) showCallout(state.shotCallout);
        } else if (ev === "target_hit") {
          soundEngine.playTargetHit(false);
          spawnBurst(
            state.ballX,
            TABLE_SURFACE_Y + 0.04,
            state.ballZ,
            0x38bdf8,
            12,
            1.6
          );
          if (state.shotCallout) showCallout(state.shotCallout);
        } else if (ev === "target_bullseye") {
          soundEngine.playTargetHit(true);
          spawnBurst(
            state.ballX,
            TABLE_SURFACE_Y + 0.05,
            state.ballZ,
            0xfacc15,
            18,
            2.2
          );
          if (state.shotCallout) showCallout(state.shotCallout);
        } else if (ev === "point_left") {
          soundEngine.playPoint(playerRef.current === "left");
        } else if (ev === "point_right") {
          soundEngine.playPoint(playerRef.current === "right");
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      fpsFrames += 1;
      if (now - fpsClock >= 500) {
        setFps(Math.round((fpsFrames * 1000) / (now - fpsClock)));
        fpsFrames = 0;
        fpsClock = now;
      }

      // Arena & raketka ko'rinishini dinamik yangilash
      const cfg = arenaConfigRef.current;
      const appKey = `${cfg.arena}-${cfg.equippedBat.id}-${cfg.opponentIsRobot}-${cfg.opponentIsBoss}-${cfg.opponentRacketColor}-${cfg.ghostPaddle}`;
      if (appKey !== lastAppliedAppearanceKey) {
        lastAppliedAppearanceKey = appKey;
        const theme = ARENA_THEMES[cfg.arena];
        scene.background = new THREE.Color(theme.bgColor);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(theme.fogColor);
        }
        ambientLight.color.setHex(theme.ambientColor);
        ambientLight.intensity = theme.ambientIntensity;
        keyLight.color.setHex(theme.spotColor);
        keyLight.intensity = theme.spotIntensity;
        floorMat.color.setHex(theme.floorColor);
        arenaFloorGlowMat.color.setHex(theme.rimGlowColor);
        glassOverlayMesh.visible = Boolean(theme.glassTable);
        glassOverlayMat.opacity = theme.glassTable ? 0.34 : 0;
        wiffWaff.group.visible = cfg.opponentIsRobot;
        bossAuraRing.visible = cfg.opponentIsBoss;

        if (cachedRacketScene) {
          applyRacketModelsFromCache();
        } else {
          rebuildFallbackRackets();
        }
      }

      const isPaused = pausedRef.current;
      const isOnline = modeRef.current === "online";
      const mySide = playerRef.current;
      const isPlaying = activeRef.current;
      const preset = cameraPresetRef.current;

      if (!isPaused) {
        localVisualSwingRef.current.timer = Math.max(
          0,
          localVisualSwingRef.current.timer - dt
        );

        if (isPlaying && localStateRef.current.phase !== "point_over") {
          let dz = 0;
          let dx = 0;
          const speed = PADDLE_MOVE_SPEED * dt;

          if (preset === "firstPerson" || preset === "player") {
            const sign = mySide === "right" && isOnline ? -1 : 1;
            if (keysRef.current["ArrowLeft"] || keysRef.current["KeyA"])
              dz -= speed * sign;
            if (keysRef.current["ArrowRight"] || keysRef.current["KeyD"])
              dz += speed * sign;
            if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"])
              dx += speed * sign;
            if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"])
              dx -= speed * sign;
          } else {
            if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"])
              dz -= speed;
            if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"])
              dz += speed;
            if (keysRef.current["ArrowLeft"] || keysRef.current["KeyA"])
              dx -= speed;
            if (keysRef.current["ArrowRight"] || keysRef.current["KeyD"])
              dx += speed;
          }

          let tiltChanged = false;
          if (keysRef.current["KeyE"]) {
            myPaddleRef.current.tilt = clampTilt(
              myPaddleRef.current.tilt + dt * 2.2
            );
            tiltChanged = true;
          }
          if (keysRef.current["KeyQ"]) {
            myPaddleRef.current.tilt = clampTilt(
              myPaddleRef.current.tilt - dt * 2.2
            );
            tiltChanged = true;
          }

          // Table Tennis Touch aqlli footwork: tugmalar bosilmaganda to'p chizig'iga ravon moslashadi
          let assistedZ = myPaddleRef.current.z;
          if (autoFootworkRef.current && dz === 0 && activeStroke.pointerId === null) {
            assistedZ = computeAutoAssistPaddleZ(
              localStateRef.current,
              mySide,
              myPaddleRef.current.z,
              dt,
              equippedBatRef.current.stats.control
            );
          }

          if (
            dz !== 0 ||
            dx !== 0 ||
            tiltChanged ||
            Math.abs(assistedZ - myPaddleRef.current.z) > 0.001
          ) {
            const nextZ =
              dz !== 0
                ? clampPaddleZ(myPaddleRef.current.z + dz)
                : assistedZ;
            const nextX = clampPaddleX(myPaddleRef.current.x + dx, mySide);
            myPaddleRef.current = {
              x: nextX,
              z: nextZ,
              tilt: myPaddleRef.current.tilt,
            };
            if (isOnline) {
              sendMessageRef.current({
                type: "paddle",
                x: nextX,
                z: nextZ,
                tilt: myPaddleRef.current.tilt,
              });
            }
          }
        }
      }

      let currentState = localStateRef.current;

      if (isOnline && mySide === "right") {
        const packet = remoteStateRef.current;
        if (packet) {
          if (packet.seq !== lastRemoteSeqRef.current) {
            lastRemoteSeqRef.current = packet.seq;
            handleEvents(packet.events, packet.state);
          }
          currentState = {
            ...packet.state,
            rightPaddleX: myPaddleRef.current.x,
            rightPaddleZ: myPaddleRef.current.z,
            rightPaddleTilt: myPaddleRef.current.tilt,
          };
          localStateRef.current = currentState;
        }
      } else if (!isPaused && (isPlaying || currentState.phase === "point_over")) {
        if (isOnline && pendingServeRef.current !== null) {
          const serveReq = pendingServeRef.current;
          pendingServeRef.current = null;
          const serveRes = launchServe(
            currentState,
            "right",
            serveReq.aimBias,
            serveReq.kind,
            serveReq.sideSpin,
            serveReq.swipe
          );
          currentState = serveRes.state;
          handleEvents(serveRes.events, currentState);
        }

        if (isOnline && pendingSwingRef.current !== null) {
          const swingReq = pendingSwingRef.current;
          pendingSwingRef.current = null;
          currentState = triggerPaddleSwing(
            currentState,
            "right",
            swingReq.kind,
            swingReq.sideSpin,
            swingReq.swipe
          );
        }

        const nextLeftX = myPaddleRef.current.x;
        const nextLeftZ = myPaddleRef.current.z;
        const nextLeftTilt = myPaddleRef.current.tilt;

        let nextRightX = opponentPaddleRef.current.x;
        let nextRightZ = opponentPaddleRef.current.z;
        let nextRightTilt = opponentPaddleRef.current.tilt;

        if (modeRef.current === "bot") {
          const difficulty = botDifficultyRef.current;
          const profile = BOT_PROFILES[difficulty];
          const botPos = updateBotPaddle3D(currentState, "right", dt, difficulty);
          nextRightX = botPos.x;
          nextRightZ = botPos.z;
          nextRightTilt = botPos.tilt;
          if (botPos.swingKind) {
            currentState = triggerPaddleSwing(
              currentState,
              "right",
              botPos.swingKind
            );
          }

          if (
            currentState.phase === "serve_ready" &&
            currentState.currentServer === "right" &&
            currentState.serveBotTimer <= 0
          ) {
            const botServeKind: SwingKind =
              currentState.miniGame !== "none"
                ? "soft"
                : currentState.boostEnabled &&
                    currentState.rightSuper >= SUPER_MAX &&
                    Math.random() < profile.superChance
                  ? "super"
                  : Math.random() < profile.powerChance
                    ? "power"
                    : "soft";
            const botServe = launchServe(
              currentState,
              "right",
              currentState.miniGame !== "none"
                ? 0
                : Math.sin(now * 0.003) *
                    (0.25 + profile.aimCounterOffset * 0.5),
              botServeKind,
              currentState.miniGame !== "none"
                ? 0
                : profile.spinSkill * Math.sin(now * 0.005)
            );
            currentState = botServe.state;
            handleEvents(botServe.events, currentState);
          }
        }

        const leftVZ = (nextLeftZ - prevLeftZ) / dt;
        const rightVZ = (nextRightZ - prevRightZ) / dt;

        const stepped = stepPhysics(
          {
            ...currentState,
            leftPaddleX: nextLeftX,
            leftPaddleZ: nextLeftZ,
            leftPaddleTilt: nextLeftTilt,
            rightPaddleX: nextRightX,
            rightPaddleZ: nextRightZ,
            rightPaddleTilt: nextRightTilt,
          },
          dt,
          leftVZ,
          rightVZ,
          modeRef.current === "bot" ? botDifficultyRef.current : undefined,
          sideSpinRef.current,
          modeRef.current === "bot"
            ? BOT_PROFILES[botDifficultyRef.current].spinSkill *
                Math.sin(now * 0.004) *
                0.7
            : 0,
          equippedBatRef.current.stats ?? DEFAULT_BAT_STATS
        );
        currentState = stepped.state;
        localStateRef.current = currentState;
        handleEvents(stepped.events, currentState);

        if (isOnline) {
          sendMessageRef.current({
            type: "state",
            state: currentState,
            events: stepped.events,
          });
        }
      }

      const mySuperNow =
        mySide === "left" ? currentState.leftSuper : currentState.rightSuper;
      if (
        currentState.boostEnabled &&
        prevMySuper < SUPER_MAX &&
        mySuperNow >= SUPER_MAX
      ) {
        soundEngine.playSuperReady();
      }
      prevMySuper = mySuperNow;

      if (!prevWinner && currentState.winner) {
        soundEngine.playWinFanfare();
      }
      prevWinner = currentState.winner;

      const hudKey = `${currentState.leftScore}-${currentState.rightScore}-${currentState.leftSets}-${currentState.rightSets}-${currentState.currentSet}-${currentState.leftSuper}-${currentState.rightSuper}-${currentState.currentServer}-${currentState.phase}-${currentState.lastEventText}-${currentState.spinLabel}-${currentState.arcadeScore}-${currentState.arcadeStreak}-${currentState.arcadeBallsLeft}-${currentState.winner}`;
      if (hudKey !== lastHudKey) {
        lastHudKey = hudKey;
        onHudUpdateRef.current(makeHudSnapshot(currentState));
      }

      // Wiff Waff roboti & Boss aura animatsiyasi
      if (cfg.opponentIsRobot) {
        wiffWaff.group.position.set(
          PADDLE_X_OFFSET + 0.56,
          1.12 + Math.sin(now * 0.004) * 0.04,
          currentState.rightPaddleZ * 0.6
        );
        wiffWaff.headGroup.rotation.y =
          (currentState.ballZ - wiffWaff.group.position.z) * 0.25;
        wiffWaff.visorMat.color.setHex(
          currentState.lastHitter === "left" ? 0xf97316 : 0x38bdf8
        );
      }

      if (cfg.opponentIsBoss) {
        bossAuraRing.position.set(
          currentState.rightPaddleX,
          0.015,
          currentState.rightPaddleZ
        );
        bossAuraRing.rotation.z = now * 0.003;
        bossAuraMat.opacity = 0.42 + Math.sin(now * 0.008) * 0.16;
      }

      // Arcade 3D obyektlari: Accuracy Target, Skittles Pins, Half-Table Lane
      if (currentState.miniGame === "accuracy" && currentState.accuracyTarget) {
        targetGroup.visible = true;
        targetGroup.position.set(
          currentState.accuracyTarget.x,
          TABLE_SURFACE_Y + 0.005,
          currentState.accuracyTarget.z
        );
        const pulse = 1 + Math.sin(now * 0.008) * 0.06;
        targetOuter.scale.setScalar(pulse);
      } else {
        targetGroup.visible = false;
      }

      if (currentState.miniGame === "half_table") {
        halfLaneMesh.visible = true;
        halfLaneMesh.position.z =
          currentState.halfTableLane === "left"
            ? -TABLE_HALF_WIDTH / 2
            : TABLE_HALF_WIDTH / 2;
        halfLaneMat.opacity = 0.24 + Math.sin(now * 0.006) * 0.08;
      } else {
        halfLaneMesh.visible = false;
      }

      for (let i = 0; i < MAX_PINS; i++) {
        const pinData = currentState.skittlesPins[i];
        const pinObj = pinGroups[i];
        if (!pinData || currentState.miniGame !== "skittles") {
          pinObj.visible = false;
        } else {
          pinObj.visible = pinData.y > -0.45;
          pinObj.position.set(pinData.x, pinData.y, pinData.z);
          pinObj.rotation.set(pinData.rotX, 0, pinData.rotZ);
        }
      }

      // VFX & spin rangli harakat izi
      if (!isPaused) {
        leftHitImpulse = Math.max(0, leftHitImpulse - dt * 5.2);
        rightHitImpulse = Math.max(0, rightHitImpulse - dt * 5.2);
        netFlashAlpha = Math.max(0, netFlashAlpha - dt * 3.5);
        netFlashMat.opacity = netFlashAlpha;
        shakeIntensity *= Math.pow(0.015, dt);

        if (bounceRingAlpha > 0) {
          bounceRingAlpha = Math.max(0, bounceRingAlpha - dt * 2.8);
          bounceRingMat.opacity = bounceRingAlpha;
          bounceRing.scale.addScalar(dt * 3.6);
        }

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
            continue;
          }
          p.vy -= 6.5 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          const t = p.life / p.maxLife;
          p.mat.opacity = t * 0.95;
          p.mesh.scale.setScalar(0.4 + t * 0.8);
        }

        const inFlight =
          currentState.phase === "rally" ||
          currentState.phase === "serve_flight" ||
          currentState.phase === "point_over";
        trailTimer += dt;
        if (inFlight && trailTimer >= 0.013) {
          trailTimer = 0;
          trailPositions[trailIndex].set(
            currentState.ballX,
            currentState.ballY,
            currentState.ballZ
          );
          trailIndex = (trailIndex + 1) % TRAIL_COUNT;
        }

        const dirSign = currentState.ballVX >= 0 ? 1 : -1;
        const topspinAmt = -dirSign * currentState.spinZ;
        const spinTrailColor = currentState.superShotActive
          ? 0xff6b00
          : Math.abs(currentState.spinY) > 15
            ? 0xd946ef
            : topspinAmt > 16
              ? 0xfacc15
              : topspinAmt < -10
                ? 0x22d3ee
                : 0xf8fafc;

        for (let i = 0; i < TRAIL_COUNT; i++) {
          const ageIdx = (trailIndex - 1 - i + TRAIL_COUNT) % TRAIL_COUNT;
          const item = trailMeshes[i];
          if (!inFlight) {
            item.mesh.visible = false;
          } else {
            const frac = 1 - i / TRAIL_COUNT;
            item.mesh.visible = true;
            item.mesh.position.copy(trailPositions[ageIdx]);
            item.mesh.scale.setScalar(0.24 + frac * 0.68);
            item.mat.color.setHex(spinTrailColor);
            item.mat.opacity =
              frac * (currentState.superShotActive ? 0.62 : 0.32);
          }
        }
      }

      // To'p va Super/Boost aura
      ballMesh.position.set(
        currentState.ballX,
        currentState.ballY,
        currentState.ballZ
      );
      if (!isPaused) {
        const spinDt =
          currentState.phase === "point_over" ? dt * SLOW_MO_SCALE : dt;
        ballMesh.rotation.x += currentState.spinX * spinDt;
        ballMesh.rotation.y += currentState.spinY * spinDt;
        ballMesh.rotation.z += currentState.spinZ * spinDt;
      }
      superHalo.position.copy(ballMesh.position);
      if (currentState.superShotActive) {
        ballMat.color.setHex(0xff6b00);
        ballMat.emissive.setHex(0xea580c);
        ballMat.emissiveIntensity = 0.9;
        superHaloMat.opacity = 0.38 + Math.sin(now * 0.025) * 0.14;
      } else {
        ballMat.color.setHex(0xf8fafc);
        ballMat.emissive.setHex(0x475569);
        ballMat.emissiveIntensity = 0.22;
        superHaloMat.opacity = 0;
      }

      const ballOverTable =
        Math.abs(currentState.ballX) <= TABLE_HALF_LENGTH &&
        Math.abs(currentState.ballZ) <= TABLE_HALF_WIDTH &&
        currentState.ballY >= TABLE_SURFACE_Y - 0.05;
      ballShadow.position.set(
        currentState.ballX,
        ballOverTable ? TABLE_SURFACE_Y + 0.002 : 0.004,
        currentState.ballZ
      );
      const heightAboveSurface = Math.max(
        0,
        currentState.ballY - (ballOverTable ? TABLE_SURFACE_Y : 0)
      );
      ballShadow.scale.setScalar(
        Math.max(0.45, 1.15 - heightAboveSurface * 0.65)
      );
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.12,
        0.48 - heightAboveSurface * 0.35
      );

      // Raketkalar animatsiyasi
      const leftVelZ = currentState.leftPaddleZ - prevLeftZ;
      const rightVelZ = currentState.rightPaddleZ - prevRightZ;
      prevLeftZ = currentState.leftPaddleZ;
      prevRightZ = currentState.rightPaddleZ;

      const leftVisualActive =
        mySide === "left" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.timer / 0.24
          : currentState.leftSwingTimer / 0.28;
      const rightVisualActive =
        mySide === "right" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.timer / 0.24
          : currentState.rightSwingTimer / 0.28;

      const leftSwingAmt = Math.max(leftHitImpulse, leftVisualActive);
      const rightSwingAmt = Math.max(rightHitImpulse, rightVisualActive);

      const leftIsSoft =
        (mySide === "left" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.kind
          : currentState.leftSwingKind) === "soft";
      const rightIsSoft =
        (mySide === "right" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.kind
          : currentState.rightSwingKind) === "soft";

      leftRingMat.color.setHex(
        currentState.boostEnabled && currentState.leftSuper >= SUPER_MAX
          ? 0xfacc15
          : cfg.equippedBat.ringColor
      );
      rightRingMat.color.setHex(
        currentState.boostEnabled && currentState.rightSuper >= SUPER_MAX
          ? 0xfacc15
          : cfg.opponentRacketColor
      );

      const idleHover = Math.sin(now * 0.0045) * 0.012;

      leftRacketAnchor.position.set(
        currentState.leftPaddleX + leftSwingAmt * (leftIsSoft ? 0.09 : 0.22),
        TABLE_SURFACE_Y + 0.2 + idleHover,
        currentState.leftPaddleZ
      );
      rightRacketAnchor.position.set(
        currentState.rightPaddleX - rightSwingAmt * (rightIsSoft ? 0.09 : 0.22),
        TABLE_SURFACE_Y + 0.2 - idleHover,
        currentState.rightPaddleZ
      );

      const leftSideTwist =
        mySide === "left" ? sideSpinRef.current * 0.35 : 0;
      const rightSideTwist =
        mySide === "right" ? sideSpinRef.current * 0.35 : 0;

      leftRacketSlot.rotation.z =
        -0.14 -
        leftSwingAmt * (leftIsSoft ? 0.25 : 0.68) -
        currentState.leftPaddleTilt * 0.42;
      leftRacketSlot.rotation.x = THREE.MathUtils.clamp(-leftVelZ * 6, -0.35, 0.35);
      leftRacketSlot.rotation.y =
        -currentState.leftPaddleZ * 0.22 + leftSwingAmt * 0.28 + leftSideTwist;

      rightRacketSlot.rotation.z =
        0.14 +
        rightSwingAmt * (rightIsSoft ? 0.25 : 0.68) +
        currentState.rightPaddleTilt * 0.42;
      rightRacketSlot.rotation.x = THREE.MathUtils.clamp(
        -rightVelZ * 6,
        -0.35,
        0.35
      );
      rightRacketSlot.rotation.y =
        currentState.rightPaddleZ * 0.22 - rightSwingAmt * 0.28 - rightSideTwist;

      // Kamera pozitsiyasi (Table Tennis Touch stili + Slow-Mo Orbit)
      if (
        currentState.phase === "point_over" &&
        currentState.pointPauseTimer > 0 &&
        currentState.miniGame === "none"
      ) {
        if (!isPaused) {
          orbitAngle += dt * 2.15;
        }
        targetCamPos.set(
          currentState.ballX + Math.cos(orbitAngle) * 0.92,
          Math.max(0.28, currentState.ballY + 0.34),
          currentState.ballZ + Math.sin(orbitAngle) * 0.92
        );
        targetLookAt.set(
          currentState.ballX,
          currentState.ballY,
          currentState.ballZ
        );
        camera.position.lerp(targetCamPos, 0.16);
        currentLookAt.lerp(targetLookAt, 0.22);
      } else {
        if (preset === "firstPerson") {
          const sideSign = isOnline && mySide === "right" ? 1 : -1;
          const myZ =
            mySide === "left"
              ? currentState.leftPaddleZ
              : currentState.rightPaddleZ;
          targetCamPos.set(sideSign * 1.92, 1.48, myZ * 0.42);
          targetLookAt.set(
            -sideSign * 0.55,
            TABLE_SURFACE_Y + 0.08,
            currentState.ballZ * 0.3
          );
        } else if (preset === "player") {
          // Table Tennis Touch signature behind-player broadcast camera
          const sideSign = isOnline && mySide === "right" ? 1 : -1;
          const myZ =
            mySide === "left"
              ? currentState.leftPaddleZ
              : currentState.rightPaddleZ;
          targetCamPos.set(sideSign * 2.48, 1.66, myZ * 0.28);
          targetLookAt.set(
            -sideSign * 0.38,
            TABLE_SURFACE_Y + 0.1,
            currentState.ballZ * 0.18
          );
        } else if (preset === "top") {
          targetCamPos.set(0, 3.85, 0.45);
          targetLookAt.set(0, TABLE_SURFACE_Y, 0);
        } else {
          targetCamPos.set(0, 2.1, 3.15);
          targetLookAt.set(
            currentState.ballX * 0.12,
            TABLE_SURFACE_Y + 0.12,
            0
          );
        }

        const camLerp = preset === "firstPerson" ? 0.2 : 0.14;
        camera.position.lerp(targetCamPos, camLerp);
        currentLookAt.lerp(targetLookAt, camLerp + 0.02);
      }

      if (shakeIntensity > 0.002 && !isPaused) {
        camera.position.x += (Math.random() - 0.5) * shakeIntensity;
        camera.position.y += (Math.random() - 0.5) * shakeIntensity;
      }

      camera.lookAt(currentLookAt);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      onRegisterLockFnRef.current?.(null);
      onRegisterSwingFnRef.current?.(null);
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointercancel", handlePointerUp);
      renderer.domElement.removeEventListener("wheel", handleWheel);
      floor.geometry.dispose();
      floorMat.dispose();
      arenaFloorGlow.geometry.dispose();
      arenaFloorGlowMat.dispose();
      glassOverlayMesh.geometry.dispose();
      glassOverlayMat.dispose();
      halfLaneMesh.geometry.dispose();
      halfLaneMat.dispose();
      targetOuter.geometry.dispose();
      targetMid.geometry.dispose();
      targetBull.geometry.dispose();
      outerRingMat.dispose();
      midRingMat.dispose();
      bullRingMat.dispose();
      bossAuraRing.geometry.dispose();
      bossAuraMat.dispose();
      lightBar1.geometry.dispose();
      lightBar2.geometry.dispose();
      lightRigMat.dispose();
      netFlashMesh.geometry.dispose();
      netFlashMat.dispose();
      ballMesh.geometry.dispose();
      ballMat.dispose();
      ballSeam.geometry.dispose();
      ballSeamMat.dispose();
      superHalo.geometry.dispose();
      superHaloMat.dispose();
      trailGeo.dispose();
      trailMeshes.forEach((t) => t.mat.dispose());
      particleGeo.dispose();
      particles.forEach((p) => p.mat.dispose());
      ballShadow.geometry.dispose();
      (ballShadow.material as THREE.Material).dispose();
      bounceRing.geometry.dispose();
      bounceRingMat.dispose();
      leftRing.geometry.dispose();
      leftRingMat.dispose();
      rightRing.geometry.dispose();
      rightRingMat.dispose();
      const disposeGroup = (grp: THREE.Object3D) => {
        grp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else if (obj.material) {
              obj.material.dispose();
            }
          }
        });
      };
      disposeGroup(wiffWaff.group);
      pinGroups.forEach(disposeGroup);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [opponentPaddleRef, pendingServeRef, pendingSwingRef, remoteStateRef]);

  return (
    <div
      className="game-container game-container-3d"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={mountRef} className="game-canvas-3d" />

      {/* Table Tennis Touch Swipe Tracer Overlay */}
      {swipePath && (
        <svg className="ttt-swipe-overlay" aria-hidden="true">
          <path d={swipePath} className="ttt-swipe-path-glow" />
          <path d={swipePath} className="ttt-swipe-path-core" />
        </svg>
      )}

      {/* Shot & Mini-Game Dynamic Callout */}
      {calloutText && <div className="ttt-shot-callout">{calloutText}</div>}

      {onToggleFullscreen && (
        <button
          type="button"
          className="btn-fullscreen-overlay"
          onClick={onToggleFullscreen}
          title="To'liq ekran"
        >
          {isFullscreen
            ? "✕ Oddiy ekran"
            : deviceKind === "mobile"
              ? "⛶ To'liq ekran"
              : "⛶ To'liq ekran (F)"}
        </button>
      )}
      <div className="game-info">
        <div className="model-badge">
          {assetsLoaded >= 2
            ? `⚡ ${fps} FPS`
            : `⚡ ${fps} FPS (${assetsLoaded}/2)`}
        </div>
      </div>
    </div>
  );
};
