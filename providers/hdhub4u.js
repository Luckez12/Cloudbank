/* HDHub4u 2.1.3 — HTTP search -> detail -> parallel WATCH + PLAYER-2 -> extracted streams.
 * No legacy engine, download resolver, mirror collector, media/seek probes or WebView.
 */
(function(){
var BASE='https://new9.hdhub4u.cl',VERSION='2.1.3',UA='Mozilla/5.0';
function log(s){console.log('[HDHub4u] '+s);}
function url(value,base){try{var u=new URL(String(value||''),base);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';}catch(_){return '';}}
function norm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function metadata(raw,id,type){if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch(_){return null;}}if(!raw||raw.error)return null;var m=raw.tmdb||raw,key=raw.tmdbId||m.id;if(key!=null&&String(key)!==id)return null;if(raw.mediaType&&raw.mediaType!==type&&!(raw.mediaType==='series'&&type==='tv'))return null;var title=String(m.title||m.name||raw.title||'').trim();if(!title)return null;return{title:title,original:m.original_title||m.original_name||raw.originalTitle||title,year:String(m.release_date||m.first_air_date||raw.year||'').slice(0,4),language:m.original_language||raw.originalLanguage||''};}
function subtitleTracks($,base,extra,scriptText){var rows=extra||[];$('track[src]').each(function(_,e){var a=$(e);rows.push({url:a.attr('src'),label:a.attr('label'),language:a.attr('srclang'),kind:a.attr('kind')});});var t=scriptText!=null?String(scriptText):$('script').map(function(_,e){return $(e).html()||'';}).get().join('\n');var re=/\{[^{}]{0,1600}\}/g,m;while((m=re.exec(t))){var obj=m[0],file=/(?:file|src|url)\s*:\s*['"]([^'"]+\.(?:vtt|srt)(?:\?[^'"]*)?)['"]/i.exec(obj);if(!file)continue;var label=/(?:label|name)\s*:\s*['"]([^'"]+)['"]/i.exec(obj),language=/(?:srclang|lang|language)\s*:\s*['"]([^'"]+)['"]/i.exec(obj);rows.push({url:file[1],label:label&&label[1],language:language&&language[1],kind:obj});}
var seen={};return rows.map(function(r){var u=url(r.url,base),text=String(r.language||r.label||'').toLowerCase(),lang=/^(?:en|eng|english)(?:$|[-_ (])/.test(text)?'en':/^(?:ms|msa|may|malay|bahasa melayu|melayu)(?:$|[-_ (])/.test(text)?'ms':'';if(!u||!lang||seen[u]||/thumbnail|sprite|chapter/i.test(String(r.kind||'')+' '+r.label))return null;seen[u]=true;return{url:u,language:lang,lang:lang,label:r.label||(lang==='en'?'English':'Bahasa Melayu'),mimeType:/\.srt(?:[?#]|$)/i.test(u)?'application/x-subrip':'text/vtt',headers:{Referer:base,'User-Agent':UA}};}).filter(Boolean);}
function extractStreams(text,base){var raw=String(text||'').replace(/\\\//g,'/').replace(/&amp;/g,'&'),out=[],seen={},re=/(?:file|source|src)\s*[:=]\s*['"]([^'"]+)['"]|['"](https?:\/\/[^'"]+\.m3u8(?:[?#][^'"]*)?)['"]/ig,m;while((m=re.exec(raw))){var u=url(m[1]||m[2],base);if(!u||!/\.m3u8(?:[?#]|$)/i.test(u)||/youtube|googlevideo|\/trailer|\/preview/i.test(u)||seen[u])continue;seen[u]=true;out.push(u);}return out;}
// WATCH declares its preferred HLS delivery in a literal links object.
function watchStreams(script,base){var m=/\b(?:var|let|const)\s+links\s*=\s*(\{[^;]*?\})\s*;/.exec(script);if(m){try{var links=JSON.parse(m[1]);for(var i=0,keys=['hls4','hls3','hls2'];i<keys.length;i++){if(!links[keys[i]])continue;var u=url(links[keys[i]],base);if(u){log('WATCH: delivery='+keys[i]+' host='+new URL(u).hostname);return[u];}}}catch(_){}}return extractStreams(script,base);}
// Match Hubstream's delivery order and URL adjustments using the same API response.
function player2Stream(payload,base){var config={order:['Tiktok','Google','Cloudflare','In-House'],adjust:{}};try{var parsed=typeof payload.streamingConfig==='string'?JSON.parse(payload.streamingConfig):payload.streamingConfig;if(parsed&&Array.isArray(parsed.order))config=parsed;}catch(_){}var fields={'Tiktok':payload.hlsVideoTiktok,'Google':payload.hlsVideoGoogle,'Cloudflare':payload.cf,'In-House':payload.source};for(var i=0;i<config.order.length;i++){var kind=config.order[i],adjust=(config.adjust||{})[kind]||{},u=fields[kind]?url(fields[kind],base):'';if(adjust.disabled||!u)continue;var target=new URL(u);if(adjust.params&&typeof adjust.params==='object')Object.keys(adjust.params).forEach(function(k){target.searchParams.set(k,adjust.params[k]);});if(adjust.domain&&target.pathname.indexOf('/hls/')>=0)target.pathname=target.pathname.replace('/hls/','/hlsmod/'+adjust.domain+'/');return{url:target.href,delivery:kind};}return null;}
function unbasePacker(word, radix) {
  var alphabet62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var alphabet95 = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";
  var alphabet = null;
  if (radix > 36) {
    if (radix <= 62) alphabet = alphabet62.substring(0, radix);
    else if (radix <= 95) alphabet = alphabet95.substring(0, radix);
  }
  if (!alphabet) {
    var n = parseInt(word, radix);
    return isNaN(n) ? -1 : n;
  }
  var out = 0;
  for (var i = 0; i < word.length; i++) {
    var p = alphabet.indexOf(word.charAt(i));
    if (p < 0) return -1;
    out = out * radix + p;
  }
  return out;
}

function unpackPacker(js) {
  var raw = String(js || "");
  if (!/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k/i.test(raw)) return "";
  var m = raw.match(/\}\s*\('([\s\S]*)',\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]*?)'\.split\('\|'\)/);
  if (!m) {
    m = raw.match(/\}\s*\("([\s\S]*)",\s*(\d+)\s*,\s*(\d+)\s*,\s*"([\s\S]*?)"\.split\("\|"\)/);
  }
  if (!m) return "";

  var payload = String(m[1] || "").replace(/\\'/g, "'");
  var radix = Number(m[2] || 36);
  var count = Number(m[3] || 0);
  var symtab = String(m[4] || "").split("|");
  if (!count || symtab.length < count) return "";

  return payload.replace(/\b[a-zA-Z0-9_]+\b/g, function(word) {
    var n = unbasePacker(word, radix);
    return n >= 0 && n < symtab.length && symtab[n] ? symtab[n] : word;
  });
}

async function run(id,type,season,episode){var active=true,pending=[],started=Date.now();
function stop(){active=false;pending.slice().forEach(function(f){f();});}
function text(u,referer){if(!active)return Promise.reject(Error('stopped'));return new Promise(function(resolve,reject){var done=false,c=typeof AbortController==='function'?new AbortController():null;function finish(err,v){if(done)return;done=true;clearTimeout(timer);pending=pending.filter(function(f){return f!==cancel;});if(err){if(c)c.abort();reject(err);}else resolve(v);}function cancel(){finish(Error('cancelled'));}pending.push(cancel);var timer=setTimeout(function(){finish(Error('request timeout'));},Math.min(4000,Math.max(1,12000-(Date.now()-started))));Promise.resolve().then(function(){if(!active||done)throw Error('stopped');return fetch(u,{headers:{'User-Agent':UA,Referer:referer||BASE+'/'},signal:c?c.signal:undefined,redirect:'follow'});}).then(async function(r){if(!r.ok)throw Error('HTTP '+r.status);var body=await r.text();finish(null,{text:body,url:r.url||u});}).catch(function(e){finish(e);});});}
var deadline=setTimeout(stop,12000);
try{
log('v'+VERSION+' parallel WATCH + PLAYER-2 TMDB='+id+' type='+type);
var meta=metadata(globalThis.VUEO_DISCOVERY_CONTEXT,id,type);
var tmdb='https://api.themoviedb.org/3/'+type+'/'+id+'?api_key=439c478a771f35c05022f9feabcca01c';
if(!meta&&typeof globalThis.vueoDiscoveryContext==='function'){var shared=await new Promise(function(resolve){var ended=false,t=setTimeout(function(){finish(null);},1000);function finish(v){if(ended)return;ended=true;clearTimeout(t);resolve(v);}Promise.resolve().then(function(){return globalThis.vueoDiscoveryContext(tmdb);}).then(finish,function(){finish(null);});});meta=metadata(shared,id,type);}
if(!meta){var md=await text(tmdb);meta=metadata(JSON.parse(md.text),id,type);}if(!meta)throw Error('missing metadata title');
var query=meta.title+(type==='tv'?' Season '+season:''),search=await text(BASE+'/?s='+encodeURIComponent(query)),$=require('cheerio-without-node-native').load(search.text),candidates=[],seen={};
$('.recent-movies > li.thumb, li.thumb, article').each(function(_,el){var a=$(el).find('a[href]').first(),u=url(a.attr('href'),search.url),name=String($(el).find('figcaption p,h2,h3').first().text()||a.attr('title')||a.text()).replace(/\s+/g,' ').trim();if(!u||seen[u]||new URL(u).origin!==new URL(search.url).origin)return;seen[u]=true;var y=/\b(19\d{2}|20\d{2})\b/.exec(name),plain=name.split(/\(\s*(?:19|20)\d{2}\s*\)/)[0].replace(/\bSeason\s*\d+\b/ig,'').trim();var matching=[meta.title,meta.original].some(function(t){return norm(t)===norm(plain);});if(!matching)return;if(type==='movie'&&y&&meta.year&&y[1]!==meta.year)return;if(type==='movie'&&/\bseason\s*\d+/i.test(name))return;if(type==='tv'){var sn=/\bseason\s*(\d+)/i.exec(name);if(!sn||+sn[1]!==season)return;}candidates.push(u);});
if(!candidates.length){log('SEARCH: no exact title/year/season match');return [];}
log('SEARCH: title matched; loading one detail page');var detail=await text(candidates[0],search.url);$=require('cheerio-without-node-native').load(detail.text);var watch=[];
$('a[href]').each(function(_,el){var a=$(el),u=url(a.attr('href'),detail.url);if(!u)return;var host=new URL(u).hostname,kind=/(^|\.)hdstream4u\.[a-z]+$/i.test(host)?'WATCH':/(^|\.)(?:hubstream|vidstack)\.[a-z]+$/i.test(host)?'PLAYER-2':'';if(!kind)return;if(type==='tv'){var parent=a.parent().text(),em=/\bS0*(\d+)E0*(\d+)\b/i.exec(parent);if(!em||+em[1]!==season||+em[2]!==episode)return;}if(!watch.some(function(w){return w.kind===kind;}))watch.push({url:u,kind:kind});});
if(!watch.length){log('PLAYERS: no matching links');return [];}
log('PLAYERS: parallel tasks='+watch.length+'; collect both; per-request limit=4000ms');
var groups=await Promise.all(watch.map(async function(item){try{
var player,streams,captions,$p;
if(item.kind==='WATCH'){
var embed=item.url.replace(/\/(?:download|file|embed|d|f)\//,'/v/');player=await text(embed,detail.url);$p=require('cheerio-without-node-native').load(player.text);var scripts=$p('script').map(function(_,el){return $p(el).html()||'';}).get().join('\n');var decodedWatch=unpackPacker(scripts),watchText=decodedWatch+'\n'+scripts;streams=watchStreams(watchText,player.url);captions=subtitleTracks($p,player.url,[],watchText);
}else{
var pu=new URL(item.url),id2=pu.hash.slice(1).split('&')[0]||pu.pathname.split('/').filter(Boolean).pop();if(!id2)throw Error('missing player id');
var api=pu.origin+'/api/v1/video?id='+encodeURIComponent(id2)+'&w=412&h=915&r=';
var response=await text(api,item.url),payload=null,encoded=response.text.trim();
if(/^[0-9a-f]{32,}$/i.test(encoded)&&encoded.length%32===0){var C=require('crypto-js');for(var i=0;i<2&&!payload;i++){try{var decoded=C.AES.decrypt({ciphertext:C.enc.Hex.parse(encoded)},C.enc.Utf8.parse('kiemtienmua911ca'),{iv:C.enc.Utf8.parse(i?'0123456789abcdef':'1234567890oiuytr'),mode:C.mode.CBC,padding:C.pad.Pkcs7}).toString(C.enc.Utf8);payload=JSON.parse(decoded);}catch(_){}}}else{try{payload=JSON.parse(encoded);}catch(_){}}
if(!payload)throw Error('invalid API payload');
player={url:item.url};var selected=player2Stream(payload,item.url);streams=selected?[selected.url]:[];if(selected)log('PLAYER-2: delivery='+selected.delivery+' host='+new URL(selected.url).hostname);
var entries=payload.subtitle||payload.subtitles||{},rows=[];Object.keys(entries).forEach(function(k){var v=entries[k];if(typeof v==='string')rows.push({url:v,language:k,label:k});else if(v)rows.push({url:v.url||v.file||v.src,language:v.language||v.lang||k,label:v.label||v.name,kind:v.kind});});
$p=require('cheerio-without-node-native').load('');captions=subtitleTracks($p,item.url,rows);
}
log(item.kind+': HLS='+streams.length+' subtitles='+captions.length);
return streams.slice(0,3).map(function(u){return{name:'HDHub4u',title:meta.title+(type==='tv'?' S'+season+'E'+episode:''),server:item.kind,serverName:item.kind,url:u,type:'hls',mimeType:'application/x-mpegURL',quality:'Auto',headers:{'User-Agent':UA,Referer:player.url,Origin:new URL(player.url).origin},subtitles:captions,sourceVerified:false,playbackVerified:false};});
}catch(e){log(item.kind+': '+String(e.message||e));return [];}}));
var result=[].concat.apply([],groups);log('RETURN: sources='+result.length+'; no playlist/segment/seek probes; elapsed='+(Date.now()-started)+'ms');return result;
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
module.exports = cloudbankDisplayInstall(module.exports, "HDHub4u", "hdhub4u", null);
if (typeof globalThis !== "undefined") globalThis.getStreams = module.exports.getStreams;
if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;
if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;
/* CLOUDBANK_PLAYIMDB_DISPLAY_END */
