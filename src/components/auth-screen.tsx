import Image from "next/image";
import { SiteFooter, SiteHeader } from "@/components/site";

export function AuthScreen({
  title,
  note,
  showTitle,
  children,
}: {
  title: string;
  note: string;
  showTitle: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="auth-page">
        <div className="wrap auth-layout">
          <section className="auth-story" aria-labelledby="auth-value">
            <p className="auth-brand">
              <span className="logo-mark" aria-hidden="true">B</span>
              <span>Bcredible</span>
            </p>
            <p className="kicker">For international students</p>
            <p id="auth-value" className="auth-value">Rehearse the interview before the real call.</p>
            <p className="muted">One free question. Full sessions follow on a monthly plan. Practice only: it does not predict a CAS or a visa.</p>
            <Image unoptimized className="auth-art" src="/illustrations/hero.svg" alt="" width={480} height={420} priority />
          </section>
          <section className="auth-panel stack" aria-labelledby={showTitle ? "auth-title" : undefined}>
            {showTitle ? <h1 id="auth-title">{title}</h1> : null}
            <p className="auth-note">{note}</p>
            {children}
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
