import { z } from "zod";
import { CATEGORIES } from "@/lib/categories";
import { REFERRAL_SOURCES, type ReferralSource } from "@/lib/referral";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

export const startSessionSchema = z.object({
  mode: z.enum(["trial", "practice", "mock"]),
  questionCount: z.union([z.literal(1), z.literal(4), z.literal(6), z.literal(8), z.literal(10)]),
  categories: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length).optional(),
});

// The browser timer reports fractional milliseconds. Round them; rejecting the fraction
// made every recorded answer fail before it could be scored.
const recordedMillis = z.number().finite().min(0).max(180_000).transform((value) => Math.round(value));

export const answerPayloadSchema = z.object({
  sessionQuestionId: uuid,
  transcript: z.string().max(8000).optional(),
  typedNotes: z.string().max(8000).optional(),
  durationMs: recordedMillis,
  speechDelayMs: recordedMillis,
  longestSilenceMs: recordedMillis,
  speakingRatio: z.number().finite().min(0).max(1),
  videoPath: z.string().max(500).optional(),
  audioBase64: z.string().max(6_000_000).optional(),
  audioMime: z.string().max(120).optional().transform((value) => value?.split(";")[0]?.slice(0, 80)),
  leftScreenCount: z.number().finite().min(0).max(50).optional().transform((value) => value == null ? value : Math.round(value)),
  replace: z.boolean().optional(),
});

const optionalUuid = z.union([z.literal(""), uuid]);

export const profileSchema = z.object({
  fullName: z.string().trim().max(120).optional().default(""),
  homeCountry: z.string().trim().max(80).optional().default(""),
  universityId: optionalUuid.optional().default(""),
  courseId: optionalUuid.optional().default(""),
  previousQualification: z.string().trim().max(300).optional().default(""),
  englishTest: z.string().trim().max(120).optional().default(""),
  accommodationPlan: z.string().trim().max(300).optional().default(""),
  accommodationCost: z.string().trim().max(20).optional().default(""),
  accommodationDistance: z.string().trim().max(160).optional().default(""),
  careerGoal: z.string().trim().max(400).optional().default(""),
  tuitionFee: z.string().trim().max(20).optional().default(""),
  depositPaid: z.string().trim().max(20).optional().default(""),
  sponsorName: z.string().trim().max(160).optional().default(""),
  sponsorOccupation: z.string().trim().max(160).optional().default(""),
  sponsorIncome: z.string().trim().max(40).optional().default(""),
  referralSource: z.enum(["", ...REFERRAL_SOURCES.map((source) => source.value)] as ["", ...ReferralSource[]]).optional().default(""),
  referralName: z.string().trim().max(160).optional().default(""),
});

export const factUpdateSchema = z.object({
  id: uuid,
  valueNumeric: z.string().trim().max(20).optional().default(""),
  valueText: z.string().trim().max(800).optional().default(""),
  sourceUrl: z.string().trim().max(400).optional().default(""),
  lastVerifiedOn: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional().default(""),
  needsVerification: z.boolean(),
  active: z.boolean(),
  notes: z.string().trim().max(800).optional().default(""),
});

export const deleteAccountSchema = z.object({
  confirm: z.literal("DELETE"),
});

export const consentSchema = z.object({
  kind: z.enum(["recording", "text_feedback", "terms"]),
  accepted: z.literal(true),
});

export function moneyOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const numeric = Number(trimmed.replace(/£/g, "").replace(/,/g, ""));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1_000_000) return null;
  return Math.round(numeric * 100) / 100;
}

// Sponsor income is always held in pounds. A number like 45000 or £45,000 is stored as £45,000.
// Anything that is not an amount in GBP returns null so the form can ask the student to correct it.
export function gbpAmountOrNull(value: string): string | null {
  const amount = moneyOrNull(value);
  if (amount == null) return null;
  return `£${amount.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
