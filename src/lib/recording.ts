// Choosing a recording format and explaining why a capture failed.
// Chrome records WebM. Safari records MP4. Bitrate hints are optional: some browsers
// accept the mime type and then reject the bitrate fields.

export const VIDEO_MIME_CANDIDATES = [
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm",
  "video/mp4",
];

export const AUDIO_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
];

export type RecorderOptions = {
  mimeType?: string;
  videoBitsPerSecond?: number;
  audioBitsPerSecond?: number;
};

export type RecordingSupport = {
  mediaRecorder: boolean;
  getUserMedia: boolean;
};

export type AudioTrack = { clone?: () => unknown };

type RecordableStream = {
  getAudioTracks: () => AudioTrack[];
};

export function typingIsOnlyOption(support: RecordingSupport): boolean {
  return !support.mediaRecorder || !support.getUserMedia;
}

export function pickMime(candidates: readonly string[], isSupported: (mime: string) => boolean): string {
  return candidates.find((candidate) => isSupported(candidate)) ?? "";
}

export function recorderOptionAttempts(mime: string, kind: "video" | "audio"): RecorderOptions[] {
  if (!mime) return [{}];
  if (kind === "video") {
    return [
      { mimeType: mime, videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 },
      { mimeType: mime },
      {},
    ];
  }
  return [
    { mimeType: mime, audioBitsPerSecond: 32_000 },
    { mimeType: mime },
    {},
  ];
}

export function createMediaRecorder<T>(
  stream: RecordableStream,
  mime: string,
  kind: "video" | "audio",
  construct: (stream: RecordableStream, options?: RecorderOptions) => T,
): T {
  let lastError: unknown;
  for (const options of recorderOptionAttempts(mime, kind)) {
    try {
      return construct(stream, Object.keys(options).length > 0 ? options : undefined);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof Error) throw lastError;
  throw new Error("recording-unsupported");
}

export function audioOnlyStream(stream: RecordableStream, create: (tracks: AudioTrack[]) => RecordableStream): RecordableStream | null {
  const tracks = stream.getAudioTracks();
  if (tracks.length === 0) return null;
  const clones = tracks.map((track) => (typeof track.clone === "function" ? track.clone() : track));
  return create(clones as AudioTrack[]);
}

export function openCapture<T>(
  stream: RecordableStream,
  deps: {
    isTypeSupported: (mime: string) => boolean;
    construct: (stream: RecordableStream, options?: RecorderOptions) => T;
    audioStream: (tracks: AudioTrack[]) => RecordableStream;
  },
): { video: T; audio: T | null; videoMime: string; audioMime: string } {
  const videoMime = pickMime(VIDEO_MIME_CANDIDATES, deps.isTypeSupported);
  const audioMime = pickMime(AUDIO_MIME_CANDIDATES, deps.isTypeSupported);
  const video = createMediaRecorder(stream, videoMime, "video", deps.construct);
  const audioSource = audioOnlyStream(stream, deps.audioStream);
  if (!audioSource) return { video, audio: null, videoMime, audioMime };
  try {
    const audio = createMediaRecorder(audioSource, audioMime, "audio", deps.construct);
    return { video, audio, videoMime, audioMime };
  } catch {
    return { video, audio: null, videoMime, audioMime };
  }
}

export function mediaFailureReason(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "The browser blocked the camera or microphone. Allow access for this site, then press Record now. Typing is only a fallback.";
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return "The camera is busy, often because the check just released it. Press Record now to open it again. Typing is only a fallback.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera or microphone was found. Connect one and press Record now, or type this answer.";
  }
  if (name === "NotSupportedError" || message === "recording-unsupported") {
    return "This browser could not start a video recording. Try Chrome or Safari, or type this answer.";
  }
  return "Recording could not start. Press Record now to try again. Typing is only a fallback if the camera stays unavailable.";
}

export function uploadContentType(blobType: string): string {
  const type = blobType.toLowerCase();
  if (type.startsWith("audio/") && type.includes("mp4")) return "audio/mp4";
  if (type.startsWith("audio/")) return "audio/webm";
  if (type.includes("mp4")) return "video/mp4";
  return "video/webm";
}

export function recordingExtension(contentType: string): "mp4" | "webm" {
  return contentType.includes("mp4") ? "mp4" : "webm";
}

export function storageFailureReason(message: string): string {
  if (/row-level security|unauthorized|jwt|not authorized|permission/i.test(message)) {
    return "The recording was blocked by storage permissions. Sign in again, then try saving.";
  }
  if (/mime|content type|invalid/i.test(message)) {
    return "Storage rejected the recording format. Try recording again.";
  }
  return "The recording could not be uploaded. Stay on this page and try again.";
}
