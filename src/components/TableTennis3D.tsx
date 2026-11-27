import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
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

export type CameraPreset = "player" | "broadcast" | "top";

interface TableTennis3DProps {
  mode: "online" | "bot";
  player: "left" | "right";
  active: boolean;
  resetSignal: number;
  cameraPreset: CameraPreset;
  opponentPaddleYRef: MutableRefObject<number>;
  remoteStateRef: MutableRefObject<GameState | null>;
  sendMessage: (data: GameMessage) => void;
  onScoreChange: (
    leftScore: number,
    rightScore: number,
    winner: "left" | "right" | null
  ) => void;
}

const TABLE_LENGTH = 10;
const TABLE_WIDTH = 5;
const TABLE_THICKNESS = 0.22;
const NET_HEIGHT = 0.52;
const BALL_RADIUS = 0.14;
const PADDLE_HIT_HEIGHT = 0.42;
const RACKET_SCALE = 5.6;

const toWorldX = (px: number) => (px / CANVAS_WIDTH - 0.5) * TABLE_LENGTH;
const toWorldZ = (py: number) => (py / CANVAS_HEIGHT - 0.5) * TABLE_WIDTH;
const toPhysicsY = (worldZ: number) =>
  (worldZ / TABLE_WIDTH + 0.5) * CANVAS_HEIGHT;

const computeBallHeight = (ballX: number, ballVX: number): number => {
  const hitU = (PADDLE_MARGIN + PADDLE_WIDTH) / CANVAS_WIDTH;
  const endU = 1 - hitU;
  const u = ballX / CANVAS_WIDTH;

  if (u < hitU || u > endU) {
    const outDist = u < hitU ? hitU - u : u - endU;
    return Math.max(BALL_RADIUS, PADDLE_HIT_HEIGHT - outDist * 4);
  }

  // Chapdan o'ngga yoki o'ngdan chapga harakat paytida stolga urilib sakrash trayektoriyasi
  const dirU = ballVX >= 0 ? u : 1 - u;
  const bounceU = 0.77;

  if (dirU <= bounceU) {
    const p = Math.max(0, Math.min(1, (dirU - hitU) / (bounceU - hitU)));
    return (
      BALL_RADIUS +
      (1 - p) * (PADDLE_HIT_HEIGHT - BALL_RADIUS) +
      Math.sin(p * Math.PI) * 0.72
    );
  }

  const q = Math.max(0, Math.min(1, (dirU - bounceU) / (endU - bounceU)));
  return (
    BALL_RADIUS + Math.sin(q * Math.PI * 0.5) * (PADDLE_HIT_HEIGHT - BALL_RADIUS)
  );
};

const createFallbackRacket = (accentColor: number): THREE.Group => {
  const group = new THREE.Group();

  const bladeMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.45,
    metalness: 0.1,
  });
  const blade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.08, 24),
    bladeMat
  );
  blade.rotation.z = Math.PI / 2;
  blade.castShadow = true;
  group.add(blade);

  const handleMat = new THREE.MeshStandardMaterial({
    color: 0xc28e5c,
    roughness: 0.7,
  });
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.55, 16),
    handleMat
  );
  handle.position.y = -0.62;
  handle.castShadow = true;
  group.add(handle);

  return group;
};

const prepareLoadedRacket = (
  sourceScene: THREE.Object3D,
  side: "left" | "right"
): THREE.Group => {
  const clone = sourceScene.clone(true);

  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Modelning haqiqiy o'lchami: -X dasta, +X raketka yuzi, Y qalinlik, Z eni
  const box = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // Raketka yuzi markazini koordinata boshiga yaqinlashtiramiz
  clone.position.set(-center.x - 0.025, -center.y, -center.z);

  const alignGroup = new THREE.Group();
  alignGroup.add(clone);
  // +X (raketka yuzi) tepaga (+Y), -X (dasta) pastga (-Y), tekis yuzi X o'qi bo'ylab qaraydi
  alignGroup.rotation.z = Math.PI / 2;
  alignGroup.scale.setScalar(RACKET_SCALE);

  const root = new THREE.Group();
  root.add(alignGroup);

  if (side === "right") {
    root.rotation.y = Math.PI;
  }

  return root;
};

