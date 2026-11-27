import { useState, type FormEvent } from "react";
import { useAuth } from "../context/useAuth";
import { navigate } from "../router";

const getRegisterErrorMessage = (err: unknown, fallback: string) => {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code: unknown }).code);
    if (code === "auth/email-already-in-use") {
      return "Bu email allaqachon ro'yxatdan o'tgan";
    }
    if (code === "auth/weak-password") {
      return "Parol kamida 6 ta belgidan iborat bo'lishi kerak";
    }
    if (code === "auth/invalid-email") {
      return "Email formati noto'g'ri";
    }
  }
  return err instanceof Error ? err.message : fallback;
};

export const RegisterPage = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register(email.trim(), password);
      navigate("/game");
    } catch (err: unknown) {
      setError(getRegisterErrorMessage(err, "Ro'yxatdan o'tishda xatolik yuz berdi"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h2>🏓 Ro'yxatdan o'tish</h2>
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="register-email">Email</label>
            <input
              id="register-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="register-password">Parol</label>
            <input
              id="register-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? "Iltimos kuting..." : "Ro'yxatdan o'tish"}
          </button>
        </form>
        <p className="switch">
          Akkauntingiz bormi?{" "}
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              navigate("/login");
            }}
          >
            Kirish
          </a>
        </p>
      </div>
    </div>
  );
};
