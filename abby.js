var BASE = (CONFIG.base || "").replace(/\/+$/, "");

function clean(s) { return util.htmlDecode(String(s || "")).replace(/^\s+|\s+$/g, ""); }

function get(url, headers) {
  var h = http.get(url, headers);
  if (!h) throw new Error("Sin respuesta (HTTP " + http.status() + ") de " + url);
  return h;
}

function absUrl(u) {
  u = String(u || "");
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

function fixUrl(u) {
  u = absUrl(u);
  u = u.replace(/(\/|_)THUMBNUM(_|\/|\.)/gi, function(_, a, b) { return a + "1" + b; });
  return u;
}

function attr(text, name) {
  var re = new RegExp(name + '="([^"]*)"', "i");
  var m = re.exec(text);
  return m ? m[1] : null;
}

function cleanTitle(t) {
  return clean(t)
    .replace(/<[^>]+>/g, "")
    .replace(/\s*\d+\s*min\s*$/i, "")
    .replace(/^\s+|\s+$/g, "");
}

function list(page) {
  page = page || 1;
  return parseList(get(page <= 1 ? BASE + "/" : BASE + "/new/" + page));
}

function search(query, page) {
  page = page || 1;
  var url = BASE + "/?k=" + encodeURIComponent(query) + (page > 1 ? "&p=" + page : "");
  return parseList(get(url));
}

function parseList(html) {
  var out = [];
  var starts = [], re = /id="video_[a-z0-9]+"/gi, m;
  while ((m = re.exec(html)) !== null) starts.push(m.index);
  if (!starts.length) return [];

  for (var i = 0; i < starts.length; i++) {
    var from = starts[i];
    var to   = (i + 1 < starts.length) ? starts[i + 1] : html.length;
    var block = html.substring(from, to);

    var hrefM = /<a\s+href="(\/video\.[^"]+)"/i.exec(block);
    if (!hrefM) continue;
    var href = fixUrl(hrefM[1]);

    var img = attr(block, "data-src") || attr(block, "data-mzl") || "";
    if (!img || /lightbox-blank\.gif/i.test(img)) continue;
    img = fixUrl(img);

    var title = null;
    var tm = /<a\s+href="\/video\.[^"]+"[^>]*title="([^"]+)"/i.exec(block);
    if (tm) title = tm[1];
    if (!title) {
      var pm = /<p\s+class="title">\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(block);
      if (pm) title = pm[1].replace(/<[^>]+>/g, "").replace(/^\s+|\s+$/g, "");
    }
    if (!title) title = "Video";

    var dur = null;
    var dm = /<span\s+class="duration">([^<]+)<\/span>/i.exec(block);
    if (dm) dur = clean(dm[1]);

    var uploader = null;
    var um = /<a\s+href="\/[^"]+"[^>]*>\s*<span\s+class="name">([^<]+)<\/span>/i.exec(block);
    if (um) uploader = clean(um[1]);

    out.push({
      url: href,
      image: img,
      title: cleanTitle(title),
      kind: "video",
      status: uploader || "",
      views: dur || "",
      duration: dur || "",
      uploader: uploader || ""
    });
  }
  return out;
}

function detail(videoUrl) {
  videoUrl = fixUrl(videoUrl);
  var html = get(videoUrl);
  var d = {}, m, title = null;

  m = /<h2[^>]*class="page-title"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/.exec(html);
  if (m) title = m[1];
  if (!title) { m = /<meta\s+property="og:title"\s+content="([^"]*)"/.exec(html); if (m) title = m[1]; }
  if (!title) { m = /"name"\s*:\s*"([^"]*)"/.exec(html); if (m) title = m[1]; }
  if (title) title = clean(title);

  var tags = [], tre = /<a[^>]*href="\/tags\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = tre.exec(html)) !== null) {
    var t = m[1].replace(/<[^>]*>/g, "").replace(/^\s+|\s+$/g, "");
    if (t) tags.push(t);
    if (tags.length >= 12) break;
  }

  var uploader = null;
  var us = html.indexOf("<li class=\"main-uploader\">");
  if (us !== -1) {
    m = /<span\s+class="name">([\s\S]*?)<\/span>/.exec(html.substring(us));
    if (m) uploader = clean(m[1].replace(/<[^>]*>/g, ""));
  }

  var duration = null;
  m = /<span\s+class="duration">([\s\S]*?)<\/span>/.exec(html);
  if (m) duration = clean(m[1]);

  var poster = null;
  m = /<meta\s+property="og:image"\s+content="([^"]*)"/.exec(html);
  if (m && !/lightbox-blank\.gif/i.test(m[1])) poster = fixUrl(m[1]);
  if (!poster) {
    m = /data-src="(https?:\/\/[^"]+)"/.exec(html);
    if (m && !/lightbox-blank\.gif/i.test(m[1])) poster = fixUrl(m[1]);
  }

  if (title) d.title = title;
  if (tags.length) d.genres = tags.join(", ");
  if (uploader) d.uploader = uploader;
  if (duration) d.duration = duration;
  if (poster) { d.poster = poster; d.banner = poster; }

  d.episodes = [{ title: title || "Ver", url: videoUrl, image: poster || "" }];
  return d;
}

function servers(episodeUrl) {
  episodeUrl = fixUrl(episodeUrl);
  var html = get(episodeUrl);
  var out = [];

  var m = /html5player\.setVideoHLS\(['"]([^'"]+)['"]\)/i.exec(html);
  if (m && m[1]) {
    out.push({ url: m[1].replace(/\\\//g, "/"), name: "HLS", referer: episodeUrl });
  }

  if (!out.length) {
    var h = /html5player\.setVideoUrlHigh\(['"]([^'"]+)['"]\)/i.exec(html);
    if (h && h[1]) out.push({ url: h[1].replace(/\\\//g, "/"), name: "MP4-High", referer: episodeUrl });
    var l = /html5player\.setVideoUrlLow\(['"]([^'"]+)['"]\)/i.exec(html);
    if (l && l[1]) out.push({ url: l[1].replace(/\\\//g, "/"), name: "MP4-Low", referer: episodeUrl });
  }

  return out;
}