const createTableLines = (): THREE.Group => {
  const lines = new THREE.Group();
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  // Tashqi oq chegara chiziqlari
  const topBorder = new THREE.Mesh(
    new THREE.PlaneGeometry(TABLE_LENGTH - 0.08, 0.06),
    lineMat
  );
  topBorder.rotation.x = -Math.PI / 2;
  topBorder.position.set(0, 0.004, -TABLE_WIDTH / 2 + 0.05);
  lines.add(topBorder);

  const bottomBorder = topBorder.clone();
  bottomBorder.position.z = TABLE_WIDTH / 2 - 0.05;
  lines.add(bottomBorder);

  const leftBorder = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, TABLE_WIDTH - 0.08),
    lineMat
  );
  leftBorder.rotation.x = -Math.PI / 2;
  leftBorder.position.set(-TABLE_LENGTH / 2 + 0.05, 0.004, 0);
  lines.add(leftBorder);

  const rightBorder = leftBorder.clone();
  rightBorder.position.x = TABLE_LENGTH / 2 - 0.05;
  lines.add(rightBorder);

  // Markaziy bo'ylama chiziq (juftlik o'yini chizig'i)
  const centerLine = new THREE.Mesh(
    new THREE.PlaneGeometry(TABLE_LENGTH - 0.1, 0.035),
    lineMat
  );
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.set(0, 0.004, 0);
  lines.add(centerLine);

  return lines;
};

