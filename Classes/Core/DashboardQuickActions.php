<?php
declare(strict_types=1);
namespace Kiosky\Core;
final class DashboardQuickActions
{
    public const ACTIONS=['slide.create','slide.blank','slide.url','slide.bulk','channel.create','display.create','display.control','group.manage','matrix.create','event.create','event.templates','preset.create','preset.run','warning.prepare','warning.template','preset.timer','schedule.create','templates.manage','archive.open','customer.manage','view.events','view.channels','view.displays','view.schedule','view.operations','view.advertising','view.menus','view.media','view.integrations','view.settings','view.users','view.updates','view.features'];
    public const DEFAULTS=[['id'=>'slide','action'=>'slide.create','label'=>'Slide erstellen','description'=>'Inhalt und Gestaltung wählen'],['id'=>'channel','action'=>'channel.create','label'=>'Kanal erstellen','description'=>'Slides zusammenstellen'],['id'=>'displays','action'=>'display.control','label'=>'Displays steuern','description'=>'Aktuelle Ausspielung verwalten'],['id'=>'presets','action'=>'view.operations','label'=>'Presets & Warnungen','description'=>'Ausspielungen vorbereiten und steuern'],['id'=>'events','action'=>'view.events','label'=>'Veranstaltungen','description'=>'Programmverwaltung öffnen']];
    private static function text(mixed $v,int $max,bool $empty=false):string{
        if(!is_string($v))throw new \RuntimeException('Bitte gültige Texte eingeben.',422);
        $s=preg_replace('/^[\s\x{FEFF}]+|[\s\x{FEFF}]+$/u','',$v);
        if($s===null||(!$empty&&$s==='')||preg_match_all('/./us',$s)>$max||preg_match('/[\x00-\x1f\x7f]/',$s))throw new \RuntimeException('Bitte gültige Texte ohne Steuerzeichen eingeben.',422);return $s;
    }
    public static function validate(mixed $items):array{
        if(!is_array($items)||!array_is_list($items)||count($items)>24)throw new \RuntimeException('Bitte höchstens 24 Schnellaktionen anlegen.',422);
        $out=[];$seen=[];foreach($items as $r){
            if(!is_array($r)||array_diff(array_keys($r),['id','action','label','description','presetId']))throw new \RuntimeException('Ungültige Schnellaktion.',422);
            $id=self::text($r['id']??null,80);$action=self::text($r['action']??null,80);
            if(!preg_match('/^[a-zA-Z0-9_-]+$/D',$id)||isset($seen[$id])||!in_array($action,self::ACTIONS,true))throw new \RuntimeException('Ungültige oder doppelte Schnellaktion.',422);$seen[$id]=true;
            $item=['id'=>$id,'action'=>$action,'label'=>self::text($r['label']??null,80),'description'=>self::text($r['description']??'',140,true)];
            if($action==='preset.run'){$preset=self::text($r['presetId']??null,120);if(!preg_match('/^[a-zA-Z0-9:_-]+$/D',$preset))throw new \RuntimeException('Bitte ein gültiges Preset wählen.',422);$item['presetId']=$preset;}elseif(array_key_exists('presetId',$r))throw new \RuntimeException('Diese Aktion benötigt kein Preset.',422);
            $out[]=$item;
        }return $out;
    }
    public static function snapshot(mixed $value):array{
        if($value===null)return ['revision'=>'initial','items'=>self::DEFAULTS];
        try{if(!is_array($value)||!is_string($value['revision']??null)||!preg_match('/^[a-zA-Z0-9_-]{1,80}$/D',$value['revision']))throw new \RuntimeException();return ['revision'=>$value['revision'],'items'=>self::validate($value['items']??null)];}catch(\Throwable){throw new \RuntimeException('Die gespeicherten Schnellaktionen sind ungültig.',503);}
    }
    public static function save(mixed $current,array $body,string $revision):array{
        if(array_diff(array_keys($body),['items','expectedRevision']))throw new \RuntimeException('Unbekanntes Einstellungsfeld.',422);
        $items=self::validate($body['items']??null);$old=self::snapshot($current);
        if(($body['expectedRevision']??null)!==$old['revision'])throw new \RuntimeException('Schnellaktionen wurden inzwischen geändert. Bitte neu laden.',409);
        return ['revision'=>$revision,'items'=>$items];
    }
}
