import { resolveReadModelTree } from "@/tests/fixtures/resolve-read-model-tree";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bundles = {
  en: JSON.parse(
    readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8"),
  ),
} as const;

function messageAt(namespace: string | undefined, key: string): unknown {
  const root =
    namespace === undefined
      ? bundles.en
      : namespace
          .split(".")
          .reduce<unknown>(
            (v, p) => (v as Record<string, unknown> | undefined)?.[p],
            bundles.en,
          );
  return key
    .split(".")
    .reduce<unknown>(
      (v, p) => (v as Record<string, unknown> | undefined)?.[p],
      root,
    );
}

const listPublic = vi.hoisted(() => vi.fn());
const countPublic = vi.hoisted(() => vi.fn());
const searchState = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock("@/lib/db/repos/events", () => ({
  eventsRepository: { listPublic, countPublic },
}));
vi.mock("@/lib/growth/interest-action", () => ({
  submitInterestAction: vi.fn(),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async ({ namespace }: { namespace?: string }) =>
      (key: string) =>
        String(messageAt(namespace, key)),
  ),
  setRequestLocale: () => undefined,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    children,
    href,
    ...props
  }: {
    children: ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => "/events",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchState.current,
}));

import EventsPage from "@/app/[locale]/(public)/events/page";

async function renderEventsPage(
  query: Record<string, string> = {},
): Promise<void> {
  render(
    await resolveReadModelTree(
      await EventsPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve(query),
      }),
    ),
  );
}

