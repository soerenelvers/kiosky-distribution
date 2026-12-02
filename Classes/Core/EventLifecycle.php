<?php
declare(strict_types=1);
namespace Kiosky\Core;
require_once __DIR__.'/QualityClock.php';
final class EventLifecycle
{
    public static function status(mixed $value):string
    {
        $status=strtolower((string)($value ?: 'draft'));
        $status=['review'=>'draft','ready'=>'published','sold_out'=>'published','ended'=>'archived','deleted'=>'removed'][$status] ?? $status;
        if(!in_array($status,['draft','published','cancelled','postponed','archived','removed'],true))throw new \RuntimeException('Der Veranstaltungsstatus ist ungültig.',422);
        return $status;
    }
    public static function reschedule(array $event,?int $now=null):array
    {
        if(($event['status'] ?? '')!=='postponed')return $event;
        $value=$event['rescheduledAt'] ?? null;
        if(!is_string($value)||!preg_match('/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/',$value))throw new \RuntimeException('Bitte einen gültigen neuen Termin unter „Verlegt auf“ angeben.',422);
        try{$next=new \DateTimeImmutable($value);if($next->format('Y-m-d')!==substr($value,0,10))throw new \Exception();}catch(\Throwable){throw new \RuntimeException('Bitte einen gültigen neuen Termin unter „Verlegt auf“ angeben.',422);}
        $event['rescheduledAt']=$next->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');
        // Pre-3.60 records already at the target retain their existing timing.
        if(!self::ended($event,$now)||(!empty($event['eventStart'])&&strtotime($event['eventStart'])!==false&&(float)(new \DateTimeImmutable($event['eventStart']))->format('U.u')===(float)$next->format('U.u')))return $event;
        $event['status']='published';
        $previous=!empty($event['eventStart'])?strtotime($event['eventStart']):false;
        if($previous===false&&preg_match('/^\d{8}$/',(string)($event['date'] ?? '')))try{$d=$event['date'];$previous=(new \DateTimeImmutable(substr($d,0,4).'-'.substr($d,4,2).'-'.substr($d,6,2).'T00:00:00',new \DateTimeZone('Europe/Berlin')))->getTimestamp();}catch(\Throwable){}
        if($previous!==false){$before=!empty($event['eventStart'])?(float)(new \DateTimeImmutable($event['eventStart']))->format('U.u'):$previous;$delta=(float)$next->format('U.u')-$before;foreach(['setupStart','admissionStart','breakStart','breakEnd','eventEnd','boxOfficeOpenAt'] as $field){if(!empty($event[$field])&&strtotime($event[$field])!==false){$time=(float)(new \DateTimeImmutable($event[$field]))->format('U.u');$event[$field]=(new \DateTimeImmutable('@'.sprintf('%.3F',$time+$delta)))->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');}}}
        $event['date']=$next->setTimezone(new \DateTimeZone('Europe/Berlin'))->format('Ymd');
        $event['eventStart']=$event['rescheduledAt']=$next->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');
        return $event;
    }
    /** Resolve lazy public output too; malformed historical records never break reads. */
    public static function project(array $event,?int $now=null):array
    {
        if(($event['status'] ?? '')!=='postponed'||!empty($event['archivedAt'])||!empty($event['deletedAt']))return $event;
        try{return self::reschedule($event,$now);}catch(\Throwable){return $event;}
    }
    public static function ended(array $event,?int $now=null):bool
    {
        $now??=QualityClock::now();$zone=new \DateTimeZone('Europe/Berlin');$end=trim((string)($event['eventEnd'] ?? ''));
        if($end!=='' && preg_match('/^\d{4}-\d\d-\d\dT/',$end))try{if((new \DateTimeImmutable($end,$zone))->getTimestamp()<=$now)return true;else return false;}catch(\Throwable){}
        $date=preg_replace('/\D/','',(string)($event['date'] ?? $event['eventStart'] ?? ''));$date=substr($date,0,8);
        $day=\DateTimeImmutable::createFromFormat('!Ymd',$date,$zone);if(!$day||$day->format('Ymd')!==$date)return false;
        return $date<(new \DateTimeImmutable('@'.$now))->setTimezone($zone)->format('Ymd');
    }
    public static function effective(array $event,?int $now=null):string
    {
        $event=self::project($event,$now);
        $status='draft';try{$status=self::status($event['status'] ?? 'draft');}catch(\RuntimeException){}if(!empty($event['deletedAt'])||$status==='removed')return 'removed';
        return !empty($event['archivedAt'])||$status==='archived'||self::ended($event,$now)?'archived':$status;
    }
    public static function visible(array $event,?int $now=null):bool{return in_array(self::effective($event,$now),['published','cancelled','postponed'],true);}
    public static function tombstone(array $event,string $now):array
    {
        return array_replace(array_intersect_key($event,array_flip(['id','title','date','eventStart','externalNumber','sourceId','externalId','externalObjectType','createdAt'])),['status'=>'removed','deletedAt'=>$event['deletedAt'] ?? $now,'updatedAt'=>($event['status'] ?? '')==='removed'?($event['updatedAt'] ?? $now):$now,'readOnly'=>true]);
    }
    public static function synchronize(array &$state):bool
    {
        $changed=false;$now=gmdate('Y-m-d\TH:i:s\Z');$removed=[];
        foreach($state['events'] as &$event){$old=$event;$event=self::project($event);$status=self::effective($event);if($event!==$old)$event['updatedAt']=$now;
            if(($event['status'] ?? '')==='sold_out'&&empty($event['remainingTickets']))$event['remainingTickets']='Ausverkauft';
            if($status==='removed'){$event=self::tombstone($event,$now);$removed[$event['id']]=true;}
            else {if(($event['status'] ?? '')!==$status){$event['autoArchivedFrom']=self::status($event['status']??'draft');$event['autoArchived']=$status==='archived'&&empty($event['archivedAt']);$event['status']=$status;$event['updatedAt']=$now;}if($status==='archived')$event['archivedAt']??=$now;}
            if($event!==$old)$changed=true;
        }unset($event);
        if($removed){foreach(['eventSchedules','easyjobScheduleImportLogs'] as $key)if(isset($state[$key])){$rows=array_values(array_filter($state[$key],static fn(array $r):bool=>!isset($removed[$r['eventId'] ?? ''])));if($rows!==$state[$key]){$state[$key]=$rows;$changed=true;}}
            foreach($state['slides'] as &$slide)if(isset($removed[$slide['eventId'] ?? ''])){unset($slide['eventId']);$changed=true;}unset($slide);
            foreach($state['channels'] as &$channel)if(isset($removed[$channel['eventId'] ?? ''])){unset($channel['eventId']);$changed=true;}unset($channel);
            if(isset($state['trash'])){$rows=array_values(array_filter($state['trash'],static fn(array $r):bool=>($r['type'] ?? '')!=='event'||!isset($removed[$r['id'] ?? ''])));if($rows!==$state['trash']){$state['trash']=$rows;$changed=true;}}
        }
        return $changed;
    }
}
