// Imported provider: playimdb; upstream commit 3f09a6ff4360498895e622877af7a32212f75038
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


/* CLOUDBANK_PLAYIMDB_AUDIO_EVIDENCE_V1 */
function cloudbankPlayImdbAudioLabel(fileName) {
  // Filename hints are not a probe of the media's actual audio tracks.
  var text = String(fileName || "").toLowerCase();
  var english = /(?:^|[^a-z])(?:english|eng)(?:$|[^a-z])/.test(text);
  var japanese = /(?:^|[^a-z])(?:japanese|jpn|jap)(?:$|[^a-z])/.test(text);
  var hindi = /(?:^|[^a-z])(?:hindi|hin)(?:$|[^a-z])/.test(text);
  var languages = [];
  if (japanese) languages.push("Japanese");
  if (english) languages.push("English");
  if (hindi) languages.push("Hindi");
  var dual = /(?:^|[^a-z])dual(?:[-_. ]?audio)?(?:$|[^a-z])/.test(text);
  var multi = /(?:^|[^a-z])multi(?:[-_. ]?audio|lingual)?(?:$|[^a-z])/.test(text);
  if (languages.length > 1) {
    return { name: "Multi-Audio (filename)", display: languages.join(" + ") + " (filename)" };
  }
  // A dual/multi file can contain additional languages absent from its name.
  if (dual || multi) {
    var kind = dual ? "Dual-Audio" : "Multi-Audio";
    return { name: kind + " (filename)", display: kind + (languages.length ? ": " + languages[0] : "") + " (filename)" };
  }
  if (languages.length === 1) {
    return { name: languages[0] + "-Audio (filename)", display: languages[0] + " (filename)" };
  }
  return { name: "Audio-Unverified", display: "Audio unverified" };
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
    if (type === "tv" && (season == null || String(season).trim() === "" ||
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

function playImdbUrls(values) {
  var seen = Object.create(null);
  return (Array.isArray(values) ? values : []).reduce(function(urls, value) {
    var url = typeof value === "string" ? value : value && value.url;
    if (typeof url !== "string") return urls;
    url = url.trim();
    if (/^https?:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/i.test(url) && !seen[url]) {
      seen[url] = true;
      urls.push(url);
    }
    return urls;
  }, []);
}

function playImdbMetadataWithDeadline(load, type) {
  var fallback = { name: "Unknown Title", year: "N/A", duration: type === "tv" ? "45 min" : "90 min" };
  var timer;
  var deadline = new Promise(function(resolve) {
    timer = setTimeout(function() { resolve(fallback); }, 2500);
  });
  var metadata = Promise.resolve().then(load).catch(function() { return fallback; });
  return Promise.race([metadata, deadline]).then(function(value) {
    clearTimeout(timer);
    return value;
  });
}

// Normalize successful API replies before the upstream parser sees them.
function cloudbankPlayImdbFetch(nativeFetch) {
  return function(url, options) {
    var address = typeof url === "string" ? url : url && url.url;
    if (typeof address !== "string" ||
        !/^https:\/\/streamdata\.vaplayer\.ru\/api\.php(?:\?|$)/.test(address)) {
      return nativeFetch(url, options);
    }
    return nativeFetch(url, options).then(function(response) {
      if (!response.ok) {
        console.log("[PlayIMDb] API HTTP status:", response.status);
        return response;
      }
      return {
        ok: response.ok, status: response.status, statusText: response.statusText,
        url: response.url, headers: response.headers,
        json: function() {
          return response.json().then(function(body) {
            var data = body && body.data;
            if (String(body && body.status_code) !== "200" || !data) {
              console.log("[PlayIMDb] API reply did not report success with stream data");
              return body;
            }
            var cast = playImdbUrls(data.cast_urls);
            var streams = playImdbUrls(data.stream_urls).filter(function(url) {
              return cast.indexOf(url) === -1;
            });
            data.stream_urls = streams;
            if (Array.isArray(body.default_subs)) {
              body.default_subs = body.default_subs.filter(function(item) {
                return item && typeof item.url === "string" && item.url.trim();
              });
            }
            console.log("[PlayIMDb] API direct candidates:", streams.length, "cast URLs skipped:", cast.length);
            return body;
          });
        }
      };
    });
  };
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
var _0x591515=_0x351c;function _0xad54(){var _0x5b8953=['Aw5JBhvKzxm','mJC5nZe0mhLYAw1QEG','txvSDgKTqxvKAw8','BMv4Da','zgLYzwn0','ihWG8j+tJca','jMvWAxnVzgu9','mZG0nta1otjrvLnAue8','nZiWua','Ahr0Chm6lY9HCgKUDgHLBw92AwvKyI5VCMCVmY90DI8','C3rYzwfTx3vYBhm','jNnLyxnVBJ0','z2v0t3DUuhjVCgvYDhLtEw1IB2XZ','z2v0u3rYzwfTCW','BwvZC2fNzq','zgvMyxvSDf9ZDwjZ','DxjS','AgLUzgK','zgf0yq','xsbgzxrJAgLUzYbZDhjLyw0Gzgf0ysbMCM9TiefqstOG','BgfUzW','BMfTzq','DgHLBG','mta4mfa','ihWG','mta4mha','ANnVBG','C3rHDhvZx2nVzgu','l2vWAxnVzguV','C3bSAxq','8j+oRca','ig1PBG','C2LNBMfS','rw5NBgLZAa','mZK1nJiZnM55qwLZsW','mta0ntG1ovfirfrfCa','mZK2odi0nePcB25yyW','rw5NBgLZAcdIGkiGsgLUzgK','mJaW','mJe2mha','8j+FOsbqBgf5su1eyG','ttnvoa','tuTw','mta2mJK1ngDhsLjIqW','xsbMzxrJAePZB24GzxjYB3i6ia','nZiWCcbira','zg9Uzq','ChvZAa','ic0GuW','mtrvq1nUrve','zgvMAw5LuhjVCgvYDhK','ChjVCgvYDhLjC0vUDw1LCMfIBgu','zgvMAw5LuhjVCgvYDgLLCW','zxHWB3j0CW','Bg9N','otaGBwLU','C3vIDgL0BgvZ','mJe2mfa','y2fSBa','CNvUDgLTzq','DgL0Bgu','Bw92Awu','tI9b','nJHLmdK0nJK5nti1yJe4ytCWyMfImMy4nMiXzMe3mdy','zhvYyxrPB24','xsbfCNjVCJOG','ChjVDg90ExbL','CMvZB2X2zq','C2vYAwvZ','vw5RBM93BIbuAxrSzq','Dg9mB3DLCKnHC2u','p3rTzgi9','mJCYnJG2mMXKD1rsCq','z2v0t3DUuhjVCgvYDhLezxnJCMLWDg9YCW'];_0xad54=function(){return _0x5b8953;};return _0xad54();}(function(_0x1a6b99,_0x50df14){var _0x21e418={_0x519459:0xa5,_0x2893b7:0xa6,_0x3585c6:0xa4,_0x4ee6a6:0xad,_0x13d94f:0xb3},_0x4d1a38=_0x351c,_0x115ae2=_0x1a6b99();while(!![]){try{var _0x228a42=-parseInt(_0x4d1a38(_0x21e418._0x519459))/0x1+-parseInt(_0x4d1a38(0x80))/0x2+-parseInt(_0x4d1a38(_0x21e418._0x2893b7))/0x3+-parseInt(_0x4d1a38(_0x21e418._0x3585c6))/0x4+parseInt(_0x4d1a38(0x83))/0x5+parseInt(_0x4d1a38(_0x21e418._0x4ee6a6))/0x6*(parseInt(_0x4d1a38(_0x21e418._0x13d94f))/0x7)+parseInt(_0x4d1a38(0x89))/0x8;if(_0x228a42===_0x50df14)break;else _0x115ae2['push'](_0x115ae2['shift']());}catch(_0x50116c){_0x115ae2['push'](_0x115ae2['shift']());}}}(_0xad54,0xf3e3d));var __defProp=Object[_0x591515(0xb4)],__defProps=Object[_0x591515(0xb6)],__getOwnPropDescs=Object[_0x591515(0x81)],__getOwnPropSymbols=Object[_0x591515(0x8e)],__hasOwnProp=Object[_0x591515(0xc4)]['hasOwnProperty'],__propIsEnum=Object['prototype'][_0x591515(0xb5)],__defNormalProp=(_0x1b278f,_0x4056c3,_0x70e7f3)=>_0x4056c3 in _0x1b278f?__defProp(_0x1b278f,_0x4056c3,{'enumerable':!![],'configurable':!![],'writable':!![],'value':_0x70e7f3}):_0x1b278f[_0x4056c3]=_0x70e7f3,__spreadValues=(_0x2b23de,_0xbe8bfa)=>{var _0x1d271a=_0x591515;for(var _0x529cd0 in _0xbe8bfa||(_0xbe8bfa={}))if(__hasOwnProp['call'](_0xbe8bfa,_0x529cd0))__defNormalProp(_0x2b23de,_0x529cd0,_0xbe8bfa[_0x529cd0]);if(__getOwnPropSymbols)for(var _0x529cd0 of __getOwnPropSymbols(_0xbe8bfa)){if(__propIsEnum[_0x1d271a(0xbc)](_0xbe8bfa,_0x529cd0))__defNormalProp(_0x2b23de,_0x529cd0,_0xbe8bfa[_0x529cd0]);}return _0x2b23de;},__spreadProps=(_0x2ec486,_0x39c3da)=>__defProps(_0x2ec486,__getOwnPropDescs(_0x39c3da)),__async=(_0x37b65b,_0x170b08,_0x488249)=>{var _0x32836b={_0x30c019:0x85};return new Promise((_0x9bda57,_0x583983)=>{var _0x129858=_0x351c,_0x548817=_0x5f4b48=>{try{_0x597fac(_0x488249['next'](_0x5f4b48));}catch(_0x34a995){_0x583983(_0x34a995);}},_0x2a2afe=_0x200266=>{try{_0x597fac(_0x488249['throw'](_0x200266));}catch(_0x5d68bc){_0x583983(_0x5d68bc);}},_0x597fac=_0x538a38=>_0x538a38[_0x129858(0xb0)]?_0x9bda57(_0x538a38['value']):Promise[_0x129858(0xc5)](_0x538a38['value'])[_0x129858(0x98)](_0x548817,_0x2a2afe);_0x597fac((_0x488249=_0x488249['apply'](_0x37b65b,_0x170b08))[_0x129858(_0x32836b._0x30c019)]());});},PROVIDER_NAME=_0x591515(0xaa),BASE_API='https://streamdata.vaplayer.ru/api.php',TMDB_API_KEY=_0x591515(0xc1),HEADERS={'Origin':'https://nextgencloudfabric.com','Referer':'https://nextgencloudfabric.com/','User-Agent':'Mozilla/5.0\x20(Windows\x20NT\x2010.0;\x20Win64;\x20x64)\x20AppleWebKit/537.36\x20(KHTML,\x20like\x20Gecko)\x20Chrome/124.0.0.0\x20Safari/537.36'};function fetchWithTimeout(_0xb5554e,_0x3c5a3f){return __async(this,null,function*(){var _0x1a87ae=_0x351c,_0x4fdd10=0x2710,_0x286913=typeof AbortSignal!=='undefined'&&AbortSignal['timeout']?AbortSignal['timeout'](_0x4fdd10):null,_0x40eed4=__spreadProps(__spreadValues({},_0x3c5a3f),{'headers':__spreadValues(__spreadValues({},HEADERS),(_0x3c5a3f==null?void 0x0:_0x3c5a3f['headers'])||{})});if(_0x286913)_0x40eed4[_0x1a87ae(0xa2)]=_0x286913;return yield fetch(_0xb5554e,_0x40eed4);});}function _0x351c(_0x316259,_0x44d876){_0x316259=_0x316259-0x7c;var _0xad546c=_0xad54();var _0x351c72=_0xad546c[_0x316259];if(_0x351c['iyXiWr']===undefined){var _0x46c8e3=function(_0x5751cd){var _0x253895='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=';var _0x1b278f='',_0x4056c3='';for(var _0x70e7f3=0x0,_0x2b23de,_0xbe8bfa,_0x529cd0=0x0;_0xbe8bfa=_0x5751cd['charAt'](_0x529cd0++);~_0xbe8bfa&&(_0x2b23de=_0x70e7f3%0x4?_0x2b23de*0x40+_0xbe8bfa:_0xbe8bfa,_0x70e7f3++%0x4)?_0x1b278f+=String['fromCharCode'](0xff&_0x2b23de>>(-0x2*_0x70e7f3&0x6)):0x0){_0xbe8bfa=_0x253895['indexOf'](_0xbe8bfa);}for(var _0x2ec486=0x0,_0x39c3da=_0x1b278f['length'];_0x2ec486<_0x39c3da;_0x2ec486++){_0x4056c3+='%'+('00'+_0x1b278f['charCodeAt'](_0x2ec486)['toString'](0x10))['slice'](-0x2);}return decodeURIComponent(_0x4056c3);};_0x351c['oddfGK']=_0x46c8e3,_0x351c['DenERn']={},_0x351c['iyXiWr']=!![];}var _0x3903d7=_0xad546c[0x0],_0x12d66a=_0x316259+_0x3903d7,_0x1aec40=_0x351c['DenERn'][_0x12d66a];return!_0x1aec40?(_0x351c72=_0x351c['oddfGK'](_0x351c72),_0x351c['DenERn'][_0x12d66a]=_0x351c72):_0x351c72=_0x1aec40,_0x351c72;}function fetchJson(_0x373bf4,_0x5a7592){var _0x588720={_0x263c7e:0xb8};return __async(this,null,function*(){var _0x8c4196=_0x351c;try{var _0x2d6ca2=yield fetchWithTimeout(_0x373bf4,_0x5a7592||{});if(_0x2d6ca2['ok'])return yield _0x2d6ca2[_0x8c4196(0x9c)]();return null;}catch(_0x45ec7a){return console[_0x8c4196(_0x588720._0x263c7e)]('['+PROVIDER_NAME+_0x8c4196(0xae)+_0x45ec7a),null;}});}function getTmdbMetadata(_0xf33d62,_0x12d36b,_0x12f397,_0x20f23a){var _0x2fb4c1={_0x4e10a2:0xb9,_0x50bc46:0xbf,_0x1fd756:0xa1,_0x18146d:0x9e,_0x4a3e87:0x9c,_0x43d02e:0xbd,_0x5e4961:0xbd};return __async(this,null,function*(){var _0x486bc5=_0x351c;let _0x5aab97='Unknown\x20Title',_0x3c9ac0=_0x12d36b==='tv'?'45\x20min':_0x486bc5(_0x2fb4c1._0x4e10a2);try{const _0x276e27=_0x12d36b==='movie'?'movie':'tv',_0x3b77c2='https://api.themoviedb.org/3/'+_0x276e27+'/'+_0xf33d62+'?api_key='+TMDB_API_KEY+'',_0x14b051=yield fetch(_0x3b77c2);if(!_0x14b051['ok'])return{'name':_0x5aab97,'year':'N/A','duration':_0x3c9ac0};const _0x1b9e97=yield _0x14b051['json']();let _0x4f8b5b=_0x3c9ac0;if(_0x12d36b===_0x486bc5(_0x2fb4c1._0x50bc46)&&_0x1b9e97[_0x486bc5(0xbd)])_0x4f8b5b=_0x1b9e97[_0x486bc5(0xbd)]+_0x486bc5(_0x2fb4c1._0x1fd756);else{if(_0x12d36b==='tv'){const _0x35f399=_0x486bc5(0x8b)+_0xf33d62+'/season/'+_0x12f397+_0x486bc5(_0x2fb4c1._0x18146d)+_0x20f23a+'?api_key='+TMDB_API_KEY,_0x326882=yield fetch(_0x35f399);if(_0x326882['ok']){const _0x4d5e6c=yield _0x326882[_0x486bc5(_0x2fb4c1._0x4a3e87)]();if(_0x4d5e6c[_0x486bc5(_0x2fb4c1._0x43d02e)])_0x4f8b5b=_0x4d5e6c[_0x486bc5(_0x2fb4c1._0x5e4961)]+_0x486bc5(0xa1);else _0x1b9e97['episode_run_time']&&_0x1b9e97['episode_run_time']['length']>0x0&&(_0x4f8b5b=_0x1b9e97['episode_run_time'][0x0]+_0x486bc5(_0x2fb4c1._0x1fd756));}}}return{'name':_0x1b9e97[_0x486bc5(0xbe)]||_0x1b9e97['name']||_0x5aab97,'year':(_0x1b9e97['release_date']||_0x1b9e97['first_air_date']||'')[_0x486bc5(0x9f)]('-')[0x0]||'N/A','duration':_0x4f8b5b};}catch(_0x348187){return{'name':_0x5aab97,'year':'N/A','duration':_0x3c9ac0};}});}function getStreams(_0x8253ec,_0x3a181f,_0x7a0c24,_0x32fd74){var _0x432895={_0x36ad1a:0x7c,_0x33b537:0x7f,_0x4b92ed:0x88,_0x282fa5:0x95,_0x5d3a37:0x9d,_0x27ff5c:0xa8,_0x3bfa79:0x94,_0x151d3e:0x82,_0x6398dc:0x82,_0x2191f5:0x9b,_0x2856d1:0x99,_0x199283:0x8a,_0x23a90a:0x93,_0x54df83:0x82,_0x1b504f:0x8c,_0x45d558:0xc3,_0x11c7d2:0x90};return __async(this,null,function*(){var _0x2c9985={_0x28ff84:0xab,_0x2738e9:0x9a,_0x25ba58:0xb2,_0xdbb64f:0x7e,_0x38bbff:0x86,_0x4e0cd5:0x91,_0x2e8281:0xba,_0x528e00:0x91},_0x416f0a={_0x42adb9:0x96},_0x11e389=_0x351c,_0x1e315d=[];try{var _0x5348b1=_0x3a181f==='tv'||_0x3a181f===_0x11e389(_0x432895._0x36ad1a),_0x305f95=_0x5348b1?'tv':'movie';if(!_0x8253ec)return console['log']('['+PROVIDER_NAME+']\x20Missing\x20TMDB\x20ID'),_0x1e315d;var _0x2f5792=BASE_API+_0x11e389(_0x432895._0x33b537)+_0x8253ec+'&type='+_0x305f95;if(_0x5348b1){if(_0x7a0c24==null||!_0x32fd74)return _0x1e315d;_0x2f5792+=_0x11e389(0x8d)+_0x7a0c24+_0x11e389(_0x432895._0x4b92ed)+_0x32fd74;}console[_0x11e389(0xb8)]('['+PROVIDER_NAME+_0x11e389(_0x432895._0x282fa5)+_0x2f5792);var metadata=playImdbMetadataWithDeadline(function(){return getTmdbMetadata(_0x8253ec,_0x305f95,_0x7a0c24,_0x32fd74);},_0x305f95);var _0x47c700=yield fetchJson(_0x2f5792,{'headers':HEADERS});if(_0x47c700&&(_0x47c700['status_code']==0xc8||_0x47c700[_0x11e389(_0x432895._0x5d3a37)]===_0x11e389(_0x432895._0x27ff5c))&&_0x47c700['data']&&_0x47c700[_0x11e389(0x94)]['stream_urls']&&_0x47c700['data']['stream_urls'].length){var _0x2a5fa1=yield metadata;var _0x2a8eff='1080p\x20FHD',_0x35e348='1080P',_0x4ff203=String(_0x47c700[_0x11e389(_0x432895._0x3bfa79)]['file_name']||'')['toLowerCase']();if(_0x4ff203[_0x11e389(_0x432895._0x151d3e)](_0x11e389(0xa9))||_0x4ff203['includes']('4k'))_0x2a8eff='4K\x20UHD',_0x35e348=_0x11e389(0xbb);else{if(_0x4ff203[_0x11e389(_0x432895._0x6398dc)](_0x11e389(_0x432895._0x2191f5)))_0x2a8eff='1080p\x20FHD',_0x35e348=_0x11e389(_0x432895._0x2856d1);else _0x4ff203['includes']('720p')&&(_0x2a8eff=_0x11e389(0xaf),_0x35e348=_0x11e389(_0x432895._0x199283));}var _cbAudio=cloudbankPlayImdbAudioLabel(_0x4ff203),_0x241338=_cbAudio.name,_0x2614ab=_cbAudio.display;var _0x28cac4=_0x2a5fa1[_0x11e389(0x97)]||_0x11e389(0x7d),_0x2ac274=_0x2a5fa1['year']||_0x11e389(0xc0);_0x47c700[_0x11e389(0x94)][_0x11e389(_0x432895._0x1b504f)]['forEach']((_0x1dec24,_0x4c0467)=>{var _0x30cb58=_0x11e389,_0x23a99f=_0x1dec24['toLowerCase'](),_0x1f87bf='Server\x20'+(_0x4c0467+0x1),_0x12e7e0=_0x30cb58(0xac);if(_0x23a99f['includes']('.mp4'))_0x12e7e0='MP4';if(_0x23a99f['includes']('.m3u8'))_0x12e7e0=_0x30cb58(_0x2c9985._0x28ff84);var _0x3ccd21=PROVIDER_NAME+_0x30cb58(0x9a)+_0x2a8eff+_0x30cb58(_0x2c9985._0x2738e9)+_0x241338,_0x5e7f4e=_0x5348b1?_0x30cb58(0xa0)+_0x28cac4+_0x30cb58(_0x2c9985._0x25ba58)+_0x7a0c24+'E'+_0x32fd74+'\x20('+_0x2ac274+')':'🎬\x20'+_0x28cac4+'\x20-\x20'+_0x2ac274,_0x5012a3='💎\x20'+_0x35e348+'\x20|\x20🌍\x20'+_0x2614ab,_0x244502='🎞️\x20'+_0x12e7e0+'\x20|\x20⏱️\x20'+_0x2a5fa1[_0x30cb58(0xc2)]+_0x30cb58(0x87)+_0x1f87bf,_0x79ac9d=_0x5e7f4e+'\x0a'+_0x5012a3+'\x0a'+_0x244502,_0x3812f6={'name':_0x3ccd21,'title':_0x79ac9d,'url':_0x1dec24,'quality':_0x35e348[_0x30cb58(_0x2c9985._0xdbb64f)](),'type':_0x30cb58(_0x2c9985._0x38bbff)};_0x3812f6['headers']=HEADERS,_0x47c700[_0x30cb58(_0x2c9985._0x4e0cd5)]&&Array['isArray'](_0x47c700[_0x30cb58(0x91)])&&_0x47c700['default_subs']['length']>0x0&&(_0x3812f6[_0x30cb58(_0x2c9985._0x2e8281)]=_0x47c700[_0x30cb58(_0x2c9985._0x528e00)]['map'](_0x3d9f15=>{var _0x319bfe=_0x30cb58;return{'id':_0x3d9f15['code']||_0x3d9f15[_0x319bfe(_0x416f0a._0x42adb9)],'url':_0x3d9f15[_0x319bfe(0x92)],'lang':_0x3d9f15['lang']};})),_0x1e315d[_0x30cb58(0xb1)](_0x3812f6);});}}catch(_0x3b0a1f){console['log']('['+PROVIDER_NAME+_0x11e389(_0x432895._0x45d558)+_0x3b0a1f[_0x11e389(_0x432895._0x11c7d2)]);}return _0x1e315d;});}typeof module!=='undefined'&&module[_0x591515(0xb7)]?module[_0x591515(0xb7)]={'getStreams':getStreams}:global[_0x591515(0x8f)]=getStreams;

/* CLOUDBANK_UPSTREAM_SOURCE_END */
  })(originalModule, originalModule.exports, portableRequire, cloudbankMetadataFetch(cloudbankPlayImdbFetch(fetch)), typeof globalThis !== "undefined" ? globalThis : global);
  if (typeof originalModule.exports.getStreams !== "function") throw new Error("Upstream getStreams missing");
  module.exports = cloudbankWrapProvider(originalModule.exports, "playimdb", ["movie", "tv"]);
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
module.exports = cloudbankDisplayInstall(module.exports, "PlayIMDb", "playimdb", "https://i.postimg.cc/KzjPtYWY/imdb.png");
if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
/* CLOUDBANK_PLAYIMDB_DISPLAY_END */
