/* Read-only stand-in for the claude.ai artifact runtime. Serves the page's
   Firestore-style calls from the static files in data/. Writes are refused. */
(function(){
  "use strict";
  const cache = {};
  const load = col => cache[col] ||= fetch(`data/${col}.json`, {cache:"no-cache"})
    .then(r => { if (!r.ok) throw {code:"unavailable", message:`data/${col}.json: HTTP ${r.status}`}; return r.json(); });
  const RO = () => Promise.reject({code:"read_only", message:"This public copy is read-only."});
  const docSnap = (id, d) => ({id, exists: d !== undefined, data: () => d});
  const snap = entries => { const docs = entries.map(([id, d]) => docSnap(id, d));
    return {docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false}, forEach: f => docs.forEach(f)}; };
  const ops = {"==": (a,b) => a === b, "!=": (a,b) => a !== b, "<": (a,b) => a < b, "<=": (a,b) => a <= b, ">": (a,b) => a > b, ">=": (a,b) => a >= b,
    "array-contains": (a,b) => Array.isArray(a) && a.includes(b), "in": (a,b) => Array.isArray(b) && b.includes(a)};
  function query(col, filters = [], order = [], lim = null){
    const run = async () => {
      let e = Object.entries(await load(col)).filter(([, d]) => filters.every(([f, op, v]) => (ops[op] || (() => true))(d?.[f], v)));
      for (const [f, dir] of [...order].reverse()) e.sort((a, b) => { const x = a[1]?.[f] ?? "", y = b[1]?.[f] ?? ""; return (x < y ? -1 : x > y ? 1 : 0) * (dir === "desc" ? -1 : 1); });
      if (lim) e = e.slice(0, lim);
      return snap(e);
    };
    return {
      where: (f, op, v) => query(col, [...filters, [f, op, v]], order, lim),
      orderBy: (f, dir = "asc") => query(col, filters, [...order, [f, dir]], lim),
      limit: n => query(col, filters, order, n),
      get: run,
      onSnapshot(cb, err){ run().then(cb, e => err && err(e)); return () => {}; },
      add: RO, doc: id => docRef(col, id),
    };
  }
  function docRef(col, id){
    const get = async () => { const all = await load(col); return docSnap(id, all[id]); };
    return {id, get, set: RO, update: RO, delete: RO,
      onSnapshot(cb, err){ get().then(cb, e => err && err(e)); return () => {}; }};
  }
  const db = {collection: col => query(col), doc: path => { const [c, i] = path.split("/"); return docRef(c, i); }};
  const downloads = {async save({filename, data}){
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type: "text/csv;charset=utf-8"}));
    const a = Object.assign(document.createElement("a"), {href: url, download: filename}); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000); }};
  const user = {id: async () => null, can: async () => false};
  const impl = {db, downloads, user};
  window.claude = {use: n => impl[n] ? Promise.resolve(impl[n]) : Promise.reject({code: "not_granted"})};
  window.SP_MANIFEST = fetch("data/manifest.json", {cache: "no-cache"}).then(r => r.json()).catch(() => null);
})();
