var BASE = (CONFIG.base || "").replace(/\/+$/, "");

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
         "AppleWebKit/537.36 (KHTML, like Gecko) " +
         "Chrome/126.0.0.0 Safari/537.36";

function clean(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/^\s+|\s+$/g, "");
}

function decodeUrlEntities(u) {
  return String(u || "")
    .replace(/&#0*38;/g, "&")
    .replace(/&#0*39;/g, "'")
    .replace(/&#x0*26;/gi, "&")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*47;/g, "/")
    .replace(/&nbsp;/g, " ");
}

function abs(u) {
  u = decodeUrlEntities(String(u || "")).replace(/^\s+|\s+$/g, "");
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

function imgSrc(html) {
  var d = /<img[^>]*?data-src="([^"]+)"/i.exec(html);
  if (d && d[1] && d[1].indexOf("data:image") < 0) return decodeUrlEntities(d[1]);
  var dl = /<img[^>]*?data-lazy-src="([^"]+)"/i.exec(html);
  if (dl && dl[1] && dl[1].indexOf("data:image") < 0) return decodeUrlEntities(dl[1]);
  var m = /<img[^>]*?\bsrc\s*=\s*"([^"]+)"/i.exec(html);
  if (m && m[1] && m[1].indexOf("data:image") < 0) return decodeUrlEntities(m[1]);
  var bg = /background-image\s*:\s*url\(['"]?([^'"\)]+)['"]?\)/i.exec(html);
  if (bg && bg[1]) return decodeUrlEntities(bg[1]);
  var ss = /<img[^>]*?srcset="([^"]+)"/i.exec(html);
  if (ss && ss[1]) {
    var first = ss[1].split(",")[0].trim().split(" ")[0];
    if (first && first.indexOf("data:image") < 0) return decodeUrlEntities(first);
  }
  return "";
}

function posterUrl(articleHtml) {
  var raw = imgSrc(articleHtml);
  if (!raw) return "";
  return abs(raw);
}

function get(url, headers) {
  var h = headers || {};
  if (!h["User-Agent"]) h["User-Agent"] = UA;
  var body = http.get(url, h);
  if (!body) throw new Error("Sin respuesta de " + url);
  return body;
}

function parseCard(articleHtml) {
  var aMatch = /<a[^>]*href="([^"]+)"[^>]*class="[^"]*group[^"]*"/i.exec(articleHtml);
  if (!aMatch) aMatch = /<a[^>]*class="[^"]*group[^"]*"[^>]*href="([^"]+)"/i.exec(articleHtml);
  if (!aMatch) aMatch = /<a[^>]*href="([^"]+)"/i.exec(articleHtml);
  if (!aMatch) return null;
  var href = abs(aMatch[1]);

  var tMatch = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(articleHtml);
  if (!tMatch) tMatch = /alt="([^"]+)"/i.exec(articleHtml);
  if (!tMatch) return null;
  var title = clean(tMatch[1]);
  if (!title) return null;

  var poster = posterUrl(articleHtml);

  var isMovie = href.indexOf("/ver/") >= 0 && href.indexOf("episodio") < 0;
  return {
    title:  title,
    url:    href,
    image:  poster,
    year:   "",
    type:   isMovie ? "pelicula" : "serie",
    kind:   isMovie ? "movie" : "serie",
    rating: ""
  };
}

function extractCards(html) {
  var out = [], pos = 0;
  var openRe = /<a\b[^>]*class="[^"]*\bgroup\b[^"]*"[^>]*>/gi;
  while (true) {
    openRe.lastIndex = pos;
    var m = openRe.exec(html);
    if (!m) break;
    var start = m.index;
    var inner = m.index + m[0].length;
    var closeRe = /<\/a>/gi;
    closeRe.lastIndex = inner;
    var c = closeRe.exec(html);
    if (!c) break;
    out.push(html.substring(start, c.index + c[0].length));
    pos = c.index + c[0].length;
  }
  return out;
}

