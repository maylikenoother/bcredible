import { NextResponse } from "next/server";
import { apiUserId } from "@/lib/api-user";
import { loadSubscription } from "@/lib/auth";
import { BillingNotReadyError, createBillingPortal } from "@/lib/billing/provider";
import { appUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "This action is not allowed from another site." }, { status: 403 });
  const userId = await apiUserId();
  if (!userId) return NextResponse.json({ error: "Sign in to manage billing." }, { status: 401 });
  const allowed = await rateLimit(`portal:${userId}`, 10, 3600);
  if (!allowed) return NextResponse.json({ error: "Too many billing attempts. Wait an hour and try again." }, { status: 429 });
  const subscription = await loadSubscription(userId);
  if (!subscription.customerId) {
    return NextResponse.json({ error: "There is no Stripe billing account yet. Subscribe first." }, { status: 400 });
  }
  try {
    const url = await createBillingPortal(subscription.customerId, `${appUrl()}/billing`);
    return NextResponse.json({ url });
  } catch (error) {
    const message = error instanceof BillingNotReadyError ? error.message : "The billing portal could not be opened.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
