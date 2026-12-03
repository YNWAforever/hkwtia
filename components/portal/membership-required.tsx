import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

export function inactiveMembership(error: unknown): null {
  if (error instanceof Error && error.message === "MEMBERSHIP_INACTIVE") return null;
  throw error;
}

export function MembershipRequired({locale, title, description, statusLabel}: {locale: AppLocale; title: string; description: string; statusLabel: string}) {
  return <section className="glass-card space-y-4 p-6 sm:p-8">
    <h1 className="font-serif text-4xl font-semibold">{title}</h1>
    <p className="text-muted-foreground">{description}</p>
    <Link className="text-link" href={localizedPath(locale, "/portal")}>{statusLabel}</Link>
  </section>;
}
