import {render, screen} from "@testing-library/react";
import {beforeEach, expect, it, vi} from "vitest";
import Company from "@/app/[locale]/(member)/portal/company/page";
import Seats from "@/app/[locale]/(member)/portal/company/seats/page";
import Tools from "@/app/[locale]/(member)/portal/tools/page";
import Tool from "@/app/[locale]/(member)/portal/tools/[key]/page";
import Profile from "@/app/[locale]/(member)/portal/profile/page";
import Listing from "@/app/[locale]/(member)/portal/company/listing/page";
import {updateCompanyAction, updateProfileAction} from "@/lib/portal/commands";
import {isPortalContinuation} from "@/lib/portal/continuation";

const mocks = vi.hoisted(() => ({dashboard: vi.fn(), listing: vi.fn(), company: vi.fn()}));
vi.mock("next/cache", () => ({revalidatePath: vi.fn()}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key}));
vi.mock("@/lib/auth/actor", () => ({getActor: async () => ({kind: "member", profileId: "p", userId: "u"}), requireActor: async () => ({kind: "member", profileId: "p", userId: "u"})}));
vi.mock("@/lib/portal/queries", () => ({getDashboard: mocks.dashboard}));
vi.mock("@/lib/db/repos/showcase", () => ({showcaseRepository: {getByCompany: mocks.listing}}));
vi.mock("@/lib/portal/command-core", async importOriginal => ({...await importOriginal<typeof import("@/lib/portal/command-core")>(), updateCompany: mocks.company}));
const props = {params: Promise.resolve({locale: "en"}), searchParams: Promise.resolve({})};
beforeEach(() => mocks.dashboard.mockResolvedValue({companies: [{id: "company", displayName: "A", canManage: true}]}));

it("preserves visibility when the company overview is submitted", async () => {
  const data = new FormData(); data.set("legalName", "New name");
  await updateCompanyAction(data);
  expect(mocks.company.mock.lastCall?.[1]).not.toHaveProperty("directoryVisible");
});
it("returns a field error for a missing opted-in number", async () => {
  const data = new FormData(); data.set("displayName", "New name"); data.set("whatsappOptIn", "on");
  await expect(updateProfileAction(data)).resolves.toMatchObject({errors: {whatsappNumber: "numberRequired"}});
});
it.each([
  ["profile", Profile], ["company", Company], ["seats", Seats], ["listing", Listing], ["tools", Tools], ["tool detail", Tool],
] as const)("guides an inactive member to their status from %s", async (_name, page) => {
  mocks.dashboard.mockRejectedValueOnce(new Error("MEMBERSHIP_INACTIVE"));
  render(await page({...props, params: Promise.resolve({locale: "en", key: "content-calendar"})}));
  expect(screen.getByRole("link")).toHaveAttribute("href", "/portal");
});
it.each(["published", "pending_review"])("only offers permitted actions for %s", async status => {
  mocks.listing.mockResolvedValue({status, slug: "listing"});
  render(await Listing(props));
  expect(screen.queryByRole("button", {name: "showcaseListing.saveDraft"})).toBeNull();
  expect(screen.getByRole("button", {name: "showcaseListing.submit"})).toBeEnabled();
});
it("shows revision feedback inside the rejected listing editor", async () => {
  mocks.listing.mockResolvedValue({status: "rejected", slug: "listing", rejectionReason: "Correct the address"});
  render(await Listing(props)); expect(screen.getByText("Correct the address")).toBeVisible();
});
it("retains only a valid Documents pagination pair", () => {
  const path = "/portal/documents?membership=beefaaaa-0000-4000-a000-000000000001&after=in_saved";
  expect(isPortalContinuation(path)).toBe(true);
  expect(isPortalContinuation(path + "&after=in_other")).toBe(false);
  expect(isPortalContinuation(path.replace("in_saved", "bad"))).toBe(false);
});
