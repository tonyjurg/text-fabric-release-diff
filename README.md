# Text-Fabric Release Diff

Compare two Text-Fabric builds in a browser. Use it before publishing an updated corpus or migrating queries to a new release. No build step, runtime package installation, database or API key is required for comparison.

## Try it

Open `index.html` in a recent Chromium browser. The opening report uses two **synthetic** Greek sample builds. They are small fixtures for testing, with deliberately altered annotations and verse numbers. Select **Passages** to see two removed labels and two added labels. Select **Features** and expand **lemma** for four changed assignments.

For larger datasets, use GitHub Pages or serve the extracted repository locally so comparisons run in a Web Worker.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local app](http://127.0.0.1:8000/). Opening a file directly uses the main thread and can temporarily freeze the page on large builds.

## Publish on GitHub Pages

1. Create a GitHub repository, for example `text-fabric-release-diff`.
2. Extract the ZIP and commit the **contents** of the extracted project directory on `main`. Keep `index.html` at the repository root alongside the JavaScript files, stylesheet and logo. Include the hidden `.nojekyll` file and `.github` directory when using Git.
3. In **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/(root)**, then save.
4. Open the published URL shown by GitHub once the deployment completes. The included Actions workflow runs tests only. Pages uses branch publishing.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Compare your own builds

Choose **New comparison** and set a baseline and target. The report starts when both are selected. Swap the direction using the button between builds. Assign distinct build labels if your local directories share the same name.

- **Local** — choose a folder, a group of UTF-8 `.tf` files, or one ZIP per side. If multiple directories contain features, select the directory for one version. A separate add-on directory can be compared on its own. Full passage reconstruction needs the structural files in each selection.
- **GitHub** — enter a public repository, branch, tag or commit and the exact directory containing the files. Try `CenterBLC/N1904`, `main`, `tf/1.0.0`. The app resolves the revision to a commit and reads from that commit. For a reproducible second run, use the SHA recorded in the report. GitHub API limits, archived LFS pointers or network restrictions may require local input.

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

**Interpretation matters.** Feature comparison assumes stable IDs. A regenerated graph can produce widespread changes even when readings agree. Compare the structure and passage report first. Passage labels are compared as strings, without fuzzy matching or alias reconciliation. The reference report measures presence. It does not align text, infer renames or detect textual losses. A repeated label counts once. The Passages tab lists its node IDs. Missing definitions, incompatible hierarchies, unlabelled sections or ambiguous parentage disable the passage comparison while leaving the feature report available.

The table reports changed assignments, including newly present and absent values. Expand any row for up to 12 examples, with long values shortened after 200 JavaScript string units. SHA-256 fingerprints, where Web Crypto is available, cover the decoded UTF-8 feature text re-encoded without a leading BOM. Semantically equivalent serializations can have different fingerprints.

## Exports

- **Markdown** gives a readable release report with all feature rows, passage changes, node counts and assignment examples.
- **JSON** includes sources, timestamp, feature fingerprints, metadata changes, examples, passage IDs, slot spans and duplicate-label diagnostics. It is a summary, not a patch.
- **Feature CSV** includes all feature counts and changed header keys.
- **Passage changes CSV** records each added or removed reference and its source IDs and spans. It is disabled when references cannot be compared.

Search and display filters do not restrict exports. CSV text starting with formula-like characters is prefixed with an apostrophe. Use JSON for literal values. Review exports before sharing, since samples and metadata can contain corpus text or private information.

## Optional OpenRouter analysis

Select **AI analysis**, inspect **Preview outgoing summary**, set a model ID available to your account, and enter a spending-limited OpenRouter API key. The prefilled model is editable. Click **Send summary & analyze** to make a request. Charges may apply. Only run this on a trusted copy of the app.

The request goes directly to OpenRouter, which routes it to a model provider. It includes a review prompt, counts, up to 60 changed feature names and statistics, up to 30 node type names and counts, and aggregate reference counts. Raw files, feature values, build paths and individual references are omitted. Feature or type names can themselves be sensitive. The key is used in the Authorization header. The app does not persist it in local storage or include it in reports. Never commit a key to this repository.

The returned interpretation appears as plain text and is marked unverified in JSON and Markdown exports. Check interpretations against the underlying data. The automated browser test simulates the API response without using credits.

## Scope and limits

Use a modern browser with Web Workers, BigInt, and DecompressionStream with deflate-raw support for compressed ZIPs. ZIP support covers ordinary single-volume stored or deflated files, with CRC checking. Encrypted archives and ZIP64 are unsupported. Each feature is limited to 128 MiB and five million expanded assignments. Each parent level is limited to five million slot visits and the leaf-to-parent checks to twenty million. GitHub import expects fewer than 1,000 directory entries. Large features can exhaust browser memory earlier. A desktop browser and local files are preferable for large corpora. The tool does not read compiled TF caches, load Python app configuration or combine separate modules automatically.

## Validation and development

The app is plain HTML, CSS and JavaScript. No CDN scripts or external fonts are loaded. The engine is in `engine.js`, file readers in `sources.js`, worker entry point in `worker.js`, and UI and exports in `app.js`.

Run the core tests with Node.js 22 or later.

```sh
node --test tests/engine.test.js
```

Optional browser checks use Python and Playwright. Set the CHROMIUM environment variable to use an existing executable.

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
