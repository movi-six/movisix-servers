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
var DEFAULT_QUERY = "drama doblado español";

// true = en el home solo muestra videos doblados/subtitulados al español (por título)
var SPANISH_HOME = true;
// true = aplica el mismo filtro a las búsquedas del usuario
var SPANISH_SEARCH = false;

// true = en las búsquedas solo muestra dramas (por título y duración mínima)
var SEARCH_DRAMA_ONLY = true;
// duración mínima (en minutos) de los resultados de búsqueda
var SEARCH_MIN_MINUTES = 10;
// true = el filtro de dramas también aplica al home (normalmente no hace falta)
var DRAMA_HOME = false;

// true = une videos repetidos (mismo título limpio) en una sola card con varios IDs
var DEDUPE = true;
// máximo de IDs (servers) por card
var MAX_IDS = 8;

var CLIENT_ID = "f1a362d288c1b98099c7";
var CLIENT_SECRET = "eea605b96e01c796ff369935357eca920c5da4c5";

var _token = null;
var _tokenExp = 0;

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

// ¿el video sirve? Solo descarta si el campo existe y dice lo contrario
function isPlayable(v) {
  if (v.status !== undefined && v.status !== "published") return false;
  if (v.private === true) return false;
  if (v.allow_embed === false) return false;
  return true;
}

// ¿el título parece español (doblado, subtitulado o escrito en español)?
var ES_WORDS = {
  "el": 1, "la": 1, "los": 1, "las": 1, "del": 1, "una": 1, "un": 1,
  "mi": 1, "mis": 1, "su": 1, "sus": 1, "que": 1, "para": 1, "por": 1,
  "con": 1, "al": 1, "esposo": 1, "esposa": 1, "amor": 1
};
function looksSpanish(title) {
  var t = String(title || "");
  if (/[ñáéíóú¿¡]/i.test(t)) return true;
  if (/(doblad[oa]s?|espa[ñn]ol|latino|castellano|subtitulad[oa]s?|sub\s*esp|esp\s*sub|cap[ií]tulos?|completo|completa)/i.test(t)) return true;
  var words = t.toLowerCase().split(/[^a-z]+/);
  for (var i = 0; i < words.length; i++) {
    if (ES_WORDS[words[i]] === 1) return true;
  }
  return false;
}

function onlySpanish(items) {
  var out = [];
  for (var i = 0; i < items.length; i++) {
    if (looksSpanish(items[i].title)) out.push(items[i]);
  }
  return out;
}

// ¿el título parece un drama corto y no música, deportes, dibujos, juegos, noticias...?
// Las palabras genéricas como "capítulo", "episodio" o "serie" NO bastan: las usan también
// los dibujos animados y otras series que no son dramas.
function looksDrama(title) {
  var t = String(title || "");
  if (/(highlights|partido|noticias|resumen del|videoclip|official video|video oficial|lyrics|letra oficial|karaoke|gameplay|minecraft|fortnite|roblox|tutorial|trailer|tr[aá]iler|reacci[oó]n|dibujos|animad[oa]s?|ni[ñn]os|infantil|cartoon|caricatura|kids|peppa|pocoyo|ratones|gatos|sitcom)/i.test(t)) return false;
  return /(drama|doblad|subtitulad|completo|completa|novela|miniserie|multimillonari|millonari|\bceo\b|esposo|esposa|casad[oa]|boda|venganza|heredera|mafios|reencarnaci|divorcio|embaraz)/i.test(t);
}

function onlyDrama(items) {
  var out = [];
  for (var i = 0; i < items.length; i++) {
    if (looksDrama(items[i].title)) out.push(items[i]);
  }
  return out;
}

// Pide una lista a la API; con campos de estado y, si los rechaza, sin ellos
function fetchChunk(base) {
  var fieldSets = [
    "id,title,thumbnail_360_url,status,private,allow_embed",
    "id,title,thumbnail_360_url"
  ];
  var resp = null;
  for (var f = 0; f < fieldSets.length; f++) {
    resp = http.get(base + "&fields=" + fieldSets[f], { "User-Agent": UA, "Accept": "application/json" });
    var data = resp ? parseJsonSafe(resp) : null;
    if (data && data.list) return data.list;
  }
  throw new Error("REST falló: " + String(resp).substring(0, 200));
}

// Baja los resultados de la página 1 hasta la `page` en una sola pasada
// (hasta 100 por petición). Así el agrupado no depende de memoria entre llamadas.
function fetchRaw(query, page, plain, extra, ps) {
  var total = page * ps;
  var chunks = Math.ceil(total / 100);
  var limit = chunks === 1 ? total : 100;
  var raw = [];
  for (var k = 1; k <= chunks; k++) {
    var base = API_URL + "/videos?limit=" + limit + "&page=" + k +
               (plain ? "" : "&languages=es&sort=relevance" + (extra || "")) +
               "&search=" + encodeURIComponent(query);
    var list;
    try {
      list = fetchChunk(base);
    } catch (e) {
      if (k === 1) throw e;
      break;
    }
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v.id || !v.title) continue;
      raw.push({
        id: v.id,
        title: v.title,
        image: v.thumbnail_360_url || "",
        ok: isPlayable(v)
      });
    }
    if (list.length < limit) break;
  }
  return raw.slice(0, total);
}

