"use strict";
const Sources = (() => {
  const decode = (b) => new TextDecoder("utf-8", { fatal: true }).decode(b);
  const limit = 128 * 1024 * 1024;
  function check(size) {
    if (size > limit) throw Error("Feature exceeds 128 MiB");
  }
  async function bytes(stream, size = limit) {
    const reader = stream.getReader(),
      out = [];
    let n = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.length;
        if (n > size) throw Error("Feature exceeds its size limit");
        out.push(value);
      }
    } finally {
      reader.cancel().catch(() => {});
    }
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, c) => {
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  function crc(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // Read the directory once. Decompress only the feature currently being compared.
  async function unzip(file) {
    const view = async (s, e) => new DataView(await file.slice(s, e).arrayBuffer());
    const end = await view(Math.max(0, file.size - 65557), file.size);
    let p = end.byteLength - 22;
    while (
      p >= 0 &&
      (end.getUint32(p, true) !== 0x06054b50 || p + 22 + end.getUint16(p + 20, true) !== end.byteLength)
    )
      p--;
    if (p < 0) throw Error("Invalid ZIP directory");
    const count = end.getUint16(p + 10, true),
      length = end.getUint32(p + 12, true),
      offset = end.getUint32(p + 16, true);
    if (count === 65535 || length > 32 * 1024 * 1024 || end.getUint32(p + 4, true))
      throw Error("Use a smaller, single-volume ZIP or select a folder");
    const dir = await view(offset, offset + length),
      entries = [];
    p = 0;
    for (let i = 0; i < count; i++) {
      const u = (n) => dir.getUint16(p + n, true),
        l = (n) => dir.getUint32(p + n, true);
      if (l(0) !== 0x02014b50) throw Error("Invalid ZIP entry");
      const method = u(10),
        hash = l(16),
        packed = l(20),
        size = l(24),
        pos = l(42),
        locked = u(8) & 1;
      const path = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, u(28)));
      p += 46 + u(28) + u(30) + u(32);
      entries.push({
        path,
        read: async () => {
          check(size);
          if (locked || ![0, 8].includes(method)) throw Error("Use a plain stored or deflated ZIP");
          const h = await view(pos, pos + 30);
          if (h.getUint32(0, true) !== 0x04034b50) throw Error("Invalid local ZIP header");
          const start = pos + 30 + h.getUint16(26, true) + h.getUint16(28, true);
          let stream = file.slice(start, start + packed).stream();
          if (method === 8) stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
          const b = await bytes(stream, size);
          if (b.length !== size || crc(b) !== hash)
            throw Error("ZIP integrity check failed for " + path);
          return decode(b);
        },
      });
    }
    return entries;
  }
  function group(entries) {
    const folders = new Map();
    for (const { path, read } of entries) {
      if (!path.endsWith(".tf") || /(^|\/)(__MACOSX|\.[^/]*)(\/|$)/.test(path)) continue;
      const i = path.lastIndexOf("/"),
        dir = path.slice(0, i + 1),
        name = path.slice(i + 1, -3);
      if (!folders.has(dir)) folders.set(dir, new Map());
      const files = folders.get(dir);
      if (files.has(name)) throw Error("Duplicate feature " + path);
      files.set(name, read);
    }
    if (!folders.size) throw Error("No .tf files found. Select a Text-Fabric build.");
    return folders;
  }
  async function local(files) {
    return group(
      files.length === 1 && /\.zip$/i.test(files[0].name)
        ? await unzip(files[0])
        : files.map((f) => ({
            path: f.webkitRelativePath || f.name,
            read: async () => {
              check(f.size);
              return decode(await f.arrayBuffer());
            },
          })),
    );
  }
  async function github(repo, ref, path, signal) {
    repo = repo
      .trim()
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/\/$/, "");
    path = path.trim().replace(/^\/+|\/+$/g, "");
    if (
      !/^[\w-]+\/[\w.-]+$/.test(repo) ||
      repo.split("/").some((s) => /^\.+$/.test(s)) ||
      !ref.trim() ||
      path.split("/").some((s) => /^\.+$/.test(s))
    )
      throw Error("Check repository, revision and directory");
    async function get(url) {
      const r = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok)
        throw Error(
          "GitHub " +
            r.status +
            " · " +
            ([403, 429].includes(r.status)
              ? "Check API limits or repository access."
              : "Check the public repository, revision and path."),
        );
      return r;
    }
    const base = "https://api.github.com/repos/" + repo;
    const { sha } = await (await get(base + "/commits/" + encodeURIComponent(ref.trim()))).json();
    const urlPath = (p) => p.split("/").map(encodeURIComponent).join("/");
    const list = await (await get(base + "/contents/" + urlPath(path) + "?ref=" + sha)).json();
    if (!Array.isArray(list) || list.length >= 1000)
      throw Error("Select one directory with fewer than 1,000 entries or use a local ZIP.");
    const items = list
      .filter((f) => f.type === "file" && f.name.endsWith(".tf"))
      .map((f) => ({ name: f.name, path: f.path, size: f.size }));
    if (!items.length)
      throw Error("No .tf files directly in this directory. Include the version folder.");
    return { repo, sha, path, items, ref: ref.trim() };
  }
  async function open(s) {
    if (s.demo) return new Map(Object.entries(example(s.demo === 2)).map(([k, v]) => [k, () => v]));
    if (s.repo)
      return new Map(
        s.items.map((f) => [
          f.name.slice(0, -3),
          async () => {
            check(f.size);
            const url =
              "https://raw.githubusercontent.com/" +
              s.repo +
              "/" +
              s.sha +
              "/" +
              f.path.split("/").map(encodeURIComponent).join("/");
            const r = await fetch(url, {
              credentials: "omit",
              referrerPolicy: "no-referrer",
              signal: AbortSignal.timeout(90000),
            });
            if (!r.ok) throw Error(f.name + " · GitHub " + r.status);
            const b = await bytes(r.body);
            if (b.length !== f.size)
              throw Error("Unexpected file size for " + f.name + " · check Git LFS");
            return decode(b);
          },
        ]),
      );
    return (await local(s.files)).get(s.dir);
  }
  function example(newer) {
    const node = (s, t = "str", info = "") => "@node\n@valueType=" + t + "\n" + info + "\n" + s + "\n";
    const edge = (s, v = false) =>
      "@edge\n@valueType=str\n" + (v ? "@edgeValues\n" : "") + "\n" + s + "\n";
    return {
      otext:
        "@config\n@sectionTypes=book,chapter,verse\n@sectionFeatures=book,chapter,verse\n@fmt:text-orig-full={text}{after}\n\n",
      otype: node("1-24\tword\n25\tbook\n26-27\tchapter\n28-33\tverse"),
      oslots: edge("25\t1-24\n1-12\n13-24\n1-4\n5-8\n9-12\n13-16\n17-20\n21-24"),
      book: node("25\tJohn"),
      chapter: node("26\t1\n2", "int"),
      verse: node("28\t1\n2\n" + (newer ? "4" : "3") + "\n1\n2\n" + (newer ? "5" : "3"), "int"),
      lemma: node(
        "ἐν\nἀρχή\nεἰμί\nὁ\n" +
          (newer ? "λόγος\nπρός\nθεός\nοὗτος" : "λόγου\nπρὸς\nθεοῦ\nτοῦτο") +
          "\nγίνομαι\nδιά\nαὐτός\nπᾶς",
      ),
      text: node("Ἐν\nἀρχῇ\nἦν\nὁ\nλόγος\nπρὸς\nθεόν\nοὗτος\nἐγένετο\nδι’\nαὐτοῦ\nπάντα"),
      after: node("1-24\t "),
      pos: node(
        "prep\nnoun\nverb\nart\nnoun\nprep\nnoun\n" +
          (newer ? "pron" : "art") +
          "\nverb\nprep\npron\nadj",
      ),
      dependency: edge(
        "1\t2\tcase\n2\t3\tobl\n4\t5\tdet\n5\t3\t" +
          (newer ? "nsubj" : "obj") +
          "\n6\t7\tcase\n7\t3\t" +
          (newer ? "obl" : "obj"),
        true,
      ),
      case: node("2\tdat\n4-5\tnom\n7\tacc\n8\tnom\n11\tgen"),
      tense: node(
        "3\timperfect\n9\taorist",
        "str",
        "@description=" + (newer ? "Verbal tense" : "Tense") + "\n",
      ),
      ...(newer
        ? { gloss: node("in\nbeginning\nbe\nthe\nword"), voice: node("3\tactive\n9\tmiddle") }
        : { legacy_id: node("1\n2\n3\n4", "int") }),
    };
  }
  return { local, github, open, example };
})();
if (typeof module !== "undefined") module.exports = Sources;
