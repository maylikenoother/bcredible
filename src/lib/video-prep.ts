import "server-only";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export async function downscaleVideo(bytes: Buffer): Promise<{ bytes: Buffer; mime: string } | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "bcredible-"));
  const input = path.join(dir, "in.bin");
  const output = path.join(dir, "out.mp4");
  try {
    await writeFile(input, bytes);
    const code = await runFfmpeg([
      "-y",
      "-i",
      input,
      "-vf",
      "scale=640:-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "32",
      "-c:a",
      "aac",
      "-b:a",
      "48k",
      "-movflags",
      "+faststart",
      "-t",
      "120",
      output,
    ]);
    if (code !== 0) return null;
    const shrunk = await readFile(output);
    if (shrunk.length === 0) return null;
    return { bytes: shrunk, mime: "video/mp4" };
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runFfmpeg(args: string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}
