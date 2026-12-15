import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getRequestOrigin,
  hasValidRequestOrigin,
  safeRedirectPath,
} from "../src/lib/request-origin";
import {
  formatClientJoinUrl,
  isLoopbackOrigin,
  sanitizeJoinCode,
} from "../src/lib/invite";

function check(origin: string, host: string, extra = {}) {
  return hasValidRequestOrigin(
    new Request("http://localhost:3000/api/auth", {
      method: "POST",
      headers: { origin, host, ...extra },
    }),
  );
}

test("accepts browser authority when Next.js uses an internal localhost URL", () => {
  assert.equal(check("http://127.0.0.1:3000", "127.0.0.1:3000"), true);
  assert.equal(check("http://localhost:3000", "localhost:3000"), true);
});
test("rejects unrelated origins, different ports and schemes, and null origins", () => {
  for (const origin of [
    "https://untrusted.example",
    "http://127.0.0.1:4000",
    "https://127.0.0.1:3000",
    "null",
    "http://localhost:3000",
  ])
    assert.equal(check(origin, "127.0.0.1:3000"), false);
});
test("does not trust spoofed forwarding headers or malformed authorities", () => {
  assert.equal(
    check("https://untrusted.example", "127.0.0.1:3000", {
      "x-forwarded-host": "untrusted.example",
      "x-forwarded-proto": "https",
    }),
    false,
  );
  for (const host of [
    "localhost:3000,untrusted.example",
    "localhost:3000@untrusted.example",
    "localhost:3000/path",
  ])
    assert.equal(check("http://localhost:3000", host), false);
});
test("supports IPv6, HTTPS public hosts and requests without an Origin header", () => {
  assert.equal(check("http://[::1]:3000", "[::1]:3000"), true);
  assert.equal(
    hasValidRequestOrigin(
      new Request("https://internal.example/api/auth", {
        headers: { host: "app.example", origin: "https://app.example" },
      }),
    ),
    true,
  );
  assert.equal(
    hasValidRequestOrigin(new Request("http://localhost/api/auth")),
    true,
  );
});
test("getRequestOrigin builds origin from validated host and rejects malformed hosts", () => {
  assert.equal(
    getRequestOrigin(
      new Request("http://localhost:3000/api/auth", {
        headers: { host: "127.0.0.1:3000" },
      }),
    ),
    "http://127.0.0.1:3000",
  );
  assert.equal(
    getRequestOrigin(
      new Request("http://localhost:3000/api/auth", {
        headers: { host: "evil.example/path" },
      }),
    ),
    null,
  );
});
test("safeRedirectPath allows internal paths and rejects open redirects", () => {
  assert.equal(
    safeRedirectPath("/counselor/reset-password"),
    "/counselor/reset-password",
  );
  for (const bad of [
    null,
    undefined,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "counselor/dashboard",
  ]) {
    assert.equal(
      safeRedirectPath(bad, "/counselor/reset-password"),
      "/counselor/reset-password",
    );
  }
});
test("invite helpers sanitize join codes, build client login URLs, and detect loopback origins", () => {
  assert.equal(sanitizeJoinCode(" abcd234567 "), "ABCD234567");
  assert.equal(sanitizeJoinCode("ab10-xyz!999"), "ABXYZ999");
  assert.equal(sanitizeJoinCode(null), "");

  assert.equal(
    formatClientJoinUrl("https://therapy.example/", "abcd234567", true),
    "https://therapy.example/client/login?code=ABCD234567",
  );
  assert.equal(
    formatClientJoinUrl("http://localhost:3001", "abcd234567", false),
    "http://localhost:3001/client/login",
  );
  assert.equal(
    formatClientJoinUrl("http://localhost:3001", null, true),
    "http://localhost:3001/client/login",
  );

  assert.equal(isLoopbackOrigin("http://localhost:3001"), true);
  assert.equal(isLoopbackOrigin("http://127.0.0.1:3001"), true);
  assert.equal(isLoopbackOrigin("http://[::1]:3001"), true);
  assert.equal(isLoopbackOrigin("https://counseling.example"), false);
});