function extractGenres(html) {
  var out = [], m;
  var re = /<a[^>]*href="([^"]*\/(?:genero|tag|category)\/[^"]*)"[^>]*>([^<]+)<\/a>/gi;
  while ((m = re.exec(html)) !== null) {
    var url = abs(m[1]);
    var name = clean(m[2]);
    if (name && !out.some(function (g) { return g.url === url; })) {
      out.push({ url: url, name: name });
    }
  }
  return out;
}

function filters() {
  var html = "";
  try { html = get(BASE + "/explorar/"); } catch (e) {}

  var genres = extractGenres(html);
  var genreOpts = [{ value: "", name: "Todos" }];
  for (var i = 0; i < genres.length; i++) {
    var slug = genres[i].url.replace(BASE, "").replace(/^\/+|\/+$/g, "");
    genreOpts.push({ value: slug, name: genres[i].name });
  }

  var out = [
    {
      type: "select",
      key: "categoria",
      label: "Tipo",
      options: [
        { value: "",          name: "Todos" },
        { value: "pelicula",  name: "Películas" },
        { value: "serie",     name: "Series" }
      ]
    }
  ];

  if (genreOpts.length > 1) {
    out.push({
      type: "select",
      key: "genero",
      label: "Género",
      options: genreOpts
    });
  }

  return out;
}

function list(page, f) {
  page = page || 1;
  var o = (typeof f === "string") ? { genero: f } : (f || {});
  var genero = String(o.genero || "").replace(/^\/+|\/+$/g, "");
  var categoria = String(o.categoria || "").toLowerCase();

  var url;
  if (genero) {
    url = page === 1 ? BASE + "/" + genero + "/" : BASE + "/" + genero + "/?page=" + page;
  } else {
    url = page === 1 ? BASE + "/explorar/" : BASE + "/explorar/?page=" + page;
  }

  var html = get(url);
  var links = extractCards(html);
  var cards = [];
  for (var i = 0; i < links.length; i++) {
    var c = parseCard(links[i]);
    if (!c) continue;
    if (categoria === "pelicula" && c.type !== "pelicula") continue;
    if (categoria === "serie" && c.type !== "serie") continue;
    cards.push(c);
  }
  return cards;
}

function home(page) { return list(page, {}); }

function search(query, page) {
  var url = BASE + "/buscar/?q=" + encodeURIComponent(query);
  var html = get(url);
  var links = extractCards(html);
  var cards = [];
  for (var i = 0; i < links.length; i++) {
    var c = parseCard(links[i]);
    if (c) cards.push(c);
  }
  return cards;
}

