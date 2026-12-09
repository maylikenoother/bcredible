export type SessionMode = "trial" | "practice" | "mock";

export type AccessDecision =
  | { ok: true; consume: "trial" | "credit" }
  | { ok: false; reason: "trial_used" | "no_sessions_left" };

// The free question is separate. Every other session uses one session from the
// current subscription period. null means the plan has no session cap.
export function decideAccess(input: {
  mode: SessionMode;
  trialConsumed: boolean;
  sessionsRemaining: number | null;
}): AccessDecision {
  if (input.mode === "trial") {
    return input.trialConsumed ? { ok: false, reason: "trial_used" } : { ok: true, consume: "trial" };
  }
  if (input.sessionsRemaining === null || input.sessionsRemaining > 0) return { ok: true, consume: "credit" };
  return { ok: false, reason: "no_sessions_left" };
}

export function accessMessage(reason: "trial_used" | "no_sessions_left"): string {
  if (reason === "trial_used") {
    return "The free question has already been used. Subscribe to run a full interview session.";
  }
  return "You have no practice sessions left this month. Subscribe on the Subscription page to run a full interview session. The free question stays available until it is used.";
}
