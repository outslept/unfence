import { test } from "node:test";
import type { TestContext } from "node:test";
import { parseInfo } from "./info.ts";
import { normalize } from "./normalize.ts";

test("normalize maps known keys and aliases", (t: TestContext) => {
  const out = normalize(parseInfo('ts file="a.ts" linenos pinned=false collapsed'));
  t.assert.strictEqual(out.lang, "ts");
  t.assert.strictEqual(out.filename, "a.ts");
  t.assert.strictEqual(out.lineNumbers, true);
  t.assert.strictEqual(out.pinned, false);
  t.assert.strictEqual(out.collapsed, true);
  t.assert.deepStrictEqual(Object.keys(out.attrs), []);
});

test("normalize interprets boolean-like strings", (t: TestContext) => {
  const cases: Array<[string, boolean]> = [
    ["no", false],
    ["OFF", false],
    ["0", false],
    ["false", false],
    ["1", true],
    ["yes", true],
    ["", true], // `pinned=` switches the flag on
  ];
  for (const [raw, expected] of cases) {
    t.assert.strictEqual(normalize(parseInfo(`js pinned=${raw}`)).pinned, expected, raw);
  }
});

test("normalize keeps the original text of title and filename", (t: TestContext) => {
  const out = normalize(parseInfo("js title=007 filename=1.50"));
  t.assert.strictEqual(out.title, "007");
  t.assert.strictEqual(out.filename, "1.50");
  t.assert.strictEqual(normalize(parseInfo("js title=42")).title, "42");
  t.assert.strictEqual(normalize(parseInfo("js title=True")).title, "True");
});

test("normalize lower-cases unknown keys unless told otherwise", (t: TestContext) => {
  const meta = parseInfo("js Foo=1", { lowercaseKeys: false });
  t.assert.deepStrictEqual({ ...normalize(meta).attrs }, { foo: 1 });
  t.assert.deepStrictEqual({ ...normalize(meta, { lowercaseKeys: false }).attrs }, { Foo: 1 });
});

test("normalize recognises known keys regardless of case", (t: TestContext) => {
  const meta = parseInfo("js Title=x", { lowercaseKeys: false });
  t.assert.strictEqual(normalize(meta).title, "x");
});

test("normalize accumulates every highlight attribute", (t: TestContext) => {
  const meta = parseInfo("js {1,5} hl=3-4 lines=2,5");
  t.assert.deepStrictEqual(normalize(meta).highlight, [1, 2, 3, 4, 5]);
  t.assert.deepStrictEqual(normalize(parseInfo("js lines=3")).highlight, [3]);
});

test("normalize can leave highlight attributes alone", (t: TestContext) => {
  const out = normalize(parseInfo("js {1,5} hl=3-4 lines=2,5"), { mergeHighlightAttr: false });
  t.assert.deepStrictEqual(out.highlight, [1, 5]);
  t.assert.deepStrictEqual(Object.keys(out.attrs), ["hl", "lines"]);
});

test("normalize survives an oversized highlight attribute", (t: TestContext) => {
  t.assert.deepStrictEqual(normalize(parseInfo("js hl=1-999999999")).highlight, []);
});

test("normalize replaces aliases only for the keys that are given", (t: TestContext) => {
  const out = normalize(parseInfo("js fn=a.ts file=b"), { keyMap: { filename: ["fn"] } });
  t.assert.strictEqual(out.filename, "a.ts");
  t.assert.deepStrictEqual({ ...out.attrs }, { file: "b" });
});

test("normalize returns its own copy of the highlight array", (t: TestContext) => {
  const meta = parseInfo("js {1}");
  t.assert.notStrictEqual(normalize(meta).highlight, meta.highlight);
});
