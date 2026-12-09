import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normaliseStripeEvent } from "@/lib/billing/events";
import {
  accessIsOpen,
  applyBillingChange,
  presentSubscription,
  sessionsLeft,
  type BillingChange,
  type StoredSubscription,
} from "@/lib/billing/state";

const prices = {
  price_one: "one_session" as const,
  price_two: "two_sessions" as const,
  price_unlimited: "unlimited" as const,
};

const PERIOD_A_START = "2026-01-01T00:00:00.000Z";
const PERIOD_A_END = "2026-02-01T00:00:00.000Z";
const PERIOD_B_START = "2026-02-01T00:00:00.000Z";
const PERIOD_B_END = "2026-03-01T00:00:00.000Z";
const DURING_A = new Date("2026-01-15T00:00:00.000Z");
const AFTER_A = new Date("2026-02-02T00:00:00.000Z");

function stored(overrides: Partial<StoredSubscription> = {}): StoredSubscription {
  return {
    userId: "user_1",
    customerId: "cus_1",
    subscriptionId: "sub_1",
    planCode: "one_session",
    status: "active",
    periodStart: PERIOD_A_START,
    periodEnd: PERIOD_A_END,
    cancelAtPeriodEnd: false,
    allowance: 1,
    sessionsUsed: 0,
    eventCreated: 100,
    ...overrides,
  };
}

function snapshot(overrides: Partial<Extract<BillingChange, { kind: "snapshot" }>> = {}): Extract<BillingChange, { kind: "snapshot" }> {
  return {
    kind: "snapshot",
    eventCreated: 200,
    customerId: "cus_1",
    subscriptionId: "sub_1",
    userId: "user_1",
    status: "active",
    plan: { code: "one_session", allowance: 1 },
    periodStart: PERIOD_A_START,
    periodEnd: PERIOD_A_END,
    cancelAtPeriodEnd: false,
    paidPeriod: true,
    keepCancelFlag: false,
    ...overrides,
  };
}

describe("subscription access", () => {
  it("keeps a canceled or unpaid subscription until the period ends", () => {
    const canceled = { status: "canceled", periodEnd: PERIOD_A_END, allowance: 2, sessionsUsed: 1 };
    expect(accessIsOpen(canceled, DURING_A)).toBe(true);
    expect(sessionsLeft(canceled, DURING_A)).toBe(1);
    expect(accessIsOpen(canceled, AFTER_A)).toBe(false);
    expect(sessionsLeft(canceled, AFTER_A)).toBe(0);

    const unpaid = { status: "unpaid", periodEnd: PERIOD_A_END, allowance: 1, sessionsUsed: 0 };
    expect(sessionsLeft(unpaid, DURING_A)).toBe(1);
    expect(sessionsLeft(unpaid, AFTER_A)).toBe(0);
    expect(accessIsOpen({ status: "incomplete", periodEnd: PERIOD_A_END }, DURING_A)).toBe(false);
  });

  it("treats a null allowance as unlimited and stops a used-up allowance", () => {
    const unlimited = { status: "active", periodEnd: PERIOD_A_END, allowance: null, sessionsUsed: 4 };
    expect(sessionsLeft(unlimited, DURING_A)).toBeNull();
    const usedUp = { status: "active", periodEnd: PERIOD_A_END, allowance: 1, sessionsUsed: 1 };
    expect(sessionsLeft(usedUp, DURING_A)).toBe(0);
    const view = presentSubscription([
      {
        status: "active",
        periodEnd: PERIOD_A_END,
        cancelAtPeriodEnd: false,
        allowance: null,
        sessionsUsed: 4,
        planCode: "unlimited",
        customerId: "cus_1",
      },
    ], null, DURING_A);
    expect(view.unlimited).toBe(true);
    expect(view.current).toBe(true);
    expect(view.planName).toBe("Unlimited");
  });
});

