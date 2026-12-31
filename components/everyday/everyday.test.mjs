import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const { createElement: h } = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { EverydayContext } = await jiti.import("@/hooks/useEveryday");
const { EVERYDAY_PRESETS, parseInterfaceChoice } = await jiti.import("@/lib/everyday");
const { getToolNamesForPreset } = await jiti.import("@/lib/tool-presets");
const { getPreferredToolPreset, setPreferredToolPreset } = await jiti.import("@/lib/tool-preset-preference");
const { SessionSidebar } = await jiti.import("../SessionSidebar.tsx");
const { SessionTree } = await jiti.import("../SessionTree.tsx");
const { ChatInput } = await jiti.import("../ChatInput.tsx");
const { EverydaySettings } = await jiti.import("./EverydaySettings.tsx");
const { AdvancedMenu } = await jiti.import("./AdvancedMenu.tsx");

function render(component, props, everyday = true) {
  return renderToStaticMarkup(h(I18nProvider, null,
    h(EverydayContext.Provider, { value: everyday }, h(component, props))));
}

test("the fork defaults to Everyday and keeps an explicit Default choice", () => {
  assert.equal(parseInterfaceChoice(null), "everyday");
  assert.equal(parseInterfaceChoice("default"), "default");
  for (const enabled of [true, false]) {
    const html = render(EverydaySettings, {}, enabled);
    const checked = html.match(/<input[^>]*checked=""[^>]*>/g);
    assert.equal(checked.length, 1);
    assert.ok(checked[0].includes(`value="${enabled ? "everyday" : "default"}"`));
  }
});

