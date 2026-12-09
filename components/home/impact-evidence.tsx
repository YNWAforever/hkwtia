import {getHomeTranslations, type HomeCopyProps} from '@/lib/home/copy-preview';

import {Arrow} from '@/components/wt/arrow';
import {formatEventDate} from '@/lib/home/format-event-date';
import {loadImpactMetrics} from '@/lib/home/impact-metrics';

// app/styles/wisetech.css:235 .impact-section; :236 .impact-grid; :240 .impact-metrics.
// `embedded` (the homepage since the 2026-10-06 consolidation): a strip inside the archive
// section. The figures and the photographs are the same claim -- this is a platform with a
// record -- so they are one chapter, with the figures as its evidence line.
//
// Approved wording polish t723u (10 Dec 2026) removed the staff lead-in (eyebrow, title,
// intro), the source-note card, and the partner and region definition lines. Numbers, labels
// and dates stay. The past-events definition was not in that removal list, so it still renders.
// There is no replacement heading, so the strip is not its own labelled landmark; when embedded
// it sits inside the archive section that already names the chapter.
type EvidenceTile = {
  value: number;
  label: string;
  definition?: string;
  period: string;
};

export async function ImpactEvidence({locale, copyOverrides, embedded = false}: HomeCopyProps & {embedded?: boolean}) {
  const t = await getHomeTranslations({locale, copyOverrides, namespace: 'Home.impact'});
  const metrics = await loadImpactMetrics();
  const formatDate = (value: Date) => formatEventDate(value, locale);

  const tiles = [
    metrics.pastEvents ? {
      value: metrics.pastEvents.value,
      label: t('pastEvents.label'),
      definition: t('pastEvents.definition'),
      period: t('pastEvents.period', {date: formatDate(metrics.pastEvents.asOf)}),
    } : null,
    metrics.publishedPartners ? {
      value: metrics.publishedPartners.value,
      label: t('publishedPartners.label'),
      period: t('publishedPartners.period', {date: formatDate(metrics.publishedPartners.asOf)}),
    } : null,
    metrics.asaRegions ? {
      value: metrics.asaRegions.value,
      label: t('asaRegions.label'),
      period: t('asaRegions.period', {year: metrics.asaRegions.year}),
    } : null,
  ].filter((tile): tile is EvidenceTile => tile !== null);

  if (tiles.length === 0) return null;

  const metricsGrid = (
    <div className="impact-metrics">
      {tiles.map((tile) => (
        <div key={tile.label}>
          <strong>{tile.value}</strong>
          <span>{tile.label}</span>
          {/* Period stays in its own element so a test can read it without the definition.
              The past-events definition, when present, stays a sibling span for the same reason. */}
          <small>
            {tile.definition ? <span>{tile.definition}</span> : null}
            {tile.definition ? ' · ' : null}
            <span>{tile.period}</span>
          </small>
        </div>
      ))}
    </div>
  );
  const body = (
    <>
      <div>
        <a className={embedded ? 'text-link' : 'text-link light-link'} href="https://hkwtia.org/" target="_blank" rel="noreferrer">{t('sourceLink')} <Arrow /></a>
      </div>
      {metricsGrid}
    </>
  );

  if (embedded) {
    return <div className="evidence-strip">{body}</div>;
  }

  return (
    <div className="impact-section">
      <div className="shell impact-grid">{body}</div>
    </div>
  );
}
