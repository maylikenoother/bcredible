import { describe, expect, it } from "vitest";
import { answerScore } from "@/lib/scoring";
import {
  deliveryView,
  parseDeliveryFeedback,
  readStoredDelivery,
  videoSendPlan,
} from "@/lib/gemini/delivery";

const sample = `{
  "signals": [
    {"signal":"eye_line","level":"watch","observation":"The eyes leave the camera several times and look down.","tip":"Rest your notes out of sight and keep your eyes near the lens."},
    {"signal":"off_camera_prompting","level":"good","observation":"Only one voice is heard, with no whisper before the answer.","tip":"Keep the room to yourself for the real call."},
    {"signal":"start_delay","level":"concern","observation":"Speech starts after a long pause, then stops again.","tip":"Begin with the first point as soon as the question ends."},
    {"signal":"scripted_delivery","level":"watch","observation":"The wording is very even, like a passage read aloud.","tip":"Say one detail in the words you would use to a friend."},
    {"signal":"room_quality","level":"good","observation":"The face stays in frame and the room is quiet.","tip":"Keep the lamp in front of you, not behind."}
  ]
}`;

describe("delivery feedback", () => {
  it("parses the five observable signals", () => {
    const parsed = parseDeliveryFeedback(sample);
    expect(parsed?.practiceOnly).toBe(true);
    expect(parsed?.signals.map((item) => item.signal)).toEqual([
      "eye_line",
      "off_camera_prompting",
      "start_delay",
      "scripted_delivery",
      "room_quality",
    ]);
    expect(parsed?.signals[0].level).toBe("watch");
  });

  it("drops a judgement the model is not allowed to make", () => {
    const raw = sample.replace(
      "The eyes leave the camera several times and look down.",
      "The student looks dishonest and the accent sounds nervous.",
    );
    const parsed = parseDeliveryFeedback(raw);
    expect(parsed?.signals.some((item) => item.signal === "eye_line")).toBe(false);
    expect(parsed?.signals.length).toBe(4);
  });

  it("falls back when the model returns nothing useful", () => {
    expect(parseDeliveryFeedback("no json")).toBeNull();
    expect(deliveryView(null)).toEqual({ feedback: null, unavailable: true });
    expect(deliveryView(parseDeliveryFeedback('{"signals":[]}'))).toEqual({ feedback: null, unavailable: true });
    expect(readStoredDelivery({ delivery_feedback: { unavailable: true } })).toEqual({ feedback: null, unavailable: true });
    expect(readStoredDelivery(null)).toEqual({ feedback: null, unavailable: false });
  });

  it("keeps content ahead of delivery in the overall score", () => {
    expect(answerScore(80, 20)).toBe(62);
    expect(answerScore(80, 20)).toBeGreaterThan(answerScore(20, 80));
    expect(answerScore(100, 0)).toBe(70);
    expect(answerScore(0, 100)).toBe(30);
  });

  it("sends a short clip inline and a longer clip as a file", () => {
    expect(videoSendPlan(1_000_000)).toBe("inline");
    expect(videoSendPlan(8_000_000)).toBe("file");
    expect(videoSendPlan(21_000_000)).toBe("skip");
  });
});
