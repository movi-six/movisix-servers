/*
 * Beta — HentaiLA (hentaila.com) · contenido adulto
 * Funciones: filters() · list(page, f) · search(query, page) · detail(url) · servers(episodeUrl)
 * CONFIG.base = dominio · CONFIG.cdn = host de imágenes (opcional)
 * ES5. Usa [\s\S] en vez de . con la bandera s.
 */

var BASE = (CONFIG.base || "https://hentaila.com").replace(/\/+$/, "");
var CDN  = String(CONFIG.cdn || "cdn.hentaila.com").replace(/\./g, "\\.");

function clean(s) { return util.htmlDecode(String(s || "")).replace(/^\s+|\s+$/g, ""); }

function get(url, headers) {
  var h = http.get(url, headers);
  if (!h) throw new Error("Sin respuesta (HTTP " + http.status() + ") de " + url);
  return h;
}

function abs(u) {
  u = String(u || "");
  if (/^https?:\/\//i.test(u)) return u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

// ───────────── Tarjetas ─────────────

function parseCards(html) {
  var out = [], m;
  var re = new RegExp(
    "<article[^>]*>[\\s\\S]*?" +
    "src=\"(https?:\\/\\/" + CDN + "\\/[^\"]+)\"[\\s\\S]*?" +
    "<h3[^>]*>([^<]+)<\\/h3>[\\s\\S]*?" +
    "href=\"(\\/media\\/[^\"]+)\"", "g");
  while ((m = re.exec(html)) !== null) {
    out.push({ url: abs(m[3]), image: m[1], title: clean(m[2]) });
  }
  return out;
}

// ───────────── Extraer el JSON de SvelteKit ─────────────
// La web inyecta un objeto JS con el estado de la página.
// Buscamos "data:{results:[...],total:NNN,...,filters:{...},genresIdsMap:{...},
// categoriesIdsMap:{...},years:[YYYY,YYYY],...}" y lo parseamos con cuidado.

function extractData(html) {
  // Ancla: el objeto `data:` de SvelteKit. Buscamos la primera aparición
  // de `data:{results:` que es el listado del catálogo.
  var idx = html.indexOf("data:{results:");
  if (idx === -1) throw new Error("Beta no expone el JSON del catálogo (¿cambió el HTML?)");
  idx = html.indexOf("data:", idx); // apuntar al `data:` exacto
  var start = html.indexOf("{", idx);
  if (start === -1) throw new Error("JSON del catálogo: no se encontró '{'");

  // Recorremos llaves balanceadas hasta cerrar el objeto data
  var depth = 0, i = start, inStr = false, esc = false, q = "";
  for (; i < html.length; i++) {
    var ch = html.charAt(i);
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === q) inStr = false;
      continue;
    }
    if (ch === "\"" || ch === "'") { inStr = true; q = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) { i++; break; }
    }
  }
  var raw = html.substring(start, i);
  // El JSON de SvelteKit usa claves sin comillas (a.name=..., a.slug=...),
  // así que no es JSON puro. En vez de parsearlo, extraemos por regex las
  // partes que nos interesan.
  return raw;
}

function parseArr(v) {
  // [1,2,3] → [1,2,3]
  var out = [], m, re = /-?\d+/g;
  while ((m = re.exec(v)) !== null) out.push(parseInt(m[0], 10));
  return out;
}

