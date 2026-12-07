import { test } from "node:test";
import type { TestContext } from "node:test";
import { parseLineSpec } from "./lines.ts";

test("parseLineSpec parses singles, ranges and reversed ranges", (t: TestContext) => {
  t.assert.deepStrictEqual(parseLineSpec("1,3-5, 9 - 7"), [1, 3, 4, 5, 7, 8, 9]);
});

test("parseLineSpec skips garbage segments", (t: TestContext) => {
  t.assert.deepStrictEqual(parseLineSpec("a,2,,3-"), [2]);
  t.assert.deepStrictEqual(parseLineSpec("-3"), []);
});

test("parseLineSpec numbers lines from 1", (t: TestContext) => {
  t.assert.deepStrictEqual(parseLineSpec("0"), []);
  t.assert.deepStrictEqual(parseLineSpec("0-3"), [1, 2, 3]);
});

test("parseLineSpec accepts only positive safe integers as numbers", (t: TestContext) => {
  t.assert.deepStrictEqual(parseLineSpec(3), [3]);
  t.assert.deepStrictEqual(parseLineSpec(0), []);
  t.assert.deepStrictEqual(parseLineSpec(-3), []);
  t.assert.deepStrictEqual(parseLineSpec(3.7), []);
  t.assert.deepStrictEqual(parseLineSpec(true), []);
});

test("parseLineSpec refuses ranges beyond the limit instead of expanding them", (t: TestContext) => {
  t.assert.strictEqual(parseLineSpec("1-10000").length, 10_000);
  t.assert.deepStrictEqual(parseLineSpec("1-10001"), []);
  t.assert.deepStrictEqual(parseLineSpec("1-999999999,5"), [5]);
  t.assert.deepStrictEqual(parseLineSpec("99999999999999999999"), []);
});

test("parseLineSpec bounds the total work across many ranges", (t: TestContext) => {
  const spec = Array.from({ length: 100 }, () => "1-1000").join(",");
  t.assert.strictEqual(parseLineSpec(spec).length, 1000);
});