function detail(pageUrl) {
  var html = get(pageUrl);

  var tMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  var title = tMatch ? clean(tMatch[1]) : "";

  var dMatch = /<div[^>]*class="[^"]*\b(?:description|sinopsis|synopsis)\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
  var plot = "";
  if (dMatch) {
    var pM = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(dMatch[1]);
    plot = pM ? clean(pM[1]) : clean(dMatch[1]);
  } else {
    var pAny = /<p[^>]*>([\s\S]{40,})<\/p>/i.exec(html);
    if (pAny) plot = clean(pAny[1]);
  }

  var posterMatch = /<img[^>]*?src="([^"]+)"/i.exec(html);
  var poster = posterMatch ? abs(posterMatch[1]) : "";

  var bgMatch = /background-image\s*:\s*url\(['"]?([^'"\)]+)['"]?\)/i.exec(html);
  var backdrop = bgMatch ? abs(bgMatch[1]) : poster;

  var genres = [];
  var gre = /<a[^>]*href="[^"]*\/(?:genero|tag|category)\/[^"]*"[^>]*>([^<]+)<\/a>/gi;
  var g;
  while ((g = gre.exec(html)) !== null) {
    var gen = clean(g[1]);
    if (gen && genres.indexOf(gen) < 0) genres.push(gen);
  }

  var isMovie = pageUrl.indexOf("/ver/") >= 0 && pageUrl.indexOf("episodio") < 0;

  var d = {
    title:    title,
    year:     "",
    image:    poster,
    banner:   backdrop,
    synopsis: plot,
    genres:   genres.join(", "),
    rating:   "",
    isSeries: !isMovie
  };

  if (isMovie) {
    d.episodes = [{ url: pageUrl, title: "Ver película", image: poster }];
  } else {
    var seriesUrl = pageUrl.replace(/\/ver\//, "/serie/").replace(/-episodio-\d+\/?$/, "/");
    var seriesHtml = html;
    try { seriesHtml = get(seriesUrl); } catch (e) {}

    var epLinks = [];
    var ere = /<a[^>]*href="([^"]*episodio[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    var em;
    while ((em = ere.exec(seriesHtml)) !== null) {
      var epUrl = abs(em[1]);
      var epTitle = clean(em[2]) || "Episodio";
      if (epLinks.some(function (x) { return x.url === epUrl; })) continue;
      epLinks.push({
        url:     epUrl,
        title:   epTitle,
        image:   "",
        season:  1,
        episode: epLinks.length + 1
      });
    }
    if (!epLinks.length) {
      d.episodes = [{ url: pageUrl, title: "Ver episodio", image: poster }];
    } else {
      d.seasons = groupBySeason(epLinks);
    }
  }
  return d;
}

function groupBySeason(episodes) {
  var order = [], byKey = {};
  for (var i = 0; i < episodes.length; i++) {
    var ep = episodes[i];
    var key = "Temporada " + (ep.season || 1);
    if (!byKey[key]) { byKey[key] = []; order.push(key); }
    byKey[key].push(ep);
  }
  var out = [];
  for (var j = 0; j < order.length; j++) {
    out.push({ title: order[j], episodes: byKey[order[j]] });
  }
  return out;
}

function extractVideoUrl(html, baseUrl) {
  if (!html) return "";
  var patterns = [
    /["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i,
    /["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i,
    /file\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /src\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /<source[^>]*src="([^"]+\.(?:m3u8|mp4)[^"]*)"/i,
    /<video[^>]*src="([^"]+)"/i,
    /data-src="([^"]+\.(?:m3u8|mp4)[^"]*)"/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = patterns[i].exec(html);
    if (m && m[1]) {
      var u = m[1];
      if (/^https?:\/\//i.test(u)) return u;
      if (u.indexOf("//") === 0) return "https:" + u;
      if (u.charAt(0) === "/") {
        var baseDomain = /^(https?:\/\/[^\/]+)/i.exec(baseUrl);
        if (baseDomain) return baseDomain[1] + u;
      }
    }
  }
  return "";
}

function servers(episodeUrl) {
  var html;
  try { html = get(episodeUrl, { "Referer": BASE + "/" }); }
  catch (e) { return []; }

  var iframes = [], m;
  var re = /<iframe[^>]*?(?:data-src|src)="([^"]+)"/gi;
  while ((m = re.exec(html)) !== null) {
    var u = abs(m[1]);
    if (u && u !== BASE + "/" && u !== BASE) iframes.push(u);
  }

  var out = [];
  for (var i = 0; i < iframes.length; i++) {
    var frameUrl = iframes[i];

    var resp = "";
    try { resp = get(frameUrl, { "Referer": episodeUrl }); }
    catch (e) { resp = ""; }

    var videoUrl = extractVideoUrl(resp, frameUrl);

    if (videoUrl) {
      out.push({
        name:     "HentaiPlayer",
        url:      videoUrl,
        quality:  "HD",
        language: "Latino",
        headers:  { "Referer": frameUrl }
      });
    } else {
      out.push({
        name:     "HentaiPlayer",
        url:      frameUrl,
        quality:  "HD",
        language: "Latino"
      });
    }
  }
  return out;
    }