describe("subscription periods", () => {
  it("resets the allowance when a paid invoice opens a new period", () => {
    const previous = stored({ sessionsUsed: 1 });
    const applied = applyBillingChange(previous, snapshot({
      eventCreated: 300,
      periodStart: PERIOD_B_START,
      periodEnd: PERIOD_B_END,
      keepCancelFlag: true,
    }));
    expect(applied?.resetUsage).toBe(true);
    expect(applied?.record.sessionsUsed).toBe(0);
    expect(applied?.record.periodEnd).toBe(PERIOD_B_END);
    expect(sessionsLeft({
      status: applied?.record.status ?? "active",
      periodEnd: applied?.record.periodEnd ?? null,
      allowance: applied?.record.allowance ?? 0,
      sessionsUsed: applied?.record.sessionsUsed ?? 0,
    }, new Date("2026-02-10T00:00:00.000Z"))).toBe(1);
  });

  it("does not reset usage for another event in the same period", () => {
    const previous = stored({ sessionsUsed: 1, cancelAtPeriodEnd: true });
    const applied = applyBillingChange(previous, snapshot({ keepCancelFlag: true }));
    expect(applied?.resetUsage).toBe(false);
    expect(applied?.record.sessionsUsed).toBe(1);
    expect(applied?.record.cancelAtPeriodEnd).toBe(true);
  });

  it("marks a failed renewal past due without a new allowance or a longer period", () => {
    const previous = stored({ sessionsUsed: 1 });
    const failed = applyBillingChange(previous, {
      kind: "payment_failed",
      eventCreated: 250,
      customerId: "cus_1",
      subscriptionId: "sub_1",
      userId: "user_1",
    });
    expect(failed?.record.status).toBe("past_due");
    expect(failed?.resetUsage).toBe(false);
    expect(failed?.record.sessionsUsed).toBe(1);
    expect(failed?.record.periodEnd).toBe(PERIOD_A_END);

    const extended = applyBillingChange(failed?.record ?? previous, snapshot({
      status: "past_due",
      paidPeriod: false,
      eventCreated: 260,
      periodStart: PERIOD_B_START,
      periodEnd: PERIOD_B_END,
    }));
    expect(extended?.resetUsage).toBe(false);
    expect(extended?.record.periodEnd).toBe(PERIOD_A_END);
    expect(extended?.record.sessionsUsed).toBe(1);
    expect(sessionsLeft(extended?.record ?? previous, AFTER_A)).toBe(0);
  });

  it("raises the allowance on an upgrade without wiping sessions already used", () => {
    const applied = applyBillingChange(stored({ sessionsUsed: 1 }), snapshot({
      plan: { code: "two_sessions", allowance: 2 },
    }));
    expect(applied?.resetUsage).toBe(false);
    expect(applied?.setAllowance).toBe(true);
    expect(applied?.record.allowance).toBe(2);
    expect(applied?.record.sessionsUsed).toBe(1);
    expect(sessionsLeft(applied?.record ?? stored(), DURING_A)).toBe(1);
  });

  it("ignores an older event unless it pays for a later period", () => {
    const previous = stored({ eventCreated: 500, status: "past_due", sessionsUsed: 1 });
    const stale = applyBillingChange(previous, snapshot({ eventCreated: 100, status: "active" }));
    expect(stale?.skip).toBe(true);
    expect(stale?.record.status).toBe("past_due");

    const latePayment = applyBillingChange(previous, snapshot({
      eventCreated: 100,
      periodStart: PERIOD_B_START,
      periodEnd: PERIOD_B_END,
    }));
    expect(latePayment?.skip).toBe(false);
    expect(latePayment?.resetUsage).toBe(true);
    expect(latePayment?.record.status).toBe("active");
    expect(latePayment?.record.periodStart).toBe(PERIOD_B_START);
  });

  it("does not grant access from a payment failure before any subscription exists", () => {
    expect(applyBillingChange(null, {
      kind: "payment_failed",
      eventCreated: 10,
      customerId: "cus_1",
      subscriptionId: "sub_1",
      userId: "user_1",
    })).toBeNull();
  });
});

