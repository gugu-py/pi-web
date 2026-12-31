import type { ToolPreset } from "./tool-presets";

export type InterfaceChoice = "default" | "everyday";

export function parseInterfaceChoice(value: string | null): InterfaceChoice {
  return value === "default" ? "default" : "everyday";
}

// These are menu choices, not defaults. Never coerce a session to one of them.
export const EVERYDAY_PRESETS = ["read-only", "full"] as const satisfies readonly ToolPreset[];

export const EVERYDAY_PRESET_LABELS = {
  "read-only": "everyday.read",
  full: "everyday.work",
  configured: "chat.configuredTools",
  none: "chat.chatOnly",
  default: "i18n.default",
} as const satisfies Record<ToolPreset, string>;
