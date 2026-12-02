"use server";

import { revalidatePath } from "next/cache";
import { apiUserEmail } from "@/lib/api-user";
import { requireUser } from "@/lib/auth";
import { ensureProfile } from "@/lib/ensure-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { gbpAmountOrNull, moneyOrNull, profileSchema } from "@/lib/validation";

export async function saveProfile(formData: FormData): Promise<{ error: string } | { ok: true }> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const ready = admin ? await ensureProfile(user.id, await apiUserEmail()) : false;
  if (!admin || !ready) return { error: "The profile could not be saved." };
  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    homeCountry: formData.get("homeCountry"),
    universityId: formData.get("universityId"),
    courseId: formData.get("courseId"),
    previousQualification: formData.get("previousQualification"),
    englishTest: formData.get("englishTest"),
    accommodationPlan: formData.get("accommodationPlan"),
    accommodationCost: formData.get("accommodationCost"),
    accommodationDistance: formData.get("accommodationDistance"),
    careerGoal: formData.get("careerGoal"),
    tuitionFee: formData.get("tuitionFee"),
    depositPaid: formData.get("depositPaid"),
    sponsorName: formData.get("sponsorName"),
    sponsorOccupation: formData.get("sponsorOccupation"),
    sponsorIncome: formData.get("sponsorIncome"),
    referralSource: formData.get("referralSource") ?? "",
    referralName: formData.get("referralName") ?? "",
  });
  if (!parsed.success) return { error: "Check the profile fields and try again." };

  const sponsorIncome = parsed.data.sponsorIncome ? gbpAmountOrNull(parsed.data.sponsorIncome) : "";
  if (sponsorIncome === null) return { error: "Enter the sponsor income as an amount in pounds (GBP), for example 45000." };

  const { error: profileError } = await admin.from("profiles").update({
    full_name: parsed.data.fullName || null,
    home_country: parsed.data.homeCountry || null,
  }).eq("id", user.id);
  if (profileError) return { error: "The profile could not be saved." };

  const student = {
    user_id: user.id,
    university_id: parsed.data.universityId || null,
    course_id: parsed.data.courseId || null,
    previous_qualification: parsed.data.previousQualification || null,
    english_test: parsed.data.englishTest || null,
    accommodation_plan: parsed.data.accommodationPlan || null,
    accommodation_cost_gbp: moneyOrNull(parsed.data.accommodationCost),
    accommodation_distance: parsed.data.accommodationDistance || null,
    career_goal: parsed.data.careerGoal || null,
  };
  const { error: studentError } = await admin.from("student_profiles").upsert(student, { onConflict: "user_id" });
  if (studentError) return { error: "The study details could not be saved." };

  const { error: financeError } = await admin.from("student_finance_private").upsert({
    user_id: user.id,
    tuition_fee_gbp: moneyOrNull(parsed.data.tuitionFee),
    deposit_paid_gbp: moneyOrNull(parsed.data.depositPaid),
    sponsor_name: parsed.data.sponsorName || null,
    sponsor_occupation: parsed.data.sponsorOccupation || null,
    sponsor_income: sponsorIncome || null,
  }, { onConflict: "user_id" });
  if (financeError) return { error: "The finance details could not be saved." };

  // Saved on its own so the rest of the profile still saves if the referral columns are not in the database yet.
  const { error: referralError } = await admin.from("student_profiles").update({
    referral_source: parsed.data.referralSource || null,
    referral_name: parsed.data.referralName || null,
  }).eq("user_id", user.id);
  if (referralError) return { error: "Your profile was saved, but the referral details could not be saved. Please try again shortly." };

  revalidatePath("/profile");
  revalidatePath("/home");
  return { ok: true };
}
