import { useAuth } from "../context/AuthContext";

export const Header = () => {
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <header className="header">
      <div className="container">
        <h1>🏓 Stol Tennis</h1>
        <div className="user-info">
          <span>Salom, {user.email}</span>
          <button onClick={logout} className="btn-logout">
            Chiqish
          </button>
        </div>
      </div>
    </header>
  );
};