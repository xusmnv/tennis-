import { useState, type FormEvent } from "react";
import { useAuth } from "../context/useAuth";
import { navigate } from "../router";

const getAuthErrorMessage = (err: unknown, fallback: string) => {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code: unknown }).code);
    if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
      return "Email yoki parol noto'g'ri";
    }
    if (code === "auth/user-not-found") {
      return "Bunday foydalanuvchi topilmadi";
    }
    if (code === "auth/too-many-requests") {
      return "Juda ko'p urinish. Biroz kutib qayta urining";
    }
  }
  return err instanceof Error ? err.message : fallback;
};

export const LoginPage = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate("/game");
    } catch (err: unknown) {
      setError(getAuthErrorMessage(err, "Kirishda xatolik yuz berdi"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h2>🏓 Stol Tennis — Kirish</h2>
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="login-password">Parol</label>
            <input
              id="login-password"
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
          <a
            href="/register"
            onClick={(e) => {
              e.preventDefault();
              navigate("/register");
            }}
          >
            Ro'yxatdan o'tish
          </a>
        </p>
      </div>
    </div>
  );
};
