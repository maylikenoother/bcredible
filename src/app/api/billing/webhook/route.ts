import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BillingNotReadyError, readStripeWebhook } from "@/lib/billing/provider";
import { applyNormalizedEvent } from "@/lib/billing/sync";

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
    event_type: event.stripeType,
    payload: { kind: event.kind },
  });
  if (insertError && insertError.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (insertError) return NextResponse.json({ error: "The event could not be stored." }, { status: 500 });

  try {
    await applyNormalizedEvent(admin, event);
  } catch (error) {
    console.error("billing apply failed", error instanceof Error ? error.name : "unknown");
    await admin.from("billing_events").delete().eq("provider", "stripe").eq("event_id", event.eventId);
    return NextResponse.json({ error: "The event could not be applied." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
