import {CORE_SHARDS} from "./font-manifest";

// The root layout can only preload locale-wide files, so each primary Chinese route
// declares its own core shards here. They start with the HTML at low fetch priority
// instead of being discovered by the CSS at VeryHigh priority after the stylesheets
// arrive, which pushed first paint behind the font downloads on throttled connections.
export function CoreFontPreloads({locale, route}: {locale: string; route: string}) {
  if (locale !== "zh-HK") return null;
  const shards = CORE_SHARDS.filter((shard) => shard.id !== "shared" && shard.routes.includes(route));
  return (
    <>
      {shards.map((shard) => (
        <link
          key={shard.url}
          rel="preload"
          as="font"
          type="font/woff2"
          href={shard.url}
          crossOrigin="anonymous"
          fetchPriority="low"
        />
      ))}
    </>
  );
}
