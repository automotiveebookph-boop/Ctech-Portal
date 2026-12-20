const STATIC_ORIGINS = new Set([
  "https://ctechautomotiveph.com",
  "https://www.ctechautomotiveph.com",
  "https://estimate.ctechautomotiveph.com",
]);

export function isAllowedChatOrigin(origin: string): boolean {
  if (STATIC_ORIGINS.has(origin)) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    return url.protocol === "http:" || url.protocol === "https:";
  }
  return (
    url.protocol === "https:" &&
    (host === "ctechautomotiveph.com" || host.endsWith(".ctechautomotiveph.com"))
  );
}

export function chatCorsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  if (origin && isAllowedChatOrigin(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  headers.set("Access-Control-Max-Age", "86400");
  return headers;
}

export function jsonResponse(body: unknown, status: number, extra?: Headers): Response {
  const headers = extra ?? new Headers();
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}
