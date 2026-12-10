import {getHomeTranslations, type HomeCopyProps} from '@/lib/home/copy-preview';
import Image from 'next/image';

import {assertOwnOriginEditorialImage} from '@/components/marketing/institutional-page-intro';
import {ActionLink} from '@/components/wt/action-link';
import {Link} from '@/i18n/navigation';

// ICT Startup Award group at the 2026 Hong Kong ICT Awards. Willy [t808u] agreed
// on 11 Dec 2026 03:13 HKT to this photograph as the homepage hero, and only
// this photograph. The JPEG is the approved file; tests/unit/home-hero.test.tsx
// pins its sha256. The donor Tech Connect frame stays in public/archive.
const HERO_IMAGE = '/images/history/2026-hong-kong-ict-awards-09-startup-group-038.jpg';
// Weekly Lighthouse run 40850403806: the hero was the LCP element with an 841ms
// load delay. The <picture> srcset is not visible to the preload scanner until
// the body is parsed. React hoists this link into <head>, including during a
// streamed render. href is the 960 candidate the mobile audit selects, and
// imageSrcSet is the picture's exact list, so the hint does not download a
// second photograph. The approved file is 1600px wide, so the largest candidate
// stays at 1600w instead of enlarging it to the previous 1800w slot.
const HERO_PRELOAD = '/images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.webp';
const HERO_SOURCE_SET = '/images/history/2026-hong-kong-ict-awards-09-startup-group-038-480.webp 480w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.webp 960w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-1600.webp 1600w';

// Donor top-spanning scrim (design doc §2, closes E-47): app/styles/wisetech.css:92 .hero;
// :93 .hero-image/.hero-scrim/.network-field; :99 .hero-content; :102 .hero-actions;
// :103 .hero-note; :104 .hero-scroll.
export async function Hero({locale, copyOverrides}: HomeCopyProps) {
  const t = await getHomeTranslations({locale, copyOverrides, namespace: 'Home.hero'});
  const image = assertOwnOriginEditorialImage(HERO_IMAGE);

  return (
    <section className="hero defer-following-sections" aria-labelledby="hero-title">
      <link rel="preload" as="image" href={HERO_PRELOAD} imageSrcSet={HERO_SOURCE_SET} imageSizes="100vw" fetchPriority="high" type="image/webp" />
      <picture>
        {/* Same pinned photograph, resized offline. The first request needs no server transform. */}
        <source type="image/webp" sizes="100vw" srcSet={HERO_SOURCE_SET} />
        <Image alt={t('imageAlt')} className="hero-image" fill loading="eager" fetchPriority="high" sizes="100vw" src={image} unoptimized />
      </picture>
      <div className="hero-scrim" aria-hidden="true" />
      <div className="network-field" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
      <div className="hero-content shell">
        <p className="eyebrow light">{t('eyebrow')}</p>
        <h1 id="hero-title">{t('title')}</h1>
        <p>{t('lead')}</p>
        <div className="hero-actions">
          {/* Not /events?status=open: that list is empty whenever nothing is accepting
              registrations, and a first click must not land on an empty state. The route
              finder (#pathways) answers "where do I start" for every audience on this page. */}
          <ActionLink href="#pathways" variant="button">{t('actions.findRoute')}</ActionLink>
          <ActionLink href="/join" variant="text-link-light" prefetch={false}>{t('actions.join')}</ActionLink>
          <ActionLink href="/events" variant="text-link-light" prefetch={false}>{t('actions.findEvent')}</ActionLink>
        </div>
      </div>
      <div className="hero-note">{t('note')}</div>
      <Link className="hero-scroll" href="#home-discover">
        <span aria-hidden="true" />
        {t('discover')}
      </Link>
    </section>
  );
}
