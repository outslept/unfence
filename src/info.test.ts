import { test } from "node:test";
import type { TestContext } from "node:test";
import { FenceInfoError } from "./errors.ts";
import type { FenceInfoErrorCode } from "./errors.ts";
import { parseInfo } from "./info.ts";
import type { Scalar } from "./types.ts";

/** Copies a null-prototype bag into a plain object so it can be compared structurally. */
const plain = (attrs: Readonly<Record<string, Scalar>>): Record<string, Scalar> => ({ ...attrs });

function assertFails(t: TestContext, info: string, code: FenceInfoErrorCode): void {
  t.assert.throws(
    () => parseInfo(info),
    (error: unknown) => error instanceof FenceInfoError && error.code === code,
    info,
  );
}

test("parseInfo reads the language, attributes and highlight", (t: TestContext) => {
  const info = parseInfo('ts title="a b" pinned {1,3-4}');
  t.assert.strictEqual(info.lang, "ts");
  t.assert.deepStrictEqual(plain(info.attrs), { title: "a b", pinned: true });
  t.assert.deepStrictEqual(info.highlight, [1, 3, 4]);
});

test("parseInfo handles an empty string", (t: TestContext) => {
  const info = parseInfo("");
  t.assert.deepStrictEqual(plain(info.attrs), {});
  t.assert.deepStrictEqual(info.highlight, []);
  t.assert.strictEqual("lang" in info, false);
});

test("parseInfo coerces only values that survive a round trip", (t: TestContext) => {
  const info = parseInfo("x a=1 b=1.5 c=007 d=true e=True f=-2 g=1.50 h=");
  t.assert.deepStrictEqual(plain(info.attrs), {
    a: 1,
    b: 1.5,
    c: "007",
    d: true,
    e: "True",
    f: -2,
    g: "1.50",
    h: "",
  });
});

test("parseInfo lower-cases keys unless told otherwise", (t: TestContext) => {
  t.assert.deepStrictEqual(plain(parseInfo("js Title=x").attrs), { title: "x" });
  t.assert.deepStrictEqual(plain(parseInfo("js Title=x", { lowercaseKeys: false }).attrs), {
    Title: "x",
  });
});

test("parseInfo can leave the first bare token as an attribute", (t: TestContext) => {
  const info = parseInfo("js", { treatFirstBareAsLang: false });
  t.assert.strictEqual(info.lang, undefined);
  t.assert.deepStrictEqual(plain(info.attrs), { js: true });
});

test("parseInfo decodes escapes in quoted values", (t: TestContext) => {
  t.assert.strictEqual(parseInfo('js title="say \\"hi\\"\\n"').attrs["title"], 'say "hi"\n');
  // Unicode escapes are not supported: the backslash is dropped.
  t.assert.strictEqual(parseInfo('js a="\\u0041"').attrs["a"], "u0041");
});

test("parseInfo lets a later attribute win", (t: TestContext) => {
  t.assert.deepStrictEqual(plain(parseInfo("js a=1 a=2").attrs), { a: 2 });
});

test("parseInfo keeps prototype-like keys as plain data", (t: TestContext) => {
  const { attrs } = parseInfo("js __proto__=x constructor=y");
  t.assert.strictEqual(Object.getPrototypeOf(attrs), null);
  t.assert.strictEqual(Object.hasOwn(attrs, "__proto__"), true);
  t.assert.strictEqual(attrs["__proto__"], "x");
  t.assert.strictEqual(attrs["constructor"], "y");
});

test("parseInfo merges highlight blocks, sorts them and drops line 0", (t: TestContext) => {
  t.assert.deepStrictEqual(parseInfo("js {3-1, 5}").highlight, [1, 2, 3, 5]);
  t.assert.deepStrictEqual(parseInfo("js {1} {3,2}").highlight, [1, 2, 3]);
  t.assert.deepStrictEqual(parseInfo("js {0-2}").highlight, [1, 2]);
  t.assert.deepStrictEqual(parseInfo("js {0}").highlight, []);
  t.assert.deepStrictEqual(parseInfo("js {}").highlight, []);
});

test("parseInfo reports unterminated input", (t: TestContext) => {
  assertFails(t, 'js title="abc', "UNTERMINATED_STRING");
  assertFails(t, 'js title="abc\\', "UNTERMINATED_STRING");
  assertFails(t, "js {1,3", "UNTERMINATED_HIGHLIGHT");
  assertFails(t, "js {", "UNTERMINATED_HIGHLIGHT");
});

test("parseInfo rejects malformed highlight blocks", (t: TestContext) => {
  assertFails(t, "js {1 2}", "UNEXPECTED_TOKEN");
  assertFails(t, "js {1,}", "UNEXPECTED_TOKEN");
  assertFails(t, "js {,1}", "UNEXPECTED_TOKEN");
  assertFails(t, "js {1,,2}", "UNEXPECTED_TOKEN");
  assertFails(t, "js {a}", "EXPECTED_DIGIT");
  assertFails(t, "js {1-}", "EXPECTED_DIGIT");
});

test("parseInfo refuses oversized highlight input", (t: TestContext) => {
  assertFails(t, "js {1-999999999}", "LIMIT_EXCEEDED");
  assertFails(t, "js {99999999999999999999}", "LIMIT_EXCEEDED");
});

test("parseInfo reports stray characters with their position", (t: TestContext) => {
  assertFails(t, "= x", "UNEXPECTED_TOKEN");
  t.assert.throws(
    () => parseInfo("js }"),
    (error: unknown) =>
      error instanceof FenceInfoError && error.code === "UNEXPECTED_TOKEN" && error.index === 3,
  );
});
