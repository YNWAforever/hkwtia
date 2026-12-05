import {act, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {eventFormLabels} from "@/app/[locale]/(member)/portal/events/labels";
import {CompanyProfileForm, type CompanyProfileFormLabels} from "@/components/portal/company-profile-form";
import {EventForm} from "@/components/portal/event-form";
import {HeroUpload} from "@/components/portal/hero-upload";

const rejectInput = async () => ({status: "error", code: "INVALID"} as const);
const upload = {choose: "Choose logo", alt: "Logo description", upload: "Upload logo", uploading: "Uploading", done: "Uploaded", failed: "Upload failed"};
const profileLabels: CompanyProfileFormLabels = {
  fields: {slug: "Page address", taglineEn: "Tagline (English)", taglineZhHk: "Tagline (Chinese)", descriptionZhHk: "Description", website: "Website", tags: "Tags"},
  groups: {address: "Address", tagline: "Tagline", description: "Description group"},
  logo: {label: "Logo", empty: "No logo", previewAlt: "Logo preview", external: "External image", remove: "Remove", upload},
  tagCounter: "{count} / {max}", statusLabel: {hidden: "Hidden", pending_review: "Under review", published: "Live", rejected: "Rejected"},
  reviewNotice: "Edits go to review", rejected: null, saveDraft: "Save draft", submitForReview: "Submit for review", saved: "Saved",
  submitted: "Submitted", saveChanges: "Save changes", saveSendsForReview: "Saves go to review", needsAddress: "Needs an address",
  readOnly: "Read only", viewPublic: "View public page", errors: {INVALID: "Check the highlighted fields"},
};

afterEach(() => vi.unstubAllGlobals());

describe("member editor recovery", () => {
  it("retains the new event title and description when saving fails validation", async () => {
    const labels = eventFormLabels(key => key, key => key);
    render(<EventForm action={rejectInput} canSubmit labels={labels} values={null} />);
    const title = screen.getByLabelText(labels.titleEn);
    const description = screen.getByLabelText(labels.descriptionEn);
    fireEvent.change(title, {target: {value: "Workshop"}});
    fireEvent.change(description, {target: {value: "Draft agenda"}});
    fireEvent.click(screen.getByRole("button", {name: labels.saveDraft}));

    expect(await screen.findByRole("alert")).toHaveTextContent(labels.errors.INVALID);
    expect(title).toHaveValue("Workshop");
    expect(description).toHaveValue("Draft agenda");
  });

  it("keeps the edited company profile available for correction after rejection", async () => {
    render(<CompanyProfileForm action={rejectInput} companyId="company-1" labels={profileLabels} locale="en" publicHref={null} readOnly={false}
      values={{slug: "studio", taglineEn: "Saved tagline", taglineZhHk: "", descriptionZhHk: "", website: "",
        logoMediaId: "", tags: [], status: "hidden", rejectionReason: null}} />);
    const tagline = screen.getByLabelText(profileLabels.fields.taglineEn);
    const website = screen.getByLabelText(profileLabels.fields.website);
    fireEvent.change(tagline, {target: {value: "New tagline"}});
    fireEvent.change(website, {target: {value: "invalid-url"}});
    fireEvent.click(screen.getByRole("button", {name: profileLabels.saveDraft}));

    expect(await screen.findByRole("alert")).toHaveTextContent(profileLabels.errors.INVALID);
    expect(tagline).toHaveValue("New tagline");
    expect(website).toHaveValue("invalid-url");
  });

  it("only applies the latest selected image when uploads finish in reverse order", async () => {
    const older = Promise.withResolvers<Response>();
    const newer = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise));
    const onUploaded = vi.fn();
    render(<HeroUpload labels={upload} onUploaded={onUploaded} />);
    fireEvent.change(screen.getByLabelText(upload.alt), {target: {value: "Studio logo"}});
    for (const filename of ["old.png", "new.png"]) {
      fireEvent.change(screen.getByLabelText(upload.choose), {target: {files: [new File([filename], filename, {type: "image/png"})]}});
      fireEvent.click(screen.getByRole("button", {name: upload.upload}));
    }

    await act(async () => newer.resolve(Response.json({id: "new-image"})));
    await act(async () => older.resolve(Response.json({id: "old-image"})));
    expect(onUploaded.mock.calls).toEqual([["new-image"]]);
  });
});
