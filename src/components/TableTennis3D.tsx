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
  SUPER_MAX,
  TABLE_HALF_LENGTH,
  TABLE_HALF_WIDTH,
  TABLE_SURFACE_Y,
  clampPaddleX,
  clampPaddleZ,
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
  type SwingKind,
} from "../utils/gameHelpers";
import { soundEngine } from "../utils/soundEffects";
import type { GameMessage } from "./WebRTCConnection";

export type CameraPreset = "firstPerson" | "player" | "broadcast" | "top";

export interface HudSnapshot {
  leftScore: number;
  rightScore: number;
  leftSuper: number;
  rightSuper: number;
  currentServer: PlayerSide;
  phase: PlayPhase;
  deuce: boolean;
  lastEventText: string;
  winner: PlayerSide | null;
}

interface TableTennis3DProps {
  mode: "online" | "bot";
  botDifficulty: BotDifficulty;
  player: PlayerSide;
  firstServer: PlayerSide;
  leftName: string;
  rightName: string;
  active: boolean;
  resetSignal: number;
  cameraPreset: CameraPreset;
  opponentPaddleRef: MutableRefObject<{ x: number; z: number }>;
  pendingServeRef: MutableRefObject<{ aimBias: number; kind: SwingKind } | null>;
  pendingSwingRef: MutableRefObject<SwingKind | null>;
  remoteStateRef: MutableRefObject<{
    state: GameState;
    events: SoundEvent[];
    seq: number;
  } | null>;
  sendMessage: (data: GameMessage) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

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

export const TableTennis3D = ({
  mode,
  botDifficulty,
  player,
  firstServer,
  leftName,
  rightName,
  active,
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
}: TableTennis3DProps) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const myPaddleRef = useRef({
    x: player === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET,
    z: 0,
  });
  const localStateRef = useRef<GameState>(initialGameState(firstServer));
  const lastRemoteSeqRef = useRef(-1);
  const localVisualSwingRef = useRef<{ timer: number; kind: SwingKind }>({
    timer: 0,
    kind: "power",
  });

  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [fps, setFps] = useState(60);

  const activeRef = useRef(active);
  const modeRef = useRef(mode);
  const botDifficultyRef = useRef(botDifficulty);
  const playerRef = useRef(player);
  const cameraPresetRef = useRef(cameraPreset);
  const sendMessageRef = useRef(sendMessage);
  const onHudUpdateRef = useRef(onHudUpdate);

  useEffect(() => {
    activeRef.current = active;
    modeRef.current = mode;
    botDifficultyRef.current = botDifficulty;
    playerRef.current = player;
    cameraPresetRef.current = cameraPreset;
    sendMessageRef.current = sendMessage;
    onHudUpdateRef.current = onHudUpdate;
  });

  useEffect(() => {
    const fresh = initialGameState(firstServer);
    localStateRef.current = fresh;
    remoteStateRef.current = null;
    lastRemoteSeqRef.current = -1;
    myPaddleRef.current = {
      x: player === "left" ? -PADDLE_X_OFFSET : PADDLE_X_OFFSET,
      z: 0,
    };
    onHudUpdateRef.current({
      leftScore: fresh.leftScore,
      rightScore: fresh.rightScore,
      leftSuper: fresh.leftSuper,
      rightSuper: fresh.rightSuper,
      currentServer: fresh.currentServer,
      phase: fresh.phase,
      deuce: isDeuce(fresh.leftScore, fresh.rightScore),
      lastEventText: fresh.lastEventText,
      winner: fresh.winner,
    });
  }, [resetSignal, firstServer, player, remoteStateRef]);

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
    scene.fog = new THREE.FogExp2(0x09111f, 0.042);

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

    // Stol modeli (ping-pong-table.glb)
    const tableSlot = new THREE.Group();
    tableSlot.add(createFallbackTable());
    scene.add(tableSlot);

