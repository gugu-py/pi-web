import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { runtimeHome } from "./runtime-home";

/**
 * The OS folder dialog behind Everyday's New project button.
 *
 * The dialog runs on the computer that runs Pi Web, not in the browser: only
 * the server knows the absolute path, which is what a project cwd needs. A
 * request without Host loopback, or a server started over SSH, therefore
 * answers unavailable and the client keeps its own directory picker.
 */

const MAC_CANCEL = "__PI_WEB_FOLDER_PICKER_CANCELLED__";
const MAX_OUTPUT = 64 * 1024;

export interface FolderPickerCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
  /** Exit code that means the person closed the dialog without choosing. */
  cancelCode?: number;
  /** Successful output that means cancel (macOS catches -128 in AppleScript). */
  cancelOutput?: string;
}

export type FolderPickerOutcome =
  | { kind: "path"; path: string }
  | { kind: "cancelled" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string; code?: string };

export function hasRemoteShell(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY);
}

export function isFolderPickerPlatformSupported(platform: string = process.platform): boolean {
  return platform === "darwin" || platform === "win32" || platform === "linux";
}

/** Escapes a value for an AppleScript string literal. */
export function appleScriptString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t");
}

function macFolderPickerScript(start: string | undefined, title: string | undefined): string {
  const prompt = title ? ` with prompt "${appleScriptString(title)}"` : "";
  const location = start ? ` default location (POSIX file "${appleScriptString(start)}" as alias)` : "";
  return [
    "try",
    `  set chosen to choose folder${prompt}${location}`,
    "  return POSIX path of chosen",
    "on error errMsg number errNum",
    "  if errNum is -128 then",
    `    return "${MAC_CANCEL}"`,
    "  end if",
    "  error errMsg number errNum",
    "end try",
  ].join("\n");
}

function windowsFolderPickerScript(): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dialog.ShowNewFolderButton = $true",
    "if ($env:PI_WEB_FOLDER_PICKER_TITLE) { $dialog.Description = $env:PI_WEB_FOLDER_PICKER_TITLE }",
    "$start = $env:PI_WEB_FOLDER_PICKER_START",
    "if ($start -and (Test-Path -LiteralPath $start -PathType Container)) { $dialog.SelectedPath = $start }",
    // Hidden PowerShell has no foreground window. Give the picker a topmost
    // owner so Windows doesn't leave it behind the browser.
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.ShowInTaskbar = $false",
    "$owner.Opacity = 0",
    "$owner.TopMost = $true",
    "try {",
    "  $owner.Show()",
    "  $result = $dialog.ShowDialog($owner)",
    "} finally { $owner.Dispose() }",
    "if ($result -eq [System.Windows.Forms.DialogResult]::OK) {",
    "  $bytes = [System.Text.Encoding]::UTF8.GetBytes($dialog.SelectedPath)",
    "  $out = [Console]::OpenStandardOutput()",
    "  $out.Write($bytes, 0, $bytes.Length)",
    "  $out.Flush()",
    "  exit 0",
    "}",
    "exit 2",
  ].join("\n");
}

function linuxPickerCommands(start: string | undefined, title: string): FolderPickerCommand[] {
  const slashStart = start ? start.replace(/\/+$/, "") + "/" : undefined;
  const zenityArgs = ["--file-selection", "--directory", `--title=${title}`];
  if (slashStart) zenityArgs.push(`--filename=${slashStart}`);
  const kdialogArgs = ["--title", title, "--getexistingdirectory"];
  if (start) kdialogArgs.push(start);
  const yadArgs = ["--file", "--directory", `--title=${title}`];
  if (slashStart) yadArgs.push(`--filename=${slashStart}`);
  return [
    { command: "zenity", args: zenityArgs, cancelCode: 1 },
    { command: "kdialog", args: kdialogArgs, cancelCode: 1 },
    { command: "yad", args: yadArgs, cancelCode: 1 },
  ];
}

export function folderPickerCommands(
  platform: string,
  start?: string,
  title?: string,
): FolderPickerCommand[] {
  const dialogTitle = title || "Select directory";
  switch (platform) {
    case "darwin":
      return [{
        command: "osascript",
        args: ["-e", macFolderPickerScript(start, title)],
        cancelOutput: MAC_CANCEL,
      }];
    case "win32":
      return [{
        command: "powershell.exe",
        args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-Command", windowsFolderPickerScript()],
        env: {
          PI_WEB_FOLDER_PICKER_START: start ?? "",
          PI_WEB_FOLDER_PICKER_TITLE: title ?? "",
        },
        cancelCode: 2,
      }];
    case "linux":
      return linuxPickerCommands(start, dialogTitle);
    default:
      return [];
  }
}

export function parseFolderPickerOutput(
  command: FolderPickerCommand,
  code: number | null,
  stdout: string,
  stderr: string,
): FolderPickerOutcome {
  const output = stdout.replace(/\r?\n$/, "");
  if (command.cancelOutput && output === command.cancelOutput) return { kind: "cancelled" };
  if (code === 0) {
    if (output) return { kind: "path", path: output };
    return { kind: "error", message: stderr.trim() || "The folder dialog returned no folder" };
  }
  if (code !== null && command.cancelCode !== undefined && code === command.cancelCode) {
    return { kind: "cancelled" };
  }
  return { kind: "error", message: stderr.trim() || `Folder dialog exited with code ${code ?? "unknown"}` };
}

function runPickerCommand(
  spec: FolderPickerCommand,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<FolderPickerOutcome> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ kind: "cancelled" });
      return;
    }
    let settled = false;
    let child: ReturnType<typeof spawn>;
    const finish = (outcome: FolderPickerOutcome) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(outcome);
    };
    const onAbort = () => {
      child?.kill();
      finish({ kind: "cancelled" });
    };
    try {
      child = spawn(spec.command, spec.args, {
        env: { ...env, ...spec.env },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      resolve({ kind: "error", message: err.message, code: err.code });
      return;
    }
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString("utf8");
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      finish({ kind: "error", message: error.message, code: error.code });
    });
    child.once("close", (code) => {
      finish(parseFolderPickerOutput(spec, code, stdout, stderr));
    });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function startDirectory(initialPath: string | undefined): Promise<string | undefined> {
  if (initialPath) {
    try {
      const info = await stat(initialPath);
      if (info.isDirectory()) return initialPath;
    } catch {
      // A remembered folder that is gone: the OS dialog starts at home.
    }
  }
  return runtimeHome();
}

export interface PickSystemFolderOptions {
  platform?: string;
  env?: NodeJS.ProcessEnv;
  initialPath?: string;
  title?: string;
  signal?: AbortSignal;
}

export async function pickSystemFolder({
  platform = process.platform,
  env = process.env,
  initialPath,
  title,
  signal,
}: PickSystemFolderOptions = {}): Promise<FolderPickerOutcome> {
  if (hasRemoteShell(env) || !isFolderPickerPlatformSupported(platform)) {
    return { kind: "unavailable" };
  }
  if (platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
    return { kind: "unavailable" };
  }
  const start = await startDirectory(initialPath);
  const commands = folderPickerCommands(platform, start, title);
  if (commands.length === 0) return { kind: "unavailable" };

  let lastError: FolderPickerOutcome | null = null;
  for (const command of commands) {
    const outcome = await runPickerCommand(command, env, signal);
    if (outcome.kind === "error" && outcome.code === "ENOENT") continue;
    if (outcome.kind === "error" && platform === "linux") {
      lastError = outcome;
      continue;
    }
    return outcome;
  }
  return lastError ?? { kind: "unavailable" };
}
