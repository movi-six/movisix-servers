var BASE = String(CONFIG.base || "").replace(/\/+$/, "");
if (!BASE) throw new Error('FutbolLibre: falta "base" en el index.json');

var _channelsCache = null;

function str(v) { return (v === undefined || v === null) ? "" : String(v); }

function htmlDecode(s) {
  s = str(s);
  if (typeof util !== "undefined" && util && typeof util.htmlDecode === "function") {
    return util.htmlDecode(s);
  }
  return s
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
}

function clean(s) {
  return htmlDecode(str(s).replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function abs(u) {
  u = str(u).replace(/^\s+|\s+$/g, "");
  if (!u) return "";
  if (/^(https?:|data:|mailto:)/i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return BASE + (u.charAt(0) === "/" ? "" : "/") + u;
}

function norm(s) {
  return str(s).toLowerCase()
    .replace(/[áàäâã]/g, "a").replace(/[éèëê]/g, "e")
    .replace(/[íìïî]/g, "i").replace(/[óòöôõ]/g, "o")
    .replace(/[úùüû]/g, "u").replace(/ñ/g, "n")
    .replace(/[ç]/g, "c");
}

function attr(tag, name) {
  var re = new RegExp("(?:^|[\\s\"'])" + name + "\\s*=\\s*([\"'])([\\s\\S]*?)\\1", "i");
  var m = re.exec(tag || "");
  return m ? m[2] : "";
}

function getHtml(url, referer) {
  var h = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    "Upgrade-Insecure-Requests": "1",
    "Referer": referer || (BASE + "/")
  };
  var body = http.get(url, h);
  if (!body) throw new Error("Sin respuesta (HTTP " + http.status() + ") de " + url);
  return body;
}

function allChannels() {
  if (_channelsCache) return _channelsCache;

  var html = getHtml(BASE + "/");
  var parts = String(html).split(/<a\b(?=[^>]*\bdata-name=)/i);
  var out = [], seen = {};

  for (var i = 1; i < parts.length; i++) {
    var c = parts[i];
    var end = c.indexOf("</a>");
    if (end !== -1) c = c.substring(0, end);

    var open = /^([^>]*)>/.exec(c);
    var tag = open ? open[1] : "";
    var href = attr(tag, "href");
    if (!href || href.indexOf("/en-vivo/") === -1) continue;

    var url = abs(href).replace(/\/+$/, "");
    if (seen[url]) continue;
    seen[url] = true;

    var im = /<img\b[^>]*>/i.exec(c);
    var title = (/<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(c) || [])[1] || attr(tag, "data-name");

    out.push({
      title: clean(title),
      url: url,
      image: im ? abs(attr(im[0], "src")) : "",
      type: clean(attr(tag, "data-category")),
      kind: "movie"
    });
  }

  _channelsCache = out;
  return out;
}

function list(page) {
  if ((page || 1) > 1) return [];
  return allChannels();
}

function search(query, page) {
  if ((page || 1) > 1) return [];
  var words = norm(query).split(/\s+/).filter(function (w) { return w.length > 0; });
  var all = allChannels(), out = [];

  for (var i = 0; i < all.length; i++) {
    var hay = norm(all[i].title + " " + all[i].type);
    var ok = true;
    for (var j = 0; j < words.length; j++) {
      if (hay.indexOf(words[j]) === -1) { ok = false; break; }
    }
    if (ok) out.push(all[i]);
  }
  return out;
}

function detail(url) {
  var html = getHtml(url, BASE + "/");
  var m;
  var d = {
    title: "", synopsis: "", genres: "TV en vivo · Deportes",
    poster: "", banner: "", year: "", rating: "",
    director: "", isSeries: false, episodes: []
  };

  var logo = /<img\b[^>]*\/img\/channels\/[^>]*>/i.exec(html);
  if (logo) {
    d.poster = abs(attr(logo[0], "src"));
    var alt = clean(attr(logo[0], "alt"));
    if (alt) d.title = alt.replace(/^Logo de\s+/i, "");
  }

  if (!d.title) {
    m = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
    if (m) d.title = clean(m[1]).replace(/\s+en vivo.*$/i, "");
  }

  if (!d.title) {
    m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (m) d.title = clean(m[1]).split(" - ")[0];
  }

  d.banner = d.poster;

  m = /<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i.exec(html) ||
      /<meta\s+content=["']([^"']*)["']\s+name=["']description["']/i.exec(html);
  if (m) d.synopsis = clean(m[1]);

  d.episodes.push({ title: d.title || "En vivo", url: url, image: d.poster });
  return d;
}

function hostLabel(u) {
  var m = /^https?:\/\/(?:www\.)?([^\/:?#]+)/i.exec(str(u));
  if (!m) return "Servidor";
  var n = m[1].split(".")[0];
  return n.charAt(0).toUpperCase() + n.substring(1);
}

var _serverBlacklist = /youtube|googletag|doubleclick|facebook|twitter|rtxt\.org|adsterra|highperformance|histats|cloudflareinsights|google-analytics|googlesyndication|about:blank/i;

function servers(channelUrl) {
  var html = getHtml(channelUrl, BASE + "/");
  var tags = html.match(/<iframe\b[^>]*>/gi) || [];
  var out = [], seen = {};

  for (var i = 0; i < tags.length; i++) {
    var raw = attr(tags[i], "src") || attr(tags[i], "data-src");
    var src = abs(raw);
    if (!src) continue;
    if (/^data:/i.test(src)) continue;
    if (_serverBlacklist.test(src)) continue;
    if (seen[src]) continue;
    seen[src] = true;

    out.push({
      url: src,
      name: hostLabel(src),
      audio: "LAT",
      referer: channelUrl
    });
  }

  if (!out.length) {
    var fallback = /https?:\/\/[^\s"'<>]+\.(?:m3u8|mpd|mp4)[^\s"'<>]*/gi.exec(html);
    if (fallback) {
      out.push({ url: fallback[0], name: hostLabel(fallback[0]), audio: "LAT", referer: channelUrl });
    } else {
      log("FutbolLibre: sin iframe del reproductor en " + channelUrl);
    }
  }

  return out;
}
