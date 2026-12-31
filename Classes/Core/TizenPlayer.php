<?php
declare(strict_types=1);
namespace Kiosky\Core;
final class TizenPlayer {
 public static function appEntries(string $playerUrl,string $root,array $runtime):array {
  $url=parse_url($playerUrl);if(!$url||!in_array($url['scheme']??'',['http','https'],true)||empty($url['host'])||isset($url['user'])||isset($url['pass'])||isset($url['query'])||isset($url['fragment'])||(preg_match('/[\x00-\x20"<>]/',$playerUrl)||str_contains($playerUrl,chr(92))))throw new \RuntimeException('Ungültige TV-Serveradresse.',422);
  $origin=$url['scheme'].'://'.$url['host'].(isset($url['port'])?':'.$url['port']:'');if(!preg_match('#^[a-zA-Z0-9.:/\[\]-]+$#',$origin))throw new \RuntimeException('Ungültiger Servername.',422);
  // Tizen WRT navigation allow-list is domain-only; CSP and binding retain the exact origin.
  $navHost=strtolower($url['host']);
  if(strlen($navHost)>253||preg_match('/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/D',$navHost)!==1)throw new \RuntimeException('Ungültiger TV-Navigationshost.',422);
  $versionFile=$root.'/../../build-info.json';$version=is_readable($versionFile)?(json_decode((string)file_get_contents($versionFile),true)['version']??''):trim((string)file_get_contents(__DIR__.'/../../../VERSION'));
  if(!preg_match('/^\d+\.\d+\.\d+$/',$version))throw new \RuntimeException('TV-Versionsmetadaten fehlen.',503);
  if(empty($runtime['playerBaseUrl']))throw new \RuntimeException('TV-Serverkonfiguration fehlt.',503);
  $binding=['origin'=>$origin,'apiEndpoint'=>$runtime['apiEndpoint']??'','playerBaseUrl'=>$runtime['playerBaseUrl']];
  foreach(['apiEndpoint','playerBaseUrl'] as $field){
   $value=$binding[$field];if($field==='apiEndpoint'&&$value==='')continue;
   if(!is_string($value)||!str_starts_with($value,$origin.'/')||(preg_match('/[\x00-\x20"<>]/',$value)||str_contains($value,chr(92))))throw new \RuntimeException('TV-Serverkonfiguration ist ungültig.',422);
   $target=parse_url($value);if(!$target||isset($target['user'])||isset($target['pass'])||isset($target['fragment'])||($field==='playerBaseUrl'&&isset($target['query'])))throw new \RuntimeException('TV-Serverkonfiguration ist ungültig.',422);
  }
  $encoded=json_encode($binding,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
  $marker='null/*__KIOSKY_BINDING__*/';
  $entries=[];foreach(['index.html','native.js','shell.css','icon.png','config.xml'] as $name){
   $data=self::file($root.'/app/'.$name);
   if($name==='config.xml')$data=str_replace(['__VERSION__','__ORIGIN__','__NAV_HOST__'],[$version,$origin,$navHost],$data);
   if($name==='native.js'){
    if(substr_count($data,$marker)!==1||substr_count($data,'__KIOSKY_PACKAGE_VERSION__')!==1)throw new \RuntimeException('TV-Installationsvorlage ist ungültig.',503);
    $data=str_replace([$marker,'__KIOSKY_PACKAGE_VERSION__'],[$encoded,$version],$data);
   }
   $entries[]=[$name,$data,0100644];
  }
  $entries[]=['binding.json',$encoded,0100644];return $entries;
 }
 public static function entries(string $playerUrl,string $root,array $runtime):array {
  $entries=array_map(static fn(array $entry):array=>['app/'.$entry[0],$entry[1],$entry[2]],self::appEntries($playerUrl,$root,$runtime));
  foreach(['install.sh','install.ps1','README.md','install-apps2samsung.mjs'] as $name)$entries[]=[$name,self::file($root.'/'.$name),str_ends_with($name,'.sh')?0100755:0100644];return $entries;
 }
 private static function file(string $path):string{$data=@file_get_contents($path);if($data===false)throw new \RuntimeException('TV-Dateien fehlen im Installationspaket.',503);return $data;}
 public static function document(string $html,string $assetBase,mixed $display,mixed $key):string {
  if(!is_string($display)||trim($display)===''||strlen($display)>200||!is_string($key)||$key===''||strlen($key)>500)throw new \RuntimeException('Eine gültige Display-Kopplung ist erforderlich.',400);
  if(!preg_match('#<head>([\s\S]*?)</head>#i',$html,$head))throw new \RuntimeException('TV-Dokument fehlt.',503);preg_match('#app\.js\?v=([^"<>]+)#',$html,$build);$version=$build[1]??'0';
  $base=htmlspecialchars($assetBase,ENT_QUOTES);return '<!doctype html><html lang="de"><head>'.preg_replace('#(?:href="[^"]*styles\.css)#','href="'.$base.'player/tizen/compat.css',preg_replace('#<script\b[\s\S]*?</script>#i','',$head[1])).'<link rel="stylesheet" href="'.$base.'player/tizen/tv.css?v='.$version.'"></head><body class="player-mode"><main id="tv-startup" class="tv-startup"><section><div class="tv-startup-brand"><span>K</span>KIOSKY PLAYER</div><h1>Display-Verbindung</h1><p id="tv-startup-status" role="status">Die gekoppelte Anzeige wird geladen …</p><p>Zurück öffnet das TV-Player-Menü.</p></section></main><script src="'.$base.'player/tizen/startup.js?v='.$version.'"></script><script id="tv-renderer" src="'.$base.'player/tizen/compat.js?v='.$version.'"></script></body></html>';
 }
 public static function pairingHeaders():array{return ['Access-Control-Allow-Origin'=>'*','Access-Control-Allow-Methods'=>'GET, POST, OPTIONS','Access-Control-Allow-Headers'=>'Content-Type, X-Pairing-Secret, X-Player-Key','Access-Control-Max-Age'=>'600'];}
}
