import {renderToStaticMarkup} from "react-dom/server";
import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";

const events = vi.hoisted(() => ({getPublicBySlug: vi.fn()}));
const auth = vi.hoisted(() => ({getActor: vi.fn(async () => null as unknown)}));
const profiles = vi.hoisted(() => ({getById: vi.fn(async () => null as unknown)}));
const registrations = vi.hoisted(() => ({getMyRegistrationStatuses: vi.fn(async (): Promise<Record<string, string>> => ({}))}));

vi.mock("@/lib/db/repos/events", () => ({eventsRepository: events}));
vi.mock("@/lib/db/repos/profiles", () => ({profilesRepository: profiles}));
vi.mock("@/lib/portal/my-events", () => registrations);
// registration-action.ts (still imported for the member form) reads requireActor from the same module.
vi.mock("@/lib/auth/actor", () => ({getActor: auth.getActor, requireActor: vi.fn()}));
vi.mock("@/lib/events/guest-registration-action", () => ({submitGuestRsvpAction: vi.fn()}));
vi.mock("@/components/marketing/guest-rsvp-form", () => ({GuestRsvpForm: ({eventId}: {eventId: string}) => <div data-event-id={eventId} data-guest-rsvp-form="true" />}));
vi.mock("@/components/marketing/ticket-checkout-form", () => ({
  TicketCheckoutForm: ({eventId, pricePerSeat, defaultBuyerName, defaultBuyerEmail, salesClosed}: {salesClosed?: boolean; eventId: string; pricePerSeat: string; defaultBuyerName?: string; defaultBuyerEmail?: string}) => (
    <div
      data-default-buyer-email={defaultBuyerEmail}
      data-default-buyer-name={defaultBuyerName}
      data-event-id={eventId}
      data-price-per-seat={pricePerSeat}
      data-sales-closed={salesClosed}
      data-ticket-checkout-form="true"
    />
  ),
}));
vi.mock("next-intl/server", () => ({getTranslations: async () => (key: string) => key, setRequestLocale: () => undefined}));
vi.mock("next/navigation", () => ({notFound: () => { throw new Error("NEXT_NOT_FOUND"); }}));
vi.mock("next/image", () => ({default: ({unoptimized, ...props}: {unoptimized?: boolean; [key: string]: unknown}) => <img {...props} data-unoptimized={String(unoptimized)} />}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@/components/portal/event-registration-form", () => ({EventRegistrationForm: ({initialStatus}: {initialStatus?: string}) => <div data-registration-form="true" data-initial-status={initialStatus} />}));

import EventPage from "@/app/[locale]/(public)/events/[slug]/page";

const props = {params: Promise.resolve({locale: "en", slug: "public-event"})};
const event = (endsAt: string, overrides: Partial<Record<string, unknown>> = {}) => ({
  id: "10000000-0000-4000-8000-000000000001",
  slug: "public-event",
  title: "Public Event",
  description: "A public Event description.",
  startsAt: "2030-01-01T09:00:00.000Z",
  endsAt,
  venue: "Hong Kong",
  capacity: 20,
  hero: null,
  format: "in_person",
  onlineUrl: null,
  tags: [],
  registrationMode: "rsvp",
  externalRegistrationUrl: null,
  organiser: null,
  ...overrides,
});

describe("event detail page donor markup", () => {
  beforeEach(() => { vi.clearAllMocks(); auth.getActor.mockResolvedValue(null); profiles.getById.mockResolvedValue(null); });

  // `organiser.slug` is null unless the company's public profile is `published`
  // (`publicMemberPageSlug`, applied in lib/db/repos/events.ts), so an unpublished or
  // slug-less organiser reaches this page as a name and must render as plain text —
  // a link to /members/[slug] would 404 (B-6, D-11).
  it("shows the organiser company in the facts grid and as Event.organizer, linking only once its member page is published (B-6, D-11)", async () => {
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {format: "online", organiser: {name: "Acme Robotics", slug: null}}));
    const unlinked = renderToStaticMarkup(await EventPage(props));
    expect(unlinked).toContain("detail.organiser");
    expect(unlinked).toContain("<strong>Acme Robotics</strong>");
    expect(unlinked).not.toContain('href="/members/');
    expect(unlinked).toContain('"organizer":{"@type":"Organization","name":"Acme Robotics"}');
    expect(unlinked).toContain('"eventAttendanceMode":"https://schema.org/OnlineEventAttendanceMode"');

    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {organiser: {name: "Acme Robotics", slug: "acme-robotics"}}));
    const linked = renderToStaticMarkup(await EventPage(props));
    expect(linked).toContain('href="/members/acme-robotics"');
    expect(linked).toMatch(/"organizer":\{"@type":"Organization","name":"Acme Robotics","url":"[^"]*\/members\/acme-robotics"\}/);

    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z"));
    expect(renderToStaticMarkup(await EventPage(props))).not.toContain("detail.organiser");
  });

  it("renders the hero, facts grid, main/aside layout and a live action bar with the guest RSVP form for an anonymous visitor", async () => {
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z"));

    const rendered = renderToStaticMarkup(await EventPage(props));

    expect(rendered).toContain('class="event-detail-hero"');
    expect(rendered).toMatch(/--wt-event-photo:\s*url\(&quot;\/editorial\/events-community\.webp&quot;\)/);
    expect(rendered).toContain('class="event-detail-facts"');
    expect(rendered).toContain('class="event-detail-layout"');
    expect(rendered).toContain('class="event-detail-aside"');
    expect(rendered).toContain('class="event-action-bar"');
    expect(rendered).toContain('data-guest-rsvp-form="true"');
    expect(rendered).toContain('data-event-id="10000000-0000-4000-8000-000000000001"');
    expect(rendered).not.toContain('data-registration-form="true"');
    expect(rendered).not.toContain("pastEventLabel");
  });

  it.each([["ticketed", "ticket-checkout"], ["rsvp", "guest-rsvp"]])("keeps the %s form in page flow and links to it from the fixed bar", async (mode, form) => {
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {registrationMode: mode, ticketPriceHkdCents: 10000}));
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await EventPage(props)), "text/html");
    const registration = doc.querySelector(`[data-${form}-form]`)!;
    expect(registration.closest(".event-action-bar")).toBeNull();
    const target = doc.querySelector(".event-action-bar a")?.getAttribute("href");
    expect(target).toMatch(/^#/);
    expect(doc.getElementById(target!.slice(1))?.contains(registration)).toBe(true);
  });

  it("keeps the member registration form for a signed-in visitor", async () => {
    auth.getActor.mockResolvedValue({kind: "member", userId: "u", profileId: "p"});
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z"));

    const rendered = renderToStaticMarkup(await EventPage(props));

    expect(rendered).toContain('data-registration-form="true"');
    expect(rendered).not.toContain('data-guest-rsvp-form="true"');
    expect(registrations.getMyRegistrationStatuses).toHaveBeenCalledWith(
      {kind: "member", userId: "u", profileId: "p"},
      ["10000000-0000-4000-8000-000000000001"],
    );
  });

  it.each(["registered", "waitlist", "attended", "no_show"])("hands a member's saved %s status to the registration form on arrival", async (status) => {
    const member = {kind: "member", userId: "u", profileId: "p"};
    auth.getActor.mockResolvedValue(member);
    const record = event("2030-01-02T09:00:00.000Z");
    events.getPublicBySlug.mockResolvedValue(record);
    registrations.getMyRegistrationStatuses.mockResolvedValueOnce({[record.id]: status});
    const rendered = renderToStaticMarkup(await EventPage(props));
    expect(rendered).toContain(`data-initial-status="${status}"`);
    expect(registrations.getMyRegistrationStatuses).toHaveBeenCalledExactlyOnceWith(member, [record.id]);
  });

  it("shows recorded attendance alongside the past-event notice", async () => {
    auth.getActor.mockResolvedValue({kind: "member", userId: "u", profileId: "p"});
    const record = event("2020-01-02T09:00:00.000Z", {startsAt: "2020-01-01T09:00:00.000Z"});
    events.getPublicBySlug.mockResolvedValue(record);
    registrations.getMyRegistrationStatuses.mockResolvedValueOnce({[record.id]: "attended"});
    const rendered = renderToStaticMarkup(await EventPage(props));
    expect(rendered).toContain("detail.pastEventNotice");
    expect(rendered).toContain("myEvents.rsvpStatus.attended");
    expect(rendered).not.toContain("data-registration-form");
  });

  it("offers a fresh RSVP after cancellation and reports a failed status read", async () => {
    auth.getActor.mockResolvedValue({kind: "member", userId: "u", profileId: "p"});
    const record = event("2030-01-02T09:00:00.000Z");
    events.getPublicBySlug.mockResolvedValue(record);
    registrations.getMyRegistrationStatuses.mockResolvedValueOnce({[record.id]: "cancelled"}).mockRejectedValueOnce(new Error("read failed"));
    expect(renderToStaticMarkup(await EventPage(props))).toContain("data-registration-form");
    const failed = renderToStaticMarkup(await EventPage(props));
    expect(failed).toContain("guest.unavailable");
    expect(failed).not.toContain("data-registration-form");
  });

  it("falls back to the guest form when the session read fails rather than 500ing the public page", async () => {
    auth.getActor.mockRejectedValue(new Error("AUTH_UNAVAILABLE"));
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z"));

    const rendered = renderToStaticMarkup(await EventPage(props));

    expect(rendered).toContain('data-guest-rsvp-form="true"');
  });

  it("links out to the organiser's site for external registration, whoever is visiting", async () => {
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {registrationMode: "external", externalRegistrationUrl: "https://tickets.example.hk/public-event"}));

    const anonymous = renderToStaticMarkup(await EventPage(props));
    expect(anonymous).toContain('href="https://tickets.example.hk/public-event"');
    expect(anonymous).toContain('rel="noopener noreferrer"');
    expect(anonymous).toContain("registerExternally");
    expect(anonymous).not.toContain('data-guest-rsvp-form="true"');
    expect(anonymous).not.toContain('data-registration-form="true"');

    auth.getActor.mockResolvedValue({kind: "member", userId: "u", profileId: "p"});
    const member = renderToStaticMarkup(await EventPage(props));
    expect(member).toContain('href="https://tickets.example.hk/public-event"');
    expect(member).not.toContain('data-registration-form="true"');
  });

  // Phase D-4a: a ticketed event is bought by a member or a guest alike, so the
  // ticket arm is selected ahead of the actor-dependent guest/member arms. A
  // signed-in member's own name and email are prefilled, which is the product
  // requirement — the form component alone cannot supply them.
  it("renders the ticket checkout form for a ticketed event, prefilling a member's details", async () => {
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {registrationMode: "ticketed", ticketPriceHkdCents: 25_000}));

    const anonymous = renderToStaticMarkup(await EventPage(props));
    expect(anonymous).toContain('data-ticket-checkout-form="true"');
    expect(anonymous).not.toContain("data-default-buyer-name");
    expect(anonymous).not.toContain("data-default-buyer-email");
    expect(anonymous).not.toContain('data-guest-rsvp-form="true"');
    expect(anonymous).not.toContain('data-registration-form="true"');

    auth.getActor.mockResolvedValue({kind: "member", userId: "u", profileId: "p"});
    profiles.getById.mockResolvedValue({id: "p", displayName: "Ada Lovelace", email: "ada@example.hk"});
    const member = renderToStaticMarkup(await EventPage(props));
    expect(member).toContain('data-ticket-checkout-form="true"');
    expect(member).toContain('data-default-buyer-name="Ada Lovelace"');
    expect(member).toContain('data-default-buyer-email="ada@example.hk"');
    expect(member).not.toContain('data-registration-form="true"');
    expect(profiles.getById).toHaveBeenCalledWith({kind: "member", userId: "u", profileId: "p"}, "p");
  });

  it("closes ticket sales at the start of an ongoing event", async () => {
    const start = new Date(Date.now() - 1000).toISOString();
    const end = new Date(Date.now() + 3600000).toISOString();
    events.getPublicBySlug.mockResolvedValue(event(end, {startsAt: start, registrationMode: "ticketed", ticketPriceHkdCents: 25_000}));
    const rendered = renderToStaticMarkup(await EventPage(props));
    expect(rendered).toContain('data-sales-closed="true"');
    expect(rendered).not.toContain('href="#event-registration"');
    expect(rendered).toContain('data-ticket-checkout-form="true"');
  });

  it("shows the past-event action bar instead of any registration form once the boundary has passed", async () => {
    events.getPublicBySlug.mockResolvedValue(event("2020-01-02T09:00:00.000Z", {startsAt: "2020-01-01T09:00:00.000Z"}));

    const rendered = renderToStaticMarkup(await EventPage(props));

    expect(rendered).toContain("pastEventLabel");
    expect(rendered).not.toContain('data-registration-form="true"');
    expect(rendered).not.toContain('data-guest-rsvp-form="true"');
  });

  it("sets --wt-event-photo from the event's own validated hero image", async () => {
    const url = "/api/media/10000000-0000-4000-8000-000000000001";
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {hero: {url, alt: "Hero"}}));

    const rendered = renderToStaticMarkup(await EventPage(props));

    expect(rendered).toMatch(new RegExp(`--wt-event-photo:\\s*url\\(&quot;${url.replace(/\//g, "\\/")}&quot;\\)`));
  });

  // A manually-entered media URL (lib/db/repos/media.ts's mediaInputSchema, via
  // isRegistrableMediaUrl) forbids "?", "#", "..", backslash and control chars, but
  // NOT "(", ")", ";", whitespace or quotes. Interpolating it raw into the
  // `url(...)` CSS token would let an admin-entered value terminate that token and
  // inject a second `background-image` declaration into the same inline style,
  // defeating the same-origin guarantee lib/media/url.ts exists to enforce. The
  // fix quotes the token and escapes embedded quotes/backslashes, so the CSS
  // parser treats the whole value -- ")" ";" and all -- as one string, not new
  // CSS syntax.
  it("quotes and escapes an admin-entered hero URL so it cannot inject a second CSS declaration", async () => {
    const malicious = "/a);background-image:url(https://evil.example.com/x.png";
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {hero: {url: malicious, alt: "Hero"}}));

    const rendered = renderToStaticMarkup(await EventPage(props));

    // The entire value must be wrapped in a single quoted url() token (React
    // HTML-escapes the CSS string's own `"` delimiters as `&quot;`).
    expect(rendered).toContain(`--wt-event-photo:url(&quot;${malicious}&quot;)`);
    // The raw, unquoted interpolation -- the injection shape -- must never appear.
    expect(rendered).not.toContain(`--wt-event-photo:url(${malicious})`);
  });

  it("escapes an embedded double quote in the hero URL instead of letting it close the CSS string early", async () => {
    const malicious = '/quote".png';
    events.getPublicBySlug.mockResolvedValue(event("2030-01-02T09:00:00.000Z", {hero: {url: malicious, alt: "Hero"}}));

    const rendered = renderToStaticMarkup(await EventPage(props));

    // Expected raw (pre-HTML-escaping) CSS text: url("/quote\".png") -- the
    // embedded quote is backslash-escaped so it stays part of the string.
    expect(rendered).toContain("--wt-event-photo:url(&quot;/quote\\&quot;.png&quot;)");
  });
});