describe("stripe subscription payloads", () => {
  const start = Date.parse(PERIOD_A_START) / 1000;
  const end = Date.parse(PERIOD_A_END) / 1000;

  it("reads the billing period from the subscription item and the price id", () => {
    const event = normaliseStripeEvent({
      id: "evt_sub",
      type: "customer.subscription.updated",
      created: 200,
      data: {
        object: {
          id: "sub_1",
          status: "active",
          customer: "cus_1",
          cancel_at_period_end: true,
          metadata: { user_id: "user_1" },
          items: {
            data: [{
              price: { id: "price_unlimited" },
              current_period_start: start,
              current_period_end: end,
            }],
          },
        },
      },
    }, prices);
    expect(event.kind).toBe("subscription_sync");
    if (event.kind !== "subscription_sync") return;
    expect(event.change.plan).toEqual({ code: "unlimited", allowance: null });
    expect(event.change.periodEnd).toBe(PERIOD_A_END);
    expect(event.change.cancelAtPeriodEnd).toBe(true);
    expect(event.change.paidPeriod).toBe(true);
    expect(event.change.userId).toBe("user_1");
  });

  it("falls back to the plan code when the price id is not one of ours", () => {
    const event = normaliseStripeEvent({
      id: "evt_sub",
      type: "customer.subscription.created",
      created: 200,
      data: {
        object: {
          id: "sub_1",
          status: "active",
          customer: { id: "cus_1" },
          metadata: { user_id: "user_1", plan_code: "two_sessions" },
          items: { data: [{ price: { id: "price_unknown" }, current_period_start: start, current_period_end: end }] },
        },
      },
    }, prices);
    if (event.kind !== "subscription_sync") throw new Error("expected a subscription");
    expect(event.change.plan).toEqual({ code: "two_sessions", allowance: 2 });
    expect(event.change.customerId).toBe("cus_1");
  });

  it("reads a paid invoice from the newer invoice shape and resets on apply", () => {
    const event = normaliseStripeEvent({
      id: "evt_in",
      type: "invoice.paid",
      created: 400,
      data: {
        object: {
          id: "in_1",
          customer: "cus_1",
          parent: {
            type: "subscription_details",
            subscription_details: { subscription: "sub_1", metadata: { user_id: "user_1", plan_code: "one_session" } },
          },
          lines: {
            data: [{
              period: { start: Date.parse(PERIOD_B_START) / 1000, end: Date.parse(PERIOD_B_END) / 1000 },
              pricing: { price_details: { price: "price_one" } },
            }],
          },
        },
      },
    }, prices);
    expect(event.kind).toBe("invoice_paid");
    if (event.kind !== "invoice_paid") return;
    expect(event.change.subscriptionId).toBe("sub_1");
    expect(event.change.paidPeriod).toBe(true);
    expect(event.change.keepCancelFlag).toBe(true);
    const applied = applyBillingChange(stored({ sessionsUsed: 1, cancelAtPeriodEnd: true }), event.change);
    expect(applied?.resetUsage).toBe(true);
    expect(applied?.record.cancelAtPeriodEnd).toBe(true);
    expect(applied?.record.status).toBe("active");
  });

  it("does not treat a failed invoice with no subscription as a billing change", () => {
    expect(normaliseStripeEvent({
      id: "evt_fail",
      type: "invoice.payment_failed",
      data: { object: { id: "in_2", customer: "cus_1" } },
    }).kind).toBe("ignored");
  });

  it("closes access when the first payment never completes", () => {
    const event = normaliseStripeEvent({
      id: "evt_dead",
      type: "customer.subscription.deleted",
      created: end,
      data: {
        object: {
          id: "sub_1",
          status: "incomplete_expired",
          customer: "cus_1",
          ended_at: end,
          metadata: { user_id: "user_1" },
          items: { data: [{ current_period_end: Date.parse(PERIOD_B_END) / 1000 }] },
        },
      },
    }, prices);
    if (event.kind !== "subscription_deleted") throw new Error("expected a deletion");
    expect(event.change.periodEnd).toBe("1970-01-01T00:00:00.000Z");
    const applied = applyBillingChange(null, event.change);
    expect(applied?.record.status).toBe("canceled");
    expect(accessIsOpen(applied?.record ?? { status: "canceled", periodEnd: null }, DURING_A)).toBe(false);
  });
});

describe("monthly subscription migration", () => {
  const sql = readFileSync("supabase/migrations/20261209170000_monthly_subscriptions.sql", "utf8").toLowerCase();

  it("protects the customer link and keeps the write functions on the server", () => {
    expect(sql).toContain("alter table public.billing_customers enable row level security");
    expect(sql).toContain("revoke all on function public.save_subscription(text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, boolean, timestamptz) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.save_subscription(text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, boolean, timestamptz) to service_role");
    expect(sql).toContain("revoke all on function public.consume_mock_credit(text) from public, anon, authenticated");
    expect(sql).toContain("session_allowance");
    expect(sql).toContain("sessions_used");
    expect(sql).toContain("current_period_end > now()");
    expect(sql).toContain("'unlimited'");
    expect(sql).toContain("stripe_price_unlimited");
  });

  it("does not keep the removed five-session price id", () => {
    const files = ["src", ".env.example", "README.md"].flatMap((entry) => entry.endsWith(".md") || entry.startsWith(".") ? [entry] : walk(entry));
    for (const file of files) {
      if (!file.endsWith(".ts") && !file.endsWith(".tsx") && !file.endsWith(".md") && file !== ".env.example") continue;
      expect(readFileSync(file, "utf8"), file).not.toContain("STRIPE_PRICE_FIVE");
    }
  });
});

function walk(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}
