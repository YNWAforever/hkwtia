import {act, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {eventFormLabels} from "@/app/[locale]/(member)/portal/events/labels";
import {CompanyProfileForm} from "@/components/portal/company-profile-form";
import {EventForm} from "@/components/portal/event-form";
import {HeroUpload} from "@/components/portal/hero-upload";
import en from "@/messages/en.json";

const rejectInput = async () => ({status: "error", code: "INVALID"} as const);
const profileLabels = {...en.Portal.companyProfile, readOnly: en.Portal.readOnly, rejected: null};

afterEach(() => vi.unstubAllGlobals());

describe("member editor recovery", () => {
  it("retains the new event title and description when saving fails validation", async () => {
    const labels = eventFormLabels(key => key);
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
    render(<CompanyProfileForm action={rejectInput} labels={profileLabels} locale="en" publicHref={null} readOnly={false}
      values={{slug: "studio", taglineEn: "Saved tagline", taglineZhHk: "", descriptionZhHk: "", website: "",
        logoMediaId: "", tags: [], status: "hidden", rejectionReason: null}} />);
    const tagline = screen.getByLabelText(profileLabels.fields.taglineEn);
    const website = screen.getByLabelText(profileLabels.fields.website);
    fireEvent.change(tagline, {target: {value: "New tagline"}});
    fireEvent.change(website, {target: {value: "invalid-url"}});
    fireEvent.click(screen.getByRole("button", {name: profileLabels.save}));

    expect(await screen.findByRole("alert")).toHaveTextContent(profileLabels.errors.INVALID);
    expect(tagline).toHaveValue("New tagline");
    expect(website).toHaveValue("invalid-url");
  });

  it("only applies the latest selected image when uploads finish in reverse order", async () => {
    const older = Promise.withResolvers<Response>();
    const newer = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise));
    const onUploaded = vi.fn();
    const labels = profileLabels.logo;
    render(<HeroUpload labels={labels} onUploaded={onUploaded} />);
    fireEvent.change(screen.getByLabelText(labels.alt), {target: {value: "Studio logo"}});
    for (const filename of ["old.png", "new.png"]) {
      fireEvent.change(screen.getByLabelText(labels.choose), {target: {files: [new File([filename], filename, {type: "image/png"})]}});
      fireEvent.click(screen.getByRole("button", {name: labels.upload}));
    }

    await act(async () => newer.resolve(Response.json({id: "new-image"})));
    await act(async () => older.resolve(Response.json({id: "old-image"})));
    expect(onUploaded.mock.calls).toEqual([["new-image"]]);
  });
});
