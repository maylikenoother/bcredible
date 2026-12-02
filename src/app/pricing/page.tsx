import type { Metadata } from "next";
import Link from "next/link";
import { Disclaimer, SiteFooter, SiteHeader } from "@/components/site";
import { PLANS, formatPrice, sessionsLabel } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing" };

const faqs = [
  ["When do my sessions appear?", "After Stripe confirms the payment. The success page does not unlock anything by itself."],
  ["What if an interview fails to start?", "If no answer was saved, that session goes back to your pack."],
  ["Is it a subscription?", "No. Each pack is a single payment. Nothing renews and nothing is charged again."],
];

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap section stack-lg">
        <div>
          <h1>One free question.</h1>
          <p className="lede">Then a one-off practice pack for full interview sessions.</p>
          <Disclaimer />
        </div>
        <div className="grid-3">
          <article className="card stack">
            <h2>Free</h2>
            <p className="score-figure" style={{ fontSize: "2.4rem" }}>£0</p>
            <p>One timed answer, with notes.</p>
            <Link className="btn btn-secondary" href="/sign-up">Create an account</Link>
          </article>
          {PLANS.map((plan) => (
            <article className="card stack" key={plan.code}>
              <h2>{plan.name}</h2>
              <p className="score-figure" style={{ fontSize: "2.4rem" }}>{formatPrice(plan.amountPence)}</p>
              <p>{plan.description} {sessionsLabel(plan.sessions)}, one payment.</p>
              <Link className="btn btn-primary" href="/billing">Buy now</Link>
            </article>
          ))}
        </div>
        <section className="faq stack">
          {faqs.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
