/** Next.js may rebuild request.url using its internal listen address. */
export function hasValidRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    // Use the actual HTTP authority, never an arbitrary forwarded-host header.
    if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(host)) return false;
    return origin === new URL(`${url.protocol}//${host}`).origin;
  } catch {
    return false;
  }
}
