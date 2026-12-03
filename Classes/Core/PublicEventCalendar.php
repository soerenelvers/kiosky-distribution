<?php

declare(strict_types=1);

namespace Kiosky\Core;
require_once __DIR__.'/EventTypeCatalog.php';
require_once __DIR__.'/EventLifecycle.php';
require_once __DIR__.'/EventImageEdit.php';
require_once __DIR__.'/TicketLinks.php';

final class PublicEventCalendar
{
    public const DEFAULTS = [
        'view'=>'agenda','colorMode'=>'theme',
        'backgroundColor'=>'#f8fafc','surfaceColor'=>'#ffffff','textColor'=>'#0f172a','accentColor'=>'#1968d2','accentTextColor'=>'#ffffff','controlBackground'=>'#ffffff','controlTextColor'=>'#183153','controlBorderColor'=>'#ccd8e6',
        'showTime'=>true,'showLocation'=>true,'showCategory'=>true,'showOrganizer'=>true,'showDescription'=>true,'showStatus'=>true,'showTickets'=>true,'showRemainingTickets'=>true,'showDetails'=>true,
        'showSubtitle'=>true,'showAdmission'=>true,'showBreak'=>false,'showEndTime'=>true,'showImage'=>true,'showPublicNotes'=>true,'showBoxOffice'=>false,'showSetupTime'=>false,'showEventNumber'=>false,'allowViewSwitch'=>true,
        'title' => 'Veranstaltungskalender',
        'upcomingTitle' => 'Nächste Veranstaltungen',
        'upcomingCount' => 10,
        'showSearch' => true,
        'showUpcoming' => true,
    ];

    /** @param array<string,mixed> $input @return array<string,mixed> */
    public static function normalizeSettings(array $input): array
    {
        $settings = array_replace(self::DEFAULTS, $input);
        $result = [
            'title' => self::text($settings['title'] ?? '', 120) ?: self::DEFAULTS['title'],
            'upcomingTitle' => self::text($settings['upcomingTitle'] ?? '', 120) ?: self::DEFAULTS['upcomingTitle'],
            'upcomingCount' => max(1, min(50, (int)($settings['upcomingCount'] ?? self::DEFAULTS['upcomingCount']))),
            'showSearch' => filter_var($settings['showSearch'] ?? true, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) ?? true,
            'showUpcoming' => filter_var($settings['showUpcoming'] ?? true, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) ?? true,
        ];
        $result['view']=in_array($settings['view'],['agenda','month','categories','week','day'],true)?$settings['view']:'agenda';
        $result['colorMode']=in_array($settings['colorMode'],['theme','custom'],true)?$settings['colorMode']:'theme';
        foreach(['backgroundColor','surfaceColor','textColor','accentColor','accentTextColor','controlBackground','controlTextColor','controlBorderColor'] as $key)$result[$key]=is_string($settings[$key])&&preg_match('/^#[0-9a-f]{6}$/i',$settings[$key])?strtolower($settings[$key]):self::DEFAULTS[$key];
        foreach(['showTime','showLocation','showCategory','showOrganizer','showDescription','showStatus','showTickets','showRemainingTickets','showDetails','showSubtitle','showAdmission','showBreak','showEndTime','showImage','showPublicNotes','showBoxOffice','showSetupTime','showEventNumber','allowViewSwitch'] as $key)$result[$key]=filter_var($settings[$key],FILTER_VALIDATE_BOOL,FILTER_NULL_ON_FAILURE) ?? self::DEFAULTS[$key];
        foreach(['showAdmission'=>'showTime','showEndTime'=>'showTime','showSubtitle'=>'showDescription','showPublicNotes'=>'showDescription'] as $key=>$parent)if(!array_key_exists($key,$input))$result[$key]=$result[$parent];
        return $result;
    }

