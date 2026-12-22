import {getHomeTranslations, type HomeCopyProps} from '@/lib/home/copy-preview';

import {assertOwnOriginEditorialImage} from '@/components/marketing/institutional-page-intro';
import {HeroSlideshowControls, HeroSlideshowState, HeroSlides, type HeroSlide} from '@/components/home/hero-slideshow';
import {ActionLink} from '@/components/wt/action-link';
import {Link} from '@/i18n/navigation';

// Two photographs, in the order Claire recorded after Catherine's review
// (11 Dec 2026, section 5) and Willy approved for this preview only
// (t823s3683, 15 Dec 2026 20:42 HKT). Slide 1 is the ICT Startup Award group
// already on main. Slide 2 is the Tech To Connect moderator frame. There is
// no third slide: welcome-wide-122, kickoff-184, and ict-674 stay out.
// The slideshow is this hero, not a second band. The headline and the three
// buttons are rendered once, over every slide on a wide screen. Below 520px
// the type sits under the photograph so it cannot cover a face. No caption
// is painted on the photograph. WebP candidates are resized offline so the first paint
// does not wait on a request-time transform. Only slide 1 is preloaded.
const HERO_SLIDES = [
  {
    src: '/images/history/2026-hong-kong-ict-awards-09-startup-group-038.jpg',
    preload: '/images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.avif',
    avifSrcSet: '/images/history/2026-hong-kong-ict-awards-09-startup-group-038-480.avif 480w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.avif 768w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.avif 960w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-1600.avif 1600w',
    srcSet: '/images/history/2026-hong-kong-ict-awards-09-startup-group-038-480.webp 480w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.webp 768w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.webp 960w, /images/history/2026-hong-kong-ict-awards-09-startup-group-038-1600.webp 1600w',
    altKey: 'slides.startupGroup',
    eager: true,
    frame: 'group',
  },
  {
    src: '/images/history/2026-tech-to-connect-forum-ict-moderator-640.jpg',
    preload: '',
    avifSrcSet: '/images/history/2026-tech-to-connect-forum-ict-moderator-640-480.avif 480w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-768.avif 768w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-960.avif 960w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-1400.avif 1400w',
    srcSet: '/images/history/2026-tech-to-connect-forum-ict-moderator-640-480.webp 480w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-768.webp 768w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-960.webp 960w, /images/history/2026-tech-to-connect-forum-ict-moderator-640-1400.webp 1400w',
    altKey: 'slides.moderator',
    eager: false,
    frame: 'moderator',
  },
] as const;

// Donor top-spanning scrim (design doc §2, closes E-47): app/styles/wisetech.css:92 .hero;
// :93 .hero-image/.hero-scrim/.network-field; :99 .hero-content; :102 .hero-actions;
// :103 .hero-note; :104 .hero-scroll.
export async function Hero({locale, copyOverrides}: HomeCopyProps) {
  const t = await getHomeTranslations({locale, copyOverrides, namespace: 'Home.hero'});
  const slides: HeroSlide[] = HERO_SLIDES.map((slide) => ({
    src: assertOwnOriginEditorialImage(slide.src),
    srcSet: slide.srcSet,
    avifSrcSet: slide.avifSrcSet,
    alt: t(slide.altKey),
    eager: slide.eager,
    frame: slide.frame,
  }));
  const first = HERO_SLIDES[0];

  return (
    <HeroSlideshowState
      count={slides.length}
      labels={{
        controls: t('slideshow.controls'),
        previous: t('slideshow.previous'),
        next: t('slideshow.next'),
        pause: t('slideshow.pause'),
        play: t('slideshow.play'),
        status: t.raw('slideshow.status') as string,
      }}
    >
      <section className="hero hero-slideshow defer-following-sections" aria-labelledby="hero-title">
        <link rel="preload" as="image" href={first.preload} imageSrcSet={first.avifSrcSet} imageSizes="100vw" fetchPriority="high" type="image/avif" />
        <HeroSlides slides={slides} />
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
          <HeroSlideshowControls />
        </div>
        <div className="hero-note">{t('note')}</div>
        <Link className="hero-scroll" href="#home-discover">
          <span aria-hidden="true" />
          {t('discover')}
        </Link>
      </section>
    </HeroSlideshowState>
  );
}
