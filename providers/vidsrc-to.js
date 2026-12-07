/* VidSrc.to 1.0.2 — direct TMDB embed route, existing VUEO WebView.
 * VUEO_SHARED_DISCOVERY_CONTEXT_V1: metadata is for display only.
 * VUEO_TITLE_PROFILE_V1: exact TMDB route; no fuzzy title search.
 * Confirmed docs: https://vidsrc.to/ ; movie + episode HTML fetched 2026-10-17.
 * Uses native JS/cookie handling. No CAPTCHA solver or clearance guarantee.
 */
(function () {
  var BASE = 'https://vidsrc.to';
  var BLOCKED = ['effectivecpmnetwork', 'doubleclick', 'googlesyndication',
    'googleadservices', 'popads', 'popcash', 'adsterra', 'exoclick', '/ads/', '/vast'];
  function log(s) { console.log('[VidSrc.to] ' + s); }
  function trace(stage, details) {
    try { if (typeof globalThis.vueoTrace === 'function') globalThis.vueoTrace(stage, details); } catch (_) {}
  }
  function blocked(url) {
    var s = String(url).toLowerCase();
    return BLOCKED.some(function (v) { return s.indexOf(v) !== -1; });
  }
  function bounded(work, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { finish(null); }, ms);
      function finish(value) { if (!done) { done = true; clearTimeout(timer); resolve(value); } }
      Promise.resolve().then(work).then(finish, function () { finish(null); });
    });
  }
  function headers(row, player) {
    var out = {}, src = row.headers || {};
    Object.keys(src).forEach(function (key) {
      if (/^(host|connection|content-length|accept-encoding|range|sec-.*)$/i.test(key)) return;
      out[key] = String(src[key]);
    });
    if (!Object.keys(out).some(function (k) { return k.toLowerCase() === 'referer'; })) out.Referer = player;
    return out;
  }
  function display(id, type, season, episode) {
    var raw = globalThis.VUEO_DISCOVERY_CONTEXT;
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (_) { raw = null; } }
    var meta = raw && (raw.tmdb || raw);
    if (!meta || String(raw.tmdbId || meta.id) !== id || (raw.mediaType && raw.mediaType !== type)) return '';
    var title = String(meta.title || meta.name || raw.title || '');
    return title + (type === 'tv' ? ' · S' + season + 'E' + episode : '');
  }
  function language(row) {
    var raw = String(row.language || row.lang || row.srclang || row.label || '').trim();
    var key = raw.toLowerCase().replace(/[_-].*$/, '').replace(/[^a-z]/g, '');
    var codes = {en:'en',eng:'en',english:'en',ms:'ms',msa:'ms',may:'ms',malay:'ms',bahasamelayu:'ms',id:'id',ind:'id',indo:'id',indonesian:'id',bahasaindonesia:'id'};
    var named = /\b(English|Malay|Indonesian)\b/i.exec(String(row.label || row.name || ''));
    return codes[key] || (named ? codes[named[1].toLowerCase()] : (/^[a-z]{2,3}$/.test(key) ? key : 'und'));
  }
  function hasCues(text) {
    text = String(text || '').replace(/^\uFEFF/, '').trim();
    if (/^(?:<!doctype|<html|<\?xml)/i.test(text) || /#xywh[=:]/i.test(text)) return false;
    return /(?:^|\n)(?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3}\s+-->\s+(?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3}[^\n]*\n[^\n]*\S/.test(text);
  }
  async function verifiedSubtitles(result, player) {
    if (!result || !Array.isArray(result.subtitles)) log('SUBTITLE: native subtitle bridge unavailable; install companion app patch');
    var rows = result && Array.isArray(result.subtitles) ? result.subtitles.slice(0,32) : [];
    // HLS subtitle renditions stay in the original master playlist; only sidecars are forwarded.
    var seen = Object.create(null);
    rows = rows.filter(function(row) {
      if (!row || /thumbnail|sprite|chapter/i.test(String(row.label || row.kind || '')) || !/^https?:\/\//i.test(String(row.url || '')) || blocked(row.url) || seen[row.url]) return false;
      seen[row.url] = true; return true;
    });
    rows.sort(function(a,b) {
      function rank(r) { var i=['en','ms','id'].indexOf(language(r)); return i<0?3:i; }
      return rank(a)-rank(b);
    });
    log('SUBTITLE: captured=' + rows.length);
    var verified = await Promise.all(rows.slice(0,8).map(function(row) {
      return bounded(async function() {
        var h = headers(row, player);
        var response = await fetch(row.url, {headers:h, redirect:'follow'});
        if (!response.ok) return null;
        var body = await response.text();
        if (!hasCues(body)) return null;
        var lang=language(row), label=String(row.label || row.name || lang || 'Subtitle');
        return {url:response.url || row.url, language:lang, label:label, headers:h,
          mimeType:/^\s*(?:\uFEFF)?WEBVTT/.test(body)?'text/vtt':'application/x-subrip'};
      }, 1200);
    }));
    var out=verified.filter(Boolean);
    log('SUBTITLE: validated=' + out.length + '; cue text checked');
    return out;
  }
  async function getStreams(tmdbId, mediaType, season, episode) {
    var id = String(tmdbId || ''), type = mediaType === 'series' ? 'tv' : mediaType;
    if (!/^[1-9]\d*$/.test(id) || (type !== 'movie' && type !== 'tv')) return [];
    if (type === 'tv' && (season === null || season === '' || typeof season === 'undefined' ||
        !Number.isInteger(Number(season)) || Number(season) < 0 ||
        !Number.isInteger(Number(episode)) || Number(episode) < 1)) return [];
    season = Number(season); episode = Number(episode);
    var embed = BASE + '/embed/' + type + '/' + id + (type === 'tv' ? '/' + season + '/' + episode : '');
    log('ROUTE: TMDB=' + id + ' type=' + type + (type === 'tv' ? ' S' + season + 'E' + episode : '') + '; exact ID route, no title search');
    trace('CANDIDATE', { provider: 'vidsrc-to', tmdbId: id, mediaType: type, season: type === 'tv' ? season : null, episode: type === 'tv' ? episode : null, method: 'exact-tmdb-route' });
    if (typeof globalThis.webviewResolve !== 'function') {
      log('UNAVAILABLE: native webviewResolve bridge required'); return [];
    }
    var player = embed;
    log('PLAYER: original VidSrc.to entry; preserve iframe context');
    log('WEBVIEW: one session; native JavaScript/cookies; no HTTP preflight');
    var result = await bounded(function () {
      return globalThis.webviewResolve(player, {
        referer: 'https://yumeflix.site/', directLoad: true, captureSubtitles: true, timeoutMs: 12000,
        finishAfterFirstMs: 500, suppressPopups: true, lockMainFrameHost: false,
        interactionTexts: ['play', 'watch now', 'continue'], viewportWidth: 1080, viewportHeight: 1080,
        clickX: 540, clickY: 600, clickDelaysMs: [650, 1300, 2200, 3400, 5000, 7000, 9500],
        match: ['.m3u8'], blocked: BLOCKED
      });
    }, 12500);
    var rows = result && Array.isArray(result.streams) ? result.streams : [];
    var seen = Object.create(null);
    rows = rows.filter(function (row) {
      if (!row || !/^https?:\/\//i.test(String(row.url || '')) || blocked(row.url) ||
          !/\.m3u8(?:$|[?#])/i.test(row.url)) return false;
      if (seen[row.url]) return false;
      seen[row.url] = true; return true;
    });
    // Prefer an observed master URL, never invent one from a variant URL.
    rows.sort(function (a, b) { return Number(/master/i.test(b.url)) - Number(/master/i.test(a.url)); });
    log('CAPTURE: ' + rows.length + ' HLS candidates');
    for (var i = 0; i < Math.min(rows.length, 2); i++) {
      var row = rows[i], playbackHeaders = headers(row, player);
      var verified = await bounded(async function () {
        var response = await fetch(row.url, { headers: playbackHeaders, redirect: 'follow' });
        if (!response.ok) { log('VERIFY: HTTP ' + response.status); return null; }
        var text = String(await response.text()).replace(/^\uFEFF/, '').trim();
        if (text.indexOf('#EXTM3U') !== 0) return null;
        var master = /#EXT-X-STREAM-INF:/.test(text);
        if (!master && !/#EXTINF:/.test(text)) return null;
        return { url: response.url || row.url, master: master, text: text };
      }, 1800);
      if (!verified) continue;
      log('VERIFIED: ' + (verified.master ? 'master HLS' : 'media HLS') + '; stop extraction');
      trace('VERIFICATION', { provider: 'vidsrc-to', playlist: true, masterHls: verified.master,
        matching: 'requested TMDB route; audiovisual content unverified' });
      var subtitles = await verifiedSubtitles(result, player);
      return [{ name: 'VidSrc.to', title: display(id, type, season, episode) || 'VidSrc.to',
        url: verified.url, headers: playbackHeaders, quality: 'Auto', type: 'hls',
        provider: 'vidsrc-to', subtitles: subtitles }];
    }
    log('RESULT: 0 validated HLS streams; possible challenge, unavailable player, timeout or unsupported transport'); return [];
  }
  module.exports = { getStreams: getStreams };
  globalThis.getStreams = getStreams;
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
module.exports = cloudbankDisplayInstall(module.exports, "VidSrc.to", "vidsrc-to", "https://www.google.com/s2/favicons?domain=vidsrc.to&sz=128");
if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
/* CLOUDBANK_PLAYIMDB_DISPLAY_END */
