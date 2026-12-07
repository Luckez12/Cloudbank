// Cloudbank VidSrc v3.2.1: player loading and verification-stage observations.
/* VUEO_SHARED_DISCOVERY_CONTEXT_V1 */
function vueoSharedTmdb(url, fallback) {
  function trace(stage, details) {
    try {
      if (typeof globalThis !== "undefined" && typeof globalThis.vueoTrace === "function") {
        globalThis.vueoTrace(stage, details);
      }
    } catch (_) {}
  }
  function normalize(raw) {
    if (typeof raw === "string") {
      try { raw = JSON.parse(raw); } catch (_) { return null; }
    }
    if (!raw || typeof raw !== "object" || raw.error) return null;
    var tmdb = raw.tmdb;
    if (!tmdb || typeof tmdb !== "object") {
      if (!raw.title || (raw.mediaType !== "movie" && raw.mediaType !== "tv")) return null;
      var alternatives = Array.isArray(raw.aliases) ? raw.aliases.map(function(alias) {
        return { title: String(alias), iso_3166_1: "" };
      }) : [];
      tmdb = {
        id: raw.tmdbId,
        title: raw.mediaType === "movie" ? raw.title : undefined,
        name: raw.mediaType === "tv" ? raw.title : undefined,
        original_title: raw.mediaType === "movie" ? (raw.originalTitle || raw.title) : undefined,
        original_name: raw.mediaType === "tv" ? (raw.originalTitle || raw.title) : undefined,
        release_date: raw.mediaType === "movie" && raw.year ? String(raw.year) + "-01-01" : "",
        first_air_date: raw.mediaType === "tv" && raw.year ? String(raw.year) + "-01-01" : "",
        external_ids: { imdb_id: raw.imdbId || "" },
        alternative_titles: { titles: alternatives, results: alternatives }
      };
    }
    if (!tmdb.title && !tmdb.name) return null;
    trace("METADATA", { shared: true, title: raw.title || tmdb.title || tmdb.name || "",
      year: raw.year || "", imdbId: raw.imdbId || "",
      aliases: Array.isArray(raw.aliases) ? raw.aliases.length : 0 });
    return tmdb;
  }
  function local() {
    trace("METADATA_FALLBACK", { shared: false });
    return Promise.resolve().then(fallback);
  }
  try {
    if (typeof globalThis !== "undefined") {
      var direct = normalize(globalThis.VUEO_DISCOVERY_CONTEXT);
      if (direct) return Promise.resolve(direct);
      if (typeof globalThis.vueoDiscoveryContext === "function") {
        return Promise.resolve().then(function() {
          return globalThis.vueoDiscoveryContext(url);
        }).then(function(raw) {
          var shared = normalize(raw);
          return shared || local();
        }, local);
      }
    }
  } catch (_) {}
  return local();
}


/* VUEO_TITLE_PROFILE_V1 */
function buildTitleProfile(tmdb) {
  var primary = String(tmdb.title || tmdb.name || "").trim();
  var aliases = [];
  function add(value) {
    value = String(value || "").trim();
    if (value && aliases.indexOf(value) === -1) aliases.push(value);
  }
  add(primary);
  add(tmdb.original_title || tmdb.original_name);
  var alternate = tmdb.alternative_titles || {};
  (alternate.titles || alternate.results || []).forEach(function(item) { add(item.title); });
  return { title: primary, aliases: aliases };
}


