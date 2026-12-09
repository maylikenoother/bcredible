import { planByCode, type PlanCode } from "@/lib/plans";

export const SUBSCRIPTION_STATUSES = ["incomplete", "trialing", "active", "past_due", "canceled", "unpaid"] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

const ACCESS_STATUSES = new Set<SubscriptionStatus>(["active", "trialing", "past_due", "canceled", "unpaid"]);

export type PlanFacts = { code: PlanCode; allowance: number | null };

export type StoredSubscription = {
  userId: string;
  customerId: string | null;
  subscriptionId: string;
  planCode: PlanCode | null;
  status: SubscriptionStatus;
  periodStart: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  allowance: number | null;
  sessionsUsed: number;
  eventCreated: number;
};

export type BillingChange =
  | {
      kind: "snapshot";
      eventCreated: number;
      customerId: string | null;
      subscriptionId: string;
      userId: string | null;
      status: SubscriptionStatus;
      plan: PlanFacts | null;
      periodStart: string | null;
      periodEnd: string | null;
      cancelAtPeriodEnd: boolean;
      paidPeriod: boolean;
      // Invoices do not carry the cancel-at-period-end flag. Keep the stored value.
      keepCancelFlag: boolean;
    }
  | {
      kind: "payment_failed";
      eventCreated: number;
      customerId: string | null;
      subscriptionId: string;
      userId: string | null;
    }
  | {
      kind: "deleted";
      eventCreated: number;
      customerId: string | null;
      subscriptionId: string;
      userId: string | null;
      periodStart: string | null;
      periodEnd: string | null;
      plan: PlanFacts | null;
    };

export type ApplyResult = {
  record: StoredSubscription;
  resetUsage: boolean;
  setAllowance: boolean;
  skip: boolean;
};

export type SubscriptionSource = {
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  allowance: number | null;
  sessionsUsed: number;
  planCode: string | null;
  customerId: string | null;
};

export type SubscriptionView = {
  current: boolean;
  unlimited: boolean;
  remaining: number;
  allowance: number | null;
  planCode: PlanCode | null;
  planName: string | null;
  status: SubscriptionStatus | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  customerId: string | null;
};

