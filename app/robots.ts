import type {MetadataRoute} from 'next';

import {absoluteUrl, localizedPath} from '@/lib/urls';

// Authenticated surfaces (/portal, /admin), the auth hand-off (/member-login), mid-flow join
// steps (the entry page /join stays indexable), token-bearing unsubscribe links, and API routes
// -- none of these belong in a crawler's index (master plan WP-7 SEO row). Every one of these
// surfaces also renders under /zh (zh-HK is served at /zh -- i18n/routing.ts), so the list is
// built from the unprefixed paths below and mirrored with `localizedPath`, the same helper
// app/sitemap.ts uses, rather than hand-building the `/zh` prefix (CLAUDE.md boundary #5). `/api`
// gets no twin: the locale proxy matcher excludes `api`, so nothing under it is ever
// locale-prefixed. These pages also carry `noindex` metadata (tests/unit/page-indexability.test.ts);
// this disallow list is belt-and-braces for crawler budget and for agents that ignore meta robots.
// `/pass/<token>` (event passes) and `/events/guest-cancel` (token-bearing cancel links) are
// noindex already; listing them keeps the tokens out of crawler fetch logs as well.
const disallowBase = ['/portal', '/admin', '/member-login', '/join/profile', '/join/company', '/join/checkout', '/join/complete', '/unsubscribe', '/pass', '/events/guest-cancel', '/api'];
const disallow = [
  ...disallowBase,
  ...disallowBase.filter((path) => path !== '/api').map((path) => localizedPath('zh-HK', path)),
];

// `/api/media/[id]` delivers public uploaded images (showcase cards/detail, event detail incl.
// its JSON-LD `image`, home highlight cards, the partner wall, /partners) with revocation and
// ETag checks -- see lib/media/url.ts. Every other `app/api/*` handler is auth/jobs/webhooks/AI
// and stays hidden behind the `/api` disallow above. RFC 9309 longest-match: `Allow: /api/media/`
// beats `Disallow: /api` for that prefix.
const allow = ['/', '/api/media/'];

// GEO policy, on record: WTIA is a public industry association whose aim is to be found and
// cited, so search crawlers, answer engines and user-initiated assistant fetches all get the
// same rules as `*`. Each is named so the policy is a decision, not the fallout of the `*`
// group, and so a later change for one agent is a one-line edit.
// Google's crawler and the OpenAI and Anthropic search indexers stay unnamed (they follow `*`):
// the approved SEO/GEO pack (#240) keeps them out of this file -- tests/unit/seo-geo-core-answers.test.ts.
const namedAgents = [
  'Bingbot',
  // Answer engines' search indexes and on-demand fetches made for a user's question.
  'ChatGPT-User', 'Claude-User', 'Perplexity-User',
  // Model crawlers and AI-use tokens (Google-Extended and Applebot-Extended are opt-in tokens,
  // not separate fetchers).
  'Google-Extended', 'Applebot-Extended',
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {userAgent: '*', allow, disallow},
      // Written out, not mapped from a list: #240's policy test reads these exact rules.
      {userAgent: 'GPTBot', allow, disallow},
      {userAgent: 'ClaudeBot', allow, disallow},
      {userAgent: 'PerplexityBot', allow, disallow},
      ...namedAgents.map((userAgent) => ({userAgent, allow, disallow})),
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
