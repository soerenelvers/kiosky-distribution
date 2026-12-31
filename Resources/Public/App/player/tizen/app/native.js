/* ES5 shell for Tizen 6.0. Credentials stay in this app's private storage. */
(function(){
 'use strict';
 var binding=null,pairing=null,timer=0,creating=false,generation=0,delay=3000,lastAlive=Date.now(),frameStarted=0,frameResponded=false,frameProblem=false,frameKind='',menu=false,frame=document.getElementById('screen'),setup=document.getElementById('setup'),status=document.getElementById('status'),code=document.getElementById('code'),legacyWarning=document.getElementById('legacy-warning'),diag=document.getElementById('native-diag'),attempt=0,frameLoaded=false,lastAction='',lastActionAt=0,nativePhase='Start',shellVersion='__KIOSKY_PACKAGE_VERSION__',autoplay=true,awaitForeground=false,manualWaiting=false;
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
 function showDiagnostic(){
  if(!diag)return;
  var elapsed=frameStarted?Math.max(0,Math.floor((Date.now()-frameStarted)/1000)):0;
  diag.textContent='Kiosky '+shellVersion+' · Versuch '+attempt+' · '+elapsed+' s · '+nativePhase+(frameKind?' · '+frameKind:'');
 }
 function nativeFault(phase){
  frameProblem=true;menu=true;nativePhase=phase+' FEHLER';setup.hidden=false;frame.hidden=true;
  status.textContent='Native Player-Aktion fehlgeschlagen. Verbindung erneut versuchen; Kopplung bleibt erhalten.';
  showDiagnostic();try{document.getElementById('retry').focus();}catch(e){}
 }
 function action(id,fn){
  var now=Date.now();if(lastAction===id&&now-lastActionAt<400)return;
  lastAction=id;lastActionAt=now;nativePhase='Taste '+id;showDiagnostic();
  try{fn();}catch(e){nativeFault('AKTION '+id);}
 }
 function updateAutoplay(){var button=document.getElementById('autoplay');button.textContent='Automatische Wiedergabe: '+(autoplay?'An':'Aus');button.setAttribute('aria-pressed',String(autoplay));}
 function toggleAutoplay(){var next=!autoplay;var value=next?'on':'off';if(write('kiosky-tv-autoplay',value)&&read('kiosky-tv-autoplay')===value)autoplay=next;else document.getElementById('storage-warning').hidden=false;updateAutoplay();}
 function waitForManual(){
  menu=true;manualWaiting=true;awaitForeground=false;legacyWarning.hidden=true;nativePhase='Wiedergabe pausiert';setupMode(true);setup.hidden=false;frame.hidden=true;status.textContent='Automatische Wiedergabe ist aus. Mit OK die Ausgabe starten. Die Kopplung bleibt erhalten.';showDiagnostic();document.getElementById('retry').focus();
 }
 function setupMode(paired){
  document.getElementById('retry').textContent=paired?'Ausgabe starten / erneut versuchen':'Verbindung erneut versuchen';
  document.getElementById('setup-title').textContent=paired?'Display gekoppelt.':'Player mit einem Display verbinden.';
  document.getElementById('setup-lead').textContent=paired?'Die gespeicherte Display-Zuordnung bleibt erhalten.':'Im Kiosky-Backend unter Displays → Player einrichten → Code koppeln zuordnen.';
  if(paired){code.textContent='Gekoppelt';code.setAttribute('aria-label','Kopplungsstatus');code.classList.add('is-paired');}
  else{code.setAttribute('aria-label','Kopplungscode');code.classList.remove('is-paired');}
 }
 function playbackProblem(message){
  frameProblem=true;menu=true;nativePhase='Diagnose';showDiagnostic();legacyWarning.hidden=true;setupMode(true);setup.hidden=false;frame.hidden=true;status.textContent=message;
  if(frameResponded)try{frame.contentWindow.postMessage({type:'kiosky:tv-pause'},binding.origin);}catch(e){}
  document.getElementById('retry').focus();
 }
 function showMenu(){
  if(binding&&frame.src)frame.contentWindow.postMessage({type:'kiosky:tv-pause'},binding.origin);
  menu=true;nativePhase='Menü';showDiagnostic();legacyWarning.hidden=true;var paired=Boolean(read('kiosky-tv-player'));setupMode(paired);setup.hidden=false;frame.hidden=true;
  var diagnostics={ready:'Anzeigeprogramm meldet bereit.',empty:'Display erreichbar · noch kein Inhalt zugewiesen.',loading:'Anzeigeprogramm lädt.',timeout:'Anzeigeprogramm meldet Startzeitüberschreitung.', 'script-load':'Anzeigeprogramm konnte nicht geladen werden.', 'script-error':'Anzeigeprogramm konnte nicht gestartet werden.',rejected:'Display-Zuordnung wurde nicht bestätigt.', 'legacy-alive':'Anzeigeprogramm erreichbar · Ausgabestatus unbekannt (nur Verbindungssignal).'};
  status.textContent=paired?(diagnostics[frameKind]||'Keine Rückmeldung vom Anzeigeprogramm.')+' Verbindung erneut versuchen oder Ausgabe fortsetzen.':'Player-Menü · Verbindung erneut versuchen.';
  document.getElementById('retry').focus();
 }
 function startFrame(target){
  attempt++;frameStarted=Date.now();lastAlive=frameStarted;frameResponded=false;frameProblem=false;frameKind='';frameLoaded=false;legacyWarning.hidden=true;
  nativePhase='Navigation vorbereitet';showDiagnostic();
  try{setupMode(true);status.textContent='Anzeigeprogramm wird gestartet. Die Kopplung bleibt erhalten.';setup.hidden=false;frame.hidden=false;nativePhase='Iframe-Navigation';showDiagnostic();frame.src=target;document.getElementById('retry').focus();}catch(e){nativeFault('NAVIGATION');}
 }
 function openPlayer(url,manual){if(!validUrl(url)){status.textContent='Ungültige Player-Adresse. Bitte neu koppeln.';return;}if(read('kiosky-tv-player')!==url)write('kiosky-tv-player',url);if(document.hidden){awaitForeground=true;return;}if(!manual&&!autoplay){waitForManual();return;}awaitForeground=false;manualWaiting=false;var target=new URL(url);target.searchParams.set('tizen','1');target.hash='';if(frame.src!==target.toString()||frameProblem||!frameResponded||(frameKind!=='ready'&&frameKind!=='empty')||Date.now()-lastAlive>90000){
  startFrame(target.toString());
 }else{frame.contentWindow.postMessage({type:'kiosky:tv-resume'},binding.origin);setup.hidden=frameKind==='ready'||frameKind==='empty';frame.hidden=false;}
 lastAlive=Date.now();menu=false;awake();}
 function poll(){if(!pairing)return;request('GET',api('/api/player-pairings/'+encodeURIComponent(pairing.id)),null,pairing.secret,function(error,result){if(error){status.textContent='Verbindung unterbrochen · neuer Versuch …';retry(poll);return;}delay=3000;if(result.status==='paired'&&validUrl(result.playerUrl)){remove('kiosky-tv-pairing');pairing=null;openPlayer(result.playerUrl);return;}if(result.status==='expired'){remove('kiosky-tv-pairing');pairing=null;create();return;}status.textContent='Wartet auf Zuordnung im Backend …';timer=setTimeout(poll,3000);});}
 function create(){if(creating)return;creating=true;clearTimeout(timer);code.textContent='······';request('POST',api('/api/player-pairings'),{platform:'Samsung Tizen TV 6+',playerBaseUrl:binding.playerBaseUrl},null,function(error,result){creating=false;if(error){status.textContent='Server nicht erreichbar · automatischer neuer Versuch …';retry(create);return;}if(!result.id||!result.secret||!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(result.code)){status.textContent='Ungültige Serverantwort';retry(create);return;}delay=3000;pairing=result;write('kiosky-tv-pairing',JSON.stringify(result));code.textContent=result.code;status.textContent='Code im Backend beim gewünschten Display eingeben.';poll();});}
 function start(manual){generation++;creating=false;clearTimeout(timer);var saved=read('kiosky-tv-player');if(saved&&validUrl(saved)){openPlayer(saved,manual);return;}pairing=json('kiosky-tv-pairing');legacyWarning.hidden=true;setupMode(false);setup.hidden=false;frame.hidden=true;if(pairing&&pairing.id&&pairing.secret&&Date.parse(pairing.expiresAt)>Date.now()){code.textContent=pairing.code;poll();}else create();}
 frame.onload=function(){if(!frameStarted)return;frameLoaded=true;nativePhase='Iframe-Ladeereignis';showDiagnostic();if(!setup.hidden)try{document.getElementById('retry').focus();}catch(e){}};
 frame.onerror=function(){if(frameStarted&&!manualWaiting)playbackProblem('Iframe-Ladefehler. Verbindung erneut versuchen; die Kopplung bleibt erhalten.');};
 document.getElementById('retry').onclick=function(){action('retry',function(){if(binding)start(true);else location.reload();});};
 document.getElementById('autoplay').onclick=function(){action('autoplay',toggleAutoplay);};
 document.getElementById('reset').onclick=function(){if(!window.confirm('Gespeicherte Kopplung dieses Fernsehers entfernen?'))return;remove('kiosky-tv-player');remove('kiosky-tv-pairing');pairing=null;frame.src='about:blank';frameStarted=0;frameResponded=false;frameProblem=false;frameKind='';menu=false;start();};
 document.getElementById('exit').onclick=function(){restoreScreenSaver();try{tizen.application.getCurrentApplication().exit();}catch(e){status.textContent='App über die Home-Taste schließen.';}};
 window.addEventListener('message',function(event){if(!binding||event.source!==frame.contentWindow||event.origin!==binding.origin)return;if(event.data&&event.data.type==='kiosky:tv-alive'){lastAlive=Date.now();frameResponded=true;if(!frameKind)frameKind='legacy-alive';nativePhase='Verbindungssignal';showDiagnostic();}
  if(event.data&&event.data.type==='kiosky:tv-status'){
   var kind=event.data.kind;
   if(['loading','ready','empty','timeout','script-load','script-error','rejected'].indexOf(kind)!==-1){
    frameResponded=true;frameKind=kind;lastAlive=Date.now();nativePhase='Renderer-Status';showDiagnostic();
    if(kind==='ready'||kind==='empty'){frameProblem=false;legacyWarning.hidden=true;if(!menu)setup.hidden=true;}
    else if(kind==='loading'){if(!menu){setupMode(true);setup.hidden=false;status.textContent='Anzeigeprogramm lädt. Warte auf die bestätigte Display-Ausgabe …';}}
    else if(!manualWaiting){var reasons={timeout:'Zeitüberschreitung beim Start der Display-Ausgabe.', 'script-load':'Das Anzeigeprogramm konnte nicht geladen werden.', 'script-error':'Das Anzeigeprogramm konnte nicht gestartet werden.', rejected:'Display-Verbindung nicht bestätigt. Bitte Zuordnung und Server prüfen.'};playbackProblem(reasons[kind]+' Verbindung erneut versuchen; die Kopplung bleibt erhalten.');}
   }
  }if(event.data&&event.data.type==='kiosky:tv-menu')showMenu();});
 document.addEventListener('keydown',function(event){var key=event.keyCode;if(key===10009||key===27){event.preventDefault();showMenu();return;}if(!menu&&setup.hidden&&frame.hidden===false)return;var buttons=setup.querySelectorAll('button:not([disabled])'),current=Array.prototype.indexOf.call(buttons,document.activeElement);
  if(key===13||event.key==='Enter'||event.key==='OK'){var button=buttons[current]||document.getElementById('retry');if(button.id!=='retry'&&button.id!=='autoplay')return;event.preventDefault();if(event.stopPropagation)event.stopPropagation();if(!event.repeat)button.click();return;}if(key===37||key===38||key===39||key===40){event.preventDefault();buttons[(current+(key===37||key===38?-1:1)+buttons.length)%buttons.length].focus();}});
 document.addEventListener('visibilitychange',function(){
  if(document.hidden){restoreScreenSaver();if(binding&&frame.src&&frame.src!=='about:blank')frame.contentWindow.postMessage({type:'kiosky:tv-pause'},binding.origin);return;}
  if(!binding)return;
  awake();lastAlive=Date.now();var saved=read('kiosky-tv-player');
  if(saved&&validUrl(saved)){
   if(!autoplay){waitForManual();return;}
   if(awaitForeground){openPlayer(saved,false);return;}
   if(!menu&&frame.src&&frame.src!=='about:blank')frame.contentWindow.postMessage({type:'kiosky:tv-resume'},binding.origin);
  }
 });
 setInterval(function(){
  if(!binding||menu||document.hidden||frame.hidden||!frameStarted)return;
  if(!setup.hidden)showDiagnostic();
  if(Date.now()-frameStarted>25000){
   if(!frameResponded){playbackProblem((frameLoaded?'Iframe-Ladeereignis, aber keine Rückmeldung vom Anzeigeprogramm. ':'Keine Rückmeldung vom Anzeigeprogramm; kein Iframe-Ladeereignis. ')+'Verbindung erneut versuchen; die Kopplung bleibt erhalten.');return;}
   if(frameKind==='loading'){playbackProblem('Anzeigeprogramm antwortet, aber keine Display-Ausgabe bestätigt. Verbindung erneut versuchen; die Kopplung bleibt erhalten.');return;}
   if(frameKind==='legacy-alive'&&legacyWarning.hidden){setup.hidden=true;legacyWarning.hidden=false;}
  }
  if(!frameProblem&&Date.now()-lastAlive>90000){startFrame(frame.src);}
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
 window.addEventListener('securitypolicyviolation',function(event){
  var directive=String(event.effectiveDirective||event.violatedDirective||'').split(' ')[0];
  if(['frame-src','child-src','navigate-to'].indexOf(directive)!==-1&&frameStarted&&!manualWaiting)playbackProblem('CSP-Navigation blockiert ('+directive+'). Verbindung erneut versuchen; die Kopplung bleibt erhalten.');
 });
 window.addEventListener('error',function(event){if(event.target===window||event.error)nativeFault('NATIVE-SCRIPT');},true);
 autoplay=read('kiosky-tv-autoplay')!=='off';updateAutoplay();
 document.getElementById('retry').focus();showDiagnostic();
 if(validBinding(embeddedBinding)){binding=embeddedBinding;awake();try{start();}catch(e){nativeFault('NATIVE-START');}}
 else{status.textContent='Installationspaket ist ungültig. Neu von /player herunterladen.';document.getElementById('reset').disabled=true;}
})();
