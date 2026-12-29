export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** The public site. NEXT_PUBLIC_APP_URL overrides it (e.g. http://localhost:3000 in development). */
export const DEFAULT_APP_URL = "https://www.polowo.store";

/** How store links are shown to people: polowo.store/<slug>. */
export const STORE_HOST = "polowo.store";

export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(/\/$/, "");
}
