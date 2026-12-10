import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_BUCKET = "community-images";

let cachedClient: SupabaseClient | null = null;
let cachedSignature = "";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function getSupabaseStorageBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || DEFAULT_BUCKET;
}

export function getSupabasePublicImagePrefix(): string | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  if (!rawUrl) return null;
  const baseUrl = rawUrl.replace(/\/+$/, "");
  return `${baseUrl}/storage/v1/object/public/${getSupabaseStorageBucket()}/`;
}

export function resetSupabaseAdminForTest(): void {
  cachedClient = null;
  cachedSignature = "";
}

/** Lazy server-only Supabase admin client; safe during build time when env vars are unset. */
export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;

  const signature = `${url}::${key}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSignature = signature;
  return cachedClient;
}
