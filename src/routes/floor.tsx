import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { useShopStaff } from "@/lib/use-shop-staff";

export const Route = createFileRoute("/floor")({
  head: () => ({ meta: [{ title: "Shop Floor — C-Tech Automotive" }] }),
  component: FloorLayout,
});

function FloorLayout() {
  const { ready, staff } = useShopStaff();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (!ready || !staff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-100 text-stone-500">
        Loading shop floor…
      </div>
    );
  }
  const onQueue = pathname.startsWith("/floor/content");
  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-[#0F1E3A] px-4 py-3 text-white">
        {staff.role === "technician" ? (
          <Link to="/tech" className="min-h-11 text-sm font-semibold text-white/80">
            Portal
          </Link>
        ) : (
          <Link to="/admin/walkin" className="min-h-11 text-sm font-semibold text-white/80">
            Portal
          </Link>
        )}
        <div className="font-bold">Shop Floor</div>
        <Link
          to={onQueue ? "/floor" : "/floor/content"}
          className="min-h-11 text-sm font-bold text-[#C9A227]"
        >
          {onQueue ? "New car" : "Posts"}
        </Link>
      </header>
      <Outlet />
    </div>
  );
}