    /** @param array<string,mixed> $state @return list<array<string,mixed>> */
    public static function events(array $state, ?array $settings=null, ?callable $resolveImage=null): array
    {
        $events = [];$images=[];$assets=[];
        $defaults=$state['advertisingSettings']['eventTypeDefaultMedia'] ?? [];$defaults=is_array($defaults)?array_slice($defaults,0,100,true):[];
        $wanted=array_fill_keys(array_filter(array_values($defaults),'is_string'),true);
        foreach([...($state['mediaAssets'] ?? []),...($state['externalMediaAssets'] ?? [])] as $asset)if(is_array($asset)&&isset($wanted[(string)($asset['id'] ?? '')])&&($asset['type'] ?? '')==='image'&&empty($asset['deletedAt']))$assets[(string)$asset['id']]=$asset;
        // Public CMS output resolves only explicitly configured images, never a full media inventory.
        if ($resolveImage && ($settings['showImage'] ?? true)) foreach (array_keys($wanted) as $id) {
            $asset=$resolveImage((string)$id);
            if(is_array($asset)&&($asset['id'] ?? '')===$id&&($asset['type'] ?? '')==='image'&&empty($asset['deletedAt']))$assets[$id]=$asset;
            elseif(str_starts_with((string)$id,'wp:')||str_starts_with((string)$id,'fal:'))unset($assets[$id]);
        }
        foreach($defaults as $type=>$id){$asset=is_string($id)?($assets[$id] ?? null):null;if($asset&&($src=self::safeImageUrl($asset['src'] ?? null)))$images[self::imageType((string)$type)]=$src;}
        foreach (is_array($state['events'] ?? null) ? $state['events'] : [] as $event) {
            if (!is_array($event) || !empty($event['deletedAt']) || !empty($event['archivedAt']) || !EventTypeCatalog::visibility($state,(string)($event['eventType']??''),'calendar')) continue;
            $event=EventLifecycle::project($event);
            $status = strtolower((string)($event['status'] ?? ''));
            if (!EventLifecycle::visible($event)) continue;
            $status=EventLifecycle::status($status);
            $date = self::date($event);
            if ($date === null || self::text($event['title'] ?? '', 300) === '') continue;
            $ownImage=self::safeImageUrl($event['imageUrl'] ?? null);$image=$ownImage ?? ($images[self::imageType((string)($event['eventType'] ?? $event['type'] ?? ''))] ?? null);
            $start = self::dateTime($event['eventStart'] ?? null, $date);
            $end = self::dateTime($event['eventEnd'] ?? null, $date);
            $events[] = array_filter([
                'id' => self::text($event['id'] ?? '', 100),
                'title' => self::text($event['title'] ?? '', 300),
                'subtitle' => self::text($event['subtitle'] ?? '', 300),
                'description' => self::text($event['description'] ?? '', 5000),
                'publicNotes' => self::text($event['publicNotes'] ?? '', 2000),
                'organizer' => self::text($event['organizer'] ?? '', 300),
                'eventType' => self::text($event['eventType'] ?? $event['type'] ?? '', 200),
                'venue' => self::text($event['venue'] ?? '', 300),
                'room' => self::text($event['room'] ?? '', 300),
                'date' => $date,
                'start' => $start,
                'end' => $end,
                'admission' => self::dateTime($event['admissionStart'] ?? null, $date),
                'breakStart'=>self::dateTime($event['breakStart'] ?? null,$date),
                'breakEnd'=>self::dateTime($event['breakEnd'] ?? null,$date),
                'setup'=>self::dateTime($event['setupStart'] ?? null,$date),
                'boxOfficeAvailable'=>(bool)($event['boxOfficeAvailable'] ?? false),
                'boxOfficeOpenAt'=>self::dateTime($event['boxOfficeOpenAt'] ?? null,$date),
                'imageUrl'=>$image,'imageEdit'=>$ownImage?EventImageEdit::normalize($event['imageEdit'] ?? null):null,
                'externalNumber'=>self::text($event['externalNumber'] ?? '',100),
                'status' => $status ?: 'published',
                'rescheduledAt'=>self::dateTime($event['rescheduledAt'] ?? null,$date),
                'remainingTickets' => self::text($event['remainingTickets'] ?? '', 200),
                'ticketUrl' => self::safeUrl($event['ticketUrl'] ?? null),
                'ticketLinks' => !empty($event['ticketLinks'])?TicketLinks::links($event):null,
            ], static fn(mixed $value): bool => $value !== null && $value !== '');
        }
        usort($events, static fn(array $left, array $right): int => strcmp((string)($left['start'] ?? $left['date']), (string)($right['start'] ?? $right['date'])) ?: strcmp((string)$left['title'], (string)$right['title']));
        return self::projectEvents($events,self::normalizeSettings($settings ?? $state['publicCalendarSettings'] ?? []));
    }

