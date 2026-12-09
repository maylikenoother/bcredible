import { DELIVERY_LABELS, type DeliveryFeedback } from "@/lib/gemini/delivery";

export function DeliveryNotes({
  feedback,
  unavailable,
}: {
  feedback: DeliveryFeedback | null;
  unavailable: boolean;
}) {
  if (!feedback && !unavailable) return null;
  return (
    <section className="stack" aria-labelledby="delivery-heading">
      <h3 id="delivery-heading">Delivery</h3>
      <p className="small">Practice feedback about how the answer was delivered. It does not predict a CAS or a visa.</p>
      {unavailable || !feedback ? <p>Delivery feedback unavailable for this take.</p> : (
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {feedback.signals.map((item) => (
            <li key={item.signal}>
              <p><strong>{DELIVERY_LABELS[item.signal]}</strong> · {item.level}</p>
              <p>{item.observation}</p>
              <p className="small muted">{item.tip}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
