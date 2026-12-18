import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Homepage } from "../features/homepage/homepage";
import "./shell.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing application root.");
}

const app = createRoot(root);

app.render(<StrictMode><Homepage /></StrictMode>);
