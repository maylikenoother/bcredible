import type { Metadata } from "next";
import Link from "next/link";
import { Disclaimer, SiteFooter, SiteHeader } from "@/components/site";
import { PLANS, formatMonthly } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing" };

const faqs = [
  ["When does a subscription start?", "After Stripe confirms the first payment. The success page does not unlock anything by itself."],
  ["What if an interview fails to start?", "If no answer was saved, that session goes back to this month's allowance."],
  ["Does it renew?", "Yes. Each plan is billed every month until you cancel. Cancel in the billing portal. You keep access until the end of the period you have paid for."],
  ["What if a payment fails?", "You keep the sessions already paid for until that period ends. A new period starts when the next invoice is paid."],
];

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap section stack-lg">
        <div>
          <h1>One free question.</h1>
          <p className="lede">Then a monthly subscription for full interview sessions.</p>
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
              <p className="score-figure" style={{ fontSize: "2.4rem" }}>{formatMonthly(plan.amountPence)}</p>
              <p>{plan.description}</p>
              <Link className="btn btn-primary" href="/billing">Subscribe</Link>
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
