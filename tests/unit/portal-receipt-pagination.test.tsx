import {render, screen} from "@testing-library/react";
import {beforeEach, expect, it, vi} from "vitest";
import DocumentsPage from "@/app/[locale]/(member)/portal/documents/page";
import messages from "@/messages/zh-HK.json";

const services = vi.hoisted(() => ({memberships: vi.fn(), billingAccess: vi.fn(), invoices: vi.fn()}));
const owner = {kind: "member", profileId: "owner", userId: "user"};
vi.mock("@/lib/auth/actor", () => ({getActor: async () => owner, requireActor: async () => owner}));
vi.mock("@/lib/db/repos/memberships", () => ({membershipsRepository: {list: services.memberships, getBillingAccess: services.billingAccess}}));
vi.mock("@/lib/billing/stripe", () => ({stripeBillingAdapter: () => ({listInvoicePage: services.invoices})}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key}));
const page = (query = {}) => DocumentsPage({params: Promise.resolve({locale: "zh-HK"}), searchParams: Promise.resolve(query)});
const membership = {id: "membership-a", planCode: "corporate", status: "active", stripeCustomerId: "cus_owned"};
const invoice = {id: "in_recent", created: 1700000000, currency: "hkd", amountPaid: 50000, status: "paid", hostedInvoiceUrl: "https://billing.example.test/receipt"};

beforeEach(() => {
  vi.resetAllMocks();
  services.memberships.mockResolvedValue([membership]);
  services.billingAccess.mockResolvedValue(membership);
});

it("opens older invoices through the localized Documents link and rechecks the selected membership", async () => {
  services.invoices.mockResolvedValueOnce({items: [invoice], nextCursor: "in_recent"}).mockResolvedValueOnce({items: [{...invoice, id: "in_older", hostedInvoiceUrl: "https://billing.example.test/older"}], nextCursor: null});
  const first = render(await page());
  const href = screen.getByRole("link", {name: "documents.older"}).getAttribute("href")!;
  const url = new URL(href, "https://example.test");
  expect(url.pathname).toBe("/zh/portal/documents");
  first.unmount();
  render(await page(Object.fromEntries(url.searchParams)));
  // Receipts are titled by amount, so the invoice is identified by its hosted link.
  expect(document.querySelector('a[href="https://billing.example.test/older"]')).not.toBeNull();
  expect(screen.getByRole("link", {name: "documents.latest"})).toHaveAttribute("href", "/zh/portal/documents");
  expect(services.invoices).toHaveBeenLastCalledWith("cus_owned", "in_recent");
  expect(services.billingAccess).toHaveBeenCalledTimes(2);
});

it("withholds receipts for a different membership and a company member without billing access", async () => {
  await page({membership: "other", after: "in_recent"});
  expect(services.billingAccess).not.toHaveBeenCalled();
  services.billingAccess.mockRejectedValue(new Error("FORBIDDEN"));
  render(await page({membership: membership.id, after: "in_recent"}));
  expect(screen.getByText("documents.empty")).toBeVisible();
  expect(services.invoices).not.toHaveBeenCalled();
});

it("omits unpaid invoices from receipts", async () => {
  services.invoices.mockResolvedValue({items: [invoice, {...invoice, id: "in_open", status: "open", amountPaid: 0}], nextCursor: null});
  render(await page());
  expect(screen.getAllByRole("heading", {level: 3})).toHaveLength(1);
});

// Main's wording, which names approved resources as well as receipts, was kept when main was merged.
it("describes the available receipts in both languages", async () => {
  const en = (await import("@/messages/en.json")).default.Portal.documents;
  expect(en.description).toMatch(/receipts/i);
  expect(messages.Portal.documents.description).toContain("收據");
});
