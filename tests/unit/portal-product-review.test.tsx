import {render, screen} from "@testing-library/react";
import {beforeEach, expect, it, vi} from "vitest";
import Listing from "@/app/[locale]/(member)/portal/company/listing/page";
import {isPortalContinuation} from "@/lib/portal/continuation";

const mocks = vi.hoisted(() => ({dashboard: vi.fn(), listing: vi.fn()}));
vi.mock("next/cache", () => ({revalidatePath: vi.fn()}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => Object.assign((key: string) => key, {raw: (key: string) => key})}));
vi.mock("@/lib/auth/actor", () => ({getActor: async () => ({kind: "member", profileId: "p", userId: "u"}), requireActor: async () => ({kind: "member", profileId: "p", userId: "u"})}));
vi.mock("@/lib/portal/queries", () => ({getDashboard: mocks.dashboard}));
vi.mock("@/lib/db/repos/showcase", () => ({showcaseRepository: {getByCompany: mocks.listing}}));
const props = {params: Promise.resolve({locale: "en"}), searchParams: Promise.resolve({})};
beforeEach(() => mocks.dashboard.mockResolvedValue({companies: [{id: "company", displayName: "A", canManage: true}]}));

it.each(["published", "pending_review"])("only offers permitted actions for %s", async status => {
  mocks.listing.mockResolvedValue({status, slug: "listing"});
  render(await Listing(props));
  expect(screen.queryByRole("button", {name: "saveDraft"})).toBeNull();
  expect(screen.getByRole("button", {name: "submit"})).toBeEnabled();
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
