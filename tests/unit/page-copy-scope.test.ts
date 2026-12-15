import {describe, expect, it} from "vitest";

import {publicRoutes} from "@/config/public-routes";
import en from "@/messages/en.json";
import zhHK from "@/messages/zh-HK.json";
import {
  pageCopyBundleValues,
  pageCopyCatalog,
  pageCopyCatalogSizes,
  pageCopyEnglishRejection,
} from "@/lib/i18n/page-copy-catalog";
import {
  isPageCopyNamespace,
  pageCopyNamespaces,
  pageCopyRoutes,
} from "@/lib/i18n/page-copy-scope";

describe("page copy scope", () => {
  it.each(["selfService.title", "selfService.copy", "selfService.billing", "selfService.support"])("keeps structural membership recovery guidance out of CMS: %s", (keyPath) => {
    expect(pageCopyCatalog("Membership").some(leaf => leaf.keyPath === keyPath)).toBe(false);
    expect(pageCopyEnglishRejection({namespace: "Membership", keyPath, value: "Unsupported account promise"})).toBe("KEY_PATH_UNKNOWN");
  });
  it.each([
    ["Home", "identity"],
    ["Home", "identityQuestion"],
    ["About", "identity"],
    ["About", "identityQuestion"],
    ["Chairman", "term"],
    ["Chairman", "termQuestion"],
  ] as const)("keeps the t578s2629 verified answer out of CMS: %s.%s", (namespace, keyPath) => {
    expect(pageCopyCatalog(namespace).some((leaf) => leaf.keyPath === keyPath)).toBe(false);
    expect(pageCopyEnglishRejection({namespace, keyPath, value: "Rewritten."})).toBe("KEY_PATH_UNKNOWN");
  });

  it.each([
    "hero.imageAlt",
    "hero.slides.startupGroup",
    "hero.slides.moderator",
    "hero.slideshow.controls",
    "hero.slideshow.previous",
    "hero.slideshow.next",
    "hero.slideshow.pause",
    "hero.slideshow.play",
    "hero.slideshow.status",
  ])("keeps the pinned hero slideshow copy out of CMS: %s", (keyPath) => {
    expect(pageCopyCatalog("Home").some(leaf => leaf.keyPath === keyPath)).toBe(false);
    expect(pageCopyEnglishRejection({namespace: "Home", keyPath, value: "Rewritten photograph"})).toBe("KEY_PATH_UNKNOWN");
  });

  it.each(["openNow.loading", "openNow.unavailable.title", "openNow.unavailable.copy"])("keeps runtime recovery copy out of CMS: %s", (keyPath) => {
    expect(pageCopyCatalog("Home").some(leaf => leaf.keyPath === keyPath)).toBe(false);
    expect(pageCopyEnglishRejection({namespace:"Home",keyPath,value:"False success"})).toBe("KEY_PATH_UNKNOWN");
  });

  it("maps every editable namespace to at least one declared public route", () => {
    for (const namespace of pageCopyNamespaces) {
      const routes = pageCopyRoutes[namespace];
      expect(routes.length, `${namespace} has no public route`).toBeGreaterThan(0);
      for (const route of routes) {
        // A route that is not in publicRoutes would silently stop invalidation.
        expect(publicRoutes, `${namespace} -> ${route}`).toContain(route);
      }
    }
    expect(Object.keys(pageCopyRoutes).sort()).toEqual([...pageCopyNamespaces].sort());
  });

  it("revalidates /programmes on a Home save, not just the home page", () => {
    // WP-7: /programmes prerenders Home.programmeShowcase's shared grid labels and is not
    // force-dynamic, so a Home edit that only invalidated "/" would leave it stale.
    expect(pageCopyRoutes.Home).toContain("/");
    expect(pageCopyRoutes.Home).toContain("/programmes");
  });

  it("keeps product UI and structural namespaces out of reach", () => {
    for (const namespace of ["LaunchPad", "AiOps", "Join", "Showcase", "Navigation", "Footer", "Metadata", "NotFound", "Error", "Admin", "Portal"]) {
      expect(isPageCopyNamespace(namespace), namespace).toBe(false);
    }
    expect(isPageCopyNamespace("Privacy")).toBe(true);
    // WP-5: Footer itself stays excluded (structural), but one specific marketing
    // string (the footer tagline) is editable via this new, narrowly-scoped namespace.
    expect(isPageCopyNamespace("MarketingExtras")).toBe(true);
    expect(isPageCopyNamespace("__proto__")).toBe(false);
    expect(isPageCopyNamespace(undefined)).toBe(false);
  });

  it("every editable namespace exists in the shipped bundle", () => {
    for (const namespace of pageCopyNamespaces) {
      expect(en, namespace).toHaveProperty(namespace);
      expect(pageCopyCatalog(namespace).length, namespace).toBeGreaterThan(0);
    }
  });

  it("gives every editable namespace an admin label in both bundles", () => {
    // /admin/page-copy renders `t(`namespaces.${namespace}`)` for each entry, so a
    // namespace without a label throws MISSING_MESSAGE and takes the page down. It
    // has happened twice -- WP-5 added MarketingExtras and WP-7 added Programmes and
    // Partners, both without labels -- because pageCopyRoutes is typed
    // Record<PageCopyNamespace, ...> and so is checked by the compiler, while the
    // label lives in a JSON bundle nothing checked at all.
    for (const bundle of [{name: "en", messages: en}, {name: "zh-HK", messages: zhHK}]) {
      const labels: Record<string, string> = bundle.messages.Admin.pageCopy.namespaces;
      for (const namespace of pageCopyNamespaces) {
        expect(labels[namespace], `${bundle.name}: Admin.pageCopy.namespaces.${namespace}`).toBeTruthy();
      }
      // A label left behind by a namespace that was removed is dead weight staff
      // can never see, so hold the two sets equal rather than merely sufficient.
      expect(Object.keys(labels).sort(), bundle.name).toEqual([...pageCopyNamespaces].sort());
    }
  });

  it("exposes the agreed editable surface and nothing more", () => {
    const sizes = pageCopyCatalogSizes();

    expect(sizes).toEqual({
      // PR5 added the two editable partner-wall labels. WP-3 Task 2 added the 9
      // editable hero fields (eyebrow/title/lead/imageAlt/note/discover plus the
      // three hero actions) that components/home/hero.tsx reads. WP-3 Task 3 added
      // the 8 editable Open Now fields (eyebrow/title/intro/statusLabel plus the
      // empty-state title/copy and the two interest actions) that
      // components/home/open-now.tsx reads. WP-3 Task 4 added 23 editable Pathways
      // fields (eyebrow/title/intro plus title/copy/benefits/cta for each of the 5
      // audience cards) that components/home/pathways.tsx reads. WP-3 Task 5 added
      // 12 editable Events Journey fields (eyebrow/title/intro, title/copy for each
      // of the 3 Before/During/After stages, plus statusLabel/emptyTitle/
      // viewAllAction) that components/home/events-journey.tsx reads. WP-3 Task 6
      // added 12 editable Market Products fields (eyebrow/title, plus label/title/
      // copyEmpty/copyAvailable/action for each of the directory and marketplace
      // panels) that components/home/market-products.tsx reads. WP-3 Task 7 added
      // 9 editable Outcomes fields (eyebrow/title/intro/frameworkLabel/
      // frameworkSteps/statusLabel/emptyTitle/emptyCopy/action) that
      // components/home/outcomes.tsx reads. WP-3 Task 8 added 20 editable
      // Ecosystem fields (eyebrow/title/intro/selectedLabel/enterAction, the 3
      // focusAreas array elements, plus name/brief for each of the 6 industries)
      // that components/home/ecosystem.tsx reads. WP-3 Task 9 added 16 editable
      // Programme Showcase fields (eyebrow/title/intro/eventSeriesLabel/
      // credentialLabel/editionsFact/credentialFact/action, plus name/description
      // for each of the 4 programme cards) that components/home/
      // programme-showcase.tsx reads. WP-3 Task 10 added 5 editable GBA Gateway
      // fields (eyebrow/title/copy/openCohortAction/exploreAction) that
      // components/home/gba-gateway.tsx reads. WP-3 Task 11 added 15 editable
      // Impact Evidence fields (eyebrow/title/intro/sourceLabel/source/sourceLink,
      // plus label/definition/period for each of the 3 metric tiles) that
      // components/home/impact-evidence.tsx reads. WP-3 Task 12 added 5 editable
      // Archive Stories fields (eyebrow/title/intro/galleryAction/captionLabel)
      // that components/home/archive-stories.tsx reads. WP-3 Task 13 added 8
      // editable Legacy Network fields (eyebrow/title/note/viewAllAction/
      // previewNote, plus tabs.supporting/tabs.regional/tabs.media) that
      // components/home/legacy-network.tsx reads. WP-3 Task 14 added 19 editable
      // Conversion Paths fields (eyebrow/title/intro, plus label/title/copy/
      // primaryAction/secondaryAction and the 3 points array elements for each of
      // the membership and partnership panels) that
      // components/home/conversion-paths.tsx reads. It is the last of the 13
      // homepage sections.
      // Task 15 retired the pre-WP-3 flat Home.* keys (eyebrow/title/question/summary/
      // imageAlt/actions, highlightsTitle/highlightsIntro/highlights,
      // featuresTitle/featuresIntro/features, partnerWallTitle/partnerWallIntro,
      // programsTitle/programsIntro/programs, viewProgram -- 43 leaves) once page.tsx was
      // rewritten as a composition of the 13 home/* sections and nothing referenced them
      // any more, leaving the 2 metaTitle/metaDescription leaves plus the 13 sections'
      // 161 editable fields already accounted for above (206 - 43 = 163).
      // The 2026-10 experience pass made 22 more Home strings staff-editable: the route finder
      // (pathways.legend/routeEyebrow/routeLead/primaryLabel = 4, plus label/copy for each of the
      // 8 destinations = 16), hero.actions.findRoute (1) and openNow.recordLabel (1) --
      // 166 + 22 = 188.
      // Preview batch D removed four Home leaves no public route reads:
      // pathways.destinations.launchpad label/copy (2) and gbaGateway
      // openCohortAction/exploreAction (2). The gateway still reads eyebrow/title/copy.
      // 188 - 4 = 184.
      // P0 trust flagship strip added 20 Home.flagships leaves: eyebrow/title/intro,
      // plus label/blurb/primaryLabel on five cards, and secondaryLabel on HKICT and TCT.
      // 184 + 20 = 204.
      // Wording polish t723u removed eight Home leaves that no longer render:
      // pathways.routeLead, impact eyebrow/title/intro/sourceLabel/source, and the
      // publishedPartners and asaRegions definition lines. 204 - 8 = 196.
      // t728u removed pastEvents.definition the same way. 196 - 1 = 195.
      // Outcome stories dropped intro and emptyCopy. 195 - 2 = 193.
      // The framework label no longer renders. 193 - 1 = 192.
      // The homepage partner-network consent note no longer renders. 192 - 1 = 191.
      // Open-now intro no longer renders. 191 - 1 = 190.
      // The two-slide hero leaves hero.imageAlt in the bundle but out of the editor,
      // because the hero now reads hero.slides.* The new slide alts and player labels
      // are locked the same way, so the editable count stays 190 - 1 = 189.
      Home: 189,
      About: 19,
      Chairman: 8,
      // The ExCo roster added Committees.roster: name and bio for 12 members (24),
      // a title line for the 10 members whose source has one, and an organisation
      // line for Alex, Jess, and Nelson. 12 + 24 + 10 + 3 = 49.
      // Owner pass added English wtiaRole for five members, name-only Donald and
      // Jimmy, and emptyBiography. 49 + 5 + 2 + 1 = 57.
      // Larry's profile link adds linkedInLabel and roster.larry-lam.linkedIn. 57 + 2 = 59.
      // QC 2026-12-05 removed the visible "Biography to follow" placeholder. 59 - 1 = 58.
      Committees: 58,
      // PR5 added 14 editable labels for the Contact concierge journeys. WP-4 Task 19 added 29
      // more: breadcrumbCurrent, viewLabel, routes.about/routes.news (2 fields each, 4), and the
      // new PreparedEmailForm's emailTopics (topicLabel/composeAction, plus label/subject/body
      // for each of the 7 topics: 2 + 21 = 23) -- 8 + 21 = 29, so 20 + 29 = 49.
      // Preview batch D removed Contact.routes.launchpad title/description. The contact
      // page does not render that card. 49 - 2 = 47.
      Contact: 47,
      // 12 for the four programmes' title/description/status, plus the 17
      // `programs.record` keys the programme records migration and PR3
      // presentation added, plus 3 more for the WP-4 Task 15 `audience` field
      // added to asa/hkict/tct, plus 9 more `programs.record` keys (eyebrow
      // type labels, compass labels, the mailto ask, and the editions/
      // credential facts) that Task 15's ProgrammeRecordPage header reads,
      // plus 1 more for the WP-4 Task 16 `audience` field added to cpai,
      // plus 1 for winnersOffSiteArchived, the plain-text label that
      // replaces the retired 2020 microsite URL --
      // 29 + 3 + 9 + 1 + 1 = 43. Those are page furniture -- headings, and
      // sentences with {agency}/{count}/{programme} placeholders -- so staff
      // can reword them. The facts they frame come from content/programs/*.ts
      // and lib/home/programme-summaries.ts, which /admin/page-copy cannot reach.
      // winnersOffSiteArchived added one programs.record leaf (42 + 1 = 43).
      // The CPAI claim correction removed cpai.audience, record.credentialIssuer
      // and record.credentialCoursePartner. 43 - 3 = 40.
      programs: 40,
      // WP-4 Task 9 rewrote /membership to the donor's plan-grid/dimensions grammar, adding 50
      // editable fields: actions.discuss (1), the sme.* pathway card (4: label/title/copy/
      // action), pricing.* readiness note (4: ready/fallback label+copy), 12 membership
      // dimensions x title/copy (24), first90.* (12: eyebrow/heading plus title/copy for each
      // of 5 steps), and closing.* (5: eyebrow/title/copy/join/contact) -- 32 + 50 = 82.
      // Phase A Task 1 (programme D-5) added tierBenefits.* -- the per-tier benefit
      // lists rendered on the plan grid (community 4 + startup 4 + corporate 5 +
      // patron 4 = 17 array elements) -- 82 + 17 = 99.
      // Experience round 12 (2026-10-07) added breadcrumbCurrent: the breadcrumb had shown the
      // full hero sentence ("Find your place in Hong Kong's technology community.") -- 113 + 1.
      // Onboarding journey added 10 public leaves: actions.apply, tracks (6), renew (3) -- 114 + 10.
      // Ops tiers added individual and platinum name/description (4) and tierBenefits (8) -- 124 + 12.
      // Community was offered again with one extra benefit line (event submissions are not included
      // and member tools are not included replaced a single updates line, net +1) -- 136 + 1.
      // The published-fee restore put the homepage first-90 point back (Home 188)
      // and added Membership.actions.payOnline (131). P2 benefit bullets stay removed.
      // WhatsApp support lines were removed from the five paid tier benefit lists (-5).
      // Preview Corporate + Platinum lists grow corporate 2→6 and platinum 1→5 (+8).
      // Individual, community, startup, and patron lists stay the same length.
      Membership: 134,
      // WP-4 Task 20 added the breadcrumbCurrent field for the shared PageHero's breadcrumb.
      // Phase A Task 13 (programme D-6/D-7) added the "WhatsApp messages and enquiries"
      // section: heading + 2 body paragraphs = 3 leaves -- 47 + 3 = 50.
      Privacy: 50,
      // D-4c Task 4 added the refund policy: the six scalar fields (metaTitle,
      // metaDescription, eyebrow, title, description, breadcrumbCurrent) plus the
      // 9 string leaves across its four sections (3 in "When we refund", 2 in each
      // of the other three) -- 6 + 9 = 15.
      RefundPolicy: 15,
      // WP-4 Task 20 added the breadcrumbCurrent field for the shared PageHero's breadcrumb.
      AiTransparency: 31,
      // WP-7 Task 3: the /programmes index copy.
      // Preview batch D removed Programmes.groupings.launchpad and the four
      // Programmes.launchpad leaves. The index renders catalogue and history only.
      // 33 - 5 = 28.
      Programmes: 28,
      // WP-7 Task 5: the /partners page copy. Round 18 (logo tiles) removed record.badge,
      // relationship, website, status, since and window and added tileSince/tileWindow:
      // 38 - 6 + 2 = 34. Production had no overrides on any Partners.record key.
      // QC 2026-12-05: unavailable.title/copy for a failed read. 34 + 2 = 36.
      // The confirmation line was removed. 36 - 1 = 35.
      // Hero lead, source-note eyebrow, and source-note consent copy removed. 35 - 3 = 32.
      // Category relationship sentences (5) and the update eyebrow (1). 32 - 6 = 26.
      Partners: 26,
      // WP-5 added one editable field: the footer tagline, moved out of the
      // deliberately-excluded structural Footer namespace into this new,
      // narrowly-scoped one so it alone (not the rest of Footer) is staff-editable.
      MarketingExtras: 1,
    });
    // 577 + the 22 Home strings of the 2026-10 experience pass (see Home above) = 599,
    // + Membership.breadcrumbCurrent (experience round 12) = 600, - 4 Partners keys (round 18) = 596,
    // + 10 Membership onboarding leaves (actions.apply, tracks, renew) = 606,
    // + 12 ops-tier leaves (individual/platinum names, descriptions, benefits) = 618,
    // + 1 Community benefit line when the free tier was offered again = 619.
    // Preview batch D removed 11 unused Launch Pad page-copy leaves (Home 4, Contact 2,
    // Programmes 5). 608 - 11 = 597.
    // P0 trust flagship strip added 20 Home.flagships leaves. 597 + 20 = 617.
    // Corporate + Platinum benefit lists added 8 Membership leaves. 617 + 8 = 625.
    // The ExCo roster added 37 Committees.roster leaves. 625 + 37 = 662.
    // Five WTIA roles, two placeholder names, and emptyBiography. 662 + 8 = 670.
    // Larry's profile link adds two Committees leaves. 670 + 2 = 672.
    // winnersOffSiteArchived added one programs.record leaf. 672 + 1 = 673.
    // QC 2026-12-05: emptyBiography removed (no visible placeholder), Partners.unavailable (2) added. 673 - 1 + 2 = 674.
    // The CPAI claim correction removed three programmes leaves. 674 - 3 = 671.
    // Wording polish t723u removed eight Home leaves (see Home above). 671 - 8 = 663.
    // t728u removed pastEvents.definition. 663 - 1 = 662.
    // Outcome intro/emptyCopy (2) and Partners.record.confirmed (1). 662 - 3 = 659.
    // Outcome frameworkLabel removed. 659 - 1 = 658.
    // Partner consent lines: Home.legacyNetwork.note (1) and Partners hero.lead,
    // sourceNote.eyebrow, sourceNote.copy (3). 658 - 4 = 654.
    // Category relationship sentences and the update eyebrow. 654 - 6 = 648.
    // Open-now intro removed. 648 - 1 = 647.
    // The retired hero.imageAlt left the editor. 647 - 1 = 646.
    expect(Object.values(sizes).reduce((total, count) => total + count, 0)).toBe(646);
  });

  it("offers a Chinese placeholder for every English field", () => {
    for (const namespace of pageCopyNamespaces) {
      const chinese = pageCopyBundleValues("zh-HK", namespace);
      for (const {keyPath} of pageCopyCatalog(namespace)) {
        expect(chinese.get(keyPath), `${namespace}.${keyPath}`).toBeTruthy();
      }
    }
  });

  it("validates a candidate override against the real English bundle", () => {
    expect(pageCopyEnglishRejection({
      namespace: "Privacy", keyPath: "sections.0.body.0", value: "Rewritten.",
    })).toBeNull();
    expect(pageCopyEnglishRejection({
      namespace: "Privacy", keyPath: "sections.0.body.99", value: "Rewritten.",
    })).toBe("KEY_PATH_UNKNOWN");
    expect(pageCopyEnglishRejection({
      namespace: "Footer", keyPath: "copyright", value: "© HKWTIA",
    })).toBe("NAMESPACE_NOT_EDITABLE");
  });
});
