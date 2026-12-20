const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { parse, compare, diff } = require("../docs/engine.js");
const { example, local } = require("../docs/sources.js");
const src = (obj) => new Map(Object.entries(obj).map(([k, v]) => [k, () => v]));
const node = (s) => parse("f", "@node\n\n" + s);
const edge = (s) => parse("e", "@edge\n\n" + s);
test("implicit IDs, ranges, duplicates, blank strings and escapes", () => {
  assert.deepEqual(
    [...node("3-1,2\tα\nβ\n\n2\tx\\ty\\n\n").data],
    [
      [1, "α"],
      [2, "x\ty\n"],
      [3, "α"],
      [4, "β"],
      [5, ""],
    ],
  );
});
test("integer normalization and absent integers", () => {
  assert.deepEqual(
    [...parse("v", "@node\r\n@valueType=int\r\n\r\n005\r\n\r\n-2\r\n").data],
    [
      [1, 5],
      [3, -2],
    ],
  );
});
test("valued and unvalued edges", () => {
  assert.equal(edge("1-2\t3,5-6").data.size, 6);
  const f = parse("x", "@edge\n@edgeValues\n@valueType=int\n\n4\t2\t0\n3\t4\n5\n");
  assert.deepEqual([...f.data.values()], [0, 4, null]);
  assert.equal(diff("e", edge("2\t4"), edge("4\t2")).changes, 2);
});
test("logical comparison ignores record layout", () => {
  assert.equal(diff("x", node("1-3\tx"), node("x\nx\nx\n")).status, "unchanged");
  const slots = (v) => parse("oslots", "@edge\n\n" + v);
  assert.equal(diff("oslots", slots("8\t1,2-3\n8\t4"), slots("8\t4-1")).changes, 0);
});
test("only metadata differs", () => {
  const f = parse("f", "@node\n@dateWritten=now\n\nx");
  assert.equal(diff("f", node("x"), f).status, "metadata");
});
test("malformed records do not become empty builds", () => {
  for (const bad of [
    "text",
    "@node\nmissing separator",
    "@node\n\n0\tx",
    "@node\n\n1-5000001\tx",
    "@edge\n\n1\t",
  ])
    assert.throws(() => parse("bad", bad));
});
test("fixture files match the demo", () => {
  for (const newer of [false, true])
    for (const [k, v] of Object.entries(example(newer)))
      assert.equal(
        fs.readFileSync(__dirname + "/../examples/v1." + Number(newer) + "/" + k + ".tf", "utf8"),
        v,
      );
});
test("complete example and duplicate-aware references", async () => {
  const x = example(false),
    y = example(true);
  const r = await compare(src(x), src(y));
  assert.equal(r.features.length, 16);
  assert.equal(r.features.filter((f) => f.status === "modified").length, 4);
  assert.deepEqual(
    r.passages.rows.filter((v) => v.status === "removed").map((v) => v.labels),
    [
      ["John", 1, 3],
      ["John", 2, 3],
    ],
  );
  assert.equal(r.features.find((f) => f.name === "dependency").modified, 2);
  const dup = { ...x, verse: x.verse + "29\t1\n" };
  const d = await compare(src(x), src(dup));
  assert.equal(d.passages.duplicates[1][0].repeats[0].id, 29);
  assert.equal(d.passages.rows.length, 1);
});
test("changing IDs alone preserves passage keys", async () => {
  const x = example(false),
    y = { ...x };
  for (const k of ["otype", "verse", "chapter", "book", "oslots"])
    y[k] = x[k].replace(/^(2[5-9]|3[0-3])(?=\t|-)|(?<=-)(2[5-9]|3[0-3])(?=\t)/gm, (m) =>
      String(Number(m) + 100),
    );
  const r = await compare(src(x), src(y));
  assert.equal(r.passages.after, 6);
  assert.equal(r.passages.rows.length, 0);
  assert.ok(r.features.find((f) => f.name === "otype").changes);
});
test("partial builds still report features", async () => {
  const a = example(false);
  delete a.oslots;
  const r = await compare(src(a), src(example(true)));
  assert.ok(r.passages.error);
  assert.deepEqual(r.passages.rows, []);
  assert.equal(r.features.find((f) => f.name === "oslots").status, "added");
});
test("incompatible and overlapping hierarchies produce no spurious deletions", async () => {
  const x = example(false);
  for (const y of [
    { ...x, otext: x.otext.replace("book", "work") },
    { ...x, oslots: x.oslots.replace("13-24", "12-24") },
  ]) {
    const r = await compare(src(x), src(y));
    assert.ok(r.passages.error);
    assert.equal(r.passages.rows.length, 0);
  }
});
test("invalid ZIP and empty file selection are rejected", async () => {
  await assert.rejects(local([new File(["bad"], "test.zip")]));
  await assert.rejects(local([]));
});
test("passage alignment detects a split even when the words shift", async () => {
  const x = example(false),
    y = example(false);
  x.text = "@node\n\n1\tארם נהרים\n2\tב\n3\tג\n4\tד\n";
  y.text = "@node\n\n1\tארם\n2\tנהרים\n3\tב\n4\tג\n5\tד\n";
  y.oslots = y.oslots.replace("1-4\n5-8", "1-5\n6-8");
  const r = await compare(src(x), src(y));
  assert.equal(r.passages.rows.length, 0);
  const t = r.passages.tokens;
  assert.deepEqual([t.feature, t.compared, t.skipped], ["text", 1, 5]);
  assert.deepEqual(t.rows[0].before, ["ארם נהרים"]);
  assert.deepEqual(t.rows[0].after, ["ארם", "נהרים"]);
  assert.equal(t.rows[0].position, 1);
});
test("duplicate labels are excluded from token matching", async () => {
  const x = example(false);
  x.verse += "29\t1\n";
  const t = (await compare(src(x), src(x))).passages.tokens;
  assert.equal(t.compared, 1);
  assert.equal(t.skipped, 4);
  assert.deepEqual(t.rows, []);
});
test("published BHSA report has a consistent inventory and all verse sequences", () => {
  const raw = fs.readFileSync(__dirname + "/../docs/bhsa.js", "utf8");
  const report = JSON.parse(raw.split("const bhsaReport = ")[1].trim().slice(0, -1));
  assert.equal(report.features.length, 118);
  assert.equal(report.features.filter((f) => f.status === "modified").length, 114);
  assert.equal(report.passages.tokens.compared, 23213);
  assert.equal(report.passages.tokens.rows.length, 5);
  assert.equal(report.passages.tokens.skipped, 0);
  assert.equal(report.passages.rows.length, 0);
  assert.equal(
    report.passages.tokens.rows.reduce((s, r) => s + r.afterCount - r.beforeCount, 0),
    6,
  );
});
