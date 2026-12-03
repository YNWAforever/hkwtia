import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach, describe, expect, it, vi} from "vitest";

const services = vi.hoisted(() => ({actor: vi.fn(), event: vi.fn(), profile: vi.fn()}));
vi.mock("@/lib/auth/actor", () => ({getActor: services.actor}));
vi.mock("@/lib/db/repos/events", () => ({getMemberTicketEvent: services.event}));
vi.mock("@/lib/db/repos/profiles", () => ({profilesRepository: {getById: services.profile}}));
vi.mock("next/navigation", () => ({notFound: () => {throw new Error("NOT_FOUND");}, redirect: (url: string) => {throw new Error(url);}}));
vi.mock("next-intl/server", () => ({setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key}));
vi.mock("@/lib/tickets/checkout-actions", () => ({submitTicketCheckoutAction: vi.fn(), resumeTicketCheckoutAction: vi.fn()}));

import MemberTicketPage from "@/app/[locale]/(member)/portal/events/[id]/tickets/page";

const id = "11111111-1111-4111-8111-111111111111";
const actor = {kind: "member", profileId: "profile-1", userId: "user-1"};
const event = {id, title: "私人工作坊", startsAt: "2099-01-01T00:00:00Z", ticketPriceHkdCents: 25000};
const page = () => MemberTicketPage({params: Promise.resolve({id, locale: "zh-HK"})});
beforeEach(() => {
  vi.resetAllMocks();
  services.actor.mockResolvedValue(actor);
  services.event.mockResolvedValue(event);
  services.profile.mockResolvedValue({displayName: "Ada Chan", email: "ada@example.test"});
});

describe("private event tickets", () => {
  it("opens the selected event's checkout for an eligible member in the current language", async () => {
    const html = renderToStaticMarkup(await page());
    expect(services.event).toHaveBeenCalledWith(actor, id, "zh-HK");
    expect(html).toContain(event.title);
    expect(html).toContain(`name="eventId" value="${id}"`);
    expect(html).toContain("ada@example.test");
    expect(html).toContain('href="/zh/refund-policy"');
  });
  it("preserves the event across sign-in and withholds checkout when membership is inactive", async () => {
    services.actor.mockResolvedValueOnce(null);
    await expect(page()).rejects.toThrow(`/zh/member-login?next=${encodeURIComponent(`/portal/events/${id}/tickets`)}`);
    expect(services.event).not.toHaveBeenCalled();
    services.event.mockRejectedValueOnce(new Error("MEMBERSHIP_INACTIVE"));
    const html = renderToStaticMarkup(await page());
    expect(html).toContain("activeMembershipRequired");
    expect(html).not.toContain('name="buyerEmail"');
    expect(services.profile).not.toHaveBeenCalled();
  });
  it("withholds missing events and closes ticket sales when an event starts", async () => {
    services.event.mockResolvedValueOnce(null);
    await expect(page()).rejects.toThrow("NOT_FOUND");
    services.event.mockResolvedValueOnce({...event, startsAt: "2020-01-01T00:00:00Z"});
    const html = renderToStaticMarkup(await page());
    expect(html).toContain("recoveryLoading");
    expect(html).toContain("errors.EVENT_CLOSED");
    expect(html).not.toContain('name="buyerEmail"');
  });
});
