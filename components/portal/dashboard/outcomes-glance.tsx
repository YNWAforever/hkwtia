import {PrivateLink} from "@/components/internal-shell/private-link";
import type {AppLocale} from "@/i18n/routing";
import type {MemberOutcomeLabels} from "@/lib/member-outcomes/labels";
import type {MemberOutcome} from "@/lib/member-outcomes/types";
import {localizedPath} from "@/lib/urls";

/** Up to three unfinished plans, so a member who saved one sees it again. */
export function OutcomesGlance({locale, outcomes, labels}: Readonly<{
  locale: AppLocale;
  outcomes: readonly MemberOutcome[];
  labels: MemberOutcomeLabels;
}>) {
  return (
    <section aria-labelledby="portal-outcomes-glance" className="portal-card portal-outcomes-glance">
      <h2 id="portal-outcomes-glance">{labels.dashboard.heading}</h2>
      {outcomes.length ? (
        <ul>
          {outcomes.map((outcome) => (
            <li key={outcome.id}>
              <span>{outcome.title}</span> <span className="portal-status-note">{labels.status[outcome.status]}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <PrivateLink className="portal-button-outline" href={localizedPath(locale, "/portal/outcomes")}>
        {outcomes.length ? labels.dashboard.viewAll : labels.dashboard.start}
      </PrivateLink>
    </section>
  );
}
