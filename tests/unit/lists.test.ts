// Fixed lists: allergies, categories and the comma-separated key helpers.
import { describe, expect, it } from "vitest";
import { ALLERGIES, CATEGORIES, allergyMatches, joinKeys, labelOf, parseKeys } from "@/domain/lists";

describe("parseKeys / joinKeys", () => {
  it("splits, trims and drops empty parts", () => {
    expect(parseKeys(" tree_nuts, dairy ,,gluten")).toEqual(["tree_nuts", "dairy", "gluten"]);
    expect(parseKeys(null)).toEqual([]);
    expect(parseKeys(undefined)).toEqual([]);
    expect(parseKeys("")).toEqual([]);
  });

  it("joins unique trimmed keys and returns null for nothing", () => {
    expect(joinKeys(["dairy", " dairy", "gluten "])).toBe("dairy,gluten");
    expect(joinKeys([])).toBeNull();
    expect(joinKeys(["", " "])).toBeNull();
  });

  it("round-trips", () => {
    expect(parseKeys(joinKeys(["a", "b"]))).toEqual(["a", "b"]);
  });
});

describe("allergyMatches (business rule 9)", () => {
  it("returns the meal allergens the customer declared", () => {
    expect(allergyMatches("tree_nuts", "tree_nuts,gluten")).toEqual(["tree_nuts"]);
    expect(allergyMatches("tree_nuts, dairy", "gluten,dairy")).toEqual(["dairy"]);
  });

  it("returns nothing without a match or without data", () => {
    expect(allergyMatches(null, "gluten")).toEqual([]);
    expect(allergyMatches("gluten", null)).toEqual([]);
    expect(allergyMatches("peanuts", "tree_nuts")).toEqual([]);
  });
});

describe("labelOf and the lists", () => {
  it("labels in both languages and falls back to the key", () => {
    expect(labelOf(ALLERGIES, "tree_nuts", "ar")).toBe("مكسرات");
    expect(labelOf(ALLERGIES, "tree_nuts", "en")).toBe("Tree nuts");
    expect(labelOf(CATEGORIES, "rice_dishes", "ar")).toBe("أرز ومندي وكبسة");
    expect(labelOf(CATEGORIES, "unknown", "en")).toBe("unknown");
  });

  it("has unique keys", () => {
    for (const list of [ALLERGIES, CATEGORIES]) expect(new Set(list.map((x) => x.key)).size).toBe(list.length);
  });
});
