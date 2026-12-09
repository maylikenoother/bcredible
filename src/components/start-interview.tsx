"use client";

import { useState } from "react";
import Link from "next/link";
import { useApiFetch } from "@/lib/api-fetch";

const COUNTS = [4, 6, 8, 10] as const;

export function StartInterview({
  trialAvailable,
  sessionsRemaining,
  unlimited = false,
  answerSeconds,
}: {
  trialAvailable: boolean;
  sessionsRemaining: number;
  unlimited?: boolean;
  answerSeconds: number;
}) {
  const hasSessions = unlimited || sessionsRemaining > 0;
  const [mode, setMode] = useState<"trial" | "practice" | "mock">(trialAvailable ? "trial" : "mock");
  const [count, setCount] = useState<(typeof COUNTS)[number]>(8);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const apiFetch = useApiFetch();

  async function start() {
    setPending(true);
    setError("");
    const response = await apiFetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        questionCount: mode === "trial" ? 1 : count,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(typeof body.error === "string" && body.error.trim() ? body.error : "The interview could not be started.");
      setPending(false);
      return;
    }
    window.location.href = `/interview/${body.sessionId}`;
  }

  const sessionNote = unlimited
    ? "Included on the Unlimited plan."
    : hasSessions
      ? `Uses 1 of your ${sessionsRemaining} ${sessionsRemaining === 1 ? "session" : "sessions"} this month.`
      : "Needs a subscription.";

  return (
    <div className="stack">
      <fieldset className="stack">
        <legend>What do you want to run?</legend>
        <label className="check">
          <input type="radio" name="mode" checked={mode === "trial"} disabled={!trialAvailable} onChange={() => setMode("trial")} />
          <span>Free question. One timed answer and the full feedback. {trialAvailable ? "Still available." : "Already used."}</span>
        </label>
        <label className="check">
          <input type="radio" name="mode" checked={mode === "mock"} onChange={() => setMode("mock")} />
          <span>Mock interview. One replacement of a saved take, questions mixed, core topics included. {sessionNote}</span>
        </label>
        <label className="check">
          <input type="radio" name="mode" checked={mode === "practice"} onChange={() => setMode("practice")} />
          <span>Practice. Hints and re-record. {sessionNote}</span>
        </label>
      </fieldset>
      {mode !== "trial" ? (
        <label className="field">
          <span>Questions</span>
          <select value={count} onChange={(event) => setCount(Number(event.target.value) as (typeof COUNTS)[number])}>
            {COUNTS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      ) : null}
      <p className="small muted">Every question has the same time: {answerSeconds} seconds to answer.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="actions">
        <button className="btn btn-primary" type="button" disabled={pending || (mode !== "trial" && !hasSessions)} onClick={() => void start()}>
          {pending ? "Starting" : "Start now"}
        </button>
        {!hasSessions ? <Link className="btn btn-secondary" href="/billing">See subscriptions</Link> : null}
      </div>
    </div>
  );
}
