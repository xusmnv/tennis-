let currentRoute =
  typeof window !== "undefined" ? window.location.pathname || "/" : "/";
const listeners: Array<(route: string) => void> = [];

export const navigate = (route: string) => {
  if (route === currentRoute) return;
  currentRoute = route;
  history.pushState(null, "", route);
  listeners.forEach((cb) => cb(route));
};

export const getRoute = () => currentRoute;

export const onRouteChange = (cb: (route: string) => void) => {
  listeners.push(cb);
  return () => {
    const idx = listeners.indexOf(cb);
    if (idx >= 0) listeners.splice(idx, 1);
  };
};

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    currentRoute = window.location.pathname || "/";
    listeners.forEach((cb) => cb(currentRoute));
  });
}
