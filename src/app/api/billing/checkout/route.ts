import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUserEmail, apiUserId } from "@/lib/api-user";
import { ensureProfile } from "@/lib/ensure-profile";
import { rateLimit } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/validation";
import { BillingNotReadyError, createSubscriptionCheckout, ensureStripeCustomer } from "@/lib/billing/provider";
import { saveBillingCustomer } from "@/lib/billing/sync";
import { appUrl } from "@/lib/env";
import { loadSubscription } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_CODES } from "@/lib/plans";

export const runtime = "nodejs";

const bodySchema = z.object({ planCode: z.enum(PLAN_CODES) });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "This action is not allowed from another site." }, { status: 403 });
  const userId = await apiUserId();
  const email = await apiUserEmail();
  if (!userId || !email) return NextResponse.json({ error: "Sign in with an email address before paying." }, { status: 401 });
  const profileReady = await ensureProfile(userId, email);
  if (!profileReady) return NextResponse.json({ error: "Checkout could not be started." }, { status: 500 });
  const allowed = await rateLimit(`checkout:${userId}`, 10, 3600);
  if (!allowed) return NextResponse.json({ error: "Too many checkout attempts. Wait an hour and try again." }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a subscription from the list." }, { status: 400 });
  const current = await loadSubscription(userId);
  if (current.current) {
    return NextResponse.json({ error: "You already have a subscription. Manage it from the billing page to change or cancel." }, { status: 409 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Checkout could not be started." }, { status: 500 });
  try {
    const customerId = await ensureStripeCustomer({
      userId,
      email,
      existingCustomerId: current.customerId,
    });
    await saveBillingCustomer(admin, userId, customerId);
    const url = await createSubscriptionCheckout({
      userId,
      planCode: parsed.data.planCode,
      customerId,
      successUrl: `${appUrl()}/billing?checkout=return`,
      cancelUrl: `${appUrl()}/billing?checkout=cancel`,
    });
    return NextResponse.json({ url });
  } catch (error) {
    const message = error instanceof BillingNotReadyError ? error.message : "Checkout could not be started.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
