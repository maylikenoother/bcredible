// Individual practice packs. They are one-off purchases, not subscriptions.
// Every full interview session (mock or practice) uses one session from a pack.
export type PlanCode = "single_practice" | "two_practices" | "five_practices";

export type PublicPlan = {
  code: PlanCode;
  name: string;
  description: string;
  amountPence: number;
  currency: string;
  sessions: number;
  stripePriceEnv: string;
};

export const PLANS: PublicPlan[] = [
  {
    code: "single_practice",
    name: "One-off practice",
    description: "One full interview session with AI feedback and a PDF report.",
    amountPence: 999,
    currency: "gbp",
    sessions: 1,
    stripePriceEnv: "STRIPE_PRICE_SINGLE",
  },
  {
    code: "two_practices",
    name: "Up to 2 sessions",
    description: "Two full interview sessions, so you can practise again after the feedback.",
    amountPence: 1699,
    currency: "gbp",
    sessions: 2,
    stripePriceEnv: "STRIPE_PRICE_TWO",
  },
  {
    code: "five_practices",
    name: "Up to 5 sessions",
    description: "Five full interview sessions for the weeks before the real interview.",
    amountPence: 2999,
    currency: "gbp",
    sessions: 5,
    stripePriceEnv: "STRIPE_PRICE_FIVE",
  },
];

export const PLAN_CODES = PLANS.map((plan) => plan.code) as [PlanCode, ...PlanCode[]];

export function formatPrice(amountPence: number, currency = "gbp"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(amountPence / 100);
}

export function sessionsLabel(sessions: number): string {
  return sessions === 1 ? "1 session" : `${sessions} sessions`;
}

export function planByCode(code: string): PublicPlan | undefined {
  return PLANS.find((plan) => plan.code === code);
}
