var GEO_API = "https://geo.dailymotion.com/videos";
var API_URL = "https://api.dailymotion.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

function parseJsonSafe(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function get(url) {
  var body = http.get(url, { "User-Agent": UA, "Accept": "application/json" });
  if (!body) throw new Error("Sin respuesta de " + url);
  return body;
}

function esDramaEspanol(item) {
  if (!item || !item.id || !item.info) return false;

  var lang = (item.info.detected_language || "").toLowerCase();
  if (lang && lang !== "es") return false;

  var title = (item.info.title || "").toLowerCase();

  var malos = ["dora", "equestria", "piedra mágica", "nickjr", "beach shorts"];
  for (var i = 0; i < malos.length; i++) {
    if (title.indexOf(malos[i]) >= 0) return false;
  }

  var dur = item.info.duration || 0;
  var keys = [
    "drama", "español", "doblado", "short", "serie", "completa",
    "esposo", "esposa", "venganza", "amor", "secreto", "capítulo",
    "capitulo", "miniserie", "ceo", "magnate", "heredero", "millonario",
    "princesa", "perla", "destinada", "favor", "capo", "mendigo",
    "conserje", "sirena", "gemelos", "reina", "tirano", "armadura"
  ];
  var hasKey = false;
  for (var j = 0; j < keys.length; j++) {
    if (title.indexOf(keys[j]) >= 0) { hasKey = true; break; }
  }

  return hasKey || dur >= 1200;
}

function toCard(item) {
  var info = item.info || {};
  var thumbs = (item.media && item.media.thumbnails_url) || {};
  var image = thumbs["480"] || thumbs["240"] || thumbs["720"] || "";

  return {
    title: info.title || "Drama Short",
    url: "dm:" + item.id,
    image: image,
    year: "",
    type: "pelicula",
    kind: "movie",
    rating: ""
  };
}

function searchDramaShorts(page) {
  page = page || 1;
  var url = GEO_API + "?limit=26&page=" + page;
  var resp = get(url);
  var data = parseJsonSafe(resp);

  var list = [];
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.list)) list = data.list;
  else if (data && Array.isArray(data.data)) list = data.data;
  else if (data && Array.isArray(data.videos)) list = data.videos;

  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (esDramaEspanol(list[i])) out.push(list[i]);
  }
  return out;
}

function home(page) {
  page = page || 1;
  var items = searchDramaShorts(page);
  var cards = [];
  for (var i = 0; i < items.length; i++) cards.push(toCard(items[i]));
  return cards;
}

function search(query, page) {
  page = page || 1;
  var q = String(query || "").toLowerCase().trim();
  var items = searchDramaShorts(page);
  var cards = [];
  for (var i = 0; i < items.length; i++) {
    var c = toCard(items[i]);
    if (!q) { cards.push(c); continue; }
    if (c.title.toLowerCase().indexOf(q) >= 0) cards.push(c);
  }
  return cards;
}

function filters() { return []; }
function list(page, f) { return home(page); }

function detail(pageUrl) {
  var id = pageUrl.indexOf("dm:") === 0 ? pageUrl.substring(3) : pageUrl;
  var url = API_URL + "/video/" + id + "?fields=id,title,description,thumbnail_720_url,thumbnail_360_url";
  var resp = get(url);
  var data = parseJsonSafe(resp);
  if (!data) throw new Error("No se pudo obtener detalle de " + id);

  return {
    title: data.title || "Drama Short",
    year: "",
    image: data.thumbnail_720_url || data.thumbnail_360_url || "",
    banner: data.thumbnail_720_url || data.thumbnail_360_url || "",
    synopsis: data.description || "",
    genres: "",
    rating: "",
    isSeries: false,
    episodes: [{
      url: "dm:" + id,
      title: "Ver video",
      image: data.thumbnail_720_url || data.thumbnail_360_url || ""
    }]
  };
}

function servers(episodeUrl) {
  var id = episodeUrl.indexOf("dm:") === 0 ? episodeUrl.substring(3) : episodeUrl;
  if (!id) return [];
  return [{
    name: "Dailymotion",
    url: "https://www.dailymotion.com/embed/video/" + id,
    quality: "HD",
    language: "Español",
    referer: "https://www.dailymotion.com/"
  }];
}
