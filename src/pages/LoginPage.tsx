import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { navigate } from "../router"; // kiritamiz, keyin App.tsx da-router sozlaymiz

export const LoginPage = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      navigate("/game");
    } catch (err: any) {
      setError(err.message || "Kirishda xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h2>Kirish</h2>
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Parol</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? "Iltimos kuting..." : "Kirish"}
          </button>
        </form>
        <p className="switch">
          Hali akkauntingiz yo'qmi?{" "}
          <a href="#" onClick={(e) => { e.preventDefault(); navigate("/register"); }}>
            Ro'yxatdan o'tish
          </a>
        </p>
      </div>
    </div>
  );
};