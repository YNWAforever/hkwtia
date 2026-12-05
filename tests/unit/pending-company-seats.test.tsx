import {renderToStaticMarkup} from "react-dom/server";
import {expect, it, vi} from "vitest";
import CompanySeatsPage from "@/app/[locale]/(member)/portal/company/seats/page";

const overview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/seats", () => ({getSeatOverview: overview}));
vi.mock("@/lib/auth/server", () => ({auth: {}}));
vi.mock("@/lib/auth/actor", () => ({getActor: async () => ({kind: "member", profileId: "owner"}), requireActor: async () => ({kind: "member", profileId: "owner"})}));
vi.mock("@/lib/portal/queries", () => ({getDashboard: async () => ({companies: [{id: "company", displayName: "Company"}], memberships: [{companyId: "company", status: "pending_review"}]})}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key}));

it("explains pending company seats before reading any seat data", async () => {
  const page = await CompanySeatsPage({params: Promise.resolve({locale: "en"}), searchParams: Promise.resolve({})});
  expect(renderToStaticMarkup(page)).toContain("seats.pendingMembership");
  expect(overview).not.toHaveBeenCalled();
});
