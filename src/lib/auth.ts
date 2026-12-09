import "server-only";
import { redirect } from "next/navigation";
import { apiUserEmail, apiUserId } from "@/lib/api-user";
import { ensureProfile } from "@/lib/ensure-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { presentSubscription, type SubscriptionView } from "@/lib/billing/state";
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

const emptySubscription: SubscriptionView = {
  current: false,
  unlimited: false,
  remaining: 0,
  allowance: null,
  planCode: null,
  planName: null,
  status: null,
  periodEnd: null,
  cancelAtPeriodEnd: false,
  customerId: null,
};

export async function loadSubscription(userId: string): Promise<SubscriptionView> {
  const admin = createAdminClient();
  if (!admin) {
    console.error("[subscription] step=read", "missing");
    return emptySubscription;
  }
  const customerResult = await admin.from("billing_customers").select("provider_customer_id").eq("user_id", userId).maybeSingle();
  if (customerResult.error) console.error("[billing_customers] step=read", customerResult.error.code, customerResult.error.message);
  const customerId = asString(asRow(customerResult.data)?.provider_customer_id);
  const { data, error } = await admin
    .from("subscriptions")
    .select("status, plan_code, current_period_end, cancel_at_period_end, session_allowance, sessions_used, provider_customer_id")
    .eq("user_id", userId);
  if (error) {
    console.error("[subscription] step=read", error.code, error.message);
    return { ...emptySubscription, customerId };
  }
  const rows = asRows(data).map((row) => ({
    status: asString(row.status) ?? "",
    periodEnd: asString(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    allowance: row.session_allowance == null ? null : asNumber(row.session_allowance),
    sessionsUsed: asNumber(row.sessions_used) ?? 0,
    planCode: asString(row.plan_code),
    customerId: asString(row.provider_customer_id),
  }));
  return presentSubscription(rows, customerId, new Date());
}
