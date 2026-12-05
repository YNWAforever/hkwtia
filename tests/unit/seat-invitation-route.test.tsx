import type {ReactNode} from "react";
import {render, screen} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";

const redirect = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_REDIRECT"); }));
vi.mock("next/navigation", () => ({redirect}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));
const requireActor = vi.hoisted(() => vi.fn(async () => ({kind: "member", userId: "u1", profileId: "p1"})));
vi.mock("@/lib/auth/actor", () => ({requireActor}));
const acceptSeatInvitation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/repos/seats", () => ({
  acceptSeatInvitation,
  SeatServiceError: class SeatServiceError extends Error {
    readonly code: string;
    constructor(code: string) { super(code); this.name = "SeatServiceError"; this.code = code; }
  },
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import SeatAcceptPage from "@/app/[locale]/(member)/portal/company/seats/accept/page";
import {SeatServiceError} from "@/lib/db/repos/seats";
import {beforeEach} from "vitest";

function props(searchParams: Record<string, string | undefined> = {}) {
  return {params: Promise.resolve({locale: "en"}), searchParams: Promise.resolve(searchParams)};
}

describe("seat invitation acceptance route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to the seats page and forwards the exact resolved actor to acceptSeatInvitation", async () => {
    acceptSeatInvitation.mockResolvedValueOnce({id: "s1", companyId: "company-two"});
    await expect(SeatAcceptPage(props({token: "valid-token"}))).rejects.toThrow("NEXT_REDIRECT");
    expect(acceptSeatInvitation).toHaveBeenCalledWith({kind: "member", userId: "u1", profileId: "p1"}, "valid-token");
    expect(redirect).toHaveBeenCalledWith("/portal/company/seats?companyId=company-two");
  });

  it("renders a missing-token error without calling the service at all", async () => {
    render(await SeatAcceptPage(props({})));
    expect(acceptSeatInvitation).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.generic");
    // The page title names the task, not the generic "Company" section label.
    expect(screen.getByRole("heading", {level: 1})).toHaveTextContent("seats.acceptTitle");
  });

  it("renders a distinct expired-invitation error without redirecting, without calling requireActor twice or leaking the raw error", async () => {
    acceptSeatInvitation.mockRejectedValueOnce(new SeatServiceError("INVITATION_EXPIRED"));
    render(await SeatAcceptPage(props({token: "expired-token"})));
    expect(requireActor).toHaveBeenCalledTimes(1);
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.invitationExpired");
  });

  it("renders a distinct already-accepted error, not the generic fallback", async () => {
    acceptSeatInvitation.mockRejectedValueOnce(new SeatServiceError("INVITATION_ALREADY_ACCEPTED"));
    render(await SeatAcceptPage(props({token: "used-token"})));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.invitationAlreadyAccepted");
  });

  it("renders a distinct email-mismatch error telling the user they're signed in as the wrong account", async () => {
    acceptSeatInvitation.mockRejectedValueOnce(new SeatServiceError("INVITATION_EMAIL_MISMATCH"));
    render(await SeatAcceptPage(props({token: "wrong-account-token"})));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.invitationEmailMismatch");
  });

  it("falls back to the generic message for a SeatServiceError code with no dedicated copy", async () => {
    acceptSeatInvitation.mockRejectedValueOnce(new SeatServiceError("INVALID_EMAIL"));
    render(await SeatAcceptPage(props({token: "some-token"})));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.generic");
  });

  it("renders an error and does not redirect for an unexpected non-SeatServiceError failure", async () => {
    acceptSeatInvitation.mockRejectedValueOnce(new Error("unexpected"));
    render(await SeatAcceptPage(props({token: "some-token"})));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("seats.errors.generic");
  });

  it("does not call acceptSeatInvitation before requireActor resolves an actor", async () => {
    requireActor.mockRejectedValueOnce(new Error("UNAUTHORIZED"));
    render(await SeatAcceptPage(props({token: "valid-token"})));
    expect(acceptSeatInvitation).not.toHaveBeenCalled();
  });
});
