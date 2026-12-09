// The generateContent path and the mime types the model accepts for an inline recording.
// GEMINI_MODEL is tried first. A retired id such as gemini-2.5-flash returns 404 for
// projects that never used it, so the call is repeated with the current flash model.

export const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

const AUDIO_MIME = new Set(["audio/webm", "audio/mp4", "audio/ogg"]);

export function geminiGeneratePath(base: string, model: string): string {
  let root = base.trim().replace(/\/+$/, "");
  root = root.replace(/\/v1beta\/models$/i, "").replace(/\/v1beta$/i, "");
  const id = model.trim() || GEMINI_FALLBACK_MODEL;
  return `${root}/v1beta/models/${encodeURIComponent(id)}:generateContent`;
}

export function modelsToTry(configured: string | undefined): string[] {
  const primary = configured?.trim() || GEMINI_FALLBACK_MODEL;
  if (primary === GEMINI_FALLBACK_MODEL) return [primary];
  return [primary, GEMINI_FALLBACK_MODEL];
}

export function geminiInlineMime(mime: string | undefined): string {
  const type = (mime ?? "").toLowerCase().split(";")[0]?.trim() ?? "";
  if (type === "audio/mp4" || type === "audio/m4a" || type === "audio/aac" || type === "video/mp4") return type === "video/mp4" ? "video/mp4" : "audio/mp4";
  if (type === "audio/ogg" || type === "audio/opus") return "audio/ogg";
  if (type === "audio/webm" || type === "video/webm") return type;
  if (AUDIO_MIME.has(type)) return type;
  return "audio/webm";
}

export function shortGeminiError(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    const message = parsed.error?.message ?? "";
    return message.replace(/key=[^&\s]+/gi, "key").replace(/https?:\/\/\S+/gi, "url").slice(0, 180);
  } catch {
    return "unreadable";
  }
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } };

export function inlineAudioPart(base64: string | undefined, mime: string | undefined): GeminiPart | null {
  if (!base64 || base64.length >= 5_500_000) return null;
  return { inlineData: { mimeType: geminiInlineMime(mime), data: base64 } };
}