// Agrupa por título limpio todas las páginas 1..target y devuelve solo las
// cards que nacen en `target`. Un repetido que ya salió antes se suma a esa
// card vieja y no vuelve a mostrarse.
function groupPages(pages, target) {
  var groups = [];
  var index = {};
  for (var p = 0; p < pages.length; p++) {
    var items = pages[p];
    for (var i = 0; i < items.length; i++) {
      var title = cleanTitle(items[i].title);
      var id = items[i].id;
      var key = DEDUPE ? titleKey(title) : ("p" + p + "_" + i + "_" + id);

      if (index.hasOwnProperty(key)) {
        var g = groups[index[key]];
        if (g.ids.indexOf(id) === -1 && g.ids.length < MAX_IDS) g.ids.push(id);
        if (!g.image && items[i].image) g.image = items[i].image;
        continue;
      }
      index[key] = groups.length;
      groups.push({ title: title, ids: [id], image: items[i].image || "", page: p + 1 });
    }
  }

  var out = [];
  for (var j = 0; j < groups.length; j++) {
    if (groups[j].page !== target) continue;
    out.push({
      title: groups[j].title,
      url: buildUrl(groups[j].ids),
      image: groups[j].image,
      year: "",
      type: "pelicula",
      kind: "movie",
      rating: ""
    });
  }
  return out;
}

// API pública
function searchRest(query, page, plain, extra, spanish, drama) {
  page = page || 1;
  var ps = drama ? 60 : (spanish ? 40 : 20);   // con filtros se piden más para que queden ~20
  var raw = fetchRaw(query, page, plain, extra, ps);
  if (raw.length === 0 && page === 1) throw new Error("REST: sin resultados");

  var pages = [];
  for (var p = 1; p <= page; p++) {
    var slice = raw.slice((p - 1) * ps, p * ps);
    var keep = [];
    for (var i = 0; i < slice.length; i++) {
      if (!slice[i].ok) continue;
      if (spanish && !looksSpanish(slice[i].title)) continue;
      if (drama && !looksDrama(slice[i].title)) continue;
      keep.push(slice[i]);
    }
    pages.push(keep);
  }
  return groupPages(pages, page);
}

// Con filtros; si la API los rechaza o no da nada en la página 1, reintenta sin ellos
function searchRestSafe(query, page, extra, spanish, drama) {
  try {
    return searchRest(query, page, false, extra, spanish, drama);
  } catch (e) {}
  return searchRest(query, page, true, "", spanish, drama);
}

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

function searchVideos(query, page, extra, spanish, drama) {
  page = page || 1;
  if (!USE_GRAPHQL) return searchRestSafe(query, page, extra, spanish, drama);
  var items = [];
  try {
    items = searchGraphQL(query, page);
  } catch (e) {
    if (DEBUG) throw e;
  }
  if (items.length === 0) return searchRestSafe(query, page, "", spanish, drama);
  if (spanish) items = onlySpanish(items);
  if (drama) items = onlyDrama(items);
  return groupPages([items], 1);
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
  return searchVideos(DEFAULT_QUERY, page, "&longer_than=20", SPANISH_HOME, DRAMA_HOME);
}
function search(query, page) {
  var q = String(query || "").replace(/\s+/g, " ").trim() || DEFAULT_QUERY;
  var extra = "";
  if (SEARCH_DRAMA_ONLY) {
    // empuja la búsqueda hacia dramas y descarta videos cortos
    if (!/(drama|serie|novela|pel[ií]cula|cap[ií]tulo)/i.test(q)) q += " drama";
    extra = "&longer_than=" + SEARCH_MIN_MINUTES;
  }
  return searchVideos(q, page, extra, SPANISH_SEARCH, SEARCH_DRAMA_ONLY);
}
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

// Busca otros videos con el mismo título limpio (sin importar en qué página salieron)
function findSiblings(title, known) {
  var out = [];
  if (!DEDUPE) return out;
  try {
    var key = titleKey(cleanTitle(title));
    if (!key) return out;
    var url = API_URL + "/videos?limit=50&fields=id,title,status,private,allow_embed" +
              "&search=" + encodeURIComponent(cleanTitle(title));
    var resp = http.get(url, { "User-Agent": UA, "Accept": "application/json" });
    var data = resp ? parseJsonSafe(resp) : null;
    if (!data || !data.list) return out;
    for (var i = 0; i < data.list.length; i++) {
      var v = data.list[i];
      if (!v.id || !v.title || !isPlayable(v)) continue;
      if (known.indexOf(v.id) !== -1 || out.indexOf(v.id) !== -1) continue;
      if (titleKey(cleanTitle(v.title)) !== key) continue;
      out.push(v.id);
    }
  } catch (e) {}
  return out;
}

// Prueba cada ID hasta que uno responda y suma hermanos con el mismo título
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

  if (data) {
    var sibs = findSiblings(data.title, ordered.concat(ids));
    for (var s = 0; s < sibs.length && ordered.length < MAX_IDS; s++) ordered.push(sibs[s]);
  }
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
