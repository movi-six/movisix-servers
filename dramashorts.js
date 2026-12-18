var SEARCH_URL = "https://search.dailymotion.com/v1";
var TOKEN_URL = "https://oauth2.dailymotion.com/v2/token";
var API_URL = "https://api.dailymotion.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

var CLIENT_ID = "f1a362d288c1b98099c7";
var CLIENT_SECRET = "eea605b96e01c796ff369935357eca920c5da4c5";

var _token = null;
var _tokenExp = 0;

function parseJsonSafe(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function getToken() {
  if (_token && Date.now() < _tokenExp) return _token;

  var body = "grant_type=client_credentials" +
             "&client_id=" + encodeURIComponent(CLIENT_ID) +
             "&client_secret=" + encodeURIComponent(CLIENT_SECRET);

  var headers = {
    "User-Agent": UA,
    "Content-Type": "application/x-www-form-urlencoded",
    "Accept": "application/json"
  };

  var resp = http.post(TOKEN_URL, body, headers);
  if (!resp) throw new Error("Sin respuesta del token endpoint");

  var data = parseJsonSafe(resp);
  if (!data || !data.access_token) {
    throw new Error("Token inválido: " + resp);
  }

  _token = data.access_token;
  var expiresIn = data.expires_in || 1800;
  _tokenExp = Date.now() + (expiresIn - 60) * 1000;
  return _token;
}

var GQL_QUERY = "query SEARCH_QUERY($query: String!, $page: Int, $limit: Int) { search { stories(query: $query, first: $limit, page: $page) { edges { node { xid title duration aspectRatio thumbnail(height: PORTRAIT_240) { url } creator { displayName } } } pageInfo { hasNextPage nextPage } } } }";

function searchTopResults(query, page) {
  page = page || 1;
  var token = getToken();

  var body = JSON.stringify({
    operationName: "SEARCH_QUERY",
    query: GQL_QUERY,
    variables: {
      query: query,
      page: page,
      limit: 20
    }
  });

  var headers = {
    "User-Agent": UA,
    "Content-Type": "application/json",
    "Accept": "*/*",
    "Origin": "https://www.dailymotion.com",
    "Referer": "https://www.dailymotion.com/",
    "Authorization": "Bearer " + token,
    "x-dm-appinfo-id": "com.dailymotion.neon",
    "x-dm-appinfo-type": "website",
    "x-dm-appinfo-version": "v2026-12-16T14:28:41.546Z",
    "x-dm-neon-ssr": "0",
    "x-dm-preferred-country": "pe",
    "x-dm-visitor-id": "E2248CB90BCD4CFAB8F9007C10C69996"
  };

  var resp = http.post(SEARCH_URL, body, headers);
  if (!resp) throw new Error("Sin respuesta de " + SEARCH_URL);

  var data = parseJsonSafe(resp);
  if (!data || !data.data || !data.data.search) return [];

  var stories = data.data.search.stories;
  if (!stories || !stories.edges) return [];

  var out = [];
  for (var i = 0; i < stories.edges.length; i++) {
    var node = stories.edges[i].node;
    if (!node || !node.xid) continue;
    out.push({
      id: node.xid,
      title: node.title || "",
      thumbnail: (node.thumbnail && node.thumbnail.url) || "",
      duration: node.duration || 0
    });
  }
  return out;
}

function toCards(items) {
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it.id || !it.title) continue;
    out.push({
      title: it.title,
      url: "dm:" + it.id,
      image: it.thumbnail || "",
      year: "",
      type: "pelicula",
      kind: "movie",
      rating: ""
    });
  }
  return out;
}

function home(page) {
  page = page || 1;
  return toCards(searchTopResults("drama shorts español", page));
}

function search(query, page) {
  page = page || 1;
  return toCards(searchTopResults(query || "drama shorts español", page));
}

function filters() { return []; }
function list(page, f) { return home(page); }

function detail(pageUrl) {
  var id = pageUrl.indexOf("dm:") === 0 ? pageUrl.substring(3) : pageUrl;
  var url = API_URL + "/video/" + id + "?fields=id,title,description,thumbnail_720_url,thumbnail_360_url";
  var body = http.get(url, { "User-Agent": UA });
  if (!body) throw new Error("Sin respuesta de " + url);
  var data = parseJsonSafe(body);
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
