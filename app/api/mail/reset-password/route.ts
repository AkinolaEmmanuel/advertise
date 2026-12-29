import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { sendMail } from "@/lib/mail";
import { passwordResetEmail } from "@/lib/email-templates";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Sends a password reset link that works on any device (no PKCE code verifier, so it can be
 * requested on a laptop and opened on a phone). The link lands on /reset-password, which
 * signs the user in from the link and asks for a new password.
 *
 * - ENABLE_EMAIL=true + RESEND_API_KEY: we email our own link (?token_hash=...) via Resend.
 * - Otherwise Supabase sends its recovery email, redirecting to /reset-password#access_token=...
 *   (needs https://www.polowo.store/reset-password in Supabase Auth → URL Configuration).
 *
 * Always answers success so it can't be used to discover which emails have accounts.
 */
export async function POST(request: Request) {
  const limited = rateLimit(request, "password-reset", 5, 15 * 60_000);
  if (limited) return limited;

  const parsed = z.object({ email: z.string().email() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid email" }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const redirectTo = `${getAppUrl()}/reset-password`;

  try {
    if (process.env.ENABLE_EMAIL === "true" && process.env.RESEND_API_KEY) {
      const admin = createAdminClient();
      const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
      const tokenHash = data?.properties?.hashed_token;
      if (!error && tokenHash) {
        const resetUrl = `${redirectTo}?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
        const { subject, html } = passwordResetEmail(resetUrl);
        await sendMail({ to: email, subject, html });
      }
    } else {
      const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false } }
      );
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) console.error("Supabase reset email error:", error.message);
    }
  } catch (error) {
    console.error("Password reset email error:", error);
  }

  return NextResponse.json({ success: true });
}
