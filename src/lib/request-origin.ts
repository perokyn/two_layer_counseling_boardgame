/** Next.js may rebuild request.url using its internal listen address. */
export function getRequestOrigin(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    // Use the actual HTTP authority, never an arbitrary forwarded-host header.
    if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(host)) return null;
    return new URL(`${url.protocol}//${host}`).origin;
  } catch {
    return null;
  }
}

export function hasValidRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const expected = getRequestOrigin(request);
  return expected !== null && origin === expected;
}

/** Validates an internal redirect target to prevent open redirects. */
export function safeRedirectPath(
  next: string | null | undefined,
  fallback = "/counselor/dashboard",
): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\"))
    return fallback;
  return next;
}
