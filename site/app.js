/* StartupPulse public directory. Read-only, static, reads data/*.json exported from the live database. */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const strip = s => String(s ?? "").replace(/<[^>]*>/g, "");
  const cache = {};
  const load = col => cache[col] ||= fetch(`data/${col}.json`, { cache: "no-cache" }).then(r => r.ok ? r.json() : {});

  const INVESTOR = ["VC", "Corporate VC", "Angel", "Accelerator", "Incubator", "Venture Builder"];
  const OTHER = ["Corporate", "Bank", "University", "Government", "Association", "Media", "Ecosystem Builder", "Other"];
  const GROUPS = { startups: ["Startup"], investors: INVESTOR, others: OTHER, all: null };
  const GROUP_LABEL = { startups: "Startups", investors: "Investors", others: "Companies & institutions", all: "All" };

  let C = {}, P = {}, R = {}, ORGS = [], byPersonOrg = {};
  const fmtMoney = (a, cur) => {
    if (a == null || isNaN(a)) return "";
    const n = Number(a), s = n >= 1e9 ? (n / 1e9).toFixed(n % 1e9 ? 1 : 0) + "B" : n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
    return (cur === "USD" || !cur ? "$" : cur + " ") + s;
  };
  const year = d => (d || "").slice(0, 4);
  const loc = d => [d.city, d.country].filter(Boolean).join(", ");
  const initial = n => esc((n || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "?");
  const link = u => { if (!u) return ""; const h = /^https?:/.test(u) ? u : "https://" + u; return `<a href="${esc(h)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>`; };

  function prep() {
    ORGS = Object.entries(C).map(([id, d]) => {
      const rounds = (d.rounds || []).filter(r => r && (r.amount || r.name || r.date));
      const usd = rounds.filter(r => (r.currency || "USD") === "USD" && r.amount).reduce((s, r) => s + Number(r.amount), 0);
      const last = rounds.map(r => r.date).filter(Boolean).sort().pop() || "";
      const lastR = rounds.find(r => r.date === last) || null;
      const assoc = [...new Set((d.memberships || []).map(m => m.association))];
      const events = [...new Set((d.events || []).map(e => e.event))];
      const precise = d.geo && !["city", "region", "country"].includes(d.geo.precision);
      return { id, d, name: d.name || id, types: d.types || [], usd, nRounds: rounds.length, last, lastR, assoc, events, precise,
        hay: [d.name, ...(d.aliases || []), d.description, d.city, d.country, ...(d.sectors || [])].join(" ").toLowerCase() };
    }).sort((a, b) => a.name.localeCompare(b.name));
    for (const [pid, p] of Object.entries(P)) for (const r of p.roles || []) (byPersonOrg[r.company_id] ||= []).push({ pid, p, roles: r.roles || [] });
  }

  /* ---------- state in the hash: #/orgs?g=startups&q=..&sector=.. ---------- */
  function parse() {
    const h = location.hash.replace(/^#\/?/, "").split("#")[0];
    const [path, qs] = h.split("?");
    return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), q: Object.fromEntries(new URLSearchParams(qs || "")) };
  }
  const go = (path, q) => { const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v !== "" && v != null)).toString(); location.hash = "#/" + path + (s ? "?" + s : ""); };

  function render() {
    const { parts, q } = parse();
    const page = parts[0] || "";
    document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === (page === "org" ? "orgs" : page === "person" ? "people" : page)));
    window.scrollTo(0, 0);
    if (!page) return home();
    if (page === "orgs") return orgList(q);
    if (page === "org") return orgPage(parts[1], parts[2] || "overview");
    if (page === "people") return peopleList(q);
    if (page === "person") return personPage(parts[1]);
    if (page === "rounds") return roundsList(q);
    if (page === "map") return mapPage(q);
    if (page === "about") return about();
    app.innerHTML = `<p class="empty">Page not found. <a href="#/">Home</a></p>`;
  }

  /* ---------- home ---------- */
  function home() {
    const st = ORGS.filter(o => o.types.includes("Startup")).length;
    const inv = ORGS.filter(o => o.types.some(t => INVESTOR.includes(t))).length;
    const rounds = ORGS.reduce((s, o) => s + o.nRounds, 0);
    const recent = ORGS.filter(o => o.last && o.types.includes("Startup")).sort((a, b) => b.last.localeCompare(a.last)).slice(0, 8);
    app.innerHTML = `<section class="hero"><h1>Find Philippine startups, investors and funding</h1>
      <p>An open, sourced alternative to commercial startup databases, built for students and researchers.</p>
      <form class="bigsearch" id="bigs"><input id="bq" type="search" placeholder="Try “fintech”, “Kickstart”, “Makati”…" autofocus></form>
      <div class="stats"><div class="stat"><b>${st}</b><span>startups</span></div><div class="stat"><b>${inv}</b><span>investors</span></div>
      <div class="stat"><b>${ORGS.length - st - inv}</b><span>companies & institutions</span></div><div class="stat"><b>${rounds}</b><span>funding rounds</span></div>
      <div class="stat"><b>${Object.keys(P).length}</b><span>people</span></div></div></section>
      <div class="card"><div class="bar"><b style="color:var(--ink)">Recently funded startups</b><a href="#/rounds">All funding rounds →</a></div>
      ${orgTable(recent, false)}</div>`;
    $("#bigs").onsubmit = e => { e.preventDefault(); go("orgs", { g: "all", q: $("#bq").value.trim() }); };
  }

  /* ---------- organization list with filters ---------- */
  function filterOrgs(q) {
    const g = q.g || "startups", words = (q.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    return ORGS.filter(o =>
      (!GROUPS[g] || o.types.some(t => GROUPS[g].includes(t))) &&
      (!q.type || o.types.includes(q.type)) &&
      (!q.sector || (o.d.sectors || []).includes(q.sector)) &&
      (!q.country || o.d.country === q.country) &&
      (!q.city || o.d.city === q.city) &&
      (!q.assoc || o.assoc.includes(q.assoc)) &&
      (!q.event || o.events.includes(q.event)) &&
      (!q.funded || o.nRounds > 0) &&
      words.every(w => o.hay.includes(w)));
  }
  const opts = (vals, cur, all) => `<option value="">${all}</option>` + vals.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(v)} (${n})</option>`).join("");
  const counts = (list, f) => { const m = {}; list.forEach(o => f(o).forEach(v => v && (m[v] = (m[v] || 0) + 1))); return Object.entries(m).sort((a, b) => b[1] - a[1]); };

  function orgList(q) {
    const g = q.g || "startups";
    const base = ORGS.filter(o => !GROUPS[g] || o.types.some(t => GROUPS[g].includes(t)));
    let list = filterOrgs(q);
    const sort = q.sort || (g === "startups" ? "last" : "name");
    const cmp = { name: (a, b) => a.name.localeCompare(b.name), last: (a, b) => (b.last || "").localeCompare(a.last || "") || a.name.localeCompare(b.name), raised: (a, b) => b.usd - a.usd };
    list.sort(cmp[sort] || cmp.name);
    const page = Math.max(1, +q.p || 1), per = 50, pages = Math.max(1, Math.ceil(list.length / per));
    app.innerHTML = `<div class="layout"><aside class="filters">
      <h4>Show</h4><div class="seg">${Object.keys(GROUPS).map(k => `<button data-g="${k}" class="${k === g ? "on" : ""}">${GROUP_LABEL[k]}</button>`).join("")}</div>
      <h4>Search</h4><input type="text" id="fq" value="${esc(q.q || "")}" placeholder="Name, keyword, city">
      ${GROUPS[g] && GROUPS[g].length > 1 ? `<h4>Type</h4><select data-k="type">${opts(counts(base, o => o.types.filter(t => GROUPS[g].includes(t))), q.type, "Any type")}</select>` : g === "all" ? `<h4>Type</h4><select data-k="type">${opts(counts(base, o => o.types), q.type, "Any type")}</select>` : ""}
      <h4>Sector</h4><select data-k="sector">${opts(counts(base, o => o.d.sectors || []).slice(0, 60), q.sector, "Any sector")}</select>
      <h4>Country</h4><select data-k="country">${opts(counts(base, o => [o.d.country]), q.country, "Any country")}</select>
      <h4>City</h4><select data-k="city">${opts(counts(base, o => [o.d.city]).slice(0, 80), q.city, "Any city")}</select>
      <h4>Industry association</h4><select data-k="assoc">${opts(counts(base, o => o.assoc), q.assoc, "Any or none")}</select>
      <h4>Programme or event</h4><select data-k="event">${opts(counts(base, o => o.events), q.event, "Any or none")}</select>
      <label class="chk"><input type="checkbox" data-k="funded" ${q.funded ? "checked" : ""}> Has funding rounds</label>
      <div class="reset"><a href="#/orgs?g=${g}">Clear filters</a></div></aside>
      <section class="card"><div class="bar"><span><b style="color:var(--ink)">${list.length.toLocaleString()}</b> ${GROUP_LABEL[g].toLowerCase()}</span>
        <span>Sort <select id="sort"><option value="name"${sort === "name" ? " selected" : ""}>Name</option><option value="last"${sort === "last" ? " selected" : ""}>Last funding date</option><option value="raised"${sort === "raised" ? " selected" : ""}>Total raised (USD)</option></select>
        · <a href="#/map?${new URLSearchParams(Object.entries(q).filter(([k]) => k !== "p")).toString()}">Show on map</a></span></div>
      ${list.length ? orgTable(list.slice((page - 1) * per, page * per), true) : `<p class="empty">No organizations match these filters.</p>`}
      ${pages > 1 ? `<div class="pager">${page > 1 ? `<button data-p="${page - 1}">← Previous</button>` : ""}<span>Page ${page} of ${pages}</span>${page < pages ? `<button data-p="${page + 1}">Next →</button>` : ""}</div>` : ""}
      </section></div>`;
    const set = (k, v) => go("orgs", { ...q, [k]: v, p: "" });
    app.querySelectorAll("[data-g]").forEach(b => b.onclick = () => go("orgs", { g: b.dataset.g, q: q.q }));
    app.querySelectorAll("select[data-k]").forEach(s => s.onchange = () => set(s.dataset.k, s.value));
    app.querySelectorAll("input[data-k]").forEach(c => c.onchange = () => set(c.dataset.k, c.checked ? "1" : ""));
    $("#fq").onchange = e => set("q", e.target.value.trim());
    $("#sort").onchange = e => set("sort", e.target.value);
    app.querySelectorAll("[data-p]").forEach(b => b.onclick = () => go("orgs", { ...q, p: b.dataset.p }));
  }

  function orgTable(list, full) {
    return `<table><thead><tr><th>Organization</th><th>Type</th><th>Location</th><th class="num">Total raised</th><th>Last funding</th></tr></thead><tbody>${list.map(o => `
      <tr><td><div class="org"><div class="logo">${initial(o.name)}</div><div><a href="#/org/${encodeURIComponent(o.id)}"><b>${esc(o.name)}</b></a>
        <div class="desc">${esc(strip(o.d.description))}</div></div></div></td>
      <td>${o.types.map(t => `<span class="pill t">${esc(t)}</span>`).join("")}</td>
      <td>${esc(loc(o.d))}</td><td class="num">${o.usd ? fmtMoney(o.usd) : ""}</td>
      <td>${o.lastR ? `${esc(o.lastR.name || "Round")}<br><small style="color:var(--muted)">${esc(o.last)}</small>` : ""}</td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------- organization profile ---------- */
  async function orgPage(id, tab) {
    const o = ORGS.find(x => x.id === id);
    if (!o) { app.innerHTML = `<p class="empty">Organization not found. <a href="#/orgs">Back to the directory</a></p>`; return; }
    const d = o.d;
    const invested = [];
    for (const x of ORGS) for (const r of x.d.rounds || []) if ((r.investors || []).some(i => i.id === id)) invested.push({ x, r });
    for (const rel of Object.values(R)) if (rel.from === id && rel.type === "investment" && C[rel.to] && !invested.some(v => v.x.id === rel.to)) invested.push({ x: ORGS.find(y => y.id === rel.to), r: null });
    const people = byPersonOrg[id] || [];
    const tabs = [["overview", "Overview"], ["funding", `Funding (${o.nRounds})`], ...(invested.length ? [["investments", `Investments (${invested.length})`]] : []),
      ["people", `People (${people.length})`], ["news", "News"], ["sources", "Sources"]];
    app.innerHTML = `<div class="card"><div class="phead"><div class="logo big">${initial(o.name)}</div><div>
      <h1>${esc(o.name)}</h1><div class="sub">${o.types.map(t => `<span class="pill t">${esc(t)}</span>`).join("")} ${esc(loc(d))}${d.website ? " · " + link(d.website) : ""}</div></div></div>
      <div class="tabs">${tabs.map(([k, l]) => `<a href="#/org/${encodeURIComponent(id)}/${k}" class="${k === tab ? "on" : ""}">${l}</a>`).join("")}</div>
      <div id="tab"></div></div>`;
    const T = $("#tab");
    if (tab === "overview") {
      const fin = (d.financials_public || []).filter(f => f && f.value != null);
      T.innerHTML = `<div class="grid2"><div>
        <div class="sec"><h3>About</h3><p>${esc(strip(d.description)) || "<span style='color:var(--muted)'>No description yet.</span>"}</p>
          <dl class="kv">${[["Founded", d.year_founded], ["Stage", d.stage], ["Sectors", (d.sectors || []).join(", ")], ["Also known as", (d.aliases || []).join(", ")],
            ["Total raised", o.usd ? fmtMoney(o.usd) + " (USD rounds)" : ""], ["Last funding", o.lastR ? `${o.lastR.name || "Round"}, ${o.last}` : ""],
            ["Industry associations", (d.memberships || []).map(m => m.association + (m.category ? ` (${m.category})` : "")).join(", ")]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>
        ${(d.events || []).length ? `<div class="sec"><h3>Programmes and recognition</h3><ul>${d.events.map(e => `<li><b>${esc(e.event)}</b>, ${esc(e.edition)}: ${esc(e.role)}${e.award ? " · " + esc(e.award) : ""} <small>(<a href="${esc(e.source_url)}" target="_blank" rel="noopener">source</a>)</small></li>`).join("")}</ul></div>` : ""}
        ${fin.length ? `<div class="sec"><h3>Financials</h3><table><thead><tr><th>Metric</th><th>Year</th><th class="num">Value</th><th>Source</th></tr></thead><tbody>${fin.map(f => `<tr><td>${esc(f.metric)}${f.scope && f.scope !== "company" ? ` <small>(${esc(f.scope)})</small>` : ""}</td><td>${esc(f.fiscal_year || year(f.period_end))}</td><td class="num">${esc(f.currency ? fmtMoney(f.value, f.currency) : Number(f.value).toLocaleString())}</td><td><a href="${esc(f.source_url)}" target="_blank" rel="noopener">${esc(f.source_kind || "source")}</a></td></tr>`).join("")}</tbody></table></div>` : ""}
        ${o.nRounds ? `<div class="sec"><h3>Funding rounds</h3>${roundsTable((d.rounds || []).map(r => ({ o, r })), false)}</div>` : ""}
      </div><div>
        <div class="sec"><h3>Location</h3>${d.address ? `<p>${esc(d.address)}</p>` : `<p style="color:var(--muted)">${esc(loc(d)) || "No address yet."}</p>`}
          ${d.lat != null ? `<div id="mini" class="minimap"></div>${o.precise ? "" : `<div class="note">Pin shows the city centre only; the street address is not confirmed.</div>`}` : ""}</div>
        ${people.length ? `<div class="sec"><h3>People</h3>${people.slice(0, 8).map(x => `<div><a href="#/person/${x.pid}">${esc(x.p.name)}</a> <small style="color:var(--muted)">${esc(x.roles.join(", "))}</small></div>`).join("")}${people.length > 8 ? `<div style="margin-top:6px"><a href="#/org/${encodeURIComponent(o.id)}/people">All ${people.length} people →</a></div>` : ""}</div>` : ""}
      </div></div>`;
      if (d.lat != null && window.L) { const m = L.map("mini", { scrollWheelZoom: false }).setView([d.lat, d.lng], o.precise ? 16 : 12); tiles(m); L.marker([d.lat, d.lng]).addTo(m); }
    } else if (tab === "funding") {
      T.innerHTML = `<div class="sec">${o.nRounds ? roundsTable((d.rounds || []).map(r => ({ o, r })), false) : `<p class="empty">No funding rounds on record.</p>`}</div>`;
    } else if (tab === "investments") {
      T.innerHTML = `<div class="sec"><table><thead><tr><th>Company</th><th>Round</th><th>Date</th><th class="num">Amount</th></tr></thead><tbody>${invested.sort((a, b) => ((b.r || {}).date || "").localeCompare((a.r || {}).date || "")).map(({ x, r }) => `<tr><td><a href="#/org/${encodeURIComponent(x.id)}">${esc(x.name)}</a></td><td>${esc(r ? r.name : "Portfolio")}</td><td>${esc(r ? r.date : "")}</td><td class="num">${r && r.amount ? fmtMoney(r.amount, r.currency) : ""}</td></tr>`).join("")}</tbody></table></div>`;
    } else if (tab === "people") {
      T.innerHTML = `<div class="sec">${people.length ? `<table><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody>${people.map(x => `<tr><td><a href="#/person/${x.pid}">${esc(x.p.name)}</a></td><td>${esc(x.roles.join(", "))}</td></tr>`).join("")}</tbody></table>` : `<p class="empty">No people on record.</p>`}</div>`;
    } else if (tab === "news") {
      T.innerHTML = `<div class="sec"><p class="loading">Loading news…</p></div>`;
      const N = await load("news"); const items = ((N[id] || {}).items || []).slice().sort((a, b) => (b.published || b.added || "").localeCompare(a.published || a.added || ""));
      T.innerHTML = `<div class="sec">${items.length ? `<ul class="news">${items.map(n => `<li>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener"><b>${esc(strip(n.title))}</b></a>` : `<b>${esc(strip(n.title))}</b>`}<br><small>${esc(n.source || "")} ${esc((n.published || n.added || "").slice(0, 10))}</small><div class="desc">${esc(strip(n.summary))}</div></li>`).join("")}</ul>` : `<p class="empty">No news items on record.</p>`}</div>`;
    } else if (tab === "sources") {
      const S = await load("sources"); const si = (S[id] || {}).items || [];
      const li = (label, v) => v ? `<li><b>${label}:</b> ${v}</li>` : "";
      const a = d.address_source || {}, g = d.geo || {};
      T.innerHTML = `<div class="sec"><h3>Where this profile's facts come from</h3>
        <p style="color:var(--muted);font-size:14px">Every fact should trace to a public page. Records first collected in 2025 by automated extraction may lack a URL; these are marked.</p>
        <details class="src" open><summary>Record</summary><ul>${li("Origin", esc(d.origin || "StartupPulse 2025 collection"))}${li("Created", esc((d.created_at || "").slice(0, 10)))}${li("Last updated", esc((d.updated_at || "").slice(0, 10)))}
          ${(d.provenance || []).map(p => li(esc((p.fields || []).join(", ") || "fields"), (p.url ? link(p.url) : "no URL") + ` <small>retrieved ${esc(p.retrieved || "")}</small>`)).join("")}</ul></details>
        ${d.address ? `<details class="src"><summary>Address and map point</summary><ul>${li("Address source", (a.url ? link(a.url) : esc(a.kind || "not recorded")) + (a.retrieved ? ` <small>retrieved ${esc(a.retrieved)}</small>` : ""))}
          ${g.geocoder ? li("Geocoder", `${esc(g.geocoder)}, precision: ${esc(g.precision)}${g.source_url ? ", " + link(g.source_url) : ""} <small>${esc(g.license || "")}</small>`) : ""}${g.query ? li("Query", esc(g.query)) : ""}</ul></details>` : ""}
        ${(d.rounds || []).length ? `<details class="src"><summary>Funding rounds</summary><ul>${d.rounds.map(r => li(esc((r.name || "Round") + " " + (r.date || "")), r.source ? link(r.source) + (r.source_retrieved ? ` <small>retrieved ${esc(r.source_retrieved)}</small>` : "") : "no URL kept")).join("")}</ul></details>` : ""}
        ${(d.memberships || []).length ? `<details class="src"><summary>Association memberships</summary><ul>${d.memberships.map(m => li(esc(m.association), link(m.source_url) + ` <small>retrieved ${esc(m.retrieved || "")}</small>`)).join("")}</ul></details>` : ""}
        ${(d.flags || []).length ? `<details class="src"><summary>Data notes and audit flags (${d.flags.length})</summary><ul>${d.flags.map(f => `<li>${esc(f)}</li>`).join("")}</ul></details>` : ""}
        ${si.length ? `<details class="src"><summary>Collection log (${si.length})</summary><ul>${si.map(s => `<li>${esc(s.title || s.type)} ${s.url && /^https?:/.test(s.url) ? link(s.url) : ""} <small>${esc(s.by || "")} ${esc((s.at || "").slice(0, 10))}</small></li>`).join("")}</ul></details>` : ""}
        </div>`;
    }
  }

  function roundsTable(rows, withOrg) {
    rows = rows.filter(x => x.r).sort((a, b) => (b.r.date || "").localeCompare(a.r.date || ""));
    return `<table class="rounds"><thead><tr>${withOrg ? "<th>Organization</th>" : ""}<th>Round</th><th>Date</th><th class="num">Amount</th><th>Investors</th></tr></thead><tbody>${rows.map(({ o, r }) => `<tr>
      ${withOrg ? `<td><a href="#/org/${encodeURIComponent(o.id)}"><b>${esc(o.name)}</b></a></td>` : ""}<td>${esc(r.name || "Round")}</td><td>${esc(r.date || "")}</td>
      <td class="num">${r.amount ? fmtMoney(r.amount, r.currency) : "<span style='color:var(--muted)'>undisclosed</span>"}</td>
      <td>${(r.investors || []).map(i => i.id && C[i.id] ? `<a href="#/org/${encodeURIComponent(i.id)}">${esc(i.name || C[i.id].name)}</a>` : esc(i.name)).join(", ")}</td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------- funding rounds ---------- */
  function roundsList(q) {
    let rows = []; for (const o of ORGS) for (const r of o.d.rounds || []) if (r && (r.amount || r.name)) rows.push({ o, r });
    const names = counts(rows.map(x => ({ v: x.r.name })), x => [x.v]).slice(0, 30), years = counts(rows.map(x => ({ v: year(x.r.date) })), x => [x.v]).sort((a, b) => b[0].localeCompare(a[0]));
    rows = rows.filter(({ o, r }) => (!q.round || r.name === q.round) && (!q.year || year(r.date) === q.year) && (!q.country || o.d.country === q.country));
    app.innerHTML = `<div class="layout"><aside class="filters"><h4>Round type</h4><select data-k="round">${opts(names, q.round, "Any round")}</select>
      <h4>Year</h4><select data-k="year">${opts(years, q.year, "Any year")}</select>
      <h4>Company country</h4><select data-k="country">${opts(counts(ORGS.filter(o => o.nRounds), o => [o.d.country]), q.country, "Any country")}</select>
      <div class="reset"><a href="#/rounds">Clear filters</a></div></aside>
      <section class="card"><div class="bar"><span><b style="color:var(--ink)">${rows.length}</b> funding rounds</span></div>${roundsTable(rows.slice(0, 300), true)}
      ${rows.length > 300 ? `<p class="empty">Showing the 300 most recent. Narrow the filters to see more.</p>` : ""}</section></div>`;
    app.querySelectorAll("select[data-k]").forEach(s => s.onchange = () => go("rounds", { ...q, [s.dataset.k]: s.value }));
  }

  /* ---------- people ---------- */
  function peopleList(q) {
    const w = (q.q || "").toLowerCase();
    const list = Object.entries(P).filter(([, p]) => !w || (p.name || "").toLowerCase().includes(w) || (p.roles || []).some(r => (C[r.company_id] || {}).name?.toLowerCase().includes(w))).sort((a, b) => (a[1].name || "").localeCompare(b[1].name || ""));
    app.innerHTML = `<section class="card"><div class="bar"><span><b style="color:var(--ink)">${list.length}</b> people</span><input type="search" id="pq" value="${esc(q.q || "")}" placeholder="Search people or companies" style="padding:6px 10px;border:1px solid var(--line);border-radius:6px"></div>
      <table><thead><tr><th>Name</th><th>Organizations and roles</th></tr></thead><tbody>${list.slice(0, 500).map(([id, p]) => `<tr><td><a href="#/person/${id}"><b>${esc(p.name)}</b></a></td>
      <td>${(p.roles || []).map(r => C[r.company_id] ? `<a href="#/org/${encodeURIComponent(r.company_id)}">${esc(C[r.company_id].name)}</a> <small style="color:var(--muted)">${esc((r.roles || []).join(", "))}</small>` : "").filter(Boolean).join("<br>")}</td></tr>`).join("")}</tbody></table></section>`;
    $("#pq").onchange = e => go("people", { q: e.target.value.trim() });
  }
  function personPage(id) {
    const p = P[id]; if (!p) { app.innerHTML = `<p class="empty">Person not found.</p>`; return; }
    app.innerHTML = `<div class="card"><div class="phead"><div class="logo big">${initial(p.name)}</div><div><h1>${esc(p.name)}</h1></div></div>
      <div class="sec"><h3>Organizations</h3><table><thead><tr><th>Organization</th><th>Role</th></tr></thead><tbody>${(p.roles || []).map(r => `<tr><td>${C[r.company_id] ? `<a href="#/org/${encodeURIComponent(r.company_id)}">${esc(C[r.company_id].name)}</a>` : "—"}</td><td>${esc((r.roles || []).join(", "))}</td></tr>`).join("")}</tbody></table></div>
      <div class="sec"><details class="src"><summary>Sources</summary><ul><li>Collected ${esc((p.created_at || "").slice(0, 10))}${p.provenance ? " · " + (p.provenance || []).map(x => x.url ? link(x.url) : "").join(" ") : ""}${p.source_url ? " · " + link(p.source_url) : ""}</li></ul></details>
      <p style="color:var(--muted);font-size:13px">Listed in a public business role only. To correct or remove this record, email <a href="mailto:build.jgsom@ateneo.edu">build.jgsom@ateneo.edu</a>. <a href="#/about#privacy">Privacy notice</a>.</p></div></div>`;
  }

  /* ---------- map ---------- */
  function tiles(m) { L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: 'Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL) · Geocoding: <a href="https://photon.komoot.io" target="_blank" rel="noopener">Photon</a>, <a href="https://nominatim.org" target="_blank" rel="noopener">Nominatim</a> · <a href="#/about">Data credits</a>' }).addTo(m); }
  function mapPage(q) {
    const g = q.g || "startups"; const list = filterOrgs(q).filter(o => o.d.lat != null);
    app.innerHTML = `<div class="card"><div class="bar"><span><b style="color:var(--ink)">${list.length}</b> ${GROUP_LABEL[g].toLowerCase()} with a map point · <a href="#/orgs?${new URLSearchParams(q).toString()}">Back to list</a></span>
      <span class="seg">${Object.keys(GROUPS).map(k => `<button data-g="${k}" class="${k === g ? "on" : ""}">${GROUP_LABEL[k]}</button>`).join("")}</span></div><div id="bigmap"></div>
      <div class="bar">Solid pins: street or building. Hollow pins: city centre only.</div></div>`;
    app.querySelectorAll("[data-g]").forEach(b => b.onclick = () => go("map", { ...q, g: b.dataset.g }));
    if (!window.L) return;
    const m = L.map("bigmap").setView([14.58, 121.03], 11); tiles(m);
    const pts = [];
    for (const o of list) {
      const mk = L.circleMarker([o.d.lat, o.d.lng], { radius: 6, weight: 2, color: "#0b6e4f", fillColor: "#0b6e4f", fillOpacity: o.precise ? 0.8 : 0 })
        .bindPopup(`<a href="#/org/${encodeURIComponent(o.id)}"><b>${esc(o.name)}</b></a><br>${esc(o.types.join(", "))}<br>${esc(o.d.address || loc(o.d))}`);
      mk.addTo(m); pts.push([o.d.lat, o.d.lng]);
    }
    const ph = pts.filter(([a, b]) => a > 4 && a < 22 && b > 116 && b < 127);
    if (ph.length) m.fitBounds(ph, { maxZoom: 13, padding: [20, 20] });
  }

  /* ---------- about ---------- */
  function about() {
    const M = cache.__manifest || {};
    const ext = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
    app.innerHTML = `<div class="card"><div class="sec"><h3>About StartupPulse</h3>
      <p>StartupPulse is an open directory of Philippine startups, the investors that fund them, and the wider tech, IT-BPM and data industry. It is maintained by Ateneo BUILD for students and researchers as a free alternative to commercial startup databases.</p>
      <p>Startups are shown by default. Companies, universities and associations from the IBPAP, AAP and PSIA member lists can be shown with the <a href="#/orgs?g=others">Companies & institutions</a> filter.</p></div>
      <div class="sec" id="credits"><h3>Data sources and licences</h3>
      <p>Facts come only from public pages that anyone can open without signing in. Every profile has a <b>Sources</b> tab with the page URL and the date it was read. Commercial databases that need an account or restrict reuse are not used as sources; where one was found earlier, it was replaced with a public source or the fact is marked unverified.</p>
      <ul>
        <li><b>Map and geocoded coordinates:</b> © ${ext("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors")}, available under the ${ext("https://opendatacommons.org/licenses/odbl/", "Open Database License (ODbL)")}. Coordinates matched to OpenStreetMap features are derived from that data and are shared under the ODbL. Geocoding was done with ${ext("https://photon.komoot.io", "Photon")} by Komoot (main geocoder) and ${ext("https://nominatim.org", "Nominatim")} (light use, within its usage policy). Map tiles are served by the OpenStreetMap Foundation.</li>
        <li><b>City-centre points:</b> computed from 2023 Philippine city and municipality boundaries (OCHA COD-AB from PSA and NAMRIA, via ${ext("https://github.com/faeldon/philippines-json-maps/releases/tag/2023-4q", "philippines-json-maps 2023-4q")}), licensed ${ext("https://creativecommons.org/licenses/by/3.0/igo/", "CC BY-IGO 3.0")}. These are shown as hollow pins.</li>
        <li><b>Wikidata:</b> some company facts and coordinates come from ${ext("https://www.wikidata.org", "Wikidata")}, released under ${ext("https://creativecommons.org/publicdomain/zero/1.0/", "CC0")}.</li>
        <li><b>Listed-company financials:</b> summarised from public disclosures on ${ext("https://edge.pse.com.ph", "PSE EDGE")} (The Philippine Stock Exchange). Figures are facts restated with a link to each filing; the filings themselves are not copied.</li>
        <li><b>Industry association members:</b> public member directories of ${ext("https://www.ibpap.org", "IBPAP")}, ${ext("https://aap.ph", "AAP")} and ${ext("https://psia.org.ph", "PSIA")}.</li>
        <li><b>Programmes and events:</b> public announcements from IGNITE / Startup World Cup Philippines, StartUp QC (Quezon City Government), Philippine Startup Week (DICT), QBO and IdeaSpace.</li>
        <li><b>Funding rounds and news:</b> public news articles and press releases, linked on each round. Headlines and short summaries only; read the full story at the source.</li>
      </ul>
      <p>Map data © OpenStreetMap contributors (ODbL). Wikidata facts are CC0. Other facts are compiled from the public sources listed on each profile.</p></div>
      <div class="sec" id="privacy"><h3>Privacy notice</h3>
      <p>StartupPulse lists people only in their public business roles (for example founder, CEO or partner) as stated in news reports, company websites, and programme or association announcements. Each person's profile links to those sources. We do not collect or publish personal contact details, home addresses, personal social media profiles, or sensitive personal information. Records are processed for research and education under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).</p>
      <p>If you are listed and want a record corrected or removed, or want to ask about how your information is used, email <a href="mailto:build.jgsom@ateneo.edu">build.jgsom@ateneo.edu</a> with the page link. We act on requests promptly and record the change.</p></div>
      <div class="sec"><h3>Data</h3><p>Data last exported ${esc((M.exported_at || "").slice(0, 10))}. Download the JSON files: ${["companies", "people", "relations", "news", "sources"].map(c => `<a href="data/${c}.json">${c}</a>`).join(" · ")}. If you reuse the map coordinates, keep the OpenStreetMap credit and share them under the ODbL.</p>
      <p>The snapshot used in published research is archived separately (Zenodo, DOI 10.5281/zenodo.25122958) and is not changed by this site. <a href="classic.html">Open the classic view</a>.</p></div></div>`;
    const h = location.hash.split("#")[2]; if (h) document.getElementById(h)?.scrollIntoView();
  }

  $("#topsearch").onsubmit = e => { e.preventDefault(); go("orgs", { g: "all", q: $("#q").value.trim() }); };
  window.addEventListener("hashchange", render);
  Promise.all([load("companies"), load("people"), load("relations"), load("manifest")]).then(([c, p, r, m]) => {
    C = c; P = p; R = r; cache.__manifest = m; prep(); render();
  }).catch(e => { app.innerHTML = `<p class="empty">Could not load the data: ${esc(e.message || e)}</p>`; });
})();
