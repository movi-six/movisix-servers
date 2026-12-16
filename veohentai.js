var BASE = (CONFIG.base || "https://veohentai.com").replace(/\/+$/, "");

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
         "AppleWebKit/537.36 (KHTML, like Gecko) " +
         "Chrome/126.0.0.0 Safari/537.36";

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

function stripTags(s) {
  return String(s || "").replace(/<[^>]*>/g, " ");
}

function clean(s) {
  s = decodeUrlEntities(stripTags(s));
  return s.replace(/\s+/g, " ").trim();
}

function cleanTitle(s) {
  s = clean(s);
  s = s.replace(/\s+-\s*【.*$/i, "");
  s = s.replace(/\s*Episodio\s*\d+\s*$/i, "");
  s = s.replace(/\s*Cap[ií]tulo\s*\d+\s*$/i, "");
  return s.trim();
}

function abs(u) {
  u = decodeUrlEntities(String(u || "")).trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

function absWithBase(u, baseDomain) {
  u = decodeUrlEntities(String(u || "")).trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (!baseDomain) return abs(u);
  return baseDomain + (u.charAt(0) === "/" ? u : "/" + u);
}

function get(url, headers) {
  var h = headers || {};
  if (!h["User-Agent"]) h["User-Agent"] = UA;
  var body = http.get(url, h);
  if (!body) throw new Error("Sin respuesta de " + url);
  return body;
}

function firstSrc(html) {
  if (!html) return "";
  var m = /<img[^>]*?\bsrc\s*=\s*"([^"]+)"/i.exec(html);
  if (m && m[1] && m[1].indexOf("data:image") < 0) return abs(m[1]);
  m = /<img[^>]*?data-src="([^"]+)"/i.exec(html);
  if (m && m[1]) return abs(m[1]);
  return "";
}

function parseCard(articleHtml) {
  var aMatch = /<a[^>]*href="([^"]+)"[^>]*class="[^"]*group[^"]*"/i.exec(articleHtml);
  if (!aMatch) aMatch = /<a[^>]*class="[^"]*group[^"]*"[^>]*href="([^"]+)"/i.exec(articleHtml);
  if (!aMatch) aMatch = /<a[^>]*href="([^"]+)"/i.exec(articleHtml);
  if (!aMatch) return null;
  var href = abs(aMatch[1]);

  var title = "";
  var h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(articleHtml);
  if (h3) title = cleanTitle(h3[1]);
  if (!title) {
    var alt = /<img[^>]*alt="([^"]+)"/i.exec(articleHtml);
    if (alt) title = cleanTitle(alt[1]);
  }
  if (!title) return null;

  var poster = firstSrc(articleHtml);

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
  var re = /<a[^>]*href="([^"]*\/genero\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = re.exec(html)) !== null) {
    var url = abs(m[1]);
    var name = clean(m[2]).replace(/\d+$/, "").trim();
    if (name && !out.some(function (g) { return g.url === url; })) {
      out.push({ url: url, name: name });
    }
  }
  return out;
}

