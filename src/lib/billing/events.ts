import { PLAN_CODES, planByCode, type PlanCode } from "@/lib/plans";
import { mapStripeStatus, type BillingChange, type PlanFacts } from "@/lib/billing/state";

export type PriceMap = Readonly<Record<string, PlanCode>>;

export type NormalizedBillingEvent =
  | { kind: "ignored"; eventId: string; stripeType: string }
  | {
      kind: "checkout_completed";
      eventId: string;
      stripeType: string;
      eventCreated: number;
      userId: string | null;
      customerId: string | null;
      subscriptionId: string | null;
      paid: boolean;
    }
  | { kind: "subscription_sync"; eventId: string; stripeType: string; change: Extract<BillingChange, { kind: "snapshot" }> }
  | { kind: "invoice_paid"; eventId: string; stripeType: string; change: Extract<BillingChange, { kind: "snapshot" }> }
  | { kind: "invoice_payment_failed"; eventId: string; stripeType: string; change: Extract<BillingChange, { kind: "payment_failed" }> }
  | { kind: "subscription_deleted"; eventId: string; stripeType: string; change: Extract<BillingChange, { kind: "deleted" }> };

type StripeLikeEvent = {
  id: string;
  type: string;
  created?: number;
  data: { object: Record<string, unknown> };
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function idOf(value: unknown): string | null {
  const direct = asString(value);
  if (direct) return direct;
  return asString(asRecord(value)?.id);
}

function metadata(object: Record<string, unknown>): Record<string, unknown> {
  return asRecord(object.metadata) ?? {};
}

function planCodeOf(value: unknown): PlanCode | null {
  return PLAN_CODES.includes(value as PlanCode) ? (value as PlanCode) : null;
}

function planFacts(code: PlanCode | null): PlanFacts | null {
  if (!code) return null;
  const plan = planByCode(code);
  if (!plan) return null;
  return { code: plan.code, allowance: plan.sessions };
}

function resolvePlan(priceId: string | null, metadataPlan: unknown, prices: PriceMap): PlanFacts | null {
  const fromPrice = priceId ? prices[priceId] : undefined;
  return planFacts(fromPrice ?? planCodeOf(metadataPlan));
}

function unixToIso(value: unknown): string | null {
  const seconds = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null;
  if (seconds == null || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

function eventCreated(event: StripeLikeEvent): number {
  return typeof event.created === "number" && Number.isFinite(event.created) ? event.created : 0;
}

function listData(value: unknown): Record<string, unknown>[] {
  const data = asRecord(value)?.data;
  if (!Array.isArray(data)) return [];
  return data.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

function priceIdOf(item: Record<string, unknown>): string | null {
  const price = item.price;
  const direct = idOf(price);
  if (direct) return direct;
  const details = asRecord(asRecord(item.pricing)?.price_details);
  return asString(details?.price);
}

function subscriptionPeriod(object: Record<string, unknown>): { start: string | null; end: string | null; priceId: string | null } {
  const topStart = unixToIso(object.current_period_start);
  const topEnd = unixToIso(object.current_period_end);
  for (const item of listData(object.items)) {
    const start = unixToIso(item.current_period_start) ?? topStart;
    const end = unixToIso(item.current_period_end) ?? topEnd;
    const priceId = priceIdOf(item);
    if (start || end || priceId) return { start, end, priceId };
  }
  return { start: topStart, end: topEnd, priceId: null };
}

function invoiceSubscriptionId(object: Record<string, unknown>): string | null {
  const direct = idOf(object.subscription);
  if (direct) return direct;
  const parent = asRecord(object.parent);
  const details = asRecord(parent?.subscription_details);
  const nested = idOf(details?.subscription);
  if (nested) return nested;
  for (const line of listData(object.lines)) {
    const lineSubscription = idOf(line.subscription);
    if (lineSubscription) return lineSubscription;
    const lineParent = asRecord(line.parent);
    const itemDetails = asRecord(lineParent?.subscription_item_details);
    const fromLine = idOf(itemDetails?.subscription);
    if (fromLine) return fromLine;
  }
  return null;
}

function invoicePeriod(object: Record<string, unknown>): { start: string | null; end: string | null; priceId: string | null } {
  for (const line of listData(object.lines)) {
    const period = asRecord(line.period);
    const start = unixToIso(period?.start);
    const end = unixToIso(period?.end);
    const priceId = priceIdOf(line);
    if (start && end) return { start, end, priceId };
  }
  return {
    start: unixToIso(object.period_start),
    end: unixToIso(object.period_end),
    priceId: null,
  };
}

function ignored(event: StripeLikeEvent): NormalizedBillingEvent {
  return { kind: "ignored", eventId: event.id, stripeType: event.type };
}

export function snapshotFromSubscription(
  object: Record<string, unknown>,
  eventCreatedSeconds: number,
  prices: PriceMap,
): Extract<BillingChange, { kind: "snapshot" }> | null {
  const subscriptionId = asString(object.id);
  const status = mapStripeStatus(object.status);
  if (!subscriptionId || !status) return null;
  const rawStatus = asString(object.status);
  const period = subscriptionPeriod(object);
  const meta = metadata(object);
  let periodEnd = period.end;
  if (rawStatus === "incomplete_expired") {
    // The first invoice never cleared, so a projected period end must not grant access.
    periodEnd = "1970-01-01T00:00:00.000Z";
  }
  return {
    kind: "snapshot",
    eventCreated: eventCreatedSeconds,
    customerId: idOf(object.customer),
    subscriptionId,
    userId: asString(meta.user_id),
    status,
    plan: resolvePlan(period.priceId, meta.plan_code, prices),
    periodStart: period.start,
    periodEnd,
    cancelAtPeriodEnd: object.cancel_at_period_end === true || (typeof object.cancel_at === "number" && object.cancel_at > eventCreatedSeconds),
    paidPeriod: rawStatus === "active" || rawStatus === "trialing",
    keepCancelFlag: false,
  };
}

export function normaliseStripeEvent(event: StripeLikeEvent, prices: PriceMap = {}): NormalizedBillingEvent {
  const object = event.data.object;
  const created = eventCreated(event);

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (object.mode !== "subscription") return ignored(event);
    const paid = event.type === "checkout.session.async_payment_succeeded"
      || object.payment_status === "paid"
      || object.payment_status === "no_payment_required";
    return {
      kind: "checkout_completed",
      eventId: event.id,
      stripeType: event.type,
      eventCreated: created,
      userId: asString(object.client_reference_id) ?? asString(metadata(object).user_id),
      customerId: idOf(object.customer),
      subscriptionId: idOf(object.subscription),
      paid,
    };
  }

  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") {
    const change = snapshotFromSubscription(object, created, prices);
    if (!change) return ignored(event);
    return { kind: "subscription_sync", eventId: event.id, stripeType: event.type, change };
  }

  if (event.type === "customer.subscription.deleted") {
    const subscriptionId = asString(object.id);
    const status = mapStripeStatus(object.status);
    if (!subscriptionId || !status) return ignored(event);
    const period = subscriptionPeriod(object);
    const meta = metadata(object);
    const rawStatus = asString(object.status);
    const periodEnd = rawStatus === "incomplete_expired" ? "1970-01-01T00:00:00.000Z" : period.end;
    return {
      kind: "subscription_deleted",
      eventId: event.id,
      stripeType: event.type,
      change: {
        kind: "deleted",
        eventCreated: created,
        customerId: idOf(object.customer),
        subscriptionId,
        userId: asString(meta.user_id),
        periodStart: period.start,
        periodEnd,
        plan: resolvePlan(period.priceId, meta.plan_code, prices),
      },
    };
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const subscriptionId = invoiceSubscriptionId(object);
    const customerId = idOf(object.customer);
    if (!subscriptionId) return ignored(event);
    const parentMeta = asRecord(asRecord(object.parent)?.subscription_details);
    const meta = { ...metadata(object), ...(asRecord(parentMeta?.metadata) ?? {}) };
    const userId = asString(meta.user_id);
    if (event.type === "invoice.payment_failed") {
      return {
        kind: "invoice_payment_failed",
        eventId: event.id,
        stripeType: event.type,
        change: {
          kind: "payment_failed",
          eventCreated: created,
          customerId,
          subscriptionId,
          userId,
        },
      };
    }
    const period = invoicePeriod(object);
    return {
      kind: "invoice_paid",
      eventId: event.id,
      stripeType: event.type,
      change: {
        kind: "snapshot",
        eventCreated: created,
        customerId,
        subscriptionId,
        userId,
        status: "active",
        plan: resolvePlan(period.priceId, meta.plan_code, prices),
        periodStart: period.start,
        periodEnd: period.end,
        cancelAtPeriodEnd: false,
        paidPeriod: true,
        keepCancelFlag: true,
      },
    };
  }

  return ignored(event);
}
