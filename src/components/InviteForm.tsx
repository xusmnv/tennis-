import { useState, type FormEvent } from "react";
import { database } from "../firebase";
import { ref, push, set, get } from "firebase/database";
import { useAuth } from "../context/useAuth";

interface InviteFormProps {
  onInviteSent: (roomId: string, inviteeEmail: string) => void;
}

export const InviteForm = ({ onInviteSent }: InviteFormProps) => {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);

  const sendInvite = async (e: FormEvent) => {
    e.preventDefault();
    const targetEmail = email.trim().toLowerCase();
    if (!user || !targetEmail) return;

    setLoading(true);
    setStatus("");
    setIsError(false);

    try {
      const usersRef = ref(database, "users");
      const snapshot = await get(usersRef);
      let inviteeId: string | null = null;
      let inviteeEmail = "";

      snapshot.forEach((childSnap) => {
        const data = childSnap.val();
        if (
          data &&
          typeof data.email === "string" &&
          data.email.toLowerCase() === targetEmail
        ) {
          inviteeId = childSnap.key;
          inviteeEmail = data.email;
        }
      });

      if (!inviteeId) {
        setIsError(true);
        setStatus("Bu email bilan ro'yxatdan o'tgan foydalanuvchi topilmadi");
        return;
      }

      if (inviteeId === user.uid) {
        setIsError(true);
        setStatus("O'zingizga taklif yubora olmaysiz");
        return;
      }

      const roomId = `room_${user.uid}_${inviteeId}_${Date.now()}`;
      const inviteRef = push(ref(database, `invites/${inviteeId}`));
      await set(inviteRef, {
        from: user.uid,
        fromEmail: user.email,
        to: inviteeId,
        roomId,
        status: "pending",
        createdAt: Date.now(),
      });

      setStatus(`${inviteeEmail} ga taklif yuborildi!`);
      setEmail("");
      onInviteSent(roomId, inviteeEmail);
    } catch (err: unknown) {
      setIsError(true);
      setStatus(err instanceof Error ? err.message : "Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="invite-card">
      <h3>Do'stni taklif qiling</h3>
      <form onSubmit={sendInvite}>
        <div className="form-group">
          <label htmlFor="invite-email">Do'stingizning emaili</label>
          <input
            id="invite-email"
            type="email"
            required
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <button type="submit" disabled={loading} className="btn-primary">
          {loading ? "Yuborilmoqda..." : "Taklif yuborish"}
        </button>
      </form>
      {status && (
        <div className={isError ? "error status-msg" : "status status-msg"}>
          {status}
        </div>
      )}
    </div>
  );
};
