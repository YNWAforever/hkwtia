"use client";

import {useActionState} from "react";
import {useActionFormReset} from "@/components/ui/use-action-form-reset";
import type {ListingFormState} from "@/lib/showcase/member-contract";
import {PortalImageField, type PortalImageFieldLabels} from "@/components/portal/forms/image-field";
import type {ListingInput} from "@/lib/showcase/contracts";

type FieldKey =
  | "slug" | "nameEn" | "nameZhHk" | "taglineEn" | "taglineZhHk" | "descriptionEn" | "descriptionZhHk" | "category"
  | "useCases" | "deploymentOptions" | "supportedLanguages" | "worksWith" | "videoUrl" | "caseStudyUrl"
  | "caseStudySummaryEn" | "caseStudySummaryZhHk";

export type ShowcaseListingFormLabels = Readonly<{
  title: string;
  feedback: Readonly<Record<"saved" | "submitted" | "invalid" | "unavailable" | "required" | "invalidField" | "taken", string>>;
  groups: Readonly<{basics: string; nameTagline: string; descriptions: string; details: string; links: string}>;
  fields: Readonly<Record<FieldKey, string>>;
  logo: PortalImageFieldLabels;
  commaHelp: string;
  readOnly: string;
  saveDraft: string;
  submit: string;
}>;

type Action = (formData: FormData) => Promise<ListingFormState>;
type ListKey = "useCases" | "deploymentOptions" | "supportedLanguages" | "worksWith";

/**
 * The listing keeps its field names, its two actions and its read-only behaviour; only the grammar
 * changed (five groups, English/Chinese twins on one row). `logoReference` is submitted by
 * `PortalImageField`'s hidden input, so there is no visible text input for it. The four list fields
 * stay comma-separated because `listingInputFromFormData` splits them on commas.
 */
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
  // React resets a form after its action resolves; keep the member's typing when a save is rejected.
  const {formRef} = useActionFormReset();
  const [state, dispatch, pending] = useActionState(async (_previous: ListingFormState, data: FormData): Promise<ListingFormState> => {
    const action = data.get("intent") === "draft" ? saveAction : submitAction;
    return action ? action(data) : {status: "unavailable"};
  }, {status: "idle"});
  const fieldError = (key: FieldKey) => {
    const error = state.fields?.[key];
    return error ? <p className="portal-field-help" id={`listing-${key}-error`}>{labels.feedback[error === "invalid" ? "invalidField" : error]}</p> : null;
  };
  const describedBy = (key: FieldKey, helpId?: string) => [helpId, state.fields?.[key] ? `listing-${key}-error` : undefined].filter(Boolean).join(" ") || undefined;
  const text = (key: keyof ListingInput) => String(value[key] ?? "");
  const input = (name: FieldKey, defaultValue: string, helpId?: string) => (
    <div className="portal-field">
      <label htmlFor={`listing-${name}`}>{labels.fields[name]}</label>
      <input aria-describedby={describedBy(name, helpId)} aria-invalid={state.fields?.[name] ? true : undefined} defaultValue={defaultValue} disabled={readOnly} id={`listing-${name}`} name={name} type="text" />
      {helpId ? <p className="portal-field-help" id={helpId}>{labels.commaHelp}</p> : null}
      {fieldError(name)}
    </div>
  );
  const plain = (name: FieldKey) => input(name, text(name as keyof ListingInput));
  const list = (name: ListKey) => input(name, (value[name] ?? []).join(", "), `listing-${name}-help`);
  const area = (name: FieldKey) => (
    <div className="portal-field">
      <label htmlFor={`listing-${name}`}>{labels.fields[name]}</label>
      <textarea aria-describedby={describedBy(name)} aria-invalid={state.fields?.[name] ? true : undefined} defaultValue={text(name as keyof ListingInput)} disabled={readOnly} id={`listing-${name}`} name={name} />
      {fieldError(name)}
    </div>
  );
  return (
    <section aria-labelledby="listing-form-heading" className="portal-form-section">
      <div className="portal-section-head">
        <h2 className="portal-section-title" id="listing-form-heading">{labels.title}</h2>
      </div>
      <form action={dispatch} aria-busy={pending} className="portal-form" ref={formRef}>
        {state.status !== "idle" ? <p className={state.status === "invalid" || state.status === "unavailable" ? "portal-form-alert" : "portal-form-message"} role={state.status === "invalid" || state.status === "unavailable" ? "alert" : "status"}>{labels.feedback[state.status]}</p> : null}
        <input name="companyId" type="hidden" value={companyId ?? ""} />
        <fieldset className="portal-fieldset">
          <legend className="portal-fieldset-title">{labels.groups.basics}</legend>
          <div className="portal-pair">{plain("slug")}{plain("category")}</div>
        </fieldset>
        <fieldset className="portal-fieldset">
          <legend className="portal-fieldset-title">{labels.groups.nameTagline}</legend>
          <div className="portal-pair">{plain("nameEn")}{plain("nameZhHk")}</div>
          <div className="portal-pair">{plain("taglineEn")}{plain("taglineZhHk")}</div>
        </fieldset>
        <fieldset className="portal-fieldset">
          <legend className="portal-fieldset-title">{labels.groups.descriptions}</legend>
          <div className="portal-pair">{area("descriptionEn")}{area("descriptionZhHk")}</div>
        </fieldset>
        <fieldset className="portal-fieldset">
          <legend className="portal-fieldset-title">{labels.groups.details}</legend>
          <div className="portal-pair">{list("useCases")}{list("deploymentOptions")}</div>
          <div className="portal-pair">{list("supportedLanguages")}{list("worksWith")}</div>
        </fieldset>
        <fieldset className="portal-fieldset">
          <legend className="portal-fieldset-title">{labels.groups.links}</legend>
          <div className="portal-pair">{plain("videoUrl")}{plain("caseStudyUrl")}</div>
          <div className="portal-pair">{area("caseStudySummaryEn")}{area("caseStudySummaryZhHk")}</div>
          <PortalImageField initialValue={text("logoReference")} labels={labels.logo} name="logoReference" readOnly={readOnly} store="path" />
        </fieldset>
        {readOnly ? <p className="portal-readonly-note">{labels.readOnly}</p> : (
          <div className="portal-form-actions">
            {saveAction ? <button className="portal-button-outline" disabled={pending} name="intent" type="submit" value="draft">{labels.saveDraft}</button> : null}
            <button className="button" disabled={pending} name="intent" type="submit" value="review">{labels.submit}</button>
          </div>
        )}
      </form>
    </section>
  );
}
