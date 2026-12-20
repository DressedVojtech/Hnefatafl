import { EmailActionOverlays } from "./components/EmailActionOverlays";
import React from "react";
import ReactDOM from "react-dom/client";
import "./style.css";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <EmailActionOverlays enableReset={true} />
  </React.StrictMode>
);
