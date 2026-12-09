import { describe, expect, it } from "vitest";
import { answerPayloadSchema } from "@/lib/validation";

const questionId = "11111111-1111-4111-8111-111111111111";

describe("recorded answer payload", () => {
  it("accepts fractional timer values from a recording and rounds them", () => {
    const parsed = answerPayloadSchema.safeParse({
      sessionQuestionId: questionId,
      durationMs: 90_000,
      speechDelayMs: 1840.6,
      longestSilenceMs: 320.2,
      speakingRatio: 0.42,
      videoPath: "user_1/session/question.webm",
      audioMime: "audio/webm;codecs=opus",
      leftScreenCount: 0,
      replace: false,
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.speechDelayMs).toBe(1841);
    expect(parsed.data.longestSilenceMs).toBe(320);
    expect(parsed.data.audioMime).toBe("audio/webm");
  });

  it("still rejects a payload that is not an answer", () => {
    expect(answerPayloadSchema.safeParse(null).success).toBe(false);
    expect(answerPayloadSchema.safeParse({ sessionQuestionId: questionId, durationMs: -1, speechDelayMs: 0, longestSilenceMs: 0, speakingRatio: 0 }).success).toBe(false);
  });
});
