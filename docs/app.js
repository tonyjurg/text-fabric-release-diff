"use strict";
const $ = (id) => document.getElementById(id);
const all = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const fmt = (n) => (n == null ? "—" : n.toLocaleString("en-US"));
const paths = {
  guide: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  github:
    "M9 22v-4c-4 .9-4-2-6-2m12 6v-4c0-1-.3-1.6-.9-2.1 3-.3 6.2-1.5 6.2-6.5 0-1.4-.5-2.5-1.4-3.4.3-1 .4-2.3-.1-3.6 0 0-1.1-.4-3.7 1.4a13 13 0 0 0-6.3 0C6.2 2 5.1 2.4 5.1 2.4 4.6 3.7 4.7 5 5 6a5 5 0 0 0-1.4 3.4c0 5 3.2 6.2 6.2 6.5-.6.5-.8 1.1-.8 2.1",
  external: "M13 4h7v7m0-7L10 14m0-9H4v15h15v-6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  down: "M6 9l6 6 6-6",
  flask: "M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5",
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5",
  folder: "M2 5h8l2 3h10v12H2z",
  db: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  modified: "M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4",
  added: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M8 12h8m-4-4v8",
  removed: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M8 12h8",
  node: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10",
  edge: "M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 8v4h14v4",
  config: "M5 4v16M12 4v16M19 4v16M2 8h6m1 8h6m1-8h6",
  unchanged: "M4 12l5 5L20 6",
  metadata: "M12 10v8M12 6v.3",
  error: "M12 3 2 21h20zM12 9v6m0 3v.3",
};
paths.passages = paths.guide;
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
all("[data-icon]").forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
let builds = [null, null],
  worker,
  run = 0,
  report,
  tab,
  page,
  visible = [],
  selected,
  folders,
  files,
  request,
  loading = false;
