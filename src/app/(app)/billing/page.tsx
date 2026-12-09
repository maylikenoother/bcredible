import { Disclaimer } from "@/components/site";
import { CheckoutButton, ManageBillingButton } from "@/components/billing-actions";
import { loadSubscription, requireUser } from "@/lib/auth";
import { PLANS, formatMonthly, sessionsLabel } from "@/lib/plans";
import { formatWhen } from "@/lib/text";

export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const query = await searchParams;
  const { user } = await requireUser();
  const subscription = await loadSubscription(user.id);
  const when = formatWhen(subscription.periodEnd);
  const left = subscription.unlimited ? "Unlimited sessions" : `${sessionsLabel(subscription.remaining)} left`;

  let summary = "You do not have a subscription. The free question is separate.";
  if (subscription.current && subscription.status === "past_due") {
    summary = `${subscription.planName ?? "Your subscription"} has a failed payment. ${left} this month. Access continues until ${when}. Update the card in Manage subscription.`;
  } else if (subscription.current && (subscription.cancelAtPeriodEnd || subscription.status === "canceled" || subscription.status === "unpaid")) {
    summary = `${subscription.planName ?? "Your subscription"} is paid until ${when}. ${left} this month. It will not renew after that.`;
  } else if (subscription.current) {
    summary = `${subscription.planName ?? "Your subscription"} is active. ${left} this month. It renews on ${when}.`;
  } else if (subscription.planName && when) {
    summary = `${subscription.planName} ended on ${when}. The free question is separate.`;
  }

  return (
    <div className="stack-lg">
      <div>
        <h1>Subscription</h1>
        <p className="muted">Monthly plans, billed in pounds. A session is one full interview. Bcredible turns the plan on only when Stripe sends a signed confirmation. Cancel from the billing portal. Access lasts until the end of the period you have paid for.</p>
        <Disclaimer compact />
      </div>
      {query.checkout === "return" ? <p className="banner">If you just subscribed, wait a moment and refresh. The plan appears after Stripe confirms the payment, not when this page loads.</p> : null}
      {query.checkout === "cancel" ? <p className="banner">Checkout was cancelled. Nothing was charged.</p> : null}
      <article className="card stack">
        <h2>Your plan</h2>
        <p>{summary}</p>
        {subscription.customerId ? <ManageBillingButton /> : null}
      </article>
      {subscription.current ? (
        <p className="small muted">To change plan, use Manage subscription. A second subscription is not started while this period is still open.</p>
      ) : (
        <section className="stack">
          <h2>Monthly</h2>
          <div className="grid-3">
            {PLANS.map((plan) => (
              <article className="card stack" key={plan.code}>
                <h3>{plan.name}</h3>
                <p className="score-figure" style={{ fontSize: "2.2rem" }}>{formatMonthly(plan.amountPence)}</p>
                <p>{plan.description}</p>
                <CheckoutButton planCode={plan.code} label={`Subscribe to ${plan.name}`} />
              </article>
            ))}
          </div>
        </section>
      )}
      <p className="small muted">Use Stripe test card 4242 4242 4242 4242 while the keys are test keys. Starting interviews is limited to 30 an hour.</p>
    </div>
  );
}
