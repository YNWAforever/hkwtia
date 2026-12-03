"use client";

import {useActionState} from "react";
import {useActionFormReset} from "@/components/ui/use-action-form-reset";
import type {ListingFormState} from "@/lib/showcase/member-contract";
import type {ListingInput} from "@/lib/showcase/contracts";

export type ShowcaseListingFormLabels = Readonly<{
  title: string;
  feedback: Record<"saved" | "submitted" | "invalid" | "unavailable" | "required" | "invalidField" | "taken", string>;
  slug: string;
  nameEn: string;
  nameZhHk: string;
  taglineEn: string;
  taglineZhHk: string;
  descriptionEn: string;
  descriptionZhHk: string;
  category: string;
  useCases: string;
  deploymentOptions: string;
  supportedLanguages: string;
  worksWith: string;
  videoUrl: string;
  caseStudyUrl: string;
  caseStudySummaryEn: string;
  caseStudySummaryZhHk: string;
  logoReference: string;
  saveDraft: string;
  submit: string;
}>;

type Action = (formData: FormData) => Promise<ListingFormState>;

export function ShowcaseListingForm({
  value,
  labels,
  saveAction,
  submitAction,
  readOnly,
  companyId,
}: Readonly<{
  value: Partial<ListingInput>;
  labels: ShowcaseListingFormLabels;
  saveAction?: Action;
  submitAction?: Action;
  readOnly: boolean;
  companyId?: string;
}>) {
  const {formRef} = useActionFormReset();
  const [state, dispatch, pending] = useActionState(async (_previous: ListingFormState, data: FormData): Promise<ListingFormState> => {
    const action = data.get("intent") === "draft" ? saveAction : submitAction;
    return action ? action(data) : {status: "unavailable"};
  }, {status: "idle"});
  const fieldError = (key: keyof ListingInput) => {
    const error = state.fields?.[key];
    return error ? <span className="block text-destructive" id={`listing-${key}-error`}>{labels.feedback[error === "invalid" ? "invalidField" : error]}</span> : null;
  };
  const fieldProps = (key: keyof ListingInput) => ({"aria-invalid": Boolean(state.fields?.[key]),
    "aria-describedby": state.fields?.[key] ? `listing-${key}-error` : undefined});
  const text = (key: keyof ListingInput) => String(value[key] ?? "");
  const list = (key: "useCases" | "deploymentOptions" | "supportedLanguages" | "worksWith") =>
    (value[key] ?? []).join(", ");
  return (
    <section className="glass-card space-y-6 p-5 sm:p-8">
      <h2 className="font-serif text-2xl font-semibold">{labels.title}</h2>
      <form action={dispatch} ref={formRef} className="grid gap-5 sm:grid-cols-2">
        <input name="companyId" type="hidden" value={companyId ?? ""} />
        {([
          ["slug", labels.slug], ["nameEn", labels.nameEn], ["nameZhHk", labels.nameZhHk],
          ["taglineEn", labels.taglineEn], ["taglineZhHk", labels.taglineZhHk], ["category", labels.category],
          ["videoUrl", labels.videoUrl], ["caseStudyUrl", labels.caseStudyUrl], ["logoReference", labels.logoReference],
        ] as const).map(([name, label]) => (
          <label className="space-y-2 text-sm font-medium" key={name}>
            <span>{label}</span>
            <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" {...fieldProps(name)} disabled={readOnly} name={name} defaultValue={text(name)} />
            {fieldError(name)}
          </label>
        ))}
        {([
          ["useCases", labels.useCases], ["deploymentOptions", labels.deploymentOptions], ["supportedLanguages", labels.supportedLanguages], ["worksWith", labels.worksWith],
        ] as const).map(([name, label]) => (
          <label className="space-y-2 text-sm font-medium" key={name}>
            <span>{label}</span>
            <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" {...fieldProps(name)} disabled={readOnly} name={name} defaultValue={list(name)} />
            {fieldError(name)}
          </label>
        ))}
        {([
          ["descriptionEn", labels.descriptionEn], ["descriptionZhHk", labels.descriptionZhHk], ["caseStudySummaryEn", labels.caseStudySummaryEn], ["caseStudySummaryZhHk", labels.caseStudySummaryZhHk],
        ] as const).map(([name, label]) => (
          <label className="space-y-2 text-sm font-medium sm:col-span-2" key={name}>
            <span>{label}</span>
            <textarea className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 disabled:opacity-60" {...fieldProps(name)} disabled={readOnly} name={name} defaultValue={text(name)} />
            {fieldError(name)}
          </label>
        ))}
        {state.status !== "idle" ? <p className="sm:col-span-2" role={state.status === "invalid" || state.status === "unavailable" ? "alert" : "status"}>{labels.feedback[state.status]}</p> : null}
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          {saveAction ? <button className="inline-flex min-h-11 items-center justify-center rounded-md border border-input px-4 py-2 text-sm font-medium disabled:opacity-50" disabled={readOnly || pending} name="intent" value="draft" type="submit">{labels.saveDraft}</button> : null}
          <button className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" disabled={readOnly || pending} name="intent" value="review" type="submit">{labels.submit}</button>
        </div>
      </form>
    </section>
  );
}
