export const REFERRAL_SOURCES = [
  { value: "agent", label: "Agent" },
  { value: "university", label: "University" },
  { value: "other_organisation", label: "Other organisation" },
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number]["value"];
