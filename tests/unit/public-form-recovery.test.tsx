import {act, fireEvent, render, screen} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";
import {InterestForm} from "@/components/marketing/interest-form";
import {CohortApplicationForm} from "@/components/marketing/cohort-application-form";
import {JoinForm} from "@/components/join/join-form";
import {RequestIntroForm} from "@/components/marketing/request-intro-form";
import en from "@/messages/en.json";

async function submit(form: HTMLFormElement) {
  await act(async () => {form.requestSubmit();});
}

describe("public form recovery", () => {
  it("keeps join profile fields and consent after a validation error", async () => {
    render(<JoinForm action={async () => ({fieldErrors: {phone: "Check phone"}})} fieldNames={["phone"]} submitLabel="Save" pendingLabel="Saving"><input aria-label="Name"/><input aria-label="Consent" type="checkbox"/></JoinForm>);
    fireEvent.change(screen.getByLabelText("Name"), {target: {value: "Ada"}});
    fireEvent.click(screen.getByLabelText("Consent"));
    await submit(screen.getByRole<HTMLButtonElement>("button").form!);
    expect(screen.getByRole("alert")).toHaveTextContent("Check phone");
    expect(screen.getByLabelText("Name")).toHaveValue("Ada");
    expect(screen.getByLabelText("Consent")).toBeChecked();
  });

  it("keeps the showcase message after rejection and clears it on success", async () => {
    const labels = en.Showcase.details.form;
    const action = vi.fn().mockResolvedValueOnce({ok: false, code: "invalid"}).mockResolvedValueOnce({ok: true});
    render(<RequestIntroForm action={action} labels={labels} locale="en" slug="company"/>);
    const message = screen.getByLabelText(labels.message);
    fireEvent.change(message, {target: {value: "Please introduce us"}});
    const form = screen.getByRole<HTMLButtonElement>("button").form!;
    await submit(form);
    expect(message).toHaveValue("Please introduce us");
    await submit(form);
    expect(message).toHaveValue("");
  });

  it("preserves the activity signup after rejection and clears it after a successful retry", async () => {
    const action = vi.fn().mockResolvedValueOnce({ok: false, code: "invalid"}).mockResolvedValueOnce({ok: true});
    render(<InterestForm locale="en" labels={en.Interest} action={action}/>);
    const form = screen.getByRole<HTMLButtonElement>("button", {name: en.Interest.submit}).form!;
    const name = screen.getByLabelText(en.Interest.displayName);
    const email = screen.getByLabelText(en.Interest.email);
    fireEvent.change(name, {target: {value: "Ada"}});
    fireEvent.change(email, {target: {value: "mistyped"}});
    fireEvent.click(screen.getByLabelText(en.Interest.whatsappOptIn));
    fireEvent.change(screen.getByLabelText(en.Interest.whatsappNumber), {target: {value: "+85291234567"}});
    await submit(form);
    expect(screen.getByText(en.Interest.invalid)).toBeVisible();
    expect(Object.fromEntries(new FormData(form))).toMatchObject({displayName: "Ada", email: "mistyped", whatsappOptIn: "on", whatsappNumber: "+85291234567"});
    fireEvent.change(email, {target: {value: "ada@example.test"}});
    await submit(form);
    expect(screen.getByText(en.Interest.success)).toBeVisible();
    expect(name).toHaveValue("");
    expect(screen.getByLabelText(en.Interest.whatsappOptIn)).not.toBeChecked();
  });

  // Launch Pad is hidden on main, so its message namespace is gone and the sign-in link now leads to /join?next=/contact.
  const cohortLabels = {
    title: "Apply", cohort: "Cohort", market: "Target market", readiness: "Readiness", consent: "I consent", submit: "Apply", submitting: "Applying",
    success: "Application received", invalid: "Check the fields", unauthorized: "Sign in first", signIn: "Sign in", error: "Unable to submit",
  };
  it.each(["en", "zh-HK"] as const)("preserves the %s application and offers sign-in", async (locale) => {
    const labels = cohortLabels;
    const action = vi.fn().mockResolvedValueOnce({status: "unauthorized"}).mockResolvedValueOnce({status: "success"});
    render(<CohortApplicationForm locale={locale} labels={labels} action={action} cohorts={[{id: "cohort-one", name: "Open cohort"}]}/>);
    const form = screen.getByRole<HTMLButtonElement>("button", {name: labels.submit}).form!;
    fireEvent.change(screen.getByLabelText(labels.cohort), {target: {value: "cohort-one"}});
    fireEvent.change(screen.getByLabelText(labels.market), {target: {value: "Singapore"}});
    fireEvent.change(screen.getByLabelText(labels.readiness), {target: {value: "Ready for a pilot"}});
    fireEvent.click(screen.getByLabelText(labels.consent));
    await submit(form);
    const signIn = new URL(screen.getByRole<HTMLAnchorElement>("link", {name: labels.signIn}).href);
    expect(signIn.pathname).toBe(locale === "en" ? "/join" : "/zh/join");
    expect(signIn.searchParams.get("next")).toBe("/contact");
    expect(Object.fromEntries(new FormData(form))).toMatchObject({cohortId: "cohort-one", market: "Singapore", readiness: "Ready for a pilot", consent: "on"});
    await submit(form);
    expect(screen.getByText(labels.success)).toBeVisible();
    expect(screen.getByLabelText(labels.readiness)).toHaveValue("");
    expect(screen.getByLabelText(labels.consent)).not.toBeChecked();
  });
});
