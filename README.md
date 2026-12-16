# StartupPulse

Open directory of startups, investors, support organisations, people and funding rounds, focused on the Philippines and Southeast Asia. Every fact should trace to a public source, shown with its retrieval date.

**Site:** https://jilagan.github.io/startuppulse/

No account or sign-in is needed. The site is static: `site/index.html` (with `app.js` and `app.css`) is the directory: search, organization and people profiles, funding rounds, map and sources. It reads the JSON files in `site/data/`. The older single-page view is kept at `site/classic.html`.

## Data

| File | Contents |
|---|---|
| `companies.json` | organisations, funding rounds (`rounds[].source`, `source_retrieved`), audit flags, address and coordinate provenance (`address_source`, `geo`, `provenance`) |
| `people.json` | people and their roles |
| `relations.json` | investment, acquisition, partnership and founding links |
| `sources.json`, `news.json` | source documents and news items per organisation |
| `legacylog.json`, `log.json` | change history (editor account ids removed) |
| `manifest.json` | export time and record counts |

## How it is built

The working copy of the database lives in a Claude artifact. `tools/export.py` turns its database export into `site/data/`. `tools/build_site.py` turns the artifact's page into this read-only site: it adds `site/shim.js` (serves the page's data calls from the JSON files), removes the editing pages and adds source columns and a Provenance panel. See `SYNC.md`.

The frozen record cited in the paper (BUILD Startup Database, Case 4) is a separate artifact and is never changed by this repo.

Code: MIT. Data: compiled from the public sources cited in each record.
