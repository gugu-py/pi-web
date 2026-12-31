# Everyday interface (fork)

Settings → General → Interface switches between Everyday (the fork default) and Default (upstream). The choice is local to the browser, independent of Appearance. Switching must not recreate the chat, change project settings, or select tools.

## Integration points

- `hooks/useEveryday.ts` uses the upstream stored-choice helper. `components/AppShell.tsx` subscribes once and provides a boolean context and `data-interface` on the shell. `app/layout.tsx` imports `app/everyday.css` after the upstream styles. All themes keep their own palette. The theme accent marks state, not every control: the current project's folder, the selected session's 10% accent tint over `--bg-panel` with a 3px rail, the Read preset, and the composer's focus ring (`.everyday-composer` sets the composer variables in `components/ChatInput.tsx`). New project is a quiet 10% accent tint over `--bg-panel` (16% on hover) with `--text-muted` at rest and `--text` on hover, not a filled accent button. Other controls use theme text and surface pairs at rest and the accent on hover or keyboard focus. Keep status, permissions, code and conversation colors intact; selected-row text stays AA on every theme (checked in `app/status-color-contrast.test.mjs`).
- `components/SettingsPanel.tsx` mounts `components/everyday/EverydaySettings.tsx`. New labels live under `everyday.*` in the usual locale files.
- `components/everyday/AdvancedMenu.tsx` uses the upstream `SidebarMenu` and calls the shell's existing title, panel, and system-info actions. The trigger doubles as the focus-return target. History, branches, the terminal and the file panel also open here. The compact usage button keeps the full numbers in its tooltip and panel. Never load system info just to open the menu or Debug.
- `components/SessionSidebar.tsx` selects the project view without writing the upstream Recent preference. Only the stacked Files fold has a distinct storage key. New project opens the OS folder dialog on the server's machine when the Everyday page reaches it on loopback (`POST /api/everyday/folder-picker`, `lib/everyday-folder-picker.ts`); a remote/LAN browser, an SSH-launched server, a platform without the dialog or a launch error falls back to the existing directory picker. The chosen folder still goes through `/api/cwd/validate`, then starts a fresh session. Default keeps the web picker only. The project-level plus stays visible, and Ctrl+Alt+N still targets the current workspace. `components/SessionTree.tsx` decorates mounted project headers, including the drag ghost. Do not change virtual row heights in CSS.
- `components/ChatInput.tsx` filters the existing dropdown using `lib/everyday.ts`. Read → `read-only`; Work · Full access → `full`. These are coding-tool presets, not a sandbox. Other current presets retain their own labels. `components/ChatWindow.tsx` passes Work as the fallback for a new main chat. `hooks/useAgentSession.ts` captures it at mount; `lib/tool-preset-preference.ts` gives remembered project choices precedence. Never apply this fallback when restoring a session.

## After an upstream merge

Run `node_modules/.bin/tsc --noEmit`, `npm run lint`, and `npm test`. For the fork-specific checks alone: `node --experimental-strip-types --test components/everyday/everyday.test.mjs`.

The upstream e2e suite covers the Default interface, while the fork defaults to Everyday: `e2e/run.mjs` pins every Playwright context to `pi-web:interface=default`. Keep that pin when updating e2e checks.

1. Switch interfaces with a draft and an open session. Check the draft, scroll position, actual preset, Recent view, and each Files fold after switching back.
2. Compare the upstream toolbar and composer for new controls. Check usage, active-agent badges, trust warnings, Stop, and Escape/focus return on desktop and a 320px phone.
3. Verify new and resumed chats on configured, Chat only, Read and Work. Check the preset definitions and extension policy upstream before changing the two labels.
4. Check Light, Dark, high contrast and a long-label locale. Keep the color theme, font size and content width independent of the interface.
