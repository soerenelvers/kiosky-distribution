#!/usr/bin/env node
// Kiosky's local installer; Apps2Samsung is an independently installed CLI, not bundled.
import {spawnSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {isIP} from 'node:net';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';

const APP_ID='KioskyTv01.Player';
const PACKAGE_ID='KioskyTv01';
const WGT=fileURLToPath(new URL('./Kiosky-Samsung-Tizen-unsigned.wgt',import.meta.url));
const safe=value=>String(value??'unbekannt').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,240);

// Explicit private IPv4 targets only. Discovery can include VPN adapters; no public-IP install.
export function privateTV(ip){
 if(typeof ip!=='string'||isIP(ip)!==4)return false;
 const [a,b]=ip.split('.').map(Number);
 return a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254;
}

// Only accept the unsigned, stored WGT that Kiosky creates beside this installer.
// Inspect its exact six root entries, not a ZIP or an unrelated third-party package.
export function packageSummary(path=WGT){
 if(statSync(path).size>10*1024*1024)throw new Error('Das Kiosky-WGT ist unerwartet groß.');
 const data=readFileSync(path),files=new Map();
 let pos=0;
 while(pos+4<=data.length&&data.readUInt32LE(pos)===0x04034b50){
  if(pos+30>data.length||files.size>=6||data.readUInt16LE(pos+8)!==0||(data.readUInt16LE(pos+6)&9)!==0)throw new Error('Ungültiges Kiosky-WGT.');
  const size=data.readUInt32LE(pos+18),nameLength=data.readUInt16LE(pos+26),extra=data.readUInt16LE(pos+28),start=pos+30+nameLength+extra,end=start+size;
  if(size!==data.readUInt32LE(pos+22)||end>data.length)throw new Error('Ungültiges Kiosky-WGT.');
  const name=data.subarray(pos+30,pos+30+nameLength).toString('utf8');
  if(files.has(name))throw new Error('Ungültiges Kiosky-WGT.');
  files.set(name,data.subarray(start,end));pos=end;
 }
 if(pos+4>data.length||data.readUInt32LE(pos)!==0x02014b50||files.size!==6||!['index.html','native.js','shell.css','icon.png','config.xml','binding.json'].every(name=>files.has(name)))throw new Error('Bitte das unveränderte WGT aus Kiosky herunterladen.');
 const config=files.get('config.xml').toString('utf8');
 if(!config.includes('id="'+APP_ID+'"')||!config.includes('package="'+PACKAGE_ID+'"')||config.includes('__ORIGIN__')||config.includes('__VERSION__'))throw new Error('Das Paket ist kein servergebundener Kiosky-Player.');
 const binding=JSON.parse(files.get('binding.json').toString('utf8'));
 const base=new URL(binding.playerBaseUrl);
 if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.origin!==binding.origin)throw new Error('Ungültige Kiosky-Serverbindung.');
 return {server:base.origin,playerBaseUrl:base.toString(),version:config.match(/<widget\b[^>]*\bversion="(\d+\.\d+\.\d+)"/)?.[1]||'unbekannt'};
}

export function executeCLI(args,{interactive=false}={}){
 const result=spawnSync('apps2samsung-cli',[...args,'--json'],{
  shell:false,encoding:'utf8',stdio:[interactive?'inherit':'ignore','pipe','inherit'],
  maxBuffer:1024*1024,
 });
 if(result.error?.code==='ENOENT')throw new Error('Apps2Samsung CLI fehlt. Bitte separat aus https://github.com/Apps2Samsung/Apps2Samsung/releases installieren und in PATH aufnehmen.');
 if(result.error)throw new Error('Apps2Samsung CLI konnte nicht gestartet werden: '+safe(result.error.message));
 let answer;
 try{answer=JSON.parse(result.stdout);}catch{throw new Error('Apps2Samsung CLI lieferte kein gültiges JSON. Aktuelle CLI-Version (mindestens 3.3.1) überprüfen.');}
 if(result.status!==0||answer?.ok!==true){
  throw new Error('CLI-Schritt abgebrochen ('+safe(result.status)+'): '+safe(answer?.error??answer?.message??'Details siehe CLI-Ausgabe. Keine Schutzprüfung umgehen.'));
 }
 return answer;
}