/* CLOUDBANK_NUVIO_ADAPTER_V1 */
function cloudbankWrapProvider(provider, providerId, supportedTypes) {
  var upstream = provider.getStreams;
  var adapted = {};
  Object.keys(provider).forEach(function(key) { adapted[key] = provider[key]; });
  adapted.getStreams = function(tmdbId, mediaType, season, episode) {
    var args = Array.prototype.slice.call(arguments);
    var type = mediaType === "series" ? "tv" : mediaType;
    if (supportedTypes.indexOf(type) === -1 || !String(tmdbId || "").trim()) return Promise.resolve([]);
    if (type === "tv" && (season === null || season === "" || typeof season === "undefined" ||
        episode === null || episode === "" || typeof episode === "undefined" ||
        !Number.isInteger(Number(season)) || Number(season) < 0 ||
        !Number.isInteger(Number(episode)) || Number(episode) < 1)) return Promise.resolve([]);
    args[0] = String(tmdbId);
    args[1] = type;
    if (type === "tv") { args[2] = Number(season); args[3] = Number(episode); }
    return new Promise(function(resolve) {
      var finished = false;
      var timer = setTimeout(function() { finish([]); }, 19000);
      function finish(value) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        var seen = Object.create(null);
        var streams = Array.isArray(value) ? value.filter(function(stream) {
          if (!stream || typeof stream.url !== "string" || !/^(https?:\/\/|magnet:)/i.test(stream.url)) return false;
          // Preserve separate audio/server entries sharing the same media URL.
          var key = JSON.stringify([stream.url, stream.name, stream.headers, stream.subtitles]);
          if (seen[key]) return false;
          seen[key] = true;
          return true;
        }) : [];
        resolve(streams);
      }
      Promise.resolve().then(function() { return upstream.apply(provider, args); }).then(finish, function() { finish([]); });
    });
  };
  return adapted;
}

function cloudbankMetadataFetch(nativeFetch) {
  return function(url, options) {
    var text = typeof url === "string" ? url : url && url.url;
    var match = typeof text === "string" && /^https:\/\/api\.themoviedb\.org\/3\/(movie|tv)\/(\d+)(?:\?|$)/.exec(text);
    var method = options && options.method ? String(options.method).toUpperCase() : "GET";
    if (!match || method !== "GET") return nativeFetch(url, options);
    // Shared metadata covers details only; search/find/season/episode requests stay upstream.
    var response;
    return vueoSharedTmdb(text, function() {
      return nativeFetch(url, options).then(function(value) {
        response = value;
        if (!value.ok) throw new Error("TMDB HTTP " + value.status);
        return value.json();
      });
    }).then(function(tmdb) {
      var profile = buildTitleProfile(tmdb);
      if (!profile.title) throw new Error("TMDB title unavailable");
      var body = JSON.stringify(tmdb);
      return {
        ok: true, status: 200, statusText: "OK", url: text,
        headers: response ? response.headers : { get: function(name) {
          return String(name).toLowerCase() === "content-type" ? "application/json" : null;
        } },
        json: function() { return Promise.resolve(JSON.parse(body)); },
        text: function() { return Promise.resolve(body); }
      };
    });
  };
}

