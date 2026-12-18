/**
 * profileDraft — the pure validation and diff rules for Edit profile.
 *
 * Tester stance: these rules are the client-side mirror of the backend's
 * checks, so the boundaries matter more than the happy path — exact GSTIN
 * length/pattern, 100/101 character names, 0/1/10/11 business types, and a
 * PATCH body that contains ONLY changed fields (order-insensitive lists,
 * normalized GSTIN).
 */
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_DIMENSION,
  MAX_BUSINESS_TYPES,
  MAX_NAME_LENGTH,
  buildCompanyPatch,
  businessTypesError,
  gstinError,
  nameError,
  normalizeGstin,
  sameCodes,
} from "./profileDraft";

const VALID_GSTIN = "29ABCDE1234F1Z5";

describe("normalizeGstin", () => {
  it("trims surrounding whitespace and uppercases the value", () => {
    expect(normalizeGstin("  29abcde1234f1z5  ")).toBe(VALID_GSTIN);
  });

  it("leaves an empty or whitespace-only value empty", () => {
    expect(normalizeGstin("")).toBe("");
    expect(normalizeGstin("   \t ")).toBe("");
  });
});

describe("gstinError", () => {
  it("accepts an empty field — GST is optional", () => {
    expect(gstinError("")).toBeNull();
    expect(gstinError("   ")).toBeNull();
  });

  it("accepts a valid GSTIN regardless of case and surrounding spaces", () => {
    expect(gstinError(VALID_GSTIN)).toBeNull();
    expect(gstinError(`  ${VALID_GSTIN.toLowerCase()}  `)).toBeNull();
  });

  it.each([
    ["too short (14 chars)", VALID_GSTIN.slice(0, 14)],
    ["too long (16 chars)", `${VALID_GSTIN}5`],
  ])("rejects a value %s", (_label, value) => {
    expect(gstinError(value)).toBe(
      "Enter a 15-character GST number, like 29ABCDE1234F1Z5."
    );
  });

  it.each([
    ["wrong state prefix (letters)", "ABABCDE1234F1Z5"],
    ["missing the Z in position 14", `${VALID_GSTIN.slice(0, 13)}A5`],
    [
      "zero in the check character's first slot (1-9A-Z only)",
      "29ABCDE1234F0Z5",
    ],
    ["symbols in the middle", "29ABC-DE1234F1Z5"],
  ])("rejects a 15-char value with %s", (_label, value) => {
    expect(gstinError(value)).toBe(
      "Enter a 15-character GST number, like 29ABCDE1234F1Z5."
    );
  });
});

describe("nameError", () => {
  it.each(["", "   ", "\t\n"])("rejects blank input %p", (raw) => {
    expect(nameError(raw)).toBe("Enter your name.");
  });

  it("accepts a single-character name and one at the 100-char limit", () => {
    expect(nameError("A")).toBeNull();
    expect(nameError("a".repeat(MAX_NAME_LENGTH))).toBeNull();
  });

  it("measures the trimmed length: padding does not push a 100-char name over", () => {
    expect(nameError(`  ${"a".repeat(MAX_NAME_LENGTH)}  `)).toBeNull();
  });

  it("rejects 101 characters with the limit copy", () => {
    expect(nameError("a".repeat(MAX_NAME_LENGTH + 1))).toBe(
      `Use ${MAX_NAME_LENGTH} characters or fewer.`
    );
  });
});

describe("businessTypesError", () => {
  it("requires at least one business type", () => {
    expect(businessTypesError([])).toBe("Pick at least one business type.");
  });

  it("accepts one and the 10-type maximum", () => {
    expect(businessTypesError(["ac"])).toBeNull();
    expect(
      businessTypesError(
        Array.from({ length: MAX_BUSINESS_TYPES }, (_, i) => `t${i}`)
      )
    ).toBeNull();
  });

  it("rejects 11 business types with the maximum copy", () => {
    const eleven = Array.from(
      { length: MAX_BUSINESS_TYPES + 1 },
      (_, i) => `t${i}`
    );
    expect(businessTypesError(eleven)).toBe(
      `Pick at most ${MAX_BUSINESS_TYPES} business types.`
    );
  });
});

