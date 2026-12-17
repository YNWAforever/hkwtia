import Image from "next/image";
import Link from "next/link";

import {StatusLabel} from "@/components/wt/status-label";
import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

/** Listing card for a staff-authored news post. Build logs use BuildLogCard. */
export function NewsCard({
  locale,
  slug,
  title,
  publishedAt,
  author,
  statusLabel,
  titleLang,
  image,
  summary,
}: Readonly<{
  locale: AppLocale;
  slug: string;
  title: string;
  publishedAt: Date | string;
  author?: string;
  statusLabel: string;
  titleLang?: "en" | "zh-Hant";
  image?: Readonly<{src: string; alt: string; width: number; height: number}>;
  summary?: string;
}>) {
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "Asia/Hong_Kong",
  }).format(publishedAt instanceof Date ? publishedAt : new Date(publishedAt));

  return (
    <article className={image ? "news-card-with-photo" : undefined}>
      {image ? (
        <div className="news-card-photo">
          <Image alt={image.alt} height={image.height} sizes="(min-width: 821px) 50vw, 100vw" src={image.src} width={image.width} />
        </div>
      ) : null}
      <StatusLabel>{statusLabel}</StatusLabel>
      <h2>
        <Link href={localizedPath(locale, `/news/${slug}`)} lang={titleLang}>{title}</Link>
      </h2>
      {summary ? <p className="news-card-summary">{summary}</p> : null}
      <p>
        <span>{date}</span>
        {author ? <><span aria-hidden="true"> · </span><span>{author}</span></> : null}
      </p>
    </article>
  );
}
