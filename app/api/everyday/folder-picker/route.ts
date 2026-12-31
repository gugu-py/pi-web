import { realpath } from "node:fs/promises";
import { NextResponse } from "next/server";
import { hasJsonContentType, isApiRequestAllowed } from "@/lib/request-security";
import { isLoopbackHost } from "@/lib/open-in-file-manager";
import { hasRemoteShell, pickSystemFolder } from "@/lib/everyday-folder-picker";
import { errorMessage } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// POST /api/everyday/folder-picker  body: { initialPath?: string, title?: string }
// Opens the OS folder dialog on the server's machine. The Everyday interface
// uses it for New project when the page talks to this machine; a remote
// browser, an SSH-launched server, or a platform without a dialog falls back
// to the web directory picker.
export async function POST(request: Request) {
  if (!isLoopbackHost(request.headers.get("host")) || hasRemoteShell()) {
    return NextResponse.json({ error: "remote" }, { status: 403 });
  }
  if (!isApiRequestAllowed(request)) {
    return NextResponse.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(request)) {
    return NextResponse.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }

  let body: { initialPath?: unknown; title?: unknown } = {};
  try {
    body = await request.json() as { initialPath?: unknown; title?: unknown };
  } catch {
    // An empty or malformed body uses the defaults.
  }
  const initialPath = typeof body.initialPath === "string" ? body.initialPath.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";

  const outcome = await pickSystemFolder({ initialPath, title, signal: request.signal });
  if (outcome.kind === "unavailable") {
    return NextResponse.json({ error: "unavailable" }, { status: 501 });
  }
  if (outcome.kind === "error") {
    return NextResponse.json({ error: outcome.message }, { status: 500 });
  }
  if (outcome.kind === "cancelled") {
    return NextResponse.json({ cancelled: true });
  }
  try {
    return NextResponse.json({ path: await realpath(outcome.path) });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
