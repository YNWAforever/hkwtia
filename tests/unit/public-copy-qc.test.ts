import {describe, expect, it} from "vitest";

import {siteContact} from "@/config/site";
import en from "@/messages/en.json";
import zhHK from "@/messages/zh-HK.json";

// QC 2026-12-05: visitor-facing copy must agree with itself and with the repo's own facts.
describe("public copy consistency", () => {
  it("states one association age on the history page, in both locales", () => {
    // Established 2001 (content/milestones.ts); the page said twenty-five in its meta
    // description and twenty-six in its intro.
    expect(en.History.metaDescription).toMatch(/^Twenty-five years/);
    expect(en.History.intro).toContain("twenty-five years");
    expect(zhHK.History.metaDescription).toContain("二十五年");
    expect(zhHK.History.intro).toContain("二十五年");
  });

  it("does not promise a WhatsApp concierge while no WhatsApp number is configured", () => {
    if (siteContact.whatsapp) return;
    expect(en.AiTransparency.sections[0]?.body[0]).not.toMatch(/WhatsApp/);
    expect(zhHK.AiTransparency.sections[0]?.body[0]).not.toMatch(/WhatsApp/);
  });

  it("describes programmes without developer jargon", () => {
    expect(en.Programmes.hero.lead).not.toMatch(/typed record/i);
    expect(zhHK.Programmes.hero.lead).not.toMatch(/結構化紀錄/);
  });

  it("publishes profile links without tracking query strings", () => {
    for (const bundle of [en, zhHK]) {
      expect(bundle.Committees.roster["larry-lam"].linkedIn).toBe("https://www.linkedin.com/in/larry-lam-2175a216/");
    }
  });
});