const labels = {
  error: "Unreadable",
  modified: "Modified",
  added: "Added",
  removed: "Removed",
  metadata: "Metadata",
  unchanged: "Unchanged",
};
const badge = (s) => '<span class="badge ' + s + '">' + icon(s) + labels[s] + "</span>";
function describe(s) {
  if (s.repo) return s.title + " · " + s.repo + " @ " + s.sha + " / " + s.path;
  return s.title + (s.dir ? " / " + s.dir : "");
}
function source(s, i) {
  const side = i ? "Target" : "Baseline";
  const sub = s
    ? (s.snapshot ? "ETCBC/bhsa · " + s.path : s.repo ? s.sha.slice(0, 8) : s.dir || "Local files") +
      "  ·  " +
      s.count +
      " features"
    : "Folder, ZIP, .tf files or GitHub";
  const el = $(i ? "right" : "left");
  el.title = s ? describe(s) : "Select " + side.toLowerCase();
  el.innerHTML =
    '<span class="icon">' +
    icon(s?.repo ? "github" : s ? "db" : "plus") +
    '</span><span class="info"><small>' +
    side +
    "</small><strong>" +
    esc(s ? s.title : "Select build") +
    '</strong><span class="meta">' +
    esc(sub) +
    "</span></span>" +
    icon("down");
}
function stop() {
  run++;
  worker?.terminate();
  worker = null;
  report = null;
  $("results").hidden = true;
  $("progress").hidden = true;
  $("sample").hidden = true;
}
function message(text, retry = false) {
  const el = $("progress");
  el.hidden = false;
  el.textContent = text;
  if (retry || (builds.every(Boolean) && location.protocol !== "file:")) {
    const b = document.createElement("button");
    b.textContent = retry ? "Retry" : "Cancel";
    b.onclick = retry
      ? refresh
      : () => {
          stop();
          message("Comparison canceled.", true);
        };
    el.append(b);
  }
}
async function refresh() {
  stop();
  builds.forEach(source);
  $("swap").disabled = !builds.some(Boolean);
  $("swap").title = "Swap builds";
  $("saved").hidden = !builds.every((s) => s?.snapshot);
  if (!builds.every(Boolean)) {
    message(
      "Select " +
        (!builds[0] && !builds[1] ? "two builds" : !builds[0] ? "a baseline" : "a target") +
        " to compare.",
    );
    return;
  }
  if (builds.every((b) => b.snapshot)) {
    report = structuredClone(bhsaReport);
    $("swap").disabled = true;
    $("swap").title = "Recompute the saved report to swap the live builds";
    $("results").hidden = false;
    summary();
    showTab("tokens");
    return;
  }
  const id = run;
  message("Reading builds…");
  const update = ({ name, i, total, report: r, error }) => {
    if (id !== run) return;
    if (r || error) {
      worker?.terminate();
      worker = null;
    }
    if (error) {
      message("Comparison stopped · " + error, true);
      return;
    }
    if (r) {
      report = {
        formatVersion: 2,
        created: new Date().toISOString(),
        builds: builds.map(describe),
        ...r,
      };
      if (
        builds.every(
          (b, i) =>
            b.repo === "ETCBC/bhsa" &&
            b.path === "tf/" + [2017, 2021][i] &&
            b.sha === bhsaReport.revision,
        )
      ) {
        report.attribution = bhsaReport.attribution;
        report.revision = bhsaReport.revision;
      }
      $("progress").hidden = true;
      $("results").hidden = false;
      summary();
      showTab("features");
      return;
    }
    message("Comparing " + name + ".tf · " + (i + 1) + " of " + total);
  };
  if (location.protocol !== "file:" && window.Worker) {
    worker = new Worker("worker.js");
    worker.onmessage = (e) => update(e.data);
    worker.onerror = (e) =>
      update({ error: e.message || "Worker unavailable. Check your browser and retry." });
    worker.postMessage(builds);
  } else {
    try {
      const data = await TF.compare(
        await Sources.open(builds[0]),
        await Sources.open(builds[1]),
        (name, i, total) => update({ name, i, total }),
      );
      update({ report: data });
    } catch (e) {
      update({ error: e.message });
    }
  }
}
$("reset").onclick = () => {
  builds = [null, null];
  refresh();
  pick(0);
};
$("swap").onclick = () => {
  builds.reverse();
  refresh();
};
$("guide").onclick = () => $("help").showModal();
all(".close").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("left").onclick = () => pick(0);
$("right").onclick = () => pick(1);
function pick(i) {
  selected = i;
  folders = null;
  files = null;
  $("label").value = "";
  $("pickTitle").textContent = "Select " + (i ? "target" : "baseline") + " build";
  $("versions").hidden = true;
  const prev = builds[i] ?? builds[1 - i];
  $("repo").value = prev?.repo || "";
  $("path").value = prev?.path || "";
  $("ref").value = prev?.ref || "main";
  input(prev?.repo ? "github" : "local");
  $("picker").showModal();
}
function input(mode) {
  request?.abort();
  request = null;
  loading = false;
  $("pickMessage").textContent = "";
  all("[data-input]").forEach((b) => {
    const on = mode === b.dataset.input;
    b.classList.toggle("active", on);
    $(b.dataset.input).hidden = !on;
  });
  $("use").disabled = mode === "local" && !folders;
}
all("[data-input]").forEach((b) => (b.onclick = () => input(b.dataset.input)));
$("picker").onclose = () => {
  request?.abort();
  request = null;
  files = null;
  folders = null;
};
$("choose").onclick = () => $("file").click();
$("directory").onclick = () => $("folder").click();
for (const id of ["file", "folder"])
  $(id).onchange = (e) => {
    if (e.target.files.length) loadFiles([...e.target.files]);
    e.target.value = "";
  };