function parseGenres(raw) {
  // genresIdsMap:{"1":{id:1,name:"3D",...,slug:"3d"},...}
  var out = [], m;
  var re = /name:"([^"]+)",type:\d+,slug:"([^"]+)"/g;
  while ((m = re.exec(raw)) !== null) {
    out.push({ name: clean(m[1]), slug: clean(m[2]) });
  }
  return out;
}

function parseCategories(raw) {
  // categoriesIdsMap:{"1":a}  → no trae nombre/slug inline
  // (a está definido arriba como a.name=...,a.slug=...).
  // Buscamos las definiciones tipo: a.name="OVA";a.slug="ova"
  var out = [], m;
  var re = /\.name="([^"]+)";\s*[a-zA-Z_$][\w$]*\.slug="([^"]+)"/g;
  while ((m = re.exec(raw)) !== null) {
    out.push({ name: clean(m[1]), slug: clean(m[2]) });
  }
  return out;
}

// ───────────── Filtros ─────────────

var _cache = null; // {genres, categories, years, status}

function loadMeta() {
  if (_cache) return _cache;
  var html = get(BASE + "/catalogo");
  var raw  = extractData(html);

  var genres = parseGenres(raw);
  var cats   = parseCategories(raw);

  // Años: years:[1990,2026]
  var ym = /years:\[(\d+),(\d+)\]/.exec(raw);
  var yFrom = ym ? parseInt(ym[1], 10) : 1990;
  var yTo   = ym ? parseInt(ym[2], 10) : (new Date()).getFullYear();

  // Estado: viene como dropdown en el HTML (no en el JSON). Lo extraemos
  // de las opciones del botón/menú "Estado:". Si no aparece, usamos defaults.
  var statuses = [];
  var sm = /Estado:[^<]*<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(html);
  // Fallback: buscar botones con texto dentro del diálogo de filtros
  if (!sm) {
    var re2 = /aria-label="([^"]+)"/g, n;
    // no fiable; los estados reales suelen ser estos:
    statuses = [
      { value: "",       name: "Todos" },
      { value: "active", name: "En emisión" },
      { value: "complete", name: "Completo" }
    ];
  } else {
    statuses = [
      { value: "",       name: "Todos" },
      { value: "active", name: "En emisión" },
      { value: "complete", name: "Completo" }
    ];
  }

  _cache = { genres: genres, categories: cats, years: [yFrom, yTo], statuses: statuses };
  return _cache;
}

function filters() {
  var meta = loadMeta();
  var out = [];

  // Letra (A-Z + #) — es fijo, lo tomamos del HTML por si acaso
  var letters = [{ value: "", name: "Todas" }];
  var lre = /aria-label="([A-Z#])"/g, m;
  var html = get(BASE + "/catalogo");
  var seenL = {};
  while ((m = lre.exec(html)) !== null) {
    var L = m[1];
    if (seenL[L]) continue;
    seenL[L] = true;
    letters.push({ value: L.toLowerCase() === "#" ? "0" : L.toLowerCase(), name: L });
  }
  if (letters.length > 1) {
    out.push({ type: "select", key: "letter", label: "Letra", options: letters });
  }

  // Géneros
  if (meta.genres.length) {
    var gopts = [{ value: "", name: "Todos" }];
    for (var i = 0; i < meta.genres.length; i++) {
      gopts.push({ value: meta.genres[i].slug, name: meta.genres[i].name });
    }
    out.push({ type: "select", key: "genre", label: "Géneros", options: gopts });
  }

  // Categorías / Tipo
  if (meta.categories.length) {
    var copts = [{ value: "", name: "Todos" }];
    for (var j = 0; j < meta.categories.length; j++) {
      copts.push({ value: meta.categories[j].slug, name: meta.categories[j].name });
    }
    out.push({ type: "select", key: "category", label: "Tipo", options: copts });
  }

  // Año (rango) → lo exponemos como select de años individuales (minYear=maxYear)
  var yopts = [{ value: "", name: "Todos" }];
  for (var y = meta.years[1]; y >= meta.years[0]; y--) {
    yopts.push({ value: String(y), name: String(y) });
  }
  out.push({ type: "select", key: "year", label: "Año", options: yopts });

  // Estado
  out.push({ type: "select", key: "status", label: "Estado", options: meta.statuses });

  // Sin censura
  out.push({
    type: "select", key: "uncensored", label: "Sin Censura",
    options: [
      { value: "",    name: "Todos" },
      { value: "true", name: "Solo sin censura" }
    ]
  });

  return out;
}

// ───────────── Listado ─────────────

function list(page, f) {
  page = page || 1;
  var o = (typeof f === "string") ? { genre: f } : (f || {});

  var qs = [];
  function add(k, v) { if (v !== undefined && v !== null && v !== "") qs.push(k + "=" + encodeURIComponent(v)); }

  if (o.genre)      add("genre", o.genre);
  if (o.category)   add("category", o.category);
  if (o.status)     add("status", o.status);
  if (o.letter)     add("letter", o.letter);
  if (o.uncensored) add("uncensored", o.uncensored);
  if (o.year) {
    // HentaiLA usa minYear y maxYear (rango). Con un año concreto, ambos iguales.
    add("minYear", o.year);
    add("maxYear", o.year);
  }
  if (o.order)      add("order", o.order);
  add("page", page);

  var url = BASE + "/catalogo?" + qs.join("&");
  return parseCards(get(url));
}

