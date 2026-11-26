import { useState } from "react";
import { database } from "../firebase";
import { ref, push, onValue, remove, get, child } from "firebase/database";
import { useAuth } from "../context/AuthContext";
import { navigate } from "../router";

export const InviteForm = () => {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const sendInvite = async () => {
    if (!user || !email) return;
    setLoading(true);
    setStatus("");

    try {
      // Doshni email bo'yicha qidiramiz (foydalanuvchilar ro'yxatida)
      const usersRef = ref(database, "users");
      const snapshot = await get(usersRef);
      let inviteeId = null;
      let inviteeEmail = "";

      snapshot.forEach((childSnap) => {
        const data = childSnap.val();
        if (data && data.email === email) {
          inviteeId = childSnap.key;
          inviteeEmail = data.email;
        }
      });

      if (!inviteeId) {
        setStatus("Bu email bilan foydalanuvchi topilmadi");
        setLoading(false);
        return;
      }

      if (inviteeId === user.uid) {
        setStatus("O'zingizga taklif yubora olmaysiz");
        setLoading(false);
        return;
      }

      const roomId = `room_${user.uid}_${inviteeId}`;
      const inviteRef = push(ref(database, `invites/${inviteeId}`));
      await inviteRef.set({
        from: user.uid,
        fromEmail: user.email,
        to: inviteeId,
        roomId,
        status: "pending",
        createdAt: Date.now(),
      });

      setStatus("Taklif yuborildi!");
      setEmail("");
    } catch (err: any) {
      setStatus(err.message || "Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="invite-card">
      <h3>Doshni taklif qiling</h3>
      <div className="form-group">
        <label>Doshning emaili</label>
        <input
          type="email"
          placeholder="email@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <button onClick={sendInvite} disabled={loading} className="btn-primary">
        {loading ? "Yuborilmoqda..." : "Taklif yuborish"}
      </button>
      {status && <div className="status">{status}</div>}
    </div>
  );
};