import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/errors";
import type { NewSessionTarget } from "@/lib/new-session-context";

// The sidebar's folder picker ("Custom path…", "Open another project…") and
// "Use default directory": a folder goes through /api/cwd/validate, which
// answers its project identity and adds it to the file allow-list. For the
// files tab the validated folder becomes the sidebar's cwd; for the bar above
// a fresh composer it goes to the bar's callback, which decides whether the
// composer moves there. Also the project identity the sidebar learned last
// (a validated folder, a pick that named its project), which projectForCwd()
// prefers for that cwd.

/** The routes that create a folder to open: today's ~/pi-cwd folder, the starter project. */
type CreatedDirectoryEndpoint = "/api/default-cwd" | "/api/starter-project";

/** Who opened the folder picker: the files' project menu, or the composer's bar. */
export type CustomPathPurpose = "files" | "new-session";

/** A folder whose project identity the sidebar was told (validated, or picked with its project). */
export interface ValidatedProject {
  cwd: string;
  root: string;
  key: string;
}

const LAST_CUSTOM_CWD_STORAGE_KEY = "pi-web:last-custom-cwd";

function loadLastCustomCwd(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(LAST_CUSTOM_CWD_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveLastCustomCwd(cwd: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_CUSTOM_CWD_STORAGE_KEY, cwd);
  } catch {
    // Persistence is best-effort.
  }
}

interface CustomProjectPathOptions {
  /** A folder validated for the files tab: the sidebar's cwd moves there. */
  onSelectCwd: (cwd: string) => void;
  /** Settles focus once the change is on the page (the sidebar's focusAfterCommit). */
  focusAfterCommit: (target: () => HTMLElement | null) => void;
}