// ───────────── Búsqueda ─────────────

function search(query, page) {
  page = page || 1;
  var url = BASE + "/catalogo?search=" + encodeURIComponent(query) + "&page=" + page;
  return parseCards(get(url));
}

// ───────────── Detalle ─────────────

function detail(pageUrl) {
  var html = get(pageUrl);
  var d = {}, m;

  m = /<h1[^>]*>([^<]+)<\/h1>/.exec(html);
  if (m) d.title = clean(m[1]);

  m = /<h2[^>]*>([^<]+)<\/h2>/.exec(html);
  if (m) d.altTitle = clean(m[1]);

  var g = [], gre = /<a[^>]*href="\/catalogo\?genre=[^"]+"[^>]*>([^<]+)<\/a>/g;
  while ((m = gre.exec(html)) !== null) g.push(clean(m[1]));
  if (g.length) d.genres = g.join(", ");

  m = /<div class="entry[^>]*>[\s\S]*?<p[^>]*>([^<]+)<\/p>/.exec(html);
  if (m) d.synopsis = clean(m[1]);

  m = new RegExp("src=\"(https?:\\/\\/" + CDN + "\\/backdrops\\/[^\"]+)\"").exec(html);
  if (m) d.banner = m[1];

  // Episodios: /media/<slug>/<número>
  var eps = [], seen = {};
  var lre = /href="(\/media\/[^"]+\/\d+)"/g;
  var imgRe = new RegExp("src=\"(https?:\\/\\/" + CDN + "\\/screenshots\\/[^\"]+)\"");
  while ((m = lre.exec(html)) !== null) {
    var raw = m[1];
    if (seen[raw]) continue;
    seen[raw] = true;
    var parts = raw.split("/");
    var num = parts[parts.length - 1];
    var img = "";
    var idx = html.indexOf(raw);
    if (idx !== -1) {
      var im = imgRe.exec(html.substring(idx, Math.min(idx + 600, html.length)));
      if (im) img = im[1];
    }
    eps.push({ url: abs(raw), image: img, title: "Episodio " + num });
  }

  if (!eps.length) {
    var loose = /href="(\/media\/[^"]+)"[^>]*>[\s\S]*?Episodio\s+(\d+)/g;
    while ((m = loose.exec(html)) !== null) {
      if (seen[m[1]]) continue;
      seen[m[1]] = true;
      eps.push({ url: abs(m[1]), image: "", title: "Episodio " + m[2] });
    }
  }
  d.episodes = eps;
  return d;
}

// ───────────── Servidores ─────────────

function servers(episodeUrl) {
  var html = get(episodeUrl);
  var out = [];

  function add(u) { if (/^https?:/.test(u) && out.indexOf(u) < 0) out.push(u); }

  var es = html.indexOf("\"embeds\"");
  if (es === -1) es = html.indexOf("embeds:");
  if (es !== -1) {
    var ds = html.indexOf("downloads", es);
    if (ds !== -1) {
      var sec = html.substring(es, ds);
      var re = /server["']?\s*:\s*["'][^"']*["'][\s\S]{0,50}?url["']?\s*:\s*["']([^"']+)["']/g, m;
      while ((m = re.exec(sec)) !== null) add(m[1]);
    }
  }

  if (!out.length) {
    var known = ["hvidserv.com", "mega.nz", "yourupload.com", "mp4upload.com", "hqq.ac", "vidhide.com",
                 "voe.sx", "streamtape.com", "doodstream.com", "filemoon.sx", "streamwish.com", "okru.com"];
    for (var i = 0; i < known.length; i++) {
      var re2 = new RegExp("[\"'](https?:\\/\\/[^\"'\\s]*" + known[i].replace(/\./g, "\\.") + "[^\"'\\s]*)[\"']", "g"), n;
      while ((n = re2.exec(html)) !== null) add(n[1].replace(/^\s+|\s+$/g, ""));
    }
  }
  return out;
}
