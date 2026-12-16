"""Turn the StartupPulse artifact page into the public read-only site.
Usage: python3 -I build_site.py ARTIFACT_INDEX_HTML OUT_INDEX_HTML
Each patch must match exactly once, so a changed artifact page fails loudly."""
import sys
src, out = sys.argv[1], sys.argv[2]
h = open(src, encoding="utf-8").read()
def sub(old, new, count=1):
    global h
    n = h.count(old)
    if n != count: sys.exit(f"patch expected {count} match(es), found {n}: {old[:80]!r}")
    h = h.replace(old, new)

# 1. runtime shim before any script; page title and description
sub('<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js"></script>',
    '<script src="shim.js"></script>\n<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js"></script>')
sub('</head>', '<meta name="description" content="StartupPulse: an open directory of Philippine and Southeast Asian startups, investors, people and funding rounds, with a public source for every fact.">\n</head>')

# 2. editor-only pages leave the menu; add About
sub('    <a href="#add" data-v="add"><span>Add from source</span></a>\n', '')
sub('    <a href="#merge" data-v="merge"><span>Merge duplicates</span><span class="num" id="n-dups"></span></a>\n', '')
sub('    <a href="#calls" data-v="calls"><span>Model calls</span></a>\n', '    <a href="#about" data-v="about"><span>About and data</span></a>\n')
sub('<a class="btn primary" href="#add">Add from source</a>', '')
sub('  if (h === "add") return fromData ? refreshAddCaps() : renderAdd();\n', '')
sub('  if (h === "merge") return renderMerge(fromData);\n', '')
sub('  if (h === "calls") return renderCalls(fromData);\n', '  if (h === "about") return renderAbout();\n')
sub('"Saved in this page\'s shared store."', '"Public read-only copy." + (S.asOf ? " Data as of " + S.asOf + "." : "")')
sub('The database is stored in claude.ai. Open this page signed in to claude.ai to see and edit it.', 'The data files could not be loaded. Reload the page to try again.')
sub("Add coordinates from a company's Edit page.", "")
h = h.replace('<div class="note info">You have view access. Editing needs Contributor access from the owner.</div>', '')
# the n-dups counter no longer exists in the menu
h = h.replace('$("#n-dups")', '($("#n-dups")||{})')

# 3. funding rounds show their source
sub('<th>Investors</th>${canWrite()?"<th></th>":""}', '<th>Investors</th><th>Source</th>${canWrite()?"<th></th>":""}')
sub("""join(", ")}</td>${canWrite()?`<td><button class="btn link small" data-delround""",
    """join(", ")}</td><td class="small">${roundSource(r)}</td>${canWrite()?`<td><button class="btn link small" data-delround""")

# 4. provenance panel on company and person pages
sub("""      ${(c.thesis||c.mission||c.vision""", """      ${provenancePanel(c)}
      ${(c.thesis||c.mission||c.vision""")
sub("""${p.title ? `<dt>Title</dt><dd>${esc(p.title)}</dd>` : ""}</dl>""",
    """${p.title ? `<dt>Title</dt><dd>${esc(p.title)}</dd>` : ""}${p.source_url ? `<dt>Source</dt><dd>${link(p.source_url)}${p.retrieved ? ` <span class="faint">retrieved ${esc(p.retrieved)}</span>` : ""}</dd>` : ""}${p.origin ? `<dt>Origin</dt><dd>${esc(p.origin)}</dd>` : ""}</dl>""")

EXTRA = r'''
/* ------------------------------------------------------------------ public-site additions */
function roundSource(r){
  const out = [];
  for (const [u, d] of [[r.source || r.source_url, r.source_retrieved || r.retrieved], [r.source_2, r.source_2_retrieved]]){
    if (!u) continue;
    out.push(`${safeUrl(u) ? link(u) : esc(u)}${d ? ` <span class="faint">${esc(fmtDate(d))}</span>` : ""}`);
  }
  if (r.archive && safeUrl(r.archive)) out.push(link(r.archive, "archived copy"));
  return out.join("<br>") || `<span class="faint">none recorded</span>`;
}
function provenancePanel(c){
  const rows = [], dd = (k, v) => v ? rows.push(`<dt>${k}</dt><dd>${v}</dd>`) : 0;
  const when = d => d ? ` <span class="faint">retrieved ${esc(fmtDate(d))}</span>` : "";
  dd("Record origin", esc(c.origin || ""));
  for (const p of list(c.provenance)) dd(esc(list(p.fields).join(", ") || "Fields"), `${safeUrl(p.url) ? link(p.url) : esc(p.url||"")}${when(p.retrieved)}`);
  const a = c.address_source; if (a) dd("Address", `${safeUrl(a.url) ? link(a.url, a.kind || null) : esc(a.kind || a.url || "")}${when(a.retrieved)}${a.archive && safeUrl(a.archive) ? " " + link(a.archive, "archived") : ""}`);
  const g = c.geo; if (g) dd("Coordinates", `${esc(g.precision || "")} precision via ${esc(g.geocoder || "geocoder")}${g.source_url && safeUrl(g.source_url) ? " (" + link(g.source_url) + ")" : ""}${g.license ? ` <span class="faint">${esc(g.license)}</span>` : ""}${g.geocoded_at ? ` <span class="faint">${esc(g.geocoded_at)}</span>` : ""}`);
  const x = c.extra || {}; for (const [k, v] of Object.entries(x)) if (/_source$/.test(k) && v) dd(esc(k.replace(/_source$/, "").replace(/_/g, " ")), esc(v));
  dd("Last updated", esc(fmtTime(c.updated_at) || ""));
  return rows.length ? `<section class="panel"><header><h2>Provenance</h2></header><dl class="facts">${rows.join("")}</dl></section>` : "";
}
async function renderAbout(){
  const m = await window.SP_MANIFEST; const v = $("#view"); const cols = m?.collections || {};
  const files = Object.entries(cols).map(([k, x]) => `<tr><td><a href="data/${esc(k)}.json" download>${esc(k)}.json</a></td><td class="r num">${esc(x.count)}</td><td class="num small">${esc(fmtTime(x.last_updated))}</td></tr>`).join("");
  v.innerHTML = `<h1>About StartupPulse</h1>
  <section class="panel"><p class="prose">StartupPulse is an open directory of startups, investors, support organisations, people and funding rounds, focused on the Philippines and Southeast Asia. It is free to use and needs no account.</p>
  <p class="prose">Every fact should trace to a public source. Company pages list the source of each funding round, address and coordinate, with the date it was retrieved. Notes marked AUDIT, UNVERIFIED, AMBIGUOUS or SINGLE SOURCE show where a fact is still being checked.</p>
  <p class="prose">The site is a read-only copy of the working database. It is refreshed after each weekly crawl and audit.${m?.exported_at ? ` This copy was exported ${esc(fmtTime(m.exported_at))} UTC.` : ""}</p></section>
  <section class="panel"><header><h2>Download the data</h2></header><div class="tbl-wrap"><table><thead><tr><th>File</th><th class="r">Records</th><th>Last change</th></tr></thead><tbody>${files}</tbody></table></div>
  <p class="small muted">JSON, one object per file keyed by record id. The Directory page also exports a CSV.</p></section>`;
  const cur = $(`#nav a[data-v="about"]`); if (cur) cur.setAttribute("aria-current", "page");
}
window.SP_MANIFEST.then(m => { if (m?.exported_at){ S.asOf = m.exported_at.slice(0, 10); } });
'''
sub('\nboot();\n</script>', EXTRA + '\nboot();\n</script>')
open(out, "w", encoding="utf-8").write(h)
print("ok", len(h))
