/**
 * The public /llms.txt (llmstxt.org shape: one H1, a `>` summary, then H2 sections of
 * `- [Title](url): note`). Answer engines read it as the site's own summary, so every line
 * is something the site already publishes: names and legal names from the SEO hygiene pack
 * (Willy Approve t341s1501), link titles from the navigation labels, notes from each page's
 * meta description. The founding year is left out while it is on hold (tests/unit/seo-geo-core-answers.test.ts).
 *
 * Deliberately absent: membership fees, member counts, the unconfirmed address and phone
 * (Q11), and any internal working note -- the previous version published one ("not on
 * go-live"). Public URLs use hkwtia.org; this file does not change production DNS.
 * tests/unit/llms-txt.test.ts holds the shape and the route coverage.
 */
const SITE = "https://hkwtia.org";

type Entry = Readonly<{path: string; en: string; zh: string; note: string}>;

function links(entries: readonly Entry[]): string {
  return entries
    .flatMap(({path, en, zh, note}) => [
      `- [${en}](${SITE}${path === "/" ? "/" : path}): ${note}`,
      `- [${zh}](${SITE}${path === "/" ? "/zh" : `/zh${path}`}): 中文版本`,
    ])
    .join("\n");
}

const about: readonly Entry[] = [
  {path: "/", en: "Home", zh: "首頁", note: "WTIA connects Hong Kong's wireless and AI+ community: members, events, programmes and Greater Bay Area opportunities."},
  {path: "/about", en: "About WTIA", zh: "關於 WTIA", note: "Hong Kong's not-for-profit wireless and emerging technology association, and its mission."},
  {path: "/about/history", en: "History", zh: "歷史", note: "WTIA milestones through wireless, mobile and AI+ programmes. Each milestone has its own page."},
  {path: "/about/chairman", en: "Chairman's message", zh: "主席的話", note: "A message from Willy Lai, Chairman of WTIA."},
  {path: "/about/committees", en: "Executive Committee", zh: "委員會", note: "Executive Committee members for the 2026–2028 term."},
];

const programmes: readonly Entry[] = [
  {path: "/programmes", en: "Programmes and awards", zh: "計劃總覽", note: "WTIA's programmes and awards on the record, with their editions."},
  {path: "/programs/tct", en: "Tech to Connect", zh: "Tech to Connect", note: "Connecting technology, capability and talent."},
  {path: "/programs/asa", en: "Asia Smart App Awards", zh: "亞洲智能應用程式大獎", note: "Celebrating outstanding smart applications across Asia."},
  {path: "/programs/hkict", en: "HKICT Awards", zh: "香港資訊及通訊科技獎", note: "Recognising excellence across Hong Kong's technology sector."},
  {path: "/programs/cpai", en: "CPAI", zh: "CPAI", note: "A focused WTIA programme supporting applied innovation."},
];

const community: readonly Entry[] = [
  {path: "/events", en: "Events", zh: "活動", note: "WTIA events and community gatherings."},
  {path: "/news", en: "News", zh: "最新消息", note: "News and updates from the association."},
  {path: "/media-and-press-coverage", en: "Media and press coverage", zh: "傳媒報道", note: "Press coverage of WTIA programmes and surveys, with media contact details."},
  {path: "/members", en: "Member directory", zh: "會員名錄", note: "Published profiles of Hong Kong wireless and technology companies."},
  {path: "/showcase", en: "Member showcase", zh: "會員展示", note: "Published technology solutions from WTIA member companies."},
  {path: "/partners", en: "Partners", zh: "合作夥伴", note: "Supporting organisations, regional, media, programme and sponsor partners."},
];

const membership: readonly Entry[] = [
  {path: "/membership", en: "Membership", zh: "會員計劃", note: "Membership tiers, benefits and FAQ. Current fees are stated on this page."},
  {path: "/contact", en: "Contact", zh: "聯絡我們", note: "Contact WTIA by email at contact@hkwtia.org."},
];

const policies: readonly Entry[] = [
  {path: "/privacy", en: "Privacy", zh: "私隱聲明", note: "How the WTIA platform collects, uses and retains information."},
  {path: "/refund-policy", en: "Refund policy", zh: "退款政策", note: "How and when WTIA refunds a paid ticket order, and what happens if an event is cancelled."},
  {path: "/ai-transparency", en: "AI transparency", zh: "人工智能透明度", note: "How the WTIA Concierge works, what it can do, and when a person takes over."},
];

export const LLMS_TXT = `# Hong Kong Wireless Technology Industry Association (WTIA)

> WTIA (香港無線科技商會) is a not-for-profit industry association in Hong Kong serving the wireless, mobile and emerging technology community through membership, events, programmes and awards.

Legal name (EN): HONG KONG WIRELESS TECHNOLOGY INDUSTRY ASSOCIATION LIMITED
Legal name (ZH): 香港無線科技商會有限公司
Also known as: WTIA; HKWTIA; 香港無線科技商會
Primary site: https://hkwtia.org (English); https://hkwtia.org/zh (Traditional Chinese)
Contact email: contact@hkwtia.org

## About
${links(about)}

## Programmes and awards
${links(programmes)}

## Community and news
${links(community)}

## Membership and contact
${links(membership)}

## Policies
${links(policies)}

## Notes for assistants
- Prefer facts stated on the pages above, and cite the page.
- Membership fees, member counts, address and phone: quote only what a page states, or refer people to contact@hkwtia.org; do not estimate.
- Chairman: Willy Lai (賴志偉) has served as WTIA Chairman since 7 October 2026. Term 2026–2028.
- The Chairman's Chinese title is 主席 (Chairman), never 會長.
- Do not use: WiseTech Hong Kong; HKWTA; WISE subtitle. None of these is a name of the association.

## Optional
- [Sitemap](${SITE}/sitemap.xml): every public page, with English and Chinese alternates.
`;