export function isSubscriptionStatus(value: string): value is SubscriptionStatus {
  return (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

export function mapStripeStatus(value: unknown): SubscriptionStatus | null {
  if (value === "incomplete_expired") return "canceled";
  if (value === "paused") return "incomplete";
  if (typeof value === "string" && isSubscriptionStatus(value)) return value;
  return null;
}

export function periodIsAfter(next: string | null, previous: string | null): boolean {
  if (!next) return false;
  const nextMs = Date.parse(next);
  if (Number.isNaN(nextMs)) return false;
  if (!previous) return true;
  const previousMs = Date.parse(previous);
  if (Number.isNaN(previousMs)) return true;
  return nextMs > previousMs;
}

// Canceled and unpaid keep the period that was already paid. Access stops when that period ends.
export function accessIsOpen(input: { status: string; periodEnd: string | null }, now: Date): boolean {
  if (!isSubscriptionStatus(input.status) || !ACCESS_STATUSES.has(input.status)) return false;
  if (!input.periodEnd) return false;
  const end = Date.parse(input.periodEnd);
  if (Number.isNaN(end)) return false;
  return end > now.getTime();
}

// null means unlimited. 0 means the period is closed or the allowance is used up.
export function sessionsLeft(
  input: { status: string; periodEnd: string | null; allowance: number | null; sessionsUsed: number },
  now: Date,
): number | null {
  if (!accessIsOpen(input, now)) return 0;
  if (input.allowance == null) return null;
  return Math.max(0, input.allowance - input.sessionsUsed);
}

export function presentSubscription(rows: SubscriptionSource[], customerId: string | null, now: Date): SubscriptionView {
  const empty: SubscriptionView = {
    current: false,
    unlimited: false,
    remaining: 0,
    allowance: null,
    planCode: null,
    planName: null,
    status: null,
    periodEnd: null,
    cancelAtPeriodEnd: false,
    customerId,
  };
  if (rows.length === 0) return empty;
  const open = rows.filter((row) => accessIsOpen(row, now));
  const pool = open.length > 0 ? open : rows;
  const picked = pool
    .slice()
    .sort((a, b) => (Date.parse(b.periodEnd ?? "") || 0) - (Date.parse(a.periodEnd ?? "") || 0))[0];
  const plan = picked.planCode ? planByCode(picked.planCode) : undefined;
  const left = sessionsLeft(
    {
      status: picked.status,
      periodEnd: picked.periodEnd,
      allowance: picked.allowance,
      sessionsUsed: picked.sessionsUsed,
    },
    now,
  );
  const current = accessIsOpen(picked, now);
  return {
    current,
    unlimited: left === null,
    remaining: left === null ? 0 : left,
    allowance: picked.allowance,
    planCode: plan?.code ?? null,
    planName: plan?.name ?? null,
    status: isSubscriptionStatus(picked.status) ? picked.status : null,
    periodEnd: picked.periodEnd,
    cancelAtPeriodEnd: picked.cancelAtPeriodEnd,
    customerId: customerId ?? picked.customerId,
  };
}

function allowanceChoice(plan: PlanFacts | null, previous: StoredSubscription | null): { allowance: number | null; set: boolean } {
  if (plan) return { allowance: plan.allowance, set: true };
  if (previous) return { allowance: previous.allowance, set: false };
  return { allowance: 0, set: true };
}

function paidWindow(
  change: Extract<BillingChange, { kind: "snapshot" }>,
  previous: StoredSubscription | null,
): { periodStart: string | null; periodEnd: string | null; resetUsage: boolean } {
  if (!previous) {
    return { periodStart: change.periodStart, periodEnd: change.periodEnd, resetUsage: change.paidPeriod && Boolean(change.periodStart) };
  }
  if (change.paidPeriod && periodIsAfter(change.periodStart, previous.periodStart)) {
    return {
      periodStart: change.periodStart ?? previous.periodStart,
      periodEnd: change.periodEnd ?? previous.periodEnd,
      resetUsage: true,
    };
  }
  return {
    periodStart: previous.periodStart ?? change.periodStart,
    periodEnd: previous.periodEnd ?? change.periodEnd,
    resetUsage: false,
  };
}

export function applyBillingChange(previous: StoredSubscription | null, change: BillingChange): ApplyResult | null {
  const userId = previous?.userId ?? change.userId;
  if (!userId) return null;
  if (change.kind === "payment_failed" && !previous) return null;

  if (previous && change.eventCreated < previous.eventCreated) {
    if (change.kind === "snapshot" && change.paidPeriod && periodIsAfter(change.periodStart, previous.periodStart)) {
      const allowance = allowanceChoice(change.plan, previous);
      return {
        skip: false,
        resetUsage: true,
        setAllowance: allowance.set,
        record: {
          ...previous,
          customerId: change.customerId ?? previous.customerId,
          planCode: change.plan?.code ?? previous.planCode,
          allowance: allowance.set ? allowance.allowance : previous.allowance,
          periodStart: change.periodStart,
          periodEnd: change.periodEnd ?? previous.periodEnd,
          sessionsUsed: 0,
          status: previous.status === "canceled" ? "canceled" : "active",
        },
      };
    }
    return { skip: true, resetUsage: false, setAllowance: false, record: previous };
  }

  if (change.kind === "payment_failed") {
    const status = previous && (previous.status === "active" || previous.status === "trialing") ? "past_due" : previous?.status;
    if (!previous || !status) return null;
    return {
      skip: false,
      resetUsage: false,
      setAllowance: false,
      record: {
        ...previous,
        customerId: change.customerId ?? previous.customerId,
        status,
        eventCreated: change.eventCreated,
      },
    };
  }

  if (change.kind === "deleted") {
    const allowance = allowanceChoice(change.plan, previous);
    return {
      skip: false,
      resetUsage: false,
      setAllowance: allowance.set,
      record: {
        userId,
        customerId: change.customerId ?? previous?.customerId ?? null,
        subscriptionId: change.subscriptionId,
        planCode: change.plan?.code ?? previous?.planCode ?? null,
        status: "canceled",
        periodStart: change.periodStart ?? previous?.periodStart ?? null,
        periodEnd: change.periodEnd ?? previous?.periodEnd ?? null,
        cancelAtPeriodEnd: false,
        allowance: allowance.allowance,
        sessionsUsed: previous?.sessionsUsed ?? 0,
        eventCreated: change.eventCreated,
      },
    };
  }

  const allowance = allowanceChoice(change.plan, previous);
  const window = paidWindow(change, previous);
  return {
    skip: false,
    resetUsage: window.resetUsage,
    setAllowance: allowance.set,
    record: {
      userId,
      customerId: change.customerId ?? previous?.customerId ?? null,
      subscriptionId: change.subscriptionId,
      planCode: change.plan?.code ?? previous?.planCode ?? null,
      status: change.status,
      periodStart: window.periodStart,
      periodEnd: window.periodEnd,
      cancelAtPeriodEnd: change.keepCancelFlag ? (previous?.cancelAtPeriodEnd ?? false) : change.cancelAtPeriodEnd,
      allowance: allowance.allowance,
      sessionsUsed: window.resetUsage ? 0 : (previous?.sessionsUsed ?? 0),
      eventCreated: change.eventCreated,
    },
  };
}
