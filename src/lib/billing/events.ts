import { PLAN_CODES, type PlanCode } from "@/lib/plans";

export type NormalizedBillingEvent =
  | {
      kind: "checkout_completed";
      eventId: string;
      userId: string;
      planCode: PlanCode;
      checkoutId: string;
      paid: boolean;
    }
  | { kind: "ignored"; eventId: string };

export type StoredPack = {
  userId: string;
  provider: "stripe";
  providerCheckoutId: string;
  planCode: PlanCode;
  sessionsTotal: number;
  sessionsRemaining: number;
};

type PlanSessions = { code: PlanCode; sessions: number };

// A pack is stored only for a checkout that Stripe says is paid, and only if the plan in the
// checkout metadata matches a known plan. The success page never grants sessions by itself.
export function packFromCheckout(
  event: Extract<NormalizedBillingEvent, { kind: "checkout_completed" }>,
  plan: PlanSessions,
): StoredPack | null {
  if (!event.paid) return null;
  if (event.planCode !== plan.code) return null;
  if (!Number.isInteger(plan.sessions) || plan.sessions < 1) return null;
  return {
    userId: event.userId,
    provider: "stripe",
    providerCheckoutId: event.checkoutId,
    planCode: plan.code,
    sessionsTotal: plan.sessions,
    sessionsRemaining: plan.sessions,
  };
}

type StripeLikeEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function planCodeOf(value: unknown): PlanCode | null {
  return PLAN_CODES.includes(value as PlanCode) ? (value as PlanCode) : null;
}

export function normaliseStripeEvent(event: StripeLikeEvent): NormalizedBillingEvent {
  const object = event.data.object;
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const userId = asString(object.client_reference_id) ?? asString(metadata(object).user_id);
    const planCode = planCodeOf(metadata(object).plan_code);
    const checkoutId = asString(object.id);
    if (!userId || !planCode || !checkoutId || object.mode !== "payment") {
      return { kind: "ignored", eventId: event.id };
    }
    return {
      kind: "checkout_completed",
      eventId: event.id,
      userId,
      planCode,
      checkoutId,
      paid: object.payment_status === "paid",
    };
  }
  return { kind: "ignored", eventId: event.id };
}

function metadata(object: Record<string, unknown>): Record<string, unknown> {
  const value = object.metadata;
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
