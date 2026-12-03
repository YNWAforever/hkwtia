"use client";

import {useEffect, useState} from "react";
import {useFormStatus} from "react-dom";

import type {AppLocale} from "@/i18n/routing";
import type {LoginIntent} from "@/lib/auth/login-destination";
import {GoogleSignInButton} from "@/components/auth/google-sign-in-button";
import {localizedPath} from "@/lib/urls";

type Labels = Readonly<{
  email: string; send: string; resend: string; sending: string; google: string;
  separator: string; changeEmail: string; sent: string; googleUnavailable: string;
  providerError: string; maskedTo: string; waitSeconds: string;
}>;
type Props = Readonly<{
  intent: LoginIntent; locale: AppLocale; destination: string;
  action: (formData: FormData) => Promise<void>;
  googleEnabled: boolean; sent?: boolean; retryUntil?: number; retryAfterSeconds?: number; labels: Labels;
}>;

export function maskEmail(email: string): string {
  const [local, domain, ...extra] = email.trim().split("@");
  if (!local || !domain || extra.length) return "***";
  const parts = domain.split(".");
  const first = parts.shift();
  if (!first || parts.length === 0) return "***";
  return `${local[0]}***@${first[0]}***.${parts.join(".")}`;
}

function EmailSubmit({label, pendingLabel, disabled}: {label: string; pendingLabel: string; disabled: boolean}) {
  const {pending} = useFormStatus();
  return <button className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-50" disabled={pending || disabled} type="submit">
    {pending ? pendingLabel : label}
  </button>;
}

export function SignInForm({intent, locale, destination, action, googleEnabled, sent = false, retryUntil = 0, retryAfterSeconds = 0, labels}: Props) {
  const [email, setEmail] = useState("");
  const [masked, setMasked] = useState("");
  const [remaining, setRemaining] = useState(retryAfterSeconds);
  const maskKey = `hkwtia-login-mask-${intent}`;
  const waitKey = `hkwtia-login-resend-${intent}`;
  useEffect(() => {
    const now = Date.now();
    const validDeadline = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= now + 3_600_000 ? value : 0;
    let deadline = validDeadline(retryUntil);
    let recipient = "";
    try {
      recipient = sessionStorage.getItem(maskKey) ?? "";
      deadline = Math.max(deadline, validDeadline(Number(sessionStorage.getItem(waitKey))));
    } catch { /* The URL carries the server deadline when storage is unavailable. */ }
    if (!retryUntil && retryAfterSeconds > 0) {
      deadline ||= now + Math.min(3600, retryAfterSeconds) * 1000;
      // Upgrade old relative links in place so a reload cannot restart the timer.
      const url = new URL(window.location.href);
      url.searchParams.delete("wait");
      url.searchParams.set("retryUntil", String(deadline));
      window.history.replaceState(window.history.state, "", url);
    }
    if (deadline) {
      try {sessionStorage.setItem(waitKey, String(deadline));} catch { /* Storage is optional. */ }
    }
    const update = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const initial = setTimeout(() => {setMasked(recipient); update();}, 0);
    const timer = setInterval(update, 1000);
    return () => {clearTimeout(initial); clearInterval(timer);};
  }, [maskKey, waitKey, retryUntil, retryAfterSeconds]);

  function rememberRecipient() {
    try {
      const safeMask = maskEmail(email);
      sessionStorage.setItem(maskKey, safeMask);
    } catch { /* Private browser storage may be disabled; the server still limits sends. */ }
  }

  return <div>
    {sent ? <div className="mt-4" role="status">
      <p>{labels.sent}{masked ? ` ${labels.maskedTo} ${masked}.` : ""}</p>
      <a className="mt-2 inline-flex min-h-11 items-center text-sm underline" href={`${localizedPath(locale, intent === "admin" ? "/admin-login" : "/member-login")}?next=${encodeURIComponent(destination)}`}>{labels.changeEmail}</a>
    </div> : null}
    <GoogleSignInButton
      callbackURL={`${localizedPath(locale, intent === "admin" ? "/admin-login" : "/member-login")}?next=${encodeURIComponent(destination)}`}
      enabled={googleEnabled}
      labels={labels}
    />
    <p className="my-5 text-center text-sm text-muted-foreground">{labels.separator}</p>
    <form action={action} data-continuation={destination} data-testid={`${intent}-login-form`} onSubmit={rememberRecipient}>
      <label className="mb-2 block text-sm font-medium" htmlFor={`${intent}-login-email`}>{labels.email}</label>
      <input autoComplete="email" className="min-h-11 w-full rounded-md border border-input bg-background px-3" id={`${intent}-login-email`} name="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email}/>
      <EmailSubmit disabled={remaining > 0} label={sent ? labels.resend : labels.send} pendingLabel={labels.sending}/>
      {remaining > 0 ? <p className="mt-2 text-sm text-muted-foreground">{labels.waitSeconds} {remaining}</p> : null}
    </form>
  </div>;
}
