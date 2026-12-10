import "@fontsource-variable/inter";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
// Apply the saved accent / wallpaper before the first paint.
import "./store/appearance";
import "./store/theme";
import { registerServiceWorker } from "./lib/push";

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
    <BrowserRouter>
      <App />
    </BrowserRouter>
);
