<?php
declare(strict_types=1);
namespace Kiosky\Core;
require_once __DIR__.'/EventLifecycle.php';
require_once __DIR__.'/DashboardQuickActions.php';
require_once __DIR__.'/ExternalSchedule.php';
require_once __DIR__.'/EventAutomation.php';

/** Small read-only overview, independent of media catalogues and slide documents. */
final class DashboardSummary
{
    private static function active(array $r):bool{return empty($r['deletedAt'])&&empty($r['archivedAt'])&&($r['status']??'')!=='archived';}
    private static function time(mixed $v):?float{if(!is_string($v)||trim($v)==='')return null;try{$d=new \DateTimeImmutable($v);return (float)((int)$d->format('U')*1000+(int)$d->format('v'));}catch(\Throwable){return null;}}
    private static function stamp(float $v):string{return (new \DateTimeImmutable('@'.sprintf('%.3F',$v/1000)))->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');}
    private static function wall(float $v,\DateTimeZone $zone):float{return (float)strtotime((new \DateTimeImmutable('@'.(int)floor($v/1000)))->setTimezone($zone)->format('Y-m-d\TH:i:s').'Z')*1000;}
    public static function boundaries(array $r,float $from,float $until):array
    {
        $start=self::time($r['startsAt']??null);$end=self::time($r['endsAt']??null);
        if(($r['status']??'')!=='published'||($r['active']??true)===false||!self::active($r)||$start===null||$end===null||$end<=$start)return [];
        $found=[];$add=static function(float $a,float $b)use(&$found,$from,$until):void{if($b<=$a)return;foreach([[$a,'start'],[$b,'end']] as [$at,$kind])if($at>=$from&&$at<$until)$found[$kind.':'.$at]=['at'=>$at,'kind'=>$kind];};
        if(($r['recurrence']??'once')==='once'){$add($start,$end);return array_values($found);}
        try{
            $zone=new \DateTimeZone($r['recurrenceTimezone']??'UTC');$a=self::wall($start,$zone);$duration=self::wall($end,$zone)-$a;if($duration<=0)return [];
            $day=86400000;$anchor=(int)floor($a/$day);$days=[];$lower=self::wall($from,$zone);$upper=self::wall($until,$zone);
            foreach([0,$duration] as $shift)for($n=(int)floor(($lower-$shift)/$day)-1;$n<=(int)floor(($upper-$shift)/$day)+1;$n++)$days[$n]=true;
            $interval=max(1,(int)($r['recurrenceInterval']??1));$weekdays=$r['recurrenceWeekdays']??[];if(!$weekdays)$weekdays=[(int)gmdate('w',(int)($a/1000))];
            foreach(array_keys($days) as $n){$elapsed=$n-$anchor;if($elapsed<0)continue;
                if(($r['recurrence']??'')==='weekly'?(!in_array((int)gmdate('w',(int)($n*$day/1000)),$weekdays,true)||((int)floor($elapsed/7)%$interval)):$elapsed%$interval)continue;
                try{$civil=$n*$day+fmod($a,$day);$s=self::time(ExternalSchedule::localTimestamp(gmdate('Y-m-d\TH:i:s',(int)($civil/1000)),$zone->getName()))+fmod($start,1000);$e=self::time(ExternalSchedule::localTimestamp(gmdate('Y-m-d\TH:i:s',(int)(($civil+$duration)/1000)),$zone->getName()))+fmod($end,1000);$add(max($s,$start,self::time($r['recurrenceStartsAt']??null)??$start),min($e,self::time($r['recurrenceEndsAt']??null)??INF));}catch(\Throwable){}
            }
        }catch(\Throwable){}
        return array_values($found);
    }
    public static function build(array $input,float $now,array $modules):array
    {
        $has=static fn(string $m):bool=>in_array($m,$modules,true);
        $locations=array_values(array_filter($input['locations']??[],[self::class,'active']));
        try{$zone=new \DateTimeZone($locations[0]['timezone']??'Europe/Berlin');}catch(\Throwable){$zone=new \DateTimeZone('Europe/Berlin');}
        $local=(new \DateTimeImmutable('@'.(int)floor($now/1000)))->setTimezone($zone);$today=$local->format('Y-m-d');$from=(float)$local->setTime(0,0)->format('U.u')*1000;$until=(float)$local->setTime(0,0)->modify('+1 day')->format('U.u')*1000;
        $eventCount=0;$candidates=[];$projectedEvents=$has('events')?array_map(static fn(array $e):array=>EventLifecycle::project($e,(int)floor($now/1000)),$input['events']??[]):[];
        foreach($projectedEvents as $event){$status=EventLifecycle::effective($event,(int)floor($now/1000));if(in_array($status,['draft','published','postponed','cancelled'],true)&&self::active($event))$eventCount++;
            if(!in_array($status,['published','postponed','cancelled'],true)||!self::active($event))continue;
            $at=self::time($event['eventStart']??null);$date=(string)($event['date']??'');if($at===null&&preg_match('/^\d{8}$/D',$date))try{$at=self::time(ExternalSchedule::localTimestamp(substr($date,0,4).'-'.substr($date,4,2).'-'.substr($date,6,2).'T00:00:00',$zone->getName()));}catch(\Throwable){}
            if($at===null)continue;$eventLocal=(new \DateTimeImmutable('@'.(int)floor($at/1000)))->setTimezone($zone);$end=self::time($event['eventEnd']??null)??(float)$eventLocal->setTime(0,0)->modify('+1 day')->format('U.u')*1000;if($end<=$now)continue;
            $card=['id'=>(string)$event['id'],'title'=>(string)(($event['title']??'')?:'Ohne Titel'),'subtitle'=>$event['subtitle']??'','room'=>($event['room']??'')?:($event['venue']??''),'status'=>$status,'date'=>$eventLocal->format('Y-m-d'),'startsAt'=>$event['eventStart']??null,'endsAt'=>$event['eventEnd']??null,'admissionStart'=>$event['admissionStart']??null,'rescheduledAt'=>self::time($event['rescheduledAt']??null)!==null?$event['rescheduledAt']:null];$candidates[]=['at'=>$at,'end'=>$end,'card'=>$card];
        }
        usort($candidates,static fn(array $a,array $b):int=>($a['at']<=>$b['at'])?:strcmp($a['card']['id'],$b['card']['id']));$current=null;$next=null;
        foreach($candidates as $e)if($e['at']<=$now&&$e['end']>$now)$current=$e;
        if(!$current)foreach($candidates as $e)if($e['at']>=$from&&$e['at']<$until){$current=$e;break;}
        foreach($candidates as $e)if(($e['card']['id']??null)!==($current['card']['id']??null)&&$e['at']>=$now){$next=$e;break;}
        $displays=$has('displays')?array_values(array_filter($input['displays']??[],[self::class,'active'])):[];
        $online=static fn(array $d):bool=>!empty($d['online'])&&self::time($d['lastSeenAt']??null)!==null&&abs($now-self::time($d['lastSeenAt']))<=60000;
        $count=static function(string $orientation)use($displays,$online):array{$rows=array_values(array_filter($displays,static fn(array $d):bool=>($d['orientation']??'')===$orientation));return ['total'=>count($rows),'online'=>count(array_filter($rows,$online))];};
        $channels=$has('channels')?array_values(array_filter($input['channels']??[],[self::class,'active'])):[];
        $names=static function(array $rows):array{$out=[];foreach($rows as $r)if(self::active($r))$out[$r['id']]=(string)(($r['name']??'')?:$r['id']);return $out;};
        $content=['channel'=>$names($channels),'slide'=>$names($input['slides']??[])];$targets=['display'=>$names($displays),'group'=>$names($input['groups']??[]),'matrix'=>$names($input['matrices']??[])];$changes=[];
        $flows=$has('events')&&$has('operations')&&$has('schedule')&&$has('channels')&&$has('displays')?EventAutomation::plans($input['eventAutomation']??[],$projectedEvents)['schedules']:[];
        if($has('schedule')&&$has('displays')&&$has('channels'))foreach([...($input['schedules']??[]),...$flows] as $r){$type=$r['contentType']??(!empty($r['slideId'])?'slide':'channel');$id=$r['contentId']??$r[$type.'Id']??'';$target=$targets[$r['targetType']??''][$r['targetId']??'']??null;if(!$target)continue;
            foreach(self::boundaries($r,$from,$until) as $b)$changes[]=['id'=>$r['id'].':'.$b['kind'].':'.(int)$b['at'],'at'=>self::stamp($b['at']),'kind'=>$b['kind'],'contentType'=>$type,'contentName'=>$content[$type][$id]??$r['contentName']??'Nicht mehr verfügbar','targetType'=>$r['targetType'],'targetName'=>$target,'ruleName'=>$r['ruleName']??''];
        }
        usort($changes,static fn(array $a,array $b):int=>strcmp($a['at'],$b['at'])?:strcmp($a['kind'],$b['kind'])?:strcmp($a['id'],$b['id']));$future=array_values(array_filter($changes,static fn(array $r):bool=>self::time($r['at'])>$now));
        $warnings=[];if($has('operations')&&$has('displays'))foreach($locations as $l)if(!empty($l['warningAreaCode']))$warnings[]=['id'=>$l['id'],'name'=>$l['name'],'warningAreaCode'=>$l['warningAreaCode'],'dwdEnabled'=>($input['dwd'][$l['id']]['enabled']??true)!==false];
        return ['quickActions'=>DashboardQuickActions::snapshot($input['dashboardQuickActions']??null),'serverTime'=>self::stamp($now),'timezone'=>$zone->getName(),'today'=>$today,'events'=>['total'=>$eventCount,'current'=>$current['card']??null,'next'=>$next['card']??null],'displays'=>['total'=>count($displays),'online'=>count(array_filter($displays,$online)),'landscape'=>$count('landscape'),'portrait'=>$count('portrait')],'channels'=>['published'=>count(array_filter($channels,static fn(array $c):bool=>($c['status']??'')==='published'))],'changes'=>['total'=>count($changes),'remaining'=>count($future),'next'=>$future[0]??null,'items'=>array_slice($changes,0,200),'truncated'=>count($changes)>200],'warningLocations'=>$warnings];
    }
}
