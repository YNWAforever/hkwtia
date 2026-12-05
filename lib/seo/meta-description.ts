/**
 * A search-snippet description from longer prose. `.slice(0, 160)` cut history pages
 * mid-word ("...the wireless and mob"), which reads as broken in a result and in an
 * answer engine's citation. English is cut at the last space and marked with "…";
 * unspaced Chinese is cut at the limit. Counts code points, not UTF-16 units.
 */
export function metaDescription(text: string, max = 160): string {
  const plain = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(plain);
  if (chars.length <= max) return plain;

  const head = chars.slice(0, max - 1).join("");
  const lastSpace = head.lastIndexOf(" ");
  // Only back off to a space when it keeps most of the budget; Chinese has none to find.
  const cut = lastSpace >= Math.floor(max * 0.6) ? head.slice(0, lastSpace) : head;
  return `${cut.replace(/[\s,，、;；:：]+$/u, "")}…`;
}
