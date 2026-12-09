import "server-only";
import { geminiEnv } from "@/lib/env";
import {
  answerFeedbackSchema,
  parseModelJson,
  reportNarrativeSchema,
  sanitiseFeedback,
  type AnswerFeedback,
  type ReportNarrative,
} from "@/lib/gemini/parse";
import { FILE_VIDEO_BYTES, parseDeliveryFeedback, videoSendPlan, type DeliveryFeedback } from "@/lib/gemini/delivery";
import {
  geminiGeneratePath,
  inlineAudioPart,
  modelsToTry,
  shortGeminiError,
  type GeminiPart,
} from "@/lib/gemini/request";
import { downscaleVideo } from "@/lib/video-prep";

const COACH_RULES = `You coach students who are rehearsing a UK university pre-CAS credibility interview.
You do not work for a university, for UK Visas and Immigration, or for Enroly.
Never say the student will pass, fail, receive a CAS, or be granted a visa.
Never judge honesty, personality, emotion, appearance, or accent.
Never invent fees, visa rules, or course facts. If a supplied fact is marked unverified, say it needs checking on the official page.
Give practical notes about whether the answer addresses the question and uses specific details.
Return JSON only.`;

export async function transcribeAndCoach(input: {
  question: string;
  profile: string;
  courseRecord: string;
  metrics: string;
  transcript: string | null;
  audioBase64?: string;
  audioMime?: string;
}): Promise<AnswerFeedback | null> {
  const parts: GeminiPart[] = [
    {
      text: `${COACH_RULES}

JSON keys: transcript (string), relevance (0-100), specificity (0-100), clarity (0-100), strengths (string[]), improvements (string[]), suggested_answer_outline (string[]), consistency_notes (string[]).
Each list has at most 4 items, each under 180 characters.
suggested_answer_outline is a list of prompts, not a script to memorise.
If audio is attached, write the words you can hear into transcript. If speech is unclear, leave transcript empty and say so in improvements.
If a transcript is already supplied, copy it into transcript unless audio clearly corrects a short gap.

Question: ${input.question}
Student profile (supplied by the student): ${input.profile}
Course record: ${input.courseRecord}
Delivery measurements: ${input.metrics}
Supplied transcript: ${input.transcript ?? "(none)"}`,
    },
  ];
  const audio = inlineAudioPart(input.audioBase64, input.audioMime);
  if (audio) parts.push(audio);
  const raw = await generate(parts);
  if (!raw) return null;
  const parsed = parseModelJson(raw, answerFeedbackSchema);
  return parsed ? sanitiseFeedback(parsed) : null;
}

export async function coachReport(input: { scores: string; excerpts: string }): Promise<ReportNarrative | null> {
  const raw = await generate([
    {
      text: `${COACH_RULES}

JSON keys: summary (string, max 700 characters), next_steps (string[], max 3).
The summary must describe practice performance only. Name the weakest area and one concrete thing to do next.
Do not write a model answer.

Scores: ${input.scores}
Excerpts: ${input.excerpts}`,
    },
  ]);
  if (!raw) return null;
  const parsed = parseModelJson(raw, reportNarrativeSchema);
  if (!parsed) return null;
  const summary = parsed.summary.replace(/\s+/g, " ").trim();
  if (/you will (pass|get)|visa will be|cas will be issued/i.test(summary)) return null;
  return {
    summary,
    next_steps: parsed.next_steps.map((step) => step.trim()).filter(Boolean).slice(0, 3),
  };
}

const DELIVERY_PROMPT = `You watch a practice recording of a student rehearsing a UK pre-CAS credibility interview.
This is practice feedback only. It does not predict a CAS, a visa, or an interview result.
Report only what can be seen or heard. Return JSON with a signals array.
Each item has signal, level (good, watch, or concern), observation (one sentence), and tip (one practical sentence, not a script).
Use only these signal names:
- eye_line: looking at the camera, or repeated glances off-screen or down
- off_camera_prompting: another voice, whispering, or long looks to one side before answering
- start_delay: delay before speech starts, and long silences
- scripted_delivery: a flat recital or word-perfect phrasing compared with natural speech
- room_quality: background noise, poor lighting, or the face out of frame
Do not judge emotion, honesty, personality, accent, ethnicity, or how the person looks.`;

