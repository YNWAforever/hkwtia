import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";

const bundles = ["messages/en.json", "messages/zh-HK.json"] as const;

describe("join completion next-step copy", () => {
  it.each(bundles)("does not tell an already signed-in member to sign in (%s)", (file) => {
    const messages = JSON.parse(readFileSync(file, "utf8")) as {
      Join: {nextSteps: {individualLead: string}};
    };
    const lead = messages.Join.nextSteps.individualLead;
    expect(lead.length).toBeGreaterThan(12);
    expect(lead).not.toMatch(/sign in|請登入/i);
  });
});
