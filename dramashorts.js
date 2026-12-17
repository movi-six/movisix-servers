var BASE = "https://www.dailymotion.com";

function clean(s) { return util.htmlDecode(String(s || "")).replace(/^\s+|\s+$/g, ""); }
function trim(s) { return String(s || "").replace(/^\s+|\s+$/g, ""); }

var HTML_JS = "(function(){return document.documentElement.outerHTML;})()";

function fetchHtml(url, js, timeout) {
  var raw = web.eval(url, js || HTML_JS, {
    poll: true,
    timeout: timeout || 30000,
    cache: 300000,
    stale: 3600000
  });
  if (!raw || raw === "null" || raw.length < 1000) {
    throw new Error("WebView no pudo cargar la página: " + url);
  }
  return raw;
}

/* Scroll infinito: baja por la página hasta que el número de cards deje de crecer.
   Devuelve el HTML cuando ya están cargadas todas las cards de esa tanda. */
function scrollMoreJs(want) {
  want = want || 40;
  return "(function(){" +
    "var target = " + want + ";" +
    "var last = -1, tries = 0;" +
    "var cards = document.querySelectorAll('[data-testid=\"video-card\"]');" +
    "if (cards.length >= target || tries > 20) return document.documentElement.outerHTML;" +
    "window.scrollTo(0, document.body.scrollHeight);" +
    "return null;" +
  "})()";
}

/* Espera hasta que hayan cargado al menos N cards (o se corte por timeout del poll). */
function waitCardsJs(want) {
  want = want || 40;
  return "(function(){" +
    "var n = document.querySelectorAll('[data-testid=\"video-card\"]').length;" +
    "if (n >= " + want + ") return document.documentElement.outerHTML;" +
    "window.scrollTo(0, document.body.scrollHeight);" +
    "return null;" +
  "})()";
}

function parseCards(html) {
  var out = [], seen = {};
  var re = /<div[^>]*data-testid="video-card"[\s\S]*?<\/li>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var block = m[0];

    var a = /<a[^>]*href="\/video\/([a-zA-Z0-9]+)"/.exec(block);
    if (!a) continue;
    var id = a[1];
    if (seen[id]) continue;
    seen[id] = 1;

    var title = "";
    var t1 = /title="([^"]+)"/.exec(block);
    if (t1) title = clean(t1[1]);
    if (!title) {
      var t2 = /class="VideoCard__videoTitleLink[^"]*"[^>]*>([^<]+)</.exec(block);
      if (t2) title = clean(t2[1]);
    }
    if (!title) title = "Drama Short";

    var img = "";
    var im = /src="(https:\/\/[^"]*dmcdn\.net[^"]+)"/.exec(block);
    if (im) img = im[1];

    out.push({
      title: title,
      url: "dm:" + id,
      image: img,
      year: "",
      type: "pelicula",
      kind: "movie",
      rating: ""
    });
  }
  return out;
}

/* Home: carga top-results de "drama shorts español", hace scroll hasta tener varias cards */
function home(page) {
  var url = BASE + "/search/drama%20shorts%20espa%C3%B1ol/top-results";

  // 1) carga inicial (HTML renderizado)
  var html = fetchHtml(url, HTML_JS, 30000);

  // 2) scroll + esperar más cards (como el scroll infinito de la web)
  //    repetimos unas veces para ir pidiendo más tandas
  var want = 40;
  try {
    html = fetchHtml(url, waitCardsJs(want), 45000);
  } catch (e) {
    // si falla el segundo intento, nos quedamos con el HTML inicial
  }

  return parseCards(html);
}

function search(query, page) {
  var q = encodeURIComponent(query || "drama shorts español");
  var url = BASE + "/search/" + q + "/top-results";

  var html = fetchHtml(url, HTML_JS, 30000);
  try {
    html = fetchHtml(url, waitCardsJs(40), 45000);
  } catch (e) {}
  return parseCards(html);
}

function filters() { return []; }
function list(page, f) { return home(page); }

/* detail: igual que NUB, carga la página del video en WebView y saca título/desc/imagen */
function detail(url) {
  var id = url.indexOf("dm:") === 0 ? url.substring(3) : url;
  var pageUrl = BASE + "/video/" + id;
  var html = fetchHtml(pageUrl, HTML_JS, 30000);

  var title = "";
  var t1 = /<title>([^<]+)<\/title>/.exec(html);
  if (t1) title = clean(t1[1]).replace(/\s*-\s*Dailymotion.*$/i, "");
  if (!title) {
    var t2 = /property="og:title"\s+content="([^"]+)"/.exec(html);
    if (t2) title = clean(t2[1]);
  }

  var image = "";
  var im = /property="og:image"\s+content="([^"]+)"/.exec(html);
  if (im) image = im[1];

  var synopsis = "";
  var sm = /property="og:description"\s+content="([^"]+)"/.exec(html);
  if (sm) synopsis = clean(sm[1]);

  return {
    title: title || "Drama Short",
    year: "",
    image: image,
    banner: image,
    synopsis: synopsis,
    genres: "",
    rating: "",
    isSeries: false,
    episodes: [{
      url: "dm:" + id,
      title: "Ver video",
      image: image
    }]
  };
}

function servers(detailUrl) {
  var id = detailUrl.indexOf("dm:") === 0 ? detailUrl.substring(3) : detailUrl;
  if (!id) return [];
  return [{
    name: "Dailymotion",
    url: "https://www.dailymotion.com/embed/video/" + id,
    quality: "HD",
    language: "Español",
    referer: "https://www.dailymotion.com/"
  }];
}
