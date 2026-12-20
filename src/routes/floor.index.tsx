import { createFileRoute } from "@tanstack/react-router";
import { FloorFlow } from "@/components/FloorFlow";

export const Route = createFileRoute("/floor/")({
  component: FloorFlow,
});
