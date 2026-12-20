# Text-Fabric Release Diff

Compare two Text-Fabric dataset versions in the browser. Inspect features, metadata, edges, node counts, missing references and token sequences by passage. Export the results as Markdown, JSON or CSV.

**[BHSA-2017-2021.html](examples/BHSA-2017-2021.html)** is a standalone copy of the interactive report. On GitHub, select **Download raw file** and open the saved HTML in a browser. You can inspect and export the comparison offline without an account or API key. Recomputing from GitHub requires an internet connection.

## Choose a build

| | Online version | Optional local version |
| --- | --- | --- |
| Files to serve | `docs/` only | `build/local/` on your own computer |
| Comparison | In your browser | In your browser |
| Public GitHub imports | Anonymous | Anonymous |
| Credentials | No prompt, field, account, token or API key | Only optional OpenRouter analysis accepts a key |
| AI integration | Absent from all published assets | Separate extension enabled only on loopback or a local file |
| Setup | Static files, no build step | Run `python scripts/build.py --local` |

**Publish only `docs/`.** Keep the repository root, `local/`, and `build/local/` out of the web deployment. Opening the online version on localhost does not add AI. It has no provider code or credential form. Query parameters cannot turn it on. The online page restricts network connections to GitHub's public API and raw file host. The comparison worker makes anonymous GitHub requests only for a GitHub source. Local files are read on your device.

## Start with a real comparison

The app opens on the **BHSA 2017 → 2021** report. This is a saved browser export. Viewing, filtering and exporting it requires no corpus download. Choose **Recompute from GitHub** to read the two pinned datasets again (approximately 330 MB before transport compression). Use a desktop browser for this operation. Choose **New comparison** for your own data or **Greek test example** for a small synthetic demonstration.

| BHSA measure | 2017 | 2021 | Net change |
| --- | ---: | ---: | ---: |
| Feature files | 116 | 117 | +1 |
| Word nodes | 426,584 | 426,590 | +6 |
| Verse references | 23,213 | 23,213 | 0 |
| Clause nodes | 88,101 | 88,131 | +30 |
| Lexeme nodes | 9,233 | 9,230 | −3 |

The union has 118 names. Among shared features, 114 changed by ID and `otext` changed in metadata only. The target adds `omap@2017-2021` and `omap@c-2021` and drops `omap@2016-2017`. No verse references appeared or disappeared.

### Why use the Token changes tab?

Comparing `g_cons_utf8` by numeric ID yields **404,767 changed assignments**. Reconstructing the ordered values inside each matching verse instead gives **five changed sequences**, with all 23,213 references compared and none skipped. In each of these five verses, joining the tokens with a space gives the same consonantal string in both releases.

| BHSA reference | Token count | Observed split in the target |
| --- | --- | --- |
| Genesis 24:10 | 26 → 27 | ארם נהרים |
| Deuteronomium 23:5 | 33 → 34 | ארם נהרים |
| Judices 3:8 | 21 → 22 | ארם נהרים |
| Psalmi 60:2 | 20 → 21 | ארם נהרים |
| Chronica_I 19:6 | 31 → 33 | ארם נהרים and ארם מעכה |

The earlier build stores each listed name in one word slot. The later build uses two slots per name. These six splits account for the full increase in word nodes. This comparison concerns consonantal token values only. It makes no claim that vocalization, punctuation, syntax or other annotations agree.

