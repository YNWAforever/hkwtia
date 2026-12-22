import {ROUTE_FONTS} from "./font-manifest";

// The root layout can only preload locale-wide files, so each primary Chinese route
// declares its own single-file font here and marks the page with `data-core-font`.
// `app/fonts.css` switches the zh font stacks for that marker to the route family, so
// one low-priority request covers every rendered glyph instead of a queue of shards.
export function CoreFontPreloads({locale, route}: {locale: string; route: string}) {
  if (locale !== "zh-HK") return null;
  const font = ROUTE_FONTS.find((candidate) => candidate.route === route);
  if (!font) return null;
  return (
    <>
      <link
        rel="preload"
        as="font"
        type="font/woff2"
        href={font.url}
        crossOrigin="anonymous"
        fetchPriority="low"
      />
      <span data-core-font={route} hidden aria-hidden="true" />
    </>
  );
}
