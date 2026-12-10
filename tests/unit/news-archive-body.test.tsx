import {render, screen} from "@testing-library/react";
import {describe, expect, it} from "vitest";

import {NewsArchiveBody} from "@/components/marketing/news-archive-body";
import type {ArchiveBlock} from "@/lib/news/archive-document";

const labels = {
  externalHint: " (opens in a new tab)",
  missingPhoto: "missing",
  openPhoto: "open",
  missingFile: "missing file",
  consentOpen: "Member photograph withheld. Consent to publish this portrait is still open.",
  unprovenPhoto: "This photograph is not shown. The current public file is not proven identical to the export.",
};

function figure(overrides: Partial<Extract<ArchiveBlock, {type: "figure"}>>): ArchiveBlock {
  return {
    type: "figure",
    sourceUrl: "https://hkwtia.org/wp-content/uploads/example.jpg",
    alt: "",
    caption: [],
    localPath: "/images/news-archive/display/example.jpg",
    originalPath: "/images/news-archive/original/example.jpg",
    sha256: "a".repeat(64),
    error: null,
    assetStatus: "stored",
    ...overrides,
  };
}

describe("news archive figure limits", () => {
  it("shows a stored photograph whose bytes are not under a hold", () => {
    const {container} = render(<NewsArchiveBody blocks={[figure({byteClaim: "wxr-size-match"})]} labels={labels} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/images/news-archive/display/example.jpg");
  });

  it("keeps a figure caption when the photograph has its own alt", () => {
    render(<NewsArchiveBody blocks={[figure({alt: "Award presentation"})]} labels={labels} />);
    expect(screen.getByRole("img", {name: "Award presentation"})).toBeTruthy();
    const caption = screen.getByRole("link", {name: "Award presentation"});
    expect(caption.closest("figcaption")).not.toBeNull();
    expect(caption).toHaveAttribute("href", "/images/news-archive/original/example.jpg");
  });

  it("omits the caption and leaves the image alt empty when the figure has none", () => {
    const {container} = render(<NewsArchiveBody blocks={[figure({alt: ""})]} labels={labels} />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("alt")).toBe("");
    expect(container.querySelector("figcaption")).toBeNull();
    expect(container.querySelector("figure a")).toBeNull();
    expect(container.textContent).not.toContain("Archived photograph");
  });

  it("withholds a current public file that is not proven identical to the export", () => {
    const {container} = render(<NewsArchiveBody blocks={[figure({byteClaim: "current-url-not-wxr-proven"})]} labels={labels} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(labels.unprovenPhoto)).toBeNull();
    expect(container.querySelector("p")).toBeNull();
  });

  it("withholds a member portrait while consent is open", () => {
    const {container} = render(<NewsArchiveBody blocks={[figure({consent: "open-member-portrait"})]} labels={labels} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(labels.consentOpen)).toBeNull();
    expect(container.querySelector("p")).toBeNull();
  });

  it("does not substitute a file or a note for the open ExCo photograph", () => {
    const {container} = render(<NewsArchiveBody blocks={[figure({localPath: null, originalPath: null, sha256: null, assetStatus: "open", error: "open-awaiting-parent-file", byteClaim: undefined})]} labels={labels} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(labels.openPhoto)).toBeNull();
    expect(container.querySelector("p")).toBeNull();
  });

  it("still names a missing photograph that is not one of the withheld cases", () => {
    render(<NewsArchiveBody blocks={[figure({localPath: null, originalPath: null, sha256: null, assetStatus: "unresolved", byteClaim: undefined})]} labels={labels} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(labels.missingPhoto)).toBeTruthy();
  });
});
