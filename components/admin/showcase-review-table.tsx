import Image from "next/image";

import type {ReviewShowcaseRow} from "@/lib/db/repos/showcase";
import {isPrivateMediaDeliveryUrl} from "@/lib/media/url";

type Action = (formData: FormData) => void | Promise<void>;
export type ShowcasePreviewFields = Readonly<{slug: string; nameEn: string; nameZhHk: string; taglineEn: string; taglineZhHk: string; descriptionEn: string; descriptionZhHk: string; category: string; useCases: string; deploymentOptions: string; supportedLanguages: string; worksWith: string; videoUrl: string; caseStudyUrl: string; caseStudySummaryEn: string; caseStudySummaryZhHk: string; logoReference: string}>;
export type ShowcaseReviewLabels = Readonly<{caption: string; company: string; slug: string; logo: string; logoNone: string; saveLogo: string; status: string; premium: string; publish: string; reject: string; rejectionReason: string; savePremium: string; preview: string; fields: ShowcasePreviewFields}>;

/** Pending listings are not publicly addressable, so this is the staff review of
 * every member-editable value that can later appear in either public locale. */
function ShowcasePreview({listing, labels}: Readonly<{listing: ReviewShowcaseRow; labels: ShowcaseReviewLabels}>) {
  const entries: readonly Readonly<{key: keyof ShowcasePreviewFields; value: string | null}>[] = [
    {key: "nameZhHk", value: listing.nameZhHk},
    {key: "taglineEn", value: listing.taglineEn},
    {key: "taglineZhHk", value: listing.taglineZhHk},
    {key: "descriptionEn", value: listing.descriptionEn},
    {key: "descriptionZhHk", value: listing.descriptionZhHk},
    {key: "category", value: listing.category},
    {key: "useCases", value: listing.useCases.join(", ")},
    {key: "deploymentOptions", value: listing.deploymentOptions.join(", ")},
    {key: "supportedLanguages", value: listing.supportedLanguages.join(", ")},
    {key: "worksWith", value: listing.worksWith.join(", ")},
    {key: "videoUrl", value: listing.videoUrl},
    {key: "caseStudyUrl", value: listing.caseStudyUrl},
    {key: "caseStudySummaryEn", value: listing.caseStudySummaryEn},
    {key: "caseStudySummaryZhHk", value: listing.caseStudySummaryZhHk},
    {key: "logoReference", value: listing.logoReference},
  ];
  return <details className="mt-2 max-w-sm font-normal"><summary className="cursor-pointer underline">{labels.preview}</summary>
    <dl className="mt-2 space-y-2 text-xs">{entries.filter(({value}) => value !== null && value !== "").map(({key, value}) =>
      <div key={key}><dt className="text-muted-foreground">{labels.fields[key]}</dt><dd className="break-words whitespace-pre-line">{value}</dd></div>)}</dl>
  </details>;
}
export function ShowcaseReviewTable({listings, labels, publishAction, rejectAction, premiumAction, logoAction, mediaOptions = []}: Readonly<{
  listings: readonly ReviewShowcaseRow[];
  labels: ShowcaseReviewLabels;
  publishAction: Action;
  rejectAction: Action;
  premiumAction: Action;
  logoAction?: Action;
  /** Curated registry entries. Staff pick from these; no free text reaches a render. */
  mediaOptions?: readonly Readonly<{id: string; label: string}>[];
}>) {
  return <section aria-label={labels.caption} tabIndex={0} className="glass-card admin-table-scroll relative overflow-x-auto p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-8"><table className="w-full min-w-[760px] text-left text-sm"><caption className="mb-4 text-left font-serif text-2xl font-semibold">{labels.caption}</caption><thead><tr className="border-b border-border/70 text-muted-foreground"><th className="px-3 py-3">{labels.fields.nameEn}</th><th className="px-3 py-3">{labels.fields.slug}</th><th className="px-3 py-3">{labels.logo}</th><th className="px-3 py-3">{labels.status}</th><th className="px-3 py-3">{labels.premium}</th><th className="px-3 py-3">{labels.publish}</th><th className="px-3 py-3">{labels.reject}</th></tr></thead><tbody>{listings.map((listing) => <tr className="border-b border-border/50 align-top" key={listing.id}><td className="px-3 py-4 font-medium">{listing.nameEn}<ShowcasePreview labels={labels} listing={listing}/></td><td className="px-3 py-4">{listing.slug}</td><td className="px-3 py-4"><div className="flex items-start gap-2">{listing.logoMediaUrl ? <Image alt={listing.logoMediaAltEn ?? listing.nameEn} className="h-8 w-8 shrink-0 rounded object-contain" height={32} src={listing.logoMediaUrl} unoptimized={isPrivateMediaDeliveryUrl(listing.logoMediaUrl)} width={32}/> : null}<form action={logoAction} className="space-y-1"><input name="listingId" type="hidden" value={listing.id}/><label className="sr-only" htmlFor={`logo-${listing.id}`}>{labels.logo}</label><select className="min-h-9 w-40 rounded-md border border-input bg-background px-2 text-xs" defaultValue={listing.logoMediaId ?? ""} id={`logo-${listing.id}`} name="logoMediaId"><option value="">{labels.logoNone}</option>{mediaOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select><button className="min-h-11 rounded-md border border-input px-3 py-2" type="submit">{labels.saveLogo}</button>{listing.logoReference ? <span className="block break-all font-mono text-[10px] text-muted-foreground">{listing.logoReference}</span> : null}</form></div></td><td className="px-3 py-4">{listing.status}</td><td className="px-3 py-4"><form action={premiumAction} className="flex items-center gap-2"><input name="listingId" type="hidden" value={listing.id}/><input aria-label={`${labels.premium}: ${listing.slug}`} className="size-6 shrink-0" defaultChecked={listing.premium} name="premium" type="checkbox"/><button className="min-h-11 rounded-md border border-input px-3 py-2" type="submit">{labels.savePremium}</button></form></td><td className="px-3 py-4">{listing.status === "pending_review" ? <form action={publishAction}><input name="listingId" type="hidden" value={listing.id}/><input name="reviewVersion" type="hidden" value={listing.reviewVersion}/><button className="rounded-md bg-primary px-3 py-2 text-primary-foreground" type="submit">{labels.publish}</button></form> : "—"}</td><td className="px-3 py-4">{listing.status === "pending_review" ? <form action={rejectAction} className="space-y-2"><input name="listingId" type="hidden" value={listing.id}/><input name="reviewVersion" type="hidden" value={listing.reviewVersion}/><label className="sr-only" htmlFor={`reason-${listing.id}`}>{labels.rejectionReason}</label><textarea className="min-h-16 w-40 rounded-md border border-input bg-background p-2" id={`reason-${listing.id}`} name="rejectionReason" required/><button className="min-h-11 rounded-md border border-input px-3 py-2" type="submit">{labels.reject}</button></form> : "—"}</td></tr>)}</tbody></table></section>;
}
