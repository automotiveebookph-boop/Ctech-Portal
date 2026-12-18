import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const FLEET_URL = "https://azcrctokesvpwxdptatl.supabase.co";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

let client: SupabaseClient | undefined;

/** Service-role client for the fleet project (customers, jobs, retention, leads). */
export function getFleetAdmin(): SupabaseClient {
  const key = process.env.FLEET_SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new ConfigError(
      "FLEET_SUPABASE_SERVICE_ROLE_KEY is not set. Server routes cannot write to the fleet database.",
    );
  }
  if (!client) {
    client = createClient(process.env.FLEET_SUPABASE_URL || FLEET_URL, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