(function() {
  var originalModule = { exports: {} };
  var originalRequire = typeof require === "function" ? require : null;
  function portableRequire(name) {
    if (name !== "crypto-js" && name !== "cheerio-without-node-native") throw new Error("Unsupported embedded module: " + name);
    if (!originalRequire) throw new Error("Runtime module unavailable: " + name);
    return originalRequire(name);
  }
  (function(module, exports, require, fetch, self) {
/* CLOUDBANK_UPSTREAM_SOURCE_START */
// VidSrc v3.2.1: observe player loading, verification and stream-API stages.
var BASE = 'https://vidsrc.sh';
function log(message) { console.log('[VidSrc] ' + message); }
function sharedContext(id, type) {
  var raw = globalThis.VUEO_DISCOVERY_CONTEXT;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (_) { return {}; } }
  if (!raw || typeof raw !== 'object') return {};
  var meta = raw.tmdb || raw;
  return String(raw.tmdbId || meta.id) === id && (!raw.mediaType || raw.mediaType === type) ? meta : {};
}
function mediaKind(row) {
  var url;
  try { url = new URL(row.url); } catch (_) { return ''; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
  var path = url.pathname, mime = String(row.mimeType || row.mime || row.contentType || '').toLowerCase();
  if (/(?:^|[/_.-])(?:init|segment|trailer|preview|sample)(?:[/_.-]|$)/i.test(path)) return '';
  if (/\.m3u8$/i.test(path) || /mpegurl/.test(mime)) return 'hls';
  if (/\.mpd$/i.test(path) || /dash\+xml/.test(mime)) return 'dash';
  if (/\.mp4$/i.test(path) || /^video\/mp4/.test(mime)) return 'mp4';
  return '';
}
function headers(raw) {
  var out = {};
  if (raw && typeof raw === 'object') Object.keys(raw).forEach(function(key) {
    if (!/^(host|connection|content-length|accept-encoding|range)$/i.test(key) &&
        typeof raw[key] === 'string' && !/[\r\n\0]/.test(key + raw[key])) out[key] = raw[key];
  });
  return out;
}
async function getStreams(tmdbId, mediaType, season, episode) {
  var id = String(tmdbId || ''), type = mediaType === 'series' ? 'tv' : mediaType;
  if (!/^[1-9]\d*$/.test(id) || ['movie', 'tv'].indexOf(type) < 0) return [];
  if (type === 'tv' && (season === null || season === '' || typeof season === 'undefined' ||
      episode === null || episode === '' || typeof episode === 'undefined' ||
      !Number.isInteger(Number(season)) || Number(season) < 0 ||
      !Number.isInteger(Number(episode)) || Number(episode) < 1)) return [];
  if (typeof globalThis.webviewResolve !== 'function') {
    log('NO_RESULT: browser bridge unavailable; legacy server-hash parser removed'); return [];
  }
  var route = BASE + '/embed/' + type + '/' + id + (type === 'tv' ? '/' + Number(season) + '/' + Number(episode) : '');
  var started = Date.now(), meta = sharedContext(id, type);
  log('ROUTE: v3.2.1 website session; exact TMDB=' + id + ' ' + type +
    (type === 'tv' ? ' S' + Number(season) + 'E' + Number(episode) : '') + '; one browser session');
  log('BOOTSTRAP: website handles iframe API, session tokens, WASM and Turnstile; verification may prevent discovery');
  var session;
  try {
    session = await globalThis.webviewResolve(route, {
      directLoad: true, referer: BASE + '/', timeoutMs: 12000, finishAfterFirstMs: 300,
      waitForMediaReady: false, allowBlobMediaReady: false,
      captureSessionResponses: false, captureSubtitles: false, injectAbyssHook: false,
      suppressPopups: true, lockMainFrameHost: true, blockMatchedRequests: false,
      match: ['.m3u8', '.mpd', '.mp4'],
      blocked: ['doubleclick.net', 'googlesyndication.com', 'googleadservices.com'],
      framePlaySelectors: ['button#bigPlay'], playerFrameSelectors: ['iframe#player_frame'],
      stagePathPrefixes: {bootstrap: '/vs_src.php', player: '/embed/player/', api: '/api.php', verify: '/embed/verify.php', hls: '/npm/hls.js', decoder: '/embed/iframe_player/assets/vsdec.js', logic: '/embed/iframe_player/assets/player.js', wasm: '/wasm.php'},
      stageQueryKeys: {stream: 'stream_urls'},
      frameProgressEvents: ['vs:verified', 'vs:playerready'],
      frameConsoleMatchers: {devtools: 'permission to use devtool'},
      interactionTexts: [], clickDelaysMs: [0],
      viewportWidth: 1080, viewportHeight: 1080, clickX: 540, clickY: 540
    });
  } catch (_) { log('NO_RESULT: browser session failed'); return []; }
  var rows = session && Array.isArray(session.streams) ? session.streams : [];
  var frame = session && session.frameInteraction;
  if (frame && frame.version >= 1) {
    function count(value) { return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(10000, Math.floor(value))) : 0; }
    var requests = frame.requests || {}, errors = frame.errors || {};
    log('FRAME_FLOW: hook=' + (frame.hookSupported === true) + ' readyFrames=' + count(frame.readyFrames) +
      ' playClicks=' + count(frame.playClicks) + ' playerFrames=' + count(frame.playerFrames) +
      ' bootstrapRequests=' + count(requests.bootstrap) + ' playerRequests=' + count(requests.player) +
      ' apiRequests=' + count(requests.api) + ' apiHttpError=' + count(errors.api));
    if (frame.version >= 2) {
      var player = frame.documents && frame.documents.player || {}, progress = frame.progress || [], signals = frame.consoleSignals || {};
      log('FRAME_PLAYER: created=' + count(player.created) + ' domReady=' + count(player.ready) +
        ' loaded=' + count(player.loaded) + ' unloaded=' + count(player.unloaded) + ' scriptLoads=' + count(player.scriptLoads) +
        ' scriptErrors=' + count(player.scriptErrors) + ' runtimeErrors=' + count(player.runtimeErrors));
      log('PLAYER_STAGES: verified=' + count(progress[0]) + ' playerSignal=' + count(progress[1]) +
        ' streamRequests=' + count(requests.stream) + ' streamHttpError=' + count(errors.stream) +
        ' verifyRequests=' + count(requests.verify) + ' verifyHttpError=' + count(errors.verify) +
        ' decoderRequests=' + count(requests.decoder) + ' wasmRequests=' + count(requests.wasm) + ' wasmHttpError=' + count(errors.wasm) +
        ' clientRestrictionSignals=' + count(signals.devtools));
    } else log('PLAYER_STAGES: unavailable; separate VUEO player-stage diagnostics v2 required');
  } else log('FRAME_FLOW: frame interaction bridge unavailable; install separate VUEO frame-play patch');
  var seen = Object.create(null), output = [], rejectedDub = 0, unknownKind = 0, rejectedObservation = 0;
  var detailed = session && session.sessionResponseVersion === 1;
  rows.forEach(function(row) {
    if (!row) return;
    // Basic bridge results legitimately omit observation flags. Do not
    // discard them or replay their URL with a separate native HTTP request.
    var hasFlags = typeof row.networkObserved === 'boolean' || typeof row.responseObserved === 'boolean';
    if ((detailed || hasFlags) && row.networkObserved !== true && row.responseObserved !== true) { rejectedObservation++; return; }
    var kind = mediaKind(row);
    if (!kind) { unknownKind++; return; }
    if (seen[row.url]) return;
    var original = String(meta.original_language || '').toLowerCase();
    var audio = String(row.audioLanguage || '').toLowerCase();
    if (row.isDubbed === true && row.isDualAudio !== true && (!original || audio !== original)) { rejectedDub++; return; }
    var h = headers(row.headers);
    // Keep session-observed headers. The nested player, not the landing page,
    // is the authoritative Referer when a host requires one.
    if (row.referer && !Object.keys(h).some(function(k) { return k.toLowerCase() === 'referer'; }) &&
        /^https?:\/\//i.test(row.referer) && !/[\r\n\0]/.test(row.referer)) h.Referer = row.referer;
    seen[row.url] = true;
    output.push({ name: 'VidSrc', title: meta.title || meta.name || 'VidSrc', serverName: 'Website',
      url: row.url, headers: h, provider: 'vidsrc', type: kind,
      mimeType: kind === 'hls' ? 'application/x-mpegURL' : kind === 'dash' ? 'application/dash+xml' : 'video/mp4',
      isAdaptive: kind !== 'mp4', quality: kind !== 'mp4' ? 'Auto' : String(row.quality || 'Unknown'),
      audioLanguage: row.audioLanguage || undefined,
      _master: row.isMaster === true || /(?:^|\/)(?:master|index)\.m3u8(?:[?#]|$)/i.test(row.url) });
  });
  // Prefer an observed master; never fetch, split or filter its variants.
  output.sort(function(a, b) { return Number(b._master) - Number(a._master); });
  output = output.slice(0, 3).map(function(row) { delete row._master; return row; });
  var d = session && session.diagnostics || {};
  var finish = session && ['timeout', 'load-error', 'media-ready', 'response-media', 'network-candidate', 'first-candidate'].indexOf(session.finishReason) >= 0 ? session.finishReason : 'not-provided';
  log('SESSION: mode=' + (detailed ? 'detailed' : 'basic') + ' finish=' + finish +
    ' pageFinished=' + (typeof d.pageFinished === 'boolean' ? d.pageFinished : 'not-provided') +
    ' captured=' + rows.length + ' unknownKind=' + unknownKind + ' observationRejected=' + rejectedObservation +
    ' explicitDubRejected=' + rejectedDub + ' elapsedMs=' + (Date.now() - started));
  log('RESULT: ' + output.length + ' browser-captured media candidates; master unchanged; native HTTP calls=0; playback unverified');
  if (!output.length) log('NO_MEDIA: no eligible media in browser result; no separate API/token replay or HTTP probes');
  return output;
}
module.exports = { getStreams: getStreams };
/* CLOUDBANK_UPSTREAM_SOURCE_END */
  })(originalModule, originalModule.exports, portableRequire, cloudbankMetadataFetch(fetch), typeof globalThis !== "undefined" ? globalThis : global);
  if (typeof originalModule.exports.getStreams !== "function") throw new Error("Upstream getStreams missing");
  module.exports = cloudbankWrapProvider(originalModule.exports, "vidsrc", ["movie", "tv"]);
  if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
  if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
  if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
})();

/* CLOUDBANK_PLAYIMDB_DISPLAY_START */
/* CLOUDBANK_PLAYIMDB_DISPLAY_V1
 * Embedded in each provider: the app downloads standalone JavaScript files.
 * Presentation only. No network requests and no changes to playback fields.
 */
function cloudbankDisplayInstall(provider, providerName, providerId, logo) {
  var details = Object.create(null);
  var keys = [];
  function remember(key, value) {
    if (!details[key]) keys.push(key);
    details[key] = value;
    while (keys.length > 16) delete details[keys.shift()];
  }
  if (typeof vueoSharedTmdb === "function") {
    var shared = vueoSharedTmdb;
    vueoSharedTmdb = function(url, fallback) {
      var match = /\/3\/(movie|tv)\/(\d+)(?:\?|$)/.exec(String(url));
      return Promise.resolve(shared(url, fallback)).then(function(value) {
        if (match && value && typeof value === "object") remember(match[1] + "/" + match[2], value);
        return value;
      });
    };
  }
  function clean(value) {
    if (typeof value !== "string" && typeof value !== "number") return "";
    return String(value).replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u2600-\u27BF\uFE0F\u200D]/g, "").replace(/\s+/g, " ").trim();
  }
  function usable(value) {
    var text = clean(value);
    return /^(?:unknown(?: title)?|n\/?a|none|null|undefined|auto|stream|original[- ]audio)$/i.test(text) ? "" : text;
  }
  function unique(list) {
    return list.filter(function(value, index) { return value && list.indexOf(value) === index; });
  }
  var languages = { en: "English", eng: "English", english: "English", ms: "Malay", msa: "Malay", may: "Malay", malay: "Malay", id: "Indonesian", ind: "Indonesian", indo: "Indonesian", indonesian: "Indonesian", hi: "Hindi", hin: "Hindi", hindi: "Hindi", ta: "Tamil", tam: "Tamil", tamil: "Tamil", te: "Telugu", tel: "Telugu", telugu: "Telugu", ja: "Japanese", jpn: "Japanese", japanese: "Japanese", ko: "Korean", kor: "Korean", korean: "Korean", zh: "Chinese", zho: "Chinese", chi: "Chinese", chinese: "Chinese", es: "Spanish", spa: "Spanish", spanish: "Spanish", fr: "French", fra: "French", fre: "French", french: "French", de: "German", deu: "German", ger: "German", german: "German", ar: "Arabic", ara: "Arabic", arabic: "Arabic", pt: "Portuguese", por: "Portuguese", portuguese: "Portuguese", ru: "Russian", rus: "Russian", russian: "Russian", it: "Italian", ita: "Italian", italian: "Italian", th: "Thai", tha: "Thai", thai: "Thai", vi: "Vietnamese", vie: "Vietnamese", vietnamese: "Vietnamese", ml: "Malayalam", mal: "Malayalam", malayalam: "Malayalam", bn: "Bengali", ben: "Bengali", bengali: "Bengali", tr: "Turkish", tur: "Turkish", turkish: "Turkish" };
  function language(value) {
    var text = clean(value).toLowerCase().replace(/[-_](?:us|gb|my|id|cn|tw|br|pt)$/, "");
    return languages[text] || "";
  }
  function metadata(id, type) {
    if (details[type + "/" + id]) return details[type + "/" + id];
    var raw = typeof globalThis !== "undefined" ? globalThis.VUEO_DISCOVERY_CONTEXT : null;
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch (_) { raw = null; } }
    if (!raw || typeof raw !== "object") return {};
    var tmdb = raw.tmdb || raw;
    var contextId = raw.tmdbId || tmdb.id;
    if (String(contextId) !== String(id) || (raw.mediaType && raw.mediaType !== type)) return {};
    return tmdb;
  }
  function format(stream, meta, type, season, episode) {
    if (!stream || typeof stream !== "object" || !stream.url) return stream;
    var output = Object.assign({}, stream);
    var originalTitle = typeof stream.title === "string" ? stream.title : "";
    var displayTitle = usable(stream.sourceTitle || stream.animeTitle || meta.title || meta.name);
    var lines = [];
    if (displayTitle) {
      lines.push(displayTitle);
    } else {
      // Keep a source-provided content title when it is recognisable as one.
      var first = clean(originalTitle.split(/\r?\n/)[0]);
      var providerLabel = clean(providerName.replace(/\s+V\d+$/i, ""));
      var isProviderTitle = providerLabel && first.toLowerCase().indexOf(providerLabel.toLowerCase()) === 0;
      var isTechnicalTitle = /^(?:\d{3,4}p|4k|Server\s+\d+|Unknown|Subtitles:|WEB[- ]DL|BluRay|HLS|M3U8|MP4|DASH)\b/i.test(first);
      if (first && /[A-Za-z\u0080-\uFFFF]/.test(first) && !isProviderTitle && !isTechnicalTitle) lines.push(first.replace(/\s*[-·|]\s*S\d+E\d+(?:\s*\([^)]*\))?\s*$/i, ""));
    }
    var text = [stream.name, originalTitle, stream.fileName, stream.filename, stream.videoCodec, stream.codec, stream.audioCodec, stream.audioChannels, stream.releaseSource, stream.sourceQuality, stream.hdr].map(clean).join(" ");
    // Film titles containing words such as English or BluRay are not technical metadata.
    var contentTitle = lines[0] || "";
    if (contentTitle) text = text.split(contentTitle).join("");
    var quality = usable(stream.quality);
    var resolution = /\b(2160|1440|1080|720|576|480|360|240|144)p?\b/i.exec(quality);
    if (!resolution) resolution = /\b(2160|1440|1080|720|576|480|360|240|144)p\b/i.exec(text);
    var qualityLabel = resolution ? (resolution[1] === "2160" ? "4K" : resolution[1] + "p") : (/\b4k\b/i.test(quality + " " + text) ? "4K" : "");
    var audioLang = language(stream.audioLanguage || stream.language || stream.lang);
    var audioLanguages = Array.isArray(stream.audioLanguages) ? unique(stream.audioLanguages.map(language)) : [];
    if (!audioLang && audioLanguages.length === 1) audioLang = audioLanguages[0];
    var explicitAudio = /\b(English|Malay|Indonesian|Hindi|Tamil|Telugu|Japanese|Korean|Chinese|Spanish|French|Arabic)[ -]Audio\b/i.exec(text);
    if (!audioLang && explicitAudio) audioLang = language(explicitAudio[1]);
    var labelledAudio = /🌍\s*([^|\n]+)/.exec(originalTitle);
    if (!audioLang && labelledAudio) audioLang = language(labelledAudio[1]);
    var filenameAudio = /(?:^|[._ -])(English|Malay|Indonesian|Hindi|Tamil|Telugu|Japanese|Korean|Chinese)(?=[._ -]|$)/i.exec(clean(stream.fileName || stream.filename));
    if (!audioLang && filenameAudio) audioLang = language(filenameAudio[1]);
    // MovieBlast exposes its language as a trailing parenthesised code.
    var parenthesised = /\(([A-Za-z]{2,3})\)\s*$/.exec(clean(originalTitle));
    if (!audioLang && parenthesised) audioLang = language(parenthesised[1]);
    var audioLabel = audioLang ? audioLang + " Audio" : "";
    if (audioLanguages.length > 1) audioLabel = "Multi Audio (" + audioLanguages.join(", ") + ")";
    if (/^original$/i.test(clean(stream.audioLanguage)) || /\boriginal[- ]audio\b/i.test(text)) audioLabel = "Original Audio";
    if (/\bdual[- ]audio\b/i.test(text)) audioLabel = "Dual Audio" + (audioLang ? " (" + audioLang + ")" : "");
    else if (/\b(?:multi[- ]audio|multilingual)\b/i.test(text)) audioLabel = "Multi Audio" + (audioLang ? " (" + audioLang + ")" : "");
    var server = usable(stream.serverName || stream.server || stream.sourceName);
    var labelledServer = /📌\s*([^|\n]+)/.exec(originalTitle);
    if (!server && labelledServer) server = usable(labelledServer[1]);
    if (!server) {
      server = clean(stream.name);
      [providerName, providerName.replace(/\s+V\d+$/i, ""), providerId, providerId.replace(/-v\d+$/, "")].forEach(function(label) {
        label = clean(label);
        if (!label) return;
        if (server.toLowerCase().indexOf(label.toLowerCase()) === 0) server = server.slice(label.length).trim();
      });
      if (!server) {
        var titleServer = clean(originalTitle);
        var baseLabel = clean(providerName.replace(/\s+V\d+$/i, ""));
        if (baseLabel && titleServer.toLowerCase().indexOf(baseLabel.toLowerCase() + " - ") === 0) {
          server = titleServer.slice(baseLabel.length + 3).replace(/\([A-Za-z]{2,3}\)\s*$/, "").trim();
        }
      }
      server = server.replace(/\b\d{3,4}p\b|\b(?:4k|FHD|UHD|Auto)\b/gi, "")
        .replace(/\((?:English|Hindi|Tamil|Telugu|Malay|Indonesian|EN|HI|TA|TE|MS|ID)\)/gi, "").trim();
      // Keep descriptive host names; omit names consisting of quality/audio labels.
      if (/\b(?:\d{3,4}p|4k|audio|FHD|UHD|HLS|M3U8|MP4|BluRay|WEB-DL)\b/i.test(server)) {
        var numbered = /\bServer\s+\d+\b/i.exec(server);
        server = numbered ? numbered[0] : "";
      }
      server = usable(server.replace(/^[|·: -]+|[|·: -]+$/g, ""));
      if (server.length > 80) server = "";
    }
    var numberedServer = /(?:^|[|\n])\s*(?:📌\s*)?(Server \d+)(?:\s*$|\s*[|\n])/i.exec(originalTitle);
    if (!server && numberedServer) server = numberedServer[1];
    var path = String(stream.url).split(/[?#]/)[0];
    var formatLabel = /\.m3u8$/i.test(path) ? "HLS" : /\.mp4$/i.test(path) ? "MP4" : /\.mkv$/i.test(path) ? "MKV" : /\.mpd$/i.test(path) ? "DASH" : "";
    if (!formatLabel) {
      var declared = clean(stream.format || stream.mimeType || stream.type);
      if (/^(?:hls|m3u8|application\/(?:vnd\.apple\.mpegurl|x-mpegurl))$/i.test(declared)) formatLabel = "HLS";
      else if (/^(?:mp4|video\/mp4)$/i.test(declared)) formatLabel = "MP4";
      else if (/^(?:dash|application\/dash\+xml)$/i.test(declared)) formatLabel = "DASH";
    }
    var title = lines[0] || "";
    var seasonNumber = Number(season);
    var episodeNumber = Number(episode);
    var episodeLabel = type === "tv" && season != null && clean(season) !== "" &&
      Number.isInteger(seasonNumber) && seasonNumber >= 0 &&
      Number.isInteger(episodeNumber) && episodeNumber > 0
      ? "S" + String(seasonNumber).padStart(2, "0") + "E" + String(episodeNumber).padStart(2, "0") : "";
    var titleLine = [title, episodeLabel].filter(Boolean).join(" | ");
    var videoLine = [server, qualityLabel || (/^auto$/i.test(clean(stream.quality)) ? "Auto" : quality), formatLabel].filter(Boolean).join(" | ");
    var tracks = Array.isArray(stream.subtitles) ? stream.subtitles.filter(function(track) {
      return track && (track.url || track.file || track.src);
    }) : [];
    var subtitleLanguages = unique(tracks.map(function(track) {
      var label = usable(track.language || track.lang || track.name || track.label);
      return language(label) || label;
    }));
    var subtitleType = clean(stream.subtitleType).toLowerCase();
    var sub = subtitleType === "hardsub" ? "Hardsub" : subtitleType === "softsub" || tracks.length ? "Softsub" : /\bsub\b/i.test(stream.audioType || "") ? "Sub" : "";
    if (sub === "Softsub" && subtitleLanguages.length) {
      sub += ": " + subtitleLanguages.slice(0, 2).join(", ");
      if (subtitleLanguages.length > 2) sub += " +" + (subtitleLanguages.length - 2);
    }
    if (providerId === "playimdb") {
      var evidence = /(?:^|\|)\s*([^|]+ \(filename\))\s*$/.exec(stream.name || "");
      audioLabel = evidence ? evidence[1].replace(/-Audio/i, " Audio") : "";
    }
    var trackLine = [sub ? "💬 " + sub : "", audioLabel ? "🔊 " + audioLabel : ""].filter(Boolean).join(" | ");
    var circle = /^\s*(🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪)/u.exec(stream.name || "");
    output.name = (circle ? circle[1] : "⚪") + " " + providerName;
    output.title = [titleLine ? "🎬 " + titleLine : "", videoLine ? "🌐 " + videoLine : "", trackLine].filter(Boolean).join("\n");
    if (!output.serverName && !output.server && server) output.serverName = server;
    if (logo && !output.logo) output.logo = logo;
    return output;
  }
  var original = provider.getStreams;
  var adapted = Object.assign({}, provider);
  adapted.getStreams = function(id, type, season, episode) {
    var args = arguments;
    var mediaType = type === "series" ? "tv" : type;
    return Promise.resolve().then(function() { return original.apply(provider, args); }).then(function(streams) {
      if (!Array.isArray(streams)) return streams;
      var meta = metadata(id, mediaType);
      return streams.map(function(stream) {
        try { return format(stream, meta, mediaType, season, episode); } catch (_) { return stream; }
      });
    });
  };
  return adapted;
}
module.exports = cloudbankDisplayInstall(module.exports, "VidSrc", "vidsrc", "https://i.postimg.cc/ncMLBsLJ/vidsrc.png");
if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
/* CLOUDBANK_PLAYIMDB_DISPLAY_END */
