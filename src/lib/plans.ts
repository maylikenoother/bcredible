// Monthly practice subscriptions. Each full interview (mock or practice) uses one
// session from the current billing period. A null allowance is unlimited.
export type PlanCode = "one_session" | "two_sessions" | "unlimited";

export type PublicPlan = {
  code: PlanCode;
  name: string;
  description: string;
  amountPence: number;
  currency: string;
  interval: "month";
  sessions: number | null;
  stripePriceEnv: "STRIPE_PRICE_SINGLE" | "STRIPE_PRICE_TWO" | "STRIPE_PRICE_UNLIMITED";
};

export const PLANS: PublicPlan[] = [
  {
    code: "one_session",
    name: "One session",
    description: "1 practice session each month, with feedback and a PDF report.",
    amountPence: 999,
    currency: "gbp",
    interval: "month",
    sessions: 1,
    stripePriceEnv: "STRIPE_PRICE_SINGLE",
  },
  {
    code: "two_sessions",
    name: "Up to 2 sessions",
    description: "Up to 2 practice sessions each month.",
    amountPence: 1699,
    currency: "gbp",
    interval: "month",
    sessions: 2,
    stripePriceEnv: "STRIPE_PRICE_TWO",
  },
  {
    code: "unlimited",
    name: "Unlimited",
    description: "Unlimited practice sessions each month.",
    amountPence: 2999,
    currency: "gbp",
    interval: "month",
    sessions: null,
    stripePriceEnv: "STRIPE_PRICE_UNLIMITED",
  },
];

export const PLAN_CODES = PLANS.map((plan) => plan.code) as [PlanCode, ...PlanCode[]];

export function formatPrice(amountPence: number, currency = "gbp"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(amountPence / 100);
}

export function formatMonthly(amountPence: number, currency = "gbp"): string {
  return `${formatPrice(amountPence, currency)}/month`;
}

export function sessionsLabel(sessions: number | null): string {
  if (sessions == null) return "Unlimited";
  return sessions === 1 ? "1 session" : `${sessions} sessions`;
}

export function planByCode(code: string): PublicPlan | undefined {
  return PLANS.find((plan) => plan.code === code);
}
