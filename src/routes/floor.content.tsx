import { createFileRoute } from "@tanstack/react-router";
import { FloorQueue } from "@/components/FloorQueue";

export const Route = createFileRoute("/floor/content")({
  head: () => ({ meta: [{ title: "Post Queue — C-Tech Automotive" }] }),
  component: FloorQueue,
});
