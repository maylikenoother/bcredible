import { describe, expect, it } from "vitest";
import {
  GEMINI_FALLBACK_MODEL,
  geminiGeneratePath,
  geminiInlineMime,
  inlineAudioPart,
  modelsToTry,
  shortGeminiError,
} from "@/lib/gemini/request";
import { canRecordAgain } from "@/lib/retake";

describe("gemini request", () => {
  it("builds a generateContent path without a key and without a double version", () => {
    expect(geminiGeneratePath("https://generativelanguage.googleapis.com", "gemini-2.5-flash")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    );
    expect(geminiGeneratePath("https://generativelanguage.googleapis.com/v1beta/", "gemini-3.5-flash-lite")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    );
    expect(geminiGeneratePath("https://generativelanguage.googleapis.com", "gemini-2.5-flash")).not.toContain("key=");
  });

  it("tries the configured model, then the current flash model after a 404", () => {
    expect(modelsToTry("gemini-2.5-flash")).toEqual(["gemini-2.5-flash", GEMINI_FALLBACK_MODEL]);
    expect(modelsToTry(GEMINI_FALLBACK_MODEL)).toEqual([GEMINI_FALLBACK_MODEL]);
    expect(modelsToTry("  ")).toEqual([GEMINI_FALLBACK_MODEL]);
  });

  it("sends an audio mime Gemini accepts", () => {
    expect(geminiInlineMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(geminiInlineMime("audio/mp4")).toBe("audio/mp4");
    expect(geminiInlineMime("audio/ogg")).toBe("audio/ogg");
    expect(geminiInlineMime("video/mp4")).toBe("video/mp4");
    const part = inlineAudioPart("abc", "audio/webm;codecs=opus");
    expect(part).toEqual({ inlineData: { mimeType: "audio/webm", data: "abc" } });
  });

  it("keeps a model error short and strips a key", () => {
    const text = shortGeminiError(JSON.stringify({
      error: { message: "models/gemini-2.5-flash is not found. See https://example.test/docs?key=secret" },
    }));
    expect(text).toContain("not found");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("http");
  });
});

describe("retake", () => {
  it("lets practice record again and gives a mock one replacement", () => {
    expect(canRecordAgain("practice", 4)).toBe(true);
    expect(canRecordAgain("mock", 1)).toBe(true);
    expect(canRecordAgain("trial", 1)).toBe(true);
    expect(canRecordAgain("mock", 2)).toBe(false);
    expect(canRecordAgain("trial", 2)).toBe(false);
  });
});
