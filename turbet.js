/*
 * Turbet — hentaijk.com (H-Animes, adulto)
 * list · search · detail (episodios vía AJAX paginado) · servers
 * 100% HTTP. Cookie de sesión + token CSRF.
 */
var BASE = (CONFIG.base || "").replace(/\/+$/, "");
var EPS_PER_PAGE = 12;

function clean(s) { return util.htmlDecode(String(s || "")).replace(/^\s+|\s+$/g, ""); }
function get(url, headers) {
  var h = http.get(url, headers);
  if (!h) throw new Error("Sin respuesta (HTTP " + http.status() + ") de " + url);
  return h;
}
function abs(u) {
  u = String(u || "");
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}
function lastSegment(u) {
  u = String(u).split("?")[0].replace(/\/+$/, "");
  return u.substring(u.lastIndexOf("/") + 1);
}
function epNum(s) {
  var m, last = -1, re = /(\d+)/g;
  while ((m = re.exec(String(s || ""))) !== null) last = parseInt(m[1], 10);
  return last;
}

/* =========================================================
 * CARDS — válido para /directorio y /buscar/{q}
 * home:    <div class="col-6 ... mb-4">
 * search:  <div class="col-6 ... mb-4 dir1" data-g="...">
 * home meta:    <span><i class="bi bi-eye-fill mr-1"></i>4K views · OVA</span>
 * search meta:  <span>OVA</span>
 * ========================================================= */
var CARD = /<div class="col-6 col-sm-4 col-md-3 col-xl-2 mb-4[^"]*"[^>]*>\s*<a href="([^"]+)" class="dir-card">\s*<div class="dir-thumb">\s*<img\s+src="([^"]+)"[^>]*alt="([^"]*)"[^>]*\/?>\s*(?:<span class="dir-rating-badge">[\s\S]*?<\/span>)?\s*<\/div>\s*<div class="dir-card-body">\s*<h2 class="dir-card-title[^"]*"[^>]*>([\s\S]*?)<\/h2>\s*<div class="dir-card-meta">\s*<span>([\s\S]*?)<\/span>\s*<\/div>\s*(?:<div class="dir-card-submeta">([\s\S]*?)<\/div>)?/g;

function parseCards(html) {
  var out = [], m, re = new RegExp(CARD.source, "g");
  while ((m = re.exec(html)) !== null) {
    var metaRaw = clean(m[5]).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    var kind = "serie", views = "";
    var parts = metaRaw.split("·");
    if (parts.length > 1) {
      views = parts[0].replace(/\s*views?$/i, "").trim();
      kind  = parts[parts.length - 1].trim().toLowerCase();
    } else {
      kind = metaRaw.toLowerCase() || "serie";
    }
    out.push({
      url: abs(m[1]),
      image: abs(m[2]),
      title: clean(m[4]) || clean(m[3]),
      status: clean(m[6] || ""),
      kind: kind,
      views: views
    });
  }
  return out;
}

/* =========================================================
 * LIST — /directorio?p=N
 * ========================================================= */
function list(page) {
  page = page || 1;
  var html = get(page === 1 ? BASE + "/directorio" : BASE + "/directorio?p=" + page);
  var items = parseCards(html);
  if (!items.length) log("list(): 0 cards en /directorio?p=" + page);
  return items;
}

/* =========================================================
 * SEARCH — GET /buscar/{query}   (path, no query-string)
 * ========================================================= */
function search(query, page) {
  page = page || 1;
  var url = BASE + "/buscar/" + encodeURIComponent(query) + (page > 1 ? "?p=" + page : "");
  var html = get(url);
  var items = parseCards(html);
  if (!items.length) log("search(): 0 cards en " + url + " (" + html.length + " chars)");
  return items;
}

/* =========================================================
 * FILTERS — selects reales de /directorio
 * ========================================================= */
function readSelect(html, name, label) {
  var sel = new RegExp('<select[^>]*name="' + name + '"[^>]*>([\\s\\S]*?)<\\/select>', "i").exec(html);
  if (!sel) return { type: "select", key: name, label: label, options: [{ value: "", name: "Todos" }] };
  var opts = [{ value: "", name: "Todos" }], seen = {}, m;
  var re = /<option[^>]*value="([^"]*)"[^>]*>([^<]*)<\/option>/g;
  while ((m = re.exec(sel[1])) !== null) {
    var v = clean(m[1]);
    if (!v || seen[v]) continue;
    seen[v] = true;
    opts.push({ value: v, name: clean(m[2]) || v });
  }
  return { type: "select", key: name, label: label, options: opts };
}

function filters() {
  var html = get(BASE + "/directorio");
  return [
    { type: "note", label: "Filtros del directorio" },
    readSelect(html, "filtro",  "Ordenar por"),
    readSelect(html, "genero",  "Género"),
    readSelect(html, "letra",   "Letra"),
    readSelect(html, "estado",  "Estado"),
    readSelect(html, "fecha",   "Año"),
    readSelect(html, "orden",   "Orden")
  ];
}

