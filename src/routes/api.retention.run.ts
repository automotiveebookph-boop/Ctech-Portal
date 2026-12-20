import { createFileRoute } from "@tanstack/react-router";
import { jsonResponse } from "@/lib/cors";

async function run(request: Request): Promise<Response> {
  const { cronAuthorized, runRetentionQueue } = await import("@/server/retention.server");
  const auth = cronAuthorized(request);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
  try {
    const result = await runRetentionQueue(request);
    return jsonResponse(result, 200);
  } catch (err) {
    if (err instanceof Error && err.name === "ConfigError") {
      console.error(`[retention] ${err.message}`);
      return jsonResponse({ error: err.message }, 503);
    }
    console.error("[retention]", err);
    return jsonResponse({ error: "Retention runner failed." }, 500);
  }
}

export const Route = createFileRoute("/api/retention/run")({
  server: {
    handlers: {
      GET: async ({ request }) => run(request),
      POST: async ({ request }) => run(request),
    },
  },
});
