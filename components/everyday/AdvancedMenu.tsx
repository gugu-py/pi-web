import { useState, type ReactNode, type RefObject } from "react";
import { useI18n } from "@/hooks/useI18n";
import type { TopPanel } from "@/lib/top-panel-dismiss";
import { SidebarMenu, type SidebarMenuAnchor } from "../SidebarMenu";
import { BranchIcon, ClockIcon, FolderIcon, PencilIcon, TerminalIcon } from "../SidebarIcons";

interface Props {
  mobile: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  icon: ReactNode;
  active: TopPanel | null;
  closePanel: () => void;
  titleAction: { label: string; title: string; disabled: boolean; onSelect: () => void };
  agents: { label: string; disabled: boolean; badge: ReactNode };
  history?: () => void;
  branches: boolean;
  terminal?: () => void;
  toggleFiles: () => void;
  filesOpen: boolean;
  onPanel: (panel: Exclude<TopPanel, "session">) => void;
}

/** The trigger is also the focus-return target of the panels it replaces. */
export function AdvancedMenu({
  mobile, buttonRef, icon, active, closePanel, titleAction, agents, onPanel,
  history, branches, terminal, toggleFiles, filesOpen,
}: Props) {
  const { t } = useI18n();
  const [anchor, setAnchor] = useState<SidebarMenuAnchor | null>(null);
  const panel = active === "session" ? null : active;
  const label = panel ? t("chat.close") : t("chat.moreControls");
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="everyday-advanced"
        data-top-panel-button={panel ?? undefined}
        aria-label={agents.badge ? `${label} · ${agents.label}` : label}
        title={label}
        aria-expanded={!!anchor || !!panel}
        aria-haspopup={panel ? undefined : "menu"}
        onClick={(event) => {
          closePanel();
          if (panel) return;
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({ kind: "rect", rect, align: "end" });
        }}
      >
        {icon}
        {agents.badge}
      </button>
      <SidebarMenu
        open={!!anchor}
        anchor={anchor}
        sheet={mobile}
        ariaLabel={label}
        title={label}
        cancelLabel={t("sidebar.cancel")}
        onClose={() => setAnchor(null)}
        returnFocusTo={buttonRef.current}
        items={anchor ? [
          { type: "item", id: "history", icon: <ClockIcon />, label: t("history.full"), disabled: !history, onSelect: () => history?.() },
          { type: "item", id: "branches", icon: <BranchIcon />, label: t("i18n.branches"), disabled: !branches, onSelect: () => onPanel("branches") },
          {
            type: "item", id: "title", icon: <PencilIcon />, disabled: titleAction.disabled,
            label: titleAction.label, title: titleAction.title,
            // Keep the result (including a refusal) visible, as on the original toolbar.
            onSelect: ({ keepOpen }) => { keepOpen(); titleAction.onSelect(); },
          },
          { type: "item", id: "agents", label: agents.label, disabled: agents.disabled, onSelect: () => onPanel("agents") },
          { type: "item", id: "system", label: t("system.label"), onSelect: () => onPanel("system") },
          { type: "item", id: "tools", label: t("tools.label"), onSelect: () => onPanel("tools") },
          { type: "separator", id: "separator" },
          { type: "item", id: "terminal", icon: <TerminalIcon />, label: t("terminal.title"), disabled: !terminal, onSelect: () => terminal?.() },
          { type: "item", id: "files", icon: <FolderIcon />, label: t(filesOpen ? "files.hidePanel" : "files.showPanel"), onSelect: toggleFiles },
          { type: "item", id: "debug", label: t("debug.title"), icon, onSelect: () => onPanel("debug") },
        ] : undefined}
      />
    </>
  );
}
