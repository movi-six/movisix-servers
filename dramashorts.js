// true = si GraphQL falla, muestra el error en vez de usar el respaldo
var DEBUG = false;
// Prueba temporal: muestra en el Log qué devuelve cada búsqueda
var DIAG = false;
// false = usa la API pública (funciona); true = GraphQL de la web (hoy devuelve pandas)
var USE_GRAPHQL = false;

var SEARCH_URL = "https://search.dailymotion.com/v1";
var TOKEN_URL = "https://oauth2.dailymotion.com/v2/token";
var API_URL = "https://api.dailymotion.com";
var SITE_URL = "https://www.dailymotion.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
var DEFAULT_QUERY = "drama shorts español";

var CLIENT_ID = "f1a362d288c1b98099c7";
var CLIENT_SECRET = "eea605b96e01c796ff369935357eca920c5da4c5";

var _token = null;
var _tokenExp = 0;

// Registro entre páginas: titleKey -> { ids: [...], page: n }  y  id -> titleKey
var _reg = {};
var _idKey = {};

function parseJsonSafe(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function getId(value) {
  var m = String(value || "").match(/(?:video\/|dm:)([a-zA-Z0-9]+)/);
  return m ? m[1] : String(value || "");
}

// ===== ids múltiples: url = /video/ID1?alt=ID2,ID3 =====
function getIds(value) {
  var s = String(value || "");
  var ids = [];
  var m = s.match(/(?:video\/|dm:)([a-zA-Z0-9]+)/);
  if (m) ids.push(m[1]);
  else if (s && !/[\/:?=]/.test(s)) ids.push(s);

  var a = s.match(/[?&]alt=([a-zA-Z0-9,]+)/);
  if (a) {
    var parts = a[1].split(",");
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && ids.indexOf(parts[i]) === -1) ids.push(parts[i]);
    }
  }

  // suma los IDs hermanos que aparecieron en páginas posteriores
  var base = ids.slice();
  for (var b = 0; b < base.length; b++) {
    var k = _idKey[base[b]];
    var g = k ? _reg[k] : null;
    if (!g) continue;
    for (var c = 0; c < g.ids.length; c++) {
      if (ids.indexOf(g.ids[c]) === -1) ids.push(g.ids[c]);
    }
  }
  return ids;
}

function buildUrl(ids) {
  return SITE_URL + "/video/" + ids[0] +
         (ids.length > 1 ? "?alt=" + ids.slice(1).join(",") : "");
}

function getToken() {
  if (_token && Date.now() < _tokenExp) return _token;

  var body = "grant_type=client_credentials" +
             "&client_id=" + encodeURIComponent(CLIENT_ID) +
             "&client_secret=" + encodeURIComponent(CLIENT_SECRET);

  var resp = http.post(TOKEN_URL, body, {
    "User-Agent": UA,
    "Content-Type": "application/x-www-form-urlencoded",
    "Accept": "application/json"
  });
  if (!resp) throw new Error("Token: sin respuesta");

  var data = parseJsonSafe(resp);
  if (!data || !data.access_token) {
    throw new Error("Token inválido: " + String(resp).substring(0, 200));
  }

  _token = data.access_token;
  _tokenExp = Date.now() + ((data.expires_in || 1800) - 60) * 1000;
  return _token;
}

