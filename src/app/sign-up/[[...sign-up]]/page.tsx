import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { AuthScreen } from "@/components/auth-screen";
import { clerkAppearance, clerkPublishableConfigured } from "@/lib/clerk-public";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a Bcredible account with an email code. The code expires after 10 minutes.",
};

const note = "An email code, then you are in. It expires after 10 minutes.";

export default function SignUpPage() {
  const configured = clerkPublishableConfigured();
  return (
    <AuthScreen title="Create an account" note={note} showTitle={!configured}>
      {configured ? (
        <SignUp
          appearance={clerkAppearance}
          routing="path"
          path="/sign-up"
          signInUrl="/sign-in"
          fallbackRedirectUrl="/home"
        />
      ) : (
        <section className="card stack">
          <p className="kicker">Email code</p>
          <p className="banner">Add the Clerk keys from <code>.env.example</code> to show the sign-up form.</p>
        </section>
      )}
    </AuthScreen>
  );
}
