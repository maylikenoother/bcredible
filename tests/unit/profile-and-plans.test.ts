import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLANS, formatPrice } from "@/lib/plans";
import { gbpAmountOrNull, profileSchema } from "@/lib/validation";
import { ANSWER_SECONDS } from "@/lib/timing";

describe("practice packs", () => {
  it("offers the three individual packs at the agreed prices", () => {
    expect(PLANS.map((plan) => [plan.sessions, formatPrice(plan.amountPence)])).toEqual([
      [1, "£9.99"],
      [2, "£16.99"],
      [5, "£29.99"],
    ]);
  });

  it("uses one standard answer time for every question", () => {
    expect(ANSWER_SECONDS).toBe(90);
  });
});

describe("sponsor income in GBP", () => {
  it("stores an amount in pounds", () => {
    expect(gbpAmountOrNull("45000")).toBe("£45,000");
    expect(gbpAmountOrNull("£45,000")).toBe("£45,000");
    expect(gbpAmountOrNull("1250.5")).toBe("£1,250.5");
  });

  it("rejects text that is not an amount", () => {
    expect(gbpAmountOrNull("about 3 million naira")).toBeNull();
    expect(gbpAmountOrNull("-5")).toBeNull();
  });
});

describe("referral", () => {
  it("accepts agent, university and other organisation, or nothing", () => {
    for (const referralSource of ["", "agent", "university", "other_organisation"]) {
      expect(profileSchema.safeParse({ referralSource, referralName: "University of Lincoln" }).success).toBe(true);
    }
    expect(profileSchema.safeParse({ referralSource: "friend" }).success).toBe(false);
  });
});

describe("pack migration", () => {
  const sql = readFileSync("supabase/migrations/20261202200000_session_packs_and_referral.sql", "utf8").toLowerCase();

  it("protects the pack table and keeps the credit functions server-only", () => {
    expect(sql).toContain("alter table public.session_packs enable row level security");
    expect(sql).toContain("revoke all on function public.consume_session_credit(text) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.consume_session_credit(text) to service_role");
    expect(sql).toContain("provider_checkout_id text not null unique");
  });

  it("adds the referral columns", () => {
    expect(sql).toContain("add column if not exists referral_source text");
    expect(sql).toContain("add column if not exists referral_name text");
  });
});