var GQL_QUERY = "fragment VIDEO_BASE_FRAGMENT on Video {\n  id\n  xid\n  title\n  createdAt\n  duration\n  aspectRatio\n  thumbnail(height: PORTRAIT_240) {\n    id\n    url\n    __typename\n  }\n  creator {\n    id\n    name\n    displayName\n    accountType\n    organization @skip(if: $isSEO) {\n      id\n      premiumCreator\n      __typename\n    }\n    avatar(height: SQUARE_60) {\n      id\n      url\n      __typename\n    }\n    __typename\n  }\n  __typename\n}\n\nfragment CHANNEL_BASE_FRAG on Channel {\n  id\n  xid\n  name\n  displayName\n  accountType\n  organization @skip(if: $isSEO) {\n    id\n    premiumCreator\n    __typename\n  }\n  isFollowed\n  avatar(height: SQUARE_120) {\n    id\n    url\n    __typename\n  }\n  followerEngagement {\n    id\n    followDate\n    __typename\n  }\n  metrics {\n    id\n    engagement {\n      id\n      followers {\n        edges {\n          node {\n            id\n            total\n            __typename\n          }\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    __typename\n  }\n  __typename\n}\n\nfragment PLAYLIST_BASE_FRAG on Collection {\n  id\n  xid\n  name\n  thumbnail(height: PORTRAIT_240) {\n    id\n    url\n    __typename\n  }\n  creator {\n    id\n    name\n    displayName\n    accountType\n    organization @skip(if: $isSEO) {\n      id\n      premiumCreator\n      __typename\n    }\n    avatar(height: SQUARE_60) {\n      id\n      url\n      __typename\n    }\n    __typename\n  }\n  metrics {\n    id\n    engagement {\n      id\n      videos(filter: {visibility: {eq: PUBLIC}}) {\n        edges {\n          node {\n            id\n            total\n            __typename\n          }\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    __typename\n  }\n  __typename\n}\n\nfragment HASHTAG_BASE_FRAG on Hashtag {\n  id\n  xid\n  name\n  __typename\n}\n\nfragment LIVE_BASE_FRAGMENT on Live {\n  id\n  xid\n  title\n  aspectRatio\n  isOnAir\n  thumbnail(height: PORTRAIT_240) {\n    id\n    url\n    __typename\n  }\n  creator {\n    id\n    name\n    displayName\n    accountType\n    organization @skip(if: $isSEO) {\n      id\n      premiumCreator\n      __typename\n    }\n    avatar(height: SQUARE_60) {\n      id\n      url\n      __typename\n    }\n    __typename\n  }\n  __typename\n}\n\nquery SEARCH_QUERY($query: String!, $shouldIncludeTopResults: Boolean!, $shouldIncludeVideos: Boolean!, $shouldIncludeChannels: Boolean!, $shouldIncludePlaylists: Boolean!, $shouldIncludeHashtags: Boolean!, $shouldIncludeLives: Boolean!, $page: Int, $limit: Int, $sortByVideos: SearchVideoSort, $durationMinVideos: Int, $durationMaxVideos: Int, $createdAfterVideos: DateTime, $isSEO: Boolean!) {\n  search {\n    id\n    stories(query: $query, first: $limit, page: $page) @include(if: $shouldIncludeTopResults) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          ...VIDEO_BASE_FRAGMENT\n          ...CHANNEL_BASE_FRAG\n          ...PLAYLIST_BASE_FRAG\n          ...HASHTAG_BASE_FRAG\n          ...LIVE_BASE_FRAGMENT\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    videos(\n      query: $query\n      first: $limit\n      page: $page\n      sort: $sortByVideos\n      durationMin: $durationMinVideos\n      durationMax: $durationMaxVideos\n      createdAfter: $createdAfterVideos\n    ) @include(if: $shouldIncludeVideos) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          id\n          ...VIDEO_BASE_FRAGMENT\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    lives(query: $query, first: $limit, page: $page) @include(if: $shouldIncludeLives) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          id\n          ...LIVE_BASE_FRAGMENT\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    channels(query: $query, first: $limit, page: $page) @include(if: $shouldIncludeChannels) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          id\n          ...CHANNEL_BASE_FRAG\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    playlists: collections(query: $query, first: $limit, page: $page) @include(if: $shouldIncludePlaylists) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          id\n          ...PLAYLIST_BASE_FRAG\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    hashtags(query: $query, first: $limit, page: $page) @include(if: $shouldIncludeHashtags) {\n      metadata {\n        id\n        algorithm {\n          uuid\n          __typename\n        }\n        __typename\n      }\n      pageInfo {\n        hasNextPage\n        nextPage\n        __typename\n      }\n      edges {\n        node {\n          id\n          ...HASHTAG_BASE_FRAG\n          __typename\n        }\n        __typename\n      }\n      __typename\n    }\n    __typename\n  }\n}\n";

// Mismos resultados que la web (top-results)
function gqlRequest(query, page, token) {
  var body = JSON.stringify({
    operationName: "SEARCH_QUERY",
    query: GQL_QUERY,
    variables: {
      query: query,
      shouldIncludeTopResults: true,
      shouldIncludeChannels: false,
      shouldIncludePlaylists: false,
      shouldIncludeHashtags: false,
      shouldIncludeVideos: false,
      shouldIncludeLives: false,
      page: page || 1,
      limit: 20,
      isSEO: false
    }
  });

  body = body.replace(/[\u0080-\uffff]/g, function (c) {
    return "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4);
  });

  var headers = {
    "User-Agent": UA,
    "Content-Type": "application/json",
    "Accept": "*/*",
    "Origin": SITE_URL,
    "Referer": SITE_URL + "/",
    "x-dm-appinfo-id": "com.dailymotion.neon",
    "x-dm-appinfo-type": "website",
    "x-dm-appinfo-version": "v2026-12-16T14:28:41.546Z",
    "x-dm-neon-ssr": "0",
    "x-dm-preferred-country": "ec",
    "Accept-Language": "es-ES,es;q=0.9",
    "x-dm-visitor-id": "E2248CB90BCD4CFAB8F9007C10C69996"
  };
  if (token) headers["Authorization"] = "Bearer " + token;

  var resp = http.post(SEARCH_URL, body, headers);
  if (!resp) return null;
  var data = parseJsonSafe(resp);
  if (!data || !data.data || !data.data.search || !data.data.search.stories) return null;
  return data.data.search.stories.edges || [];
}

