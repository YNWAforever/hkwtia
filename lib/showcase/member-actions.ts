"use server";

import {ZodError} from "zod";
import {revalidatePath} from "next/cache";

import {requireActor} from "@/lib/auth/actor";
import {saveShowcaseDraft, submitShowcaseListing} from "@/lib/showcase/member-core";
import {listingInputFromFormData, type ListingFormState} from "@/lib/showcase/member-contract";

// Only formData wrappers are exported here; each resolves its own actor.
export type {MemberShowcaseRepository} from "@/lib/showcase/member-core";

function formError(error: unknown, data: FormData): ListingFormState {
  if (error instanceof ZodError) {
    const fields: Record<string, "required" | "invalid"> = {};
    for (const issue of error.issues) {
      const field = String(issue.path[0]);
      fields[field] = String(data.get(field) ?? "").trim() ? "invalid" : "required";
    }
    return {status: "invalid", fields};
  }
  const cause = error instanceof Error && error.cause ? error.cause : error;
  if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") {
    return {status: "invalid", fields: {slug: "taken"}};
  }
  return {status: "unavailable"};
}

function refreshListingPages() {
  for (const locale of ["en", "zh-HK"]) {
    revalidatePath(`/${locale}/portal/company/listing`);
    revalidatePath(`/${locale}/showcase`);
  }
}

export async function saveShowcaseDraftAction(formData: FormData): Promise<ListingFormState> {
  const actor = await requireActor();
  try {
    await saveShowcaseDraft(actor, String(formData.get("companyId") ?? ""), listingInputFromFormData(formData, "draft"));
  } catch (error) { return formError(error, formData); }
  refreshListingPages();
  return {status: "saved"};
}

export async function submitShowcaseListingAction(formData: FormData): Promise<ListingFormState> {
  const actor = await requireActor();
  try {
    await submitShowcaseListing(actor, String(formData.get("companyId") ?? ""), listingInputFromFormData(formData));
  } catch (error) { return formError(error, formData); }
  refreshListingPages();
  return {status: "submitted"};
}
