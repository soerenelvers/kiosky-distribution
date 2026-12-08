<?php
declare(strict_types=1);
namespace Kiosky\Core;
final class WarningPresentation
{
 private static function timestamp(mixed $value):?int{
  if(!is_string($value)||trim($value)==='')return null;
  try{$milliseconds=round((float)(new \DateTimeImmutable($value))->format('U.u')*1000);return abs($milliseconds)<=8640000000000000?(int)$milliseconds:null;}catch(\Throwable){return null;}
 }
 public static function externalIds(array $input):array{
  $values=$input['externalIds']??(isset($input['externalId'])?[$input['externalId']]:null);
  if(isset($input['externalIds'],$input['externalId'])||!is_array($values)||!$values||count($values)>20||array_filter($values,static fn($value)=>!is_string($value)||$value===''||strlen($value)>1000))throw new \RuntimeException('Bitte eine bis zwanzig gültige DWD-Warnungen auswählen.',422);
  return array_values(array_unique($values));
 }
 public static function activation(array $input,array $knownTargets,string $revision):array{
  if(array_diff(array_keys($input),['externalId','externalIds','replaceGroupId','targets','presentation','totalDurationMinutes','maxPresentations']))throw new \RuntimeException('Amtliche Warnungsdaten können nicht verändert werden.',422);
  if(isset($input['replaceGroupId'])&&(!is_string($input['replaceGroupId'])||!preg_match('/^[a-f0-9-]{36}$/iD',$input['replaceGroupId'])))throw new \RuntimeException('Die gemeinsame Ausspielung ist ungültig.',422);
  $values=$input['targets']??null;
  if(!is_array($values)||!$values||count($values)>500||array_filter($values,static fn($value)=>!is_string($value)||!in_array($value,$knownTargets,true)))throw new \RuntimeException('Bitte gültige Displays, Gruppen oder Standorte auswählen.',422);
  if(empty($input['presentation']))throw new \RuntimeException('Bitte eine Anzeigeregel auswählen.',422);
  $rule=self::settings($input['presentation'],true);
  return array_replace(['targets'=>array_values(array_unique($values)),'presentation'=>$rule,'revision'=>$revision],self::limits($input,$rule));
 }
 public static function limits(array $input,array $rule):array{
  $result=[];
  if(array_key_exists('totalDurationMinutes',$input)){$total=$input['totalDurationMinutes'];if(!is_int($total)||$total<1||$total>10080)throw new \RuntimeException('Die Gesamtlaufzeit muss 1 bis 10080 Minuten betragen.',422);$result['totalDurationMinutes']=$total;$result['playbackEndsAt']=gmdate('Y-m-d\TH:i:s\Z',QualityClock::now()+$total*60);}
  if(array_key_exists('maxPresentations',$input)){$max=$input['maxPresentations'];if(!is_int($max)||$max<1||$max>1000||$rule['mode']!=='interval')throw new \RuntimeException('Eine Begrenzung auf 1 bis 1000 Einblendungen ist nur bei Wiederholung möglich.',422);$result['maxPresentations']=$max;}
  return $result;
 }
 public static function grouped(array $candidates):array{
  $groups=[];foreach($candidates as $warning){$id=$warning['document']['dwdActivation']['groupId']??null;if(($warning['source']??'')==='dwd'&&is_string($id))$groups[$id][]=$warning;}
  $result=[];$seen=[];foreach($candidates as $warning){$id=$warning['document']['dwdActivation']['groupId']??null;if(($warning['source']??'')!=='dwd'||!is_string($id)){$result[]=$warning;continue;}if(isset($seen[$id]))continue;$seen[$id]=true;$members=$groups[$id];usort($members,static fn($a,$b)=>(int)($b['severity']??0)<=>(int)($a['severity']??0)?:strcmp((string)($a['externalId']??$a['id']),(string)($b['externalId']??$b['id'])));$warning['id']='dwd-group:'.$id;$warning['title']=count($members).' DWD-Warnungen';$warning['warnings']=array_map(static fn($item)=>array_intersect_key($item,array_flip(['id','externalId','title','severity','description','instructions','areaName','startsAt','endsAt'])),$members);$ends=array_filter(array_column($members,'endsAt'),'is_string');if($ends)$warning['endsAt']=max($ends);$result[]=$warning;}
  return $result;
 }
 public static function settings(mixed $value,bool $strict=false):array{
  if($strict&&$value!==null&&!is_array($value))throw new \RuntimeException('Ungültige DWD-Anzeigeregel.',422);
  $input=is_array($value)?$value:[];$layout=$input['layout']??null;if(array_key_exists('layout',$input)&&!in_array($layout,['fullscreen','bottom-left','bottom-right','lower-band'],true)&&$strict)throw new \RuntimeException('Ungültige Darstellung der DWD-Warnung.',422);$mode=$input['mode'] ?? 'continuous';$duration=$input['durationSeconds'] ?? 30;$interval=$input['intervalMinutes'] ?? 10;
  if(!in_array($mode,['continuous','once','interval'],true)||!is_int($duration)||$duration<1||$duration>86400||!is_int($interval)||$interval<1||$interval>10080||$mode==='interval'&&$duration>$interval*60){if($strict)throw new \RuntimeException('Bitte eine Anzeigedauer von 00:01 bis 1440:00 und ein passendes Wiederholungsintervall wählen.',422);return ['mode'=>'continuous','durationSeconds'=>30,'intervalMinutes'=>10];}
  return array_replace(['mode'=>$mode,'durationSeconds'=>$duration,'intervalMinutes'=>$interval],in_array($layout,['fullscreen','bottom-left','bottom-right','lower-band'],true)?['layout'=>$layout]:[]);
 }
 public static function sameWindow(mixed $stored,array $rule,mixed $revision):bool{
  if(!is_string($stored))return false;
  try{$value=json_decode($stored,true,512,JSON_THROW_ON_ERROR);if(!is_array($value)||!array_is_list($value)||count($value)!==2||$value[1]!==($revision?:'legacy'))return false;$prior=self::settings($value[0],true);return $prior['mode']===$rule['mode']&&$prior['durationSeconds']===$rule['durationSeconds']&&$prior['intervalMinutes']===$rule['intervalMinutes'];}catch(\Throwable){return false;}
 }
 public static function select(array $candidates,array $ledger,int $nowMs,bool $preview=false):array{
  $changed=false;$nextChangeAtMs=null;$boundary=static function(int $at)use(&$nextChangeAtMs,$nowMs):void{if($at>$nowMs&&($nextChangeAtMs===null||$at<$nextChangeAtMs))$nextChangeAtMs=$at;};
  foreach(self::grouped($candidates) as $warning){
   $limit=($warning['source']??'')==='dwd'?self::timestamp($warning['document']['dwdActivation']['playbackEndsAt']??null):null;
   if($limit!==null){if($nowMs>=$limit)continue;$boundary($limit);}
   $rule=self::settings(($warning['source'] ?? '')==='dwd'?($warning['dwdPresentation'] ?? null):null);
   foreach($warning['warnings']??[] as $member){$at=self::timestamp($member['endsAt']??null);if($at!==null)$boundary($at);}
   if($rule['mode']==='continuous'){if(($warning['source']??'')==='dwd'){$at=self::timestamp($warning['endsAt']??null);if($at!==null)$boundary($at);$until=min($at??PHP_INT_MAX,$limit??PHP_INT_MAX);$warning['presentationEndsAt']=$limit===null?($warning['endsAt']??null):($until===PHP_INT_MAX?null:gmdate('Y-m-d\TH:i:s',intdiv($until,1000)).sprintf('.%03dZ',$until%1000));}return ['warning'=>$warning,'ledger'=>$ledger,'changed'=>$changed,'nextChangeAtMs'=>$nextChangeAtMs];}
   $id=(string)$warning['id'];$key=json_encode([$rule,(string)($warning['dwdPresentationRevision'] ?? 'legacy')],JSON_UNESCAPED_SLASHES);$stored=$ledger[$id] ?? null;$members=isset($warning['warnings'])?array_map(static fn($item)=>(string)$item['id'],$warning['warnings']):null;
   $prior=is_array($stored)&&self::sameWindow($stored['key']??null,$rule,$warning['dwdPresentationRevision']??'legacy')&&is_array($stored['memberIds']??null)?$stored['memberIds']:[];$unseen=$members!==null&&(bool)array_diff($members,$prior);
   $same=is_array($stored)&&self::sameWindow($stored['key']??null,$rule,$warning['dwdPresentationRevision']??'legacy');$count=$same?(int)($stored['shownCount']??0):0;$max=$warning['document']['dwdActivation']['maxPresentations']??null;
   $reset=!is_array($stored)||!$same||!is_int($stored['startedAtMs']??null)||($unseen&&!(is_int($max)&&$count>=$max));$start=$reset?$nowMs:$stored['startedAtMs'];$last=$reset?-1:($stored['lastCycle']??-1);
   if(is_int($max)&&$count>=$max&&($reset||$last<0))continue;
   if($reset&&!$preview){$ledger[$id]=['key'=>$key,'startedAtMs'=>$start];if($members!==null)$ledger[$id]['memberIds']=array_values(array_unique([...$prior,...$members]));if(is_int($max)){$ledger[$id]['shownCount']=$count;$ledger[$id]['lastCycle']=-1;}$changed=true;}
   $duration=$rule['durationSeconds']*1000;$age=max(0,$nowMs-$start);$period=$rule['intervalMinutes']*60000;$cycle=$rule['mode']==='interval'?intdiv($age,$period):0;$phase=$rule['mode']==='interval'?$age%$period:$age;
   if($phase<$duration){if(is_int($max)&&$last!==$cycle){if($count>=$max)continue;if(!$preview){$ledger[$id]['shownCount']=$count+1;$ledger[$id]['lastCycle']=$cycle;$changed=true;}}$expires=self::timestamp($warning['endsAt']??null);$until=min($start+$cycle*$period+$duration,$expires??PHP_INT_MAX,$limit??PHP_INT_MAX);$boundary($until);$warning['presentationEndsAt']=gmdate('Y-m-d\TH:i:s',intdiv($until,1000)).sprintf('.%03dZ',$until%1000);return ['warning'=>$warning,'ledger'=>$ledger,'changed'=>$changed,'nextChangeAtMs'=>$nextChangeAtMs];}
   if($rule['mode']==='interval'&&!(is_int($max)&&$count>=$max))$boundary($start+($cycle+1)*$period);
  }
  return ['warning'=>null,'ledger'=>$ledger,'changed'=>$changed,'nextChangeAtMs'=>$nextChangeAtMs];
 }
 public static function status(array $candidates,array $ledger,int $nowMs):array{
  $selected=self::select($candidates,$ledger,$nowMs,true)['warning'];$result=[];
  foreach(self::grouped($candidates) as $w){
   $rule=self::settings(($w['source']??'')==='dwd'?($w['dwdPresentation']??null):null);$activation=$w['document']['dwdActivation']??[];
   $limits=array_values(array_filter([self::timestamp($w['endsAt']??null),self::timestamp($activation['playbackEndsAt']??null)],static fn($v)=>$v!==null));$total=$limits?min($limits):null;
   $raw=$ledger[$w['id']]??null;$same=$raw&&self::sameWindow($raw['key']??null,$rule,$w['dwdPresentationRevision']??'legacy');
   $max=is_int($activation['maxPresentations']??null)?$activation['maxPresentations']:null;$count=$same?($raw['shownCount']??0):0;
   $unseen=isset($w['warnings'])&&(bool)array_diff(array_column($w['warnings'],'id'),$raw['memberIds']??[]);
   $stored=$same&&is_int($raw['startedAtMs']??null)&&!($unseen&&!($max!==null&&$count>=$max))?$raw:null;
   $status='active';$ends=$total;$next=null;
   if($total!==null&&$total<=$nowMs)$status='finished';
   elseif($rule['mode']!=='continuous'){
    if(!$stored)$status=$max!==null&&$count>=$max?'finished':'waiting';
    else{
     $age=max(0,$nowMs-$stored['startedAtMs']);$period=$rule['intervalMinutes']*60000;$cycle=$rule['mode']==='interval'?intdiv($age,$period):0;$phase=$rule['mode']==='interval'?$age%$period:$age;
     if($max!==null&&$count>=$max&&(($stored['lastCycle']??-1)!==$cycle||$phase>=$rule['durationSeconds']*1000))$status='finished';
     elseif($phase<$rule['durationSeconds']*1000)$ends=min($stored['startedAtMs']+$cycle*$period+$rule['durationSeconds']*1000,$total??PHP_INT_MAX);
     elseif($rule['mode']==='once')$status='finished';
     else{$next=$stored['startedAtMs']+($cycle+1)*$period;$status=$total!==null&&$next>=$total?'finished':'paused';if($status==='finished')$next=null;}
    }
   }
   if($status==='active'&&($selected['id']??null)!==$w['id'])$status='suppressed';
   $result[]=['id'=>(string)$w['id'],'title'=>(string)($w['title']??'Warnmeldung'),'titles'=>array_values(array_map(static fn($m)=>(string)($m['title']??''),$w['warnings']??[])),'kind'=>str_starts_with((string)($w['source']??''),'preset:')||($w['source']??'')==='external_preset'?'preset':'warning','status'=>$status,'mode'=>$rule['mode'],'layout'=>$rule['layout']??'fullscreen','endsAtMs'=>$ends,'nextStartAtMs'=>$next,'totalEndsAtMs'=>$total,'shownCount'=>$count,'maxPresentations'=>$max];
  }
  return $result;
 }
}
