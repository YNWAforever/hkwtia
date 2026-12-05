import type {Article, BreadcrumbList, ContactPage, Event, EventSeries, FAQPage, NewsArticle, Organization, Person, SoftwareApplication, WebSite, WithContext} from 'schema-dts';

type StructuredDataProps = {
  // BreadcrumbList joined the union for the member pages (D-11): the trail is the only structured
  // data on the site that describes where a page sits rather than what it is about. Article
  // joined it for the news posts (Phase D), EventSeries for the four programme pages.
  // NewsArticle, Person and ContactPage joined for the news, chairman and contact pages.
  data: WithContext<Organization | FAQPage | Event | SoftwareApplication | WebSite | BreadcrumbList | Article | NewsArticle | EventSeries | Person | ContactPage>;
};

export function StructuredData({data}: StructuredDataProps) {
  const serialized = JSON.stringify(data).replace(/</g, '\\u003c');

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{__html: serialized}}
    />
  );
}
