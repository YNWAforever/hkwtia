import {render, screen} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";
import Directory from "@/app/[locale]/(member)/portal/directory/page";
import Events from "@/app/[locale]/(member)/portal/events/page";
import Documents from "@/app/[locale]/(member)/portal/documents/page";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/content", () => ({searchDirectory: load, getMemberEvents: load, getDocumentPage: load}));
vi.mock("@/lib/auth/actor", () => ({requireActor: async () => ({kind: "member", profileId: "one"})}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key}));

describe.each([["directory", Directory], ["events", Events], ["documents", Documents]] as const)("%s membership access", (_name, page) => {
  const props = {params: Promise.resolve({locale: "zh-HK"}), searchParams: Promise.resolve({})};
  it("guides an ineligible member back to their membership status", async () => {
    load.mockRejectedValueOnce(new Error("MEMBERSHIP_INACTIVE"));
    render(await page(props));
    expect(screen.getByRole("link")).toHaveAttribute("href", "/zh/portal");
    expect(screen.getByRole("heading", {level: 1})).toBeVisible();
  });
  it("propagates a genuine service failure", async () => {
    load.mockRejectedValueOnce(new Error("DB_UNAVAILABLE"));
    await expect(page(props)).rejects.toThrow("DB_UNAVAILABLE");
  });
});
