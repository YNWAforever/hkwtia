"use server";

import {ZodError} from "zod";
import {revalidatePath} from "next/cache";

import {updateCompany, updateProfile} from "@/lib/portal/command-core";

// Only formData wrappers are exported here; each resolves its own actor.
export type {
  CompanyUpdateInput,
  PortalActionState,
  PortalCommandDependencies,
  ProfileUpdateInput,
} from "@/lib/portal/command-core";

export type ProfileFormState = {saved?: boolean; errors: Record<string, "numberRequired" | "invalidNumber" | "invalid">};

export async function updateProfileAction(formData: FormData): Promise<ProfileFormState> {
  const {requireActor} = await import("@/lib/auth/actor");
  const actor = await requireActor();
  try {
    await updateProfile(actor, {
      displayName: String(formData.get("displayName") ?? ""),
      phone: String(formData.get("phone") ?? "").trim() || null,
      jobTitle: String(formData.get("jobTitle") ?? "").trim() || null,
      locale: String(formData.get("locale") ?? "en") as "en" | "zh-HK",
      directoryVisible: formData.get("directoryVisible") === "on",
      whatsappNumber: String(formData.get("whatsappNumber") ?? "").trim() || null,
      whatsappOptIn: formData.get("whatsappOptIn") === "on",
    });
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    const errors: ProfileFormState["errors"] = {};
    for (const issue of error.issues) {
      errors[String(issue.path[0])] = issue.message === "WHATSAPP_NUMBER_REQUIRED" ? "numberRequired"
        : issue.message === "INVALID_WHATSAPP_NUMBER" ? "invalidNumber" : "invalid";
    }
    return {errors};
  }
  for (const locale of ["en", "zh-HK"]) {
    revalidatePath(`/${locale}/portal/profile`);
    revalidatePath(`/${locale}/portal`);
  }
  return {saved: true, errors: {}};
}

export async function updateCompanyAction(formData: FormData): Promise<void> {
  const {requireActor} = await import("@/lib/auth/actor");
  const actor = await requireActor();
  await updateCompany(actor, {
    companyId: String(formData.get("companyId") ?? ""),
    legalName: String(formData.get("legalName") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
    website: String(formData.get("website") ?? "").trim() || null,
    industry: String(formData.get("industry") ?? "").trim() || null,
    sizeBand: String(formData.get("sizeBand") ?? "").trim() || null,
    description: String(formData.get("description") ?? "").trim() || null,
  });
  revalidatePath("/portal");
  revalidatePath("/portal/company");

}