export function useCustomProjectPath({ onSelectCwd, focusAfterCommit }: CustomProjectPathOptions) {
  // Open for the files tab's project list, or for the composer's bar ("new-session").
  const [open, setOpen] = useState<false | CustomPathPurpose>(false);
  // The last folder the user validated (this browser), the picker's starting path.
  const [value, setValue] = useState(loadLastCustomCwd);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validatedProject, setValidatedProject] = useState<ValidatedProject | null>(null);
  // The composer's "Open another project…": where the validated folder goes,
  // and the control focus returns to when the composer does not move.
  const folderPickRef = useRef<((target: NewSessionTarget) => void) | null>(null);
  const folderReturnFocusRef = useRef<HTMLElement | null>(null);
  const systemFolderRef = useRef<AbortController | null>(null);
  const dismissSystemFolder = useCallback(() => {
    systemFolderRef.current?.abort();
    systemFolderRef.current = null;
  }, []);
  useEffect(() => dismissSystemFolder, [dismissSystemFolder]);

  // `purpose`: who asked, the folder picker's opener by default ("Use default directory" names its own).
  const commit = useCallback(async (candidate?: string, { remember = true, purpose = open }: { remember?: boolean; purpose?: false | CustomPathPurpose } = {}): Promise<boolean> => {
    const path = (candidate ?? value).trim();
    if (!path || validating) return false;

    setValidating(true);
    setError(null);
    try {
      const res = await fetch("/api/cwd/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: path }),
      });
      const data = await res.json().catch(() => ({})) as {
        cwd?: string;
        projectRoot?: string;
        projectKey?: string;
        error?: string;
      };
      if (!res.ok || data.error || !data.cwd || !data.projectRoot || !data.projectKey) {
        setError(data.error ?? `HTTP ${res.status}`);
        return false;
      }
      if (remember) {
        saveLastCustomCwd(data.cwd);
        setValue(data.cwd);
      }
      setOpen(false);
      if (purpose === "new-session") {
        // The composer's bar asked: the shell decides whether its fresh
        // composer moves there, and the sidebar's cwd moves only with it.
        const pick = folderPickRef.current;
        const opener = folderReturnFocusRef.current;
        folderPickRef.current = null;
        folderReturnFocusRef.current = null;
        pick?.({ cwd: data.cwd, projectKey: data.projectKey, projectRoot: data.projectRoot });
        // Not moved (the folder in use): the bar's control takes focus back.
        focusAfterCommit(() => (opener?.isConnected ? opener : null));
        return true;
      }
      setValidatedProject({
        cwd: data.cwd,
        root: data.projectRoot,
        key: data.projectKey,
      });
      onSelectCwd(data.cwd);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setValidating(false);
    }
  }, [open, value, validating, focusAfterCommit, onSelectCwd]);

  /** The files' "Custom path…" / "Open another project…". */
  const openForFiles = useCallback(() => {
    dismissSystemFolder();
    setOpen("files");
    setError(null);
  }, [dismissSystemFolder]);

  /**
   * The composer bar's "Open another project…": the validated folder goes to
   * `onPicked`; focus goes back to `returnFocusTo` when the composer does not move.
   */
  const openForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void, returnFocusTo: HTMLElement | null) => {
    dismissSystemFolder();
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = returnFocusTo;
    setError(null);
    setOpen("new-session");
  }, [dismissSystemFolder]);

  /**
   * Everyday's New project: the OS folder dialog on this machine, with the
   * web picker as its fallback (remote browser, SSH-launched server, a
   * platform without the dialog, or a launch error).
   */
  const openSystemFolderForNewSession = useCallback(async (
    onPicked: (target: NewSessionTarget) => void,
    returnFocusTo: HTMLElement | null,
    title?: string,
  ) => {
    if (validating) return;
    // A dialog on another desktop or a stalled launcher may never answer.
    // A second press explicitly switches to the in-page picker.
    if (systemFolderRef.current) {
      openForNewSession(onPicked, returnFocusTo);
      return;
    }
    const controller = new AbortController();
    systemFolderRef.current = controller;
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = returnFocusTo;
    setError(null);
    try {
      const res = await fetch("/api/everyday/folder-picker", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initialPath: value, title: title ?? "" }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({})) as { path?: string; cancelled?: boolean };
        if (controller.signal.aborted) return;
        if (data.cancelled) {
          folderPickRef.current = null;
          folderReturnFocusRef.current = null;
          focusAfterCommit(() => (returnFocusTo?.isConnected ? returnFocusTo : null));
          return;
        }
        if (data.path) {
          systemFolderRef.current = null;
          const committed = await commit(data.path, { purpose: "new-session" });
          // A folder that vanished or failed validation: show the web picker
          // with the validation error instead of dropping it.
          if (!committed) setOpen("new-session");
          return;
        }
      }
    } catch {
      // An unreachable route falls back just like an unavailable dialog.
    } finally {
      if (systemFolderRef.current === controller) systemFolderRef.current = null;
    }
    if (!controller.signal.aborted) setOpen("new-session");
  }, [commit, focusAfterCommit, openForNewSession, validating, value]);

  /**
   * A folder the server creates (today's ~/pi-cwd folder, the starter project),
   * validated as a picked one.
   */
  const openCreatedDirectory = useCallback(async (endpoint: CreatedDirectoryEndpoint, purpose: CustomPathPurpose) => {
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json() as { cwd?: string; error?: string };
      // Select it like any other directory, so validation, project identity and
      // the file allow-list all go through /api/cwd/validate. It is not a path
      // the user typed, so the custom-path picker does not remember it.
      if (data.cwd) await commit(data.cwd, { remember: false, purpose });
    } catch {
      // ignore
    }
  }, [commit]);
  /** "Use default directory": today's ~/pi-cwd folder. */
  const openDefaultDirectory = useCallback(
    (purpose: CustomPathPurpose = "files") => openCreatedDirectory("/api/default-cwd", purpose),
    [openCreatedDirectory],
  );
  // The composer's bar asks through the sidebar's handle, which is made once.
  const openCreatedDirectoryRef = useRef(openCreatedDirectory);
  openCreatedDirectoryRef.current = openCreatedDirectory;

  /** The composer bar's "Use default directory": the validated folder goes to `onPicked`. */
  const openDefaultDirectoryForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void) => {
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = null;
    dismissSystemFolder();
    void openCreatedDirectoryRef.current("/api/default-cwd", "new-session");
  }, [dismissSystemFolder]);

  /** The no-project page's "Starter project": the validated folder goes to `onPicked`. */
  const openStarterProjectForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void) => {
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = null;
    dismissSystemFolder();
    void openCreatedDirectoryRef.current("/api/starter-project", "new-session");
  }, [dismissSystemFolder]);

  /** The picker's Cancel. */
  const cancel = useCallback(() => {
    // The composer's "Open another project…" puts focus back on its
    // control: the picker took it and leaves nothing behind.
    const opener = open === "new-session" ? folderReturnFocusRef.current : null;
    folderPickRef.current = null;
    folderReturnFocusRef.current = null;
    setOpen(false);
    setError(null);
    if (opener) focusAfterCommit(() => (opener.isConnected ? opener : null));
  }, [open, focusAfterCommit]);

  /**
   * A pick that names its project (the files' picker, a group's "+", the
   * composer's bar): a worktree or a pinned project without sessions has no
   * other source of identity yet.
   */
  const rememberProject = useCallback(({ cwd, projectKey, projectRoot }: NewSessionTarget) => {
    if (projectKey && projectRoot) setValidatedProject({ cwd, root: projectRoot, key: projectKey });
  }, []);

  return {
    open,
    value,
    error,
    validating,
    validatedProject,
    commit,
    openForFiles,
    openForNewSession,
    openSystemFolderForNewSession,
    openDefaultDirectory,
    openDefaultDirectoryForNewSession,
    openStarterProjectForNewSession,
    cancel,
    rememberProject,
  };
}
