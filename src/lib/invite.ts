export function sanitizeJoinCode(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, "")
    .slice(0, 10);
}

export function formatClientJoinUrl(
  origin: string,
  code?: string | null,
  active = true,
): string {
  const base = origin.replace(/\/+$/, "");
  const clean = sanitizeJoinCode(code);
  if (active && clean.length === 10) {
    return `${base}/client/login?code=${clean}`;
  }
  return `${base}/client/login`;
}

export function isLoopbackOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}