describe("Events page donor markup", () => {
  beforeEach(() => {
    searchState.current = new URLSearchParams();
    countPublic.mockResolvedValue(0);
  });

  it("bounds each page and preserves validated filters and calendar in both navigation links", async () => {
    listPublic.mockResolvedValueOnce([]);
    countPublic.mockResolvedValueOnce(25);
    await renderEventsPage({
      page: "2",
      status: "past",
      tag: "AI",
      month: "2026-13",
      view: "calendar",
    });
    expect(listPublic).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        limit: 12,
        offset: 12,
        status: "past",
        filters: { format: null, month: null, organiser: null, tag: "ai" },
      }),
    );
    const nav = screen.getByRole("navigation", {
      name: bundles.en.Common.eventsPaginationLabel,
    });
    for (const [label, page] of [
      [bundles.en.Common.previousPage, "1"],
      [bundles.en.Common.nextPage, "3"],
    ]) {
      const url = new URL(
        within(nav).getByRole("link", { name: label }).getAttribute("href")!,
        "https://example.test",
      );
      expect(url.pathname).toBe("/events");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        status: "past",
        tag: "ai",
        view: "calendar",
        page,
      });
    }
    expect(
      document.querySelector("form.event-filter-panel input[name=page]"),
    ).toBeNull();
    expect(
      document.querySelector("form.event-quick-tabs input[name=page]"),
    ).toBeNull();
  });

  it("keeps the calendar through a status change and clearing filters", async () => {
    listPublic.mockResolvedValueOnce([]);
    await renderEventsPage({view: "calendar", status: "past", format: "online", page: "2"});
    const open = screen.getByRole<HTMLButtonElement>("button", {name: bundles.en.Events.quickTabs.open});
    expect(open).toHaveAttribute("name", "status");
    expect(open).toHaveValue("open");
    expect(Object.fromEntries(new FormData(open.form!))).toEqual({format: "online", view: "calendar"});
    const clear = screen.getByRole<HTMLAnchorElement>("link", {name: bundles.en.Events.filters.clear});
    expect(Object.fromEntries(new URL(clear.href).searchParams)).toEqual({status: "past", view: "calendar"});
  });

  it.each(["0", "-1", "2.5", "999999999999999999", "<script>"])(
    "uses the bounded first page for invalid page %s",
    async (page) => {
      listPublic.mockResolvedValueOnce([]);
      await renderEventsPage({ page });
      expect(listPublic).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ limit: 12, offset: 0 }),
      );
    },
  );

  it("renders the hero, activity strip, an EventCard grid and the recommendations/interest/closing bands", async () => {
    listPublic.mockResolvedValueOnce([
      {
        id: "1",
        slug: "ai-clinic",
        title: "AI Clinic",
        description: "d",
        startsAt: "2030-10-24T02:00:00.000Z",
        endsAt: null,
        venue: "Kwun Tong",
        capacity: 40,
        hero: null,
      },
    ]);
    await renderEventsPage();

    expect(
      screen.getByRole("heading", { level: 1, name: bundles.en.Events.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: bundles.en.Common.breadcrumbHome }),
    ).toHaveAttribute("href", "/");
    // next/image rewrites the src through the optimizer here, so decode before matching the path.
    expect(
      decodeURIComponent(
        screen
          .getByRole("img", { name: bundles.en.Events.heroImageAlt })
          .getAttribute("src") ?? "",
      ),
    ).toContain("/archive/tech-connect-community.webp");

    const strip = screen.getByRole("navigation", {
      name: bundles.en.Events.activityStrip.label,
    });
    expect(within(strip).getAllByRole("link")).toHaveLength(2);
    expect(
      within(strip).getByRole("link", {
        name: bundles.en.Events.activityStrip.showcaseLabel,
      }),
    ).toHaveAttribute("href", "/showcase");
    expect(
      within(strip).getByRole("link", {
        name: bundles.en.Events.activityStrip.openLabel,
      }),
    ).toHaveAttribute("href", "/events?status=open");

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(
      screen
        .getByRole("heading", { level: 3, name: "AI Clinic" })
        .closest("article"),
    ).toHaveClass("event-card-v2");
    expect(
      screen.getByRole("button", { name: bundles.en.Events.viewSwitch.cards }),
    ).toHaveAttribute("aria-pressed", "true");

    expect(
      screen
        .getByRole("heading", {
          level: 3,
          name: bundles.en.Events.recommendations.items.contact.title,
        })
        .closest("a"),
    ).toHaveAttribute("href", "/contact");
    expect(
      screen
        .getByRole("heading", {
          level: 3,
          name: bundles.en.Events.recommendations.items.showcase.title,
        })
        .closest("a"),
    ).toHaveAttribute("href", "/showcase");
    expect(
      screen
        .getByRole("heading", {
          level: 3,
          name: bundles.en.Events.recommendations.items.membership.title,
        })
        .closest("a"),
    ).toHaveAttribute("href", "/membership");
    expect(screen.getByText(bundles.en.Events.recommendations.items.contact.copy)).toBeInTheDocument();
    expect(screen.getByText(bundles.en.Events.recommendations.items.contact.cta)).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain('href="/launchpad"');
    expect(screen.getByText("No member solutions are published on Showcase yet.")).toBeInTheDocument();
    expect(screen.getByText("View the Member Showcase")).toBeInTheDocument();
    expect(screen.getByText("Find the pathway that matches your organisation.")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: bundles.en.Interest.submit }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: bundles.en.Events.closing.actions.primary,
      }),
    ).toHaveAttribute("href", "/contact");
    expect(
      screen.getByRole("link", {
        name: bundles.en.Events.closing.actions.secondary,
      }),
    ).toHaveAttribute("href", "/membership");
  });

  it("renders the honest-empty state with a contact action, and no view switch, when no open event exists", async () => {
    listPublic.mockResolvedValueOnce([]);
    await renderEventsPage();

    expect(
      screen.getByRole("heading", {
        level: 3,
        name: bundles.en.Events.empty.open.title,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(bundles.en.Events.statusLabel)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: bundles.en.Events.empty.action }),
    ).toHaveAttribute("href", "/contact");
    expect(
      screen.queryByRole("button", {
        name: bundles.en.Events.viewSwitch.cards,
      }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["cancelled", "cancelled"],
    ["unknown", "cancelInvalid"],
    ["invalid", "cancelInvalid"],
  ])(
    "announces the guest cancel outcome ?guest=%s beneath the hero (B-4)",
    async (guest, key) => {
      listPublic.mockResolvedValueOnce([]);
      await renderEventsPage({ guest });

      const notice = screen.getByText(bundles.en.Events.guest[key]);
      expect(notice).toHaveAttribute("role", "status");
      expect(
        notice.compareDocumentPosition(
          screen.getByRole("heading", { level: 1 }),
        ),
      ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    },
  );

  it("renders no guest notice for an unrecognised ?guest value", async () => {
    listPublic.mockResolvedValueOnce([]);
    await renderEventsPage({ guest: "<script>" });

    expect(
      screen.queryByText(bundles.en.Events.guest.cancelled),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(bundles.en.Events.guest.cancelInvalid),
    ).not.toBeInTheDocument();
  });

  it("renders the day-grouped calendar view instead of the card grid when ?view=calendar", async () => {
    searchState.current = new URLSearchParams("view=calendar");
    listPublic.mockResolvedValueOnce([
      {
        id: "1",
        slug: "ai-clinic",
        title: "AI Clinic",
        description: "d",
        startsAt: "2030-10-24T02:00:00.000Z",
        endsAt: null,
        venue: "Kwun Tong",
        capacity: 40,
        hero: null,
      },
    ]);
    await renderEventsPage({ view: "calendar" });

    expect(document.querySelector(".event-library")).not.toBeInTheDocument();
    expect(document.querySelector(".event-calendar-view")).not.toBeNull();
    expect(
      screen.getByRole("button", {
        name: bundles.en.Events.viewSwitch.calendar,
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });
  it("parses ?format into repository filters and reflects it in the filter panel (B-6)", async () => {
    listPublic.mockResolvedValueOnce([]);
    await renderEventsPage({
      status: "past",
      format: "online",
      month: "2026-13",
      tag: "AI",
    });

    expect(listPublic).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: "past",
        filters: { format: "online", month: null, organiser: null, tag: "ai" },
      }),
    );
    const panel = document.querySelector("form.event-filter-panel");
    expect(panel).toHaveAttribute("method", "get");
    expect(panel).toHaveAttribute("action", "/events");
    expect(
      within(panel as HTMLElement).getByRole("combobox", {
        name: bundles.en.Events.filters.format,
      }),
    ).toHaveValue("online");
    expect(
      within(panel as HTMLElement).getByRole("textbox", {
        name: bundles.en.Events.filters.tag,
      }),
    ).toHaveValue("ai");
    expect(panel?.querySelector("input[name=status]")).toHaveAttribute(
      "value",
      "past",
    );
    expect(panel?.querySelector("input[name=view]")).toBeNull();
    expect(
      within(panel as HTMLElement).getByRole("link", {
        name: bundles.en.Events.filters.clear,
      }),
    ).toHaveAttribute("href", "/events?status=past");
  });

  it("carries ?view=calendar through the filter panel so applying a filter keeps the calendar layout (B-6)", async () => {
    searchState.current = new URLSearchParams("view=calendar");
    listPublic.mockResolvedValueOnce([]);
    await renderEventsPage({ view: "calendar", organiser: "Acme Robotics" });

    expect(listPublic).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        filters: expect.objectContaining({ organiser: "acme-robotics" }),
      }),
    );
    const panel = document.querySelector("form.event-filter-panel");
    expect(panel?.querySelector("input[name=view]")).toHaveAttribute(
      "value",
      "calendar",
    );
  });
});
