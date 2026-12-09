"use client";

import { useState } from "react";
import { useApiFetch } from "@/lib/api-fetch";
import type { PlanCode } from "@/lib/plans";

export function CheckoutButton({ planCode, label }: { planCode: PlanCode; label: string }) {
  const apiFetch = useApiFetch();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    setError("");
    const response = await apiFetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planCode }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || typeof body.url !== "string") {
      setError(typeof body.error === "string" && body.error.trim() ? body.error : "Checkout could not be started.");
      setPending(false);
      return;
    }
    window.location.href = body.url;
  }

  return (
    <div className="stack">
      <button className="btn btn-primary" type="button" disabled={pending} onClick={() => void start()}>{pending ? "Opening Stripe" : label}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  );
}

export function ManageBillingButton({ label = "Manage subscription" }: { label?: string }) {
  const apiFetch = useApiFetch();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function open() {
    setPending(true);
    setError("");
    const response = await apiFetch("/api/billing/portal", { method: "POST" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || typeof body.url !== "string") {
      setError(typeof body.error === "string" && body.error.trim() ? body.error : "The billing portal could not be opened.");
      setPending(false);
      return;
    }
    window.location.href = body.url;
  }

  return (
    <div className="stack">
      <button className="btn btn-secondary" type="button" disabled={pending} onClick={() => void open()}>{pending ? "Opening Stripe" : label}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  );
}