export const TableTennis3D = ({
  mode,
  player,
  active,
  resetSignal,
  cameraPreset,
  opponentPaddleYRef,
  remoteStateRef,
  sendMessage,
  onScoreChange,
}: TableTennis3DProps) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const myPaddleYRef = useRef((CANVAS_HEIGHT - PADDLE_HEIGHT) / 2);
  const localStateRef = useRef<GameState>(initialGameState());
  const lastReportedRef = useRef({
    left: 0,
    right: 0,
    winner: null as "left" | "right" | null,
  });

  const [modelStatus, setModelStatus] = useState<"loading" | "ready" | "fallback">(
    "loading"
  );

  const activeRef = useRef(active);
  const modeRef = useRef(mode);
  const playerRef = useRef(player);
  const cameraPresetRef = useRef(cameraPreset);
  const sendMessageRef = useRef(sendMessage);
  const onScoreChangeRef = useRef(onScoreChange);

  useEffect(() => {
    activeRef.current = active;
    modeRef.current = mode;
    playerRef.current = player;
    cameraPresetRef.current = cameraPreset;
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
      if (
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight"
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

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1222);
    scene.fog = new THREE.FogExp2(0x0b1222, 0.032);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 5.8, 7.6);
    camera.lookAt(0, 0.2, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Yoritish
    const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.85);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.9);
    hemiLight.position.set(0, 10, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(3.5, 9.5, 5.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Arena poli
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.9,
        metalness: 0.05,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Stol tennis stoli
    const tableGroup = new THREE.Group();
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_LENGTH, TABLE_THICKNESS, TABLE_WIDTH),
      new THREE.MeshStandardMaterial({
        color: 0x134e6f,
        roughness: 0.42,
        metalness: 0.08,
      })
    );
    tableTop.position.y = -TABLE_THICKNESS / 2;
    tableTop.receiveShadow = true;
    tableGroup.add(tableTop);

    const frameTrim = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_LENGTH + 0.14, 0.14, TABLE_WIDTH + 0.14),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.6,
        metalness: 0.35,
      })
    );
    frameTrim.position.y = -TABLE_THICKNESS - 0.05;
    tableGroup.add(frameTrim);

    // 4 ta stol oyog'i
    const legGeo = new THREE.CylinderGeometry(0.11, 0.09, 2.0, 12);
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.6,
    });
    const legOffsets: Array<[number, number]> = [
      [-TABLE_LENGTH / 2 + 0.6, -TABLE_WIDTH / 2 + 0.45],
      [TABLE_LENGTH / 2 - 0.6, -TABLE_WIDTH / 2 + 0.45],
      [-TABLE_LENGTH / 2 + 0.6, TABLE_WIDTH / 2 - 0.45],
      [TABLE_LENGTH / 2 - 0.6, TABLE_WIDTH / 2 - 0.45],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, -1.2, lz);
      leg.castShadow = true;
      tableGroup.add(leg);
    }

    tableGroup.add(createTableLines());

    // Markaziy to'r va ustunlar
    const netMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, NET_HEIGHT, TABLE_WIDTH + 0.28),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.45,
        roughness: 0.8,
      })
    );
    netMesh.position.set(0, NET_HEIGHT / 2, 0);
    netMesh.castShadow = true;
    tableGroup.add(netMesh);

    const netTape = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.06, TABLE_WIDTH + 0.28),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    );
    netTape.position.set(0, NET_HEIGHT, 0);
    tableGroup.add(netTape);

    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, NET_HEIGHT + 0.12, 12);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.7,
      roughness: 0.3,
    });
    const postNear = new THREE.Mesh(postGeo, postMat);
    postNear.position.set(0, NET_HEIGHT / 2, TABLE_WIDTH / 2 + 0.16);
    tableGroup.add(postNear);

    const postFar = postNear.clone();
    postFar.position.z = -TABLE_WIDTH / 2 - 0.16;
    tableGroup.add(postFar);

    scene.add(tableGroup);

    // To'p va stol ustidagi soyasi
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0x713f12,
        emissiveIntensity: 0.25,
        roughness: 0.25,
        metalness: 0.05,
      })
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * 1.15, 24),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.42,
      })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.006;
    scene.add(ballShadow);

    // Raketkalar guruhlari
    const leftPaddleAnchor = new THREE.Group();
    const rightPaddleAnchor = new THREE.Group();
    const leftRacketSlot = new THREE.Group();
    const rightRacketSlot = new THREE.Group();

    leftRacketSlot.add(createFallbackRacket(0x38bdf8));
    rightRacketSlot.add(createFallbackRacket(0xf43f5e));

    // O'yinchi rangini bildiruvchi mayda yorug' chiziq
    const indicatorGeo = new THREE.BoxGeometry(0.18, 0.025, 0.9);
    const leftIndicator = new THREE.Mesh(
      indicatorGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    leftIndicator.position.set(0, -PADDLE_HIT_HEIGHT + 0.015, 0);
    leftPaddleAnchor.add(leftIndicator);

    const rightIndicator = new THREE.Mesh(
      indicatorGeo,
      new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    rightIndicator.position.set(0, -PADDLE_HIT_HEIGHT + 0.015, 0);
    rightPaddleAnchor.add(rightIndicator);

    leftPaddleAnchor.add(leftRacketSlot);
    rightPaddleAnchor.add(rightRacketSlot);

    const leftX = toWorldX(PADDLE_MARGIN + PADDLE_WIDTH / 2);
    const rightX = toWorldX(CANVAS_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH / 2);
    leftPaddleAnchor.position.set(leftX, PADDLE_HIT_HEIGHT, 0);
    rightPaddleAnchor.position.set(rightX, PADDLE_HIT_HEIGHT, 0);

    scene.add(leftPaddleAnchor);
    scene.add(rightPaddleAnchor);

    // Foydalanuvchining 3D .glb raketka modelini yuklash
    const disposeObjectResources = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };

    let disposed = false;
    const loader = new GLTFLoader();
    loader.load(
      "/models/tennis-racket.glb",
      (gltf) => {
        if (disposed) return;
        disposeObjectResources(leftRacketSlot);
        disposeObjectResources(rightRacketSlot);
        leftRacketSlot.clear();
        rightRacketSlot.clear();
        leftRacketSlot.add(prepareLoadedRacket(gltf.scene, "left"));
        rightRacketSlot.add(prepareLoadedRacket(gltf.scene, "right"));
        setModelStatus("ready");
      },
      undefined,
      () => {
        if (!disposed) {
          setModelStatus("fallback");
        }
      }
    );

    // Sichqoncha/touch bilan 3D stol tekisligida boshqarish
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const intersectPoint = new THREE.Vector3();

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      let nextWorldZ: number | null = null;
      if (raycaster.ray.intersectPlane(tablePlane, intersectPoint)) {
        nextWorldZ = intersectPoint.z;
      } else if (cameraPresetRef.current === "player") {
        const sign =
          modeRef.current === "online" && playerRef.current === "right" ? -1 : 1;
        nextWorldZ = pointerNdc.x * (TABLE_WIDTH / 2) * sign;
      }

      if (nextWorldZ !== null) {
        const clamped = clampPaddleY(
          toPhysicsY(nextWorldZ) - PADDLE_HEIGHT / 2
        );
        if (clamped !== myPaddleYRef.current) {
          myPaddleYRef.current = clamped;
          if (modeRef.current === "online") {
            sendMessageRef.current({ type: "paddle", y: clamped });
          }
        }
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    // Animatsiya va fizika sikli
    let rafId = 0;
    let prevBallVX = localStateRef.current.ballVX;
    let leftSwing = 0;
    let rightSwing = 0;
    let prevLeftZ = 0;
    let prevRightZ = 0;
    const targetCamPos = new THREE.Vector3(0, 5.8, 7.6);
    const targetLookAt = new THREE.Vector3(0, 0.2, 0);
    const currentLookAt = new THREE.Vector3(0, 0.2, 0);

    const tick = () => {
      const isOnline = modeRef.current === "online";
      const mySide = playerRef.current;
      const isPlaying = activeRef.current;
      const preset = cameraPresetRef.current;

      if (isPlaying) {
        let delta = 0;
        if (preset === "player") {
          // O'yinchi kamerasida chap/o'ng (A/D yoki ←/→) ham, W/S/↑/↓ ham ishlaydi
          const sign = mySide === "right" && isOnline ? -1 : 1;
          if (
            keysRef.current["ArrowUp"] ||
            keysRef.current["KeyW"] ||
            keysRef.current["ArrowLeft"] ||
            keysRef.current["KeyA"]
          ) {
            delta -= PADDLE_SPEED * sign;
          }
          if (
            keysRef.current["ArrowDown"] ||
            keysRef.current["KeyS"] ||
            keysRef.current["ArrowRight"] ||
            keysRef.current["KeyD"]
          ) {
            delta += PADDLE_SPEED * sign;
          }
        } else {
          if (keysRef.current["ArrowUp"] || keysRef.current["KeyW"]) {
            delta -= PADDLE_SPEED;
          }
          if (keysRef.current["ArrowDown"] || keysRef.current["KeyS"]) {
            delta += PADDLE_SPEED;
          }
        }

        const nextPaddleY = clampPaddleY(myPaddleYRef.current + delta);
        if (nextPaddleY !== myPaddleYRef.current) {
          myPaddleYRef.current = nextPaddleY;
          if (isOnline) {
            sendMessageRef.current({ type: "paddle", y: nextPaddleY });
          }
        }
      }

      let currentState = localStateRef.current;

      if (isOnline && mySide === "right") {
        const base = remoteStateRef.current ?? currentState;
        currentState = {
          ...base,
          rightPaddleY: myPaddleYRef.current,
        };
        localStateRef.current = currentState;
      } else if (isPlaying) {
        const rightY =
          modeRef.current === "bot"
            ? updateBotPaddle(currentState)
            : opponentPaddleYRef.current;

        const updated = updateBall({
          ...currentState,
          leftPaddleY: myPaddleYRef.current,
          rightPaddleY: rightY,
        });
        localStateRef.current = updated;
        currentState = updated;

        if (isOnline) {
          sendMessageRef.current({ type: "state", state: updated });
        }
      }

      const prevReported = lastReportedRef.current;
      if (
        prevReported.left !== currentState.leftScore ||
        prevReported.right !== currentState.rightScore ||
        prevReported.winner !== currentState.winner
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

      // Zarba animatsiyasini aniqlash
      if (prevBallVX < 0 && currentState.ballVX > 0) {
        leftSwing = 1;
      } else if (prevBallVX > 0 && currentState.ballVX < 0) {
        rightSwing = 1;
      }
      prevBallVX = currentState.ballVX;

      leftSwing = Math.max(0, leftSwing - 0.08);
      rightSwing = Math.max(0, rightSwing - 0.08);

      // To'p pozitsiyasi va soyasi
      const bx = toWorldX(currentState.ballX + BALL_SIZE / 2);
      const bz = toWorldZ(currentState.ballY + BALL_SIZE / 2);
      const by = computeBallHeight(
        currentState.ballX + BALL_SIZE / 2,
        currentState.ballVX
      );
      ballMesh.position.set(bx, by, bz);

      const shadowScale = Math.max(0.55, 1.15 - by * 0.45);
      ballShadow.position.set(bx, 0.006, bz);
      ballShadow.scale.setScalar(shadowScale);
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.15,
        0.45 - by * 0.22
      );

      // Raketkalar pozitsiyasi va egilishi
      const leftZ = toWorldZ(currentState.leftPaddleY + PADDLE_HEIGHT / 2);
      const rightZ = toWorldZ(currentState.rightPaddleY + PADDLE_HEIGHT / 2);

      const leftVelZ = leftZ - prevLeftZ;
      const rightVelZ = rightZ - prevRightZ;
      prevLeftZ = leftZ;
      prevRightZ = rightZ;

      leftPaddleAnchor.position.set(leftX + leftSwing * 0.22, PADDLE_HIT_HEIGHT, leftZ);
      rightPaddleAnchor.position.set(
        rightX - rightSwing * 0.22,
        PADDLE_HIT_HEIGHT,
        rightZ
      );

      leftRacketSlot.rotation.z = -0.15 - leftSwing * 0.45;
      leftRacketSlot.rotation.x = THREE.MathUtils.clamp(-leftVelZ * 1.4, -0.35, 0.35);

      rightRacketSlot.rotation.z = 0.15 + rightSwing * 0.45;
      rightRacketSlot.rotation.x = THREE.MathUtils.clamp(
        -rightVelZ * 1.4,
        -0.35,
        0.35
      );

      // Kamera burchagini silliq moslashtirish
      if (preset === "player") {
        const sideSign = isOnline && mySide === "right" ? 1 : -1;
        targetCamPos.set(sideSign * 7.8, 3.6, bz * 0.22);
        targetLookAt.set(-sideSign * 1.2, 0.25, bz * 0.12);
      } else if (preset === "top") {
        targetCamPos.set(0, 9.8, 1.2);
        targetLookAt.set(0, 0, 0);
      } else {
        targetCamPos.set(0, 5.6, 7.6);
        targetLookAt.set(bx * 0.08, 0.2, 0);
      }

      camera.position.lerp(targetCamPos, 0.1);
      currentLookAt.lerp(targetLookAt, 0.12);
      camera.lookAt(currentLookAt);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      disposeObjectResources(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [remoteStateRef, opponentPaddleYRef]);

  return (
    <div className="game-container game-container-3d">
      <div ref={mountRef} className="game-canvas-3d" />
      <div className="game-info">
        <div>
          Siz:{" "}
          {mode === "bot"
            ? "Chap (Botga qarshi)"
            : player === "left"
              ? "Chap"
              : "O'ng"}
        </div>
        <div>Boshqaruv: Sichqoncha, A/D, W/S yoki ←/→/↑/↓</div>
        <div className="model-badge">
          {modelStatus === "ready"
            ? "🎾 3D GLB Raketka yuklandi"
            : modelStatus === "loading"
              ? "3D model yuklanmoqda..."
              : "3D zaxira raketka faol"}
        </div>
      </div>
    </div>
  );
};