export async function analyseDelivery(input: {
  video: Buffer;
  mime: string;
  speechDelayMs: number;
  longestSilenceMs: number;
  speakingRatio: number;
}): Promise<DeliveryFeedback | null> {
  const env = geminiEnv();
  if (!env) return null;
  const prepared = await prepareVideo(input.video, input.mime);
  if (!prepared) {
    console.error("delivery analysis failed", 413);
    return null;
  }
  const text = `${DELIVERY_PROMPT}
Measured timings in milliseconds: delay before speech ${input.speechDelayMs}, longest silence ${input.longestSilenceMs}, speaking ratio ${input.speakingRatio}.`;
  const media: GeminiPart = prepared.fileUri
    ? { fileData: { mimeType: prepared.mime, fileUri: prepared.fileUri } }
    : { inlineData: { mimeType: prepared.mime, data: prepared.base64 ?? "" } };
  const raw = await generate([{ text }, media], "status");
  if (!raw) return null;
  return parseDeliveryFeedback(raw);
}

async function prepareVideo(video: Buffer, mime: string): Promise<{ mime: string; base64?: string; fileUri?: string } | null> {
  let bytes = video;
  let type = mime;
  if (videoSendPlan(bytes.length) !== "inline") {
    const smaller = await downscaleVideo(bytes);
    if (smaller && smaller.bytes.length > 0 && smaller.bytes.length < bytes.length) {
      bytes = smaller.bytes;
      type = smaller.mime;
    }
  }
  const plan = videoSendPlan(bytes.length);
  if (plan === "inline") return { mime: type, base64: bytes.toString("base64") };
  if (plan === "skip" || bytes.length > FILE_VIDEO_BYTES) return null;
  const env = geminiEnv();
  if (!env) return null;
  const fileUri = await uploadGeminiFile(env.base, env.apiKey, bytes, type);
  if (!fileUri) return null;
  return { mime: type, fileUri };
}

async function uploadGeminiFile(base: string, apiKey: string, bytes: Buffer, mime: string): Promise<string | null> {
  const root = base.replace(/\/+$/, "").replace(/\/v1beta$/i, "");
  const start = await fetch(`${root}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.length),
      "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: "practice-answer" } }),
  });
  if (!start.ok) {
    console.error("delivery analysis failed", start.status);
    return null;
  }
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    console.error("delivery analysis failed", 502);
    return null;
  }
  const uploaded = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(bytes.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Uint8Array(bytes),
  });
  if (!uploaded.ok) {
    console.error("delivery analysis failed", uploaded.status);
    return null;
  }
  const body = await uploaded.json().catch(() => null) as { file?: { uri?: string; name?: string; state?: string } } | null;
  const uri = body?.file?.uri;
  if (!uri) {
    console.error("delivery analysis failed", 502);
    return null;
  }
  if (body?.file?.state === "PROCESSING" && body.file.name) {
    await waitForFile(root, apiKey, body.file.name);
  }
  return uri;
}

async function waitForFile(root: string, apiKey: string, name: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    const response = await fetch(`${root}/v1beta/${name}`, { headers: { "x-goog-api-key": apiKey } });
    if (!response.ok) return;
    const body = await response.json().catch(() => null) as { state?: string } | null;
    if (body?.state === "ACTIVE") return;
  }
}

async function generate(parts: GeminiPart[], failureLog: "detail" | "status" = "detail"): Promise<string | null> {
  const env = geminiEnv();
  if (!env) return null;
  const models = modelsToTry(env.model);
  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    const outcome = await generateWithModel(env.base, env.apiKey, model, parts, failureLog);
    if (outcome.ok) return outcome.text;
    if (outcome.status !== 404 || index === models.length - 1) return null;
  }
  return null;
}

async function generateWithModel(
  base: string,
  apiKey: string,
  model: string,
  parts: GeminiPart[],
  failureLog: "detail" | "status",
): Promise<{ ok: true; text: string | null } | { ok: false; status: number }> {
  const path = geminiGeneratePath(base, model);
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      if (failureLog === "status") console.error("delivery analysis failed", response.status);
      else {
        const detail = shortGeminiError(await response.text().catch(() => ""));
        console.error("gemini request failed", response.status, model, detail);
      }
      return { ok: false, status: response.status };
    }
    const body = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("\n") ?? "";
    return { ok: true, text: text || null };
  } catch (error) {
    if (failureLog === "status") console.error("delivery analysis failed", 0);
    else console.error("gemini request error", model, error instanceof Error ? error.name : "unknown");
    return { ok: false, status: 0 };
  }
}