function searchGraphQL(query, page) {
  var edges = gqlRequest(query, page, getToken());
  if (!edges) throw new Error("GraphQL sin resultados válidos");

  var out = [];
  for (var i = 0; i < edges.length; i++) {
    var n = edges[i].node;
    if (!n || n.__typename !== "Video" || !n.xid || !n.title) continue;
    out.push({
      id: n.xid,
      title: n.title,
      image: (n.thumbnail && n.thumbnail.url) || ""
    });
  }
  return out;
}

// Con filtros; si la API rechaza algún parámetro, reintenta sin ellos
function searchRestSafe(query, page, extra) {
  try {
    var r = searchRest(query, page, false, extra);
    if (r.length > 0) return r;
  } catch (e) {}
  return searchRest(query, page, true);
}

// ¿el video sirve? Solo descarta si el campo existe y dice lo contrario
function isPlayable(v) {
  if (v.status !== undefined && v.status !== "published") return false;
  if (v.private === true) return false;
  if (v.allow_embed === false) return false;
  return true;
}

// API pública
function searchRest(query, page, plain, extra) {
  var base = API_URL + "/videos?limit=20&page=" + (page || 1) +
             (plain ? "" : "&languages=es&sort=relevance" + (extra || "")) +
             "&search=" + encodeURIComponent(query);

  var data = null;
  var resp = null;
  // primero con campos de estado; si la API los rechaza, sin ellos
  var fieldSets = [
    "id,title,thumbnail_360_url,status,private,allow_embed",
    "id,title,thumbnail_360_url"
  ];
  for (var f = 0; f < fieldSets.length; f++) {
    resp = http.get(base + "&fields=" + fieldSets[f], { "User-Agent": UA, "Accept": "application/json" });
    data = resp ? parseJsonSafe(resp) : null;
    if (data && data.list) break;
  }
  if (!data || !data.list) {
    throw new Error("REST falló: " + String(resp).substring(0, 200));
  }

  var out = [];
  for (var i = 0; i < data.list.length; i++) {
    var v = data.list[i];
    if (!v.id || !v.title) continue;
    if (!isPlayable(v)) continue;
    out.push({ id: v.id, title: v.title, image: v.thumbnail_360_url || "" });
  }
  return out;
}

// true = une videos repetidos (mismo título limpio) en una sola card con varios IDs
var DEDUPE = true;

function cleanTitle(raw) {
  var t = String(raw || "");
  t = t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, " ");      // emojis
  t = t.replace(/[\u2190-\u2BFF\uFE0F\u200D]/g, " ");          // símbolos
  t = t.replace(/#\S+/g, " ");                                  // hashtags
  t = t.split("|")[0];                                          // lo que va tras "|"
  // etiquetas tipo [Doblado], (Doblado), 【Sub】 o "Doblado]" suelto
  t = t.replace(/[\[\(【][^\]\)】]*[\]\)】]/g, " ");
  t = t.replace(/^\s*(doblado|doblada|sub(titulado)?|latino)\s*[\]\)】]\s*/i, "");
  // colas típicas
  t = t.replace(/\s*[-–—:]?\s*\b(serie\s+completa|capítulos?\s+completos?|completo|completa)\b.*$/i, "");
  t = t.replace(/\s*[-–—:]?\s*\b(full\s+(series|episodes?|drama)|complete\s+short\s+drama|short\s+drama)\b.*$/i, "");
  t = t.replace(/\s+en\s+español\s*$/i, "");
  t = t.replace(/\s+/g, " ").replace(/^[\s\-–—:,.]+|[\s\-–—:,.]+$/g, "");
  return t.length >= 3 ? t : String(raw || "").replace(/\s+/g, " ").trim();
}

