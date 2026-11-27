import { useEffect, useState, type ComponentType } from "react";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { GamePage } from "./pages/GamePage";
import { getRoute, navigate, onRouteChange } from "./router";

const routes: Record<string, ComponentType> = {
  "/": LoginPage,
  "/login": LoginPage,
  "/register": RegisterPage,
  "/game": GamePage,
};

const AppRoutes = () => {
  const [route, setRoute] = useState(getRoute());
  const { user, loading } = useAuth();

  useEffect(() => {
    return onRouteChange((newRoute) => {
      setRoute(newRoute);
    });
  }, []);

  useEffect(() => {
    if (loading) return;
    if (user && (route === "/" || route === "/login" || route === "/register")) {
      navigate("/game");
    } else if (!user && route === "/game") {
      navigate("/login");
    }
  }, [user, loading, route]);

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Iltimos kuting...</p>
      </div>
    );
  }

  const Page = routes[route] || (user ? GamePage : LoginPage);

  return (
    <div className="app">
      <Page />
    </div>
  );
};

export const App = () => {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
};

export default App;
