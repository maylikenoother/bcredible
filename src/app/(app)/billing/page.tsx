import { Disclaimer } from "@/components/site";
import { CheckoutButton } from "@/components/billing-actions";
import { loadSessionCredits, requireUser } from "@/lib/auth";
import { PLANS, formatPrice, sessionsLabel } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const query = await searchParams;
  const { user } = await requireUser();
  const credits = await loadSessionCredits(user.id);

  return (
    <div className="stack-lg">
      <div>
        <h1>Subscription</h1>
        <p className="muted">Choose a practice pack. Payment is one-off through Stripe, with no renewal. Bcredible adds the sessions only when Stripe sends a signed confirmation.</p>
        <Disclaimer compact />
      </div>
      {query.checkout === "return" ? <p className="banner">If you just paid, wait a moment and refresh. Sessions appear after Stripe confirms the payment, not when this page loads.</p> : null}
      {query.checkout === "cancel" ? <p className="banner">Checkout was cancelled. Nothing was charged.</p> : null}
      <article className="card stack">
        <h2>Your sessions</h2>
        <p>{credits.purchased === 0 ? "You have not bought a practice pack yet. The free question is separate." : `${sessionsLabel(credits.remaining)} left from the ${credits.purchased} you have bought.`}</p>
      </article>
      <section className="stack">
        <h2>Individual</h2>
        <div className="grid-3">
          {PLANS.map((plan) => (
            <article className="card stack" key={plan.code}>
              <h3>{plan.name}</h3>
              <p className="score-figure" style={{ fontSize: "2.2rem" }}>{formatPrice(plan.amountPence)}</p>
              <p>{plan.description}</p>
              <CheckoutButton planCode={plan.code} label={`Buy ${plan.name.toLowerCase()}`} />
            </article>
          ))}
        </div>
      </section>
      <p className="small muted">Use Stripe test card 4242 4242 4242 4242 while the keys are test keys.</p>
    </div>
  );
}
