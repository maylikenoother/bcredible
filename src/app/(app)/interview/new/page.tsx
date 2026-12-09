import Link from "next/link";
import { Disclaimer } from "@/components/site";
import { StartInterview } from "@/components/start-interview";
import { ANSWER_SECONDS } from "@/lib/timing";
import { loadProfile, loadSubscription, requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function NewInterviewPage() {
  const { user } = await requireUser();
  const profile = await loadProfile(user.id);
  const subscription = await loadSubscription(user.id);

  return (
    <div className="stack-lg" style={{ maxWidth: 760 }}>
      <div>
        <h1>Start an interview</h1>
        <p className="muted">Every question gives you {ANSWER_SECONDS} seconds to answer. Read the question, then press Start now, or wait and recording begins by itself. A mock does not let you record again.</p>
        <Disclaimer compact />
      </div>
      {!profile.fullName ? <p className="banner">Add your course on the <Link href="/profile">profile</Link> first if you can. The feedback checks your answer against it.</p> : null}
      <StartInterview
        trialAvailable={!profile.trialConsumed}
        sessionsRemaining={subscription.remaining}
        unlimited={subscription.unlimited}
        answerSeconds={ANSWER_SECONDS}
      />
    </div>
  );
}
