import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export function siteRequest(origin, request = fetch) {
  return (path, options = {}) => request(new URL(path, origin), {
    cache: "no-store", signal: AbortSignal.timeout(20000), ...options,
  });
}

export async function verifyEntries(request, expected, paths) {
  const response = await request(`/release.json?check=${Date.now()}`);
  assert.equal(response.status, 200, "/release.json");
  const manifest = await response.json();
  assert.equal(manifest.release, expected.release);
  assert.equal(manifest.builtAt, expected.builtAt);
  await Promise.all(paths.map(async path => {
    const page = await request(path);
    assert.equal(page.status, 200, path);
    assert.match(page.headers.get("cache-control") ?? "", /no-store/, path);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff", path);
    assert.match(page.headers.get("content-security-policy") ?? "", /script-src 'self' 'sha256-/, path);
    assert.ok((await page.text()).includes(`data-build="${expected.builtAt}"`), `Stale page at ${path}`);
  }));
}

// Edge nodes can alternate between builds. Require an uninterrupted window.
export async function waitForRelease(required, check, pause = delay) {
  let steady = 0;
  let failure;
  for (let attempt = 0; attempt < 36; attempt++) {
    if (attempt) await pause(5000);
    try {
      await check(attempt);
      if (++steady === required) return;
    } catch (error) {
      steady = 0;
      failure = error;
    }
  }
  throw new Error(`Release did not stabilize (${steady}/${required} consecutive checks)`, {cause: failure});
}
