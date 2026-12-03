"use client";

import {useActionState, useState} from "react";
import {useTranslations} from "next-intl";
import {useActionFormReset} from "@/components/ui/use-action-form-reset";
import type {AppLocale} from "@/i18n/routing";
import {updateProfileAction, type ProfileFormState} from "@/lib/portal/commands";
import type {DashboardViewModel} from "@/lib/portal/queries";

export function PersonalProfileForm({profile, locale}: {profile: DashboardViewModel["profile"]; locale: AppLocale}) {
  const t = useTranslations("Portal");
  const {formRef} = useActionFormReset();
  const [optIn, setOptIn] = useState(profile.whatsappOptIn);
  const [state, dispatch, pending] = useActionState((_previous: ProfileFormState, data: FormData) => updateProfileAction(data), {errors: {}});
  const fieldProps = (field: string) => ({
    "aria-invalid": Boolean(state.errors[field]),
    "aria-describedby": state.errors[field] ? `${field}-error` : undefined,
  });
  const fieldError = (field: string) => state.errors[field]
    ? <span className="block text-destructive" role="alert" id={`${field}-error`}>{t(`profileFeedback.${state.errors[field]}`)}</span> : null;
  return (
    <form action={dispatch} ref={formRef} className="glass-card grid gap-5 p-5 sm:grid-cols-2 sm:p-8">
        <label className="space-y-2 text-sm font-medium sm:col-span-2">
          <span>{t("fields.displayName")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3" defaultValue={profile.displayName} {...fieldProps("displayName")} maxLength={200} name="displayName" required />
          {fieldError("displayName")}
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.phone")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3" defaultValue={profile.phone ?? ""} {...fieldProps("phone")} maxLength={40} name="phone" type="tel" />
          {fieldError("phone")}
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.jobTitle")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3" defaultValue={profile.jobTitle ?? ""} {...fieldProps("jobTitle")} maxLength={120} name="jobTitle" />
          {fieldError("jobTitle")}
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.whatsappNumber")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3" defaultValue={profile.whatsappNumber ?? ""} {...fieldProps("whatsappNumber")} maxLength={32} name="whatsappNumber" required={optIn} type="tel" />
          {fieldError("whatsappNumber")}
        </label>
        <div className="rounded-md border border-border p-4 text-sm sm:col-span-2">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.2em] text-primary">{profile.whatsappOptIn ? t("whatsapp.status.on") : t("whatsapp.status.off")}</p>
          <label className="flex items-start gap-3 font-medium">
            <input className="mt-1" checked={optIn} onChange={event => setOptIn(event.target.checked)} name="whatsappOptIn" type="checkbox" />
            <span>{t("whatsapp.optIn")}</span>
          </label>
          <p className="mt-2 text-muted-foreground">{t("whatsapp.consent")}</p>
        </div>
        <input name="locale" type="hidden" value={locale} />
        <label className="flex items-center gap-3 text-sm font-medium sm:col-span-2">
          <input defaultChecked={profile.directoryVisible} name="directoryVisible" type="checkbox" />
          <span>{t("fields.directoryVisible")}</span>
        </label>
        <button className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:col-span-2 sm:justify-self-start" disabled={pending} type="submit">{t("save")}</button>
        {state.saved ? <p role="status">{t("profileFeedback.saved")}</p> : null}
      </form>
  );
}
