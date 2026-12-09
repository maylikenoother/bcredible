import { expect, test } from "@playwright/test";

test("home page explains the practice limit", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Practise the UK Pre-CAS credibility interview");
  await expect(page.getByRole("note")).toContainText("does not decide, predict, or guarantee");
  await expect(page.getByRole("link", { name: "Try a free question" }).first()).toBeVisible();
});

test("pricing, privacy, and terms are public", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("One free question");
  await expect(page.getByRole("heading", { name: "One session" })).toBeVisible();
  await expect(page.getByText("£9.99/month")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Unlimited" })).toBeVisible();
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Privacy notice");
  await expect(page.getByText("does not detect faces")).toBeVisible();
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Terms of use");
});

test("sign in and sign up use the Bcredible layout", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Sign in/);
  await expect(page.getByText("10 minutes")).toBeVisible();
  await expect(page.getByText("Rehearse the interview before the real call.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Bcredible" }).first()).toBeVisible();
  await page.goto("/sign-up");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Create/);
  await expect(page.getByText("10 minutes")).toBeVisible();
  await page.goto("/login");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("signed-out students are sent to sign in", async ({ page }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto("/interview/new");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("security headers are present", async ({ request }) => {
  const response = await request.get("/");
  expect(response.ok()).toBeTruthy();
  const csp = response.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
});