/* =========================================================
 * HELPERS detail
 * ========================================================= */
function extractAnimeId(html) {
  var m = /data-anime="(\d+)"/.exec(html)
       || /\/ajax\/votado\/(\d+)/.exec(html)
       || /\/ajax\/episodes\/(\d+)\//.exec(html)
       || /\/ajax\/search_episode\/(\d+)\//.exec(html)
       || /anime_id\s*[:=]\s*['"]?(\d+)/i.exec(html);
  return m ? m[1] : null;
}
function extractCsrf(html) {
  var m = /<meta\s+name="csrf-token"\s+content="([^"]+)"/.exec(html)
       || /var\s+token\s*=\s*['"]([^'"]+)['"]/.exec(html);
  return m ? m[1] : "";
}
function extractViewToken(html) {
  var m = /var\s+token_view\s*=\s*"([^"]+)"/.exec(html);
  return m ? m[1] : "";
}
function buildCdnThumb(html) {
  var m = /src="(https:\/\/[^"]+\/(?:assets\/)?images\/animes\/image\/[^"?]+\.(?:jpg|jpeg|png|webp)[^"]*)"/.exec(html);
  if (!m) return "";
  var raw = m[1].split("?")[0];
  var t = raw.replace(/\/(?:assets\/)?images\/animes\/image\//, "/assets/images/animes/video/image_thumb/");
  var ls = t.lastIndexOf("/");
  return ls > 0 ? t.substring(0, ls + 1) : "";
}

/* =========================================================
 * EPISODIOS (AJAX paginado)
 * ========================================================= */
function fetchEpisodesPage(animeId, page, csrf, animeUrl) {
  var res = http.post(BASE + "/ajax/episodes/" + animeId + "/" + page,
    "_token=" + encodeURIComponent(csrf || ""), {
      "X-Requested-With": "XMLHttpRequest",
      "Accept": "application/json, text/javascript, */*; q=0.01",
      "Origin": BASE,
      "Referer": animeUrl || (BASE + "/"),
      "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"
    });
  res = String(res || "").replace(/^\s+|\s+$/g, "");
  if (!res || res === "null") return null;
  return JSON.parse(res);
}

function parseEpisodePage(data, slug, animeImage, cdnThumb, out) {
  for (var i = 0; i < data.length; i++) {
    var it = data[i];
    var number = parseInt(it.number, 10) || 0;
    var image = String(it.image || "");
    var finalImage = (image.length > 10 && cdnThumb) ? (cdnThumb + image) : (animeImage || "");
    out.push({
      number: String(number),
      title: "Episodio " + number,
      url: BASE + "/" + slug + "/" + number + "/",
      image: finalImage,
      id: String(it.id || "")
    });
  }
}

/* =========================================================
 * DETAIL — página /{slug}/
 * ========================================================= */
