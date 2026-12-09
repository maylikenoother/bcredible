import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AUDIO_MIME_CANDIDATES,
  VIDEO_MIME_CANDIDATES,
  audioOnlyStream,
  mediaFailureReason,
  openCapture,
  pickMime,
  recorderOptionAttempts,
  recordingExtension,
  storageFailureReason,
  typingIsOnlyOption,
  uploadContentType,
  type RecorderOptions,
} from "@/lib/recording";

const chrome = (mime: string) => mime.includes("webm");
const safari = (mime: string) => mime === "video/mp4" || mime === "audio/mp4";

describe("recording formats", () => {
  it("uses WebM in Chrome and MP4 in Safari", () => {
    expect(pickMime(VIDEO_MIME_CANDIDATES, chrome)).toBe("video/webm;codecs=vp8,opus");
    expect(pickMime(AUDIO_MIME_CANDIDATES, chrome)).toBe("audio/webm;codecs=opus");
    expect(pickMime(VIDEO_MIME_CANDIDATES, safari)).toBe("video/mp4");
    expect(pickMime(AUDIO_MIME_CANDIDATES, safari)).toBe("audio/mp4");
    expect(pickMime(VIDEO_MIME_CANDIDATES, () => false)).toBe("");
  });

  it("drops bitrate options when the browser rejects them", () => {
    const attempts: RecorderOptions[] = [];
    const recorder = openCapture(
      { getAudioTracks: () => [{ clone: () => ({}) }] },
      {
        isTypeSupported: safari,
        construct: (_stream, options) => {
          attempts.push(options ?? {});
          if (options?.videoBitsPerSecond || options?.audioBitsPerSecond) {
            throw Object.assign(new Error("unsupported bitrate"), { name: "NotSupportedError" });
          }
          return { options };
        },
        audioStream: () => ({ getAudioTracks: () => [] }),
      },
    );
    expect(recorder.videoMime).toBe("video/mp4");
    expect(recorder.audioMime).toBe("audio/mp4");
    expect(recorder.video).toEqual({ options: { mimeType: "video/mp4" } });
    expect(recorder.audio).toEqual({ options: { mimeType: "audio/mp4" } });
    expect(attempts.some((options) => options.videoBitsPerSecond === 700_000)).toBe(true);
  });

  it("still records video when a second audio recorder cannot be created", () => {
    const source = { getAudioTracks: () => [{ clone: () => ({}) }] };
    const result = openCapture(source, {
      isTypeSupported: chrome,
      construct: (stream) => {
        if (stream !== source) throw new Error("audio recorder unavailable");
        return { kind: "video" };
      },
      audioStream: () => ({ getAudioTracks: () => [] }),
    });
    expect(result.video).toEqual({ kind: "video" });
    expect(result.audio).toBeNull();
    expect(result.videoMime).toContain("webm");
  });

  it("clones the microphone track so the camera stream stays open", () => {
    let cloned = false;
    const track = { clone: () => { cloned = true; return { cloned: true }; } };
    const isolated = audioOnlyStream({ getAudioTracks: () => [track] }, (tracks) => ({ tracks, getAudioTracks: () => tracks }));
    expect(cloned).toBe(true);
    expect(isolated?.getAudioTracks()).toEqual([{ cloned: true }]);
  });

  it("tries a plain mime type before giving up", () => {
    expect(recorderOptionAttempts("video/mp4", "video").map((options) => options.mimeType)).toEqual(["video/mp4", "video/mp4", undefined]);
    expect(recorderOptionAttempts("", "video")).toEqual([{}]);
  });
});

describe("recording failures", () => {
  it("keeps typing as a fallback and names the reason", () => {
    expect(typingIsOnlyOption({ mediaRecorder: true, getUserMedia: true })).toBe(false);
    expect(typingIsOnlyOption({ mediaRecorder: false, getUserMedia: true })).toBe(true);
    expect(mediaFailureReason(Object.assign(new Error("device busy"), { name: "NotReadableError" }))).toContain("Press Record now");
    expect(mediaFailureReason(Object.assign(new Error("blocked"), { name: "NotAllowedError" }))).toContain("blocked");
    expect(mediaFailureReason(new Error("recording-unsupported"))).toContain("Chrome or Safari");
  });

  it("sends a storage mime type the bucket accepts", () => {
    expect(uploadContentType("video/webm;codecs=vp8,opus")).toBe("video/webm");
    expect(uploadContentType("video/mp4")).toBe("video/mp4");
    expect(uploadContentType("audio/mp4")).toBe("audio/mp4");
    expect(recordingExtension("video/mp4")).toBe("mp4");
    expect(recordingExtension("video/webm")).toBe("webm");
    expect(storageFailureReason("new row violates row-level security")).toContain("storage permissions");
    expect(storageFailureReason("mime type not supported")).toContain("format");
  });
});

describe("interview does not switch to typing after a passed check", () => {
  const room = readFileSync("src/components/interview/room.tsx", "utf8");
  const check = readFileSync("src/components/device-check.tsx", "utf8");

  it("hands the open camera to the interview instead of releasing it", () => {
    expect(check).toContain("onCamera(stream)");
    expect(check).toContain("streamRef.current = null");
    expect(check).not.toContain("onCamera()");
  });

  it("does not turn a camera or recorder error into typed answers", () => {
    const cameraCatch = room.slice(room.indexOf('console.error("camera"'), room.indexOf("}, [phase, typedOnly]"));
    const recordCatch = room.slice(room.indexOf('console.error("recording"'), room.indexOf("} finally"));
    expect(cameraCatch).toContain("setAllowTypeFallback(true)");
    expect(cameraCatch).not.toContain("setTypedOnly");
    expect(recordCatch).toContain('setPhase("prep")');
    expect(recordCatch).not.toContain("setTypedOnly");
    expect(recordCatch).not.toContain('setPhase("type")');
  });
});
