import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen, within} from "@testing-library/react";
import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";

const bundles = {
  en: JSON.parse(readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8")),
  "zh-HK": JSON.parse(readFileSync(resolve(process.cwd(), "messages/zh-HK.json"), "utf8")),
} as const;

function messageAt(locale: "en" | "zh-HK", namespace: string, key: string): unknown {
  const root = namespace.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], bundles[locale]);
  return key.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], root);
}

const listPublic = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace: string}) =>
    (key: string) => String(messageAt(locale, namespace, key))),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@/lib/db/repos/events", () => ({eventsRepository: {listPublic}}));

describe("OpenNow", () => {
  it("renders the #home-discover honest-empty state and both interest actions when no event is open", async () => {
    listPublic.mockResolvedValueOnce([]);
    const {OpenNow} = await import("@/components/home/open-now");
    render(await OpenNow({locale: "en"}));

    expect(document.querySelector("#home-discover")).not.toBeNull();
    const heading = screen.getByRole("heading", {level: 3, name: bundles.en.Home.openNow.empty.title});
    expect(heading.closest(".honest-empty")).not.toBeNull();
    expect(screen.queryByText(bundles.en.Home.openNow.statusLabel)).not.toBeInTheDocument();
    expect(document.querySelector("#home-discover .status-label")).toBeNull();
    const updates = screen.getAllByRole("link", {name: bundles.en.Home.openNow.updatesAction});
    expect(updates).toHaveLength(1);
    expect(updates[0]).toHaveAttribute("href", "mailto:contact@hkwtia.org");
  });

  it("renders up to 3 open events as cards linking to their own event page when available", async () => {
    listPublic.mockResolvedValueOnce([
      {id: "1", slug: "ai-clinic", title: "AI Clinic", description: "d", startsAt: "2026-10-01T02:00:00.000Z", endsAt: null, venue: "Kwun Tong", capacity: 40, hero: null},
      {id: "2", slug: "demo-day", title: "Demo Day", description: "d", startsAt: "2026-11-01T02:00:00.000Z", endsAt: null, venue: null, capacity: null, hero: null},
    ]);
    const {OpenNow} = await import("@/components/home/open-now");
    render(await OpenNow({locale: "en"}));

    expect(screen.queryByText(bundles.en.Home.openNow.empty.title)).not.toBeInTheDocument();
    const heading = screen.getByRole("heading", {level: 3, name: "AI Clinic"});
    const card = heading.closest("a")!;
    expect(card).toHaveAttribute("href", "/events/ai-clinic");
    expect(within(card).getByText(/Kwun Tong/)).toBeInTheDocument();
    expect(screen.getByRole("heading", {level: 3, name: "Demo Day"})).toBeInTheDocument();
    expect(listPublic).toHaveBeenCalledWith(
      {kind: "anonymous", userId: null},
      expect.objectContaining({status: "open", locale: "en", limit: 3}),
    );
  });

  it("backs an empty state with the most recent completed event, from a separate past read", async () => {
    listPublic.mockReset();
    listPublic
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {id: "9", slug: "asia-smart-innovation-awards-2025", title: "Asia Smart Innovation Awards 2025", description: "d", startsAt: "2025-10-16T10:00:00.000Z", endsAt: null, venue: "Cordis Hong Kong", capacity: null, hero: null},
      ]);
    const {OpenNow} = await import("@/components/home/open-now");
    render(await OpenNow({locale: "en"}));

    // "Nothing is open" was the whole answer the second section of the homepage gave. The
    // record beside it is proof the programme runs, linked to its own page -- never presented
    // as open, and read with status "past" so it cannot be.
    expect(screen.getByRole("heading", {level: 3, name: bundles.en.Home.openNow.empty.title})).toBeInTheDocument();
    const record = screen.getByRole("link", {name: /Asia Smart Innovation Awards 2025/});
    expect(record).toHaveAttribute("href", "/events/asia-smart-innovation-awards-2025");
    expect(record.closest(".open-now-record")).toHaveTextContent(bundles.en.Home.openNow.recordLabel);
    expect(listPublic).toHaveBeenNthCalledWith(2,
      {kind: "anonymous", userId: null},
      expect.objectContaining({status: "past", locale: "en", limit: 1}),
    );
  });

  it("keeps the honest empty state when the past read fails", async () => {
    listPublic.mockReset();
    listPublic.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("db down"));
    const {OpenNow} = await import("@/components/home/open-now");
    render(await OpenNow({locale: "en"}));

    expect(screen.getByRole("heading", {level: 3, name: bundles.en.Home.openNow.empty.title})).toBeInTheDocument();
    expect(document.querySelector(".open-now-record")).toBeNull();
  });

  it("shows recovery instead of a zero-event claim when the read rejects", async () => {
    listPublic.mockRejectedValueOnce(new Error("db down"));
    const {OpenNow} = await import("@/components/home/open-now");
    render(await OpenNow({locale: "en"}));

    expect(screen.getByRole("heading", {level: 3, name: bundles.en.Home.openNow.unavailable.title})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: bundles.en.Home.openNow.empty.title})).not.toBeInTheDocument();
  });
});
