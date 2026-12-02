import "server-only";
import { redirect } from "next/navigation";
import { apiUserEmail, apiUserId } from "@/lib/api-user";
import { ensureProfile } from "@/lib/ensure-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { asNumber, asRow, asRows, asString } from "@/lib/text";

export async function requireUser() {
  const userId = await apiUserId();
  if (!userId) redirect("/sign-in");
  const supabase = await createClient();
  return { supabase, user: { id: userId } };
}

export async function loadProfile(userId: string) {
  await ensureProfile(userId, await apiUserEmail());
  const admin = createAdminClient();
  if (!admin) {
    console.error("[profile] step=read", "missing");
    return emptyProfile(userId);
  }
  const { data, error } = await admin
    .from("profiles")
    .select("id, email, full_name, role, home_country, recording_consent_at, terms_accepted_at, trial_consumed")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("[profile] step=read", error.code, error.message);
  const row = asRow(data);
  return {
    id: userId,
    email: asString(row?.email),
    fullName: asString(row?.full_name) ?? "",
    role: asString(row?.role) ?? "student",
    homeCountry: asString(row?.home_country) ?? "",
    recordingConsentAt: asString(row?.recording_consent_at),
    termsAcceptedAt: asString(row?.terms_accepted_at),
    trialConsumed: row?.trial_consumed === true,
  };
}

function emptyProfile(userId: string) {
  return {
    id: userId,
    email: "",
    fullName: "",
    role: "student",
    homeCountry: "",
    recordingConsentAt: null,
    termsAcceptedAt: null,
    trialConsumed: false,
  };
}

export type LoadedProfile = Awaited<ReturnType<typeof loadProfile>>;

export async function loadSessionCredits(userId: string): Promise<{ remaining: number; purchased: number }> {
  const admin = createAdminClient();
  if (!admin) {
    console.error("[session_packs] step=read", "missing");
    return { remaining: 0, purchased: 0 };
  }
  const { data, error } = await admin
    .from("session_packs")
    .select("sessions_total, sessions_remaining")
    .eq("user_id", userId);
  if (error) console.error("[session_packs] step=read", error.code, error.message);
  const rows = asRows(data);
  return {
    remaining: rows.reduce((sum, row) => sum + (asNumber(row.sessions_remaining) ?? 0), 0),
    purchased: rows.reduce((sum, row) => sum + (asNumber(row.sessions_total) ?? 0), 0),
  };
}
