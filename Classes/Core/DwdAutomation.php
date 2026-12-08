<?php
declare(strict_types=1);
namespace Kiosky\Core;

/** Machine input never accepts provider URLs, official text or official expiry. */
final class DwdAutomation
{
    public static function input(array $input):array
    {
        if(array_diff(array_keys($input),['locationId','targets','presentation','totalDurationMinutes','minSeverity','maxPresentations','selection','endMode']))throw new \RuntimeException('Unbekannter DWD-Parameter.',422);
        $end=$input['endMode']??null;
        if(array_key_exists('endMode',$input)&&!in_array($end,['warning','count','minutes','both'],true))throw new \RuntimeException('Ungültige Abschlussregel.',422);
        if(in_array($end,['warning','count'],true)&&array_key_exists('totalDurationMinutes',$input)||in_array($end,['warning','minutes'],true)&&array_key_exists('maxPresentations',$input)||in_array($end,['count','both'],true)&&!array_key_exists('maxPresentations',$input))throw new \RuntimeException('Anzahl und Gesamtlaufzeit passen nicht zur gewählten Abschlussregel.',422);
        $location=$input['locationId']??null;$total=in_array($end,['warning','count'],true)?null:($input['totalDurationMinutes']??60);$minimum=$input['minSeverity']??1;
        if(!is_string($location)||trim($location)===''||strlen($location)>100)throw new \RuntimeException('Bitte einen Standort wählen.',422);
        if($total!==null&&(!is_int($total)||$total<1||$total>10080))throw new \RuntimeException('totalDurationMinutes muss zwischen 1 und 10080 Minuten liegen.',422);
        if(!is_int($minimum)||$minimum<1||$minimum>4)throw new \RuntimeException('minSeverity muss zwischen 1 und 4 liegen.',422);
        $targets=$input['targets']??[['type'=>'location','id'=>$location]];
        if(!is_array($targets)||!array_is_list($targets)||!$targets||count($targets)>500)throw new \RuntimeException('Bitte gültige Ziele wählen.',422);
        $keys=[];
        foreach($targets as $target){
            if(!is_array($target)||array_diff(array_keys($target),['type','id'])||!in_array($target['type']??null,['display','group','matrix','location','global'],true)||!is_string($target['id']??null)||$target['id']===''||strlen($target['id'])>100||$target['type']==='global'&&$target['id']!=='global')throw new \RuntimeException('Ungültiges Ziel.',422);
            $keys[]=$target['type']==='global'?'global':$target['type'].':'.$target['id'];
        }
        if(array_key_exists('presentation',$input)&&(!is_array($input['presentation'])||array_diff(array_keys($input['presentation']),['mode','durationSeconds','intervalMinutes','layout'])))throw new \RuntimeException('Ungültige DWD-Anzeigeregel.',422);
        $rule=array_replace(['mode'=>'once','durationSeconds'=>30,'intervalMinutes'=>10],$input['presentation']??[]);
        $limits=array_replace($input,$total!==null?['totalDurationMinutes'=>$total]:[]);$presentation=WarningPresentation::settings($rule,true);WarningPresentation::limits($limits,$presentation);
        $selection=$input['selection']??'highest';if(!in_array($selection,['highest','all'],true))throw new \RuntimeException('selection muss highest oder all sein.',422);
        return array_replace(['locationId'=>$location,'targets'=>array_values(array_unique($keys)),'presentation'=>$presentation,'minSeverity'=>$minimum,'selection'=>$selection],$total!==null?['totalDurationMinutes'=>$total]:[],isset($input['maxPresentations'])?['maxPresentations'=>$input['maxPresentations']]:[]);
    }

    public static function highest(array $warnings,int $now,int $minimum=1):?array
    {
        return self::current($warnings,$now,$minimum)[0]??null;
    }
    public static function current(array $warnings,int $now,int $minimum=1):array
    {
        $eligible=array_values(array_filter($warnings,static fn($w)=>($w['severity']??0)>=$minimum&&strtotime((string)($w['startsAt']??''))!==false&&strtotime($w['startsAt'])<=$now&&strtotime((string)($w['endsAt']??''))>$now));
        usort($eligible,static fn($a,$b)=>$b['severity']<=>$a['severity']?:strtotime($a['startsAt'])<=>strtotime($b['startsAt'])?:strcmp((string)$a['externalId'],(string)$b['externalId']));
        return $eligible;
    }
}
