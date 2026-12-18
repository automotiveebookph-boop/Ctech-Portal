import { createFileRoute } from "@tanstack/react-router";

async function handle(request: Request): Promise<Response> {
  const { handleFloorRequest } = await import("@/server/floor.server");
  return handleFloorRequest(request);
}

export const Route = createFileRoute("/api/floor")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
