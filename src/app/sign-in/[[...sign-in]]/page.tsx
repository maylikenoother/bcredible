import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { AuthScreen } from "@/components/auth-screen";
import { clerkAppearance, clerkPublishableConfigured } from "@/lib/clerk-public";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Bcredible with an email code. The code expires after 10 minutes.",
};

const note = "A 6-digit email code. It expires after 10 minutes.";

export default function SignInPage() {
  const configured = clerkPublishableConfigured();
  return (
    <AuthScreen title="Sign in" note={note} showTitle={!configured}>
      {configured ? (
        <SignIn
          appearance={clerkAppearance}
          routing="path"
          path="/sign-in"
          signUpUrl="/sign-up"
          fallbackRedirectUrl="/home"
        />
      ) : (
        <section className="card stack">
          <p className="kicker">Email code</p>
          <p className="banner">Add the Clerk keys from <code>.env.example</code> to show the sign-in form.</p>
        </section>
      )}
    </AuthScreen>
  );
}