describe("sameCodes", () => {
  it("is true for two empty lists", () => {
    expect(sameCodes([], [])).toBe(true);
  });

  it("is order-insensitive", () => {
    expect(sameCodes(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
  });

  it("returns false when the lengths differ", () => {
    expect(sameCodes(["a"], ["a", "b"])).toBe(false);
    expect(sameCodes(["a", "a"], ["a"])).toBe(false);
  });

  it("returns false for the same-length list with different codes", () => {
    expect(sameCodes(["a", "b"], ["a", "c"])).toBe(false);
  });

  it("handles duplicates as a multiset, not a set", () => {
    expect(sameCodes(["a", "a", "b"], ["b", "a", "a"])).toBe(true);
    expect(sameCodes(["a", "a", "b"], ["a", "b", "b"])).toBe(false);
  });

  it("does not mutate either input list", () => {
    const left = ["b", "a"];
    const right = ["a", "b"];
    expect(sameCodes(left, right)).toBe(true);
    expect(left).toEqual(["b", "a"]);
    expect(right).toEqual(["a", "b"]);
  });
});

describe("buildCompanyPatch", () => {
  const base = {
    savedGstin: null,
    draftGstin: "",
    savedCodes: ["ac"],
    draftCodes: ["ac"],
  };

  it("returns null when neither field changed", () => {
    expect(buildCompanyPatch(base)).toBeNull();
    expect(
      buildCompanyPatch({
        ...base,
        savedGstin: VALID_GSTIN,
        draftGstin: `  ${VALID_GSTIN.toLowerCase()} `,
      })
    ).toBeNull();
  });

  it("sends only the GSTIN when only the GSTIN changed, normalized", () => {
    expect(
      buildCompanyPatch({
        ...base,
        draftGstin: `  ${VALID_GSTIN.toLowerCase()} `,
      })
    ).toEqual({ gstin: VALID_GSTIN });
  });

  it("clearing a saved GSTIN sends an explicit null", () => {
    expect(
      buildCompanyPatch({
        ...base,
        savedGstin: VALID_GSTIN,
        draftGstin: "   ",
      })
    ).toEqual({ gstin: null });
  });

  it("adding a first GSTIN sends the normalized string", () => {
    expect(
      buildCompanyPatch({ ...base, draftGstin: VALID_GSTIN.toLowerCase() })
    ).toEqual({ gstin: VALID_GSTIN });
  });

  it("sends only businessTypeCodes when only the selection changed", () => {
    const body = buildCompanyPatch({
      ...base,
      draftCodes: ["ac", "plumbing"],
    });
    expect(body).toEqual({ businessTypeCodes: ["ac", "plumbing"] });
  });

  it("treats a reordered selection as unchanged (no request)", () => {
    expect(
      buildCompanyPatch({
        ...base,
        savedCodes: ["ac", "plumbing"],
        draftCodes: ["plumbing", "ac"],
      })
    ).toBeNull();
  });

  it("sends both fields when both changed", () => {
    expect(
      buildCompanyPatch({
        savedGstin: null,
        draftGstin: VALID_GSTIN,
        savedCodes: ["ac"],
        draftCodes: ["plumbing"],
      })
    ).toEqual({
      gstin: VALID_GSTIN,
      businessTypeCodes: ["plumbing"],
    });
  });

  it("copies the draft code list so later edits cannot mutate the request body", () => {
    const draftCodes = ["ac", "plumbing"];
    const body = buildCompanyPatch({
      savedGstin: null,
      draftGstin: "",
      savedCodes: ["ac"],
      draftCodes,
    });
    draftCodes.push("electrical");
    expect(body?.businessTypeCodes).toEqual(["ac", "plumbing"]);
  });

  it("a saved empty-string GSTIN versus an empty draft normalizes to null (changed)", () => {
    // Contract: the server stores null for no GST. If a legacy payload ever
    // carried "", clearing it is a real change and sends null.
    expect(
      buildCompanyPatch({ ...base, savedGstin: "", draftGstin: "" })
    ).toEqual({ gstin: null });
  });
});

describe("avatar constants", () => {
  it("pin the documented 2 MB and 512 px limits", () => {
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(AVATAR_MAX_DIMENSION).toBe(512);
  });
});
