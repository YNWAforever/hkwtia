import {describe, expect, it} from "vitest";

import {metaDescription} from "@/lib/seo/meta-description";

describe("metaDescription", () => {
  it("returns short text untouched", () => {
    expect(metaDescription("WTIA was established in 2001.")).toBe("WTIA was established in 2001.");
  });

  it("cuts English at a word boundary and marks the cut", () => {
    const text = "In 2001, WTIA was established in Hong Kong to advance the wireless and mobile technology industry with partners.";
    const result = metaDescription(text, 60);
    expect(result.length).toBeLessThanOrEqual(60);
    expect(result.endsWith("…")).toBe(true);
    // Never mid-word: the character before the ellipsis ends a whole word from the source.
    expect(text.startsWith(result.slice(0, -1))).toBe(true);
    expect(text.charAt(result.length - 1)).toBe(" ");
  });

  it("cuts unspaced Chinese at the limit", () => {
    const text = "二零零一年，WTIA成立，致力推動香港無線及流動科技產業。成立典禮於香港生產力促進局舉行。";
    const result = metaDescription(text, 20);
    expect(Array.from(result)).toHaveLength(20);
    expect(result.endsWith("…")).toBe(true);
  });

  it("collapses whitespace", () => {
    expect(metaDescription("  a\n\n b  ")).toBe("a b");
  });
});