function filters() {
  var html = "";
  try { html = get(BASE + "/generos/"); } catch (e) {
    try { html = get(BASE + "/explorar/"); } catch (e2) {}
  }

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

  var title = "";
  var h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1) title = cleanTitle(h1[1]);
  if (!title) {
    var og = /<meta[^>]*property="og:title"[^>]*content="([^"]+)"/i.exec(html);
    if (og) title = cleanTitle(og[1]);
  }

  var plot = "";
  var metaDesc = /<meta[^>]*name="description"[^>]*content="([^"]+)"/i.exec(html);
  if (metaDesc && metaDesc[1]) {
    plot = clean(metaDesc[1]);
  }
  if (!plot) {
    var allP = html.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [];
    for (var pi = 0; pi < allP.length; pi++) {
      var txt = clean(allP[pi]);
      if (txt.length > 80 &&
          txt.indexOf("Ver Hentai") !== 0 &&
          txt.indexOf("Navegaci") < 0 &&
          txt.indexOf("@context") < 0 &&
          txt.indexOf("Registrar") < 0) {
        plot = txt;
        break;
      }
    }
  }

  var poster = "";
  var ogImg = /<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(html);
  if (ogImg && ogImg[1]) poster = abs(ogImg[1]);
  if (!poster) {
    var posterImg = /<img[^>]*alt="[^"]*"[^>]*\bsrc\s*=\s*"([^"]+\.(?:jpg|jpeg|png|webp))"/i.exec(html);
    if (posterImg) poster = abs(posterImg[1]);
  }

  var backdrop = poster;
  var bg = /<img[^>]*src="([^"]+)"[^>]*class="[^"]*object-cover opacity-45/i.exec(html);
  if (bg && bg[1]) backdrop = abs(bg[1]);

  var genres = [];
  var gre = /<a[^>]*href="[^"]*\/genero\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  var g;
  while ((g = gre.exec(html)) !== null) {
    var gen = clean(g[1]).replace(/\d+$/, "").trim();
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
    var cards = extractCards(seriesHtml);
    for (var ci = 0; ci < cards.length; ci++) {
      var c = parseCard(cards[ci]);
      if (!c) continue;
      if (c.url.indexOf("/ver/") < 0 || c.url.indexOf("episodio") < 0) continue;
      if (epLinks.some(function (x) { return x.url === c.url; })) continue;

      var epNumMatch = /episodio-(\d+)/i.exec(c.url);
      var epNum = epNumMatch ? parseInt(epNumMatch[1], 10) : (epLinks.length + 1);

      epLinks.push({
        url:     c.url,
        title:   c.title || ("Episodio " + epNum),
        image:   c.image || poster,
        season:  1,
        episode: epNum
      });
    }

    if (!epLinks.length) {
      var epNum0 = /episodio-(\d+)/i.exec(pageUrl);
      var n = epNum0 ? parseInt(epNum0[1], 10) : 1;
      d.episodes = [{ url: pageUrl, title: title || ("Episodio " + n), image: poster }];
    } else {
      epLinks.sort(function (a, b) { return a.episode - b.episode; });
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
    /<video[^>]*src="([^"]+)"/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = patterns[i].exec(html);
    if (m && m[1]) {
      var u = m[1];
      if (/^https?:\/\//i.test(u)) return u;
      if (u.indexOf("//") === 0) return "https:" + u;
      if (u.charAt(0) === "/") {
        var d = /^(https?:\/\/[^\/]+)/i.exec(baseUrl);
        if (d) return d[1] + u;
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
    catch (e) { continue; }

    var frameDomainMatch = /^(https?:\/\/[^\/]+)/i.exec(frameUrl);
    var frameDomain = frameDomainMatch ? frameDomainMatch[1] : BASE;

    var liRe = /<li[^>]*data-id="([^"]+)"[^>]*>([\s\S]*?)<\/li>/gi;
    var lm;
    var foundPlayer = false;
    while ((lm = liRe.exec(resp)) !== null) {
      var rawUrl = decodeUrlEntities(lm[1]);
      var serverName = clean(lm[2]) || "Player";
      var playerUrl = absWithBase(rawUrl, frameDomain);
      if (!playerUrl) continue;

      var videoUrl = "";
      try {
        var playerResp = get(playerUrl, {
          "Referer": frameDomain + "/",
          "Origin":  frameDomain
        });
        videoUrl = extractVideoUrl(playerResp, playerUrl);
      } catch (e) {}

      if (videoUrl) {
        out.push({
          name:     serverName,
          url:      videoUrl,
          quality:  "HD",
          language: "Latino",
          headers:  {
            "Referer":    frameDomain + "/",
            "Origin":     frameDomain,
            "User-Agent": UA
          }
        });
      } else {
        out.push({
          name:     serverName,
          url:      playerUrl,
          quality:  "HD",
          language: "Latino",
          headers:  {
            "Referer":    frameDomain + "/",
            "Origin":     frameDomain,
            "User-Agent": UA
          }
        });
      }
      foundPlayer = true;
    }

    if (!foundPlayer) {
      out.push({
        name:     "HentaiPlayer",
        url:      frameUrl,
        quality:  "HD",
        language: "Latino",
        headers:  {
          "Referer":    frameDomain + "/",
          "Origin":     frameDomain,
          "User-Agent": UA
        }
      });
    }
  }

  return out;
             }
