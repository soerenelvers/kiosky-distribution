/* Native tracks and bounded YouTube/Vimeo iframe command channels; no remote JavaScript. */
(function(root){
  function vimeoVideo(value){
    try{const u=new URL(String(value).trim());if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)return null;
      const host=u.hostname.toLowerCase(),match=['vimeo.com','www.vimeo.com'].includes(host)?u.pathname.match(/^\/([1-9]\d{0,14})(?:\/([a-zA-Z0-9]{6,64}))?\/?$/):host==='player.vimeo.com'?u.pathname.match(/^\/video\/([1-9]\d{0,14})\/?$/):null;
      if(!match)return null;const hash=u.searchParams.get('h')||match[2];if(hash&&!/^[a-zA-Z0-9]{6,64}$/.test(hash))return null;return {id:match[1],...(hash?{hash}:{})};
    }catch{return null;}
  }
  const html=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  function vimeoMarkup(element,src,autoplay=false){
    const video=vimeoVideo(src);if(!video)return '';const url=new URL('https://player.vimeo.com/video/'+video.id);
    for(const [key,value] of Object.entries({autoplay:autoplay?'1':'0',muted:element.muted===false?'0':'1',controls:element.showControls===true||(!autoplay&&element.showControls===undefined)?'1':'0',loop:'0',autopause:'0',playsinline:'1',dnt:'1',title:'0',byline:'0',portrait:'0'}))url.searchParams.set(key,value);
    if(video.hash)url.searchParams.set('h',video.hash);const start=Math.max(0,Math.min(86400,Number(element.trimStart)||0)),end=Math.max(0,Math.min(86400,Number(element.trimEnd)||0));if(start)url.hash='t='+start+'s';
    const placement=root.KioskyMediaPlacement?.attributes(element)||'';
    return `<span class="media-placement"><iframe data-kiosky-video="vimeo" data-video-muted="${element.muted!==false}" data-video-hide-captions="${element.hideCaptions!==false}" data-video-autoplay="${autoplay}" data-trim-start="${start}" data-trim-end="${end}" src="${html(url.href)}" title="Vimeo-Video" ${placement} allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" tabindex="-1"></iframe></span>`;
  }
  root.KioskyVimeo=Object.freeze({parse:vimeoVideo,markup:vimeoMarkup});
  const document=root.document;if(!document)return;
  const initialized=new WeakSet(),states=new WeakMap();let serial=0;
  function nativeCaptions(video){
    if(video.dataset.videoHideCaptions!=='true')return;
    for(const track of Array.from(video.textTracks||[]))if(['subtitles','captions'].includes(track.kind)&&track.mode!=='disabled')track.mode='disabled';
  }
  function send(frame,message){
    if(!frame.isConnected)return;
    let url;try{url=new URL(frame.src);}catch{return;}
    if(frame.dataset.kioskyVideo==='vimeo'){if(url.origin==='https://player.vimeo.com'&&/^\/video\/[1-9]\d{0,14}$/.test(url.pathname))frame.contentWindow?.postMessage(JSON.stringify(message),url.origin);return;}
    if(url.origin!=='https://www.youtube-nocookie.com'||!/^\/embed\/[\w-]{11}$/.test(url.pathname))return;
    frame.contentWindow?.postMessage(JSON.stringify({...message,id:states.get(frame)?.id}),url.origin);
  }
  function options(frame){
    if(frame.dataset.kioskyVideo==='vimeo'){send(frame,{method:'setMuted',value:frame.dataset.videoMuted!=='false'});if(frame.dataset.videoHideCaptions==='true')send(frame,{method:'disableTextTrack'});return;}
    send(frame,{event:'command',func:frame.dataset.videoMuted==='false'?'unMute':'mute',args:[]});
    if(frame.dataset.videoHideCaptions==='true')send(frame,{event:'command',func:'unloadModule',args:['captions']});
  }
  function init(node){
    if(initialized.has(node))return;initialized.add(node);
    if(node.matches('video[data-video-hide-captions]')){
      const apply=()=>nativeCaptions(node);node.addEventListener('loadedmetadata',apply);node.textTracks?.addEventListener?.('addtrack',apply);node.textTracks?.addEventListener?.('change',apply);apply();return;
    }
    if(node.dataset.kioskyVideo==='vimeo'){
      states.set(node,{ready:false,seeking:false,played:false,durationAsked:false});
      const load=()=>{Object.assign(states.get(node),{ready:false,seeking:false,played:false,durationAsked:false});send(node,{method:'ping'});};node.addEventListener('load',load);load();return;
    }
    if(!node.matches('iframe[data-kiosky-video="youtube"]'))return;
    states.set(node,{id:'kiosky-video-'+(++serial),ready:false,module:false});
    const load=()=>{const state=states.get(node);state.ready=false;state.module=false;send(node,{event:'listening'});for(const event of ['onReady','onApiChange'])send(node,{event:'command',func:'addEventListener',args:[event]});options(node);};
    node.addEventListener('load',load);load();
  }
  function scan(node){
    if(node.matches?.('video[data-video-hide-captions],iframe[data-kiosky-video="youtube"],iframe[data-kiosky-video="vimeo"]'))init(node);
    node.querySelectorAll?.('video[data-video-hide-captions],iframe[data-kiosky-video="youtube"],iframe[data-kiosky-video="vimeo"]').forEach(init);
  }
  function vimeoEvent(event){
    if(event.origin!=='https://player.vimeo.com')return;
    let data=event.data;if(typeof data==='string'){if(data.length>65536)return;try{data=JSON.parse(data);}catch{return;}}if(!data||typeof data!=='object'||Array.isArray(data))return;
    for(const frame of document.querySelectorAll('iframe[data-kiosky-video="vimeo"]')){
      const state=states.get(frame);if(frame.dataset.kioskyVideo!=='vimeo'||!state||!frame.isConnected||event.source!==frame.contentWindow)continue;
      let url;try{url=new URL(frame.src);}catch{return;}if(url.origin!=='https://player.vimeo.com'||!/^\/video\/[1-9]\d{0,14}$/.test(url.pathname))return;
      const start=Math.max(0,Math.min(86400,Number(frame.dataset.trimStart)||0)),end=Math.max(0,Math.min(86400,Number(frame.dataset.trimEnd)||0));
      const seek=()=>{if(state.seeking)return;state.seeking=true;send(frame,{method:'setCurrentTime',value:start});};
      if((data.event==='ready'||data.method==='ping')&&!state.ready){
        state.ready=true;options(frame);for(const name of ['loaded','play','timeupdate','seeked','ended','error'])send(frame,{method:'addEventListener',value:name});send(frame,{method:'getDuration'});state.durationAsked=true;
        if(frame.dataset.videoAutoplay==='true'){seek();send(frame,{method:'play'});state.played=true;}
      }else if(data.event==='loaded'&&state.ready&&!state.durationAsked){send(frame,{method:'getDuration'});state.durationAsked=true;}
      else if(data.method==='getDuration'&&state.durationAsked){state.durationAsked=false;const duration=data.value;if(typeof duration==='number'&&Number.isFinite(duration)&&duration>0&&duration<=86400)frame.dispatchEvent(new CustomEvent('kiosky-vimeo-duration',{bubbles:true,detail:{duration}}));}
      else if(data.event==='error'){if(data.data?.method==='setCurrentTime'){state.seeking=false;send(frame,{method:'pause'});}if(['ready','getDuration','loadVideo','setCurrentTime','play'].includes(data.data?.method)||!data.data?.method&&['PlaybackError','PrivacyError','PasswordError','NotSupportedError'].includes(data.data?.name))frame.dispatchEvent(new CustomEvent('kiosky-vimeo-error',{bubbles:true,detail:{message:'Vimeo konnte nicht geladen werden. Einbettungsfreigabe, Browser-Wiedergabe und Erreichbarkeit prüfen; die Quelldauer kann manuell eingetragen werden.'}}));}
      else if(data.method==='setCurrentTime'||data.event==='seeked')state.seeking=false;
      else if(data.event==='play'&&!state.played){state.played=true;seek();}
      else if(data.event==='timeupdate'&&state.ready&&state.played){const seconds=data.data?.seconds;if(typeof seconds==='number'&&Number.isFinite(seconds)){if(seconds<start-.05||end>start&&seconds>=end)seek();else state.seeking=false;}}
      else if(data.event==='ended'&&state.ready&&state.played){seek();send(frame,{method:'play'});}
      return;
    }
  }
  root.addEventListener('message',event=>{
    if(event.origin==='https://player.vimeo.com'){vimeoEvent(event);return;}
    if(event.origin!=='https://www.youtube-nocookie.com'||typeof event.data!=='string'||event.data.length>65536)return;
    let data;try{data=JSON.parse(event.data);}catch{return;}
    if(!data||!['onReady','onApiChange','infoDelivery'].includes(data.event))return;
    for(const frame of document.querySelectorAll('iframe[data-kiosky-video="youtube"]')){
      const state=states.get(frame);if(!state||event.source!==frame.contentWindow||data.id!==state.id)continue;
      if(data.event==='onApiChange'){if(state.module)return;state.module=true;options(frame);}
      else if(!state.ready){state.ready=true;options(frame);}
      break;
    }
  });
  new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)scan(node);}).observe(document,{childList:true,subtree:true});
  root.KioskyVideoOptions={mute(container){for(const frame of container.querySelectorAll('iframe[data-kiosky-video="vimeo"]')){frame.dataset.videoMuted='true';send(frame,{method:'setMuted',value:true});}for(const frame of container.querySelectorAll('iframe[data-kiosky-video="youtube"]')){frame.dataset.videoMuted='true';send(frame,{event:'command',func:'mute',args:[]});}}};
  scan(document);
})(globalThis);
