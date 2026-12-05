import type {Organization, WithContext} from "schema-dts";
import {describe, expect, it} from "vitest";

import {
  organizationId,
  websiteId,
  buildArticleData,
  buildContactPageData,
  buildEventData,
  buildEventSeriesData,
  buildMemberOrganizationData,
  buildOrganizationData,
  buildPersonData,
  buildWebSiteData,
} from "@/lib/structured-data";
import {absoluteUrl} from "@/lib/urls";

type Json = Record<string, unknown>;
const asJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Json;

// One WTIA entity, referenced everywhere by @id. Before this, every Article, EventSeries and
// member page re-serialised a fresh anonymous Organization, so a crawler saw N unrelated
// organisations with the same name rather than one association publishing N things.
describe("WTIA entity graph", () => {
  it("gives the association a stable @id and only repo-backed facts", () => {
    const data = buildOrganizationData() as WithContext<Exclude<Organization, string>>;
    const json = asJson(data);

    expect(organizationId()).toBe(`${absoluteUrl("/")}#organization`);
    expect(json["@id"]).toBe(organizationId());
    // Legal names: lib/seo/llms-txt.ts (Willy Approve t341s1501).
    expect(json.legalName).toBe("HONG KONG WIRELESS TECHNOLOGY INDUSTRY ASSOCIATION LIMITED");
    // Established 2001: content/milestones.ts and About.foundedBody.
    expect(json.foundingDate).toBe("2001");
    // The four profiles the footer already links.
    expect(json.sameAs).toEqual([
      "https://www.facebook.com/wtiawdc",
      "https://www.linkedin.com/company/hkwtia",
      "https://www.youtube.com/channel/UCEzOTl6KhFFeQQ8O09Y-ndA",
      "https://www.instagram.com/hkwtia/",
    ]);
    expect(json.contactPoint).toEqual([
      {"@type": "ContactPoint", contactType: "general enquiries", email: "contact@hkwtia.org", availableLanguage: ["en", "zh-Hant"]},
    ]);
    // Still no unconfirmed phone or address (Claire gate 2026-11-03).
    expect(json).not.toHaveProperty("telephone");
    expect(json).not.toHaveProperty("address");
  });

  it("links the WebSite to its publisher", () => {
    const json = asJson(buildWebSiteData());
    expect(json["@id"]).toBe(websiteId());
    expect(json.publisher).toEqual({"@id": organizationId()});
  });

  it("references the association by @id from articles, series, events and members", () => {
    const article = asJson(buildArticleData({slug: "a", title: "t", description: "d", publishedAt: new Date("2026-01-01"), updatedAt: null, author: null}, "en"));
    expect(article.publisher).toEqual({"@id": organizationId()});

    const series = asJson(buildEventSeriesData({key: "cpai", name: "n", description: "d"}, "en"));
    expect(series.organizer).toEqual({"@id": organizationId()});

    const event = asJson(buildEventData({slug: "e", startsAt: "2099-01-01T00:00:00.000Z", endsAt: null, venue: null}, "E", "en"));
    expect(event.organizer).toMatchObject({"@id": organizationId()});

    const member = asJson(buildMemberOrganizationData({name: "Acme", slug: "acme", website: null, logoUrl: null, description: null}, "en"));
    expect(member.memberOf).toMatchObject({"@id": organizationId()});
  });

  it("marks news posts as NewsArticle with the generated share card as image", () => {
    const article = asJson(buildArticleData({slug: "a", title: "t", description: "d", publishedAt: new Date("2026-01-01"), updatedAt: null, author: null, image: "/api/og?x=1"}, "zh-HK"));
    expect(article["@type"]).toBe("NewsArticle");
    expect(article.image).toBe(absoluteUrl("/api/og?x=1"));
    expect(article.inLanguage).toBe("zh-Hant-HK");
  });

  it("does not stand the WTIA logo in for a missing event photo, and carries the description", () => {
    const event = asJson(buildEventData({slug: "e", startsAt: "2099-01-01T00:00:00.000Z", endsAt: null, venue: null, description: "About it"}, "E", "en"));
    expect(event).not.toHaveProperty("image");
    expect(event.description).toBe("About it");
  });

  it("describes the chairman and the contact page from repo facts only", () => {
    const person = asJson(buildPersonData({name: "Willy Lai", jobTitle: "Chairman", url: absoluteUrl("/about/chairman")}));
    expect(person).toMatchObject({"@type": "Person", name: "Willy Lai", jobTitle: "Chairman", worksFor: {"@id": organizationId()}});

    const contact = asJson(buildContactPageData({name: "Contact", url: absoluteUrl("/contact")}));
    expect(contact).toMatchObject({"@type": "ContactPage", about: {"@id": organizationId()}});
  });
});