    // To'p va Super Udar aura effekti
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x713f12,
      emissiveIntensity: 0.28,
      roughness: 0.25,
    });
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 18, 18),
      ballMat
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const superHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0,
    });
    const superHalo = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 1.9, 14, 14),
      superHaloMat
    );
    scene.add(superHalo);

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
      new THREE.RingGeometry(0.025, 0.045, 24),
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
      opacity: 0.7,
    });
    const leftRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.085, 0.006, 8, 24),
      leftRingMat
    );
    leftRing.rotation.y = Math.PI / 2;
    leftRacketAnchor.add(leftRing);

    const rightRingMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.7,
    });
    const rightRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.085, 0.006, 8, 24),
      rightRingMat
    );
    rightRing.rotation.y = Math.PI / 2;
    rightRacketAnchor.add(rightRing);

    leftRacketAnchor.add(leftRacketSlot);
    rightRacketAnchor.add(rightRacketSlot);
    scene.add(leftRacketAnchor);
    scene.add(rightRacketAnchor);

    // Faqat stol va raketka GLB larni yuklaymiz -> maksimal FPS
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

    // Sichqoncha harakati va Chap / O'ng tugma / Space + Click boshqaruvi
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE_SURFACE_Y);
    const intersectPt = new THREE.Vector3();

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      let nextZ: number | null = null;
      let nextX: number | null = null;

      if (raycaster.ray.intersectPlane(tablePlane, intersectPt)) {
        nextZ = intersectPt.z;
        const sideSign = playerRef.current === "left" ? -1 : 1;
        const clampedDepth = Math.max(
          1.18,
          Math.min(1.62, Math.abs(intersectPt.x))
        );
        if (sideSign * intersectPt.x > 0.8) {
          nextX = sideSign * clampedDepth;
        }
      } else if (
        cameraPresetRef.current === "firstPerson" ||
        cameraPresetRef.current === "player"
      ) {
        const sign =
          modeRef.current === "online" && playerRef.current === "right" ? -1 : 1;
        nextZ = pointerNdc.x * 0.96 * sign;
      }

      if (nextZ !== null) {
        const clampedZ = clampPaddleZ(nextZ);
        const clampedX =
          nextX !== null
            ? clampPaddleX(nextX, playerRef.current)
            : myPaddleRef.current.x;

        if (
          Math.abs(clampedZ - myPaddleRef.current.z) > 0.002 ||
          Math.abs(clampedX - myPaddleRef.current.x) > 0.002
        ) {
          myPaddleRef.current = { x: clampedX, z: clampedZ };
          if (modeRef.current === "online") {
            sendMessageRef.current({
              type: "paddle",
              x: clampedX,
              z: clampedZ,
            });
          }
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (!activeRef.current) return;
      const cur = localStateRef.current;
      if (cur.phase === "point_over" || cur.winner) return;

      // Chap sichqoncha = "power" (udar), O'ng sichqoncha = "soft" (astagina qaytarish)
      // Space bosib turilgan holda bosilsa = "super" (100% bo'lsa)
      const baseKind: SwingKind = e.button === 2 ? "soft" : "power";
      const myMeter =
        playerRef.current === "left" ? cur.leftSuper : cur.rightSuper;
      const wantsSuper =
        Boolean(keysRef.current["Space"]) && myMeter >= SUPER_MAX;
      const swingKind: SwingKind = wantsSuper ? "super" : baseKind;

      if (cur.phase === "serve_ready" && cur.currentServer === playerRef.current) {
        const aimBias = Math.max(-1, Math.min(1, myPaddleRef.current.z / 0.65));
        if (modeRef.current === "online" && playerRef.current === "right") {
          sendMessageRef.current({ type: "serve", aimBias, kind: swingKind });
        } else {
          const res = launchServe(cur, playerRef.current, aimBias, swingKind);
          localStateRef.current = res.state;
          soundEngine.playPaddleHit(swingKind);
        }
        localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
        return;
      }

      // Rally paytida zarba berish (hech nima bosilmasa to'p o'tib ketadi!)
      localVisualSwingRef.current = { timer: 0.24, kind: swingKind };
      if (modeRef.current === "online" && playerRef.current === "right") {
        sendMessageRef.current({ type: "swing", kind: swingKind });
      } else {
        localStateRef.current = triggerPaddleSwing(
          cur,
          playerRef.current,
          swingKind
        );
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);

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

    // 60 FPS fizika, slow-motion orbit kamera va render sikli
    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsClock = lastTime;
    let leftHitImpulse = 0;
    let rightHitImpulse = 0;
    let bounceRingAlpha = 0;
    let prevLeftZ = 0;
    let prevRightZ = 0;
    let lastHudKey = "";
    let prevWinner: PlayerSide | null = null;
    let orbitAngle = 0.6;

    const targetCamPos = new THREE.Vector3(0, 2.1, 3.3);
    const targetLookAt = new THREE.Vector3(0, 0.78, 0);
    const currentLookAt = new THREE.Vector3(0, 0.78, 0);

    const handleEvents = (events: SoundEvent[], state: GameState) => {
      for (const ev of events) {
        if (ev === "paddle_left_power") {
          leftHitImpulse = 1;
          soundEngine.playPaddleHit("power");
        } else if (ev === "paddle_left_soft") {
          leftHitImpulse = 0.55;
          soundEngine.playPaddleHit("soft");
        } else if (ev === "paddle_left_super") {
          leftHitImpulse = 1.45;
          soundEngine.playPaddleHit("super");
        } else if (ev === "paddle_right_power") {
          rightHitImpulse = 1;
          soundEngine.playPaddleHit("power");
        } else if (ev === "paddle_right_soft") {
          rightHitImpulse = 0.55;
          soundEngine.playPaddleHit("soft");
        } else if (ev === "paddle_right_super") {
          rightHitImpulse = 1.45;
          soundEngine.playPaddleHit("super");
        } else if (ev === "table_bounce") {
          soundEngine.playTableBounce(1);
          bounceRing.position.set(state.ballX, TABLE_SURFACE_Y + 0.004, state.ballZ);
          bounceRingAlpha = 0.85;
          bounceRing.scale.setScalar(1);
        } else if (ev === "net_hit") {
          soundEngine.playNetHit();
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

      localVisualSwingRef.current.timer = Math.max(
        0,
        localVisualSwingRef.current.timer - dt
      );

      const isOnline = modeRef.current === "online";
      const mySide = playerRef.current;
      const isPlaying = activeRef.current;
      const preset = cameraPresetRef.current;

      if (isPlaying && localStateRef.current.phase !== "point_over") {
        let dz = 0;
        let dx = 0;
        const speed = PADDLE_MOVE_SPEED * dt;

        if (preset === "firstPerson" || preset === "player") {
          const sign = mySide === "right" && isOnline ? -1 : 1;
          if (keysRef.current["ArrowLeft"] || keysRef.current["KeyA"]) dz -= speed * sign;
          if (keysRef.current["ArrowRight"] || keysRef.current["KeyD"]) dz += speed * sign;
          if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) dx += speed * sign;
          if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) dx -= speed * sign;
        } else {
          if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) dz -= speed;
          if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) dz += speed;
          if (keysRef.current["ArrowLeft"] || keysRef.current["KeyA"]) dx -= speed;
          if (keysRef.current["ArrowRight"] || keysRef.current["KeyD"]) dx += speed;
        }

        if (dz !== 0 || dx !== 0) {
          const nextZ = clampPaddleZ(myPaddleRef.current.z + dz);
          const nextX = clampPaddleX(myPaddleRef.current.x + dx, mySide);
          myPaddleRef.current = { x: nextX, z: nextZ };
          if (isOnline) {
            sendMessageRef.current({
              type: "paddle",
              x: nextX,
              z: nextZ,
            });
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
          };
          localStateRef.current = currentState;
        }
      } else if (isPlaying || currentState.phase === "point_over") {
        if (isOnline && pendingServeRef.current !== null) {
          const serveReq = pendingServeRef.current;
          pendingServeRef.current = null;
          const serveRes = launchServe(
            currentState,
            "right",
            serveReq.aimBias,
            serveReq.kind
          );
          currentState = serveRes.state;
          handleEvents(serveRes.events, currentState);
        }

        if (isOnline && pendingSwingRef.current !== null) {
          const swingReq = pendingSwingRef.current;
          pendingSwingRef.current = null;
          currentState = triggerPaddleSwing(currentState, "right", swingReq);
        }

        const nextLeftX = myPaddleRef.current.x;
        const nextLeftZ = myPaddleRef.current.z;

        let nextRightX = opponentPaddleRef.current.x;
        let nextRightZ = opponentPaddleRef.current.z;

        if (modeRef.current === "bot") {
          const difficulty = botDifficultyRef.current;
          const profile = BOT_PROFILES[difficulty];
          const botPos = updateBotPaddle3D(currentState, "right", dt, difficulty);
          nextRightX = botPos.x;
          nextRightZ = botPos.z;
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
              botServeKind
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
            rightPaddleX: nextRightX,
            rightPaddleZ: nextRightZ,
          },
          dt,
          leftVZ,
          rightVZ,
          modeRef.current === "bot" ? botDifficultyRef.current : undefined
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

      if (!prevWinner && currentState.winner) {
        soundEngine.playWinFanfare();
      }
      prevWinner = currentState.winner;

      const hudKey = `${currentState.leftScore}-${currentState.rightScore}-${currentState.leftSuper}-${currentState.rightSuper}-${currentState.currentServer}-${currentState.phase}-${currentState.lastEventText}-${currentState.winner}`;
      if (hudKey !== lastHudKey) {
        lastHudKey = hudKey;
        onHudUpdateRef.current({
          leftScore: currentState.leftScore,
          rightScore: currentState.rightScore,
          leftSuper: currentState.leftSuper,
          rightSuper: currentState.rightSuper,
          currentServer: currentState.currentServer,
          phase: currentState.phase,
          deuce: isDeuce(currentState.leftScore, currentState.rightScore),
          lastEventText: currentState.lastEventText,
          winner: currentState.winner,
        });
      }

      // Vizual raketka zarba animatsiyalari
      leftHitImpulse = Math.max(0, leftHitImpulse - dt * 5.2);
      rightHitImpulse = Math.max(0, rightHitImpulse - dt * 5.2);

      if (bounceRingAlpha > 0) {
        bounceRingAlpha = Math.max(0, bounceRingAlpha - dt * 2.8);
        bounceRingMat.opacity = bounceRingAlpha;
        bounceRing.scale.addScalar(dt * 3.5);
      }

      // To'p va Super Udar aura
      ballMesh.position.set(currentState.ballX, currentState.ballY, currentState.ballZ);
      superHalo.position.copy(ballMesh.position);
      if (currentState.superShotActive) {
        ballMat.color.setHex(0xff6b00);
        ballMat.emissive.setHex(0xea580c);
        ballMat.emissiveIntensity = 0.85;
        superHaloMat.opacity = 0.32 + Math.sin(now * 0.025) * 0.12;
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
      ballShadow.scale.setScalar(Math.max(0.45, 1.15 - heightAboveSurface * 0.65));
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.12,
        0.48 - heightAboveSurface * 0.35
      );

      // Raketkalar harakati va bosish animatsiyasi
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

      leftRacketAnchor.position.set(
        currentState.leftPaddleX + leftSwingAmt * (leftIsSoft ? 0.08 : 0.2),
        TABLE_SURFACE_Y + 0.2,
        currentState.leftPaddleZ
      );
      rightRacketAnchor.position.set(
        currentState.rightPaddleX - rightSwingAmt * (rightIsSoft ? 0.08 : 0.2),
        TABLE_SURFACE_Y + 0.2,
        currentState.rightPaddleZ
      );

      leftRacketSlot.rotation.z =
        -0.14 - leftSwingAmt * (leftIsSoft ? 0.24 : 0.62);
      leftRacketSlot.rotation.x = THREE.MathUtils.clamp(-leftVelZ * 6, -0.35, 0.35);

      rightRacketSlot.rotation.z =
        0.14 + rightSwingAmt * (rightIsSoft ? 0.24 : 0.62);
      rightRacketSlot.rotation.x = THREE.MathUtils.clamp(
        -rightVelZ * 6,
        -0.35,
        0.35
      );

      // Slow-motion paytida kamera to'p atrofida aylanadi!
      if (currentState.phase === "point_over" && currentState.pointPauseTimer > 0) {
        orbitAngle += dt * 2.15;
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
          targetLookAt.set(currentState.ballX * 0.12, TABLE_SURFACE_Y + 0.12, 0);
        }

        const camLerp = preset === "firstPerson" ? 0.22 : 0.12;
        camera.position.lerp(targetCamPos, camLerp);
        currentLookAt.lerp(targetLookAt, camLerp + 0.02);
      }

      camera.lookAt(currentLookAt);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      ballMesh.geometry.dispose();
      ballMat.dispose();
      superHalo.geometry.dispose();
      superHaloMat.dispose();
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
          title={isFullscreen ? "Oddiy ekranga qaytish (Esc)" : "To'liq ekran"}
        >
          {isFullscreen ? "✕ Oddiy ekran" : "⛶ To'liq ekran"}
        </button>
      )}
      <div className="game-info">
        <div>
          <strong>{leftName}</strong> vs <strong>{rightName}</strong>
        </div>
        <div>
          Chap Click: Kuchli udar • O&apos;ng Click: Sekin qaytarish • Space +
          Click: Super Udar
        </div>
        <div className="model-badge">
          {assetsLoaded >= 2
            ? `⚡ ${fps} FPS • Stol va Raketka 3D tayyor`
            : `⚡ ${fps} FPS • 3D modellar yuklanmoqda (${assetsLoaded}/2)...`}
        </div>
      </div>
    </div>
  );
};
