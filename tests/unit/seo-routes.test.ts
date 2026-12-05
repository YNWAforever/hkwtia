import {describe, expect, it, vi} from 'vitest';

const dynamicSources = vi.hoisted(() => ({
  buildLogs: vi.fn().mockResolvedValue([]),
  news: vi.fn().mockResolvedValue([]),
  events: vi.fn().mockResolvedValue([]),
  showcase: vi.fn().mockResolvedValue([]),
  members: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/lib/db/repos/public-posts', () => ({
  listPublishedBuildLogs: dynamicSources.buildLogs,
  listPublishedNews: dynamicSources.news,
}));
vi.mock('@/lib/db/repos/events', () => ({eventsRepository: {listPublicSlugs: dynamicSources.events}}));
vi.mock('@/lib/db/repos/showcase', () => ({showcaseRepository: {listPublishedSlugs: dynamicSources.showcase}}));
vi.mock('@/lib/db/repos/company-profiles', () => ({companyProfilesRepository: {listPublishedSlugs: dynamicSources.members}}));

import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import {publicRoutes} from '@/config/public-routes';
import {localizedPath} from '@/lib/urls';

describe('M0 indexability', () => {
  it('lists both locales for every public route', async () => {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
    const urls = (await sitemap()).map((entry) => entry.url);
    // /ai-ops and /launchpad stay in publicRoutes for announcement href checks and 404.
    for (const path of publicRoutes.filter((route) => route !== "/ai-ops" && route !== "/launchpad")) {
      expect(urls).toContain(new URL(path, siteUrl).toString());
      expect(urls).toContain(
        new URL(path === '/' ? '/zh' : `/zh${path}`, siteUrl).toString(),
      );
    }
    expect(urls).not.toContain(new URL("/launchpad", siteUrl).toString());
    expect(urls).not.toContain(new URL("/zh/launchpad", siteUrl).toString());
  });

  it('allows required AI crawlers', () => {
    const rules = robots().rules;
    const list = Array.isArray(rules) ? rules : [rules];
    expect(list.flatMap((rule) => rule.userAgent ?? [])).toEqual(
      expect.arrayContaining(['GPTBot', 'ClaudeBot', 'PerplexityBot']),
    );
  });

  it('names the answer-engine and user-initiated agents explicitly, with the same rules as everyone', () => {
    // GEO: an answer engine that cannot fetch a page cannot cite it. Each agent is listed by
    // name so the policy is a decision on record, not an accident of the `*` group.
    const rules = robots().rules;
    const list = Array.isArray(rules) ? rules : [rules];
    const agents = list.flatMap((rule) => rule.userAgent ?? []);
    expect(agents).toEqual(expect.arrayContaining([
      'ChatGPT-User', 'Claude-User',
      'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot',
    ]));
    // #240's approved pack keeps these three in the `*` group rather than named.
    expect(agents.filter((a) => ['Googlebot', 'OAI-SearchBot', 'Claude-SearchBot'].includes(a))).toEqual([]);
    expect(new Set(agents).size).toBe(agents.length);
  });

  it('keeps authenticated and mid-flow surfaces out of every crawler, mirrored under /zh', () => {
    const rules = robots().rules;
    const list = Array.isArray(rules) ? rules : [rules];
    const unprefixed = ['/portal', '/admin', '/member-login', '/join/profile', '/join/company', '/join/checkout', '/join/complete', '/unsubscribe', '/pass', '/events/guest-cancel', '/api'];
    const expectedDisallow = [
      ...unprefixed,
      ...unprefixed.filter((path) => path !== '/api').map((path) => localizedPath('zh-HK', path)),
    ];
    expect(expectedDisallow).toHaveLength(21);
    expect(list.length).toBeGreaterThanOrEqual(1);
    for (const rule of list) {
      expect(rule.disallow).toEqual(expectedDisallow);
      // Guards against a helper that silently agrees with itself on both sides.
      expect(rule.disallow).toContain('/zh/portal');
      expect(rule.allow).toEqual(['/', '/api/media/']);
    }
  });
});