$("drop").ondragover = (e) => {
  e.preventDefault();
  $("drop").classList.add("drag");
};
$("drop").ondragleave = () => $("drop").classList.remove("drag");
$("drop").ondrop = (e) => {
  e.preventDefault();
  $("drop").classList.remove("drag");
  loadFiles([...e.dataTransfer.files]);
};
async function loadFiles(list) {
  files = list;
  folders = null;
  $("use").disabled = true;
  $("versions").hidden = true;
  $("pickMessage").textContent = "";
  try {
    if (list.length > 1 && list.some((f) => /\.zip$/i.test(f.name)))
      throw Error("Choose a single ZIP per build.");
    const dirs = await Sources.local(list);
    if (files !== list) return;
    folders = dirs;
    $("version").replaceChildren(
      ...[...dirs].map(([d, m]) => new Option((d || list[0].name) + " · " + m.size + " features", d)),
    );
    $("versions").hidden = false;
    $("use").disabled = false;
  } catch (e) {
    if (files === list) $("pickMessage").textContent = e.message;
  }
}
$("use").onclick = async () => {
  if (loading) return;
  loading = true;
  $("use").disabled = true;
  const ctl = (request = new AbortController());
  try {
    let s;
    if (!$("github").hidden) {
      $("pickMessage").textContent = "Reading GitHub directory…";
      const repo = await Sources.github($("repo").value, $("ref").value, $("path").value, ctl.signal);
      s = { ...repo, count: repo.items.length, title: repo.repo + " · " + (repo.path || repo.ref) };
    } else {
      const dir = $("version").value;
      const title = files.length === 1 ? files[0].name : dir ? dir.split("/").at(-2) : "Local selection";
      s = { dir, files, title, count: folders.get(dir).size };
    }
    if (ctl !== request) return;
    if (builds[1 - selected]?.snapshot) builds[1 - selected] = null;
    if ($("label").value.trim()) s.title = $("label").value.trim();
    builds[selected] = s;
    $("picker").close();
    refresh();
  } catch (e) {
    if (ctl === request) $("pickMessage").textContent = e.message;
  } finally {
    if (ctl === request) {
      loading = false;
      $("use").disabled = false;
    }
  }
};
function counts() {
  return Object.fromEntries(
    Object.keys(labels).map((k) => [k, report.features.filter((f) => f.status === k).length]),
  );
}
function summary() {
  if (report.attribution) {
    $("sample").hidden = false;
    $("origin").textContent = builds[0].snapshot
      ? "Saved report · " + report.created.slice(0, 10)
      : "Computed in this browser";
    $("rerun").hidden = !builds[0].snapshot;
  }
  const { features, passages: p } = report,
    c = counts();
  document.querySelector("[data-format=refs]").disabled = !!p.error;
  const tokens = p.tokens;
  $("showTokens").hidden = !tokens;
  $("showTokens").textContent = tokens ? fmt(tokens.rows.length) + " token sequences changed" : "";
  $("showTokens").onclick = () => showTab("tokens");
  document.querySelector("[data-format=tokens]").disabled = !tokens;
  document.querySelector("[data-tab=tokens]").hidden = !tokens;
  const added = p.rows.filter((r) => r.status === "added").length;
  const changed = features.filter((f) => f.status === "modified").reduce((s, f) => s + f.changes, 0);
  const items = [
    ["modified", "Modified features", c.modified, fmt(changed) + " assignments"],
    [
      "added",
      "Added features",
      c.added,
      fmt(features.filter((f) => f.status !== "removed").length) + " in target",
    ],
    [
      "removed",
      "Removed features",
      c.removed,
      fmt(features.filter((f) => f.status !== "added").length) + " in baseline",
    ],
    [
      "passages",
      "Reference changes",
      p.error ? null : p.rows.length,
      p.error
        ? "Unavailable"
        : "+" + fmt(added) + " added · −" + fmt(p.rows.length - added) + " removed",
    ],
  ];
  $("stats").innerHTML = items
    .map(
      ([k, label, n, hint]) =>
        '<button class="stat" data-stat="' +
        k +
        '"><span class="statTop"><span class="' +
        k +
        '">' +
        icon(k) +
        "</span>" +
        label +
        "</span><strong>" +
        fmt(n) +
        "</strong><small>" +
        hint +
        "</small></button>",
    )
    .join("");
  all("[data-stat]").forEach(
    (b) =>
      (b.onclick = () =>
        b.dataset.stat === "passages" ? showTab("passages") : showTab("features", b.dataset.stat)),
  );
  const warnings = [];
  if (c.error)
    warnings.push(
      "Incomplete comparison: " +
        fmt(c.error) +
        " feature(s) could not be read. Expand the Unreadable rows for details.",
    );
  if (p.duplicates?.some((list) => list.length))
    warnings.push("Repeated section labels count once. See Passages for node IDs.");
  if (p.error) warnings.push("Passage comparison unavailable. " + p.error + ".");
  if (features.some((f) => ["otype", "oslots"].includes(f.name) && f.changes))
    warnings.push(
      "Graph structure changed. Renumbering can inflate ID-based counts." +
        (tokens ? " Use Token changes to compare by passage." : ""),
    );
  $("warning").hidden = !warnings.length;
  $("warning").textContent = warnings.join(" ");
  all("[data-tab]").forEach((b, i) => {
    b.textContent = ["Features", "Passages", "Node types", "Token changes"][i];
    const sp = document.createElement("span");
    sp.textContent = fmt(
      [
        features.length,
        p.error ? null : p.rows.length,
        report.nodesAvailable ? report.nodes.length : null,
        tokens?.rows.length,
      ][i],
    );
    b.append(sp);
  });
}
function showTab(t, filter = "") {
  tab = t;
  page = 0;
  $("query").value = "";
  $("query").placeholder =
    "Search " +
    { features: "features", passages: "passages", nodes: "node types", tokens: "passages" }[tab] +
    "…";
  all("[data-tab]").forEach((b) => {
    const on = b.dataset.tab === t;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $("kind").hidden = t !== "features";
  $("filter").hidden = t === "tokens";
  $("kind").value = "";
  const keys =
    t === "passages"
      ? ["removed", "added"]
      : t === "nodes"
        ? ["modified", "added", "removed", "unchanged"]
        : Object.keys(labels);
  $("filter").replaceChildren(
    new Option("All statuses", ""),
    ...keys.map((k) => new Option(labels[k], k)),
  );
  $("filter").value = filter;
  render();
}
all("[data-tab]").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
for (const id of ["filter", "query", "kind"])
  $(id).oninput = () => {
    page = 0;
    render();
  };
const reference = (r) => r.labels[0] + (r.labels.length > 1 ? " " + r.labels.slice(1).join(":") : "");
const ids = (r) => [r, ...(r.repeats || [])].map((v) => v.id).join(", ");
const spans = (r) => [r, ...(r.repeats || [])].map((v) => v.slots || "—").join(" / ");
const num = (n) => '<td class="num">' + fmt(n) + "</td>";
const cell = (v) => "<td>" + esc(v) + "</td>";
function render() {
  const p = report.passages,
    ft = tab === "features",
    pt = tab === "passages",
    tt = tab === "tokens";
  const q = $("query").value.trim().toLowerCase(),
    k = $("kind").value,
    f = $("filter").value;
  const data = tt
    ? p.tokens.rows
    : ft
      ? report.features
      : pt
        ? p.rows
        : !report.nodesAvailable
          ? []
          : report.nodes.map((n) => ({
              ...n,
              status: !n.before
                ? "added"
                : !n.after
                  ? "removed"
                  : n.before === n.after
                    ? "unchanged"
                    : "modified",
            }));
  $("note").textContent = tt
    ? fmt(p.tokens.compared) +
      " shared references compared on " +
      p.tokens.feature +
      " · " +
      fmt(p.tokens.skipped) +
      " skipped. First differing token and changed spans shown, up to 8 values per side."
    : pt
      ? p.error ||
        fmt(p.before) +
          " → " +
          fmt(p.after) +
          " references · " +
          p.schemas[0].types.join(" / ") +
          " · Renamed labels appear as removed and added."
      : !ft && !report.nodesAvailable
        ? "Both builds need otype.tf to compare node counts."
        : "";
  if (pt && p.duplicates?.some((list) => list.length)) {
    const info = document.createElement("details"),
      head = document.createElement("summary");
    head.textContent =
      "Repeated labels · " +
      p.duplicates[0].length +
      " in baseline, " +
      p.duplicates[1].length +
      " in target. Each counts once.";
    info.append(head);
    const pre = document.createElement("pre");
    pre.textContent = p.duplicates
      .flatMap((list, i) =>
        list.map((r) => (i ? "Target" : "Baseline") + " · " + reference(r) + " · nodes " + ids(r)),
      )
      .join("\n");
    info.append(pre);
    $("note").append(info);
  }
  visible = data.filter(
    (r) =>
      (!f || r.status === f) &&
      (!k || r.kind.includes(k)) &&
      (pt || tt ? reference(r) : r.name).toLowerCase().includes(q),
  );
  const start = page * 20,
    chunk = visible.slice(start, start + 20);
  const headings = tt
    ? ["Reference", "First difference", "Baseline span", "Target span", "Token counts"]
    : ft
      ? ["Feature", "Type", "Baseline", "Target", "Changes", "Status"]
      : pt
        ? ["Passage reference", "Build", "Section ID", "Slots", "Status"]
        : ["Node type", "Baseline", "Target", "Net change", "Status"];
  const head = headings
    .map(
      (h, i) =>
        '<th class="' +
        (!tt && (ft ? i >= 2 && i <= 4 : !pt && i > 0 && i < 4) ? "num" : "") +
        '">' +
        h +
        "</th>",
    )
    .join("");
  const body = chunk
    .map((r, i) => {
      if (tt) {
        const span = (xs) =>
          '<td class="tokenspan"><bdi>' +
          esc(xs.length ? xs.map((v) => (v === "" ? '""' : v)).join(" · ") : "—") +
          "</bdi></td>";
        return (
          "<tr>" +
          cell(reference(r)) +
          cell(r.position) +
          span(r.before) +
          span(r.after) +
          cell(r.beforeCount + " → " + r.afterCount) +
          "</tr>"
        );
      }
      const end = "<td>" + badge(r.status) + "</td></tr>";
      if (pt)
        return (
          "<tr>" +
          cell(reference(r)) +
          cell(r.status === "added" ? "Target" : "Baseline") +
          cell(ids(r)) +
          cell(spans(r)) +
          end
        );
      if (!ft)
        return "<tr>" + cell(r.name) + num(r.before) + num(r.after) + num(r.after - r.before) + end;
      return (
        '<tr data-row="' +
        (start + i) +
        '"><td><button class="file" aria-expanded="false">' +
        icon("right") +
        esc(r.name) +
        '</button></td><td class="type">' +
        icon(r.kind.split(" ")[0]) +
        esc(r.kind) +
        "</td>" +
        num(r.status === "added" ? null : r.before) +
        num(r.status === "removed" ? null : r.after) +
        num(r.changes) +
        end
      );
    })
    .join("");
  $("rows").innerHTML = body
    ? '<div class="scroller"><table class="' +
      tab +
      '"><thead><tr>' +
      head +
      "</tr></thead><tbody>" +
      body +
      "</tbody></table></div>"
    : '<div class="empty">' +
      (q || f || k
        ? "No matches for these filters."
        : pt && !p.error
          ? "No references added or removed."
          : tt
            ? "No differences among the compared sequences."
            : "No rows available.") +
      "</div>";
  $("pager").innerHTML =
    "<span>" +
    fmt(chunk.length ? start + 1 : 0) +
    "–" +
    fmt(start + chunk.length) +
    " of " +
    fmt(visible.length) +
    '</span><div class="pages"><button aria-label="Previous page" id="prev" ' +
    (!page ? "disabled" : "") +
    ">" +
    icon("left") +
    '</button><button aria-label="Next page" id="next" ' +
    (start + 20 >= visible.length ? "disabled" : "") +
    ">" +
    icon("right") +
    "</button></div>";
  $("prev").onclick = () => {
    page--;
    render();
  };
  $("next").onclick = () => {
    page++;
    render();
  };
}
const val = (v) => (v === undefined ? "—" : JSON.stringify(v));
$("rows").onclick = (e) => {
  const tr = e.target.closest("tr[data-row]");
  if (!tr) return;
  const open = tr.classList.toggle("open");
  tr.querySelector("button").setAttribute("aria-expanded", String(open));
  if (!open) {
    tr.nextElementSibling.remove();
    return;
  }
  const f = visible[+tr.dataset.row];
  if (f.error) {
    tr.insertAdjacentHTML(
      "afterend",
      '<tr class="detail"><td colspan="6"><b>' +
        esc(f.name) +
        ".tf was not compared</b><p>" +
        esc(f.error) +
        "</p></td></tr>",
    );
    return;
  }
  let html =
    "<b>" +
    esc(f.name) +
    ".tf</b><p>" +
    fmt(f.before) +
    " → " +
    fmt(f.after) +
    " " +
    f.unit +
    " · " +
    fmt(f.added) +
    " added, " +
    fmt(f.removed) +
    " removed, " +
    fmt(f.modified) +
    " modified</p>";
  function pairs(title, rows) {
    if (!rows.length) return;
    html += '<div class="pair"><b>' + title + "</b><b>Baseline</b><b>Target</b></div>";
    for (const r of rows)
      html +=
        '<div class="pair"><code>' +
        esc(r.id ?? "@" + r.key) +
        "</code><code>" +
        esc(val(r.before)) +
        "</code><code>" +
        esc(val(r.after)) +
        "</code></div>";
  }
  pairs(f.unit === "edges" ? "Edge" : "Node ID", f.examples);
  if (f.changes > f.examples.length) html += "<p>Showing the first 12 changed assignments.</p>";
  pairs("Metadata", f.metadata);
  if (f.sha256.baseline || f.sha256.target)
    html +=
      "<details><summary>SHA-256 fingerprints</summary><pre>Baseline · " +
      (f.sha256.baseline || "—") +
      "<br>Target · " +
      (f.sha256.target || "—") +
      "</pre></details>";
  tr.insertAdjacentHTML("afterend", '<tr class="detail"><td colspan="6">' + html + "</td></tr>");
};
function markdown() {
  const { features, passages: p, nodes, nodesAvailable, builds, created } = report;
  const safe = (s) =>
    String(s)
      .replace(/[\\`*_{}[\]()#+.!|~<>\-]/g, "\\$&")
      .replace(/[\r\n]/g, " ");
  const row = (xs) => "| " + xs.map(safe).join(" | ") + " |";
  const lines = [
    "# Text-Fabric release diff",
    "",
    created,
    "",
    ...(report.attribution ? [report.attribution, ""] : []),
    "- Baseline — " + safe(builds[0]),
    "- Target — " + safe(builds[1]),
    "",
    Object.entries(counts())
      .map(([k, n]) => n + " " + k)
      .join(" · "),
    "",
    "Assignments are matched by node ID or ordered edge pair. Renumbering can inflate differences. Each oslots value counts one complete slot set per source node.",
    "",
    ...(p.tokens
      ? [
          fmt(p.tokens.rows.length) +
            " changed token sequences in " +
            fmt(p.tokens.compared) +
            " shared references (" +
            safe(p.tokens.feature) +
            "). " +
            fmt(p.tokens.skipped) +
            " skipped.",
          "",
        ]
      : []),
    "## Features",
    "",
    "| Feature | Type | Status | Baseline | Target | Added | Removed | Modified | Metadata keys changed |",
    "|---|---|---|---:|---:|---:|---:|---:|---|",
  ];
  for (const f of features)
    lines.push(
      row([
        f.name,
        f.kind,
        f.status,
        f.before,
        f.after,
        f.added,
        f.removed,
        f.modified,
        f.metadata.map((m) => m.key).join(", "),
      ]),
    );
  const errors = features.filter((f) => f.error);
  if (errors.length) {
    lines.push("", "## Unreadable features (not compared)", "");
    for (const f of errors) lines.push("- " + safe(f.name) + " · " + safe(f.error));
  }
  lines.push("", "## Passage references", "");
  if (p.error) lines.push("Unavailable — " + safe(p.error));
  else {
    lines.push(
      p.before +
        " → " +
        p.after +
        " references. " +
        p.rows.length +
        " changes. A relabeling can appear as both a removal and an addition.",
      "",
    );
    for (const r of p.rows)
      lines.push("- " + labels[r.status] + " · " + safe(reference(r)) + " (nodes " + ids(r) + ")");
    if (p.duplicates.some((list) => list.length)) {
      lines.push("", "Repeated labels count once.", "");
      p.duplicates.forEach((list, i) =>
        list.forEach((r) =>
          lines.push(
            "- " + (i ? "Target" : "Baseline") + " · " + safe(reference(r)) + " · nodes " + ids(r),
          ),
        ),
      );
    }
  }
  if (p.tokens) {
    const t = p.tokens;
    lines.push(
      "",
      "## Tokens by passage",
      "",
      safe(t.feature) +
        " · " +
        fmt(t.compared) +
        " compared, " +
        fmt(t.skipped) +
        " skipped, " +
        fmt(t.rows.length) +
        " changed. Excerpts show up to eight values from the changed span.",
      "",
      "| Reference | Position | Before | After | Counts |",
      "|---|---:|---|---|---|",
    );
    for (const r of t.rows)
      lines.push(
        row([
          reference(r),
          r.position,
          r.before.join(" · ") || "—",
          r.after.join(" · ") || "—",
          r.beforeCount + " → " + r.afterCount,
        ]),
      );
  }
  lines.push("", "## Node types", "");
  if (nodesAvailable)
    for (const n of nodes) lines.push("- " + safe(n.name) + " · " + n.before + " → " + n.after);
  else lines.push("Unavailable");
  lines.push(
    "",
    "## Changed assignments",
    "",
    "Up to 12 examples per feature. Long values are shortened.",
    "",
  );
  for (const f of features)
    if (f.examples.length) {
      lines.push("### " + safe(f.name), "");
      for (const r of f.examples)
        lines.push("- " + safe(r.id) + " · " + safe(val(r.before)) + " → " + safe(val(r.after)));
      lines.push("");
    }
  return lines.join("\n");
}
function csv(rows) {
  const quote = (v) => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[\s]*[=+@\-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
}
function download(format) {
  let body,
    ext = format;
  if (format === "md") body = markdown();
  if (format === "json") body = JSON.stringify(report, null, 2);
  if (format === "csv")
    body = csv([
      [
        "feature",
        "type",
        "status",
        "unit",
        "baseline",
        "target",
        "added",
        "removed",
        "modified",
        "metadata_keys",
        "error",
      ],
      ...report.features.map((f) => [
        f.name,
        f.kind,
        f.status,
        f.unit,
        f.before,
        f.after,
        f.added,
        f.removed,
        f.modified,
        f.metadata.map((m) => m.key).join("|"),
        f.error,
      ]),
    ]);
  if (format === "tokens") {
    ext = "csv";
    const t = report.passages.tokens;
    body = csv([
      [
        "reference",
        "feature",
        "baseline_id",
        "target_id",
        "first_position",
        "baseline_count",
        "target_count",
        "before_excerpt",
        "after_excerpt",
      ],
      ...t.rows.map((r) => [
        reference(r),
        t.feature,
        r.baselineId,
        r.targetId,
        r.position,
        r.beforeCount,
        r.afterCount,
        JSON.stringify(r.before),
        JSON.stringify(r.after),
      ]),
    ]);
  }
  if (format === "refs") {
    ext = "csv";
    body = csv([
      ["reference", "status", "section_id", "slots", "labels_json"],
      ...report.passages.rows.map((r) => [
        reference(r),
        r.status,
        ids(r),
        spans(r),
        JSON.stringify(r.labels),
      ]),
    ]);
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([body], {
      type: { md: "text/markdown", json: "application/json", csv: "text/csv" }[ext] + ";charset=utf-8",
    }),
  );
  link.download =
    "tf-diff" + (format === "refs" ? "-passages" : format === "tokens" ? "-tokens" : "") + "." + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function menu(on) {
  $("menu").hidden = !on;
  $("export").setAttribute("aria-expanded", String(on));
}
$("export").onclick = () => menu($("menu").hidden);
document.addEventListener("click", (e) => {
  if (!e.target.closest("#export")) menu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});
all("[data-format]").forEach((b) => (b.onclick = () => download(b.dataset.format)));
function snapshot() {
  builds = [2017, 2021].map((v, i) => ({
    snapshot: true,
    repo: "ETCBC/bhsa",
    title: "BHSA " + v,
    path: "tf/" + v,
    sha: bhsaReport.revision,
    ref: bhsaReport.revision,
    count: bhsaReport.features.filter((f) => f.status !== (i ? "removed" : "added")).length,
  }));
  refresh();
}
$("bhsa").onclick = snapshot;
$("rerun").onclick = async () => {
  stop();
  const id = run;
  const controller = new AbortController();
  message("Reading BHSA directories from GitHub…");
  const button = $("progress").querySelector("button");
  if (button)
    button.onclick = () => {
      controller.abort();
      snapshot();
    };
  try {
    const pair = await Promise.all(
      [2017, 2021].map(async (v) => {
        const info = await Sources.github(
          "ETCBC/bhsa",
          bhsaReport.revision,
          "tf/" + v,
          controller.signal,
        );
        return { ...info, title: "BHSA " + v, count: info.items.length };
      }),
    );
    if (id !== run) return;
    builds = pair;
    refresh();
  } catch (e) {
    if (id !== run) return;
    message(
      "GitHub import failed · " + e.message + " Try a local ZIP or select the BHSA example.",
      true,
    );
    $("progress").querySelector("button").onclick = $("rerun").onclick;
  }
};
snapshot();