    private static function projectEvents(array $events,array $settings): array
    {
        $fields=['showTime'=>['start'],'showEndTime'=>['end'],'showAdmission'=>['admission'],'showBreak'=>['breakStart','breakEnd'],'showSetupTime'=>['setup'],'showBoxOffice'=>['boxOfficeAvailable','boxOfficeOpenAt'],'showImage'=>['imageUrl','imageEdit'],'showSubtitle'=>['subtitle'],'showDescription'=>['description'],'showPublicNotes'=>['publicNotes'],'showEventNumber'=>['externalNumber'],'showLocation'=>['venue','room'],'showCategory'=>['eventType'],'showOrganizer'=>['organizer'],'showTickets'=>['ticketUrl','ticketLinks'],'showRemainingTickets'=>['remainingTickets'],'showStatus'=>['status']];
        foreach($events as &$event){
            if(($event['status'] ?? '')==='cancelled')unset($event['ticketUrl'],$event['ticketLinks']);
            foreach($fields as $key=>$names)if(!$settings[$key]&&!($key==='showStatus'&&in_array(($event['status'] ?? ''),['cancelled','postponed'],true)))foreach($names as $name)unset($event[$name]);
            if(!$settings['showTime'])unset($event['end']);
        }unset($event);
        return $events;
    }

    /** @param array<string,mixed> $state @param array<string,mixed> $overrides */
    public static function render(array $state, array $overrides = [], ?callable $resolveImage=null): string
    {
        foreach(['showAdmission'=>'showTime','showEndTime'=>'showTime','showSubtitle'=>'showDescription','showPublicNotes'=>'showDescription'] as $key=>$parent)if(array_key_exists($parent,$overrides)&&$overrides[$parent]===false&&!array_key_exists($key,$overrides))$overrides[$key]=false;
        $settings = self::normalizeSettings(array_replace(
            is_array($state['publicCalendarSettings'] ?? null) ? $state['publicCalendarSettings'] : [],
            array_filter($overrides, static fn(mixed $value): bool => $value !== null && $value !== '')
        ));
        $events=self::events($state,$settings,$resolveImage);
        $payload = json_encode(['events' => $events, 'settings' => $settings], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
        $id = 'kiosky-calendar-' . bin2hex(random_bytes(6));
        $search = $settings['showSearch'] ? '<label class="kiosky-calendar__search"><span>Kalender durchsuchen</span><input type="search" data-kiosky-search autocomplete="off" placeholder="Veranstaltung, Ort oder Stichwort"></label>' : '';
        $switch=$settings['allowViewSwitch']?'<label class="kiosky-calendar__view-switch"><span>Ansicht</span><select data-kiosky-view aria-label="Kalenderansicht">'.implode('',array_map(static fn(string $key,string $label):string=>'<option value="'.$key.'"'.($settings['view']===$key?' selected':'').'>'.$label.'</option>',array_keys(['agenda'=>'Agenda','month'=>'Monat','categories'=>'Kategorien','week'=>'Woche','day'=>'Tag']),array_values(['agenda'=>'Agenda','month'=>'Monat','categories'=>'Kategorien','week'=>'Woche','day'=>'Tag']))).'</select></label>':'';
        $aside = $settings['showUpcoming'] ? '<aside class="kiosky-calendar__upcoming" aria-labelledby="' . $id . '-upcoming"><h3 id="' . $id . '-upcoming">' . self::escape($settings['upcomingTitle']) . '</h3><div data-kiosky-upcoming></div></aside>' : '';
        $style='';if($settings['colorMode']==='custom')foreach(['accentColor'=>'accent','accentTextColor'=>'accent-text','controlBackground'=>'control-bg','controlTextColor'=>'control-text','controlBorderColor'=>'control-border'] as $key=>$variable)$style.='--kiosky-'.$variable.':'.$settings[$key].';';
        return '<section class="kiosky-event-calendar" id="' . $id . '" data-kiosky-event-calendar data-view="'.$settings['view'].'" data-color-mode="'.$settings['colorMode'].'" style="'.self::escape($style).'">'
            . '<header class="kiosky-calendar__header"><h2>' . self::escape($settings['title']) . '</h2>' . $switch . $search . '</header>'
            . '<div class="kiosky-calendar__layout"><div class="kiosky-calendar__main">'
            . '<nav class="kiosky-calendar__navigation" aria-label="Kalendernavigation">'
            . '<button type="button" data-kiosky-year="-1" aria-label="Ein Jahr zurück">− 1 Jahr</button><button type="button" data-kiosky-month="-1" aria-label="Einen Monat zurück">‹</button>'
            . '<strong data-kiosky-caption aria-live="polite"></strong>'
            . '<button type="button" data-kiosky-month="1" aria-label="Einen Monat weiter">›</button><button type="button" data-kiosky-year="1" aria-label="Ein Jahr weiter">+ 1 Jahr</button>'
            . '<button type="button" data-kiosky-today>Heute</button><label><span>Zu Datum springen</span><input type="date" data-kiosky-jump></label></nav>'
            . '<div class="kiosky-calendar__weekdays" aria-hidden="true"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>'
            . '<div class="kiosky-calendar__grid" data-kiosky-grid role="group" aria-label="Kalendertage"></div><div data-kiosky-categories class="kiosky-calendar__categories"></div><div data-kiosky-focus></div><div data-kiosky-week></div><div class="kiosky-calendar__results" data-kiosky-results aria-live="polite"></div><div data-kiosky-strip class="kiosky-calendar__strip"></div>'
            . '</div>' . $aside . '</div><dialog class="kiosky-calendar__dialog" data-kiosky-dialog><button type="button" data-kiosky-close aria-label="Veranstaltungsdetails schließen">Schließen</button><div data-kiosky-detail-body></div></dialog><script type="application/json" data-kiosky-data>' . $payload . '</script></section>';
    }

    /** @param array<string,mixed> $event */
    private static function date(array $event): ?string
    {
        $raw = trim((string)($event['date'] ?? ''));
        if (preg_match('/^(\d{4})-?(\d{2})-?(\d{2})$/', $raw, $match)) return $match[1] . '-' . $match[2] . '-' . $match[3];
        $start = trim((string)($event['eventStart'] ?? ''));
        if ($start !== '' && preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $start, $match)) return $match[1] . '-' . $match[2] . '-' . $match[3];
        return null;
    }