function detail(animeUrl) {
  var html = get(animeUrl), m;
  var d = { isSeries: true, episodes: [] };

  /* título */
  m = /<h1 class="anid-title">([^<]+)<\/h1>/.exec(html);
  if (!m) m = /<div class="anime_info">[\s\S]*?<h3>([^<]+)<\/h3>/.exec(html);
  if (!m) m = /<meta property="og:title" content="([^"]+?)\s*-\s*hentai/i.exec(html);
  if (m) d.title = clean(m[1]);

  /* alt title */
  m = /<p class="anid-alt-title">([^<]+)<\/p>/.exec(html);
  if (m) d.altTitle = clean(m[1]);

  /* sinopsis */
  m = /<h2 class="anid-card-title">Sinopsis<\/h2>\s*<p[^>]*class="[^"]*anid-synopsis[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  if (!m) m = /<p class="scroll anid-synopsis[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  if (m) d.synopsis = clean(m[1].replace(/<[^>]+>/g, ""));

  /* géneros */
  var gs = [], gre = /<a href="[^"]*\/genero\/[^"]+" class="anid-genre-pill">([^<]+)<\/a>/g;
  while ((m = gre.exec(html)) !== null) gs.push(clean(m[1]));
  if (gs.length) d.genres = gs.join(", ");

  /* poster */
  var og = /<meta property="og:image" content="([^"]+)"/.exec(html);
  if (og) d.poster = og[1];
  if (!d.poster) {
    m = /<img src="([^"]+)" alt="[^"]*" class="anid-poster-img"/.exec(html);
    if (m) d.poster = m[1];
  }

  /* tipo + rating */
  m = /<div class="anid-meta-line">[\s\S]*?<span>([^<]+)<\/span>/.exec(html);
  if (m) d.kind = clean(m[1]);
  m = /<div class="anid-rating-row">[\s\S]*?<strong>([^<]+)<\/strong>/.exec(html);
  if (m) d.rating = clean(m[1]);

  /* info table */
  var info = {}, ire = /<li[^>]*>\s*<span>\s*([^<]+?)\s*<\/span>\s*<strong>([\s\S]*?)<\/strong>\s*<\/li>/g;
  while ((m = ire.exec(html)) !== null) {
    var k = clean(m[1]), v = clean(m[2].replace(/<[^>]+>/g, ""));
    if (k) info[k] = v;
  }
  if (Object.keys(info).length) d.info = info;

  /* friends */
  var friends = [], fre = /<div class="profile-name">([^<]+)<\/div>\s*<div class="text-muted profile-points">([^<]*)<\/div>/g;
  while ((m = fre.exec(html)) !== null) friends.push({ user: clean(m[1]), tag: clean(m[2]) });
  if (friends.length) d.friends = friends;

  /* relacionados */
  var rels = [], rre = /<a href="([^"]+)" class="anid-rel-link">([^<]+)<\/a>/g;
  while ((m = rre.exec(html)) !== null) rels.push({ url: abs(m[1]), title: clean(m[2]) });
  if (rels.length) d.related = rels;

  /* episodios (AJAX) */
  var animeId = extractAnimeId(html);
  var csrf = extractCsrf(html);
  if (!animeId) throw new Error("No se encontró animeId en " + animeUrl);

  var cdnThumb = buildCdnThumb(html);
  var normUrl = /\/$/.test(animeUrl) ? animeUrl : animeUrl + "/";
  var slug = animeUrl.replace(BASE + "/", "").replace(/\/+$/, "");
  var animeImage = d.poster || "";

  try {
    var first = fetchEpisodesPage(animeId, 1, csrf, normUrl);
    if (first && first.data) {
      parseEpisodePage(first.data, slug, animeImage, cdnThumb, d.episodes);
      var total = parseInt(first.total, 10) || 0;
      var pages = Math.ceil(total / EPS_PER_PAGE);
      for (var p = 2; p <= pages; p++) {
        try {
          var pg = fetchEpisodesPage(animeId, p, csrf, normUrl);
          if (pg && pg.data) parseEpisodePage(pg.data, slug, animeImage, cdnThumb, d.episodes);
        } catch (e) { log("ep página " + p + ": " + e); }
      }
    }
  } catch (e) {
    log("detail(): fallo cargando episodios: " + e);
  }

  if (d.episodes.length > 1) {
    var a = epNum(d.episodes[0].number), b = epNum(d.episodes[d.episodes.length - 1].number);
    if (a > b && a !== -1) d.episodes.reverse();
  }

  return d;
}

/* =========================================================
 * SANITIZE + SERVERS
 * ========================================================= */
function sanitize(url) {
  if (!url) return null;
  url = String(url).replace(/^\s+|\s+$/g, "");
  if (!url) return null;
  if (/doodstream\.com/i.test(url)) url = url.replace(/doodstream\.com/gi, "d-s.io");
  if (/bysekoze\.com/i.test(url)) url = url.replace(/bysekoze\.com/gi, "filemoon.sx");
  if (/sendvid\.com/i.test(url)) {
    var s1 = lastSegment(url);
    if (s1) url = "https://sendvid.com/embed/" + s1;
  }
  if (/filemoon\.sx/i.test(url)) {
    var s2 = lastSegment(url);
    if (s2) url = "https://filemoon.sx/bkg/" + s2;
  }
  var low = url.toLowerCase();
  if (low.indexOf("mxdrop") >= 0 || low.indexOf("listeamed") >= 0 || low.indexOf("mixdrop") >= 0 ||
      low.indexOf("mojon") >= 0 || low.indexOf("fembed") >= 0 || low.indexOf("videobin") >= 0 ||
      low.indexOf("embedv") >= 0 || low.indexOf("mediafire") >= 0 || low.indexOf("javascript:") >= 0) return null;
  return url;
}

function servers(episodeUrl) {
  var html = get(episodeUrl), out = [], m;

  /* 1) var servers = [...] con "remote":"<base64>" */
  var sm = /var servers\s*=\s*(\[[\s\S]*?\]);/.exec(html);
  if (sm) {
    var re = /"remote":"([^"]+)"/g;
    while ((m = re.exec(sm[1])) !== null) {
      try {
        var u = sanitize(util.b64decode(m[1]));
        if (u) out.push(u);
      } catch (e) {}
    }
  }

  /* 2) fallback: iframes */
  if (!out.length) {
    var ire = /<iframe[^>]+src=['"]([^'"]+)['"]/g;
    while ((m = ire.exec(html)) !== null) {
      var s = sanitize(m[1]);
      if (s) out.push(s);
    }
  }

  /* 3) fallback: data-player base64 */
  if (!out.length) {
    var pre = /data-player="([^"]+)"/g;
    while ((m = pre.exec(html)) !== null) {
      try {
        var up = sanitize(util.b64decode(m[1]));
        if (up) out.push(up);
      } catch (e) {}
    }
  }

  return out;
    }
