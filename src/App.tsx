import React, { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { GamePage } from "./pages/GamePage";
import { getRoute, navigate, onRouteChange } from "./router";

const routes: Record<string, React.ComponentType> = {
  "/": LoginPage,
  "/login": LoginPage,
  "/register": RegisterPage,
  "/game": GamePage,
};

export const App = () => {
  const [route, setRoute] = useState(getRoute());

  useEffect(() => {
    const unsub = onRouteChange((newRoute) => {
      setRoute(newRoute);
    });
    return unsub;
  }, []);

  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Iltimos kuting...</p>
      </div>
    );
  }

  const Page = routes[route] || LoginPage;

  return (
    <AuthProvider>
      <div className="app">
        <Page />
      </div>
    </AuthProvider>
  );
};

export default App;
