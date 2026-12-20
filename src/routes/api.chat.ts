import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleChatRequest } = await import("@/server/chat.server");
        return handleChatRequest(request);
      },
      POST: async ({ request }) => {
        const { handleChatRequest } = await import("@/server/chat.server");
        return handleChatRequest(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleChatRequest } = await import("@/server/chat.server");
        return handleChatRequest(request);
      },
    },
  },
});
