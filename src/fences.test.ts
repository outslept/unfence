import { test } from "node:test";
import type { TestContext } from "node:test";
import { extractBlocks, parseBlocks } from "./fences.ts";

test("extractBlocks finds a simple block", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("# t\n\n```ts title=a\nconst x = 1;\n```\n\ntext"), [
    { info: "ts title=a", code: "const x = 1;" },
  ]);
});

test("extractBlocks finds empty blocks without disturbing their neighbours", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```\n```"), [{ info: "", code: "" }]);
  t.assert.deepStrictEqual(extractBlocks("```\r\n```\r\n"), [{ info: "", code: "" }]);
  t.assert.deepStrictEqual(extractBlocks("```\n```\n\ntext\n```js\ncode\n```"), [
    { info: "", code: "" },
    { info: "js", code: "code" },
  ]);
});

test("extractBlocks keeps the original line terminators", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```js\r\na\r\nb\r\n```"), [
    { info: "js", code: "a\r\nb" },
  ]);
  t.assert.deepStrictEqual(extractBlocks("```js\ra\r```"), [{ info: "js", code: "a" }]);
});

test("extractBlocks accepts a closing fence that is longer than the opening one", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```\ncode\n````"), [{ info: "", code: "code" }]);
});

test("extractBlocks does not close a fence with a shorter one", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("````\ncode\n```\nmore\n````"), [
    { info: "", code: "code\n```\nmore" },
  ]);
});

test("extractBlocks allows up to 3 spaces before and any spaces after the closing fence", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```\ncode\n   ```  \n"), [{ info: "", code: "code" }]);
  t.assert.deepStrictEqual(extractBlocks("```\ncode\n    ```\nmore\n```"), [
    { info: "", code: "code\n    ```\nmore" },
  ]);
});

test("extractBlocks does not close a fence with a line that has an info string", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```\ncode\n```js\nmore\n```"), [
    { info: "", code: "code\n```js\nmore" },
  ]);
});

test("extractBlocks treats a backtick line with backticks in the info as inline code", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```js ``` text\nfoo\n"), []);
  t.assert.deepStrictEqual(extractBlocks("~~~js ``` x\ncode\n~~~"), [
    { info: "js ``` x", code: "code" },
  ]);
});

test("extractBlocks does not mix backticks and tildes", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("~~~\na\n```\nb\n~~~"), [{ info: "", code: "a\n```\nb" }]);
});

test("extractBlocks runs an unclosed block to the end of the document", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```js\ncode\nmore"), [
    { info: "js", code: "code\nmore" },
  ]);
  t.assert.deepStrictEqual(extractBlocks("```js\ncode\n"), [{ info: "js", code: "code" }]);
  t.assert.deepStrictEqual(extractBlocks("```"), [{ info: "", code: "" }]);
  t.assert.deepStrictEqual(extractBlocks("```js\n"), [{ info: "js", code: "" }]);
});

test("extractBlocks strips the opening indentation from content lines", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("  ```js\n  a\n    b\n c\n  ```"), [
    { info: "js", code: "a\n  b\nc" },
  ]);
});

test("extractBlocks ignores fences indented by 4 or more columns", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("    ```js\ncode\n    ```"), []);
  t.assert.deepStrictEqual(extractBlocks("\t```\nx\n"), []);
});

test("extractBlocks keeps a nested fence of another kind as content", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("~~~md\n```js\nx\n```\n~~~"), [
    { info: "md", code: "```js\nx\n```" },
  ]);
});

test("extractBlocks finds consecutive blocks and trims the info string", (t: TestContext) => {
  t.assert.deepStrictEqual(extractBlocks("```a\n1\n```\n```b\n2\n```"), [
    { info: "a", code: "1" },
    { info: "b", code: "2" },
  ]);
  t.assert.deepStrictEqual(extractBlocks("```  js  \nx\n```"), [{ info: "js", code: "x" }]);
  t.assert.deepStrictEqual(extractBlocks("```\tjs\t\nx\n```"), [{ info: "js", code: "x" }]);
});

test("extractBlocks stays linear on many unclosed openers", (t: TestContext) => {
  const blocks = extractBlocks("```js\n".repeat(100_000));
  t.assert.strictEqual(blocks.length, 1);
  t.assert.strictEqual(blocks[0]?.info, "js");
});

test("parseBlocks reports a malformed info string for that block only", (t: TestContext) => {
  const blocks = parseBlocks('```ts title=a\nx\n```\n```js title="oops\ny\n```');
  t.assert.deepStrictEqual(
    blocks.map((block) => block.ok),
    [true, false],
  );
  const first = blocks[0];
  t.assert.ok(first?.ok === true && first.meta.lang === "ts");
  const second = blocks[1];
  t.assert.ok(second !== undefined && !second.ok && second.error.code === "UNTERMINATED_STRING");
});

test("parseBlocks passes options to the info parser", (t: TestContext) => {
  const [block] = parseBlocks("```js Title=x\n```", { lowercaseKeys: false });
  t.assert.ok(block?.ok === true && block.meta.attrs["Title"] === "x");
});
