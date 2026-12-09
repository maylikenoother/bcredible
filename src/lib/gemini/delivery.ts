import { z } from "zod";
import { sanitiseCoachText } from "@/lib/gemini/parse";

export const DELIVERY_SIGNALS = [
  "eye_line",
  "off_camera_prompting",
  "start_delay",
  "scripted_delivery",
  "room_quality",
] as const;

export const DELIVERY_LEVELS = ["good", "watch", "concern"] as const;

const BANNED = /emotion|nervous|anxious|confident|personality|honesty|dishonest|\blie[sd]?\b|lying|accent|ethnicity|ethnic|\brace\b|racist|attractive|\bugly\b|skin tone/i;

export const deliverySignalSchema = z.object({
  signal: z.enum(DELIVERY_SIGNALS),
  level: z.enum(DELIVERY_LEVELS),
  observation: z.string().min(1).max(400),
  tip: z.string().min(1).max(400),
});

export const deliveryFeedbackSchema = z.object({
  signals: z.array(deliverySignalSchema).max(8),
});

export type DeliverySignal = z.infer<typeof deliverySignalSchema>;
export type DeliveryFeedback = {
  practiceOnly: true;
  signals: DeliverySignal[];
};

export const DELIVERY_LABELS: Record<(typeof DELIVERY_SIGNALS)[number], string> = {
  eye_line: "Eye line",
  off_camera_prompting: "Off-camera prompting",
  start_delay: "Starting to speak",
  scripted_delivery: "Sound of the answer",
  room_quality: "Sound and picture",
};

export function parseDeliveryFeedback(raw: string): DeliveryFeedback | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let json: unknown;
  try {
    json = JSON.parse(match[0]);
  } catch {
    return null;
  }
  const parsed = deliveryFeedbackSchema.safeParse(json);
  if (!parsed.success) return null;
  const signals = parsed.data.signals.flatMap((item) => {
    const observation = sanitiseCoachText(item.observation);
    const tip = sanitiseCoachText(item.tip);
    if (!observation || !tip || BANNED.test(observation) || BANNED.test(tip)) return [];
    return [{ ...item, observation, tip }];
  });
  if (signals.length === 0) return null;
  return { practiceOnly: true, signals };
}

export function readStoredDelivery(value: unknown): { feedback: DeliveryFeedback | null; unavailable: boolean } {
  if (!value || typeof value !== "object") return { feedback: null, unavailable: false };
  const stored = (value as { delivery_feedback?: unknown }).delivery_feedback;
  if (!stored || typeof stored !== "object") return { feedback: null, unavailable: false };
  if ("unavailable" in stored && (stored as { unavailable?: boolean }).unavailable === true) {
    return { feedback: null, unavailable: true };
  }
  const parsed = deliveryFeedbackSchema.safeParse(stored);
  if (!parsed.success) return { feedback: null, unavailable: true };
  const feedback = parseDeliveryFeedback(JSON.stringify(parsed.data));
  return deliveryView(feedback);
}

export function deliveryView(feedback: DeliveryFeedback | null): { feedback: DeliveryFeedback | null; unavailable: boolean } {
  if (!feedback) return { feedback: null, unavailable: true };
  return { feedback, unavailable: false };
}

export const INLINE_VIDEO_BYTES = 3_000_000;
export const FILE_VIDEO_BYTES = 20_000_000;

export function videoSendPlan(byteLength: number): "inline" | "file" | "skip" {
  if (byteLength <= INLINE_VIDEO_BYTES) return "inline";
  if (byteLength <= FILE_VIDEO_BYTES) return "file";
  return "skip";
}
