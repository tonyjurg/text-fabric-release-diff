"use strict";
// Classic script so that the same engine runs in a worker, a local file and Node.
const TF = (() => {
  const fail = (msg) => {
    throw Error(msg);
  };
  const order = (a, b) => a.localeCompare(b, "en", { numeric: true });
  const clip = (s) => (typeof s === "string" && s.length > 200 ? s.slice(0, 200) + "…" : s);
  function ranges(spec) {
    const parts = spec
      .split(",")
      .map((p) => {
        if (!/^\d+(-\d+)?$/.test(p)) fail("Invalid node specification " + clip(p));
        const [a, b = a] = p.split("-").map(Number);
        if (Math.min(a, b) < 1 || Math.max(a, b) > 2147483647) fail("Node ID out of range");
        return [Math.min(a, b), Math.max(a, b)];
      })
      .sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const p of parts) {
      const last = out.at(-1);
      if (last && p[0] <= last[1] + 1) last[1] = Math.max(last[1], p[1]);
      else out.push(p);
    }
    return out;
  }
  function encode(rs) {
    return rs.map(([a, b]) => (a === b ? a : a + "-" + b)).join(",");
  }
  function parse(name, raw) {
    const lines = raw
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    if (lines.at(-1) === "") lines.pop();
    let i = 0;
    try {
      const kind = lines[0]?.trimEnd().slice(1),
        meta = Object.create(null),
        data = new Map();
      if (!["@node", "@edge", "@config"].includes(lines[0]?.trimEnd()))
        fail("Expected @node, @edge or @config");
      for (i = 1; i < lines.length && lines[i] !== ""; i++) {
        const m = /^@([^=]+)(?:=(.*))?$/.exec(lines[i]);
        if (!m) fail("Expected metadata or a blank separator");
        meta[m[1]] = m[2] ?? null;
      }
      const edge = kind === "edge",
        valued = edge && "edgeValues" in meta,
        slots = name === "oslots" && edge && !valued;
      const type = meta.valueType ?? "str";
      if (kind !== "config" && !["str", "int"].includes(type)) fail("Unsupported value type " + type);
      let next = 1,
        work = 0;
      const repeated = new Map();
      for (i++; i < lines.length; i++) {
        if (kind === "config") {
          if (lines[i]) fail("Unexpected configuration data");
          continue;
        }
        const f = lines[i].split("\t"),
          width = valued ? 3 : 2;
        if (f.length > width) fail("Too many fields");
        const from = f.length === width ? ranges(f.shift()) : [[next, next]];
        next = from.at(-1)[1] + 1;
        const to = edge ? ranges(f.shift()) : null;
        let v = f[0] ?? "";
        if (edge && !valued) v = slots ? encode(to) : true;
        else if (type === "int") {
          if (v === "") {
            if (!edge) continue;
            v = null;
          } else {
            if (!/^[+-]?\d+$/.test(v.trim())) fail("Invalid integer");
            const n = BigInt(v.trim());
            v = Number.isSafeInteger(Number(n)) ? Number(n) : String(n);
          }
        } else v = v.replace(/\\([tn\\])/g, (_, x) => (x === "t" ? "\t" : x === "n" ? "\n" : "\\"));
        const times = edge && !slots ? to.reduce((s, [a, b]) => s + b - a + 1, 0) : 1;
        for (const [a, b] of from) {
          work += (b - a + 1) * times;
          if (work > 5000000) fail("Feature exceeds 5 million expanded assignments");
          for (let n = a; n <= b; n++) {
            // Collect repeated oslots records and merge them once, after the loop.
            if (slots && data.has(n)) {
              if (!repeated.has(n)) repeated.set(n, [data.get(n)]);
              repeated.get(n).push(v);
            } else if (!edge || slots) data.set(n, v);
            else for (const [l, h] of to) for (let t = l; t <= h; t++) data.set(n + " → " + t, v);
          }
        }
      }
      for (const [n, specs] of repeated) data.set(n, encode(ranges(specs.join(","))));
      return { kind, meta, data, slots, valued, type };
    } catch (e) {
      fail(name + ".tf, line " + (i + 1) + " · " + e.message);
    }
  }
  function diff(name, a, b) {
    const x = a?.data ?? new Map(),
      y = b?.data ?? new Map(),
      am = a?.meta ?? {},
      bm = b?.meta ?? {};
    const metadata = [...new Set([...Object.keys(am), ...Object.keys(bm)])]
      .sort()
      .filter((k) => am[k] !== bm[k])
      .map((k) => ({ key: k, before: am[k], after: bm[k] }));
    const incompatible = !!(
      a &&
      b &&
      (a.kind !== b.kind || a.valued !== b.valued || a.slots !== b.slots)
    );
    const examples = [],
      counts = { added: 0, removed: 0, modified: 0 };
    function record(status, id, before, after) {
      counts[status]++;
      if (examples.length < 12) examples.push({ status, id, before: clip(before), after: clip(after) });
    }
    if (a !== b)
      for (const [id, v] of x) {
        if (incompatible || !y.has(id)) record("removed", id, v, undefined);
        else if (y.get(id) !== v) record("modified", id, v, y.get(id));
      }
    if (a !== b)
      for (const [id, v] of y) if (incompatible || !x.has(id)) record("added", id, undefined, v);
    const changes = counts.added + counts.modified + counts.removed;
    const status = !a
      ? "added"
      : !b
        ? "removed"
        : changes || incompatible
          ? "modified"
          : metadata.length
            ? "metadata"
            : "unchanged";
    return {
      name,
      kind: a && b && a.kind !== b.kind ? a.kind + " → " + b.kind : (a || b).kind,
      unit: (a || b).slots ? "slot sets" : (a || b).kind === "edge" ? "edges" : "nodes",
      status,
      before: x.size,
      after: y.size,
      changes,
      ...counts,
      examples,
      metadata,
    };
  }
  function structure() {
    let types = [],
      features = [],
      levels = [],
      counts = new Map(),
      error = "";
    function capture(name, f) {
      if (!f) return;
      if (name === "otext") {
        const split = (k) =>
          (f.meta[k] || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        types = split("sectionTypes");
        features = split("sectionFeatures");
        if (!types.length || types.length !== features.length)
          error = "Missing or inconsistent section definitions in otext.tf";
      }
      if (name === "otype") {
        levels = types.map(() => new Map());
        for (const [id, type] of f.data) {
          counts.set(type, (counts.get(type) || 0) + 1);
          const j = types.indexOf(type);
          if (j >= 0) levels[j].set(id, { id });
        }
      }
      for (let i = 0; i < levels.length; i++) {
        if (name !== "oslots" && name !== features[i]) continue;
        for (const node of levels[i].values()) {
          if (name === "oslots" && f.slots && f.data.has(node.id))
            node.spans = ranges(f.data.get(node.id));
          if (name === features[i] && f.kind === "node") node.label = f.data.get(node.id);
        }
      }
    }
    function refs() {
      if (error || !levels.length || levels.some((l) => !l.size))
        fail(error || "Missing otext, otype or section nodes");
      const owners = levels.slice(0, -1).map((l) => {
        let expanded = 0;
        const bySlot = new Map();
        for (const n of l.values()) {
          if (!n.spans) fail("Missing oslots for parent " + n.id);
          for (const [a, b] of n.spans) {
            if ((expanded += b - a + 1) > 5000000) fail("Section level too large");
            for (let s = a; s <= b; s++) {
              if (bySlot.has(s)) fail("Overlapping parent sections at slot " + s);
              bySlot.set(s, n);
            }
          }
        }
        return bySlot;
      });
      const result = new Map();
      let visited = 0;
      for (const n of levels.at(-1).values()) {
        const labels = owners
          .map((index) => {
            if (!n.spans) fail("Missing oslots for section " + n.id);
            const p = index.get(n.spans[0][0]);
            if (!p) fail("No parent for section " + n.id);
            for (const [a, b] of n.spans) {
              if ((visited += b - a + 1) > 20000000) fail("Section hierarchy too large");
              for (let s = a; s <= b; s++)
                if (index.get(s) !== p) fail("Ambiguous parent for section " + n.id);
            }
            return p.label;
          })
          .concat(n.label);
        if (labels.some((v) => v == null || v === ""))
          fail("Missing section label for " + n.id + " · check " + features.join(", "));
        const key = JSON.stringify(labels.map(String));
        const slots = n.spans ? encode(n.spans) : null;
        if (result.has(key)) {
          const first = result.get(key);
          (first.repeats ??= []).push({ id: n.id, slots });
        } else result.set(key, { labels, id: n.id, slots });
      }
      return result;
    }
    return { capture, refs, counts, schema: () => ({ types, features }) };
  }
  // Compare ordered values within a shared section, independently of numeric node IDs.
  // Never infer an alignment for duplicated labels or incomplete slot coverage.
  function tokenDelta(x, y, feature, values) {
    if (!feature || !values.every(Boolean)) return null;
    let compared = 0,
      skipped = 0;
    const rows = [];
    function sequence(ref, data) {
      if (!ref.slots || ref.repeats) return null;
      const out = [];
      for (const [a, b] of ranges(ref.slots)) {
        if (b - a + 1 > data.size) return null;
        for (let i = a; i <= b; i++) {
          if (!data.has(i)) return null;
          out.push(data.get(i));
        }
      }
      return out;
    }
    const excerpt = (seq) => (seq.length > 8 ? [...seq.slice(0, 8).map(clip), "…"] : seq.map(clip));
    for (const [key, ref] of x) {
      if (!y.has(key)) continue;
      const other = y.get(key);
      const left = sequence(ref, values[0]),
        right = sequence(other, values[1]);
      if (!left || !right) {
        skipped++;
        continue;
      }
      compared++;
      let start = 0,
        suffix = 0;
      const limit = Math.min(left.length, right.length);
      while (start < limit && left[start] === right[start]) start++;
      if (start === limit && left.length === right.length) continue;
      while (
        suffix < limit - start &&
        left[left.length - suffix - 1] === right[right.length - suffix - 1]
      )
        suffix++;
      rows.push({
        labels: ref.labels,
        baselineId: ref.id,
        targetId: other.id,
        position: start + 1,
        beforeCount: left.length,
        afterCount: right.length,
        before: excerpt(left.slice(start, left.length - suffix)),
        after: excerpt(right.slice(start, right.length - suffix)),
      });
    }
    return { feature, compared, skipped, rows };
  }
  function passages(a, b, feature, values) {
    const schemas = [a.schema(), b.schema()];
    try {
      if (JSON.stringify(schemas[0].types) !== JSON.stringify(schemas[1].types))
        fail("Section hierarchies differ");
      const x = a.refs(),
        y = b.refs(),
        rows = [];
      for (const [k, v] of x) if (!y.has(k)) rows.push({ ...v, status: "removed" });
      for (const [k, v] of y) if (!x.has(k)) rows.push({ ...v, status: "added" });
      const duplicates = [x, y].map((m) => [...m.values()].filter((r) => r.repeats));
      return {
        schemas,
        before: x.size,
        after: y.size,
        rows,
        duplicates,
        tokens: tokenDelta(x, y, feature, values),
      };
    } catch (e) {
      return { schemas, error: e.message, rows: [] };
    }
  }
  function unreadable(name, message) {
    return {
      name,
      kind: "error",
      unit: "",
      status: "error",
      error: message,
      before: null,
      after: null,
      changes: 0,
      added: 0,
      removed: 0,
      modified: 0,
      examples: [],
      metadata: [],
      sha256: {},
    };
  }
  async function compare(left, right, progress = () => {}) {
    const [a, b] = [structure(), structure()],
      features = [];
    const names = [...new Set([...left.keys(), ...right.keys()])];
    const surface = ["g_cons_utf8", "text", "word"].find((name) => left.has(name) && right.has(name));
    const values = [null, null],
      failed = new Set();
    const rank = (n) => (n === "otext" ? 0 : n === "otype" ? 1 : 2);
    names.sort((x, y) => rank(x) - rank(y) || order(x, y));
    for (const name of names) {
      progress(name, features.length, names.length);
      const read = async (src, state, previous, side) => {
        // Compute a content fingerprint even when logical assignments compare equal.
        if (!src.has(name)) return;
        let raw;
        try {
          raw = await src.get(name)();
        } catch (e) {
          throw Error(side + " · " + name + ".tf · " + e.message);
        }
        const digest = globalThis.crypto?.subtle
          ? await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))
          : null;
        const hash = digest
          ? [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join("")
          : null;
        let f;
        try {
          f = hash && previous?.hash === hash ? previous : parse(name, raw);
        } catch (e) {
          throw Error(side + " · " + e.message);
        }
        f.hash = hash;
        state.capture(name, f);
        return f;
      };
      let f, g;
      try {
        f = await read(left, a, undefined, "Baseline");
        g = await read(right, b, f, "Target");
      } catch (e) {
        failed.add(name);
        features.push(unreadable(name, e.message));
        continue;
      }
      if (name === surface && f.kind === "node" && g.kind === "node") {
        values[0] = f.data;
        values[1] = g.data;
      }
      features.push({ ...diff(name, f, g), sha256: { baseline: f?.hash, target: g?.hash } });
    }
    const nodes = [...new Set([...a.counts.keys(), ...b.counts.keys()])]
      .sort(order)
      .map((name) => ({ name, before: a.counts.get(name) ?? 0, after: b.counts.get(name) ?? 0 }));
    const priority = ["error", "modified", "added", "removed", "metadata", "unchanged"];
    features.sort(
      (x, y) =>
        priority.indexOf(x.status) - priority.indexOf(y.status) ||
        y.changes - x.changes ||
        order(x.name, y.name),
    );
    // Passage results built from a partly read structure would be misleading.
    const needed = ["otext", "otype", "oslots", ...a.schema().features, ...b.schema().features];
    const broken = [...new Set(needed)].filter((n) => failed.has(n));
    return {
      features,
      nodes,
      nodesAvailable: !failed.has("otype") && !!a.counts.size && !!b.counts.size,
      passages: broken.length
        ? {
            schemas: [a.schema(), b.schema()],
            error: "Could not read " + broken.join(", "),
            rows: [],
          }
        : passages(a, b, surface, values),
    };
  }
  return { parse, compare, diff, ranges };
})();
if (typeof module !== "undefined") module.exports = TF;
