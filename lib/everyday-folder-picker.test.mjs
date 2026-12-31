import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  appleScriptString,
  folderPickerCommands,
  hasRemoteShell,
  parseFolderPickerOutput,
  pickSystemFolder,
} = await jiti.import("./everyday-folder-picker.ts");

test("macOS uses choose folder and turns AppleScript's cancel error into a result", () => {
  const [command] = folderPickerCommands("darwin", '/Users/me/My "Work"', 'Choose "folder"');
  assert.equal(command.command, "osascript");
  const script = command.args.at(-1);
  assert.ok(script.includes('set chosen to choose folder with prompt "Choose \\"folder\\"" default location (POSIX file "/Users/me/My \\"Work\\"" as alias)'));
  assert.ok(script.includes("if errNum is -128 then"));
  assert.equal(appleScriptString('a\\b\n"c"'), 'a\\\\b\\n\\"c\\"');
  assert.deepEqual(
    parseFolderPickerOutput(command, 0, `${command.cancelOutput}\n`, ""),
    { kind: "cancelled" },
  );
  assert.deepEqual(
    parseFolderPickerOutput(command, 0, "/Users/me/project/\n", ""),
    { kind: "path", path: "/Users/me/project/" },
  );
  assert.equal(parseFolderPickerOutput(command, 1, "", "execution error").kind, "error");
});

test("Windows uses a hidden PowerShell folder dialog and reads UTF-8 itself", () => {
  const [command] = folderPickerCommands("win32", "C:\\work", "Select directory");
  assert.equal(command.command, "powershell.exe");
  assert.ok(command.args.includes("-STA"));
  assert.equal(command.cancelCode, 2);
  assert.equal(command.env.PI_WEB_FOLDER_PICKER_START, "C:\\work");
  assert.equal(command.env.PI_WEB_FOLDER_PICKER_TITLE, "Select directory");
  assert.match(command.args.at(-1), /\$owner\.TopMost = \$true/);
  assert.match(command.args.at(-1), /\$dialog\.ShowDialog\(\$owner\)/);
  assert.match(command.args.at(-1), /OpenStandardOutput/);
  assert.deepEqual(parseFolderPickerOutput(command, 2, "", ""), { kind: "cancelled" });
  assert.deepEqual(
    parseFolderPickerOutput(command, 0, "C:\\工作\\项目", ""),
    { kind: "path", path: "C:\\工作\\项目" },
  );
});

test("Linux tries GTK, KDE and YAD dialogs, all with a trailing slash start", () => {
  const commands = folderPickerCommands("linux", "/home/me/work", "选择目录");
  assert.deepEqual(commands.map((command) => command.command), ["zenity", "kdialog", "yad"]);
  assert.ok(commands[0].args.includes("--filename=/home/me/work/"));
  assert.ok(commands[1].args.includes("/home/me/work"));
  assert.ok(commands.some((command) => command.args.includes("--title=选择目录")));
  assert.deepEqual(parseFolderPickerOutput(commands[0], 1, "", ""), { kind: "cancelled" });
  assert.deepEqual(
    parseFolderPickerOutput(commands[0], 0, "/home/me/work\n", ""),
    { kind: "path", path: "/home/me/work" },
  );
});

test("remote shells and display-less Linux answer unavailable without opening a dialog", async () => {
  assert.equal(hasRemoteShell({ SSH_CONNECTION: "1 2 3 4" }), true);
  assert.equal(hasRemoteShell({ SSH_TTY: "/dev/pts/1" }), true);
  assert.equal(hasRemoteShell({ SSH_CLIENT: "1 2 3" }), true);
  assert.equal(hasRemoteShell({}), false);
  assert.deepEqual(
    await pickSystemFolder({ platform: "darwin", env: { SSH_CONNECTION: "1 2 3 4" } }),
    { kind: "unavailable" },
  );
  assert.deepEqual(
    await pickSystemFolder({ platform: "linux", env: {} }),
    { kind: "unavailable" },
  );
  assert.deepEqual(
    await pickSystemFolder({ platform: "freebsd", env: {} }),
    { kind: "unavailable" },
  );
});