**Data and attribution.** Eep Talstra Centre for Bible and Computer (ETCBC), [BHSA](https://doi.org/10.17026/dans-z6y-skyh), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The report and examples are derived from the [2017 directory](https://github.com/ETCBC/bhsa/tree/f69b43c53344ab42d3f62f1cb4088632da896d4d/tf/2017) and [2021 directory](https://github.com/ETCBC/bhsa/tree/f69b43c53344ab42d3f62f1cb4088632da896d4d/tf/2021) at commit `f69b43c53344ab42d3f62f1cb4088632da896d4d`. The app ships with a summary and short excerpts. See [ETCBC's conditions for use](https://github.com/ETCBC/bhsa/blob/f69b43c53344ab42d3f62f1cb4088632da896d4d/README.md#license).

## Host the online version

1. Run `python scripts/build.py` to validate the allowlist and network policy of `docs/`. This command runs without third-party packages.
2. In [Settings → Pages](https://github.com/tonyjurg/text-fabric-release-diff/settings/pages), select **Deploy from a branch**, **main** and **/docs**. Save. Use the site URL GitHub reports after the deployment completes.
3. For an independent Pages site, copy the contents of `docs/` into the intended site directory. Keep all filenames and relative paths together.

A private source repository requires a GitHub plan that supports private-repository Pages. Treat the deployed site and its embedded report as public. See [Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). No secrets or environment variables are needed by the site.

Preview the exact online version locally from the repository root.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [the online build preview](http://127.0.0.1:8000/). You can also open `docs/index.html` directly for small inputs. File URLs run the comparison on the main thread.

## Compare your own builds

Choose **New comparison** and set a baseline and target. The report starts when both are selected. Swap the direction using the button between builds. Assign distinct build labels if your local directories share the same name.

- **Local** — choose a folder, a group of UTF-8 `.tf` files, or one ZIP per side. If multiple directories contain features, select the directory for one version. A separate add-on directory can be compared on its own. Full passage reconstruction needs the structural files in each selection.
- **GitHub** — enter a public repository, branch, tag or commit and the exact directory containing the files. Try `CenterBLC/N1904`, `main`, `tf/1.0.0`. The app resolves the revision to a commit and reads from that commit. For a reproducible second run, use the SHA recorded in the report. GitHub API limits, archived LFS pointers or network restrictions may require local input.

If GitHub rejects an import or limits requests, retry later or use a local folder or ZIP. Private dataset comparisons use local files. Do not enter credentials into repository, revision, path or label fields.

## What counts as a change?

| Report item | Method |
| --- | --- |
| Feature identity | Exact filename stem. Renames appear as one removal and one addition. |
| Node feature | Compare decoded values by numeric node ID. An absent value differs from an empty string. |
| Edge feature | Compare directed source and target pairs, including labels when declared. Reversing an edge removes a pair and adds another. |
| oslots | Compare the complete, merged set of slot IDs per source node. The counts measure changed sets, not individual links. |
| Metadata | Compare header fields independently. A changed header with identical assignments is marked Metadata, including build timestamps. Expand the row for details. Changes to feature kind or edge valuation are marked Modified. |
| Node types | Count otype values in both builds. A zero net change can coexist with reassigned node IDs. |
| Passage reference | Compare tuples of section labels at the deepest declared level. Read sectionTypes and sectionFeatures from otext, identify sections with otype, and find unique parents by full slot containment via oslots. |
| Token changes | Use the first shared node feature among `g_cons_utf8`, `text`, and `word`. Compare ordered slot values exactly within common references. Skip repeated labels, missing slots or incomplete values. The first difference is one-based. Excerpts omit the identical prefix and suffix and show up to eight values from each remaining span. |

**Interpretation matters.** Feature comparison assumes stable IDs. A regenerated graph can produce widespread changes even when readings agree. Compare the structure and passage report first. Passage labels are compared as strings, without fuzzy matching or alias reconciliation. The reference report measures presence. It does not align text, infer renames or detect textual losses. A repeated label counts once. The Passages tab lists its node IDs. Missing definitions, incompatible hierarchies, unlabelled sections or ambiguous parentage disable the passage comparison while leaving the feature report available.

The table reports changed assignments, including newly present and absent values. Expand any row for up to 12 examples, with long values shortened after 200 JavaScript string units. SHA-256 fingerprints, where Web Crypto is available, cover the decoded UTF-8 feature text re-encoded without a leading BOM. Semantically equivalent serializations can have different fingerprints.

## Exports

- **Markdown** gives a readable release report with all feature rows, passage changes, node counts and assignment examples.
- **JSON** includes sources, timestamp, feature fingerprints, metadata changes, examples, passage IDs, slot spans and duplicate-label diagnostics. It is a summary, not a patch.
- **Feature CSV** includes all feature counts and changed header keys.
- **Passage changes CSV** records each added or removed reference and its source IDs and spans. It is disabled when references cannot be compared.

- **Token changes CSV** records each differing passage, its first changed position, both section IDs and token counts, and the changed spans as JSON excerpts.

Search and display filters do not restrict exports. CSV text starting with formula-like characters is prefixed with an apostrophe. Use JSON for literal values. Review exports before sharing, since samples and metadata can contain corpus text or private information.

## Local build only · optional OpenRouter analysis

Generate the local variant from a trusted checkout. It is separate from the published directory. Run these commands from the repository root.

```sh
python scripts/build.py --local
python -m http.server 8001 --bind 127.0.0.1 --directory build/local
```

Open [the local build](http://127.0.0.1:8001/). The extension in `local/extension.js` mounts only on `127.0.0.1`, `localhost`, `[::1]` or a local file. Output under `build/` is ignored by Git. Do not deploy it.

Select **Local AI analysis**, inspect **Preview outgoing summary**, set a model ID available to your account, and enter a spending-limited OpenRouter API key. The prefilled model is editable. Click **Send summary & analyze** to make a request. Charges may apply. Only run this on a trusted copy of the app.

The request goes directly to OpenRouter, which routes it to a model provider. It includes a review prompt, counts, up to 60 changed feature names and statistics, up to 30 node type names and counts, and aggregate reference counts. Raw files, feature values, build paths and individual references are omitted. Feature or type names can themselves be sensitive. The key is used in the Authorization header. The app does not persist it in local storage or include it in reports. Never commit a key to this repository.

The returned interpretation appears as plain text, is marked unverified in Markdown and is kept under a separate `ai` field in JSON. Check interpretations against the underlying data. The automated browser test simulates the API response without using credits.

## Scope and limits

Use a modern browser with Web Workers, BigInt, and DecompressionStream with deflate-raw support for compressed ZIPs. ZIP support covers ordinary single-volume stored or deflated files, with CRC checking. Encrypted archives and ZIP64 are unsupported. Each feature is limited to 128 MiB and five million expanded assignments. Each parent level is limited to five million slot visits and the leaf-to-parent checks to twenty million. GitHub import expects fewer than 1,000 directory entries. Large features can exhaust browser memory earlier. A desktop browser and local files are preferable for large corpora. The tool does not read compiled TF caches, load Python app configuration or combine separate modules automatically.

## Validation and development

The online app under `docs/` is plain HTML, CSS and JavaScript. No CDN scripts or external fonts are loaded. The engine is in `engine.js`, file readers in `sources.js`, worker entry point in `worker.js`, and UI and exports in `app.js`.

Run the core tests with Node.js 22 or later.

```sh
node --test tests/engine.test.js
```

Browser checks cover the online report, GitHub rate-limit handling, filtering, local inputs, exports, the local-only extension and its off-host guard. They use Python and Playwright. Set the CHROMIUM environment variable to use an existing executable.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The example directories are also suitable for manual folder and archive tests. For an independent check, compare [N1904 1.0.0 at the tested commit](https://github.com/CenterBLC/N1904/tree/def0fd230b9ab77c11c371b273d020b1a573c884/tf/1.0.0) with itself. The test run found 61 unchanged features, 137,779 word nodes, 7,944 verse nodes and 7,943 unique references. The label I_Peter 4:1 occurs at nodes 390000 and 390001. The dataset itself is not included here.

### Technical references

- [Text-Fabric file format](https://annotation.github.io/text-fabric/tf/about/fileformats.html)
- [Text-Fabric reference reader](https://github.com/annotation/text-fabric/blob/master/tf/core/data.py)
- [OpenRouter API](https://openrouter.ai/docs/api/reference/overview)
