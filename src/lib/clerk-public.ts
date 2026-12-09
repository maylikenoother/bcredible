const sans = "var(--font-sans), 'Segoe UI', sans-serif";

// Colours are the site tokens, so light and dark follow prefers-color-scheme.
export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--focus)",
    colorPrimaryForeground: "var(--on-primary)",
    colorForeground: "var(--ink)",
    colorMutedForeground: "var(--muted)",
    colorBackground: "var(--card)",
    colorInput: "var(--card)",
    colorInputForeground: "var(--ink)",
    colorDanger: "var(--bad)",
    colorNeutral: "var(--ink)",
    colorRing: "var(--focus)",
    borderRadius: "1.25rem",
    spacing: "1rem",
    fontFamily: sans,
    fontFamilyButtons: sans,
  },
  options: {
    logoPlacement: "none" as const,
    socialButtonsVariant: "blockButton" as const,
    termsPageUrl: "/terms",
    privacyPageUrl: "/privacy",
    unsafe_disableDevelopmentModeWarnings: true,
  },
  elements: {
    rootBox: { width: "100%" },
    cardBox: { width: "100%", boxShadow: "none" },
    card: {
      backgroundColor: "var(--card)",
      color: "var(--ink)",
      border: "1px solid var(--line)",
      borderRadius: "var(--radius)",
      boxShadow: "var(--shadow)",
    },
    headerTitle: { color: "var(--ink)", fontFamily: sans, fontWeight: "720" },
    headerSubtitle: { color: "var(--muted)" },
    formFieldLabel: { color: "var(--ink)", fontWeight: "650" },
    formFieldInput: {
      backgroundColor: "var(--card)",
      color: "var(--ink)",
      border: "1px solid var(--line)",
      borderRadius: "12px",
      minHeight: "46px",
    },
    formFieldInputShowPasswordButton: { color: "var(--muted)" },
    formButtonPrimary: {
      backgroundColor: "var(--focus)",
      color: "var(--on-primary)",
      borderRadius: "12px",
      minHeight: "46px",
      fontWeight: "720",
      boxShadow: "none",
      textTransform: "none" as const,
    },
    socialButtonsBlockButton: {
      backgroundColor: "var(--card)",
      color: "var(--ink)",
      border: "1px solid var(--line)",
      borderRadius: "12px",
      minHeight: "46px",
    },
    socialButtonsBlockButtonText: { color: "var(--ink)", fontWeight: "650" },
    dividerLine: { backgroundColor: "var(--line)" },
    dividerText: { color: "var(--muted)" },
    footer: { background: "transparent", color: "var(--muted)" },
    footerActionText: { color: "var(--muted)" },
    footerActionLink: { color: "var(--purple)", fontWeight: "720" },
    footerPages: { color: "var(--muted)" },
    footerPagesLink: { color: "var(--muted)" },
    identityPreview: { border: "1px solid var(--line)", borderRadius: "12px" },
    identityPreviewText: { color: "var(--ink)" },
    formFieldErrorText: { color: "var(--bad)" },
    alert: { borderRadius: "12px" },
    otpCodeFieldInput: {
      border: "1px solid var(--line)",
      borderRadius: "12px",
      color: "var(--ink)",
    },
  },
};

export function clerkPublishableConfigured(): boolean {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  return key.startsWith("pk_test_") || key.startsWith("pk_live_");
}

export const PROFILE_ROLES = ["student", "university", "agent", "admin"] as const;
export type ProfileRole = (typeof PROFILE_ROLES)[number];

export function explicitRole(metadata: unknown): ProfileRole | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = "role" in metadata ? (metadata as { role?: unknown }).role : null;
  if (value === "student" || value === "university" || value === "agent" || value === "admin") return value;
  return null;
}

export function roleFromPublicMetadata(metadata: unknown): ProfileRole {
  return explicitRole(metadata) ?? "student";
}

export function displayName(user: {
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
}): string {
  const joined = [user.first_name, user.last_name].filter((part) => part && part.trim()).join(" ").trim();
  return joined || user.username?.trim() || "";
}

export function primaryEmail(user: {
  primary_email_address_id?: string | null;
  email_addresses?: Array<{ id: string; email_address: string }>;
}): string | null {
  const addresses = user.email_addresses ?? [];
  const primary = addresses.find((item) => item.id === user.primary_email_address_id);
  return primary?.email_address ?? addresses[0]?.email_address ?? null;
}

export function profileFields(
  user: {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    primary_email_address_id?: string | null;
    email_addresses?: Array<{ id: string; email_address: string }>;
    public_metadata?: unknown;
  },
  event: "created" | "updated",
): { id: string; email: string | null; full_name: string | null; role?: ProfileRole } {
  const fields: { id: string; email: string | null; full_name: string | null; role?: ProfileRole } = {
    id: user.id,
    email: primaryEmail(user),
    full_name: displayName(user) || null,
  };
  const role = explicitRole(user.public_metadata);
  if (event === "created") fields.role = role ?? "student";
  else if (role) fields.role = role;
  return fields;
}
