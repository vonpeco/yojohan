import React from "react";
import ReactDOM from "react-dom/client";
import App, { hasLocalWorkspace } from "./App";
import PublicEntry from "./PublicEntry";
import {isLoginPath,routeInfo} from "./sectionRoutes.mjs";
import {GoogleAccountProvider} from "./GoogleAccount";
import MigrationInventory from "./MigrationInventory";
import "./styles.css";

const appPath = window.location.pathname.startsWith(import.meta.env.BASE_URL) ? "/" + window.location.pathname.slice(import.meta.env.BASE_URL.length) : window.location.pathname;
const isCustomDomain = window.location.origin === "https://yojohan.net";
const isPublicHost = isCustomDomain || window.location.hostname.endsWith(".vercel.app");
const isPublicRoute = ((import.meta.env.BASE_URL !== "/" || isPublicHost) && appPath === "/") || routeInfo(window.location.pathname,import.meta.env.BASE_URL).publicRoute;
// Explicit isolated owner route. Do not mount App (which can auto-sync) on this screen.
const isInventoryRoute = window.location.origin === "https://vonpeco.github.io" && window.location.pathname === "/yojohan/" && new URLSearchParams(window.location.search).get("backup-inventory") === "1";
ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><GoogleAccountProvider>{isInventoryRoute ? <MigrationInventory hasWorkspace={hasLocalWorkspace()} /> : (isLoginPath(window.location.pathname,import.meta.env.BASE_URL) || isPublicRoute && (isPublicHost || !hasLocalWorkspace())) ? <PublicEntry /> : <App publicView={isPublicRoute} />}</GoogleAccountProvider></React.StrictMode>);

if (!isInventoryRoute && import.meta.env.PROD && "serviceWorker" in navigator && ["vonpeco.github.io", "127.0.0.1", "localhost"].includes(window.location.hostname)) {
  window.addEventListener("load", () => {
    const workerPath = import.meta.env.BASE_URL + "sw.js";
    navigator.serviceWorker.register(workerPath).catch(error => {
      console.error("No se pudo activar el modo sin conexión:", error);
    });
  });
}
