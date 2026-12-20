import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { VehiclePassportView } from "@/components/VehiclePassportView";
import { loadVehiclePassport } from "@/lib/passport-db";
import type { VehiclePassport } from "@/lib/passport";

export const Route = createFileRoute("/passport/$token")({
  head: () => ({ meta: [{ title: "Vehicle Passport — C-Tech Automotive" }] }),
  component: PassportPage,
});

function PassportPage() {
  const { token } = Route.useParams();
  const [passport, setPassport] = useState<VehiclePassport | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = await loadVehiclePassport(token);
      if (!cancelled) setPassport(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (passport === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-stone-500">
        Loading passport…
      </div>
    );
  }
  if (!passport) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#0F1E3A]">Passport not found</h1>
          <p className="mt-2 text-sm text-stone-600">
            Ask the shop to copy the Vehicle Pass link again. On a preview without the database
            migration, open this on the same phone that released the car.
          </p>
        </div>
      </div>
    );
  }
  return <VehiclePassportView passport={passport} />;
}
