import { createContext, useContext } from "react";
import { parseInterfaceChoice } from "@/lib/everyday";
import { createStoredChoice } from "./useStoredChoice";

// Subscribe once in AppShell. Standalone components keep their upstream presentation.
export const interfaceChoice = createStoredChoice("pi-web:interface", parseInterfaceChoice, "everyday");
export const EverydayContext = createContext(false);
export function useEveryday() {
  return useContext(EverydayContext);
}

// The stacked Files section remembers its fold independently of the original UI.
export const everydayFiles = createStoredChoice(
  "pi-web:everyday-files",
  (value) => value === "open" ? "open" : "folded",
  "folded",
);