export async function wizard({ask,cli=executeCLI,write=console.log,wgt=WGT}){
 write('Kiosky TV-Installer | Nur eigene/freigegebene Samsung-TVs im lokalen Netz.');
 write('Die Netzwerksuche der separat installierten Apps2Samsung CLI kann auch VPN-/virtuelle Adapter nutzen.');
 const entry=(await ask('[S] TVs suchen, [M] private IPv4 manuell, [Q] abbrechen: ')).trim().toUpperCase();
 let ip;
 if(entry==='S'){
  const scan=cli(['scan']);
  if(!Array.isArray(scan.tvs))throw new Error('Unerwartete Geräteantwort der CLI.');
  const found=[...new Map(scan.tvs.filter(tv=>privateTV(tv?.ip)).map(tv=>[tv.ip,tv])).values()];
  write('Installations-PC: '+safe(scan.localIp));
  for(const [index,tv] of found.entries())write((index+1)+') '+safe(tv.ip)+' | '+safe(tv.model)+' '+safe(tv.name)+' | '+(tv.ready===true?'bereit':'Einrichtung erforderlich'));
  if(!found.length)write('Kein privater Samsung-TV gefunden. IP ggf. manuell eingeben.');
  const selection=(await ask('Nummer oder private IPv4 (leer = abbrechen): ')).trim();
  if(!selection)return {status:'cancelled'};
  ip=/^[1-9]\d*$/.test(selection)?found[Number(selection)-1]?.ip:selection;
 }else if(entry==='M')ip=(await ask('Private IPv4 des freigegebenen Samsung-TVs (leer = abbrechen): ')).trim();
 else if(entry==='Q'||!entry)return {status:'cancelled'};
 else throw new Error('Unbekannte Auswahl.');
 if(!ip&&entry==='M')return {status:'cancelled'};
 if(!privateTV(ip))throw new Error('Nur gültige private IPv4-Ziele sind erlaubt.');

 const detail=cli(['tv',ip]),tv=detail.tv;
 if(tv?.ip!==ip)throw new Error('Geräteantwort stimmt nicht mit der gewählten IP überein.');
 write('TV: '+safe(tv.name)+' | Modell: '+safe(tv.model)+' | IP: '+ip);
 write('Tizen: '+safe(detail.tizenVersion)+' | DUID: '+safe(detail.duid));
 write('Developer Mode: '+(tv.developerMode===true?'aktiv':'nicht aktiv')+' | Host-PC: '+safe(tv.developerIp)+' | Installations-PC: '+safe(detail.localIp));
 if(tv.ready!==true||tv.developerMode!==true||tv.debugPortOpen!==true||tv.route&&tv.route!=='direct'){
  write('TV noch nicht für die direkte Installation bereit: '+safe(tv.notReadyReason));
  write('Am TV Apps öffnen, bei unterstützten Modellen 12345 eingeben, Developer Mode aktivieren, IP dieses PCs eintragen und den TV neu starten. Danach den Installer erneut aufrufen.');
  write('Kein Root, kein TV-Store-Relay und keine automatische Änderung des Entwicklermodus.');
  return {status:'not-ready'};
 }
 const tizen=String(detail.tizenVersion??'').match(/^(?:Tizen\s+)?(\d+)(?:\.\d+)*(?:\s|$)/i);
 if(!tizen||Number(tizen[1])<6)throw new Error('Kiosky benötigt Tizen 6.0 oder neuer. TV-Version fehlt oder ist nicht kompatibel.');
 const action=(await ask('[I] Installieren/Update, [L] installierten Player starten, [Q] abbrechen: ')).trim().toUpperCase();
 if(action==='Q'||!action)return {status:'cancelled'};
 if(!['I','L'].includes(action))throw new Error('Unbekannte Auswahl.');
 if(action==='I'){
  const pack=packageSummary(wgt);
  write('Kiosky '+safe(pack.version)+' | gebundene Instanz: '+safe(pack.playerBaseUrl));
  if(pack.server.startsWith('http:'))write('Hinweis: Diese Instanz verwendet HTTP. Für geschützte Übertragung HTTPS nutzen.');
  write('Das Tool signiert lokal. Bei der ersten Einrichtung ggf. Anmeldung bei Samsung im Browser. Updates der TV-Hülle erfordern dasselbe Autorzertifikat; Kopplung nicht durch Deinstallation löschen.');
 }
 const confirmation=(await ask('Nur diesen TV bestätigen: '+(action==='I'?'INSTALL':'START')+' '+ip+' (sonst Abbruch): ')).trim();
 if(confirmation!==(action==='I'?'INSTALL':'START')+' '+ip)return {status:'cancelled'};
 if(action==='I'){
  const result=cli(['install',resolve(wgt),'--tv',ip,'--via','sdb','--launch'],{interactive:true});
  if(result.tv!==ip||result.appId!==APP_ID||result.packageId!==PACKAGE_ID)throw new Error('Installationsantwort bestätigt nicht die unveränderte Kiosky-App-ID auf diesem TV. TV prüfen, nichts deinstallieren.');
  if(result.launched!==true){write('Installation bestätigt, Start nicht bestätigt. Bitte TV prüfen oder erneut nur [L] wählen.');return {status:'installed-not-launched'};}
  write('Kiosky installiert und gestartet. Kopplungscode am TV in Kiosky > Displays zuordnen.');
 }else{
  const result=cli(['launch',APP_ID,'--tv',ip],{interactive:true});
  if(result.tv!==ip||result.appId!==APP_ID)throw new Error('TV-App-Start nicht eindeutig bestätigt.');
  write('Start des installierten Kiosky-Players bestätigt.');
 }
 write('TV-Einschalt-Autostart ist firmwareabhängig. Letzte App/Autostart nur am TV prüfen. Nach einem Neustart hier erneut [L] wählen, falls erforderlich.');
 return {status:'launched'};
}

async function main(){
 if(process.argv.slice(2).includes('--help')){console.log('Aufruf: node install-apps2samsung.mjs\nBenötigt Node.js 22+ und separat installierte Apps2Samsung CLI 3.3.1+ in PATH. WGT aus diesem ZIP daneben belassen. Keine unbeaufsichtigte Installation.');return;}
 if(process.argv.length>2||!stdin.isTTY)throw new Error('Bitte den Installer ohne Parameter in einem interaktiven Terminal starten. --help zeigt die Voraussetzungen.');
 const result=await wizard({ask:async prompt=>{
  const rl=createInterface({input:stdin,output:stdout});
  try{return await rl.question(prompt);}finally{rl.close();}
 }});
 if(result.status==='not-ready'||result.status==='installed-not-launched')process.exitCode=2;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 main().catch(error=>{console.error(safe(error?.message??error));process.exitCode=1;});
}
