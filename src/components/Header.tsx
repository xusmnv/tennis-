import { useAuth } from "../context/useAuth";
import { navigate } from "../router";

export const Header = () => {
  const { user, logout } = useAuth();

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <header className="header">
      <div className="container">
        <h1>🏓 Stol Tennis</h1>
        <div className="user-info">
          <span>Salom, {user.email}</span>
          <button onClick={handleLogout} className="btn-logout">
            Chiqish
          </button>
        </div>
      </div>
    </header>
  );
};
