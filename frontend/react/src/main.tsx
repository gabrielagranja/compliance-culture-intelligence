import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./Portfolio";
import "./styles.css";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
