/* ES5 shell for Tizen 6.0. Credentials stay in this app's private storage. */
(function(){
 'use strict';
 var binding=null,pairing=null,timer=0,creating=false,generation=0,delay=3000,lastAlive=Date.now(),frameStarted=0,frameResponded=false,frameProblem=false,frameKind='',menu=false,frame=document.getElementById('screen'),setup=document.getElementById('setup'),status=document.getElementById('status'),code=document.getElementById('code');
 function read(key){try{var p=window.tizen&&tizen.preference;if(p&&p.exists(key))return p.getValue(key);}catch(e){}try{return localStorage.getItem(key);}catch(e){return null;}}
 function write(key,value){var saved=false;try{if(window.tizen&&tizen.preference){tizen.preference.setValue(key,value);saved=true;}}catch(e){}try{localStorage.setItem(key,value);saved=true;}catch(e){}document.getElementById('storage-warning').hidden=saved;return saved;}
 function remove(key){try{if(window.tizen&&tizen.preference&&tizen.preference.exists(key))tizen.preference.remove(key);}catch(e){}try{localStorage.removeItem(key);}catch(e){}}
 function json(key){try{return JSON.parse(read(key)||'null');}catch(e){return null;}}
 function validUrl(value){try{var u=new URL(value);return u.origin===binding.origin&&u.pathname===new URL(binding.playerBaseUrl).pathname&&u.searchParams.get('display')&&u.searchParams.get('key')&&!u.username&&!u.password;}catch(e){return false;}}
 function awake(){try{if(window.webapis&&webapis.appcommon)webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF,function(){},function(){});}catch(e){}}
 function restoreScreenSaver(){try{var common=window.webapis&&webapis.appcommon;if(common&&common.AppCommonScreenSaverState.SCREEN_SAVER_ON!==undefined)common.setScreenSaver(common.AppCommonScreenSaverState.SCREEN_SAVER_ON,function(){},function(){});}catch(e){}}
 window.addEventListener('pagehide',restoreScreenSaver);
 function api(path){if(!binding.apiEndpoint)return binding.origin+path;var u=new URL(binding.apiEndpoint);u.searchParams.set('path',path);return u.toString();}
 function request(method,url,body,secret,done){var currentGeneration=generation;var xhr=new XMLHttpRequest();xhr.open(method,url,true);xhr.timeout=10000;xhr.setRequestHeader('Accept','application/json');if(secret){xhr.setRequestHeader('X-Pairing-Secret',secret);xhr.setRequestHeader('X-Player-Key',secret);}if(body)xhr.setRequestHeader('Content-Type','application/json');xhr.onload=function(){if(currentGeneration!==generation)return;if(xhr.status>=200&&xhr.status<300){try{done(null,JSON.parse(xhr.responseText));return;}catch(e){}}done(new Error('Verbindung fehlgeschlagen'));};xhr.onerror=xhr.ontimeout=function(){if(currentGeneration!==generation)return;done(new Error('Server nicht erreichbar'));};xhr.send(body?JSON.stringify(body):null);}
 function retry(fn){clearTimeout(timer);timer=setTimeout(fn,delay);delay=Math.min(delay*2,30000);}
 function setupMode(paired){
  document.getElementById('setup-title').textContent=paired?'Player verbunden.':'Player mit einem Display verbinden.';
  document.getElementById('setup-lead').textContent=paired?'Die gespeicherte Display-Zuordnung bleibt erhalten.':'Im Kiosky-Backend unter Displays → Player einrichten → Code koppeln zuordnen.';
  if(paired){code.textContent='Gekoppelt';code.setAttribute('aria-label','Kopplungsstatus');code.classList.add('is-paired');}
  else{code.setAttribute('aria-label','Kopplungscode');code.classList.remove('is-paired');}
 }
 function playbackProblem(message){
  frameProblem=true;menu=true;setupMode(true);setup.hidden=false;frame.hidden=true;status.textContent=message;
  document.getElementById('retry').focus();
 }
 function showMenu(){
  if(binding&&frame.src)frame.contentWindow.postMessage({type:'kiosky:tv-pause'},binding.origin);
  menu=true;var paired=Boolean(read('kiosky-tv-player'));setupMode(paired);setup.hidden=false;frame.hidden=true;
  var diagnostics={ready:'Anzeigeprogramm meldet bereit.',empty:'Display erreichbar · noch kein Inhalt zugewiesen.',loading:'Anzeigeprogramm lädt.',timeout:'Anzeigeprogramm meldet Startzeitüberschreitung.', 'script-load':'Anzeigeprogramm konnte nicht geladen werden.', 'script-error':'Anzeigeprogramm konnte nicht gestartet werden.',rejected:'Display-Zuordnung wurde nicht bestätigt.', 'legacy-alive':'Anzeigeprogramm erreichbar · Ausgabestatus unbekannt (ältere Serverversion).'};
  status.textContent=paired?(diagnostics[frameKind]||'Keine Rückmeldung vom Anzeigeprogramm.')+' Verbindung erneut versuchen oder Ausgabe fortsetzen.':'Player-Menü · Verbindung erneut versuchen.';
  document.getElementById('retry').focus();
 }
 function openPlayer(url){if(!validUrl(url)){status.textContent='Ungültige Player-Adresse. Bitte neu koppeln.';return;}write('kiosky-tv-player',url);var target=new URL(url);target.searchParams.set('tizen','1');target.hash='';if(frame.src!==target.toString()||frameProblem||!frameResponded||(menu&&frameKind==='legacy-alive')||Date.now()-lastAlive>90000){
  frameStarted=Date.now();frameResponded=false;frameProblem=false;frameKind='';frame.src=target.toString();
 }else frame.contentWindow.postMessage({type:'kiosky:tv-resume'},binding.origin);lastAlive=Date.now();menu=false;setup.hidden=true;frame.hidden=false;awake();}
 function poll(){if(!pairing)return;request('GET',api('/api/player-pairings/'+encodeURIComponent(pairing.id)),null,pairing.secret,function(error,result){if(error){status.textContent='Verbindung unterbrochen · neuer Versuch …';retry(poll);return;}delay=3000;if(result.status==='paired'&&validUrl(result.playerUrl)){remove('kiosky-tv-pairing');pairing=null;openPlayer(result.playerUrl);return;}if(result.status==='expired'){remove('kiosky-tv-pairing');pairing=null;create();return;}status.textContent='Wartet auf Zuordnung im Backend …';timer=setTimeout(poll,3000);});}
 function create(){if(creating)return;creating=true;clearTimeout(timer);code.textContent='······';request('POST',api('/api/player-pairings'),{platform:'Samsung Tizen TV 6+',playerBaseUrl:binding.playerBaseUrl},null,function(error,result){creating=false;if(error){status.textContent='Server nicht erreichbar · automatischer neuer Versuch …';retry(create);return;}if(!result.id||!result.secret||!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(result.code)){status.textContent='Ungültige Serverantwort';retry(create);return;}delay=3000;pairing=result;write('kiosky-tv-pairing',JSON.stringify(result));code.textContent=result.code;status.textContent='Code im Backend beim gewünschten Display eingeben.';poll();});}
 function start(){generation++;creating=false;clearTimeout(timer);var saved=read('kiosky-tv-player');if(saved&&validUrl(saved)){openPlayer(saved);return;}pairing=json('kiosky-tv-pairing');setupMode(false);setup.hidden=false;frame.hidden=true;if(pairing&&pairing.id&&pairing.secret&&Date.parse(pairing.expiresAt)>Date.now()){code.textContent=pairing.code;poll();}else create();}
 document.getElementById('retry').onclick=function(){if(binding)start();else location.reload();};
 document.getElementById('reset').onclick=function(){if(!window.confirm('Gespeicherte Kopplung dieses Fernsehers entfernen?'))return;remove('kiosky-tv-player');remove('kiosky-tv-pairing');pairing=null;frame.src='about:blank';frameStarted=0;frameResponded=false;frameProblem=false;frameKind='';menu=false;start();};
 document.getElementById('exit').onclick=function(){restoreScreenSaver();try{tizen.application.getCurrentApplication().exit();}catch(e){status.textContent='App über die Home-Taste schließen.';}};
 window.addEventListener('message',function(event){if(!binding||event.source!==frame.contentWindow||event.origin!==binding.origin)return;if(event.data&&event.data.type==='kiosky:tv-alive'){lastAlive=Date.now();frameResponded=true;if(!frameKind)frameKind='legacy-alive';}
  if(event.data&&event.data.type==='kiosky:tv-status'){
   var kind=event.data.kind;
   if(['loading','ready','empty','timeout','script-load','script-error','rejected'].indexOf(kind)!==-1){
    frameResponded=true;frameKind=kind;lastAlive=Date.now();
    if(kind==='ready'||kind==='empty'){frameProblem=false;}
    else if(kind!=='loading'){frameProblem=true;}
   }
  }if(event.data&&event.data.type==='kiosky:tv-menu')showMenu();});
 document.addEventListener('keydown',function(event){var key=event.keyCode;if(key===10009||key===27){event.preventDefault();showMenu();return;}if(!menu&&frame.hidden===false)return;var buttons=setup.querySelectorAll('button:not([disabled])'),current=Array.prototype.indexOf.call(buttons,document.activeElement);if(key===37||key===38||key===39||key===40){event.preventDefault();buttons[(current+(key===37||key===38?-1:1)+buttons.length)%buttons.length].focus();}});
 document.addEventListener('visibilitychange',function(){if(document.hidden)restoreScreenSaver();if(document.hidden&&binding&&frame.src)frame.contentWindow.postMessage({type:'kiosky:tv-pause'},binding.origin);if(!document.hidden){awake();lastAlive=Date.now();if(binding&&!menu&&frame.src&&frame.src!=='about:blank')frame.contentWindow.postMessage({type:'kiosky:tv-resume'},binding.origin);}});
 setInterval(function(){
  if(!binding||menu||document.hidden||frame.hidden||!frameStarted)return;
  if(!frameResponded&&Date.now()-frameStarted>25000){playbackProblem('Keine Rückmeldung vom Anzeigeprogramm. Verbindung erneut versuchen; die Kopplung bleibt erhalten.');return;}
  if(!frameProblem&&Date.now()-lastAlive>90000){
   frameStarted=Date.now();lastAlive=frameStarted;frameResponded=false;frameKind='';frame.src=frame.src;
  }
 },5000);
 // Bound at package generation, not fetched via file: XHR (blocked by Samsung's CSP).
 var embeddedBinding=null/*__KIOSKY_BINDING__*/;
 function validBinding(value){
  if(!value||typeof value.origin!=='string'||typeof value.playerBaseUrl!=='string'||typeof value.apiEndpoint!=='string')return false;
  try{
   var origin=new URL(value.origin),player=new URL(value.playerBaseUrl),endpoint=value.apiEndpoint?new URL(value.apiEndpoint):null;
   if(!/^https?:$/.test(origin.protocol)||origin.origin!==value.origin||player.origin!==value.origin||player.username||player.password||player.hash||player.search)return false;
   return !endpoint||(endpoint.origin===value.origin&&!endpoint.username&&!endpoint.password&&!endpoint.hash);
  }catch(e){return false;}
 }
 document.getElementById('retry').focus();
 if(validBinding(embeddedBinding)){binding=embeddedBinding;awake();start();}
 else{status.textContent='Installationspaket ist ungültig. Neu von /player herunterladen.';document.getElementById('reset').disabled=true;}
})();
