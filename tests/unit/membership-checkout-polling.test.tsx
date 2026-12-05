import {act, render, screen} from "@testing-library/react";
import type {ComponentProps} from "react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {CheckoutStatus} from "@/components/billing/checkout-status";

const labels = {processing: "Waiting for webhook", active: "Open portal", review: "Under review", failed: "Check status"};
const props = {status: "processing" as const, labels, membershipId: "membership-a", statusUrl: "/api/membership/checkout-status?membershipId=membership-a", timeoutLabel: "Still processing"};

afterEach(() => {vi.useRealTimers(); vi.unstubAllGlobals();});

describe("membership checkout polling", () => {
  it("reads status after three seconds and stops after an active webhook projection", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ok: true, json: async () => ({status: "active"})});
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutStatus {...props as ComponentProps<typeof CheckoutStatus>}/>);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {await vi.advanceTimersByTimeAsync(3000);});
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(screen.getByRole("status").textContent).toBe("Open portal");
    await act(async () => {await vi.advanceTimersByTimeAsync(6000);});
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("polls every three seconds until the one-minute deadline and then offers manual verification", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ok: true, json: async () => ({status: "processing"})});
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutStatus {...props as ComponentProps<typeof CheckoutStatus>}/>);
    await act(async () => {await vi.advanceTimersByTimeAsync(60_000);});
    expect(fetchMock).toHaveBeenCalledTimes(19);
    expect(screen.getByRole("status").textContent).toBe("Waiting for webhook");
    expect(screen.getByRole("note").textContent).toBe("Still processing");
    await act(async () => {await vi.advanceTimersByTimeAsync(30_000);});
    expect(fetchMock).toHaveBeenCalledTimes(19);
  });

  it("offers recovery at the deadline even when the first request never settles", async () => {
    vi.useFakeTimers();
    const pendingRequest = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() => new Promise(() => {}));
    vi.stubGlobal("fetch", pendingRequest);
    render(<CheckoutStatus {...props} manualCheck={{href: "/check", label: "Check again"}} support={{href: "/contact", label: "Contact support"}}/>);
    await act(async () => {await vi.advanceTimersByTimeAsync(60_000);});
    expect(screen.getByRole("status")).toHaveTextContent(labels.processing);
    expect(screen.getByRole("link", {name: "Check again"})).toHaveAttribute("href", "/check");
    expect(screen.getByRole("link", {name: "Contact support"})).toHaveAttribute("href", "/contact");
    expect(pendingRequest).toHaveBeenCalledOnce();
    expect(pendingRequest.mock.calls[0][1].signal?.aborted).toBe(true);
  });

  it("stops on unmount without making a status request", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const view = render(<CheckoutStatus {...props as ComponentProps<typeof CheckoutStatus>}/>);
    view.unmount();
    await act(async () => {await vi.advanceTimersByTimeAsync(6000);});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
