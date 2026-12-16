# Keeping the public site in sync

Source of truth: StartupPulse live artifact `67d53ad8-71d6-4d7a-bbcf-4f0d121d0722`.
Never touch the frozen artifact `757a0338-6aa2-4a09-8520-ef01448188f2`.

Run after every weekly crawl and every audit pass:

1. Export each collection with `db_list` (`as_file: true`, `limit: 1000`, page with `cursor` if `nextCursor` is set):
   `companies people relations sources news legacylog log meta`.
   Check that the counts add up to `db_usage` documents.
2. `python3 -I tools/export.py site/data companies=FILE people=FILE ...` (one `col=file` per collection).
3. If the artifact page changed (`list_files` sha256 of index.html differs from `tools/artifact_index.sha256`),
   save it as `src/index.orig.html` and run `python3 -I tools/build_site.py src/index.orig.html site/classic.html`. The directory home page (`site/index.html`, `app.js`, `app.css`) reads the same `site/data/*.json` and needs no rebuild.
   Each patch must match once, so a changed page fails loudly instead of shipping an editable page.
4. Smoke test: serve `site/` locally and open `#directory`, `#c-c1`, `#about`.
5. Commit `site/` with message `data: sync YYYY-MM-DD (N companies, M people)` and push to `main`.
   GitHub Pages redeploys in about a minute.
6. Append one line to the research ledger (`/mnt/project-files/research-ledger/LEDGER.md`).
