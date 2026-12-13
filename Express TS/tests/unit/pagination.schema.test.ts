import { describe, expect, it } from "vitest";

import {
  MAX_LIMIT,
  MAX_PAGE,
  paginationSchema,
} from "../../src/schema/pagination.schema.js";

/**
 * ============================================================================
 * Testing the pagination limits
 * ============================================================================
 * A pure schema: we feed it query-string-like input and check what it accepts.
 * The boundaries (100 and 101, 10000 and 10001) are where bugs hide.
 * ============================================================================
 */

const parse = (input: unknown) => paginationSchema.safeParse(input);

describe("defaults and conversion", () => {
  it("page 1 and limit 10 when nothing is given", () => {
    expect(parse({})).toMatchObject({ success: true, data: { page: 1, limit: 10 } });
  });

  it("turns text from the query string into numbers", () => {
    expect(parse({ page: "3", limit: "25" })).toMatchObject({
      success: true,
      data: { page: 3, limit: 25 },
    });
  });

  it("drops fields it doesn't know (nothing extra gets through)", () => {
    const result = parse({ page: "1", owner_id: "someone-else" });

    expect(result.success).toBe(true);
    expect(result.success && result.data).not.toHaveProperty("owner_id");
  });
});

describe("limit boundaries", () => {
  it(`accepts exactly ${MAX_LIMIT}`, () => {
    expect(parse({ limit: String(MAX_LIMIT) }).success).toBe(true);
  });

  it(`rejects ${MAX_LIMIT + 1}`, () => {
    expect(parse({ limit: String(MAX_LIMIT + 1) }).success).toBe(false);
  });

  it("rejects 0 and negative numbers", () => {
    expect(parse({ limit: "0" }).success).toBe(false);
    expect(parse({ limit: "-5" }).success).toBe(false);
  });
});

describe("page boundaries", () => {
  it(`accepts exactly ${MAX_PAGE}`, () => {
    expect(parse({ page: String(MAX_PAGE) }).success).toBe(true);
  });

  it(`rejects ${MAX_PAGE + 1}`, () => {
    expect(parse({ page: String(MAX_PAGE + 1) }).success).toBe(false);
  });

  it("rejects 0 and negative numbers", () => {
    expect(parse({ page: "0" }).success).toBe(false);
    expect(parse({ page: "-1" }).success).toBe(false);
  });

  it("the biggest possible offset stays small enough", () => {
    expect((MAX_PAGE - 1) * MAX_LIMIT).toBeLessThan(1_000_000);
  });
});

describe("garbage input", () => {
  it("rejects text, decimals, empty values, and repeated parameters", () => {
    expect(parse({ page: "abc" }).success).toBe(false);
    expect(parse({ limit: "2.5" }).success).toBe(false);
    expect(parse({ page: "" }).success).toBe(false);
    expect(parse({ page: ["1", "2"] }).success).toBe(false); // ?page=1&page=2
  });
});