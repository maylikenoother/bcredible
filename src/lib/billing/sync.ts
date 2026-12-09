import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchSubscriptionObject, subscriptionPriceMap } from "@/lib/billing/provider";
import { snapshotFromSubscription, type NormalizedBillingEvent } from "@/lib/billing/events";
import { applyBillingChange, isSubscriptionStatus, type BillingChange, type StoredSubscription } from "@/lib/billing/state";
import { ensureProfile } from "@/lib/ensure-profile";
import { planByCode, type PlanCode } from "@/lib/plans";
import { asNumber, asRow, asString } from "@/lib/text";

type Admin = SupabaseClient;

export async function saveBillingCustomer(admin: Admin, userId: string, customerId: string): Promise<void> {
  const { data: existing, error: readError } = await admin
    .from("billing_customers")
    .select("user_id")
    .eq("provider_customer_id", customerId)
    .maybeSingle();
  if (readError) throw readError;
  const owner = asString(asRow(existing)?.user_id);
  if (owner && owner !== userId) throw new Error("customer linked to another user");
  const { error } = await admin.from("billing_customers").upsert(
    { user_id: userId, provider: "stripe", provider_customer_id: customerId },
    { onConflict: "user_id" },
  );
  if (error) throw error;
}

async function resolveUserId(admin: Admin, customerId: string | null, metadataUserId: string | null): Promise<string | null> {
  if (customerId) {
    const { data, error } = await admin
      .from("billing_customers")
      .select("user_id")
      .eq("provider_customer_id", customerId)
      .maybeSingle();
    if (error) throw error;
    const linked = asString(asRow(data)?.user_id);
    if (linked) return linked;
    const { data: subscription, error: subscriptionError } = await admin
      .from("subscriptions")
      .select("user_id")
      .eq("provider_customer_id", customerId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    const fromSubscription = asString(asRow(subscription)?.user_id);
    if (fromSubscription) return fromSubscription;
  }
  return metadataUserId;
}

function knownPlan(value: string | null): PlanCode | null {
  if (!value) return null;
  return planByCode(value)?.code ?? null;
}

function eventSeconds(value: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return 0;
  return Math.floor(ms / 1000);
}

async function loadSubscription(admin: Admin, subscriptionId: string): Promise<StoredSubscription | null> {
  const { data, error } = await admin
    .from("subscriptions")
    .select("user_id, provider_customer_id, provider_subscription_id, plan_code, status, current_period_start, current_period_end, cancel_at_period_end, session_allowance, sessions_used, provider_event_created")
    .eq("provider_subscription_id", subscriptionId)
    .maybeSingle();
  if (error) throw error;
  const row = asRow(data);
  if (!row) return null;
  const status = asString(row.status);
  const userId = asString(row.user_id);
  const subscriptionIdValue = asString(row.provider_subscription_id);
  if (!status || !isSubscriptionStatus(status) || !userId || !subscriptionIdValue) return null;
  return {
    userId,
    customerId: asString(row.provider_customer_id),
    subscriptionId: subscriptionIdValue,
    planCode: knownPlan(asString(row.plan_code)),
    status,
    periodStart: asString(row.current_period_start),
    periodEnd: asString(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    allowance: row.session_allowance == null ? null : asNumber(row.session_allowance),
    sessionsUsed: asNumber(row.sessions_used) ?? 0,
    eventCreated: eventSeconds(asString(row.provider_event_created)),
  };
}

async function persist(admin: Admin, change: BillingChange, fallbackUserId: string | null): Promise<void> {
  const previous = await loadSubscription(admin, change.subscriptionId);
  const userId = previous?.userId ?? (await resolveUserId(admin, change.customerId, change.userId ?? fallbackUserId));
  if (!userId) throw new Error("subscription is not linked to a user");
  const applied = applyBillingChange(previous, { ...change, userId });
  if (!applied || applied.skip) return;
  const ready = await ensureProfile(userId, null);
  if (!ready) throw new Error("profile was not saved");
  if (applied.record.customerId) await saveBillingCustomer(admin, userId, applied.record.customerId);
  const { error } = await admin.rpc("save_subscription", {
    p_user_id: applied.record.userId,
    p_customer_id: applied.record.customerId,
    p_subscription_id: applied.record.subscriptionId,
    p_plan_code: applied.record.planCode,
    p_status: applied.record.status,
    p_period_start: applied.record.periodStart,
    p_period_end: applied.record.periodEnd,
    p_cancel_at_period_end: applied.record.cancelAtPeriodEnd,
    p_allowance: applied.record.allowance,
    p_set_allowance: applied.setAllowance,
    p_reset_usage: applied.resetUsage,
    p_event_created: new Date(applied.record.eventCreated * 1000).toISOString(),
  });
  if (error) throw error;
}

export async function applyNormalizedEvent(admin: Admin, event: NormalizedBillingEvent): Promise<void> {
  if (event.kind === "ignored") return;

  if (event.kind === "checkout_completed") {
    if (event.userId && event.customerId) {
      const ready = await ensureProfile(event.userId, null);
      if (!ready) throw new Error("profile was not saved");
      await saveBillingCustomer(admin, event.userId, event.customerId);
    }
    if (!event.paid || !event.subscriptionId) return;
    const object = await fetchSubscriptionObject(event.subscriptionId);
    const change = snapshotFromSubscription(object, event.eventCreated, subscriptionPriceMap());
    if (!change) return;
    if (!change.userId && event.userId) change.userId = event.userId;
    if (!change.customerId && event.customerId) change.customerId = event.customerId;
    await persist(admin, change, event.userId);
    return;
  }

  await persist(admin, event.change, null);
}
