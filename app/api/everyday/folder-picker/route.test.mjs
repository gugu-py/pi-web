import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  alias: { "@": process.cwd() },
  interopDefault: true,
  moduleCache: false,
});
const { POST } = await jiti.import("./route.ts");

function post(headers, body = {}) {
  return POST(new Request("http://localhost/api/everyday/folder-picker", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
}

test("refuses requests that are not addressed to this machine", async () => {
  const response = await post({ Host: "192.168.1.20:30141" });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "remote" });
});

test("refuses cross-origin requests even on localhost", async () => {
  const response = await post({ Host: "localhost:30141", Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" });
  assert.equal(response.status, 403);
});

test("checks JSON content type before opening anything", { skip: Boolean(process.env.SSH_CONNECTION || process.env.SSH_CLIENT || process.env.SSH_TTY) }, async () => {
  const response = await POST(new Request("http://localhost/api/everyday/folder-picker", {
    method: "POST",
    headers: { Host: "localhost:30141", "Content-Type": "text/plain" },
    body: "x",
  }));
  assert.equal(response.status, 415);
});