    private static function dateTime(mixed $value, string $date): ?string
    {
        $raw = trim((string)$value);
        if ($raw === '') return null;
        if (preg_match('/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/', $raw, $match)) $raw=$date . 'T' . $match[1] . ':' . $match[2] . ':' . ($match[3] ?? '00');
        try{return strtotime($raw)!==false?(new \DateTimeImmutable($raw,new \DateTimeZone('Europe/Berlin')))->format(DATE_ATOM):null;}catch(\Throwable){return null;}
    }

    private static function text(mixed $value, int $length): string
    {
        $text = trim(strip_tags((string)$value));
        return function_exists('mb_substr') ? mb_substr($text, 0, $length) : substr($text, 0, $length);
    }

    private static function imageType(string $value): string
    {
        if(class_exists(\Normalizer::class))$value=\Normalizer::normalize($value,\Normalizer::FORM_KC) ?: $value;
        $value=trim(preg_replace('/\s+/u',' ',$value) ?? $value);
        return function_exists('mb_strtolower')?mb_strtolower($value,'UTF-8'):strtr(strtolower($value),['Ä'=>'ä','Ö'=>'ö','Ü'=>'ü']);
    }

    private static function safeImageUrl(mixed $value): ?string
    {
        $url=trim((string)$value);if($url===''||preg_match('/[\x00-\x1f\\\\]/',$url))return null;
        if(preg_match('#^/(?!/)#',$url))return $url;
        return self::safeUrl($url);
    }

    private static function safeUrl(mixed $value): ?string
    {
        $url = trim((string)$value);
        if ($url === '' || filter_var($url, FILTER_VALIDATE_URL) === false) return null;
        return in_array(strtolower((string)parse_url($url, PHP_URL_SCHEME)), ['http', 'https'], true) ? $url : null;
    }

    private static function escape(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
