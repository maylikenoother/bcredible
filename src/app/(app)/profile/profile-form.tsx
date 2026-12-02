"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { saveProfile } from "@/app/(app)/profile/actions";
import { REFERRAL_SOURCES } from "@/lib/referral";

export type Option = { id: string; label: string; universityId?: string };

type Toast = { kind: "ok" | "error"; text: string };

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary" type="submit" disabled={pending}>
      {pending ? "Saving…" : "Save profile"}
    </button>
  );
}

export function ProfileForm({
  values,
  universities,
  courses,
}: {
  values: Record<string, string>;
  universities: Option[];
  courses: Option[];
}) {
  const [universityId, setUniversityId] = useState(values.universityId || "");
  const [toast, setToast] = useState<Toast | null>(null);
  const visibleCourses = courses.filter((course) => !universityId || course.universityId === universityId);

  useEffect(() => {
    if (!toast || toast.kind === "error") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <form
      className="stack"
      action={async (formData) => {
        setToast(null);
        const result = await saveProfile(formData);
        setToast("error" in result
          ? { kind: "error", text: result.error }
          : { kind: "ok", text: "Profile saved. Answers are checked against these details." });
      }}
    >
      {toast ? (
        <div className={`toast toast-${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
          <span>{toast.kind === "ok" ? "✓ " : ""}{toast.text}</span>
          <button type="button" aria-label="Dismiss this message" onClick={() => setToast(null)}>×</button>
        </div>
      ) : null}
      <div className="grid-2">
        <label className="field"><span>Name</span><input name="fullName" defaultValue={values.fullName} /></label>
        <label className="field">
          <span>Home country</span>
          <input name="homeCountry" list="countries" defaultValue={values.homeCountry} />
          <datalist id="countries">
            {["Nigeria", "Ghana", "Pakistan", "Kenya", "India"].map((country) => <option key={country} value={country} />)}
          </datalist>
        </label>
        <label className="field">
          <span>University</span>
          <select name="universityId" value={universityId} onChange={(event) => setUniversityId(event.target.value)}>
            <option value="">Not chosen yet</option>
            {universities.map((university) => <option key={university.id} value={university.id}>{university.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Course</span>
          <select name="courseId" defaultValue={values.courseId}>
            <option value="">Not chosen yet</option>
            {visibleCourses.map((course) => <option key={course.id} value={course.id}>{course.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Previous qualification</span><input name="previousQualification" defaultValue={values.previousQualification} /></label>
        <label className="field"><span>English test and score</span><input name="englishTest" defaultValue={values.englishTest} /></label>
        <label className="field"><span>Where you plan to live</span><input name="accommodationPlan" defaultValue={values.accommodationPlan} /></label>
        <label className="field"><span>Accommodation cost, GBP</span><input name="accommodationCost" inputMode="decimal" defaultValue={values.accommodationCost} /></label>
        <label className="field"><span>Distance to campus</span><input name="accommodationDistance" defaultValue={values.accommodationDistance} /></label>
        <label className="field"><span>Career goal</span><input name="careerGoal" defaultValue={values.careerGoal} /></label>
      </div>
      <h2>Referral</h2>
      <p className="small muted">Tell us who pointed you to Bcredible.</p>
      <div className="grid-2">
        <label className="field">
          <span>Referral: who referred you?</span>
          <select name="referralSource" defaultValue={values.referralSource}>
            <option value="">Select one</option>
            {REFERRAL_SOURCES.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Name of referral / company</span>
          <input name="referralName" defaultValue={values.referralName} placeholder="University name or agency name" />
        </label>
      </div>
      <h2>Money details</h2>
      <p className="small muted">Stored separately. A university or agent summary cannot read sponsor income. Use the figures from your offer, not a guess.</p>
      <div className="grid-2">
        <label className="field"><span>Tuition fee, GBP</span><input name="tuitionFee" inputMode="decimal" defaultValue={values.tuitionFee} /></label>
        <label className="field"><span>Deposit paid, GBP</span><input name="depositPaid" inputMode="decimal" defaultValue={values.depositPaid} /></label>
        <label className="field"><span>Sponsor name</span><input name="sponsorName" defaultValue={values.sponsorName} /></label>
        <label className="field"><span>Sponsor occupation</span><input name="sponsorOccupation" defaultValue={values.sponsorOccupation} /></label>
        <label className="field">
          <span>Sponsor income, GBP (£)</span>
          <input name="sponsorIncome" inputMode="decimal" defaultValue={values.sponsorIncome} placeholder="Amount in pounds, for example 45000" />
          <small className="muted">Enter the amount in pounds sterling (GBP). If your sponsor is paid in another currency, give the GBP equivalent.</small>
        </label>
      </div>
      <SaveButton />
    </form>
  );
}
