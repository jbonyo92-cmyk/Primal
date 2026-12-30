import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PrimalApp } from "@/components/primal/app";
import "./entry.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing root");

createRoot(root).render(
  <StrictMode>
    <PrimalApp />
  </StrictMode>,
);
