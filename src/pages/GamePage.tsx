import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import {
  database,
  ref,
  onValue,
  remove,
  set,
  off,
} from "firebase/database";
import { navigate } from "../router";
import { Header } from "../components/Header";
import { InviteForm } from "../components/InviteForm";
import { WebRTCConnection } from "../components/WebRTCConnection";
import { TableTennis } from "../components/TableTennis";
import { initialGameState, GameState } from "../utils/gameHelpers";

export const GamePage = () => {
  const { user, logout } = useAuth();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isInitiator, setIsInitiator] = useState(false);
  const [connected, setConnected] = useState(false);
  const [opponentReady, setOpponentReady] = useState(false);
  const [myReady, setMyReady] = useState(false);
  const [invites, setInvites] = useState<Array<any>>([]);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [player, setPlayer] = useState<"left" | "right">("left");
  const [scores, setScores] = useState({ left: 0, right: 0 });
  const [myPaddleY, setMyPaddleY] = useState(200);
  const [opponentPaddleY, setOpponentPaddleY] = useState(200);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!user) return;
    const userRef = ref(database, `users/${user.uid}`);
    set(userRef, {
      email: user.email,
      uid: user.uid,
      updatedAt: Date.now(),
    });
  }, [user, database]);

  useEffect(() => {
    if (!user) return;
    const invitesRef = ref(database, `invites/${user.uid}`);
    const sub = onValue(invitesRef, (snapshot) => {
      const list: Array<any> = [];
      snapshot.forEach((child) => {
        list.push({ id: child.key, ...child.val() });
      });
      setInvites(list);
    });
    return () => off(invitesRef);
  }, [user, database]);

  const acceptInvite = async (invite: any) => {
    setRoomId(invite.roomId);
    setIsInitiator(false);
    setPlayer("right");
    setStatus("Taklif qabul qilindi, ulanish kutilmoqda...");
    remove(ref(database, `invites/${user!.uid}/${invite.id}`));
  };

  const rejectInvite = (invite: any) => {
    remove(ref(database, `invites/${user!.uid}/${invite.id}`));
  };

  const startGame = useCallback(() => {
    if (!user) return;
    const id = `room_${user.uid}_${Date.now()}`;
    setRoomId(id);
    setIsInitiator(true);
    setPlayer("left");
    setStatus("O'yin xonasi yaratildi, dosh kutilmoqda...");
  }, [user]);

  const handleReady = () => {
    setMyReady(true);
    if (gameState) {
      setGameState({ ...gameState, opponentReady: true });
    }
  };

  const sendGameMessage = useCallback((data: any) => {
    // WebRTC data channel orqali yuboriladi
  }, []);

  if (!user) {
    navigate("/login");
    return null;
  return (
    <div className="game-page">
      <Header />
      <div className="game-header">
        <h2>🏓 Stol Tennis</h2>
        <div className="user-badge">
          {user.email} • {player === "left" ? "Chap" : "O'ng"}
        </div>
        <button onClick={() => { logout(); navigate("/login"); }}>
          Chiqish
        </button>
      </div>

      {roomId ? (
        <div className="game-wrap">
          <div className="room-info">
            <strong>Xona ID:</strong> {roomId}
            <span className={connected ? "connected" : "disconnected"}>
              {connected ? "✓ Ulandi" : "○ Ulanmoqda..."}
            </span>
          </div>

          <div className="game-controls">
            <button onClick={handleReady} disabled={myReady} className="btn-ready">
              {myReady ? "Tayyor" : "Tayyor bo'lish"}
            </button>
            {status && <span className="game-status">{status}</span>}
          </div>

          {myReady && opponentReady && gameState ? (
            <TableTennis
              player={player}
              opponentReady={opponentReady}
              setMyPaddleY={setMyPaddleY}
              myPaddleY={myPaddleY}
              opponentPaddleY={opponentPaddleY}
              setGameState={setGameState}
              gameState={gameState}
              sendMessage={sendGameMessage}
              onScore={(scorer) => {
                setScores((prev) => {
                  const next = { ...prev };
                  if (scorer === "left") next.left += 1;
                  else next.right += 1;
                  return next;
                });
              }}
            />
          ) : !myReady ? (
            <div className="waiting-ready">
              Iltimos, "Tayyor bo'lish" tugmasini bosing.
            </div>
          ) : (
            <div className="waiting-ready">
              Doshning tayyor bo'lishini kuting...
            </div>
          }

          <div className="scores">
            <div>
              <strong>Chap:</strong> {scores.left}
            </div>
            <div>
              <strong>O'ng:</strong> {scores.right}
            </div>
          </div>
        </div>
      ) : (
        <div className="lobby">
          <InviteForm />
          <div className="invites-list">
            <h3>Kutilayotgan takliflar</h3>
            {invites.length === 0 ? (
              <p>Takliflar yo'q</p>
            ) : (
              <ul>
                {invites.map((inv) => (
                  <li key={inv.id}>
                    {inv.fromEmail} sizga taklif yubordi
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
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="start-section">
            <h3>Yangi o'yinni boshlash</h3>
            <button onClick={startGame} className="btn-primary">
              O'yin xonasini yaratish
            </button>
            <p>
              Doshning emaili orqali ulanishingiz mumkin yoki xona ID'ni
              ulashing.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

GamePage.defaultProps = {
  opponentReady: false,
};
  }