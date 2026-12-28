const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { parse, compare, diff } = require("../docs/engine.js");
const { local } = require("../docs/sources.js");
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
// Minimal parser inputs, kept entirely in the test process.
function sections(start = 9) {
  return {
    otext: "@config\n@sectionTypes=group,item\n@sectionFeatures=group,item\n\n",
    otype: `@node\n\n1-8\tslot\n${start}-${start + 1}\tgroup\n${start + 2}-${start + 5}\titem\n`,
    oslots: `@edge\n\n${start}\t1-4\n5-8\n1-2\n3-4\n5-6\n7-8\n`,
    group: `@node\n\n${start}\tA\nB\n`,
    item: `@node\n@valueType=int\n\n${start + 2}\t1\n2\n1\n2\n`,
    text: "@node\n\n1-8\tx\n",
  };
}
test("the standalone report embeds the current site sources and BHSA data", () => {
  const html = fs.readFileSync(__dirname + "/../examples/BHSA-2017-2021.html", "utf8");
  for (const name of ["sources.js", "engine.js", "bhsa.js"])
    assert.ok(html.includes(fs.readFileSync(__dirname + "/../docs/" + name, "utf8")));
  assert.deepEqual(
    fs.readdirSync(__dirname + "/../examples").filter((n) => !n.startsWith(".")),
    ["BHSA-2017-2021.html"],
  );
});
test("a relabeled item yields one removed and one added reference", async () => {
  const x = sections(),
    y = sections();
  y.item += "12\t3\n";
  const r = await compare(src(x), src(y));
  assert.deepEqual(
    r.passages.rows.map((v) => [v.status, v.labels]),
    [
      ["removed", ["A", 2]],
      ["added", ["A", 3]],
    ],
  );
  assert.equal(r.features.find((f) => f.name === "item").modified, 1);
});
test("changing IDs alone preserves passage keys", async () => {
  const r = await compare(src(sections()), src(sections(101)));
  assert.equal(r.passages.after, 4);
  assert.equal(r.passages.rows.length, 0);
  assert.ok(r.features.find((f) => f.name === "otype").changes);
});
test("partial builds still report features", async () => {
  const a = sections();
  delete a.oslots;
  const r = await compare(src(a), src(sections()));
  assert.ok(r.passages.error);
  assert.deepEqual(r.passages.rows, []);
  assert.equal(r.features.find((f) => f.name === "oslots").status, "added");
});
test("incompatible and overlapping hierarchies produce no spurious deletions", async () => {
  const x = sections();
  for (const y of [
    { ...x, otext: x.otext.replace("group", "part") },
    { ...x, oslots: x.oslots.replace("5-8", "4-8") },
  ]) {
    const r = await compare(src(x), src(y));
    assert.ok(r.passages.error);
    assert.deepEqual(r.passages.rows, []);
  }
});
test("invalid ZIP and empty file selection are rejected", async () => {
  await assert.rejects(local([new File(["bad"], "test.zip")]));
  await assert.rejects(local([]));
});
test("passage alignment detects a split and skips incomplete sequences", async () => {
  const x = sections(),
    y = sections();
  x.text = "@node\n\na b\nc\n";
  y.text = "@node\n\na\nb\nc\n";
  y.oslots = y.oslots.replace("1-2\n3-4", "1-3\n4");
  const r = await compare(src(x), src(y));
  assert.equal(r.passages.rows.length, 0);
  const t = r.passages.tokens;
  assert.deepEqual([t.feature, t.compared, t.skipped], ["text", 1, 3]);
  assert.deepEqual(t.rows[0].before, ["a b"]);
  assert.deepEqual(t.rows[0].after, ["a", "b"]);
  assert.equal(t.rows[0].position, 1);
});
test("duplicate labels are excluded from token matching", async () => {
  const x = sections();
  x.item += "12\t1\n";
  const p = (await compare(src(x), src(x))).passages;
  assert.equal(p.duplicates[0][0].repeats[0].id, 12);
  assert.equal(p.tokens.compared, 2);
  assert.equal(p.tokens.skipped, 1);
  assert.deepEqual(p.tokens.rows, []);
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
test("repeated oslots records merge in linear time", () => {
  let raw = "";
  for (let i = 0; i < 20000; i++) raw += "30000\t" + (2 * i + 1) + "\n";
  raw += "30000\t2\n";
  const started = Date.now();
  const f = parse("oslots", "@edge\n\n" + raw);
  assert.ok(f.data.get(30000).startsWith("1-3,5,7"));
  assert.ok(Date.now() - started < 5000);
});
test("an unreadable feature does not abort the comparison", async () => {
  const x = sections(),
    y = { ...sections(), text: "@node\n\n0\tbroken\n" };
  const r = await compare(src(x), src(y));
  assert.equal(r.features[0].status, "error");
  assert.match(r.features[0].error, /^Target · text\.tf, line 3/);
  assert.equal(r.features.length, 6);
  assert.equal(r.passages.tokens, null);
  assert.equal(r.passages.error, undefined);
});
test("an unreadable structural feature disables passage results", async () => {
  const y = { ...sections(), otype: "broken" };
  const r = await compare(src(sections()), src(y));
  assert.match(r.passages.error, /otype/);
  assert.equal(r.nodesAvailable, false);
});
test("repository input accepts common URL forms", async () => {
  const { github } = require("../docs/sources.js");
  const original = globalThis.fetch,
    seen = [];
  globalThis.fetch = async (url) => (seen.push(url), { ok: false, status: 404 });
  try {
    for (const repo of ["https://github.com/a/b.git", "github.com/a/b/", "a/b"])
      await assert.rejects(github(repo, "main", "tf"), /GitHub 404/);
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(new Set(seen), new Set(["https://api.github.com/repos/a/b/commits/main"]));
});
