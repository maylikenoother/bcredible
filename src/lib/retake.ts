export type InterviewMode = "trial" | "practice" | "mock";

// Practice can be recorded again as often as needed. A mock or the free question
// can replace the saved take once.
export function canRecordAgain(mode: InterviewMode, savedTakes: number): boolean {
  if (mode === "practice") return true;
  return savedTakes < 2;
}
