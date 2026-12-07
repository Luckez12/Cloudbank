/* 4KHDHub 3.0.0 — website search -> detail -> published WATCH iframe -> captured media.
 * No download chain, media/seek probes or duplicate playlist fetch.
 */
(function(){
var SITE='https://4khdhub.one',UA='Mozilla/5.0';
function log(s){console.log('[4KHDHub] '+s);}
function url(s,b){if(!s)return '';try{var u=new URL(String(s),b);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';}catch(_){return '';}}
function host(s){try{return new URL(s).hostname;}catch(_){return '';}}
function norm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function normalizeSubs(session,referer){
 var rows=session&&Array.isArray(session.subtitles)?session.subtitles:[],out=[],seen={};
 rows.slice(0,64).forEach(function(x){if(!x)return;var u=url(x.url||x.file||x.src),label=String(x.label||x.display||x.name||'');if(!u||seen[u]||/thumbnail|sprite|chapter/i.test(label))return;
 var raw=String([x.language,x.lang,x.srclang,x.iso639,x.code].filter(function(v){return v&& !/^(?:und|unknown)$/i.test(String(v).trim());})[0]||'').trim().toLowerCase();
 if(!raw||raw==='und'||raw==='unknown')raw=label.toLowerCase();
 var lang=/^(?:en|eng|english)(?:$|[-_ (])/.test(raw)?'en':/^(?:ms|msa|may|malay|bahasa melayu|melayu)(?:$|[-_ (])/.test(raw)?'ms':/^[a-z]{2}(?:-[a-z]{2})?$/.test(raw)?raw:'und';
 if(lang!=='en'&&lang!=='ms')return;
 var path=new URL(u).pathname,mime=/\.vtt$/i.test(path)?'text/vtt':/\.srt$/i.test(path)?'application/x-subrip':String(x.mimeType||x.mime||'');
 if(!/^(?:text\/vtt|application\/x-subrip|application\/srt|text\/srt)$/i.test(mime))return;
 var h={};Object.keys(x.headers||{}).forEach(function(k){var v=String(x.headers[k]);if(!/^(?:host|connection|content-length|range)$/i.test(k)&&!/[\r\n]/.test(k+v))h[k]=v;});
 if(!Object.keys(h).some(function(k){return k.toLowerCase()==='referer';}))h.Referer=referer;
 seen[u]=true;out.push({url:u,language:lang,lang:lang,label:label||(lang==='en'?'English':lang==='ms'?'Bahasa Melayu':'Unknown'),mimeType:mime,headers:h});
 });return out;
}
async function run(id,type,season,episode){var active=true,pending=[],started=Date.now();
function stop(){active=false;pending.slice().forEach(function(f){f();});}
function request(u,referer){if(!active)return Promise.reject(Error('stopped'));return new Promise(function(resolve,reject){var done=false,c=typeof AbortController==='function'?new AbortController():null;function finish(err,v){if(done)return;done=true;clearTimeout(timer);pending=pending.filter(function(f){return f!==cancel;});if(err){if(c)c.abort();reject(err);}else resolve(v);}function cancel(){finish(Error('cancelled'));}pending.push(cancel);var timer=setTimeout(function(){finish(Error('request timeout'));},Math.min(4000,Math.max(1,12000-(Date.now()-started))));Promise.resolve().then(function(){if(!active||done)throw Error('stopped');return fetch(u,{headers:{'User-Agent':UA,Referer:referer||SITE+'/'},signal:c?c.signal:undefined,redirect:'follow'});}).then(async function(r){if(!r.ok)throw Error('HTTP '+r.status);var body=await r.text();finish(null,{text:body,url:r.url||u,ok:true,status:r.status});}).catch(function(e){finish(e);});});}
function remaining(){return 12000-(Date.now()-started);}
var deadline=setTimeout(stop,12000);
try{
log('v3.0.0 WATCH-only TMDB='+id+' type='+type);
var metadataUrl='https://api.themoviedb.org/3/'+type+'/'+id+'?api_key=1865f43a0549ca50d341dd9ab8b29f49';
function normalizeMetadata(raw){
 if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch(_){return null;}}
 if(!raw||typeof raw!=='object'||raw.error)return null;
 var m=raw.tmdb&&typeof raw.tmdb==='object'?raw.tmdb:raw;
 var suppliedId=raw.tmdbId||m.id;
 if(suppliedId!=null&&String(suppliedId)!==id)return null;
 var suppliedType=raw.mediaType==='series'?'tv':raw.mediaType;
 if(suppliedType&&suppliedType!==type)return null;
 var name=String(m.title||m.name||raw.title||'').trim();if(!name)return null;
 return {id:id,title:type==='movie'?name:undefined,name:type==='tv'?name:undefined,
 original_title:m.original_title||raw.originalTitle||name,original_name:m.original_name||raw.originalTitle||name,
 release_date:m.release_date||(raw.year?String(raw.year)+'-01-01':''),first_air_date:m.first_air_date||(raw.year?String(raw.year)+'-01-01':''),
 original_language:m.original_language||raw.originalLanguage||''};
}
var meta=normalizeMetadata(globalThis.VUEO_DISCOVERY_CONTEXT);
if(!meta&&typeof globalThis.vueoDiscoveryContext==='function'){
 var shared=await new Promise(function(resolve){var done=false,t=setTimeout(function(){finish(null);},Math.min(1500,remaining()));function finish(v){if(done)return;done=true;clearTimeout(t);resolve(v);}Promise.resolve().then(function(){return globalThis.vueoDiscoveryContext(metadataUrl);}).then(finish,function(){finish(null);});});
 meta=normalizeMetadata(shared);
}
if(!meta){log('METADATA: shared title missing or mismatched; request TMDB fallback');var md=await request(metadataUrl);if(!md.ok)throw Error('metadata HTTP '+md.status);meta=normalizeMetadata(JSON.parse(md.text));}
if(!meta){log('METADATA: no usable title; search not started');return [];}
log('METADATA: title ready; website search starting');
var title=meta.title||meta.name,year=String(meta.release_date||meta.first_air_date||'').slice(0,4),aliases=[title,meta.original_title||meta.original_name].filter(Boolean);var detail='';
for(var qi=0;qi<aliases.length&&!detail;qi++){if(qi&&norm(aliases[qi])===norm(aliases[0]))continue;var sr=await request(SITE+'/?s='+encodeURIComponent(aliases[qi]));if(!sr.ok)continue;var $=require('cheerio-without-node-native').load(sr.text);$('.movie-card').each(function(_,el){var c=$(el),name=c.find('.movie-card-title').text().trim(),text=c.text(),href=url((c.is('a[href]')?c.attr('href'):c.find('a[href]').first().attr('href')),SITE),fm=c.find('.movie-card-format').text(),y=/\b(19\d{2}|20\d{2})\b/.exec(text);if(aliases.some(function(a){return norm(a)===norm(name);})&&(!year||!y||year===y[1])&&(type==='tv'?/series/i.test(fm)||/-series-/.test(href):/movie/i.test(fm)||/-movie-/.test(href)))detail=href;});}
if(!detail){log('SEARCH: no exact title/year/type');return [];}
var page=await request(detail,SITE+'/'),$=require('cheerio-without-node-native').load(page.text),releases=[];
var published=$('#videoPlayer').attr('src'),watch=published?url(published,detail):'';
function watchMatches(u){try{var p=new URL(u),parts=p.pathname.split('/').filter(Boolean);if(!/^(?:player\.videasy\.net|player\.autoembed\.cc)$/.test(p.hostname))return false;var ti=parts.indexOf(type);return ti>=0&&parts[ti+1]===id&&(type==='movie'||(+parts[ti+2]===season&&+parts[ti+3]===episode));}catch(_){return false;}}

if(!watch||!watchMatches(watch)){log('WATCH: no exact published iframe');return [];}
if(typeof globalThis.webviewResolve!=='function'){log('WATCH: browser bridge unavailable');return [];}
var watchMs=Math.min(6500,Math.max(1,remaining()-250)),session=await new Promise(function(resolve){var done=false,t=setTimeout(function(){finish(null);},watchMs+100);function finish(v){if(done)return;done=true;clearTimeout(t);resolve(v);}Promise.resolve().then(function(){return globalThis.webviewResolve(watch,{referer:SITE+'/',directLoad:false,timeoutMs:watchMs,finishAfterFirstMs:0,waitForMediaReady:false,captureSubtitles:true,captureSessionResponses:false,suppressPopups:true,blockMatchedRequests:false,match:['.m3u8','.mp4'],blocked:['youtube.com','googlevideo.com','doubleclick','googlesyndication','/trailer','/preview']});}).then(finish,function(){finish(null);});});
var captured=session&&Array.isArray(session.streams)?session.streams:[];
for(var i=0;i<captured.length;i++){var row=captured[i],media=url(row&&row.url);if(!media||!/\.(?:m3u8|mp4)(?:[?#]|$)/i.test(media)||/youtube|googlevideo|\/(?:trailer|preview|sample)/i.test(media))continue;
var h={};Object.keys(row.headers||{}).forEach(function(k){var v=String(row.headers[k]);if(!/^(?:host|connection|content-length|range|accept-encoding)$/i.test(k)&&!/[\r\n]/.test(k+v))h[k]=v;});if(!Object.keys(h).some(function(k){return k.toLowerCase()==='referer';}))h.Referer=watch;
var captions=normalizeSubs({subtitles:(session.subtitles||[]).concat(row.subtitles||[])},watch),isHls=/\.m3u8(?:[?#]|$)/i.test(media),server=host(watch).indexOf('videasy')>=0?'WATCH · Videasy':'WATCH · AutoEmbed';
log('RETURN: media captured; subtitles='+captions.length+'; no media probes; elapsed='+(Date.now()-started)+'ms');
return[{name:'4KHDHub',title:title,server:server,serverName:server,url:media,headers:h,mimeType:isHls?'application/x-mpegURL':'video/mp4',type:isHls?'hls':'direct',quality:isHls?'Auto':'Unknown',subtitles:captions,sourceVerified:false,playbackVerified:false}];}
log('WATCH: no captured media');return [];
}catch(e){log('NO_RESULT: '+String(e.message||e));return [];}finally{clearTimeout(deadline);stop();}}
module.exports={getStreams:function(id,type,s,e){type=type==='series'?'tv':type;if(!/^[1-9]\d*$/.test(String(id))||['movie','tv'].indexOf(type)<0||type==='tv'&&(s==null||e==null||!Number.isInteger(+s)||+s<0||!Number.isInteger(+e)||+e<1))return Promise.resolve([]);return run(String(id),type,+s,+e);}};globalThis.getStreams=module.exports.getStreams;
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
module.exports = cloudbankDisplayInstall(module.exports, "4KHDHub", "4khdhub", null);
if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
/* CLOUDBANK_PLAYIMDB_DISPLAY_END */
