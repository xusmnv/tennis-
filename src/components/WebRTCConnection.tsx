import { useEffect, useState, useRef, useCallback } from "react";
import { database } from "../firebase";
import {
  ref,
  onValue,
  push,
  set,
  remove,
  off,
  get,
  child,
} from "firebase/database";
import { useAuth } from "../context/AuthContext";

// Google public STUN serverlar
const STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

interface WebRTCConnectionProps {
  roomId: string;
  isInitiator: boolean;
  onRemoteOffer: (sdp: string) => void;
  onRemoteAnswer: (sdp: string) => void;
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onDataChannelMessage: (message: any) => void;
  onDataChannelOpen: () => void;
  sendMessage: (payload: any) => void;
}

export const WebRTCConnection: React.FC<WebRTCConnectionProps> = ({
  roomId,
  isInitiator,
  onRemoteOffer,
  onRemoteAnswer,
  onIceCandidate,
  onConnectionStateChange,
  onDataChannelMessage,
  onDataChannelOpen,
  sendMessage,
}) => {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const [localSdp, setLocalSdp] = useState<string | null>(null);

  const signalingRef = ref(database, `signaling/${roomId}`);

  useEffect(() => {
    const configuration = { iceServers: STUN_SERVERS };
    const pc = new RTCPeerConnection(configuration);
    pcRef.current = pc;

    // Ma'lumotlar kanali
    const dc = pc.createDataChannel("game");
    dcRef.current = dc;

    dc.onopen = () => onDataChannelOpen();
    dc.onmessage = (e) => {
      try {
        onDataChannelMessage(JSON.parse(e.data));
      } catch {
        onDataChannelMessage(e.data);
      }
    };

    // ICE nomzollarni yuborish
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        onIceCandidate(e.candidate);
      }
    };

    pc.onconnectionstatechange = () => {
      onConnectionStateChange(pc.connectionState);
    };

    if (isInitiator) {
      // Offer yaratish
      pc.createOffer().then(async (offer) => {
        await pc.setLocalDescription(offer);
        setLocalSdp(offer.sdp!);
        // Firebase ga offer saqlash
        const offerRef = push(ref(database, `signaling/${roomId}/offers`));
        await set(offerRef, {
          sdp: offer.sdp,
          type: offer.type,
          from: "initiator",
          createdAt: Date.now(),
        });
      });
    }

    // Signaling dinlash
    const offersRef = ref(database, `signaling/${roomId}/offers`);
    const answersRef = ref(database, `signaling/${roomId}/answers`);
    const iceRef = ref(database, `signaling/${roomId}/ice`);

    const unsubscribeOffers = onValue(offersRef, (snapshot) => {
      snapshot.forEach((childSnap) => {
        const data = childSnap.val();
        if (data && data.from !== "initiator" && data.sdp) {
          onRemoteOffer(data.sdp);
        }
      });
    });

    const unsubscribeAnswers = onValue(answersRef, (snapshot) => {
      snapshot.forEach((childSnap) => {
        const data = childSnap.val();
        if (data && data.sdp) {
          onRemoteAnswer(data.sdp);
        }
      });
    });

    const unsubscribeIce = onValue(iceRef, (snapshot) => {
      snapshot.forEach((childSnap) => {
        const data = childSnap.val();
        if (data && data.candidate) {
          onIceCandidate(data.candidate);
        }
      });
    });

    return () => {
      unsubscribeOffers();
      unsubscribeAnswers();
      unsubscribeIce();
      dc.close();
      pc.close();
    };
  }, [roomId, isInitiator]);

  const handleRemoteSdp = useCallback(
    async (sdp: string, type: "offer" | "answer") => {
      const pc = pcRef.current;
      if (!pc) return;

      if (type === "offer") {
        await pc.setRemoteDescription({ type: "offer", sdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const answerRef = push(ref(database, `signaling/${roomId}/answers`));
        await set(answerRef, {
          sdp: answer.sdp,
          type: answer.type,
          from: "answerer",
          createdAt: Date.now(),
        });
      } else if (type === "answer") {
        await pc.setRemoteDescription({ type: "answer", sdp });
      }
    },
    [roomId]
  );

  const addIceCandidate = useCallback(
    async (candidate: RTCIceCandidateInit) => {
      const pc = pcRef.current;
      if (pc) {
        await pc.addIceCandidate(candidate);
      }
    },
    []
  );

  const sendGameMessage = useCallback(
    (data: any) => {
      if (dcRef.current && dcRef.current.readyState === "open") {
        dcRef.current.send(JSON.stringify(data));
      }
    },
    []
  );

  return null; // Bu komponent faqat logikani bajaradi, UI-ruxsat bermaydi
};

export default WebRTCConnection;