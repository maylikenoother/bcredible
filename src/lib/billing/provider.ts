import "server-only";
import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { billingProviderName, stripeEnv, stripeSubscriptionPrices } from "@/lib/env";
import { planByCode, type PlanCode } from "@/lib/plans";
import { normaliseStripeEvent, type NormalizedBillingEvent, type PriceMap } from "@/lib/billing/events";

export class BillingNotReadyError extends Error {}

const PRICE_BY_PLAN: Record<PlanCode, "single" | "two" | "unlimited"> = {
  one_session: "single",
  two_sessions: "two",
  unlimited: "unlimited",
};

export function assertBillingProvider() {
  const name = billingProviderName();
  if (name !== "stripe") {
    throw new BillingNotReadyError(
      `${name} is reserved for a later release. Set BILLING_PROVIDER=stripe and use Stripe test keys.`,
    );
  }
}

function stripeClient(): Stripe {
  assertBillingProvider();
  const env = stripeEnv();
  if (!env) throw new BillingNotReadyError("Stripe keys are not set.");
  return new Stripe(env.secretKey);
}

export function subscriptionPriceMap(): PriceMap {
  const prices = stripeSubscriptionPrices();
  if (!prices) return {};
  return {
    [prices.single]: "one_session",
    [prices.two]: "two_sessions",
    [prices.unlimited]: "unlimited",
  };
}

function integrationIdentifier(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const bytes = randomBytes(8);
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `bcredible_monthly_${suffix}`;
}

export async function ensureStripeCustomer(input: {
  userId: string;
  email: string;
  existingCustomerId: string | null;
}): Promise<string> {
  const stripe = stripeClient();
  if (input.existingCustomerId) {
    try {
      const existing = await stripe.customers.retrieve(input.existingCustomerId);
      if (!("deleted" in existing && existing.deleted)) return existing.id;
    } catch {
      // The stored customer is gone. A new one is created below.
    }
  }
  const created = await stripe.customers.create({
    email: input.email,
    metadata: { user_id: input.userId },
  });
  return created.id;
}

export async function createSubscriptionCheckout(input: {
  userId: string;
  planCode: PlanCode;
  customerId: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<string> {
  const stripe = stripeClient();
  const prices = stripeSubscriptionPrices();
  if (!prices) {
    throw new BillingNotReadyError("Set STRIPE_PRICE_SINGLE, STRIPE_PRICE_TWO, and STRIPE_PRICE_UNLIMITED to recurring monthly price ids.");
  }
  const plan = planByCode(input.planCode);
  if (!plan) throw new BillingNotReadyError("Unknown plan.");
  const price = prices[PRICE_BY_PLAN[plan.code]];
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: input.userId,
    line_items: [{ price, quantity: 1 }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata: { user_id: input.userId, plan_code: plan.code },
    subscription_data: {
      metadata: { user_id: input.userId, plan_code: plan.code },
    },
    integration_identifier: integrationIdentifier(),
  });
  if (!session.url) throw new BillingNotReadyError("Stripe did not return a checkout URL.");
  return session.url;
}

export async function createBillingPortal(customerId: string, returnUrl: string): Promise<string> {
  const stripe = stripeClient();
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
  if (!session.url) throw new BillingNotReadyError("Stripe did not return a billing portal URL.");
  return session.url;
}

export async function fetchSubscriptionObject(subscriptionId: string): Promise<Record<string, unknown>> {
  const stripe = stripeClient();
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  return JSON.parse(JSON.stringify(subscription)) as Record<string, unknown>;
}

export async function cancelStripeSubscriptions(subscriptionIds: string[]): Promise<void> {
  if (subscriptionIds.length === 0) return;
  const env = stripeEnv();
  if (!env || billingProviderName() !== "stripe") return;
  const stripe = new Stripe(env.secretKey);
  for (const id of subscriptionIds) {
    try {
      await stripe.subscriptions.cancel(id);
    } catch (error) {
      console.error("stripe cancel failed", error instanceof Error ? error.name : "unknown");
    }
  }
}

export function readStripeWebhook(rawBody: string, signature: string): NormalizedBillingEvent {
  assertBillingProvider();
  const env = stripeEnv();
  if (!env) throw new BillingNotReadyError("Stripe keys are not set.");
  const stripe = new Stripe(env.secretKey);
  const event = stripe.webhooks.constructEvent(rawBody, signature, env.webhookSecret);
  const object = event.data.object;
  if (!object || typeof object !== "object") {
    return { kind: "ignored", eventId: event.id, stripeType: event.type };
  }
  return normaliseStripeEvent(
    {
      id: event.id,
      type: event.type,
      created: event.created,
      data: { object: object as unknown as Record<string, unknown> },
    },
    subscriptionPriceMap(),
  );
}
