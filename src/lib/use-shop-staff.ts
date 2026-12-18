import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabaseFleet } from "@/lib/supabase-fleet";

export function useShopStaff() {
  const navigate = useNavigate();
  const [staff, setStaff] = useState<{ email: string; role: "admin" | "technician" } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabaseFleet.auth.getUser();
      if (!user) {
        navigate({ to: "/login" });
        return;
      }
      const { data: role } = await supabaseFleet
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (role?.role !== "admin" && role?.role !== "technician") {
        navigate({ to: "/" });
        return;
      }
      setStaff({ email: user.email ?? "", role: role.role });
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return { ready: staff !== null, staff };
}
