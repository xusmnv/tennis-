import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  BALL_RADIUS,
  BOT_PROFILES,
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
  type SwingKind,
} from "../utils/gameHelpers";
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
  winner: PlayerSide | null;
}

interface TableTennis3DProps {
  mode: "online" | "bot";
  botDifficulty: BotDifficulty;
  bestOf: 1 | 3;
  spinPreset: SpinPreset;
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
  } | null>;
  pendingSwingRef: MutableRefObject<{
    kind: SwingKind;
    sideSpin: number;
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

const TRAIL_COUNT = 12;
const PARTICLE_COUNT = 24;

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
    new THREE.MeshStandardMaterial({ color: 0x134e6f, roughness: 0.45 })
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
      opacity: 0.5,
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
  side: PlayerSide
): THREE.Group => {
  const clone = source.clone(true);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = false;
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

const createFallbackRacket = (color: number): THREE.Group => {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.018, 18),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4 })
  );
  blade.rotation.z = Math.PI / 2;
  blade.castShadow = true;
  g.add(blade);

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.019, 0.12, 12),
    new THREE.MeshStandardMaterial({ color: 0xc28e5c, roughness: 0.7 })
  );
  handle.position.y = -0.13;
  g.add(handle);
  return g;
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

export const TableTennis3D = ({
  mode,
  botDifficulty,
  bestOf,
  spinPreset,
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
  const localStateRef = useRef<GameState>(initialGameState(firstServer, bestOf));
  const lastRemoteSeqRef = useRef(-1);
  const localVisualSwingRef = useRef<{ timer: number; kind: SwingKind }>({
    timer: 0,
    kind: "power",
  });
  const isPointerLockedRef = useRef(false);
  const lastEscTimeRef = useRef(0);

  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [fps, setFps] = useState(60);

  const activeRef = useRef(active);
  const pausedRef = useRef(paused);
  const modeRef = useRef(mode);
  const botDifficultyRef = useRef(botDifficulty);
  const deviceKindRef = useRef(deviceKind);
  const playerRef = useRef(player);
  const cameraPresetRef = useRef(cameraPreset);
  const sensitivityRef = useRef(mouseSensitivity);
  const sendMessageRef = useRef(sendMessage);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onPointerLockChangeRef = useRef(onPointerLockChange);
  const onEscapeActionRef = useRef(onEscapeAction);
  const onRegisterLockFnRef = useRef(onRegisterLockFn);
  const onRegisterSwingFnRef = useRef(onRegisterSwingFn);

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
    sensitivityRef.current = mouseSensitivity;
    sendMessageRef.current = sendMessage;
    onHudUpdateRef.current = onHudUpdate;
    onPointerLockChangeRef.current = onPointerLockChange;
    onEscapeActionRef.current = onEscapeAction;
    onRegisterLockFnRef.current = onRegisterLockFn;
    onRegisterSwingFnRef.current = onRegisterSwingFn;
  });

  // Pauza yoqilganda sichqoncha qulfini avtomatik ochish (kursorni chiqarish)
  useEffect(() => {
    if (paused && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [paused]);

  useEffect(() => {
    const fresh = initialGameState(firstServer, bestOf);
    localStateRef.current = fresh;
    remoteStateRef.current = null;
    lastRemoteSeqRef.current = -1;
    myPaddleRef.current = {
      x: player === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET,
      z: 0,
      tilt: myPaddleRef.current.tilt,
    };
    onHudUpdateRef.current({
      leftScore: fresh.leftScore,
      rightScore: fresh.rightScore,
      leftSets: fresh.leftSets,
      rightSets: fresh.rightSets,
      currentSet: fresh.currentSet,
      bestOf: fresh.bestOf,
      leftSuper: fresh.leftSuper,
      rightSuper: fresh.rightSuper,
      currentServer: fresh.currentServer,
      phase: fresh.phase,
      deuce: isDeuce(fresh.leftScore, fresh.rightScore),
      lastEventText: fresh.lastEventText,
      spinLabel: fresh.spinLabel,
      winner: fresh.winner,
    });
  }, [resetSignal, firstServer, bestOf, player, remoteStateRef]);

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
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 880;
    const height = container.clientHeight || 495;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09111f);
    scene.fog = new THREE.FogExp2(0x09111f, 0.04);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.08, 60);
    camera.position.set(0, 2.1, 3.3);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.appendChild(renderer.domElement);

    // Yoritish
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.95));
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.9);
    hemi.position.set(0, 6, 0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(1.6, 4.5, 2.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    scene.add(keyLight);

    // Pol
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Stol modeli
    const tableSlot = new THREE.Group();
    tableSlot.add(createFallbackTable());
    scene.add(tableSlot);

    // To'r chaqnashi (to'rga tekkanda)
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

    // To'p va aylanish chizig'i (to'p aylanayotgani ko'rinib turishi uchun!)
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
      new THREE.SphereGeometry(BALL_RADIUS * 2.0, 14, 14),
      superHaloMat
    );
    scene.add(superHalo);

    // To'p harakat izi (motion trail) - oldindan ajratilgan pool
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

    // Zarba va sakrash uchqunlari (burst particles pool)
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
      new THREE.RingGeometry(0.022, 0.042, 24),
      bounceRingMat
    );
    bounceRing.rotation.x = -Math.PI / 2;
    bounceRing.position.y = TABLE_SURFACE_Y + 0.003;
    scene.add(bounceRing);

    // Ikki o'yinchining animatsiyali 3D raketkalari
    const leftRacketAnchor = new THREE.Group();
    const rightRacketAnchor = new THREE.Group();
    const leftRacketSlot = new THREE.Group();
    const rightRacketSlot = new THREE.Group();
    leftRacketSlot.add(createFallbackRacket(0x38bdf8));
    rightRacketSlot.add(createFallbackRacket(0xf43f5e));

    const leftRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
    });
    const leftRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.006, 8, 24),
      leftRingMat
    );
    leftRing.rotation.y = Math.PI / 2;
    leftRacketAnchor.add(leftRing);

    const rightRingMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.75,
    });
    const rightRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.006, 8, 24),
      rightRingMat
    );
    rightRing.rotation.y = Math.PI / 2;
    rightRacketAnchor.add(rightRing);

    leftRacketAnchor.add(leftRacketSlot);
    rightRacketAnchor.add(rightRacketSlot);
    scene.add(leftRacketAnchor);
    scene.add(rightRacketAnchor);

    // GLB modellarni yuklash
    let disposed = false;
    let loadedCounter = 0;
    const markLoaded = () => {
      if (!disposed) {
        loadedCounter += 1;
        setAssetsLoaded(loadedCounter);
      }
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
        leftRacketSlot.clear();
        rightRacketSlot.clear();
        leftRacketSlot.add(prepareRacketModel(sceneObj, "left"));
        rightRacketSlot.add(prepareRacketModel(sceneObj, "right"));
        markLoaded();
      })
      .catch(() => {});

    // Pointer Lock boshqaruvi (faqat kompyuter/noutbukda)
    const lockPointer = () => {
      if (
        pausedRef.current ||
        !activeRef.current ||
        deviceKindRef.current === "mobile"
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
        // Ignore browser pointer lock denial
      }
    };

    const executePlayerSwing = (requestedKind: SwingKind) => {
      soundEngine.unlock();
      if (!activeRef.current || pausedRef.current) return;
      const cur = localStateRef.current;
      if (cur.phase === "point_over" || cur.winner) return;

      const myMeter =
        playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
      const swingKind: SwingKind =
        requestedKind === "super" && myMeter < SUPER_MAX
          ? "power"
          : requestedKind;

      const sideSpin = sideSpinRef.current;

      if (
        cur.phase === "serve_ready" &&
        cur.currentServer === playerRef.current
      ) {
        const aimBias = Math.max(-1, Math.min(1, myPaddleRef.current.z / 0.65));
        if (modeRef.current === "online" && playerRef.current === "right") {
          sendMessageRef.current({
            type: "serve",
            aimBias,
            kind: swingKind,
            sideSpin,
          });
        } else {
          const res = launchServe(
            cur,
            playerRef.current,
            aimBias,
            swingKind,
            sideSpin
          );
          localStateRef.current = res.state;
          soundEngine.playPaddleHit(swingKind);
        }
        localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
        return;
      }

      localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
      if (modeRef.current === "online" && playerRef.current === "right") {
        sendMessageRef.current({ type: "swing", kind: swingKind, sideSpin });
      } else {
        localStateRef.current = triggerPaddleSwing(
          cur,
          playerRef.current,
          swingKind,
          sideSpin
        );
      }
    };

    onRegisterLockFnRef.current?.(lockPointer);
    onRegisterSwingFnRef.current?.(executePlayerSwing);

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

    // Sichqoncha va Mobil Sensor (Touch) harakati
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const tablePlane = new THREE.Plane(
      new THREE.Vector3(0, 1, 0),
      -TABLE_SURFACE_Y
    );
    const intersectPt = new THREE.Vector3();
    const touchDrag = { id: null as number | null, x: 0, y: 0 };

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

      // Telefonda barmoq bilan surish (relative touch drag)
      if (e.pointerType === "touch" || touchDrag.id === e.pointerId) {
        if (touchDrag.id !== e.pointerId) {
          touchDrag.id = e.pointerId;
          touchDrag.x = e.clientX;
          touchDrag.y = e.clientY;
          return;
        }
        const deltaX = e.clientX - touchDrag.x;
        const deltaY = e.clientY - touchDrag.y;
        touchDrag.x = e.clientX;
        touchDrag.y = e.clientY;
        movePaddleByDelta(deltaX, deltaY, 0.0046 * sens);
        return;
      }

      if (document.pointerLockElement === renderer.domElement) {
        if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
        movePaddleByDelta(e.movementX, e.movementY, 0.0028 * sens);
        return;
      }

      // Pointer Lock yoqilmagan bo'lsa ham oddiy sichqoncha bilan ishlaydi
      const rect = renderer.domElement.getBoundingClientRect();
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
    };

    const handlePointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (!activeRef.current || pausedRef.current) return;

      // Sensor ekran (telefon) da maydonga teginish raketkani siljitish uchun ishlatiladi
      if (e.pointerType === "touch" || deviceKindRef.current === "mobile") {
        touchDrag.id = e.pointerId;
        touchDrag.x = e.clientX;
        touchDrag.y = e.clientY;
        return;
      }

      // Kompyuterda o'yin maydoniga bosilganda sichqonchani qulflash va zarba berish
      lockPointer();

      const cur = localStateRef.current;
      const baseKind: SwingKind = e.button === 2 ? "soft" : "power";
      const myMeter =
        playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
      const wantsSuper =
        Boolean(keysRef.current["Space"]) && myMeter >= SUPER_MAX;
      executePlayerSwing(wantsSuper ? "super" : baseKind);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (touchDrag.id === e.pointerId) {
        touchDrag.id = null;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (!activeRef.current || pausedRef.current) return;
      e.preventDefault();
      // Sichqoncha g'ildiragi bilan raketkani burish (yuqoriga = topspin, pastga = kesma)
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

    // 60 FPS fizika, super VFX, slow-motion orbit kamera va render sikli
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

    const targetCamPos = new THREE.Vector3(0, 2.1, 3.3);
    const targetLookAt = new THREE.Vector3(0, 0.78, 0);
    const currentLookAt = new THREE.Vector3(0, 0.78, 0);

    const handleEvents = (events: SoundEvent[], state: GameState) => {
      for (const ev of events) {
        if (ev === "paddle_left_power") {
          leftHitImpulse = 1;
          shakeIntensity = Math.max(shakeIntensity, 0.015);
          soundEngine.playPaddleHit("power");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0x38bdf8, 8, 1.4);
        } else if (ev === "paddle_left_soft") {
          leftHitImpulse = 0.55;
          soundEngine.playPaddleHit("soft");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xe0f2fe, 4, 0.7);
        } else if (ev === "paddle_left_super") {
          leftHitImpulse = 1.5;
          shakeIntensity = 0.058;
          soundEngine.playPaddleHit("super");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xf97316, 18, 2.4);
        } else if (ev === "paddle_right_power") {
          rightHitImpulse = 1;
          shakeIntensity = Math.max(shakeIntensity, 0.015);
          soundEngine.playPaddleHit("power");
          spawnBurst(state.ballX, state.ballY, state.ballZ, 0xf43f5e, 8, 1.4);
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
          bounceRing.position.set(state.ballX, TABLE_SURFACE_Y + 0.004, state.ballZ);
          bounceRingAlpha = 0.9;
          bounceRing.scale.setScalar(1);
          spawnBurst(state.ballX, TABLE_SURFACE_Y + 0.02, state.ballZ, 0xfef08a, 5, 0.8);
        } else if (ev === "net_hit") {
          soundEngine.playNetHit();
          netFlashAlpha = 0.75;
          spawnBurst(0, state.ballY, state.ballZ, 0x94a3b8, 6, 0.9);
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
            if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) dz -= speed;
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

          if (dz !== 0 || dx !== 0 || tiltChanged) {
            const nextZ = clampPaddleZ(myPaddleRef.current.z + dz);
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
            serveReq.sideSpin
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
            swingReq.sideSpin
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
              currentState.rightSuper >= SUPER_MAX &&
              Math.random() < profile.superChance
                ? "super"
                : Math.random() < profile.powerChance
                  ? "power"
                  : "soft";
            const botServe = launchServe(
              currentState,
              "right",
              Math.sin(now * 0.003) * (0.25 + profile.aimCounterOffset * 0.5),
              botServeKind,
              profile.spinSkill * Math.sin(now * 0.005)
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
            : 0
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
      if (prevMySuper < SUPER_MAX && mySuperNow >= SUPER_MAX) {
        soundEngine.playSuperReady();
      }
      prevMySuper = mySuperNow;

      if (!prevWinner && currentState.winner) {
        soundEngine.playWinFanfare();
      }
      prevWinner = currentState.winner;

      const hudKey = `${currentState.leftScore}-${currentState.rightScore}-${currentState.leftSets}-${currentState.rightSets}-${currentState.currentSet}-${currentState.leftSuper}-${currentState.rightSuper}-${currentState.currentServer}-${currentState.phase}-${currentState.lastEventText}-${currentState.spinLabel}-${currentState.winner}`;
      if (hudKey !== lastHudKey) {
        lastHudKey = hudKey;
        onHudUpdateRef.current({
          leftScore: currentState.leftScore,
          rightScore: currentState.rightScore,
          leftSets: currentState.leftSets,
          rightSets: currentState.rightSets,
          currentSet: currentState.currentSet,
          bestOf: currentState.bestOf,
          leftSuper: currentState.leftSuper,
          rightSuper: currentState.rightSuper,
          currentServer: currentState.currentServer,
          phase: currentState.phase,
          deuce: isDeuce(currentState.leftScore, currentState.rightScore),
          lastEventText: currentState.lastEventText,
          spinLabel: currentState.spinLabel,
          winner: currentState.winner,
        });
      }

      // VFX & animatsiyalarni yangilash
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

        // Uchqun zarrachalari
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

        // To'p izi (motion trail)
        const inFlight =
          currentState.phase === "rally" ||
          currentState.phase === "serve_flight" ||
          currentState.phase === "point_over";
        trailTimer += dt;
        if (inFlight && trailTimer >= 0.014) {
          trailTimer = 0;
          trailPositions[trailIndex].set(
            currentState.ballX,
            currentState.ballY,
            currentState.ballZ
          );
          trailIndex = (trailIndex + 1) % TRAIL_COUNT;
        }
        for (let i = 0; i < TRAIL_COUNT; i++) {
          const ageIdx = (trailIndex - 1 - i + TRAIL_COUNT) % TRAIL_COUNT;
          const item = trailMeshes[i];
          if (!inFlight) {
            item.mesh.visible = false;
          } else {
            const frac = 1 - i / TRAIL_COUNT;
            item.mesh.visible = true;
            item.mesh.position.copy(trailPositions[ageIdx]);
            item.mesh.scale.setScalar(0.25 + frac * 0.65);
            item.mat.color.setHex(
              currentState.superShotActive ? 0xff7b00 : 0xfef08a
            );
            item.mat.opacity =
              frac * (currentState.superShotActive ? 0.55 : 0.24);
          }
        }
      }

      // To'p va Super Udar aura + haqiqiy 3D aylanish animatsiyasi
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
        superHaloMat.opacity = 0.36 + Math.sin(now * 0.025) * 0.14;
      } else {
        ballMat.color.setHex(0xfacc15);
        ballMat.emissive.setHex(0x713f12);
        ballMat.emissiveIntensity = 0.28;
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

      // Raketkalar animatsiyasi (hover + zarba + bilak burilishi)
      const leftVelZ = currentState.leftPaddleZ - prevLeftZ;
      const rightVelZ = currentState.rightPaddleZ - prevRightZ;
      prevLeftZ = currentState.leftPaddleZ;
      prevRightZ = currentState.rightPaddleZ;

      const leftVisualActive =
        mySide === "left" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.timer / 0.24
          : currentState.leftSwingTimer / 0.24;
      const rightVisualActive =
        mySide === "right" && localVisualSwingRef.current.timer > 0
          ? localVisualSwingRef.current.timer / 0.24
          : currentState.rightSwingTimer / 0.24;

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
        currentState.leftSuper >= SUPER_MAX ? 0xfacc15 : 0x38bdf8
      );
      rightRingMat.color.setHex(
        currentState.rightSuper >= SUPER_MAX ? 0xfacc15 : 0xf43f5e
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

      // Slow-motion paytida kamera to'p atrofida aylanadi!
      if (
        currentState.phase === "point_over" &&
        currentState.pointPauseTimer > 0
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
          targetCamPos.set(sideSign * 1.72, 1.46, myZ * 0.55);
          targetLookAt.set(
            -sideSign * 0.65,
            TABLE_SURFACE_Y + 0.08,
            currentState.ballZ * 0.35
          );
        } else if (preset === "player") {
          const sideSign = isOnline && mySide === "right" ? 1 : -1;
          const myZ =
            mySide === "left"
              ? currentState.leftPaddleZ
              : currentState.rightPaddleZ;
          targetCamPos.set(sideSign * 2.85, 1.98, myZ * 0.35);
          targetLookAt.set(
            -sideSign * 0.35,
            TABLE_SURFACE_Y + 0.12,
            currentState.ballZ * 0.2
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

        const camLerp = preset === "firstPerson" ? 0.22 : 0.12;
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
      (floor.material as THREE.Material).dispose();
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
