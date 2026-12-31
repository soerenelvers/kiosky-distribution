/* Independent ES5 startup monitor: stays usable even if the compatibility bundle fails to parse. */
(function(){
 'use strict';
 var ready=false,failed=false,started=Date.now(),timer=0,lastKind='',label=document.getElementById('tv-startup-status');
 function signal(kind){
  if(kind===lastKind)return;lastKind=kind;
  if(window.parent!==window)window.parent.postMessage({type:'kiosky:tv-status',kind:kind},'*');
 }
 function showProblem(kind,message){
  if(ready)return;
  failed=true;signal(kind);
  var panel=document.getElementById('tv-startup');
  if(!panel){
   panel=document.createElement('main');panel.id='tv-startup';panel.className='tv-startup';
   panel.innerHTML='<section><div class="tv-startup-brand"><span>K</span>KIOSKY PLAYER</div><h1>Display-Verbindung</h1><p id="tv-startup-status" role="status"></p><p>Zurück öffnet das TV-Player-Menü.</p></section>';
   document.body.appendChild(panel);
  }
  label=document.getElementById('tv-startup-status');if(label)label.textContent=message;
 }
 function check(){
  var slide=document.getElementById('player-slide');
  if(slide&&slide.classList.contains('is-visible')){
   var empty=slide.querySelector('.player-empty-channel strong');
   var noContent=!!(empty&&(empty.textContent==='Willkommen'||empty.textContent==='Lizenzfreigabe fehlt'));
   if(document.documentElement)document.documentElement.classList.toggle('tv-content-active',!noContent);
   ready=true;failed=false;signal(noContent?'empty':'ready');
   var panel=document.getElementById('tv-startup');if(panel&&panel.parentNode)panel.parentNode.removeChild(panel);
   return;
  }
  if(document.getElementById('tv-pairing-rejected')){if(document.documentElement)document.documentElement.classList.remove('tv-content-active');ready=false;signal('rejected');return;}
  if(!ready&&Date.now()-started>20000&&!failed)showProblem('timeout','Die Display-Ausgabe wurde noch nicht gestartet. Verbindung im Player-Menü erneut versuchen.');
 }
 window.addEventListener('error',function(event){
  if(ready)return;
  if(event.target&&event.target.id==='tv-renderer')showProblem('script-load','Das Anzeigeprogramm konnte nicht geladen werden. Netzwerk und Server prüfen.');
  else if(event.target===window||event.error)showProblem('script-error','Das Anzeigeprogramm konnte nicht gestartet werden. Version und TV-Kompatibilität prüfen.');
 },true);
 window.addEventListener('unhandledrejection',function(){if(!ready)showProblem('script-error','Das Anzeigeprogramm konnte nicht gestartet werden. Version und TV-Kompatibilität prüfen.');});
 window.addEventListener('kiosky:tv-pairing-rejected',function(){if(document.documentElement)document.documentElement.classList.remove('tv-content-active');ready=false;failed=false;signal('rejected');});
 document.addEventListener('keydown',function(event){if(!ready&&(event.keyCode===27||event.keyCode===10009)){event.preventDefault();if(window.parent!==window)window.parent.postMessage({type:'kiosky:tv-menu'},'*');}});
 // Observe renderer replacements immediately, so chrome does not flash on content transitions.
 if(window.MutationObserver&&document.body)new MutationObserver(check).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
 timer=setInterval(check,1000);window.addEventListener('pagehide',function(){clearInterval(timer);});
 signal('loading');check();
})();
