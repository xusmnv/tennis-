import { useEffect, useRef } from "react";
import { database } from "../firebase";
import { ref, onValue, push, set } from "firebase/database";
import type {
  GameState,
  PlayerSide,
  SoundEvent,
  SwipeShotData,
  SwingKind,
} from "../utils/gameHelpers";

// Google public STUN serverlar
const STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export type GameMessage =
  | { type: "playerInfo"; name: string; bestOf?: 1 | 3; boostEnabled?: boolean }
  | { type: "ready"; ready: boolean }
  | { type: "toss"; firstServer: PlayerSide }
  | {
      type: "serve";
      aimBias: number;
      kind: SwingKind;
      sideSpin: number;
      swipe?: SwipeShotData;
    }
  | {
      type: "swing";
      kind: SwingKind;
      sideSpin: number;
      swipe?: SwipeShotData;
    }
  | { type: "paddle"; x: number; z: number; tilt: number }
  | { type: "state"; state: GameState; events: SoundEvent[] }
  | { type: "pause"; paused: boolean; by: string }
  | { type: "restart" };

interface WebRTCConnectionProps {
  roomId: string;
  isInitiator: boolean;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onDataChannelMessage: (message: GameMessage) => void;
  onDataChannelOpen: () => void;
  onDataChannelClose: () => void;
  onRegisterSend: (sendFn: ((payload: GameMessage) => void) | null) => void;
  onError?: (message: string) => void;
}

export const WebRTCConnection = ({
  roomId,
  isInitiator,
  onConnectionStateChange,
  onDataChannelMessage,
  onDataChannelOpen,
  onDataChannelClose,
  onRegisterSend,
  onError,
}: WebRTCConnectionProps) => {
  const onConnectionStateChangeRef = useRef(onConnectionStateChange);
  const onDataChannelMessageRef = useRef(onDataChannelMessage);
  const onDataChannelOpenRef = useRef(onDataChannelOpen);
  const onDataChannelCloseRef = useRef(onDataChannelClose);
  const onRegisterSendRef = useRef(onRegisterSend);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onConnectionStateChangeRef.current = onConnectionStateChange;
    onDataChannelMessageRef.current = onDataChannelMessage;
    onDataChannelOpenRef.current = onDataChannelOpen;
    onDataChannelCloseRef.current = onDataChannelClose;
    onRegisterSendRef.current = onRegisterSend;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
    let dc: RTCDataChannel | null = null;
    let remoteDescSet = false;
    let offerHandled = false;
    let answerHandled = false;
    const pendingCandidates: RTCIceCandidateInit[] = [];
    const seenCandidateKeys = new Set<string>();

    const sendOverChannel = (payload: GameMessage) => {
      if (!dc || dc.readyState !== "open") return;
      if (
        payload.type === "state" &&
        payload.events.length === 0 &&
        dc.bufferedAmount > 32768
      ) {
        return;
      }
      dc.send(JSON.stringify(payload));
    };

    const flushCandidates = async () => {
      while (pendingCandidates.length > 0 && !cancelled) {
        const candidate = pendingCandidates.shift();
        if (!candidate) continue;
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          // Ignore stale ICE candidates during teardown
        }
      }
    };

    const wireDataChannel = (channel: RTCDataChannel) => {
      dc = channel;

      const handleOpen = () => {
        if (cancelled) return;
        onRegisterSendRef.current(sendOverChannel);
        onDataChannelOpenRef.current();
      };

      channel.onopen = handleOpen;
      channel.onclose = () => {
        if (cancelled) return;
        onRegisterSendRef.current(null);
        onDataChannelCloseRef.current();
      };
      channel.onmessage = (e) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(e.data) as GameMessage;
          onDataChannelMessageRef.current(parsed);
        } catch {
          // Ignore non-JSON payloads
        }
      };

      if (channel.readyState === "open") {
        handleOpen();
      }
    };

    pc.onicecandidate = (e) => {
      if (!e.candidate || cancelled) return;
      const candidatePath = isInitiator
        ? "initiatorCandidates"
        : "answererCandidates";
      push(
        ref(database, `signaling/${roomId}/${candidatePath}`),
        e.candidate.toJSON()
      ).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (!cancelled) {
        onConnectionStateChangeRef.current(pc.connectionState);
      }
    };

    const remoteIcePath = isInitiator
      ? "answererCandidates"
      : "initiatorCandidates";
    const remoteIceRef = ref(database, `signaling/${roomId}/${remoteIcePath}`);
    const unsubIce = onValue(remoteIceRef, (snapshot) => {
      snapshot.forEach((childSnap) => {
        const key = childSnap.key;
        const candidate = childSnap.val() as RTCIceCandidateInit | null;
        if (!key || !candidate || seenCandidateKeys.has(key)) return;
        seenCandidateKeys.add(key);

        if (remoteDescSet) {
          pc.addIceCandidate(candidate).catch(() => {});
        } else {
          pendingCandidates.push(candidate);
        }
      });
    });

    let unsubSignal: (() => void) | null = null;

    if (isInitiator) {
      const channel = pc.createDataChannel("game");
      wireDataChannel(channel);

      pc.createOffer()
        .then(async (offer) => {
          if (cancelled) return;
          await pc.setLocalDescription(offer);
          await set(ref(database, `signaling/${roomId}/offer`), {
            sdp: offer.sdp,
            type: offer.type,
            createdAt: Date.now(),
          });
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            onErrorRef.current?.(
              err instanceof Error ? err.message : "WebRTC offer xatoligi"
            );
          }
        });

      const answerRef = ref(database, `signaling/${roomId}/answer`);
      unsubSignal = onValue(answerRef, async (snapshot) => {
        const data = snapshot.val() as { sdp?: string } | null;
        if (!data?.sdp || answerHandled || cancelled) return;
        answerHandled = true;
        try {
          await pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
          remoteDescSet = true;
          await flushCandidates();
        } catch (err: unknown) {
          if (!cancelled) {
            onErrorRef.current?.(
              err instanceof Error ? err.message : "WebRTC answer xatoligi"
            );
          }
        }
      });
    } else {
      pc.ondatachannel = (event) => {
        wireDataChannel(event.channel);
      };

      const offerRef = ref(database, `signaling/${roomId}/offer`);
      unsubSignal = onValue(offerRef, async (snapshot) => {
        const data = snapshot.val() as { sdp?: string } | null;
        if (!data?.sdp || offerHandled || cancelled) return;
        offerHandled = true;
        try {
          await pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
          remoteDescSet = true;
          await flushCandidates();

          const answer = await pc.createAnswer();
          if (cancelled) return;
          await pc.setLocalDescription(answer);
          await set(ref(database, `signaling/${roomId}/answer`), {
            sdp: answer.sdp,
            type: answer.type,
            createdAt: Date.now(),
          });
        } catch (err: unknown) {
          if (!cancelled) {
            onErrorRef.current?.(
              err instanceof Error ? err.message : "WebRTC ulanish xatoligi"
            );
          }
        }
      });
    }

    return () => {
      cancelled = true;
      unsubIce();
      unsubSignal?.();
      onRegisterSendRef.current(null);
      dc?.close();
      pc.close();
    };
  }, [roomId, isInitiator]);

  return null;
};

export default WebRTCConnection;