test("only Everyday starts folded, with a project-only sidebar", () => {
  const props = { selectedSessionId: null, onSelectSession() {} };
  const html = render(SessionSidebar, props);
  assert.match(html, /class="everyday-new-project" aria-haspopup="dialog"[^>]*>.*New project<\/span>/);
  assert.doesNotMatch(html, /sidebar-new-button/);
  assert.doesNotMatch(html, /sidebar-list-mode-toggle/);
  assert.match(html, /sidebar-files-section-toggle"[^>]*aria-expanded="false"/);
  const upstream = render(SessionSidebar, props, false);
  assert.match(upstream, /sidebar-list-mode-toggle/);
  assert.match(upstream, /sidebar-new-button/);
  assert.doesNotMatch(upstream, /everyday-new-project/);
  assert.match(upstream, /sidebar-files-section-toggle"[^>]*aria-expanded="true"/);
});

test("each project keeps its own new-session control and inherits the active theme", () => {
  const rows = ["Travel", "Home"].map((name, index) => ({ kind: "group", key: `group:${name}`, expanded: !!index,
    project: { key: name, root: `/work/${name}`, name }, running: 0, awaiting: 0, unread: 0 }));
  for (const layout of ["desktop", "mobile"]) {
    const html = render(SessionTree, { layout, rows });
    assert.equal(html.match(/class="everyday-folder">/g)?.length, 2);
    for (const { project } of rows) assert.ok(html.includes(`aria-label="New session in ${project.name}"`));
  }
  const css = readFileSync(new URL("../../app/everyday.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b|\[data-theme=|--(?:accent|bg|text):/i);
  // New project is a quiet tint, not a filled accent button; the same 10% tint
  // Everyday's selected row uses stays AA for muted text in every theme.
  assert.match(css, /\.everyday-new-project \{[^}]*background: color-mix\(in srgb, var\(--accent\) 10%, var\(--bg-panel\)\);/);
  const hover = /\.everyday-new-project:is\(:hover, :active\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(hover, /background-color: color-mix\(in srgb, var\(--accent\) 16%, var\(--bg-panel\)\);/);
  assert.match(hover, /color: var\(--text\);/);
});

test("the only choices map directly to the upstream Read and Full coding tools", () => {
  assert.deepEqual(EVERYDAY_PRESETS, ["read-only", "full"]);
  assert.deepEqual(getToolNamesForPreset(EVERYDAY_PRESETS[0]).sort(), ["find", "grep", "ls", "read"]);
  for (const name of ["bash", "write", "edit"]) assert.ok(getToolNamesForPreset(EVERYDAY_PRESETS[1]).includes(name));
});

test("Work is a new-chat fallback, not an override of an explicit project choice", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(getPreferredToolPreset("p", storage, "full"), "full");
  assert.equal(getPreferredToolPreset("p", storage), "configured");
  for (const preset of ["read-only", "configured", "none"]) {
    setPreferredToolPreset("p", preset, storage);
    assert.equal(getPreferredToolPreset("p", storage, "full"), preset);
  }
});

test("the composer reports the current preset even when not selectable, without changing it", () => {
  const labels = { configured: "From Settings", none: "Chat only", default: "Default", "read-only": "Read", full: "Work · Full access" };
  for (const [toolPreset, label] of Object.entries(labels)) {
    const html = render(ChatInput, { onSend() {}, onAbort() {}, isStreaming: false, toolPreset,
      onThinkingLevelChange() {}, onCompact() {}, onToolPresetChange: assert.fail });
    assert.ok(html.includes(`title="Change tool preset: ${label}"`), toolPreset);
    assert.match(html, /placeholder="[^"]*\/ for commands, @ for files"/);
    assert.match(html, /class="everyday-thinking"/);
    assert.match(html, /class="everyday-more"/);
    assert.doesNotMatch(html, /title="Compact context"/);
  }
});

test("the advanced trigger identifies the active panel for keyboard focus return", () => {
  const props = { agents: { label: "Agents", disabled: false }, buttonRef: { current: null } };
  for (const active of ["debug", "agents", "system", "tools", "branches"]) {
    assert.ok(render(AdvancedMenu, { ...props, active }).includes(`data-top-panel-button="${active}"`));
  }
  for (const active of [null, "session"]) {
    assert.doesNotMatch(render(AdvancedMenu, { ...props, active }), /data-top-panel-button/);
  }
});

test("the Everyday sidebar recedes while the mouse is over the chat", () => {
  const css = readFileSync(new URL("../../app/everyday.css", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../AppShell.tsx", import.meta.url), "utf8");
  const sidebar = readFileSync(new URL("../SessionSidebar.tsx", import.meta.url), "utf8");
  // Scoped to Everyday and to a fine pointer on a desktop; the default interface is untouched.
  assert.match(css, /\[data-interface="everyday"\]\[data-chat-pointer\] \.sidebar-container/);
  assert.match(css, /\(min-width: 641px\) and \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /:not\(\.sidebar-resizing\):not\(:has\([^)]*focus-visible[^)]*data-sidebar-interacting/);
  // Leaving the chat restores at once: only entering animates, and not under reduced motion.
  assert.match(css, /\(prefers-reduced-motion: no-preference\)\s*\{\s*\[data-interface="everyday"\]\[data-chat-pointer\]/);
  assert.match(css, /@keyframes everyday-sidebar-recede \{\s*from \{ filter: grayscale\(0\); opacity: 1; \}\s*\}/);
  // The pointer state is an attribute on the shell, set for a mouse only and never React state.
  assert.match(shell, /pointerType !== "mouse"/);
  assert.match(shell, /setAttribute\("data-chat-pointer", ""\)/);
  assert.match(shell, /removeAttribute\("data-chat-pointer"\)/);
  // Menus, rename, confirmation and the folder picker keep the sidebar prominent.
  assert.match(sidebar, /data-sidebar-interacting=.*menu !== null.*renamingRootId/);
  const sidebarCss = readFileSync(new URL("../../app/sidebar.css", import.meta.url), "utf8");
  const globalsCss = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.doesNotMatch(sidebarCss, /data-chat-pointer/);
  assert.doesNotMatch(globalsCss, /data-chat-pointer/);
});
