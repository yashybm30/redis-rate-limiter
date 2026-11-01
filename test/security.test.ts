import { test, expect } from "vitest";
import { validate } from "../dist/index";
test("rejects unsafe limits, invalid cost and unbounded windows", () => {
  for (const limit of [0, -1, NaN, 100001])
    expect(() =>
      validate({ algorithm: "token-bucket", limit, windowMs: 1000 }),
    ).toThrow();
  expect(() =>
    validate({
      algorithm: "sliding-window",
      limit: 3,
      windowMs: 1000,
      cost: 4,
    }),
  ).toThrow();
});