function titleKey(t) {
  var k = t.toLowerCase();
  try { k = k.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
  return k.replace(/[^a-z0-9]+/g, " ").trim();
}

// Une repetidos (también entre páginas). Si el repetido salió en una página
// anterior, no se crea otra card: su ID se suma a la card ya mostrada y
// getIds() lo recupera al abrir el detalle.
function toCards(items, page) {
  page = page || 1;
  if (page <= 1) { _reg = {}; _idKey = {}; }

  var groups = [];
  var localIndex = {};
  for (var i = 0; i < items.length; i++) {
    var title = cleanTitle(items[i].title);
    var id = items[i].id;
    var key = DEDUPE ? titleKey(title) : ("id" + id + "_" + i + "_p" + page);
    var reg = _reg.hasOwnProperty(key) ? _reg[key] : null;

    if (reg && reg.page !== page) {
      // ya salió en una página anterior: se une, no se repite
      if (reg.ids.indexOf(id) === -1) reg.ids.push(id);
      _idKey[id] = key;
      continue;
    }
    if (reg && localIndex.hasOwnProperty(key)) {
      // misma página: se une a la card de esta página
      if (reg.ids.indexOf(id) === -1) reg.ids.push(id);
      _idKey[id] = key;
      var lg = groups[localIndex[key]];
      if (lg && !lg.image && items[i].image) lg.image = items[i].image;
      continue;
    }

    // card nueva (o la misma página pedida otra vez)
    if (!reg) reg = { ids: [id], page: page };
    else if (reg.ids.indexOf(id) === -1) reg.ids.push(id);
    _reg[key] = reg;
    _idKey[id] = key;
    localIndex[key] = groups.length;
    groups.push({ title: title, reg: reg, image: items[i].image || "" });
  }

  var out = [];
  for (var j = 0; j < groups.length; j++) {
    out.push({
      title: groups[j].title,
      url: buildUrl(groups[j].reg.ids),
      image: groups[j].image,
      year: "",
      type: "pelicula",
      kind: "movie",
      rating: ""
    });
  }
  return out;
}

function searchVideos(query, page, extra) {
  if (!USE_GRAPHQL) return toCards(searchRestSafe(query, page, extra), page);
  var items = [];
  try {
    items = searchGraphQL(query, page);
  } catch (e) {
    if (DEBUG) throw e;
  }
  if (items.length === 0) items = searchRest(query, page);
  return toCards(items, page);
}

function diagnose() {
  var tests = [DEFAULT_QUERY, "futbol", "short drama"];
  var report = "DIAGNOSTICO";
  for (var i = 0; i < tests.length; i++) {
    var items = searchGraphQL(tests[i], 1);
    var titles = [];
    for (var j = 0; j < items.length && j < 3; j++) titles.push(items[j].title);
    report += " || [" + tests[i] + "] " + titles.join(" ; ");
  }
  throw new Error(report);
}

function home(page) {
  if (DIAG) diagnose();
  return searchVideos(DEFAULT_QUERY, page, "&longer_than=20");
}
function search(query, page) { return searchVideos(query || DEFAULT_QUERY, page); }
function filters() { return []; }
function list(page, f) { return home(page); }

function cleanDescription(raw) {
  var t = String(raw || "");
  t = t.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ");
  t = t.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
       .replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  t = t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "");        // emojis
  t = t.replace(/[\u2190-\u2BFF\uFE0F\u200D]/g, "");           // símbolos
  t = t.replace(/#\S+/g, "");                                   // hashtags
  t = t.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n");
  return t.trim();
}

// Consulta un ID; devuelve null si está muerto/restringido
function fetchVideo(id) {
  try {
    var resp = http.get(
      API_URL + "/video/" + id + "?fields=id,title,description,thumbnail_720_url,thumbnail_360_url,status,private,allow_embed",
      { "User-Agent": UA }
    );
    var d = resp ? parseJsonSafe(resp) : null;
    if (d && !d.error && d.id && isPlayable(d)) return d;
  } catch (e) {}
  return null;
}

// Prueba cada ID hasta que uno responda
function detail(pageUrl) {
  var ids = getIds(pageUrl);
  if (ids.length === 0) ids = [getId(pageUrl)];

  var data = null;
  var alive = [];
  for (var i = 0; i < ids.length; i++) {
    var d = fetchVideo(ids[i]);
    if (d) {
      alive.push(ids[i]);
      if (!data) data = d;
    }
  }

  // vivos primero; si todos fallaron, se conservan todos
  var ordered = alive.length > 0 ? alive : ids;
  var episodeUrl = buildUrl(ordered);

  // Si la API no devuelve ningún video, detalle mínimo
  if (!data) {
    return {
      title: "Drama Short",
      year: "",
      image: "",
      banner: "",
      synopsis: "",
      genres: "",
      rating: "",
      isSeries: false,
      episodes: [{ url: episodeUrl, title: "Ver video", image: "" }]
    };
  }

  var image = data.thumbnail_720_url || data.thumbnail_360_url || "";
  return {
    title: cleanTitle(data.title) || "Drama Short",
    year: "",
    image: image,
    banner: image,
    synopsis: cleanDescription(data.description),
    genres: "",
    rating: "",
    isSeries: false,
    episodes: [{ url: episodeUrl, title: "Ver video", image: image }]
  };
}

// Un server por cada ID
function servers(episodeUrl) {
  var ids = getIds(episodeUrl);
  var out = [];
  for (var i = 0; i < ids.length; i++) {
    out.push({
      name: ids.length > 1 ? "Dailymotion " + (i + 1) : "Dailymotion",
      url: SITE_URL + "/embed/video/" + ids[i],
      quality: "HD",
      language: "Español",
      referer: SITE_URL + "/"
    });
  }
  return out;
}
