'use client';

import {createContext, useContext, useEffect, useState, type ReactNode} from 'react';
import Image from 'next/image';

import {assertOwnOriginEditorialImage} from '@/components/marketing/institutional-page-intro';

// The creative draft did not specify controls or timing (Claire, 11 Dec 2026,
// section 5). These are the preview choices: the photograph crossfades every
// 8 seconds, the headline and buttons stay put, and there is no caption.
// 8 seconds is long enough to read the question before the picture changes.
// Previous, next, and pause are icon buttons in the hero text column.
// Reduced motion does not auto-advance; previous and next still step.
// A hidden tab does not advance, and resumes when it is visible again
// unless the visitor paused. The old 14-second hero scale is off so the
// cover crop stays at center 46%.
export const HERO_SLIDESHOW_INTERVAL_MS = 8000;
export const HERO_SECOND_SLIDE_PRELOAD_MS = 6000;

export type HeroSlide = Readonly<{
  src: string;
  srcSet: string;
  avifSrcSet: string;
  alt: string;
  eager: boolean;
  frame: 'group' | 'moderator';
}>;

export type HeroSlideshowLabels = Readonly<{
  controls: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
  status: string;
}>;

type SlideshowState = Readonly<{
  index: number;
  count: number;
  playing: boolean;
  reduceMotion: boolean;
  announcement: string;
  labels: HeroSlideshowLabels;
  step: (delta: number) => void;
  toggle: () => void;
}>;

const SlideshowContext = createContext<SlideshowState | null>(null);

function useSlideshow() {
  const state = useContext(SlideshowContext);
  if (!state) throw new Error('Hero slideshow controls require the hero provider');
  return state;
}

function statusText(template: string, current: number, total: number) {
  return template.replaceAll('{current}', String(current)).replaceAll('{total}', String(total));
}

export function HeroSlideshowState({
  count,
  labels,
  children,
}: {
  count: number;
  labels: HeroSlideshowLabels;
  children: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const playing = count > 1 && !userPaused && !reduceMotion && !hidden;

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduceMotion(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const apply = () => setHidden(document.hidden);
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
      setAnnouncement("");
    }, HERO_SLIDESHOW_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [playing, count, index]);

  const step = (delta: number) => {
    const next = (index + delta + count) % count;
    setIndex(next);
    if (playing) setAnnouncement(statusText(labels.status, next + 1, count));
  };
  const toggle = () => {
    setUserPaused((paused) => !paused);
    setAnnouncement("");
  };

  return (
    <SlideshowContext.Provider value={{index, count, playing, reduceMotion, announcement, labels, step, toggle}}>
      {children}
    </SlideshowContext.Provider>
  );
}

export function HeroSlides({slides}: {slides: readonly HeroSlide[]}) {
  const {index, reduceMotion} = useSlideshow();
  const [preloadAll, setPreloadAll] = useState(false);

  useEffect(() => {
    if (preloadAll || reduceMotion) return;
    const id = window.setTimeout(() => setPreloadAll(true), HERO_SECOND_SLIDE_PRELOAD_MS);
    return () => window.clearTimeout(id);
  }, [preloadAll, reduceMotion]);

  const visibleSlides = preloadAll || index !== 0 ? slides : slides.slice(0, 1);

  return (
    <div className="hero-slides">
      {visibleSlides.map((slide, slideIndex) => {
        const active = slideIndex === index;
        const image = assertOwnOriginEditorialImage(slide.src);
        return (
          <div
            key={slide.src}
            className={active ? 'hero-slide is-active' : 'hero-slide'}
            aria-hidden={active ? undefined : true}
            inert={active ? undefined : true}
          >
            <picture>
              <source type="image/avif" sizes="100vw" srcSet={slide.avifSrcSet} />
              <source type="image/webp" sizes="100vw" srcSet={slide.srcSet} />
              <Image
                alt={slide.alt}
                className={slide.eager ? `hero-image hero-slide-photo hero-slide-photo-${slide.frame}` : `hero-slide-photo hero-slide-photo-${slide.frame}`}
                fill
                loading={slide.eager ? 'eager' : 'lazy'}
                fetchPriority={slide.eager ? 'high' : 'low'}
                sizes="100vw"
                src={image}
                unoptimized
              />
            </picture>
          </div>
        );
      })}
    </div>
  );
}

export function HeroSlideshowControls() {
  const {index, count, playing, reduceMotion, announcement, labels, step, toggle} = useSlideshow();

  return (
    <div className="hero-slideshow-controls" role="group" aria-label={labels.controls}>
      <button type="button" aria-label={labels.previous} onClick={() => step(-1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M10 3 L5 8 L10 13" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {reduceMotion ? null : (
        <button type="button" aria-label={playing ? labels.pause : labels.play} onClick={toggle}>
          {playing ? (
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M5 3 H7 V13 H5 Z M9 3 H11 V13 H9 Z" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M5 3 L13 8 L5 13 Z" fill="currentColor" />
            </svg>
          )}
        </button>
      )}
      <button type="button" aria-label={labels.next} onClick={() => step(1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M6 3 L11 8 L6 13" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <p className="hero-slideshow-status sr-only" aria-atomic="true" aria-live={playing ? "off" : "polite"}>{statusText(labels.status, index + 1, count)}</p>
      <p className="hero-slideshow-announcement sr-only" aria-atomic="true" role="status">{announcement}</p>
    </div>
  );
}
