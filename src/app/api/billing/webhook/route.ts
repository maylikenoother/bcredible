import { NextResponse } from "next/server";
import { ensureProfile } from "@/lib/ensure-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { BillingNotReadyError, readStripeWebhook } from "@/lib/billing/provider";
import { planByCode } from "@/lib/plans";
import { packFromCheckout } from "@/lib/billing/events";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  const raw = await request.text();
  let event;
  try {
    event = readStripeWebhook(raw, signature);
  } catch (error) {
    const message = error instanceof BillingNotReadyError ? error.message : "The webhook signature was rejected.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database key is not configured." }, { status: 500 });

  const { error: insertError } = await admin.from("billing_events").insert({
    provider: "stripe",
    event_id: event.eventId,
    event_type: event.kind,
    payload: { kind: event.kind },
  });
  if (insertError && insertError.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (insertError) return NextResponse.json({ error: "The event could not be stored." }, { status: 500 });

  try {
    if (event.kind === "checkout_completed") {
      const plan = planByCode(event.planCode);
      const pack = plan ? packFromCheckout(event, { code: plan.code, sessions: plan.sessions }) : null;
      if (pack) {
        await ensureProfile(pack.userId, null);
        // provider_checkout_id is unique, so a repeated delivery of the same checkout cannot add sessions twice.
        const { error } = await admin.from("session_packs").upsert(
          {
            user_id: pack.userId,
            provider: pack.provider,
            provider_checkout_id: pack.providerCheckoutId,
            plan_code: pack.planCode,
            sessions_total: pack.sessionsTotal,
            sessions_remaining: pack.sessionsRemaining,
          },
          { onConflict: "provider_checkout_id", ignoreDuplicates: true },
        );
        if (error) throw error;
      }
    }
  } catch (error) {
    console.error("billing apply failed", error instanceof Error ? error.name : "unknown");
    await admin.from("billing_events").delete().eq("provider", "stripe").eq("event_id", event.eventId);
    return NextResponse.json({ error: "The event could not be applied." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
