(() => {
const kioskyRuntime = Object.freeze({
  platform: 'standalone',
  apiBaseUrl: '',
  apiEndpoint: '',
  externalApiBaseUrl: '',
  assetBaseUrl: '',
  playerBaseUrl: '',
  requestHeaders: {},
  ...(window.KioskyRuntime || {})
});
const runtimeUrl = (base, path) => {
  if (!base) return path;
  return `${String(base).replace(/\/+$/, '')}/${String(path).replace(/^\/+/, '')}`;
};
const apiUrl = path => {
  if (!kioskyRuntime.apiEndpoint) return runtimeUrl(kioskyRuntime.apiBaseUrl, path);
  const endpoint = new URL(kioskyRuntime.apiEndpoint, window.location.href);
  const requested = new URL(path, window.location.origin);
  endpoint.searchParams.set('path', requested.pathname);
  requested.searchParams.forEach((value, key) => endpoint.searchParams.append(key, value));
  return endpoint.toString();
};
const assetUrl = path => runtimeUrl(kioskyRuntime.assetBaseUrl, path);
globalThis.KioskyFonts?.configure({fetchFile:id=>apiRequest('/api/fonts/'+id),afterLoad:()=>scheduleAutomaticTextFit(document),onError:message=>showToast(message),offline:false});
const appAssetVersion=new URL(document.currentScript?.src||window.location.href).searchParams.get('v')||'';

function qrElementPayload(element = {},event=null) {
  if(element.qrKind==='event-ticket')return eventTicketQrUrl(event);
  const escapeWifi = value => String(value || '').replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll(':', '\\:').replaceAll('"', '\\"');
  if (element.qrKind === 'wifi') {
    const encryption = element.wifiEncryption === 'WEP' ? 'WEP' : element.wifiEncryption === 'nopass' ? 'nopass' : 'WPA';
    return `WIFI:T:${encryption};S:${escapeWifi(element.wifiSsid)};${encryption === 'nopass' ? '' : `P:${escapeWifi(element.wifiPassword)};`}H:${element.wifiHidden ? 'true' : 'false'};;`;
  }
  if (element.qrKind === 'email') return `mailto:${String(element.qrValue || '').trim()}`;
  if (element.qrKind === 'phone') return `tel:${String(element.qrValue || '').replace(/[^\d+*#,;]/g, '')}`;
  return String(element.qrValue || '').trim();
}

const qrMarkupCache=new Map();let qrMarkupCacheSize=0;
function qrSvgMarkup(value, foreground = '#111111', background = '#ffffff') {
  const bytes = [...new TextEncoder().encode(String(value || ''))];
  const profiles=[{version:8,lengths:[97,97],ecc:24,align:[6,24,42]}, {version:12,lengths:[92,92,93,93],ecc:24,align:[6,32,58]}, {version:20,lengths:[107,107,107,108,108,108,108,108],ecc:28,align:[6,34,62,90]}, {version:30,lengths:[...Array(5).fill(115),...Array(10).fill(116)],ecc:30,align:[6,26,52,78,104,130]}, {version:40,lengths:[...Array(19).fill(118),...Array(6).fill(119)],ecc:30,align:[6,30,58,86,114,142,170]}];
  const profile=profiles.find(p=>bytes.length<=p.lengths.reduce((a,b)=>a+b,0)-(p.version<10?2:3));
  const key=JSON.stringify([value,foreground,background]);if(qrMarkupCache.has(key))return qrMarkupCache.get(key);
  if (!bytes.length) return '<span class="qr-placeholder">QR<small>Inhalt eintragen</small></span>';
  if (!profile) return '<span class="qr-placeholder">QR<small>Inhalt ist zu lang</small></span>';

  const {version,lengths,ecc:eccLength,align}=profile,size=version*4+17,dataCodewords=lengths.reduce((a,b)=>a+b,0);
  const bits = [];
  const appendBits = (number, length) => { for (let index = length - 1; index >= 0; index -= 1) bits.push((number >>> index) & 1); };
  appendBits(4, 4);
  appendBits(bytes.length, version<10?8:16);
  bytes.forEach(byte => appendBits(byte, 8));
  appendBits(0, Math.min(4, dataCodewords * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let offset = 0; offset < bits.length; offset += 8) data.push(bits.slice(offset, offset + 8).reduce((sum, bit) => (sum << 1) | bit, 0));
  for (let pad = 0; data.length < dataCodewords; pad += 1) data.push(pad % 2 ? 0x11 : 0xec);

  const exp = new Array(512), log = new Array(256);
  let number = 1;
  for (let index = 0; index < 255; index += 1) {
    exp[index] = number; log[number] = index; number <<= 1;
    if (number & 0x100) number ^= 0x11d;
  }
  for (let index = 255; index < 512; index += 1) exp[index] = exp[index - 255];
  const multiply = (left, right) => left && right ? exp[log[left] + log[right]] : 0;
  let generator = [1];
  for (let degree = 0; degree < eccLength; degree += 1) {
    const next = new Array(generator.length + 1).fill(0);
    generator.forEach((coefficient, index) => {
      next[index] ^= coefficient;
      next[index + 1] ^= multiply(coefficient, exp[degree]);
    });
    generator = next;
  }
  let blockOffset=0;const blocks=lengths.map(length=>{const block=data.slice(blockOffset,blockOffset+length);blockOffset+=length;return block;});
  const eccBlocks = blocks.map(block => {
    const remainder = new Array(eccLength).fill(0);
    block.forEach(byte => {
      const factor = byte ^ remainder[0];
      remainder.shift(); remainder.push(0);
      for (let index = 0; index < eccLength; index += 1) remainder[index] ^= multiply(generator[index + 1], factor);
    });
    return remainder;
  });
  const codewords = [];
  for (let index=0;index<Math.max(...lengths);index+=1)blocks.forEach(block=>{if(index<block.length)codewords.push(block[index]);});
  for (let index = 0; index < eccLength; index += 1) eccBlocks.forEach(block => codewords.push(block[index]));

  const modules = Array.from({ length: size }, () => new Array(size).fill(null));
  const finder = (row, column) => {
    for (let dy = -1; dy <= 7; dy += 1) for (let dx = -1; dx <= 7; dx += 1) {
      const y = row + dy, x = column + dx;
      if (y < 0 || y >= size || x < 0 || x >= size) continue;
      modules[y][x] = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6 && (dy === 0 || dy === 6 || dx === 0 || dx === 6 || (dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4));
    }
  };
  finder(0, 0); finder(size - 7, 0); finder(0, size - 7);
  align.forEach(row => align.forEach(column => {
    if (modules[row][column] !== null) return;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) modules[row + dy][column + dx] = Math.max(Math.abs(dx), Math.abs(dy)) === 2 || (!dx && !dy);
  }));
  for (let index = 8; index < size - 8; index += 1) {
    if (modules[index][6] === null) modules[index][6] = index % 2 === 0;
    if (modules[6][index] === null) modules[6][index] = index % 2 === 0;
  }
  const bch = (value, polynomial) => {
    const bitLength = input => { let length = 0; for (let current = input; current; current >>>= 1) length += 1; return length; };
    let result = value << (bitLength(polynomial) - 1);
    while (bitLength(result) >= bitLength(polynomial)) result ^= polynomial << (bitLength(result) - bitLength(polynomial));
    return (value << (bitLength(polynomial) - 1)) | result;
  };
  const versionBits = bch(version, 0x1f25);
  for (let index = 0; index < 18; index += 1) {
    const dark = ((versionBits >>> index) & 1) === 1;
    modules[Math.floor(index / 3)][index % 3 + size - 11] = dark;
    modules[index % 3 + size - 11][Math.floor(index / 3)] = dark;
  }
  const formatBits = bch((1 << 3), 0x537) ^ 0x5412;
  for (let index = 0; index < 15; index += 1) {
    const dark = ((formatBits >>> index) & 1) === 1;
    modules[index < 6 ? index : index < 8 ? index + 1 : size - 15 + index][8] = dark;
    modules[8][index < 8 ? size - index - 1 : index < 9 ? 7 : 15 - index - 1] = dark;
  }
  modules[size - 8][8] = true;
  let byteIndex = 0, bitIndex = 7, upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right -= 1;
    for (let vertical = 0; vertical < size; vertical += 1) {
      const row = upward ? size - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset += 1) {
        const column = right - offset;
        if (modules[row][column] !== null) continue;
        const dataBit = byteIndex < codewords.length ? ((codewords[byteIndex] >>> bitIndex) & 1) === 1 : false;
        modules[row][column] = dataBit !== ((row + column) % 2 === 0);
        bitIndex -= 1;
        if (bitIndex < 0) { byteIndex += 1; bitIndex = 7; }
      }
    }
    upward = !upward;
  }
  const quiet = 4, viewSize = size + quiet * 2;
  const paths = [];
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) paths.push(`M${x + quiet} ${y + quiet}h1v1h-1z`); }));
  const markup=`<svg class="generated-qr-code" viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="QR-Code" shape-rendering="crispEdges"><path fill="${escapeHtml(background)}" d="M0 0h${viewSize}v${viewSize}H0z"/><path fill="${escapeHtml(foreground)}" d="${paths.join('')}"/></svg>`;
  while(qrMarkupCache.size&&(qrMarkupCache.size>=24||qrMarkupCacheSize+markup.length>1_000_000)){const key=qrMarkupCache.keys().next().value;qrMarkupCacheSize-=qrMarkupCache.get(key).length;qrMarkupCache.delete(key);}
  qrMarkupCache.set(key,markup);qrMarkupCacheSize+=markup.length;return markup;
}

function slideEventDay(time) { return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time)); }
function selectSlideEvent(events, selection={}, linked=null, now=Date.now()) {
  if(!['current','today','next'].includes(selection.mode||''))return linked;
  const room=typeof selection.room==='string'?selection.room.trim().toLowerCase():'';
  const candidates=events.filter(event=>['published','cancelled','postponed','ready','sold_out'].includes(event.status)&&!(event.deletedAt)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(event.eventStart||'')&&Number.isFinite(Date.parse(event.eventStart||''))&&(!room||(event.room||'').trim().toLowerCase()===room)).sort((a,b)=>Date.parse(a.eventStart)-Date.parse(b.eventStart)||(a.id<b.id?-1:a.id>b.id?1:0));
  const running=candidates.filter(event=>Date.parse(event.eventStart)<=now&&(event.eventEnd?Date.parse(event.eventEnd)>now:slideEventDay(Date.parse(event.eventStart))===slideEventDay(now))).at(-1)||null;
  if(selection.mode==='current')return running;
  if(selection.mode==='next')return candidates.find(event=>Date.parse(event.eventStart)>=now)||null;
  const today=candidates.filter(event=>slideEventDay(Date.parse(event.eventStart))===slideEventDay(now));
  return running||today.find(event=>Date.parse(event.eventStart)>=now)||today.at(-1)||null;
}

function resolveEventCountdown(element,event,now=Date.now()) {
  if(element.countdownMode!=='event')return element;
  const offset=Math.max(-604800,Math.min(604800,Number(element.countdownOffsetSeconds)||0));
  let target=event?.[element.countdownEventField||'eventStart'];
  if(element.countdownEventField==='schedule') {
    const entries=(event?.scheduleEntries||[]).filter(entry=>!['internal','cancelled'].includes(entry.category)&&(!element.countdownScheduleId||entry.id===element.countdownScheduleId)&&(!element.countdownScheduleCategory||entry.category===element.countdownScheduleCategory)&&(!element.countdownScheduleCaption||(entry.displayCaption||'').trim().toLowerCase()===element.countdownScheduleCaption.trim().toLowerCase()));
    const field=element.countdownScheduleEdge==='end'?'endAt':'startAt';
    const targets=entries.map(entry=>Date.parse(entry[field]||'')).filter(Number.isFinite).sort((a,b)=>a-b);
    target=element.countdownScheduleId?targets[0]:targets.find(value=>value+offset*1000>=now);
  }
  const timestamp=typeof target==='number'?target:Date.parse(target||'');
  return {...element,countdownMode:'datetime',targetTime:Number.isFinite(timestamp)?new Date(timestamp+offset*1000).toISOString():'',countdownMissing:!Number.isFinite(timestamp)};
}
function countdownEndBehavior(element) {
  return ['stop','countup'].includes(element.countdownEndBehavior) || (element.countdownEndBehavior==='next_day'&&element.countdownMode==='daily') ? element.countdownEndBehavior : element.countdownMode === 'daily' ? 'next_day' : 'stop';
}
const countdownZoneFormatters=new Map();
function countdownZoneParts(timestamp,timezone){
  let formatter=countdownZoneFormatters.get(timezone);
  if(!formatter){formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});if(countdownZoneFormatters.size>=32)countdownZoneFormatters.delete(countdownZoneFormatters.keys().next().value);countdownZoneFormatters.set(timezone,formatter);}
  const p=Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(part=>[part.type,part.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}
function countdownClockZone(context={}){
  for(const timezone of [context?.clockTimezone,context?.weatherLocation?.timezone,context?.timezone,'Europe/Berlin'])try{if(typeof timezone==='string'&&timezone.trim()){countdownZoneParts(0,timezone);return timezone;}}catch{}
  return 'Europe/Berlin';
}
function countdownZonedInstant(value,timezone){
  const local=value.length===16?value+':00':value,desired=Date.parse(local+'Z');if(!Number.isFinite(desired)||new Date(desired).toISOString().slice(0,19)!==local)return NaN;
  const candidates=[];for(const hours of [-36,-12,0,12,36]){const sample=desired+hours*3600000,offset=Date.parse(countdownZoneParts(sample,timezone)+'Z')-sample,candidate=desired-offset;if(countdownZoneParts(candidate,timezone)===local)candidates.push(candidate);}return candidates.length?Math.min(...candidates):NaN;
}
function countdownState(element, now = new Date(), timezone) {
  now = new Date(now);
  let timestamp;
  if (element.countdownMode === 'daily') {
    const [hours, minutes, seconds = 0] = String(element.countdownDailyTime || '18:00').split(':').map(Number);
    if(timezone){
      let day=countdownZoneParts(now.getTime(),timezone).slice(0,10);const clock=[Number.isFinite(hours)?hours:18,Number.isFinite(minutes)?minutes:0,Number.isFinite(seconds)?seconds:0].map(value=>String(value).padStart(2,'0')).join(':');
      timestamp=countdownZonedInstant(day+'T'+clock,timezone);
      if(!element.hideOnEnd&&countdownEndBehavior(element)==='next_day'&&timestamp<now.getTime()){day=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);timestamp=countdownZonedInstant(day+'T'+clock,timezone);}
    }else{
      const target = new Date(now);
      target.setHours(Number.isFinite(hours) ? hours : 18, Number.isFinite(minutes) ? minutes : 0, Number.isFinite(seconds) ? seconds : 0, 0);
      if (!element.hideOnEnd && countdownEndBehavior(element) === 'next_day' && target.getTime() < now.getTime()) target.setDate(target.getDate() + 1);
      timestamp = target.getTime();
    }
  } else {
    timestamp = timezone&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(element.targetTime||'')?countdownZonedInstant(element.targetTime,timezone):Date.parse(element.targetTime || '');
  }
  const expired = Number.isFinite(timestamp) && timestamp <= now.getTime();
  const countingUp = expired && countdownEndBehavior(element) === 'countup';
  const total = Number.isFinite(timestamp) ? Math.max(0, Math.floor((countingUp ? now.getTime()-timestamp : timestamp-now.getTime()) / 1000)) : NaN;
  return {total, expired, countingUp, hidden:!!element.countdownMissing || (!!element.hideOnEnd && expired)};
}
function countdownHidden(element, now = new Date(), timezone) { return countdownState(element, now, timezone).hidden; }
function countdownFormatValue(element) {
  return ['hhmm','hhmmss','mmss','hours','minutes','seconds'].includes(element.countdownFormat) ? element.countdownFormat : element.showSeconds === false ? 'hhmm' : 'hhmmss';
}
function countdownSeconds(element, now = new Date(), timezone) {
  return countdownState(element, now, timezone).total;
}

function countdownText(element, now = new Date(), timezone) {
  const value = countdownState(element, now, timezone);
  if(value.hidden)return '';
  const total = value.total;
  const showSeconds = element.showSeconds !== false;
  const sign = value.countingUp ? '+' : '';
  const format = element.countdownFormat || 'clock';
  if (!Number.isFinite(total)) return ['hhmm','mmss'].includes(format) || (format==='clock'&&!showSeconds) ? '00:00' : ['hours','minutes','seconds'].includes(format) ? '0' : '00:00:00';
  if(['hours','minutes','seconds'].includes(format)) {
    const divisor = format==='hours'?3600:format==='minutes'?60:1;
    const amount = value.countingUp ? Math.floor(total/divisor) : Math.ceil(total/divisor);
    const unit = format==='hours' ? amount===1?'Stunde':'Stunden' : format==='minutes' ? amount===1?'Minute':'Minuten' : amount===1?'Sekunde':'Sekunden';
    return `${sign}${amount} ${unit}`;
  }
  if(format==='mmss')return `${sign}${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`;
  if(['hhmm','hhmmss'].includes(format))return `${sign}${String(Math.floor(total/3600)).padStart(2,'0')}:${String(Math.floor(total%3600/60)).padStart(2,'0')}${format==='hhmmss'?`:${String(total%60).padStart(2,'0')}`:''}`;
  const days = Math.floor(total / 86400), hours = Math.floor(total % 86400 / 3600), minutes = Math.floor(total % 3600 / 60), seconds = total % 60;
  return `${sign}${days ? `${days} T · ` : ''}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}${showSeconds ? `:${String(seconds).padStart(2, '0')}` : ''}`;
}

function updateCountdownNode(node, element, target = node, now = new Date(), timezone) {
  const hidden = countdownHidden(element, now, timezone);
  const wasHidden = node.dataset.eventValueMissing === 'true', previousLength = target.textContent.length;
  if(hidden!==wasHidden){
    node.toggleAttribute('data-event-value-missing',hidden);
    if(hidden){node.dataset.eventValueMissing='true';node.setAttribute('aria-hidden','true');}
    else node.removeAttribute('aria-hidden');
  }
  const visibility=hidden?'hidden':'';if(node.style.visibility!==visibility)node.style.visibility=visibility;
  const text=`${element.prefix||''}${countdownText(element,now,timezone)}${element.suffix||''}`;
  if(target.textContent!==text)target.textContent=text;
  if(!hidden && (wasHidden || previousLength !== target.textContent.length)) {
    const fittingNode = node.closest('[data-auto-font="true"]');
    if(fittingNode?.parentElement) scheduleAutomaticTextFit(fittingNode.parentElement);
  }
}

function wayfindingArrowZoom(cell = {}) {
  const raw = cell.arrowZoom;
  const zoom = (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) ? Number(raw) : NaN;
  return Number.isFinite(zoom) ? Math.max(10, Math.min(250, zoom)) : 100;
}

function wayfindingCountdown(cell, event = null) {
  const target = cell.targetSource === 'event' ? event?.[cell.eventField || 'eventStart'] : cell.targetTime;
  return {...cell, countdownMode:cell.targetSource==='daily'?'daily':'datetime', countdownDailyTime:cell.dailyTime||'12:00', targetTime:target||'', countdownMissing:cell.targetSource==='event'&&!target};
}
function countdownPresentationControls(value, attribute) {
  const formats=[['hhmm','Stunden : Minuten (HH:MM)'],['hhmmss','Stunden : Minuten : Sekunden (HH:MM:SS)'],['mmss','Minuten : Sekunden (MM:SS)'],['hours','Stunden als Text'],['minutes','Minuten als Text'],['seconds','Sekunden als Text']];
  const mode=value.countdownMode||(value.targetSource==='daily'?'daily':'datetime');
  const behavior=countdownEndBehavior({...value,countdownMode:mode});
  return `<label class="form-field"><span>Anzeigeformat</span><select ${attribute('countdownFormat')}>${formats.map(([key,label])=>`<option value="${key}" ${countdownFormatValue(value)===key?'selected':''}>${label}</option>`).join('')}</select></label><label class="toggle-label"><input type="checkbox" ${attribute('hideOnEnd')} ${value.hideOnEnd?'checked':''}> Nach Ablauf ausblenden</label><label class="form-field"><span>Wenn nach Ablauf sichtbar</span><select ${attribute('countdownEndBehavior')} ${value.hideOnEnd?'disabled':''}><option value="countup" ${behavior==='countup'?'selected':''}>Verstrichene Zeit hochzählen (+)</option><option value="stop" ${behavior==='stop'?'selected':''}>Bei null stehen bleiben</option>${mode==='daily'?`<option value="next_day" ${behavior==='next_day'?'selected':''}>Zur nächsten täglichen Zielzeit zählen</option>`:''}</select></label>`;
}

function fontFamilyStyle(element={}){return globalThis.KioskyFonts?.style(element.fontId||'')||'';}
function fontOptions(id='',label){return globalThis.KioskyFonts?.options(id,label)||'<option value="">Standard</option>';}
// Text sizes are points for new/edited elements; unmarked documents retain their pixel rendering.
function textFontPixels(element={}, fallback=24) {
  const value=Number(element.fontSize);
  return Number.isFinite(value)&&value>0?(element.fontSizeUnit==='pt'?value*4/3:value):fallback;
}
function textFontPoints(element={}, fallback=24) {
  return Math.round(textFontPixels(element,fallback)*.75*100)/100;
}
function textFontStyle(element={}, fallback=24, legacyStyle='') {
  if(legacyStyle&&element.fontSizeUnit!=='pt'&&!element.responsiveText)return `font-size:${legacyStyle}${element.fontId?';'+fontFamilyStyle(element):''}`;
  const pixels=textFontPixels(element,fallback);
  const size=element.responsiveText?`font-size:calc(${Number((pixels*100).toFixed(6))}cqw / var(--slide-font-reference,1920))`:`font-size:${Number(pixels.toFixed(6))}px`;return size+(element.fontId?';'+fontFamilyStyle(element):'');
}
function textStylePixels(cell={}) { return ({hero:82,heading:64,subheading:48,body:34,subtitle:28,label:22,note:18})[cell.textStyle]||34; }
function automaticFontAttributes(element={}) {
  return element.autoFontSize?`data-auto-font="true" data-auto-font-max="${element.fontSizeUnit==='pt'?320:240}" ${element.responsiveText?'data-auto-font-responsive="true"':''}`:'';
}
function countdownFontStyle(element) {
  const legacySize=Math.max(12,Math.min(160,Number(element.fontSize)||68));
  return textFontStyle(element,68,`clamp(12px,${Number((legacySize/17).toFixed(3))}vw,${legacySize}px)`);
}

function tickerElementItems(element = {}) {
  if (Array.isArray(element.items) && element.items.length) return element.items;
  return [{ id: 'legacy-text', kind: 'text', text: element.text || 'Aktuelle Informationen' }];
}

function tickerItemsMarkup(element = {}) {
  return tickerElementItems(element).map(item => {
    if (item.kind === 'countdown') {
      return `<span class="ticker-part ticker-part-countdown" ${hiddenEventValueAttributes(!countdownHidden(item))} data-ticker-countdown="${escapeHtml(encodeURIComponent(JSON.stringify(item)))}">${escapeHtml(item.prefix || '')}${countdownText(item)}${escapeHtml(item.suffix || '')}</span>`;
    }
    if (item.kind === 'qr-code') {
      return `<span class="ticker-part ticker-part-qr">${qrSvgMarkup(qrElementPayload(item), item.qrForeground || '#111111', item.qrBackground || '#ffffff')}</span>`;
    }
    if (item.kind === 'icon') return `<span class="ticker-part ticker-part-icon" aria-label="${escapeHtml(item.label || 'Icon')}">${escapeHtml(item.icon || '★')}</span>`;
    return `<span class="ticker-part ticker-part-text">${escapeHtml(item.text || '')}</span>`;
  }).join('');
}

const currentWeatherCache = new Map();
function weatherIcon(icon) {
  return ({
    'clear-day': '☀️',
    'clear-night': '🌙',
    'partly-cloudy-day': '🌤️',
    'partly-cloudy-night': '☁️',
    cloudy: '☁️',
    fog: '🌫️',
    wind: '💨',
    rain: '🌧️',
    sleet: '🌨️',
    snow: '❄️',
    hail: '🌨️',
    thunderstorm: '⛈️'
  })[icon] || '◌';
}
function weatherElementMarkup(element = {}) {
  const latitude = element.latitude === '' || element.latitude == null ? NaN : Number(element.latitude);
  const longitude = element.longitude === '' || element.longitude == null ? NaN : Number(element.longitude);
  const hasDisplayLocation = element.weatherSource === 'display' && Boolean(element.locationId);
  if (!hasDisplayLocation) return '<div class="slide-weather"><span class="weather-loading">Bitte Standort wählen</span></div>';
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '<div class="slide-weather"><span class="weather-loading">Standortadresse benötigt Koordinaten</span></div>';
  return `<div class="slide-weather weather-mini-widget" data-weather-latitude="${latitude}" data-weather-longitude="${longitude}" role="status" aria-label="Aktuelles Wetter"><span class="weather-mini-icon" aria-hidden="true">◌</span><strong class="weather-mini-temperature">--°</strong></div>`;
}
async function hydrateWeatherElements(root = document) {
  const widgets = [...root.querySelectorAll('[data-weather-latitude][data-weather-longitude]')];
  await Promise.all(widgets.map(async widget => {
    const latitude = Number(widget.dataset.weatherLatitude);
    const longitude = Number(widget.dataset.weatherLongitude);
    const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    let weather = currentWeatherCache.get(cacheKey);
    try {
      if (!weather || weather.expiresAt <= Date.now()) {
        const response = await fetch(apiUrl(`/api/weather/current?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`), { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('Wetterdaten nicht verfügbar');
        weather = { ...(await response.json()), expiresAt: Date.now() + 10 * 60 * 1000 };
        if (currentWeatherCache.size >= 100) currentWeatherCache.delete(currentWeatherCache.keys().next().value);
        currentWeatherCache.set(cacheKey, weather);
      }
      widget.querySelector('.weather-mini-icon').textContent = weatherIcon(weather.icon);
      widget.querySelector('.weather-mini-temperature').textContent = `${Math.round(Number(weather.temperature))}°`;
      widget.setAttribute('aria-label', `${Math.round(Number(weather.temperature))} Grad, ${weather.icon}`);
    } catch {
      widget.querySelector('.weather-mini-icon').textContent = '◌';
      widget.querySelector('.weather-mini-temperature').textContent = '–°';
      widget.setAttribute('aria-label', 'Wetterdaten nicht verfügbar');
    }
  }));
}
const weatherElementObserver = new MutationObserver(records => {
  records.forEach(record => hydrateWeatherElements(record.target));
});
weatherElementObserver.observe(document.documentElement, { childList: true, subtree: true });

function eventFieldDisplayValue(event, field, options={}) {
  const value = event?.[field];
  if (value===undefined||value===null||value==='') return '';
  if (['setupStart', 'admissionStart', 'eventStart', 'breakStart', 'breakEnd', 'eventEnd', 'boxOfficeOpenAt'].includes(field)) {
    const date=new Date(value);
    if(!Number.isNaN(date.valueOf()))return new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',...(options.showSeconds?{second:'2-digit'}:{}),hour12:Boolean(options.hour12)}).format(date);
    return eventTimeInput(value) || String(value);
  }
  if (field === 'date') {
    const digits = String(value).replace(/\D/g, '').slice(0, 8);
    return digits.length === 8 ? `${digits.slice(6, 8)}.${digits.slice(4, 6)}.${digits.slice(0, 4)}` : String(value);
  }
  return String(value);
}

function eventFieldPresentation(event,field,options={}){
  const value=field==='parkpayQr'?String(event?.parkpayBookingUrl||''):field==='ticketQr'?eventTicketUrl(event):eventDetailValue(event,field,options),present=value!=='';
  return{value,present,text:`${options.prefix||''}${present?value:options.fallback||'–'}${options.suffix||''}`};
}
function hiddenEventValueAttributes(present){return present?'':'data-event-value-missing="true" aria-hidden="true"';}

const eventDetailLabels={title:'Titel',subtitle:'Untertitel',date:'Datum',admissionStart:'Einlass',eventStart:'Beginn',rescheduledAt:'Verlegt auf',rescheduledDate:'Verlegt auf: Datum',rescheduledTime:'Verlegt auf: Uhrzeit',breakStart:'Pause von',breakEnd:'Pause bis',eventEnd:'Ende',setupStart:'Aufbau',venue:'Spielort',room:'Raum / Saal',organizer:'Veranstalter',eventType:'Kategorie',remainingTickets:'Ticketstatus',boxOfficeOpenAt:'Abendkasse ab',publicNotes:'Öffentlicher Hinweis',description:'Beschreibung',externalNumber:'Veranstaltungsnummer',status:'Status',ticketUrl:'Ticket-Link',ticketQr:'Ticket-Link als QR-Code',parkpayBookingUrl:'ParkPay-Buchungslink',parkpayQr:'ParkPay-Buchung als QR-Code',imageUrl:'Veranstaltungsbild',boxOfficeAvailable:'Abendkasse verfügbar'};
function isEventQrField(field){return field==='ticketQr'||field==='parkpayQr';}
function overviewEventCount(value){const number=Number(value);return Number.isFinite(number)&&number>=1?Math.min(50,Math.floor(number)):6;}
function overviewEventDay(value){
  const text=String(value||'').trim(),de=text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/),digits=de?de[3]+de[2]+de[1]:text.replace(/\D/g,'').slice(0,8);
  if(digits.length!==8)return '';const iso=`${digits.slice(0,4)}-${digits.slice(4,6)}-${digits.slice(6,8)}`,time=Date.parse(iso+'T00:00:00Z');return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===iso?digits:'';
}
function overviewEventInstant(value,date=''){
  const text=String(value??'').trim();if(!text)return NaN;
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(text),floating=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(text);
  if((clock&&date)||floating){const local=clock?`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}T${text}`:text;return countdownZonedInstant(local,'Europe/Berlin');}
  return clock?NaN:Date.parse(text);
}
function rememberOverviewClock(result){const server=Date.parse(result?.serverTime||'');if(Number.isFinite(server))state.overviewClock={server,receivedAt:performance.now()};}
function editorOverviewNow(){return state.overviewClock?state.overviewClock.server+Math.max(0,performance.now()-state.overviewClock.receivedAt):Date.now();}
function overviewUpcomingEvents(events,now=Date.now()){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now).replaceAll('-','');
  return events.flatMap(event=>{
    if(event.deletedAt||event.archivedAt||!['published','cancelled','postponed','ready','sold_out'].includes(event.status))return [];
    const date=overviewEventDay(event.date),start=overviewEventInstant(event.eventStart,date),end=overviewEventInstant(event.eventEnd,date),boundary=Number.isFinite(end)?end:start;
    if(Number.isFinite(boundary)?boundary<now:!date||date<today)return [];
    const order=Number.isFinite(start)?start:Date.parse(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}T00:00:00Z`);if(!Number.isFinite(order))return [];
    return [{event,date,order}];
  }).sort((a,b)=>a.order-b.order||String(a.event.id).localeCompare(String(b.event.id))).slice(0,50).map(({event,date})=>{const out={...event};if(date)out.date=date;for(const key of ['eventStart','admissionStart']){const time=overviewEventInstant(event[key],date);if(Number.isFinite(time))out[key]=new Date(time).toISOString();}return out;});
}
function stripOverviewRuntime(value){
  if(Array.isArray(value))return value.map(stripOverviewRuntime);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>value.type!=='event-overview'||key!=='events').map(([key,item])=>[key,stripOverviewRuntime(item)]));
}
function previewOverviewDocument(value,events,now=Date.now()){
  let selected;
  const visit=node=>{if(Array.isArray(node))return node.map(visit);if(!node||typeof node!=='object')return node;if(node.type==='event-overview'){selected??=overviewUpcomingEvents(events,now);return {...node,events:selected.slice(0,overviewEventCount(node.eventCount))};}return Object.fromEntries(Object.entries(node).map(([key,item])=>[key,visit(item)]));};return visit(value);
}
async function refreshOverviewEvents(force=false){
  if(!force&&state.overviewLoadedAt&&performance.now()-state.overviewLoadedAt<30000)return;
  state.overviewEventsRequest??=loadEvents().then(result=>{if(result)state.overviewLoadedAt=performance.now();}).finally(()=>{state.overviewEventsRequest=null;if(slideDialog.open&&state.editorElements.some(element=>element.type==='event-overview'))renderEditorCanvas();});
  return state.overviewEventsRequest;
}
function editorOverviewEvents(events){
  const now=editorOverviewNow(),second=Math.floor(now/1000),cached=state.overviewSelection;
  if(cached?.source===events&&cached.second===second)return cached.events;
  const selected=overviewUpcomingEvents(events,now);state.overviewSelection={source:events,second,events:selected};return selected;
}
function overviewDesign(element={}){
  const raw=element.overviewDesign||{},count=overviewEventCount(element.eventCount),title=count===10?34:count===15?27:24;
  const definitions=[['imageUrl','Bild',1,100,14],['date','Datum',2,100,15],['title','Titel',3,100,title],['subtitle','Untertitel',4,100,14],['eventStart','Beginn',5,50,14],['admissionStart','Einlass',5,50,14],['ticketQr','Ticket-QR-Code',6,100,14]];
  const fields=definitions.map(([key,label,row,width,size])=>{const saved=(Array.isArray(raw.fields)?raw.fields:[]).find(item=>item?.key===key)||{};return{key,label,visible:saved.visible!==false,row:eventLayoutNumber(saved.row,row,1,20),width:eventLayoutNumber(saved.width,width,5,100),fontSize:eventLayoutNumber(saved.fontSize,size,.5,150),fontId:typeof saved.fontId==='string'?saved.fontId:'',align:['left','center','right'].includes(saved.align)?saved.align:'left',bold:saved.bold===undefined?['title','date'].includes(key):saved.bold===true,prefix:String(saved.prefix??(['eventStart','admissionStart'].includes(key)?label+' ':key==='ticketQr'?'Tickets':'' )).slice(0,1000),suffix:String(saved.suffix||'').slice(0,1000),order:eventLayoutNumber(saved.order,definitions.findIndex(item=>item[0]===key),0,100)};}).sort((a,b)=>a.row-b.row||a.order-b.order);
  return{columns:eventLayoutNumber(raw.columns,0,0,6),gap:eventLayoutNumber(raw.gap,1.2,0,10),padding:eventLayoutNumber(raw.padding,.8,0,8),detailGap:eventLayoutNumber(raw.detailGap,.35,0,5),radius:eventLayoutNumber(raw.radius,1,0,8),cardColor:/^#[0-9a-f]{6}$/i.test(raw.cardColor)?raw.cardColor:'#172338',imageFit:raw.imageFit==='contain'?'contain':'cover',imageHeight:eventLayoutNumber(raw.imageHeight,25,5,70),qrSize:eventLayoutNumber(raw.qrSize,4,1,15),imagePlaceholder:String(raw.imagePlaceholder??'LIVE').slice(0,200),fields};
}
function overviewDesignedMarkup(element,events,count){
  const design=overviewDesign(element),columns=Math.min(count,Math.round(design.columns)|| (count===10?2:3)),rows=Math.ceil(count/columns),scale=textFontPixels(element,32)/32;
  const cards=events.slice(0,count).map(event=>{
    const grouped=new Map();for(const field of design.fields){
      if(!field.visible)continue;let content='';
      if(field.key==='imageUrl')content=`<div class="event-overview-image">${event.imageUrl?(event.imageEdit&&globalThis.KioskyEventImage?KioskyEventImage.markup(event,design.imageFit):`<img src="${escapeHtml(event.imageUrl)}" alt="" loading="eager" style="object-fit:${design.imageFit}">`):`<span>${escapeHtml(design.imagePlaceholder)}</span>`}</div>`;
      else if(field.key==='ticketQr'){const url=eventTicketQrUrl(event);if(!url)continue;content=`<div class="event-overview-designed-qr">${qrSvgMarkup(url,'#0f172a','#ffffff')}</div>${field.prefix||field.suffix?`<span>${escapeHtml(field.prefix+field.suffix)}</span>`:''}`;}
      else {const value=field.key==='title'?String(event.title||''):field.key==='subtitle'?String(event.subtitle||''):eventFieldPresentation(event,field.key).text;if(!String(value).trim())continue;content=escapeHtml(field.prefix+value+field.suffix);}
      if(!grouped.has(field.row))grouped.set(field.row,[]);grouped.get(field.row).push({field,content});
    }
    return `<article class="event-overview-card event-overview-designed-card" data-overview-event="${escapeHtml(event.id)}">${[...grouped.values()].map(items=>`<div class="event-overview-designed-row${items.some(item=>item.field.key==='imageUrl')?' has-image':''}">${items.map(({field,content})=>`<div class="event-overview-designed-field is-${field.key}" data-overview-field="${field.key}" style="flex-basis:calc(${field.width}% - var(--overview-detail-gap));font-size:${Number((field.fontSize*.075*scale).toFixed(5))}cqw;text-align:${field.align};font-weight:${field.bold?700:400};${field.fontId?fontFamilyStyle(field):''}">${content}</div>`).join('')}</div>`).join('')}</article>`;
  }).join('');
  return `<div class="event-overview-grid is-designed" data-overview-count="${count}" style="--overview-columns:${columns};--overview-rows:${rows};gap:${design.gap}cqw;--overview-card-color:${design.cardColor};--overview-card-padding:${design.padding}cqw;--overview-detail-gap:${design.detailGap}cqw;--overview-radius:${design.radius}cqw;--overview-image-height:${design.imageHeight}%;--overview-qr-size:${design.qrSize}cqw">${cards||'<p class="event-overview-empty">Keine kommenden Veranstaltungen gefunden.</p>'}</div>`;
}
function eventOverviewMarkup(element,previewEvents){
  const count=overviewEventCount(element.eventCount);
  const events=previewEvents?editorOverviewEvents(previewEvents).slice(0,count):Array.isArray(element.events)?element.events:editorOverviewEvents(state.events||[]).slice(0,count);
  if(element.overviewDesign)return overviewDesignedMarkup(element,events,count);
  const columns=Math.min(count,count===10?2:3),rows=Math.ceil(count/columns);
  return `<div class="event-overview-grid" data-overview-count="${count}" style="--overview-columns:${columns};--overview-rows:${rows}">${events.length?events.slice(0,count).map(event=>{const ticket=eventTicketQrUrl(event),date=eventFieldPresentation(event,'date').text,start=eventFieldPresentation(event,'eventStart').text,admission=eventFieldPresentation(event,'admissionStart').text;return `<article class="event-overview-card" data-overview-event="${escapeHtml(event.id)}"><div class="event-overview-image">${event.imageUrl?(event.imageEdit&&globalThis.KioskyEventImage?KioskyEventImage.markup(event):`<img src="${escapeHtml(event.imageUrl)}" alt="" loading="eager">`):'<span>LIVE</span>'}</div><div class="event-overview-title"><time>${escapeHtml(date)}</time><strong>${escapeHtml(event.title||'')}</strong>${event.subtitle?`<small>${escapeHtml(event.subtitle)}</small>`:''}</div><div class="event-overview-footer"><div>${start?`<span>Beginn <b>${escapeHtml(start)}</b></span>`:''}${admission?`<span>Einlass <b>${escapeHtml(admission)}</b></span>`:''}</div>${ticket?`<div class="event-overview-ticket">${qrSvgMarkup(ticket,'#0f172a','#ffffff')}<small>Tickets</small></div>`:''}</div></article>`;}).join(''):'<p class="event-overview-empty">Keine kommenden Veranstaltungen gefunden.</p>'}</div>`;
}
function eventTicketUrl(event){
  const value=String(event?.ticketUrl||'').trim();
  if(!value||/[\u0000-\u001f\u007f]/.test(value)||new TextEncoder().encode(value).length>2953)return '';
  try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?value:'';}catch{return '';}
}
function eventTicketQrUrl(event){
  const direct=eventTicketUrl(event);if(!direct)return '';
  const urls=new Set((Array.isArray(event?.ticketLinks)?event.ticketLinks:[]).map(link=>eventTicketUrl({ticketUrl:link?.url})).filter(Boolean));
  if(Math.max(urls.size,Number(event.ticketProviderCount)||0)<2||!event.id)return direct;
  const page=new URL(assetUrl('/event-calendar/tickets.html'),window.location.href);
  const path='/api/public/tickets/'+encodeURIComponent(event.id);
  const source=kioskyRuntime.platform==='typo3'&&kioskyRuntime.playerBaseUrl?new URL('../kiosky-api/',new URL(kioskyRuntime.playerBaseUrl,window.location.href)):new URL(apiUrl(path),window.location.href);
  if(kioskyRuntime.platform==='typo3'&&kioskyRuntime.playerBaseUrl)source.searchParams.set('path',path);
  page.searchParams.set('source',source.origin===page.origin?source.pathname+source.search:source.toString());
  return page.toString();
}
// Rich text stores text and a small set of boolean marks, never executable HTML.
function slideTextRuns(element){
  const text=String(element.text??'');
  if(!Array.isArray(element.textRuns)||element.textRuns.length>10000)return [{text}];
  const runs=element.textRuns.filter(run=>run&&typeof run.text==='string').map(run=>({text:run.text,bold:run.bold===true,italic:run.italic===true,underline:run.underline===true,strike:run.strike===true}));
  return runs.map(run=>run.text).join('')===text?runs:[{text}];
}
function slideTextMarkup(element){
  return slideTextRuns(element).map(run=>{
    const style=[run.bold?'font-weight:700':'',run.italic?'font-style:italic':'',run.underline||run.strike?'text-decoration:'+ [run.underline?'underline':'',run.strike?'line-through':''].filter(Boolean).join(' '):''].filter(Boolean).join(';');
    return style?`<span style="${style}">${escapeHtml(run.text)}</span>`:escapeHtml(run.text);
  }).join('');
}
function readSlideTextEditor(root){
  const runs=[];let visited=0;
  const append=(text,marks={})=>{if(!text)return;const last=runs.at(-1);if(last&&['bold','italic','underline','strike'].every(key=>Boolean(last[key])===Boolean(marks[key])))last.text+=text;else runs.push({text,...marks});};
  const visit=(node,marks={})=>{
    if(++visited>20000)return;
    if(node.nodeType===3){append(node.nodeValue,marks);return;}
    if(node.nodeType!==1||['SCRIPT','STYLE','IFRAME','OBJECT','SVG','IMG'].includes(node.tagName))return;
    if(node.tagName==='BR'){if(!(node.parentElement?.childNodes.length===1&&['DIV','P','LI'].includes(node.parentElement.tagName)))append('\n',marks);return;}
    const block=['DIV','P','LI','UL','OL'].includes(node.tagName);if(block&&Array.from(node.parentElement?.childNodes||[]).indexOf(node)>0)append('\n');
    const style=node.style,decoration=style.textDecoration||style.textDecorationLine||'';
    const next={...marks};if(['B','STRONG'].includes(node.tagName)||Number(style.fontWeight)>=600||style.fontWeight==='bold')next.bold=true;
    if(['I','EM'].includes(node.tagName)||style.fontStyle==='italic')next.italic=true;
    if(node.tagName==='U'||decoration.includes('underline'))next.underline=true;
    if(['S','STRIKE','DEL'].includes(node.tagName)||decoration.includes('line-through'))next.strike=true;
    if(node.tagName==='LI')append(node.parentElement?.tagName==='OL'?`${Array.from(node.parentElement.children).indexOf(node)+1}. `:'• ',next);
    for(const child of node.childNodes)visit(child,next);
    if(block&&node.nextSibling&&!['DIV','P','LI','UL','OL'].includes(node.nextSibling.tagName))append('\n');
  };
  for(const node of root.childNodes)visit(node);
  return {text:runs.map(run=>run.text).join(''),textRuns:runs};
}
// End slide rich-text model.

function eventQrMarkup(element,event){
  const payload=qrElementPayload(element,event);
  return element.qrKind==='event-ticket'&&!payload?'':qrCaptionMarkup(qrSvgMarkup(payload,element.qrForeground,element.background),element);
}
function qrCaptionMarkup(code,element={}){
  const text=String(element.qrCaption||'').slice(0,2000);if(!text.trim()||!code)return code;
  const position=['left','right','top','bottom'].includes(element.qrCaptionPosition)?element.qrCaptionPosition:'bottom',align=['left','center','right'].includes(element.qrCaptionAlign)?element.qrCaptionAlign:'center',size=eventLayoutNumber(element.qrCaptionFontSize,18,.5,300),gap=eventLayoutNumber(element.qrCaptionGap,.35,0,6),color=/^#[0-9a-f]{6}$/i.test(String(element.qrCaptionColor))?element.qrCaptionColor:'#111111';
  return `<span class="qr-with-caption is-${position}" style="--qr-caption-gap:${gap}em;font-size:calc(${Number((size*4/3*100).toFixed(6))}cqw / var(--slide-font-reference,1920));color:${color}"><span class="qr-caption-code">${code}</span><span class="qr-caption-text" style="text-align:${align};${(element.qrCaptionFontId||element.fontId)?fontFamilyStyle({fontId:element.qrCaptionFontId||element.fontId}):''}">${escapeHtml(text)}</span></span>`;
}
function eventFieldContent(event,element){
  if(element.field==='parkpayQr')return event?.parkpayBookingUrl?qrCaptionMarkup(qrSvgMarkup(event.parkpayBookingUrl,element.qrForeground||'#111111',element.qrBackground||'#ffffff'),element):'';
  return isEventQrField(element.field)?eventQrMarkup({...element,qrKind:'event-ticket',background:element.qrBackground||'#ffffff'},event):escapeHtml(eventFieldPresentation(event,element.field,element).text);
}
function eventImageMarkup(event){
  if(event?.imageEdit&&globalThis.KioskyEventImage)return KioskyEventImage.markup(event,'cover','event-table-image event-image-crop');
  const src=String(event?.imageUrl||'').trim();
  try{if(!src||!['http:','https:'].includes(new URL(src,window.location.href).protocol)||/[\u0000-\u001f\u007f]/.test(src))return '';}catch{return '';}
  return `<img class="event-table-image" src="${escapeHtml(src)}" alt="${escapeHtml(event?.title||'Veranstaltungsbild')}" loading="lazy" decoding="async">`;
}
function eventDetailValue(event,field,options={}){
  if(!event)return '';
  if(['rescheduledAt','rescheduledDate','rescheduledTime'].includes(field)){const time=Date.parse(event.rescheduledAt||'');if(!Number.isFinite(time))return '';return new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',...(field!=='rescheduledTime'?{dateStyle:'medium'}:{}),...(field!=='rescheduledDate'?{timeStyle:'short'}:{})}).format(time);}
  if(field==='boxOfficeAvailable')return Object.hasOwn(event,field)?event[field]?'Ja':'Nein':'';
  if(field==='status')return ({draft:'Entwurf',review:'Zu prüfen',ready:'Bereit',published:'Veröffentlicht',sold_out:'Ausverkauft',postponed:'Verlegt',cancelled:'Abgesagt',ended:'Beendet',archived:'Archiviert'})[event.status]||String(event.status||'');
  if(field==='date'&&!event.date&&event.eventStart){const date=new Date(event.eventStart);if(!Number.isNaN(date.valueOf()))return new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium'}).format(date);}
  return eventFieldDisplayValue(event,field,options);
}
function eventTableFields(element){
  const defaults=['title','subtitle','date','admissionStart','eventStart','breakStart','breakEnd','eventEnd','venue','room'];
  return [...new Set((Array.isArray(element.eventDetails)?element.eventDetails:defaults).filter(field=>Object.hasOwn(eventDetailLabels,field)))];
}
function eventDetailOptions(element,field){
  const row=element.eventDetailSettings?.[field]||{},align=['left','center','right'].includes(row.align)?row.align:['left','center','right'].includes(element.align)?element.align:'left';
  return{...(row.fontId?{fontId:row.fontId}:{}),align,empty:['collapse','space','placeholder'].includes(row.empty)?row.empty:element.eventTableShowEmpty===true?'placeholder':'collapse',placeholder:String(row.placeholder??'–')};
}
function eventDetailContent(event,field,element){
  if(field==='parkpayQr')return event?.parkpayBookingUrl?qrCaptionMarkup(qrSvgMarkup(event.parkpayBookingUrl,element.qrForeground||'#111111','#ffffff'),element):'';
  if(field==='ticketQr')return eventQrMarkup({...element,qrKind:'event-ticket',qrForeground:element.qrForeground||'#111111',background:'#ffffff'},event);
  if(field==='imageUrl')return eventImageMarkup(event);
  const value=eventDetailValue(event,field,element);return String(value).trim()?escapeHtml(value):'';
}
function eventDetailRow(event,field,element){
  const options=eventDetailOptions(element,field),value=eventDetailContent(event,field,element),present=Boolean(value);
  return{...options,present,visible:present||options.empty!=='collapse',content:present?value:options.empty==='space'?'&#160;':escapeHtml(options.placeholder)||'&#160;'};
}
function eventTableMarkup(event,element={}){
  if(Array.isArray(element.eventRows)&&element.eventLayoutMode!=='details')return `<section class="event-data-table is-row-layout">${eventLayoutMarkup(event,element)}</section>`;
  const labels=element.eventTableLabels!==false;
  const rows=eventTableFields(element).map(field=>{
    const row=eventDetailRow(event,field,element);if(!row.visible)return '';
    const content=isEventQrField(field)&&(row.present||row.empty==='space')?`<span class="event-table-qr${!row.present?' event-qr-empty':''}">${row.content}</span>`:row.content;
    return `<tr data-event-table-field="${field}"${!row.present?' data-event-empty="'+row.empty+'"':''}>${labels?`<th scope="row" style="text-align:${row.align}${row.fontId?';'+fontFamilyStyle(row):''}">${!row.present&&row.empty==='space'?'&#160;':escapeHtml(eventDetailLabels[field])}</th>`:''}<td style="text-align:${row.align}${row.fontId?';'+fontFamilyStyle(row):''}">${content}</td></tr>`;
  }).join('');
  return `<section class="event-data-table">${element.eventHeading?`<strong class="event-free-heading">${escapeHtml(element.eventHeading)}</strong>`:''}<table aria-label="Veranstaltungsdaten"><tbody>${rows}</tbody></table></section>`;
}

function eventTicketsSoldOut(event){
  if(!event)return false;if(event.status==='sold_out')return true;
  const value=String(event.remainingTickets??'').trim().toLocaleLowerCase('de-DE');
  if(/\b(?:nicht|not)\s+(?:ausverkauft|sold[ _-]*out)\b/.test(value))return false;
  return /\b(?:ausverkauft|sold[ _-]*out)\b/.test(value)||/^(?:0(?:\s*(?:karten|tickets|restkarten))?|keine\s*(?:karten|tickets|restkarten))$/.test(value);
}
function eventBoxOfficeOpen(event,now=Date.now()){
  if(!event||event.boxOfficeAvailable!==true||['cancelled','ended','archived'].includes(event.status))return false;
  const opens=event.boxOfficeOpenAt?Date.parse(event.boxOfficeOpenAt):-Infinity,closes=event.eventEnd?Date.parse(event.eventEnd):Infinity;
  return opens<=now&&now<closes;
}
function eventTicketsUnavailable(event){
  return Boolean(event)&&(event.status==='cancelled'||eventTicketsSoldOut(event)||/nicht\s+verfügbar|not\s+available|unavailable|kein(?:e|en)?\s+(?:vorverkauf|karten|tickets)/i.test(String(event.remainingTickets??'')));
}
function eventTextVisible(element,event,now=Date.now()){
  if(!element.eventCondition||element.eventCondition==='always')return true;
  if(element.eventCondition==='ticket-link')return Boolean(eventTicketUrl(event));
  return eventStampVisible({stampCondition:element.eventCondition,stampField:element.eventConditionField||'ticketUrl',stampValue:element.eventConditionValue},event,now);
}
function eventTextVisibilityAttributes(element,event){
  if(element.type!=='text'||!element.eventCondition||element.eventCondition==='always')return '';
  const fields=new Set(['status','remainingTickets','ticketUrl','boxOfficeAvailable','boxOfficeOpenAt','eventEnd','eventStart','rescheduledAt','date',element.eventConditionField]);
  const snapshot=event?Object.fromEntries([...fields].filter(field=>Object.hasOwn(eventDetailLabels,field)&&!isEventQrField(field)).map(field=>[field,event[field]])):null;
  const config={element:{eventCondition:element.eventCondition,eventConditionField:element.eventConditionField,eventConditionValue:element.eventConditionValue},event:snapshot};
  return `${hiddenEventValueAttributes(eventTextVisible(element,event))} data-event-text-condition="${escapeHtml(encodeURIComponent(JSON.stringify(config)))}"`;
}
const eventTextConditionCache=new WeakMap();
function updateEventTextVisibility(root,now=Date.now()){
  root.querySelectorAll('[data-event-text-condition]').forEach(node=>{try{
    const encoded=node.dataset.eventTextCondition;let config=eventTextConditionCache.get(node);if(!config||config.encoded!==encoded){config={...JSON.parse(decodeURIComponent(encoded)),encoded};eventTextConditionCache.set(node,config);}
    const visible=eventTextVisible(config.element,config.event,now),wasHidden=node.dataset.eventValueMissing==='true';
    if(visible===!wasHidden)return;if(visible){node.removeAttribute('data-event-value-missing');node.removeAttribute('aria-hidden');if(node.dataset.autoFont==='true'&&node.parentElement)scheduleAutomaticTextFit(node.parentElement);}else{node.dataset.eventValueMissing='true';node.setAttribute('aria-hidden','true');}
  }catch{node.dataset.eventValueMissing='true';node.setAttribute('aria-hidden','true');}});
}
function eventStampVisible(element,event,now=Date.now()){
  if(!event)return false;const mode=element.stampCondition||'sold-out';
  if(mode==='always')return true;if(mode==='sold-out')return eventTicketsSoldOut(event);if(mode==='not-sold-out')return Boolean(event.remainingTickets)&&!eventTicketsSoldOut(event);
  if(mode==='postponed')return event.status==='postponed';if(mode==='cancelled')return event.status==='cancelled';if(mode==='box-office')return event.boxOfficeAvailable===true;
  if(mode==='box-office-open')return eventBoxOfficeOpen(event,now);if(mode==='box-office-closed')return !eventBoxOfficeOpen(event,now);
  if(mode==='tickets-unavailable')return eventTicketsUnavailable(event);if(mode==='tickets-available')return !eventTicketsUnavailable(event)&&Boolean(String(event.remainingTickets??'').trim()||eventTicketUrl(event));
  const field=element.stampField||'remainingTickets';if(!Object.hasOwn(eventDetailLabels,field)||field==='ticketQr')return false;
  if(field==='ticketUrl'&&['field-empty','field-not-empty'].includes(mode))return mode==='field-not-empty'?Boolean(eventTicketUrl(event)):!eventTicketUrl(event);
  const values=[String(event[field]??''),String(eventDetailValue(event,field))].map(value=>value.trim().toLocaleLowerCase('de-DE')),value=values[1],expected=String(element.stampValue||'').trim().toLocaleLowerCase('de-DE');
  if(mode==='field-not-empty')return value!=='';if(mode==='field-empty')return value==='';if(mode==='field-equals')return values.includes(expected);if(mode==='field-contains')return expected!==''&&values.some(value=>value.includes(expected));return false;
}
function eventPlaceholderField(name){return Object.hasOwn(eventDetailLabels,name)?name:Object.keys(eventDetailLabels).find(field=>eventDetailLabels[field].toLocaleLowerCase('de-DE')===name.toLocaleLowerCase('de-DE'));}
function eventStampText(element,event){
  return String(element.text||'AUSVERKAUFT').replace(/\{\{([^{}\n]+)\}\}|\{([^{}\n]+)\}/g,(placeholder,double,single)=>{
    const field=eventPlaceholderField(String(double??single).trim());
    if(!field||field==='ticketQr')return placeholder;
    return String(eventDetailValue(event,field,element)??'').trim();
  });
}
function eventStampMarkup(element,event,preview=false){
  const visible=eventStampVisible(element,event);if(!visible&&!preview&&!['box-office-open','box-office-closed'].includes(element.stampCondition))return '';
  const text=preview&&!event?String(element.text||'AUSVERKAUFT'):eventStampText(element,event);if(!text.trim())return '';
  const color=/^#[0-9a-f]{6}$/i.test(String(element.color))?element.color:'#b91c1c',ink=/^#[0-9a-f]{6}$/i.test(String(element.stampTextColor))?element.stampTextColor:'#ffffff';
  return `<div class="event-stamp ${element.stampStyle==='solid'?'is-solid':''} ${preview&&!visible?'is-condition-inactive':''}" style="--stamp-color:${color};--stamp-ink:${ink}"><span>${escapeHtml(text)}</span>${preview&&!visible?'<small>Vorschau · Bedingung nicht erfüllt</small>':''}</div>`;
}

function eventLayoutId(prefix='row'){return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;}
function eventLayoutNumber(value,fallback,min=0,max=6){const number=Number(value);return value==null||value===''||!Number.isFinite(number)?fallback:Math.max(min,Math.min(max,number));}
function eventLayoutTokens(text,previous=[]){
  const pools=new Map();for(const token of previous)if(token.type==='field'){const list=pools.get(token.field)||[];list.push(token);pools.set(token.field,list);}
  const tokens=[];let cursor=0;const pattern=/\{\{([^{}\n]+)\}\}/g;
  for(const match of String(text).slice(0,8000).matchAll(pattern)){
    if(match.index>cursor)tokens.push({id:eventLayoutId('text'),type:'text',text:text.slice(cursor,match.index)});
    const name=match[1].trim(),field=eventPlaceholderField(name);
    const previousToken=field?pools.get(field)?.shift():null;tokens.push(field?{...previousToken,id:previousToken?.id||eventLayoutId('field'),type:'field',field}:{id:eventLayoutId('text'),type:'text',text:match[0]});cursor=match.index+match[0].length;
  }
  if(cursor<String(text).length)tokens.push({id:eventLayoutId('text'),type:'text',text:String(text).slice(cursor,8000)});
  return tokens;
}
function eventLayoutText(row){return(row.tokens||[]).map(token=>token.type==='field'?`{{${eventDetailLabels[token.field]||token.field}}}`:String(token.text||'')).join('');}
function eventLayoutAddAt(row,start,end,addition){
  const text=eventLayoutText(row);start=Math.max(0,Math.min(text.length,start));end=Math.max(start,Math.min(text.length,end));let cursor=0;
  const spans=row.tokens.map(token=>{const length=eventLayoutText({tokens:[token]}).length,span={token,start:cursor,end:cursor+length};cursor+=length;return span;});
  for(const span of spans)if(span.token.type==='field'){
    if(start===end&&start>span.start&&start<span.end)start=end=span.end;
    else if(start<span.end&&end>span.start){start=Math.min(start,span.start);end=Math.max(end,span.end);}
  }
  const previous=spans.filter(span=>span.token.type!=='field'||span.end<=start||span.start>=end).map(span=>span.token),marker=`\uE000${eventLayoutId('insert')}\uE001`,insert=typeof addition==='string'?addition:marker;
  if(text.length-(end-start)+(typeof addition==='string'?addition.length:eventLayoutText({tokens:[addition]}).length)>8000)return null;
  let tokens=eventLayoutTokens(text.slice(0,start)+insert+text.slice(end),previous);
  if(typeof addition!=='string')tokens=tokens.flatMap(token=>{if(token.type!=='text'||!token.text.includes(marker))return[token];const [before,after]=token.text.split(marker);return[...(before?[{id:eventLayoutId('text'),type:'text',text:before}]:[]),addition,...(after?[{id:eventLayoutId('text'),type:'text',text:after}]:[])];});
  return tokens.length<=100?tokens:null;
}

function eventLayoutRowsFromDetails(element){
  const table=element.type==='event-table';return (table?eventTableFields(element):eventDetailsForElement(element)).map(field=>{const options=eventDetailOptions(element,field),label=!table&&!['title','subtitle','date','ticketQr','imageUrl'].includes(field)?`${eventDetailLabels[field]}: `:'';return{id:eventLayoutId(),align:options.align,empty:'collapse',scale:table||field==='title'?100:field==='subtitle'||field==='date'?70:55,tokens:[{id:eventLayoutId('field'),type:'field',field,...(options.fontId?{fontId:options.fontId}:{}),prefix:label,empty:options.empty,placeholder:options.placeholder}]};});
}
function eventLayoutTokenStyle(token,element,row){
  const styles=[];if(token.fontId)styles.push(fontFamilyStyle(token));if(token.fontSize!=null&&token.fontSize!==''){const size=eventLayoutNumber(token.fontSize,24,.5,1000),base=eventLayoutNumber(element.fontSize,32,.5,1000)*(element.fontSizeUnit==='pt'?4/3:1),scale=eventLayoutNumber(row.scale,100,25,250)/100;styles.push(`font-size:${Number((size*4/3/base/scale).toFixed(6))}em`);}
  if(['300','400','500','600','700','800','900'].includes(String(token.fontWeight)))styles.push(`font-weight:${token.fontWeight}`);
  if(token.italic===true)styles.push('font-style:italic');if(token.underline===true)styles.push('text-decoration:underline');
  if(/^#[0-9a-f]{6}$/i.test(String(token.color)))styles.push(`color:${token.color}`);
  if(token.width!=null&&token.width!=='')styles.push(`width:${eventLayoutNumber(token.width,100,1,100)}%`);
  if(['left','center','right'].includes(token.align))styles.push(`text-align:${token.align}`);
  for(const [key,property] of [['gapBefore','padding-inline-start'],['gapAfter','padding-inline-end'],['gapBelow','margin-bottom']])if(token[key]!=null&&token[key]!=='')styles.push(`${property}:${eventLayoutNumber(token[key],0,0,6)}em`);
  if(styles.length)styles.push('display:inline-block','box-sizing:border-box','max-width:100%','min-width:0','vertical-align:top');
  return styles.join(';');
}
function eventLayoutMarkup(event,element){
  const gap=eventLayoutNumber(element.eventRowGap,.35),lineHeight=eventLayoutNumber(element.eventRowLineHeight,1.2,.7,4);
  const rows=element.eventRows.slice(0,50).flatMap((row,index)=>{
    if(!row||!Array.isArray(row.tokens))return[];
    let hasFields=false,fieldVisible=false,textVisible=false,hiddenTicketCaption=false;
    const content=row.tokens.slice(0,100).map(token=>{
      if(token?.type!=='field'){const text=String(token?.text||'').slice(0,8000);textVisible||=Boolean(text.trim());return `<span class="event-layout-token event-layout-text"${token.fontId?` style="${fontFamilyStyle(token)}"`:''}>${escapeHtml(text)}</span>`;}
      if(!Object.hasOwn(eventDetailLabels,token.field))return '';
      hasFields=true;const defaults=eventDetailOptions(element,token.field),empty=['collapse','space','placeholder'].includes(token.empty)?token.empty:defaults.empty,value=eventDetailContent(event,token.field,isEventQrField(token.field)?{...element,...token}:element),present=Boolean(value),placeholder=String(token.placeholder??defaults.placeholder).slice(0,2000);
      const missingCaption=!present&&isEventQrField(token.field)&&Boolean(String(token.qrCaption||element.qrCaption||'').trim());hiddenTicketCaption||=missingCaption;
      if(!present&&(empty==='collapse'||missingCaption))return '';
      fieldVisible=true;
      const media=isEventQrField(token.field)||token.field==='imageUrl',body=present?value:empty==='space'?'&#160;':escapeHtml(placeholder)||'&#160;';
      const inner=media&&present||isEventQrField(token.field)&&empty==='space'?`<span class="event-layout-media${isEventQrField(token.field)?' event-layout-qr':''}${!present?' event-qr-empty':''}">${body}</span>`:body;
      return `<span class="event-layout-token" data-event-layout-field="${token.field}" style="${eventLayoutTokenStyle(token,element,row)}"${!present?` data-event-empty="${empty}"`:''}>${present||empty==='placeholder'?escapeHtml(String(token.prefix||'').slice(0,2000)):''}${element.type==='event-table'&&element.eventTableLabels!==false&&token.label!==false&&!['ticketQr','imageUrl'].includes(token.field)&&present?`<b class="event-layout-field-label">${escapeHtml(eventDetailLabels[token.field])}: </b>`:''}${inner}${present||empty==='placeholder'?escapeHtml(String(token.suffix||'').slice(0,2000)):''}</span>`;
    }).join('');
    const present=hasFields?fieldVisible:textVisible,empty=['space','placeholder'].includes(row.empty)?row.empty:'collapse';
    if(!present&&(empty==='collapse'||hiddenTicketCaption))return[];
    const align=['left','center','right'].includes(row.align)?row.align:['left','center','right'].includes(element.align)?element.align:'left',after=eventLayoutNumber(row.gapAfter,gap),scale=eventLayoutNumber(row.scale,100,25,250)/100;
    return [`<div class="event-layout-row" data-event-layout-row="${escapeHtml(String(row.id||index))}"${!present?` data-event-empty="${empty}"`:''} style="text-align:${align};margin-bottom:${after}em;font-size:${scale}em;line-height:${lineHeight};min-height:${lineHeight}em">${present?content:empty==='space'?'&#160;':escapeHtml(String(row.emptyText||'–'))}</div>`];
  });
  return `${element.eventHeading?`<small class="event-free-heading">${escapeHtml(element.eventHeading)}</small>`:''}<div class="event-row-layout">${rows.join('')}</div>`;
}

function eventDetailsForElement(element){
  return Array.isArray(element.eventDetails)?element.eventDetails.filter(field=>Object.hasOwn(eventDetailLabels,field)):['title',...(element.showDate?['date']:[]),...(element.showTime===false?[]:['admissionStart','eventStart','breakStart','breakEnd','eventEnd'])];
}
function eventWelcomeBlockMarkup(event,fallbackTitle='Veranstaltung',options={}){
  if(Array.isArray(options.eventRows)&&options.eventLayoutMode!=='details')return eventLayoutMarkup(event,options);
  const fields=eventDetailsForElement(options),custom=Array.isArray(options.eventDetails),heading=options.eventHeading??'Herzlich willkommen zu';
  if(!custom){
    const time=field=>eventFieldDisplayValue(event,field,options),pauseStart=time('breakStart'),pauseEnd=time('breakEnd');
    const pause=pauseStart&&pauseEnd&&pauseStart!==pauseEnd?`${pauseStart}–${pauseEnd}`:pauseStart||pauseEnd||'–';
    const schedule=[['Einlass',time('admissionStart')||'–'],['Beginn',time('eventStart')||'–'],['Pause',pause],['Ende',time('eventEnd')||'–']].map(([label,value])=>`<b>${label}:</b> ${escapeHtml(value)}`).join(' · ');
    const date=options.showDate?eventFieldDisplayValue(event,'date'):'';
    return `${heading?`<small class="event-free-heading">${escapeHtml(heading)}</small>`:''}<strong>${escapeHtml(event?.title||fallbackTitle)}</strong>${date?`<em>${escapeHtml(date)}</em>`:''}${options.showTime===false?'':`<span>${schedule}</span>`}`;
  }
  const parts=fields.map(field=>{
    const row=eventDetailRow(event,field,options);if(!row.visible)return '';
    const attrs=`data-event-detail-output="${field}" style="text-align:${row.align}${row.fontId?';'+fontFamilyStyle(row):''}"${!row.present?' data-event-empty="'+row.empty+'"':''}`;
    if(!row.present&&isEventQrField(field)&&row.empty==='space')return `<div class="event-detail-media" ${attrs}><span class="event-table-qr event-qr-empty">&#160;</span></div>`;
    if(!row.present)return `<span class="event-detail-line event-detail-empty" ${attrs}>${row.empty==='space'?'':`<b>${escapeHtml(eventDetailLabels[field])}:</b> `}${row.content}</span>`;
    if(field==='imageUrl'||isEventQrField(field))return `<div class="event-detail-media" ${attrs}>${isEventQrField(field)?`<span class="event-table-qr">${row.content}</span>`:row.content}</div>`;
    if(field==='title')return `<strong ${attrs}>${row.content}</strong>`;
    if(field==='subtitle'||field==='date')return `<em ${attrs}>${row.content}</em>`;
    return `<span class="event-detail-line" ${attrs}><b>${escapeHtml(eventDetailLabels[field])}:</b> ${row.content}</span>`;
  });
  return `${heading?`<small class="event-free-heading">${escapeHtml(heading)}</small>`:''}${parts.join('')}`;
}

// Coalesce high-frequency input and resize notifications into one frame.
function createFrameTask(callback) {
  let frame=null,latest;
  const run=()=>{frame=null;const value=latest;latest=undefined;callback(value);};
  const schedule=value=>{latest=value;if(frame===null)frame=requestAnimationFrame(run);};
  schedule.flush=()=>{if(frame!==null){cancelAnimationFrame(frame);run();}};
  schedule.cancel=()=>{if(frame!==null)cancelAnimationFrame(frame);frame=null;latest=undefined;};
  return schedule;
}

function fitAutomaticText(root=document){
  root.querySelectorAll?.('[data-auto-font="true"]').forEach(node=>{
    const outer=node.classList.contains('canvas-element')||node.classList.contains('player-layout-element');
    const container=outer?node:node.parentElement;
    const target=outer?(node.querySelector('.canvas-text-content,.canvas-event-content,.event-data-table,.canvas-countdown,.weather-mini-widget,.player-countdown span')||node):node;
    if(!container||!target||container.clientWidth<2||container.clientHeight<2)return;
    const surface=node.closest('.slide-editor-canvas,.player-layout-slide,.slide-thumb-surface');
    const scale=node.dataset.autoFontResponsive==='true'&&surface?surface.clientWidth/(Number(getComputedStyle(surface).getPropertyValue('--slide-font-reference'))||1920):1;
    const minimum=Math.max(.1,6*scale),maximum=Math.max(minimum,Number(node.dataset.autoFontMax||72)*scale);
    const ticker=node.classList.contains('type-ticker')||Boolean(node.querySelector('.player-slide-ticker,.canvas-ticker'));
    const apply=size=>{if(outer)node.style.fontSize=`${size}px`;else node.style.fontSize=`${size}px`;};
    const fits=()=>target.scrollHeight<=container.clientHeight+1&&(ticker||target.scrollWidth<=container.clientWidth+1);
    let low=minimum,high=maximum,best=minimum;
    for(let iteration=0;iteration<10&&high-low>.25;iteration+=1){const middle=(low+high)/2;apply(middle);if(fits()){best=middle;low=middle;}else high=middle;}
    apply(best);
  });
}
const typographyObservers=new WeakMap();
const typographyTasks=new WeakMap();
document.fonts?.addEventListener?.('loadingdone',()=>scheduleAutomaticTextFit(document));
function scheduleAutomaticTextFit(root=document){
  if(root.isConnected===false)return;
  let task=typographyTasks.get(root);
  if(!task){
    task=createFrameTask(()=>{if(root.isConnected!==false)fitAutomaticText(root);});
    typographyTasks.set(root,task);
  }
  if(document.fonts?.status==='loading'&&!task.fontsPending){task.fontsPending=true;document.fonts.ready.then(()=>{task.fontsPending=false;if(typographyTasks.get(root)===task)task();}).catch(()=>{task.fontsPending=false;});}
  if(root.matches?.('.slide-editor-canvas,.player-layout-slide')&&!typographyObservers.has(root)&&typeof ResizeObserver!=='undefined'){
    const observer=new ResizeObserver(()=>{task();if(root.id==='slide-editor-canvas')positionEditorTransformControls(root);});observer.observe(root);typographyObservers.set(root,observer);
  }
  task();
}


  const arrowGlyph=direction=>({up:'↑',down:'↓',left:'←',right:'→','up-left':'↖','up-right':'↗','down-left':'↙','down-right':'↘','stairs-up-left':'▰↖','stairs-up-right':'▰↗','stairs-down-left':'▰↙','stairs-down-right':'▰↘'}[direction]||'→');

  const playerContrastColor=settings=>{const colors=[settings?.background?.color1||'#17342b',settings?.background?.mode==='gradient'?(settings?.background?.color2||'#315b49'):null].filter(Boolean),values=colors.map(hex=>{const clean=hex.replace('#',''),rgb=[0,2,4].map(index=>parseInt(clean.slice(index,index+2),16)||0);return rgb.reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);});return values.reduce((a,b)=>a+b,0)/values.length>145?'#111111':'#ffffff';};
  const playerRowColor=(row,settings)=>row?.colorMode==='custom'?(row.color||'#ffffff'):playerContrastColor(settings);
  const wayfindingCell=(cell,event,color)=>{
    if(!cell||cell.kind==='empty')return '';
    const colorStyle=`color:${color}`,auto=automaticFontAttributes(cell);
    if(cell.kind==='image')return cell.src?`<img class="wf-cropped-image" src="${escapeHtml(cell.src)}" alt="" style="object-fit:${escapeHtml(cell.imageFit||'cover')};object-position:${Number(cell.imageX??50)}% ${Number(cell.imageY??50)}%;transform:scale(${Number(cell.imageZoom||100)/100})">`:'';
    if(cell.kind==='arrow')return `<span class="wf-arrow-image" style="${escapeHtml(colorStyle)};transform:scale(${wayfindingArrowZoom(cell)/100});--arrow-mask:url('${escapeHtml(assetUrl(`/media/arrows/${['up','down','left','right','up-left','up-right','down-left','down-right','stairs-up-left','stairs-up-right','stairs-down-left','stairs-down-right'].includes(cell.direction)?cell.direction:'right'}.svg`))}')" role="img" aria-label="${arrowGlyph(cell.direction)}"></span>`;
    if(cell.kind==='iframe')return cell.src?`<iframe src="${escapeHtml(safeEmbedUrl(cell.src))}" title="Eingebettete Website"></iframe>`:'';
    if(cell.kind==='countdown'){const countdown=wayfindingCountdown(cell,event);return `<span class="wf-countdown" ${auto} ${hiddenEventValueAttributes(!countdownHidden(countdown))} style="${escapeHtml(colorStyle)};${countdownFontStyle(cell)}" data-wayfinding-countdown="${escapeHtml(encodeURIComponent(JSON.stringify(countdown)))}">${escapeHtml(countdown.prefix)}${countdownText(countdown)}${escapeHtml(countdown.suffix)}</span>`;}
    if(cell.kind==='event-field'){const presentation=eventFieldPresentation(event,cell.eventField,cell);return `<span class="wf-text" ${auto} ${hiddenEventValueAttributes(presentation.present)} style="${escapeHtml(colorStyle)};${textFontStyle(cell,42)}">${escapeHtml(presentation.text)}</span>`;}
    const styles={hero:'clamp(30px,5vw,82px)',heading:'clamp(24px,4vw,64px)',subheading:'clamp(20px,3vw,48px)',body:'clamp(16px,2.2vw,34px)',subtitle:'clamp(14px,1.8vw,28px)',label:'clamp(12px,1.4vw,22px)',note:'clamp(10px,1.1vw,18px)'};
    return `<span class="wf-text ${cell.underline?'is-underlined':''}" ${auto} style="${escapeHtml(colorStyle)};${textFontStyle(cell,textStylePixels(cell),styles[cell.textStyle]||styles.body)};text-align:${escapeHtml(cell.align||'left')};font-weight:${cell.bold||['hero','heading'].includes(cell.textStyle)?700:400}">${escapeHtml(cell.text||'')}</span>`;
  };
const overlayClockFormatters=new Map();
function overlayClockTime(context={},timestamp=Date.now()) {
  for(const zone of [context?.clockTimezone,context?.weatherLocation?.timezone,context?.timezone,'Europe/Berlin']){
    if(typeof zone!=='string'||!zone.trim())continue;
    try{
      let formatter=overlayClockFormatters.get(zone);
      if(!formatter){formatter=new Intl.DateTimeFormat('de-DE',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(overlayClockFormatters.size>=32)overlayClockFormatters.delete(overlayClockFormatters.keys().next().value);overlayClockFormatters.set(zone,formatter);}
      return formatter.format(new Date(timestamp));
    }catch{/* Fall back to the next configured time zone. */}
  }
  return '–';
}
function overlayClockScale(clock){const scale=Number(clock?.scale??100);return (Number.isFinite(scale)?Math.max(50,Math.min(300,scale)):100)/100;}

  const playerWayfindingMarkup=(element,event,settings)=>{const rows=(element.rows||[]).map((row,index)=>{const rowColor=playerRowColor(row,settings),left=wayfindingCell(row.left,event,rowColor),center=wayfindingCell(row.center,event,rowColor),right=wayfindingCell(row.right,event,rowColor),centerClass=!left&&!right&&row.expandCenter?' center-full':left&&!right?' center-to-right':'';const cells=centerClass===' center-full'?`<div class="wayfinding-cell is-center center-full">${center}</div>`:`${left?`<div class="wayfinding-cell">${left}</div>`:'<div></div>'}<div class="wayfinding-cell is-center${centerClass}">${center}</div>${right&&!centerClass?`<div class="wayfinding-cell">${right}</div>`:!centerClass?'<div></div>':''}`;return `<div class="wayfinding-row ${index&&row.separator?'has-separator':''}" style="color:${escapeHtml(rowColor)}">${cells}</div>`;}).join('');const logo=element.logo?.src?`<div class="wayfinding-overlay ${escapeHtml(element.logo.position||'top-left')} overlay-${escapeHtml(element.logo.theme||'none')}"><img src="${escapeHtml(element.logo.src)}" alt="Logo"></div>`:'';const clock=element.clock?.enabled?`<div class="wayfinding-overlay wayfinding-clock ${escapeHtml(element.clock.position||'bottom-right')} is-readable" style="--clock-scale:${overlayClockScale(element.clock)};${fontFamilyStyle(element.clock)}">${overlayClockTime()}</div>`:'';return `<div class="wayfinding-canvas" style="--wayfinding-bg:${escapeHtml(element.background||'#17342b')}">${rows}${logo}${clock}</div>`;};
  const elementMarkup=(element,event,settings)=>{const style=`left:${Number(element.x||0)}%;top:${Number(element.y||0)}%;width:${Number(element.width||40)}%;height:${Number(element.height||20)}%;background:${element.background||'transparent'};color:${element.color||'#fff'};${textFontStyle(element,32)};text-align:${element.align||'left'};transform:rotate(${Number(element.rotation||0)}deg);opacity:${Number(element.opacity??100)/100};padding:${Number(element.padding||0)}px;border-radius:${Number(element.radius||0)}px;font-weight:${Number(element.fontWeight||400)};line-height:${Number(element.lineHeight||1.08)};letter-spacing:${Number(element.letterSpacing||0)}px`;if(element.type==='wayfinding')return `<div class="player-layout-element" style="${escapeHtml(style)}">${playerWayfindingMarkup(element,event,settings)}</div>`;if(element.type==='ticker'){const duration=Math.max(3,Math.min(60,Number(element.tickerDuration||15))),direction=element.tickerDirection==='right'?'is-right':'';return`<div class="player-layout-element" style="${escapeHtml(style)}"><div class="player-slide-ticker ${direction}" style="--ticker-duration:${duration}s"><div class="ticker-track">${tickerItemsMarkup(element)}</div></div></div>`;}if(element.type==='weather')return`<div class="player-layout-element" style="${escapeHtml(style)}">${weatherElementMarkup(element)}</div>`;if(element.type==='qr-code')return`<div class="player-layout-element player-qr-code" ${hiddenEventValueAttributes(element.qrKind!=='event-ticket'||Boolean(eventTicketUrl(event)))} style="${escapeHtml(style)}">${eventQrMarkup(element,event)}</div>`;if(element.type==='countdown'){const countdown=resolveEventCountdown(element,event);return`<div class="player-layout-element player-countdown" ${hiddenEventValueAttributes(!countdownHidden(countdown))} style="${escapeHtml(style)}" data-slide-countdown data-countdown-event="${escapeHtml(encodeURIComponent(JSON.stringify(event||null)))}" data-countdown-element="${escapeHtml(encodeURIComponent(JSON.stringify(element)))}"><span>${escapeHtml(element.prefix||'')}${countdownText(countdown)}${escapeHtml(element.suffix||'')}</span></div>`;}if(element.type==='image'){const src=element.src||event?.imageUrl||'',present=Boolean(element.src||event?.imageUrl);return `<div class="player-layout-element${element.menuPdfImage?' player-pdf-page':''}" ${hiddenEventValueAttributes(present)} style="${escapeHtml(style)}">${mediaContentMarkup(!element.src&&event?.imageEdit?{...element,eventImageEdit:event.imageEdit}:element,src,false,element.menuPdfImage?'data-menu-pdf-page':'')}</div>`;}if(element.type==='video')return `<div class="player-layout-element" style="${escapeHtml(style)}">${mediaContentMarkup(element,element.src||'',true,`autoplay loop ${element.muted!==false?'muted':''} data-trim-start="${Number(element.trimStart||0)}" data-trim-end="${Number(element.trimEnd||0)}"`)}</div>`;if(element.type==='web')return `<div class="player-layout-element" style="${escapeHtml(style)}"><iframe src="${escapeHtml(safeEmbedUrl(element.src))}" title="Externer Inhalt"></iframe></div>`;if(element.type==='event-field'){const presentation=eventFieldPresentation(event,element.field,element);return `<div class="player-layout-element player-dynamic-field${isEventQrField(element.field)?' player-qr-code':''}" ${hiddenEventValueAttributes(presentation.present)} style="${escapeHtml(style)}">${eventFieldContent(event,element)}</div>`;}if(element.type==='event-stamp')return `<div class="player-layout-element player-event-stamp" ${!eventStampText(element,event).trim()?hiddenEventValueAttributes(false):['box-office-open','box-office-closed'].includes(element.stampCondition)?eventTextVisibilityAttributes({type:'text',eventCondition:element.stampCondition},event):hiddenEventValueAttributes(eventStampVisible(element,event))} style="${escapeHtml(style)}">${eventStampMarkup(element,event)}</div>`;if(element.type==='seasonal-overlay')return `<div class="player-layout-element seasonal-player-element" style="${escapeHtml(style)}">${KioskySeasonal.markup(element)}</div>`;if(element.type==='event-overview')return `<div class="player-layout-element player-event-overview" style="${escapeHtml(style)}">${eventOverviewMarkup(element)}</div>`;if(element.type==='event-table')return `<div class="player-layout-element player-event-table" ${hiddenEventValueAttributes(Boolean(event))} style="${escapeHtml(style)}">${eventTableMarkup(event,element)}</div>`;if(element.type==='event')return `<div class="player-layout-element player-event-block" ${hiddenEventValueAttributes(Boolean(event))} style="${escapeHtml(style)}">${eventWelcomeBlockMarkup(event,element.text||'Veranstaltung',element)}</div>`;return `<div class="player-layout-element" ${eventTextVisibilityAttributes(element,event)} style="${escapeHtml(style)}">${element.type==='text'?`<div class="slide-rich-text">${slideTextMarkup(element)}</div>`:escapeHtml(element.text||'')}</div>`;};
  const playerSettingsMarkup=settings=>{if(!settings)return'';const background=settings.background||{},backgroundStyle=background.mode==='image'&&background.imageSrc?`background-image:url('${background.imageSrc}');background-size:${Number(background.imageZoom||100)}% auto;background-position:${Number(background.imageX??50)}% ${Number(background.imageY??50)}%;background-repeat:no-repeat;background-color:${background.color1||'#17342b'}`:background.mode==='gradient'?`background:linear-gradient(${background.direction||'135deg'},${background.color1||'#17342b'},${background.color2||'#315b49'})`:`background:${background.color1||'#17342b'}`,logoSettings=settings.logo||{},naturalWidth=Math.max(1,Number(logoSettings.naturalWidth||400)),naturalHeight=Math.max(1,Number(logoSettings.naturalHeight||160)),baseWidth=Math.max(4,Math.min(80,Number(logoSettings.widthPercent||naturalWidth/1920*100))),logoWidth=Math.max(2,Math.min(90,baseWidth*Number(logoSettings.scale||100)/100));const logo=logoSettings.src?`<div class="slide-global-overlay slide-logo ${escapeHtml(logoSettings.position||'top-left')} overlay-${escapeHtml(logoSettings.theme||'none')}" style="width:${logoWidth}%;--logo-aspect:${naturalWidth}/${naturalHeight}"><img src="${escapeHtml(logoSettings.src)}" alt="Logo"></div>`:'';const clock=settings.clock?.enabled?`<div class="slide-global-overlay slide-clock ${escapeHtml(settings.clock.position||'bottom-right')} clock-${escapeHtml(settings.clock.theme||'dark')}" style="--clock-scale:${overlayClockScale(settings.clock)};${fontFamilyStyle(settings.clock)}">${overlayClockTime()}</div>`:'';return`<div class="slide-global-background" style="${escapeHtml(backgroundStyle)}"></div>${logo}${clock}`;};

function playbackItemElements(item,orientation) {
  const documentData=item?.slide?.document||{},responsive=documentData.responsiveLayouts;
  return item?.slide?.orientation==='auto'&&Array.isArray(responsive?.[orientation])?responsive[orientation]:documentData.elements||[];
}

let pdfPresentationPromise;
function applyPlaybackPdfBackground(slide,documentData) {
  if(!documentData?.menuPdf)return;
  const image=slide.querySelector('img[data-menu-pdf-page]');if(!image)return;
  const target=slide.querySelector('.slide-global-background')||slide;
  pdfPresentationPromise ||= import(assetUrl(`/pdf-import.js?v=${encodeURIComponent(appAssetVersion)}`));
  void pdfPresentationPromise.then(module=>module.applyPdfPageBackground(image,target,documentData.settings?.background,()=>slide.contains(image))).catch(()=>{});
}

const playbackTransitions=new WeakMap();
function finishPlaybackTransition(slide){
  const transition=playbackTransitions.get(slide);if(!transition)return;
  playbackTransitions.delete(slide);cancelAnimationFrame(transition.frame);clearTimeout(transition.timer);clearTimeout(transition.readyTimer);transition.readyCleanup?.forEach(cleanup=>cleanup());
  if(transition.outgoing){releasePlaybackMedia(transition.outgoing);transition.outgoing.remove();}
}
function playerBackgroundColor(display){return /^#[0-9a-f]{6}$/i.test(String(display?.playerBackgroundColor||''))?display.playerBackgroundColor:'#000000';}
function applyPlayerBackground(display,root=document.querySelector('.display-player')){if(root)root.style.setProperty('--player-background',playerBackgroundColor(display));}
function preparePlaybackTransition(slide,animate,elapsedMs){
  finishPlaybackTransition(slide);
  const active=animate&&elapsedMs<450&&slide.dataset.transition!=='none'&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let outgoing=null;
  if(active&&slide.childNodes.length){
    // Keep the old tree attached: moving an iframe would reload its browsing context.
    outgoing=slide;const incoming=slide.cloneNode(false),left=slide.offsetLeft,top=slide.offsetTop,width=slide.clientWidth,height=slide.clientHeight;
    outgoing.removeAttribute('id');outgoing.className='player-layout-slide player-outgoing-slide is-visible';outgoing.setAttribute('aria-hidden','true');outgoing.inert=true;
    Object.assign(outgoing.style,{position:'absolute',left:`${left}px`,top:`${top}px`,width:`${width}px`,height:`${height}px`,margin:'0',opacity:'1',transform:'none',transition:'none',transitionDelay:'',zIndex:'0',pointerEvents:'none'});
    outgoing.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
    outgoing.querySelectorAll('video,audio').forEach(media=>{media.muted=true;});globalThis.KioskyVideoOptions?.mute(outgoing);
    outgoing.parentElement.insertBefore(incoming,outgoing);slide=incoming;
  }
  releasePlaybackMedia(slide);slide.style.transition='none';slide.classList.remove('is-visible');slide.style.transitionDelay='';
  return{slide,active,outgoing,frame:0,timer:0};
}

function releasePlaybackMedia(root) {
  if(!root)return;
  if(typeof playbackTransitions!=='undefined')finishPlaybackTransition(root);
  if(typeof typographyObservers!=='undefined'){typographyObservers.get(root)?.disconnect();typographyObservers.delete(root);}
  if(typeof typographyTasks!=='undefined'){typographyTasks.get(root)?.cancel();typographyTasks.delete(root);}
  root.querySelectorAll('video,audio').forEach(media=>{
    try{media.pause();media.removeAttribute('src');media.querySelectorAll('source').forEach(source=>source.removeAttribute('src'));media.load();}catch{/* Continue releasing the remaining decoders. */}
  });
  root.querySelectorAll('iframe').forEach(frame=>{try{frame.removeAttribute('srcdoc');frame.src='about:blank';}catch{/* The removed frame is still disposed by the browser. */}});
}

function renderPlaybackSlide(slide,display,item,orientation,animate=true,elapsedMs=0,matrixMode=false) {
  if(!item)return;const transition=preparePlaybackTransition(slide,animate,elapsedMs);slide=transition.slide;const elements=playbackItemElements(item,orientation),settings=item.slide.document?.settings;slide.dataset.slideOrientation=item.slide.orientation||'landscape';slide.dataset.renderOrientation=orientation;display?.classList.toggle('display-player-portrait',orientation==='portrait');display?.classList.toggle('display-player-landscape',orientation==='landscape');const designed=Boolean(settings)||elements.some(element=>element.type==='wayfinding');display?.classList.toggle('has-slide-design',designed||matrixMode);slide.innerHTML=playerSettingsMarkup(settings)+elements.map(element=>elementMarkup(element,item.event,settings)).join('')||`<div class="player-empty-channel"><strong>${escapeHtml(item.slide.name)}</strong></div>`;KioskyMediaPlacement.hydrate(slide);slide.querySelectorAll('.player-layout-element').forEach((node,index)=>{const element=elements[index];if(element?.autoFontSize){node.dataset.autoFont='true';node.dataset.autoFontMax=element.fontSizeUnit==='pt'?'320':'240';if(element.responsiveText)node.dataset.autoFontResponsive='true';}});scheduleAutomaticTextFit(slide);applyPlaybackPdfBackground(slide,item.slide.document);slide.querySelectorAll('video[data-trim-start]').forEach(video=>{const start=Number(video.dataset.trimStart||0),end=Number(video.dataset.trimEnd||0),synchronizedStart=()=>{const segmentDuration=end>start?end-start:Math.max(0,Number(video.duration||0)-start);video.currentTime=start+(segmentDuration>0?(elapsedMs/1000)%segmentDuration:0);};video.addEventListener('loadedmetadata',synchronizedStart);if(video.readyState>=1)synchronizedStart();video.addEventListener('timeupdate',()=>{if(end>start&&video.currentTime>=end)video.currentTime=start;});});if(transition.active){
    slide.style.transitionDelay=elapsedMs>0?`${-Math.min(450,elapsedMs)}ms`:'';
    playbackTransitions.set(slide,transition);
    // Commit the incoming start state while the previous frame remains opaque.
    slide.getBoundingClientRect();
    const begin=()=>{clearTimeout(transition.readyTimer);transition.readyCleanup?.forEach(cleanup=>cleanup());transition.readyCleanup=[];if(playbackTransitions.get(slide)!==transition)return;transition.frame=requestAnimationFrame(()=>{if(playbackTransitions.get(slide)!==transition)return;slide.style.transition='';slide.classList.add('is-visible');transition.timer=setTimeout(()=>finishPlaybackTransition(slide),Math.max(0,450-elapsedMs));});};
    const pending=[...slide.querySelectorAll('img')].filter(image=>!image.complete).map(node=>({node,event:'load'})).concat([...slide.querySelectorAll('video')].filter(video=>video.readyState<2&&!video.error&&video.getAttribute('src')).map(node=>({node,event:'loadeddata'})),[...slide.querySelectorAll('iframe')].map(node=>({node,event:'load'})));
    if(transition.outgoing&&pending.length){
      let remaining=pending.length;transition.readyCleanup=[];
      pending.forEach(({node,event})=>{let done=false;const ready=()=>{if(done)return;done=true;if(--remaining===0)begin();};node.addEventListener(event,ready);node.addEventListener('error',ready);transition.readyCleanup.push(()=>{node.removeEventListener(event,ready);node.removeEventListener('error',ready);});});
      transition.readyTimer=setTimeout(begin,1000);
    }else begin();
  }else{slide.style.transition='';slide.classList.add('is-visible');}
  return slide;
}

function updatePlaybackClocks(root,context={},timestamp=Date.now()) {
  updateEventTextVisibility(root,timestamp);
  const now=new Date(timestamp),timezone=countdownClockZone(context),time=overlayClockTime(context,timestamp);root.querySelectorAll('#player-clock,.wayfinding-clock,.slide-clock').forEach(clock=>{if(clock.textContent!==time)clock.textContent=time;});root.querySelectorAll('[data-countdown-target]').forEach(node=>{const text=`${node.dataset.countdownPrefix||''}${countdownText({targetTime:node.dataset.countdownTarget},now,timezone)}${node.dataset.countdownSuffix||''}`;if(node.textContent!==text)node.textContent=text;});root.querySelectorAll('[data-slide-countdown]').forEach(node=>{try{const element=JSON.parse(decodeURIComponent(node.dataset.countdownElement||''));let countdown=resolveEventCountdown(element,JSON.parse(decodeURIComponent(node.dataset.countdownEvent||'null')),timestamp);if(element.countdownMode==='event'&&(element.hideOnEnd||element.countdownEndBehavior)){if(node.dataset.serverCountdown)countdown=JSON.parse(node.dataset.serverCountdown);else node.dataset.serverCountdown=JSON.stringify(countdown);}updateCountdownNode(node,countdown,node.querySelector('span'),now,timezone);}catch{}});root.querySelectorAll('[data-ticker-countdown]').forEach(node=>{try{const item=JSON.parse(decodeURIComponent(node.dataset.tickerCountdown||''));updateCountdownNode(node,item,node,now,timezone);}catch{}});root.querySelectorAll('[data-wayfinding-countdown]').forEach(node=>{try{const countdown=JSON.parse(decodeURIComponent(node.dataset.wayfindingCountdown||''));updateCountdownNode(node,countdown,node,now,timezone);}catch{}});
}

// Keep only the next slide's first two images decoded; never preload video/iframes.
function createPlayerImagePreloader(ImageType=Image,pixelBudget=4_194_304) {
  let identity='',images=[];
  const clear=()=>{for(const image of images){image.onload=null;image.removeAttribute('src');}images=[];identity='';};
  const warm=values=>{
    const urls=[...new Set(values.filter(src=>typeof src==='string'&&src.length>0&&src.length<4096&&!/^(data|blob):/i.test(src)))].slice(0,2);
    const next=JSON.stringify(urls);if(next===identity)return;
    clear();identity=next;
    let decodedPixels=0;
    images=urls.map(src=>{
      const image=new ImageType();image.decoding='async';image.fetchPriority='low';
      image.onload=()=>{const pixels=image.naturalWidth*image.naturalHeight;if(images.includes(image)&&pixels>0&&decodedPixels+pixels<=pixelBudget){decodedPixels+=pixels;if(image.decode)void image.decode().catch(()=>{});}image.onload=null;};
      image.src=src;return image;
    });
  };
  warm.clear=clear;return warm;
}

function createPlayerCacheWriter(write,now=()=>performance.now()) {
  let savedIdentity='',savedAt=-Infinity,lastAttempt='',retryAt=0;
  return value=>{
    const snapshot={...value,commands:[],proofAccepted:undefined};
    // Heartbeats and clock samples change on every poll; they are not new content.
    const identity=JSON.stringify({...snapshot,playbackProof:undefined,serverTime:undefined,responseTiming:undefined,cachedClockOffsetMs:undefined,
      playbackSync:snapshot.playbackSync?{...snapshot.playbackSync,serverTimeMs:undefined}:snapshot.playbackSync,
      display:snapshot.display?{...snapshot.display,lastSeenAt:undefined,online:undefined,cached:undefined,playerVersion:undefined,version:undefined,channelId:undefined,slideId:undefined,currentChannelId:undefined,currentChannelName:undefined,currentSlideId:undefined,currentSlideName:undefined}:snapshot.display});
    const timestamp=now();
    if(identity===savedIdentity&&timestamp-savedAt<60000)return false;
    if(identity===lastAttempt&&timestamp<retryAt)return false;
    lastAttempt=identity;retryAt=timestamp+60000;
    try{write(JSON.stringify(snapshot));savedIdentity=identity;savedAt=timestamp;retryAt=0;return true;}catch{return false;}
  };
}

function createPlayerWakeLock(navigatorObject,documentObject,nativeAwake=false) {
  let lock=null,pending=false,stopped=false;
  const acquire=async()=>{
    if(nativeAwake||stopped||!navigatorObject.wakeLock||documentObject.visibilityState==='hidden'||pending||(lock&&!lock.released))return;
    pending=true;
    try{
      const acquired=await navigatorObject.wakeLock.request('screen');
      if(stopped){await acquired.release();return;}
      lock=acquired;
      acquired.addEventListener('release',()=>{if(lock===acquired)lock=null;},{once:true});
    }catch{/* Browser/OS may refuse screen locks; playback remains available. */}
    finally{pending=false;}
  };
  acquire.release=async()=>{stopped=true;const previous=lock;lock=null;try{await previous?.release?.();}catch{}};
  return acquire;
}

function playerServerClockOffset(value,startedAt,receivedAt,previous=0){
  const timing=value?.responseTiming,elapsed=Math.max(0,receivedAt-startedAt);
  if(Number.isFinite(timing?.serverSentAtMs)&&Number.isFinite(timing?.processingMs)&&timing.processingMs>=0){
    const networkMs=Math.max(0,elapsed-Math.min(elapsed,timing.processingMs));
    return timing.serverSentAtMs+networkMs/2-receivedAt;
  }
  const serverTimeMs=Number(value?.playbackSync?.serverTimeMs||Date.parse(value?.serverTime));
  return Number.isFinite(serverTimeMs)?serverTimeMs-(startedAt+receivedAt)/2:previous;
}

function playerOutputGeometry(width,height,rotation=0){
  const angle=[0,90,180,270].includes(rotation)?rotation:0,swap=angle===90||angle===270;
  return {width:swap?height:width,height:swap?width:height,rotation:angle};
}
async function renderDisplayPlayer(slug) {
  document.body.className = 'player-mode';
  const updateBase=new URL(kioskyRuntime.playerBaseUrl||'/',window.location.href);
  updateBase.pathname=updateBase.pathname.replace(/\/kiosky-player\/?$/,'/').replace(/\/?$/,'/kiosky-player-update/');updateBase.search='';updateBase.hash='';
  window.KioskyAutomaticUpdates?.start({endpoint:updateBase.toString(),currentVersion:appAssetVersion.match(/^\d+\.\d+\.\d+/)?.[0]||''});
  window.KioskyFullscreen?.start();
  const healthTelemetry=window.KioskyPlayerHealth?.create({root:()=>document.querySelector('#player-slide'),version:appAssetVersion.match(/^\d+\.\d+\.\d+/)?.[0]||''});
  const keepDisplayAwake=createPlayerWakeLock(navigator,document,Boolean(kioskyRuntime.nativeScreenAwake));
  keepDisplayAwake();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')keepDisplayAwake();});
  const playerDevice=()=>kioskyRuntime.nativeScreenAwake?'Samsung Tizen TV':'Web Player';
  const key=new URLSearchParams(window.location.search).get('key')||''; const cacheKey=`kiosky-player-cache-${slug}`; let playerState=null,playerStateOffline=false,index=0,timer=null,currentItem=null,currentMatrixIndex=-1,renderedOrientation=null,resizeTimer=null,identificationTimer=null,statePollRunning=false,pendingForcedRefresh=false,serverClockOffsetMs=0,playbackSyncKey='',contentIdentity='',playbackEpochMs=null;
  globalThis.KioskyFonts?.configure({offline:true,fetchFile:async id=>{const response=await playerFetch(apiUrl(`/api/player/${encodeURIComponent(slug)}/state?fontId=${id}`),{headers:{...kioskyRuntime.requestHeaders,'X-Player-Key':key},cache:'no-store'},true);if(!response.ok)throw new Error('Schriftzugriff verweigert.');return response.value;}});
  let captureBusy=false;const capturedRequests=new Set();
  const capturePlayer=async request=>{
    if(!request||captureBusy||capturedRequests.has(request.id)||request.expiresAt<=Date.now()+serverClockOffsetMs||!/^[a-f0-9]{32}$/.test(request.id))return;
    captureBusy=true;capturedRequests.add(request.id);
    try{
      const data=await new Promise(resolve=>{
        const timeout=setTimeout(()=>{delete window.KioskyPlayerCaptureReceive;resolve(null);},15000);
        window.KioskyPlayerCaptureReceive=(id,data)=>{if(id!==request.id)return;clearTimeout(timeout);delete window.KioskyPlayerCaptureReceive;resolve(data);};
        if(window.chrome?.webview?.postMessage)window.chrome.webview.postMessage('kiosky:capture:'+request.id);
        else if(window.KioskyNativeCapture)window.KioskyNativeCapture(request.id);
        else{clearTimeout(timeout);delete window.KioskyPlayerCaptureReceive;resolve(null);}
      });
      let image=null;
      if(typeof data==='string'&&data.length<24000000&&data.startsWith('data:image/png;base64,')){
        const bitmap=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=data;});const canvas=document.createElement('canvas'),scale=Math.min(1,1280/bitmap.width,1280/bitmap.height);canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();image=canvas.toDataURL('image/png');
      }
      await playerFetch(apiUrl(`/api/player/${encodeURIComponent(slug)}/capture`),{method:'POST',headers,body:JSON.stringify({id:request.id,...(image?{data:image}:{unsupported:true})})});
    }catch{}finally{captureBusy=false;}
  };
  let offlinePrepared='',offlinePreparing=false,offlineAttemptRevision='',offlineRetryAt=0;
  const prepareOffline=async()=>{
    const revision=playerState?.contentRevision||JSON.stringify(playerState?.slides||[]);
    if(offlinePrepared===revision||offlinePreparing||offlineAttemptRevision===revision&&Date.now()<offlineRetryAt||!key.startsWith('pc.')||!navigator.serviceWorker||playerState?.display?.cacheEnabled===false)return;
    offlinePreparing=true;offlineAttemptRevision=revision;offlineRetryAt=Date.now()+300000;
    const watchdog=setTimeout(()=>{offlinePreparing=false;},90000);
    try{
      const endpoint=new URL(updateBase);endpoint.pathname=endpoint.pathname.replace(/kiosky-player-update\/$/,'kiosky-player-offline/');
      const registration=await navigator.serviceWorker.register(endpoint.href,{scope:new URL('../',endpoint).pathname});await navigator.serviceWorker.ready;
      const worker=registration.active;if(!worker)return;
      const assets=[...document.querySelectorAll('script[src],link[rel="stylesheet"][href]')].map(node=>node.src||node.href);
      const walk=value=>{if(typeof value==='string'){try{const url=new URL(value,location.href);if(url.origin===location.origin&&/\.(?:png|jpe?g|webp|gif|svg|mp4|webm)(?:\?|$)/i.test(url.href))assets.push(url.href);}catch{}}else if(value&&typeof value==='object')Object.values(value).forEach(walk);};walk(playerState?.slides);
      const browser=new URL(kioskyRuntime.playerBaseUrl||location.href);browser.search='';browser.pathname=browser.pathname.includes('/kiosky-player')?browser.pathname.replace(/kiosky-player\/?$/,'kiosky-player-browser/'):'/player/browser.html';
      const channel=new MessageChannel();channel.port1.onmessage=event=>{offlinePrepared=event.data?.ready===true?revision:'';offlinePreparing=false;clearTimeout(watchdog);};
      let aliases=[];try{aliases=JSON.parse(localStorage.getItem('kiosky-player-launcher-aliases')||'[]');}catch{}
      worker.postMessage({type:'kiosky:offline:prepare',page:location.href,browser:browser.href,assets:[...new Set(assets)],aliases},[channel.port2]);
    }catch{offlinePreparing=false;clearTimeout(watchdog);}
  };
  const cachePlayerState=createPlayerCacheWriter(value=>localStorage.setItem(cacheKey,value));
  const preloadImages=createPlayerImagePreloader(Image,navigator.deviceMemory<=1?1_048_576:4_194_304);
  window.addEventListener('pagehide',()=>preloadImages.clear());
  const headers={'X-Player-Key':key,'Content-Type':'application/json','Accept':'application/json',...(kioskyRuntime.playerRequestHeaders||{})};
  const playerFetch=async(url,options={},readJson=false)=>{
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
    try{const response=await fetch(url,{...options,signal:controller.signal});return readJson?{ok:response.ok,status:response.status,value:await response.json()}:response;}finally{clearTimeout(timeout);}
  };
  const deviceStorageKey=`kiosky-player-device:${slug}`,unpairedStorageKey=`kiosky-player-unpaired:${slug}`;
  const rememberLauncherAlias=async()=>{
    try{
      if(key.startsWith('pc.')||!key||!crypto.subtle)return;
      const source=new URL(location.href);source.searchParams.delete('kiosky_start');
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source.href));
      const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
      const old=JSON.parse(localStorage.getItem('kiosky-player-launcher-aliases')||'[]');
      localStorage.setItem('kiosky-player-launcher-aliases',JSON.stringify([...new Set([hash,...(Array.isArray(old)?old.filter(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)):[])])].slice(0,5)));
    }catch{}
  };
  const rememberDevice=async nextKey=>{
    await rememberLauncherAlias();
    const next=new URL(window.location.href);next.searchParams.set('key',nextKey);
    try{localStorage.setItem(deviceStorageKey,nextKey);localStorage.setItem('kiosky-player-url',next.href);localStorage.removeItem('kiosky-player-unpaired');}catch{}
    window.location.replace(next.href);
  };
  const returnToPairing=async()=>{
    try{if(navigator.serviceWorker?.controller){const channel=new MessageChannel();await new Promise(resolve=>{const timeout=setTimeout(resolve,1500);channel.port1.onmessage=()=>{clearTimeout(timeout);resolve();};navigator.serviceWorker.controller.postMessage({type:'kiosky:offline:clear'},[channel.port2]);});}}catch{}
    clearTimeout(timer);releasePlaybackMedia(document.querySelector('#player-slide'));
    try{localStorage.removeItem(cacheKey);localStorage.removeItem('kiosky.proof.'+slug);localStorage.removeItem(deviceStorageKey);localStorage.removeItem('kiosky-player-url');localStorage.removeItem('kiosky-browser-pairing');localStorage.removeItem('kiosky-display-name');localStorage.setItem('kiosky-player-unpaired','1');localStorage.setItem(unpairedStorageKey,'1');}catch{}
    const target=new URL(kioskyRuntime.playerBaseUrl||'/',location.href);target.pathname=/\/kiosky-player\/?$/.test(target.pathname)?target.pathname.replace(/\/kiosky-player\/?$/,'/kiosky-player-browser/'):target.pathname.replace(/\/?$/,'/')+'player/browser.html';target.search='';target.hash='';
    target.searchParams.set('reset','1');target.searchParams.set('kiosky_start',String(Date.now()));window.location.replace(target.href);
  };
  try{
    if(!key.startsWith('pc.')){
      if(localStorage.getItem(unpairedStorageKey)==='1'||localStorage.getItem('kiosky-player-unpaired')==='1'){
        let preferred;try{preferred=new URL(localStorage.getItem('kiosky-player-url')||'',window.location.href);}catch{}
        if(preferred&&preferred.origin===location.origin&&!preferred.username&&!preferred.password&&preferred.searchParams.get('display')&&preferred.searchParams.get('key')?.startsWith('pc.')){await rememberLauncherAlias();window.location.replace(preferred.href);return;}
        returnToPairing();return;
      }
      const saved=localStorage.getItem(deviceStorageKey);if(saved?.startsWith('pc.')){rememberDevice(saved);return;}
    }
  }catch{}
  let registrationAttempted=false;
  const registerExistingPlayer=async()=>{
    if(key.startsWith('pc.')||registrationAttempted)return false;registrationAttempted=true;
    let secret;try{secret=localStorage.getItem('kiosky-player-registration:'+slug);if(!/^[a-f0-9]{64}$/.test(secret||'')){secret=[...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join('');localStorage.setItem('kiosky-player-registration:'+slug,secret);}}catch{return false;}
    const response=await playerFetch(apiUrl(`/api/player/${encodeURIComponent(slug)}/heartbeat`),{method:'POST',headers,body:JSON.stringify({registerPlayer:true,registrationSecret:secret,platform:playerDevice()})},true);
    if(response.status===410||response.status===404){returnToPairing();return true;}
    if(response.ok&&response.value.playerKey?.startsWith('pc.')){rememberDevice(response.value.playerKey);return true;}return false;
  };
  let lastHeartbeatAt=-Infinity,lastHeartbeatContent='';
  const heartbeatContent=item=>JSON.stringify([playerState?.channel?.id||null,item?.slide?.id||null]);
  const heartbeatRecorded=(at,content)=>{if(at>=lastHeartbeatAt){lastHeartbeatAt=at;lastHeartbeatContent=content;}};
  const heartbeatPayload=(item,acknowledgedCommandIds=[])=>({diagnostics:healthTelemetry?.snapshot(),proofReceipts:playbackProof?.batch()||[],channelId:playerState?.channel?.id||null,slideId:item?.slide?.id||null,version:`${playerDevice()} · Player 1.3`,cached:Boolean(offlinePrepared),acknowledgedCommandIds,viewportWidth:window.innerWidth,viewportHeight:window.innerHeight,devicePixelRatio:window.devicePixelRatio||1});
  const fetchState=async()=>{
    try{
      if(await registerExistingPlayer())return null;
      const requestStartedAt=Date.now(),heartbeatAt=performance.now(),sentContent=heartbeatContent(currentItem),heartbeatDue=heartbeatAt-lastHeartbeatAt>=15000||sentContent!==lastHeartbeatContent;
      const response=await playerFetch(apiUrl(`/api/player/${encodeURIComponent(slug)}/state`),{headers,cache:'no-store',...(heartbeatDue?{method:'POST',body:JSON.stringify({heartbeat:heartbeatPayload(currentItem)})}:{})},true),responseReceivedAt=Date.now();
      if(response.status===410||response.status===404&&response.value?.error){returnToPairing();return null;}
      if(!response.ok)throw new Error('Player nicht gefunden');
      const next=response.value;if(!next?.display||!Array.isArray(next.slides))throw new Error('Ungültiger Player-Stand');
      if(heartbeatDue){heartbeatRecorded(heartbeatAt,sentContent);playbackProof?.acknowledge(next.proofAccepted);}
      if(key.startsWith('pc.'))try{localStorage.setItem(deviceStorageKey,key);localStorage.removeItem(unpairedStorageKey);localStorage.removeItem('kiosky-player-unpaired');}catch{}
      serverClockOffsetMs=playerServerClockOffset(next,requestStartedAt,responseReceivedAt,serverClockOffsetMs);
      playerStateOffline=false;healthTelemetry?.success(next,responseReceivedAt-requestStartedAt);playerState=next;globalThis.KioskyFonts?.setCatalog(playerState.fonts||[]);playerState.cachedClockOffsetMs=serverClockOffsetMs;
      // Storage quota / private browsing must not discard a successfully received update.
      cachePlayerState(next);void prepareOffline();void capturePlayer(next.player?.captureRequest);
      document.querySelector('#player-offline-indicator')?.setAttribute('hidden','');return playerState;
    }catch{
      playerStateOffline=true;healthTelemetry?.failure();if(!playerState)try{const cached=JSON.parse(localStorage.getItem(cacheKey));if(cached?.display&&Array.isArray(cached.slides)){playerState={...cached,commands:[]};serverClockOffsetMs=Number(cached.cachedClockOffsetMs||0);}}catch{}
      if(playerState)globalThis.KioskyFonts?.setCatalog(playerState.fonts||[]);document.querySelector('#player-offline-indicator')?.removeAttribute('hidden');return playerState;
    }
  };
  const playbackIdentity=value=>JSON.stringify({content:value.contentRevision||{channel:value.channel,directSlide:value.directSlide,assignment:value.assignment,slides:value.slides},sync:value.playbackSync?.key,matrix:value.matrix,orientation:value.display?.orientation,rotation:value.display?.rotation||0,weather:value.display?.weatherLocation});

  const outputSize=()=>playerOutputGeometry(window.innerWidth,window.innerHeight,playerState?.display?.rotation);
  const browserOrientation=()=>outputSize().height>outputSize().width?'portrait':'landscape';
  const applyMatrixViewport=()=>{const size=outputSize(),frame=document.querySelector('#player-output');if(frame){frame.style.setProperty('--player-vw',(size.width/100)+'px');frame.style.setProperty('--player-vh',(size.height/100)+'px');const popupHeight=Math.min(size.height*.28,size.width*.92*9/16);frame.style.setProperty('--warning-popup-height',popupHeight+'px');frame.style.setProperty('--warning-popup-width',(popupHeight*16/9)+'px');frame.dataset.outputOrientation=size.height>size.width?'portrait':'landscape';frame.style.width=size.width+'px';frame.style.height=size.height+'px';frame.style.transform=`translate(-50%,-50%) rotate(${size.rotation}deg)`;frame.dataset.rotation=String(size.rotation);}const display=document.querySelector('.display-player'),canvas=document.querySelector('#player-matrix-canvas'),matrix=playerState?.matrix,active=matrix?.mode==='matrix'&&matrix.totalResolution&&matrix.viewport;if(!display||!canvas)return;display.classList.toggle('is-matrix-segment',Boolean(active));if(!active){canvas.removeAttribute('style');return;}const total=matrix.totalResolution,viewport=matrix.viewport,scaleX=size.width/Math.max(1,Number(viewport.width)),scaleY=size.height/Math.max(1,Number(viewport.height));canvas.style.width=`${Number(total.width)}px`;canvas.style.height=`${Number(total.height)}px`;canvas.style.left=`${-Number(viewport.x||0)*scaleX}px`;canvas.style.top=`${-Number(viewport.y||0)*scaleY}px`;canvas.style.transform=`scale(${scaleX},${scaleY})`;canvas.style.transformOrigin='top left';};
  const itemOrientation=item=>item?.slide?.orientation==='auto'?browserOrientation():item?.slide?.orientation==='portrait'?'portrait':'landscape';

  const renderPlayerItem=(item,animate=true,elapsedMs=0)=>{if(!item)return;
    const items=playerState?.slides||[],position=items.indexOf(item),next=items.length>1&&position>=0&&playerState?.display?.cacheEnabled!==false&&!navigator.connection?.saveData?items[(position+1)%items.length]:null;
    const documentData=next?.slide?.document||{},settings=documentData.settings||{};
    preloadImages([settings.background?.imageSrc,settings.logo?.src,...(next?playbackItemElements(next,itemOrientation(next)):[]).filter(element=>element.type==='image').map(element=>element.src)]);
    renderedOrientation=itemOrientation(item);renderPlaybackSlide(document.querySelector('#player-slide'),document.querySelector('.display-player'),item,renderedOrientation,animate,elapsedMs,playerState?.matrix?.mode==='matrix');applyMatrixViewport();updatePlaybackClocks(document,playerState?.display,Date.now()+serverClockOffsetMs);};
  window.addEventListener('resize',()=>scheduleAutomaticTextFit(document));
  const renderShell=state=>{const display=state.display;releasePlaybackMedia(document.querySelector('#player-slide'));document.body.innerHTML=`<div id="player-output" class="player-output"><main class="display-player display-player-${display.orientation}"><div class="player-brand">KIOSKY</div><div class="player-matrix-canvas" id="player-matrix-canvas"><section id="player-slide" class="player-layout-slide"></section></div><div class="player-status"><span>${display.name}</span><span id="player-clock"></span></div></main><div class="player-offline-indicator" id="player-offline-indicator" ${playerStateOffline?'':'hidden'}>Offline · gespeicherte Inhalte werden weiter abgespielt</div><aside class="emergency-takeover" id="player-emergency" hidden><div class="emergency-symbol">!</div><small id="player-emergency-type"></small><strong id="player-emergency-title"></strong><p id="player-emergency-message"></p><span>Bitte beachten Sie die Anweisungen des Personals.</span><div class="emergency-ticker" id="player-emergency-ticker" role="status" aria-label="Lauftext" hidden><span id="player-emergency-ticker-text"></span></div></aside></div>`;applyPlayerBackground(display);applyMatrixViewport();};
  let proofStorage;try{proofStorage=localStorage;}catch{proofStorage={getItem:()=>null,setItem:()=>{}};}
  const playbackProof=globalThis.KioskyPlaybackProof?.create({storage:proofStorage,key:'kiosky.proof.'+slug,now:()=>Date.now()+serverClockOffsetMs,root:()=>document.querySelector('#player-slide'),visible:()=>document.visibilityState==='visible'&&window.KioskyTvPresentationVisible!==false&&!playerState?.warning&&!playerState?.emergency,grant:item=>playerState?.playbackProof?.grants?.[item?.slide?.id]||''});
  const heartbeat=async(item,acknowledgedCommandIds=[])=>{
    const sentAt=performance.now(),sentContent=heartbeatContent(item);
    try{const response=await playerFetch(apiUrl(`/api/player/${encodeURIComponent(slug)}/heartbeat`),{method:'POST',headers,body:JSON.stringify(heartbeatPayload(item,acknowledgedCommandIds))});if(response.ok){const result=await response.json();heartbeatRecorded(sentAt,sentContent);playbackProof?.acknowledge(result.proofAccepted);}return response.ok;}catch{return false;}
  };
  const showIdentification=()=>{
    const display=playerState?.display||{},details=playerState?.identification||{},groups=Array.isArray(details.groupNames)&&details.groupNames.length?details.groupNames.join(', '):'Keine Gruppe',resolution=playerResolutionLabel(playerResolutionInfo(window.innerWidth,window.innerHeight,window.devicePixelRatio));
    let overlay=document.querySelector('#player-identification');
    if(!overlay){overlay=document.createElement('aside');overlay.id='player-identification';overlay.className='player-identification';(document.querySelector('#player-output')||document.body).appendChild(overlay);}
    overlay.innerHTML=`<div class="player-identification-brand">KIOSKY · DISPLAY IDENTIFIZIEREN</div><h1>${escapeHtml(display.name||'Unbenanntes Display')}</h1><div class="player-identification-grid"><section><small>Player</small><strong>${escapeHtml(playerState?.player?.name||'Player')} · ${escapeHtml(playerState?.player?.id?.slice(-8)||'Legacy')}</strong></section><section><small>Standort</small><strong>${escapeHtml(display.location||'Ohne Standort')}</strong></section><section><small>Server</small><strong>${escapeHtml(details.serverUrl||window.location.origin)}</strong></section><section><small>Display-Gruppe</small><strong>${escapeHtml(groups)}</strong></section><section><small>Aktuelle Auflösung</small><strong>${escapeHtml(resolution)}</strong></section></div><p>Diese Information wird nach 20 Sekunden automatisch ausgeblendet.</p>`;
    overlay.classList.add('is-visible');
    clearTimeout(identificationTimer);
    identificationTimer=setTimeout(()=>overlay.classList.remove('is-visible'),20000);
  };
  const pendingFullscreenIds=new Set();
  const confirmFullscreen=async()=>{
    const ids=[...pendingFullscreenIds];if(!ids.length)return true;
    if(!await heartbeat(currentItem,ids))return false;
    ids.forEach(id=>pendingFullscreenIds.delete(id));return true;
  };
  const handleCommands=async commands=>{
    const pending=Array.isArray(commands)?commands.filter(command=>typeof command.id==='string'&&['reload','sync','identify','fullscreen'].includes(command.command)):[];
    if(!pending.length)return;
    const fullscreen=pending.filter(command=>command.command==='fullscreen');
    fullscreen.forEach(command=>pendingFullscreenIds.add(command.id));
    if(fullscreen.length&&!document.querySelector('#player-fullscreen-request')){
      if(await window.KioskyFullscreen?.request()){
        if(await confirmFullscreen())window.KioskyFullscreen.clearPrompt();
      }else window.KioskyFullscreen?.prompt(confirmFullscreen);
    }
    const regular=pending.filter(command=>command.command!=='fullscreen');
    if(!regular.length)return;
    // Acknowledge only this delivered batch; regular heartbeats cannot swallow queued commands.
    if(!await heartbeat(currentItem,regular.map(command=>command.id)))return;
    if(regular.some(command=>command.command==='reload')){window.location.reload();return;}
    if(regular.some(command=>command.command==='sync'))await refreshPlayer(true);
    if(regular.some(command=>command.command==='identify'))showIdentification();
  };
  const emergencyDesignMarkup=documentData=>{const elements=Array.isArray(documentData?.layout?.elements)?documentData.layout.elements:[];if(!elements.length)return'';return`<div class="emergency-design-layer">${elements.map(element=>{const x=Math.max(0,Math.min(100,Number(element.x||0))),y=Math.max(0,Math.min(100,Number(element.y||0))),width=Math.max(3,Math.min(100,Number(element.width||30))),fontSize=Math.max(12,Math.min(180,Number(element.fontSize||32))),content=escapeHtml(String(element.text||'')),color=/^#[0-9a-f]{6}$/i.test(String(element.color||''))?element.color:'#ffffff',style=`left:${x}%;top:${y}%;width:${width}%;color:${color};${textFontStyle(element,32,`calc(${fontSize/7.8} * var(--player-vw,1vw))`)};text-align:${['left','center','right'].includes(element.align)?element.align:'left'};font-weight:${element.bold?800:400}`;return`<div class="emergency-design-element ${element.type==='icon'?'is-icon':''}" style="${escapeHtml(style)}">${content}</div>`;}).join('')}</div>`;};
  const warningLayout=warning=>warning?.source==='dwd'&&['fullscreen','bottom-left','bottom-right','lower-band'].includes(warning?.dwdPresentation?.layout||warning?.document?.dwdActivation?.presentation?.layout)?(warning.dwdPresentation?.layout||warning.document.dwdActivation.presentation.layout):'fullscreen';
  let emergencyIdentity,warningPresentationTimer=null;
  const armWarningPresentation=(current=playerState?.emergency)=>{
    clearTimeout(warningPresentationTimer);const now=Date.now()+serverClockOffsetMs,candidates=[Number(playerState?.warningPresentation?.nextChangeAtMs),Date.parse(current?.presentationEndsAt||''),Date.parse(current?.endsAt||''),...(current?.warnings||[]).map(item=>Date.parse(item.endsAt||''))].filter(value=>Number.isFinite(value)&&value>now);
    const delay=candidates.length?Math.min(...candidates)-now:NaN;
    if(Number.isFinite(delay)&&delay>0&&delay<2147483647)warningPresentationTimer=setTimeout(()=>{applyEmergency();void refreshPlayer();},delay+5);
  };
  const renderEmergency=(current)=>{const deadlines=[Date.parse(current?.presentationEndsAt||''),Date.parse(current?.endsAt||'')].filter(Number.isFinite),deadline=deadlines.length?Math.min(...deadlines):NaN,currentOverlay=document.querySelector('#player-emergency');const shouldHide=!current||Number.isFinite(deadline)&&Date.now()+serverClockOffsetMs>=deadline;if(currentOverlay&&currentOverlay.hidden!==shouldHide)currentOverlay.hidden=shouldHide;armWarningPresentation(current);const nextIdentity=JSON.stringify(current||null);if(nextIdentity===emergencyIdentity)return;emergencyIdentity=nextIdentity;const alert=current,overlay=document.querySelector('#player-emergency'),ticker=document.querySelector('#player-emergency-ticker'),tickerText=document.querySelector('#player-emergency-ticker-text');if(!overlay)return;if(alert){const labels={evacuation:'EVAKUIERUNG',weather:'UNWETTERWARNUNG',severe_weather:'UNWETTERWARNUNG',security:'SICHERHEITSHINWEIS',technical:'TECHNISCHE STÖRUNG',power_outage:'STROMAUSFALL',fire:'BRANDALARM',medical:'MEDIZINISCHER NOTFALL',all_clear:'ENTWARNUNG',info:'WICHTIGE INFORMATION'},documentData=alert.document||{},tickerValue=String(documentData.ticker||'').trim(),design=warningLayout(alert)==='fullscreen'?emergencyDesignMarkup(documentData):'';overlay.dataset.warningLayout=warningLayout(alert);overlay.classList.toggle('is-compact-warning',warningLayout(alert)!=='fullscreen');overlay.style.background=documentData.backgroundColor||'';overlay.style.color=documentData.textColor||'';overlay.classList.toggle('has-custom-design',Boolean(design));overlay.querySelector('.emergency-design-layer')?.remove();if(design)overlay.insertAdjacentHTML('afterbegin',design);document.querySelector('#player-emergency-type').textContent=alert.source==='dwd'?({1:'WETTERWARNUNG',2:'WARNUNG VOR MARKANTEM WETTER',3:'UNWETTERWARNUNG',4:'EXTREMES UNWETTER'}[alert.severity]||'DWD-WARNUNG'):labels[alert.type]||String(alert.type||labels.info).toUpperCase();document.querySelector('#player-emergency-title').textContent=alert.title;document.querySelector('#player-emergency-message').textContent=alert.message;if(ticker&&tickerText){tickerText.textContent=tickerValue;ticker.hidden=!tickerValue;}}else{overlay.classList.remove('has-custom-design');overlay.querySelector('.emergency-design-layer')?.remove();if(ticker&&tickerText){tickerText.textContent='';ticker.hidden=true;}}};
  let emergencyFitIdentity='';
  const fitStandardWarning=overlay=>{
    // Run only for changed content/geometry; no per-frame measurements or network calls.
    if(overlay.hidden||overlay.classList.contains('has-custom-design')||overlay.classList.contains('has-dwd-warnings'))return;
    for(const node of overlay.querySelectorAll(':scope > strong,:scope > p')){
      node.style.fontSize='';const maximum=parseFloat(getComputedStyle(node).fontSize)||24;
      const minimum=Math.min(maximum,Math.max(14,Math.min(overlay.clientWidth,overlay.clientHeight)*.012));
      const fits=()=>node.scrollHeight<=node.clientHeight+1&&node.scrollWidth<=node.clientWidth+1;
      if(fits())continue;
      let low=minimum,high=maximum;node.style.fontSize=minimum+'px';if(!fits())continue;
      for(let step=0;step<10;step++){const mid=(low+high)/2;node.style.fontSize=mid+'px';if(fits())low=mid;else high=mid;}
      node.style.fontSize=low+'px';
    }
  };
  let emergencyGroupIdentity='';
  const fitDwdWarningCards=overlay=>{
    for(const card of overlay.querySelectorAll('.emergency-warning-card')){
      card.style.fontSize='';let high=parseFloat(getComputedStyle(card).fontSize)||24,low=14;
      const fits=()=>card.scrollHeight<=card.clientHeight+1&&card.scrollWidth<=card.clientWidth+1&&[...card.querySelectorAll('p')].every(p=>p.scrollHeight<=p.clientHeight+1&&p.scrollWidth<=p.clientWidth+1);
      if(fits())continue;
      for(let n=0;n<9;n++){const size=(low+high)/2;card.style.fontSize=size+'px';if(!fits())high=size;else low=size;}
      card.style.fontSize=low+'px';
    }
  };
  const applyEmergency=()=>{
    const original=playerState?.emergency,now=Date.now()+serverClockOffsetMs;
    const grouped=Array.isArray(original?.warnings),members=grouped?original.warnings.filter(item=>(!item.startsAt||Date.parse(item.startsAt)<=now)&&(!item.endsAt||Date.parse(item.endsAt)>now)):[];
    const groupArea=members.length&&members[0].areaName&&members.every(item=>String(item.areaName||'').trim()===String(members[0].areaName).trim())?String(members[0].areaName).trim():'';
    const effective=grouped?(members.length?{...original,warnings:members,title:`${members.length} DWD-${members.length===1?'Warnung':'Warnungen'}${groupArea?' · '+groupArea:''}`,severity:Math.max(...members.map(item=>Number(item.severity)||1)),document:{...(original.document||{}),layout:{elements:[]}}}:null):original;
    renderEmergency(effective);
    const overlay=document.querySelector('#player-emergency');if(!overlay)return;
    overlay.classList.toggle('has-dwd-warnings',Boolean(effective&&grouped));
    overlay.dataset.warningTicker=String(Boolean(String(effective?.document?.ticker||'').trim()));
    if(!grouped){overlay.querySelector('.emergency-warning-list')?.remove();overlay.querySelector('.emergency-warning-common')?.remove();}
    const fitIdentity=effective&&!grouped?JSON.stringify([overlay.clientWidth,overlay.clientHeight,emergencyIdentity,overlay.dataset.warningLayout]):'';
    if(fitIdentity!==emergencyFitIdentity){emergencyFitIdentity=fitIdentity;fitStandardWarning(overlay);}
    const identity=effective&&grouped?JSON.stringify([browserOrientation(),overlay.dataset.warningLayout,overlay.clientWidth,overlay.clientHeight,members]):'';
    if(identity===emergencyGroupIdentity)return;emergencyGroupIdentity=identity;
    overlay.querySelector('.emergency-warning-list')?.remove();
    overlay.querySelector('.emergency-warning-common')?.remove();
    if(!identity)return;
    const columns=overlay.classList.contains('is-compact-warning')?1:members.length===1?1:browserOrientation()==='portrait'?(members.length>4?2:1):members.length>12?4:members.length>4?3:2,rows=Math.ceil(members.length/columns);
    overlay.style.setProperty('--dwd-warning-columns',columns);overlay.style.setProperty('--dwd-warning-rows',rows);
    overlay.style.setProperty('--dwd-warning-font',Math.max(14,overlay.clientHeight*.035/Math.sqrt(rows))+'px');
    const normalized=value=>String(value||'').trim().replace(/\s+/g,' '),firstInstructions=normalized(members[0]?.instructions),common=firstInstructions&&members.every(item=>normalized(item.instructions)===firstInstructions)?String(members[0].instructions).trim():'';
    const area=normalized(members[0]?.areaName),sameArea=area&&members.every(item=>normalized(item.areaName)===area);
    const validity=value=>{const time=Date.parse(value);return Number.isFinite(time)?new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(time):'';};
    overlay.insertAdjacentHTML('beforeend',`<div class="emergency-warning-list" tabindex="0" aria-label="Alle gültigen Warnmeldungen">${members.map(item=>`<article class="emergency-warning-card" data-warning-id="${escapeHtml(item.id)}"><strong>${escapeHtml(item.title)}</strong><small><span class="dwd-severity-badge" data-severity="${Number(item.severity)||1}">Stufe ${Number(item.severity)||1}</span>${sameArea?'':' · '+escapeHtml(item.areaName||'DWD')}<span class="dwd-warning-validity">Gültig bis ${escapeHtml(validity(item.endsAt))}</span></small>${common?(item.description?`<p tabindex="0">${escapeHtml(item.description)}</p>`:''):`<p tabindex="0">${escapeHtml(item.instructions||item.description||'')}</p>`}</article>`).join('')}</div>${common?`<section class="emergency-warning-common" aria-label="Gemeinsame Handlungshinweise"><strong>Gemeinsame Handlungshinweise</strong><p tabindex="0">${escapeHtml(common)}</p></section>`:''}`);
    fitDwdWarningCards(overlay);
  };

  const compactWarningScrollTimer=setInterval(()=>{
    const overlay=document.querySelector('#player-emergency');if(!overlay||overlay.hidden||document.hidden||!overlay.classList.contains('is-compact-warning'))return;
    for(const node of overlay.querySelectorAll('.emergency-warning-list,.emergency-warning-common > p,.emergency-warning-card > p,:scope > p')){
      if(node.matches(':focus-within')||node.scrollHeight<=node.clientHeight+2)continue;
      const maximum=node.scrollHeight-node.clientHeight,next=node.scrollTop>=maximum-2?0:Math.min(maximum,node.scrollTop+node.clientHeight*.85);node.scrollTo({top:next,behavior:'smooth'});
    }
  },7000);
  const showItem=(item,animate=true,elapsedMs=0)=>{playbackProof?.stop();currentItem=item;const slide=document.querySelector('#player-slide');slide.dataset.transition=item.transition==='inherit'?(playerState.channel?.defaultTransition||'fade'):item.transition;renderPlayerItem(item,animate,elapsedMs);playbackProof?.show(item);};
  const showNext=(forceRender=false)=>{const items=playerState?.slides||[];if(!items.length){currentItem=null;index=0;releasePlaybackMedia(document.querySelector('#player-slide'));document.querySelector('#player-slide').classList.add('is-visible');document.querySelector('#player-slide').innerHTML=playerState?.licenseBlocked?'<div class="player-empty-channel"><strong>Lizenzfreigabe fehlt</strong><p>Bitte die Lizenz dieser Installation prüfen.</p></div>':'<div class="player-empty-channel"><strong>Willkommen</strong><p>Noch kein Inhalt zugewiesen.</p></div>';return;}if(items.length===1){clearTimeout(timer);const item=items[0];if(forceRender||currentItem?.slide?.id!==item.slide?.id)showItem(item,false);index=1;return;}if(forceRender){index=1;showItem(items[0],false);timer=setTimeout(showNext,Math.max(0.001,Number(items[0].durationSeconds||12))*1000);return;}const item=items[index%items.length];clearTimeout(timer);showItem(item);index+=1;timer=setTimeout(showNext,Math.max(0.001,Number(item.durationSeconds||12))*1000);};
  const synchronizedPosition=()=>{const items=playerState?.slides||[],sync=playerState?.playbackSync;if(!items.length||!sync)return null;const durations=items.map(item=>Math.max(0.001,Number(item.durationSeconds||12))*1000),cycleMs=durations.reduce((sum,value)=>sum+value,0),nowMs=Date.now()+serverClockOffsetMs,cycleElapsed=((nowMs-Number(playbackEpochMs??sync.epochMs))%cycleMs+cycleMs)%cycleMs;let cursor=0;for(let position=0;position<durations.length;position+=1){const end=cursor+durations[position];if(cycleElapsed<end)return{index:position,elapsedMs:cycleElapsed-cursor,remainingMs:end-cycleElapsed,boundaryAtMs:nowMs+end-cycleElapsed};cursor=end;}return{index:0,elapsedMs:0,remainingMs:durations[0],boundaryAtMs:nowMs+durations[0]};};
  const startSynchronizedPlayback=(forceRender=false)=>{clearTimeout(timer);const items=playerState?.slides||[];if(items.length===1){const item=items[0];if(forceRender||currentMatrixIndex!==0||currentItem?.slide?.id!==item.slide?.id)showItem(item,false);currentMatrixIndex=0;return;}const position=synchronizedPosition();if(!position){showNext(forceRender);return;}const item=items[position.index],changed=currentMatrixIndex!==position.index;if(forceRender||changed){currentMatrixIndex=position.index;showItem(item,!forceRender&&position.elapsedMs<450,position.elapsedMs);}const tillBoundary=Math.max(0,position.boundaryAtMs-(Date.now()+serverClockOffsetMs));timer=setTimeout(()=>startSynchronizedPlayback(false),tillBoundary);};
  const startPlayback=(forceRender=false)=>{
    clearTimeout(timer);
    if(playerState?.playbackSync){
      playbackSyncKey=String(playerState.playbackSync.key||'');
      if(playerState.playbackSync.scope==='matrix')playbackEpochMs=Number(playerState.playbackSync.epochMs);
      else if(forceRender||playbackEpochMs===null)playbackEpochMs=Date.now()+serverClockOffsetMs;
      if(forceRender)currentMatrixIndex=-1;startSynchronizedPlayback(forceRender);
    }else{playbackSyncKey='';playbackEpochMs=null;currentMatrixIndex=-1;if(forceRender)index=0;showNext(forceRender);}
  };
  const refreshPlayer=async(force=false)=>{
    if(statePollRunning){if(force)pendingForcedRefresh=true;return;}statePollRunning=true;
    try{
      const previous=contentIdentity;if(!await fetchState())return;
      applyPlayerBackground(playerState.display);contentIdentity=playbackIdentity(playerState);if(!playerState.slides.length)preloadImages.clear();applyMatrixViewport();applyEmergency();
      if(force||previous!==contentIdentity)startPlayback(true);else if(playerState?.playbackSync)startSynchronizedPlayback(false);
      // State already carries commands. Never replay them from an offline snapshot.
      if(!playerStateOffline)await handleCommands(playerState.commands);
    }finally{statePollRunning=false;if(pendingForcedRefresh){pendingForcedRefresh=false;refreshPlayer(true);}}
  };
  let initial=await fetchState(),initialRetryDelay=3000;
  while(!initial){
    document.body.innerHTML='<main class="player-error"><strong>Warte auf Display-Verbindung</strong><p>Der Player versucht es automatisch erneut. Falls die Verbindung ausbleibt, bitte Netzwerk, Player-URL und Geräteschlüssel prüfen.</p></main>';
    await new Promise(resolve=>setTimeout(resolve,initialRetryDelay));
    initialRetryDelay=Math.min(initialRetryDelay*2,30000);initial=await fetchState();
  }
  renderShell(initial);contentIdentity=playbackIdentity(initial);document.querySelector('#player-clock').textContent=new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
  applyEmergency();document.fonts?.ready.then(()=>{emergencyFitIdentity='';emergencyGroupIdentity='';applyEmergency();});startPlayback(true);await handleCommands(initial.commands);
  // Spread many players across the five-second window; no extra command request.
  setTimeout(()=>{refreshPlayer();setInterval(()=>refreshPlayer(),5000);},Math.random()*5000);
  // Idle/single-slide status rides the state poll; only explicit command ACKs need a separate request.
  setInterval(()=>{updatePlaybackClocks(document,playerState?.display,Date.now()+serverClockOffsetMs);playbackProof?.tick();},1000);
  document.addEventListener('visibilitychange',()=>playbackProof?.tick());
  window.addEventListener('online',()=>refreshPlayer());
  window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{applyMatrixViewport();if(playerState?.emergency){emergencyGroupIdentity='';applyEmergency();}if(currentItem?.slide?.orientation==='auto'&&itemOrientation(currentItem)!==renderedOrientation)renderPlayerItem(currentItem,false,synchronizedPosition()?.elapsedMs||0);},120);});
  window.addEventListener('beforeunload',()=>{clearTimeout(warningPresentationTimer);clearInterval(compactWarningScrollTimer);playbackProof?.stop();void keepDisplayAwake.release();});
}

const playerSlug = new URLSearchParams(window.location.search).get('display');
if (playerSlug) {
  renderDisplayPlayer(playerSlug);
  return;
}

const cmsIntegrated = kioskyRuntime.platform === 'wordpress';
const cmsManagedServices = kioskyRuntime.platform !== 'standalone';
if (cmsManagedServices) document.querySelectorAll('[data-standalone-only]').forEach(element => element.remove());
if (cmsIntegrated) document.body.classList.add('cms-integrated', 'cms-wordpress');

if (cmsManagedServices) {
  document.body.classList.add('cms-managed-services');
  document.querySelectorAll('[data-view="media"], [data-view="users"]').forEach(element => { element.hidden = true; });
}

const state = {
  licensedModules: [],
  view: 'dashboard',
  currentUser: null,
  users: [],
  userInvitations: [],
  events: [],
  eventSchedule: [],
  currentScheduleEventId: null,
  selectedEvents: new Set(),
  selectedSlides: new Set(),
  selectedChannels: new Set(),
  channelBulkBusy: false,
  contentScope: 'standard',
  crewbrainPreview: [],
  crewbrainPreviewSelection: new Set(),
  crewbrainPreviewPage: 1,
  crewbrainPreviewPageSize: '25',
  crewbrainPreviewTotal: 0,
  crewbrainPreviewExcluded: 0,
  activeSource: null,
  integrationSources: {},
  titleExclusions: [],
  calendarCategory: 'all',
  scheduleDay: 'so',
  selectedScheduleContent: null,
  weekOffset: 0
};

const pageMeta = {
  dashboard: ['Willkommen', ''],
  events: ['Veranstaltungen', 'Programm und Veröffentlichung'],
  displays: ['Displays', 'Digital Signage im Haus'],
  menus: ['Speisekarten', 'Karten und Inhalte für Küche und Restaurant'],
  channels: ['Slides & Kanäle', 'Content und Abspielreihenfolge'],
  advertising: ['Werbung', 'Werbeslides und standortbezogene Werbekanäle'],
  media: ['Mediendatenbank', 'Zentrale Bilder, Vektoren und Videos'],
  schedule: ['Display-Zeitplan', 'Drag-and-drop-Ausspielung'],
  operations: ['Presets & Warnhinweise', 'Player-Monitoring, Presets und Warnhinweise'],
  integrations: ['Schnittstellen', 'Datenquellen und Synchronisation'],
  settings: ['Einstellungen', 'Funktionsbereiche modular ein- und ausschalten'],
  updates: ['Updates', 'Kiosky-Version und Release Notes'],
  users: ['Benutzerverwaltung', 'Konten, Rollen und Zugriff'],
  features: ['Funktionen & Hilfe', 'Alles, was Kiosky kann']
};

const navItems = document.querySelectorAll('[data-view]');
const panels = document.querySelectorAll('[data-view-panel]');
const pageTitle = document.querySelector('#page-title');
const pageContext = document.querySelector('#page-context');
const appShell = document.querySelector('#app-shell');
const sidebar = document.querySelector('.sidebar');
const navigationToggle = document.querySelector('.mobile-menu');
const navigationBackdrop = document.querySelector('.nav-backdrop');
const sidebarClose = document.querySelector('.sidebar-close');
const compactNavigation = window.matchMedia('(max-width: 900px)');
const toast = document.querySelector('#toast');
let toastTimer;

function storedDesktopNavigationState() {
  try { return localStorage.getItem('kiosky-sidebar-collapsed') === 'true'; }
  catch { return false; }
}

function updateNavigationAccessibility() {
  const expanded = compactNavigation.matches ? sidebar.classList.contains('is-open') : !appShell.classList.contains('sidebar-collapsed');
  navigationToggle.setAttribute('aria-expanded', String(expanded));
  navigationToggle.setAttribute('aria-label', expanded ? 'Navigation ausblenden' : 'Navigation einblenden');
}

function closeCompactNavigation() {
  sidebar.classList.remove('is-open');
  navigationBackdrop.classList.remove('is-visible');
  document.body.classList.remove('navigation-open');
  updateNavigationAccessibility();
}

function toggleNavigation() {
  if (compactNavigation.matches) {
    const opens = !sidebar.classList.contains('is-open');
    sidebar.classList.toggle('is-open', opens);
    navigationBackdrop.classList.toggle('is-visible', opens);
    document.body.classList.toggle('navigation-open', opens);
  } else {
    const collapsed = !appShell.classList.contains('sidebar-collapsed');
    appShell.classList.toggle('sidebar-collapsed', collapsed);
    try { localStorage.setItem('kiosky-sidebar-collapsed', String(collapsed)); } catch { /* private browsing */ }
  }
  updateNavigationAccessibility();
}

function syncNavigationMode() {
  closeCompactNavigation();
  appShell.classList.toggle('sidebar-collapsed', !compactNavigation.matches && storedDesktopNavigationState());
  updateNavigationAccessibility();
}

syncNavigationMode();
compactNavigation.addEventListener?.('change', syncNavigationMode);

localStorage.removeItem('kiosky-active-source');
fetch(apiUrl('/api/health'), { headers: { Accept: 'application/json' } })
  .then(response => response.ok ? response.json() : null)
  .then(result => { if (result && result.buildNumber) document.querySelector('#build-number').textContent = result.buildNumber; })
  .catch(() => { /* static preview keeps the embedded build number */ });

function setView(view) {
  const hiddenSettingsRecovery=view==='settings'&&state.currentUser?.role==='admin'&&state.currentUser?.canManageSettings!==false&&window.location.hash.slice(1)==='settings';
  if (!navigationViewAvailable(view)&&!hiddenSettingsRecovery) view = firstAvailableNavigationView();
  state.view = view;
  state.contentScope=view==='advertising'?'advertising':view==='channels'?'standard':state.contentScope||'standard';
  panels.forEach(panel => panel.classList.toggle('is-active', panel.dataset.viewPanel === view || (view==='advertising'&&panel.dataset.viewPanel==='channels')));
  navItems.forEach(item => {
    const active = item.dataset.view === view || (item.dataset.view === 'settings' && ['integrations', 'users'].includes(view));
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
  });
  pageTitle.textContent = pageMeta[view][0];
  pageContext.textContent = pageMeta[view][1];
  if (compactNavigation.matches) closeCompactNavigation();
  history.replaceState(null, '', `#${view}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (view === 'integrations') {
    loadIntegrationSources();
    if(['crewbrain','easyjob'].some(licenseAllows))loadTitleExclusions();
    if (licenseAllows('crewbrain')&&!state.crewbrainConfigLoaded) loadCrewBrainConfiguration();
    if(licenseAllows('easyjob'))loadEasyJobConfiguration();
    if(licenseAllows('api'))loadApiUsers();
  }
  if(view==='settings'){showSettingsLevel();loadFeatureSettings();}
  if (view === 'menus'){mountMenuModule('menu-module-root','cards');if(state.currentUser?.role==='admin'&&state.currentUser?.canManageSettings!==false){loadMenuModuleSettings();loadMenuShareSettings();}}
  if (view === 'users') loadUsers();
  if (view === 'events') loadEvents();
  if (['channels','advertising'].includes(view)){loadContent();void loadCustomerContent();}
  if (view === 'media') void refreshMedia().catch(error=>showToast(error.message));
  if (view === 'displays') loadDisplays();
  if (view === 'schedule') loadScheduling();
  if (view === 'operations') loadOperations();
  if (view === 'updates') loadUpdates();
  if (view === 'dashboard') loadDashboard();
}

function renderUpdates(update) {
  document.querySelector('#update-installed-version').textContent=update.installedVersion||'–';
  document.querySelector('#update-available-version').textContent=update.availableVersion||'–';
  document.querySelector('#update-installation-mode').textContent=update.installationMode==='composer'?'TYPO3 Composer':update.installationMode==='classic'?'TYPO3 Classic':update.installationMode==='wordpress'?'WordPress-Plugin':'Standalone-Installation';
  document.querySelector('#update-checked-at').textContent=update.checkedAt?`Geprüft ${new Date(update.checkedAt).toLocaleString('de-DE')}`:'Noch nicht geprüft';
  const label=document.querySelector('#update-state-label');
  label.textContent=update.updateAvailable?'Update verfügbar':'Aktuell';
  label.className=`tag ${update.updateAvailable?'orange':'green'}`;
  document.querySelector('#update-release-notes').innerHTML=update.releaseNotes
    ? `<p>${escapeHtml(update.releaseNotes).replace(/\n{2,}/g,'</p><p>').replace(/\n/g,'<br>')}</p>`
    : '<p>Für diese Version wurden keine eingebetteten Release Notes geliefert.</p>';
  const link=document.querySelector('#update-release-link');
  link.hidden=!update.releaseNotesUrl;
  if(update.releaseNotesUrl)link.href=update.releaseNotesUrl;
  const error=document.querySelector('#update-error');
  error.hidden=!update.lastError;
  error.textContent=update.lastError||'';
  const install=document.querySelector('#update-install');
  install.disabled=!update.updateAvailable||!update.canInstall;
  document.querySelector('#update-install-note').textContent=update.restartRequired
    ? 'Das Update wurde vorbereitet. Kiosky wird neu gestartet.'
    : update.canInstall?'Paketprüfung, Sicherung, Migration und Cache-Leerung laufen automatisch.':'Für diese Installation ist kein One-Click-Update verfügbar.';
  const badge=document.querySelector('#update-nav-badge');
  badge.hidden=!update.updateAvailable;
}

async function loadUpdates(check=false){
  try{
    const result=await apiRequest(check?'/api/updates/check':'/api/updates/status',check?{method:'POST',body:'{}'}:{});
    renderUpdates(result.update);
    if(check)showToast(result.update.updateAvailable?`Kiosky ${result.update.availableVersion} ist verfügbar.`:'Kiosky ist aktuell.');
  }catch(error){showToast(error.message);}
}

document.querySelector('#update-check')?.addEventListener('click',async event=>{
  event.currentTarget.disabled=true;
  try{await loadUpdates(true);}finally{event.currentTarget.disabled=false;}
});
document.querySelector('#update-install')?.addEventListener('click',async event=>{
  if(!confirm('Kiosky jetzt prüfen, sichern und aktualisieren? Das Backend kann währenddessen kurzzeitig nicht erreichbar sein.'))return;
  event.currentTarget.disabled=true;
  try{
    const result=await apiRequest('/api/updates/install',{method:'POST',body:'{}'});
    renderUpdates(result.update);
    showToast(result.scheduled?'Update wird installiert. Kiosky startet anschließend neu.':'Kein Update erforderlich.');
  }catch(error){showToast(error.message);event.currentTarget.disabled=false;}
});

function updateDashboardHeading(date=new Date(Date.now()+(state.dashboardClockOffset||0))){
  const timezone=state.dashboardTimezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Berlin';
  const hour=Number(new Intl.DateTimeFormat('de-DE',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'}).formatToParts(date).find(part=>part.type==='hour')?.value);
  const salutation=hour<11?'Guten Morgen':hour<18?'Guten Tag':'Guten Abend';
  const firstName=state.currentUser?.displayName?.trim().split(/\s+/)[0]||'Willkommen';
  pageMeta.dashboard=[`${salutation}, ${firstName}`,new Intl.DateTimeFormat('de-DE',{timeZone:timezone,weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(date)];
  if(state.view==='dashboard'){pageTitle.textContent=pageMeta.dashboard[0];pageContext.textContent=pageMeta.dashboard[1];}
}

function renderDisplayStatus(displays) {
  const online = displays.filter(display => display.online).length;
  const label = document.querySelector('#sidebar-display-status');
  label.textContent = `${online} von ${displays.length} Displays online`;
  label.parentElement.dataset.status = online > 0 ? 'active' : 'inactive';
}

let dashboardRequests=0;
function dashboardTime(value,timezone){const time=Date.parse(value||'');return Number.isFinite(time)?new Intl.DateTimeFormat('de-DE',{timeZone:timezone,hour:'2-digit',minute:'2-digit'}).format(time):'–';}
function dashboardDate(value){const time=Date.parse((value||'')+'T12:00:00Z');return Number.isFinite(time)?new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',weekday:'short',day:'2-digit',month:'2-digit',year:'numeric'}).format(time):'Termin offen';}
function dashboardEventCard(event,label,summary){
  if(!event)return `<article class="dashboard-event-card"><p class="eyebrow">${escapeHtml(label)}</p><p class="property-note">${label==='Aktuell / heute'?'Heute keine weitere Veranstaltung.':'Keine nächste Veranstaltung hinterlegt.'}</p></article>`;
  const tomorrow=new Date(Date.parse(summary.today+'T12:00:00Z')+86400000).toISOString().slice(0,10),day=event.date===summary.today?'Heute':event.date===tomorrow?'Morgen':dashboardDate(event.date);
  return `<article class="dashboard-event-card"><header><p class="eyebrow">${escapeHtml(label)}</p><span class="tag ${eventStatusTones[event.status]||'muted'}">${escapeHtml(eventStatusLabels[event.status]||event.status)}</span></header><strong>${escapeHtml(event.title)}</strong>${event.subtitle?`<p>${escapeHtml(event.subtitle)}</p>`:''}<div class="dashboard-event-time">${escapeHtml(day)} · ${dashboardTime(event.startsAt,summary.timezone)}</div><small>${escapeHtml(event.room||'Ort offen')}${event.admissionStart?` · Einlass ${dashboardTime(event.admissionStart,summary.timezone)}`:''}</small>${event.status==='postponed'&&event.rescheduledAt?`<small>Verlegt auf ${escapeHtml(new Intl.DateTimeFormat('de-DE',{timeZone:summary.timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(event.rescheduledAt)))}</small>`:''}</article>`;
}
function renderDashboard(summary){
  const {events,displays,channels,changes}=summary;
  state.dashboardTimezone=summary.timezone;state.dashboardClockOffset=Date.parse(summary.serverTime)-Date.now();updateDashboardHeading();
  const status=document.querySelector('#sidebar-display-status');status.textContent=`${displays.online} von ${displays.total} Displays online`;status.parentElement.dataset.status=displays.online?'active':'inactive';
  document.querySelector('#dashboard-event-count').textContent=events.total;
  document.querySelector('#dashboard-display-count').innerHTML=`${displays.online} <small>/ ${displays.total}</small>`;
  document.querySelector('#dashboard-display-note').textContent=displays.total?`${displays.online} Player aktuell online`:'Noch keine Displays angelegt';
  document.querySelector('#dashboard-channel-count').textContent=channels.published;
  document.querySelector('#dashboard-next-time').textContent=changes.next?dashboardTime(changes.next.at,summary.timezone):'–';
  document.querySelector('#dashboard-next-note').textContent=changes.next?`${changes.next.kind==='end'?'Ende':'Beginn'} · ${changes.next.targetName}`:'Heute kein weiterer Wechsel geplant';
  for(const [key,label] of [['landscape','Querformat'],['portrait','Hochformat']]){document.querySelector('#dashboard-'+key+'-count').textContent=`${displays[key].total} ${label}`;document.querySelector('#dashboard-'+key+'-note').textContent=displays[key].total?`${displays[key].online} online`:'keine Displays';}
  document.querySelector('#dashboard-change-count').textContent=changes.total?`${changes.total} geplante Wechsel`:'Keine geplanten Wechsel';
  document.querySelector('#dashboard-change-note').textContent=`Heute · ${changes.remaining} noch bevorstehend`;
  document.querySelector('#dashboard-event-list').innerHTML=dashboardEventCard(events.current,'Aktuell / heute',summary)+dashboardEventCard(events.next,'Danach',summary);
  document.querySelector('#dashboard-day-note').textContent=`${dashboardDate(summary.today)} · ${summary.timezone} · Stand ${dashboardTime(summary.serverTime,summary.timezone)}`;
  const now=Date.parse(summary.serverTime);
  document.querySelector('#dashboard-changes-list').innerHTML=changes.items.map(item=>`<li class="dashboard-change ${Date.parse(item.at)<=now?'is-past':''}"><time datetime="${escapeHtml(item.at)}">${dashboardTime(item.at,summary.timezone)}</time><div><strong>${item.kind==='end'?'Ende der Zeitzuweisung':escapeHtml(item.contentName)}</strong><small>${escapeHtml(item.targetName)} · ${item.kind==='end'?'Zurück zur regulären Ausspielung':item.contentType==='slide'?'Slide':'Kanal'}${item.ruleName?' · '+escapeHtml(item.ruleName):''}</small></div><span class="tag muted">${Date.parse(item.at)<=now?'Bereits erreicht':'Geplant'}</span></li>`).join('')||'<li class="property-note">Heute keine Inhaltswechsel geplant.</li>';
  const limit=document.querySelector('#dashboard-changes-limit');limit.hidden=!changes.truncated;limit.textContent=changes.truncated?`Die ersten ${changes.items.length} von ${changes.total} Wechseln werden angezeigt. Alle Einträge findest du in der Zeitplanung.`:'';
  applyLicenseVisibility();
}
async function loadDashboard(passive=false){
  const isCurrent=beginCatalogLoad('dashboard');dashboardRequests++;
  try{const summary=await apiRequest('/api/dashboard/summary');if(!isCurrent())return;if(!summary?.events||!summary?.displays||!Array.isArray(summary?.changes?.items)||!summary.timezone||!Number.isFinite(Date.parse(summary.serverTime)))throw new Error('Die Übersicht konnte nicht vollständig geladen werden.');renderDashboard(summary);if(!passive)void loadDwdOverview(false,summary.warningLocations);}
  catch(error){if(isCurrent())showToast(error.message);}
  finally{dashboardRequests--;}
}
document.addEventListener('click',event=>{if(event.target.closest('[data-dashboard-refresh]'))void loadDashboard();});

function showToast(message) {
  if(!message)return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

navItems.forEach(item => item.addEventListener('click', () => setView(item.dataset.view)));
window.addEventListener('hashchange', () => {
  const view = window.location.hash.slice(1);
  if (state.currentUser && pageMeta[view] && view !== state.view) {
    if(document.querySelector('dialog[open]')){history.replaceState(null,'',`#${state.view}`);return;}
    setView(view);
  }
});
document.querySelectorAll('[data-view-link]').forEach(item => item.addEventListener('click', () => setView(item.dataset.viewLink)));

function showSettingsLevel(level = '') {
  if(licensedSettingsModules[level]&&!licenseAllows(licensedSettingsModules[level]))level='';
  const overview = document.querySelector('[data-settings-overview]');
  const details = [...document.querySelectorAll('[data-settings-detail]')];
  if (!overview) return;
  overview.hidden = Boolean(level);
  details.forEach(detail => { detail.hidden = detail.dataset.settingsDetail !== level; });
  document.querySelectorAll('[data-view-panel="settings"] .settings-menu button').forEach(button => {
    const active = level ? button.dataset.settingsOpen === level : button.hasAttribute('data-settings-home');
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('[data-settings-home]').forEach(button => button.addEventListener('click', () => {
  if (state.view !== 'settings') setView('settings'); else showSettingsLevel();
}));
document.querySelectorAll('[data-settings-open]').forEach(button => button.addEventListener('click', () => {
  const level = button.dataset.settingsOpen;
  if (state.view !== 'settings') {
    if(state.currentUser?.role==='admin')history.replaceState(null,'','#settings');
    setView('settings');
  }
  showSettingsLevel(level);
  if(level==='modules'&&licenseAllows('menus'))loadMenuModuleSettings(true);
  if(level==='licensing')loadLicensing();
  if(level==='fonts')loadFontSettings();
  if(level==='advertising'&&licenseAllows('advertising'))loadAdvertisingSettings();
  if(level==='calendar'&&licenseAllows('events'))loadPublicCalendarSettings();
  if(level==='events'&&licenseAllows('events'))loadEventFieldSettings();
  if(level==='zugangswerk'&&!cmsManagedServices)loadZugangswerkSettings();
}));
document.querySelectorAll('[data-settings-anchor]').forEach(button => button.addEventListener('click', () => {
  const target = document.getElementById(button.dataset.settingsAnchor);
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  target.classList.add('settings-focus');
  window.setTimeout(() => target.classList.remove('settings-focus'), 1200);
}));

const featureSearch = document.querySelector('#feature-search');
const featureCards = [...document.querySelectorAll('.feature-card')];
const featureFilters = [...document.querySelectorAll('[data-feature-filter]')];
let activeFeatureFilter = 'all';

function filterFeatures() {
  const query = featureSearch.value.trim().toLocaleLowerCase('de-DE');
  let visibleCount = 0;
  featureCards.forEach(card => {
    const matchesCategory = activeFeatureFilter === 'all' || card.dataset.featureCategory === activeFeatureFilter;
    const searchableText = `${card.textContent} ${card.dataset.featureSearch || ''}`.toLocaleLowerCase('de-DE');
    const visible = card.dataset.licenseHidden!=='true'&&matchesCategory && (!query || searchableText.includes(query));
    card.hidden = !visible;
    if (visible) visibleCount += 1;
  });
  document.querySelector('#feature-result-count').textContent = `${visibleCount} ${visibleCount === 1 ? 'Bereich' : 'Bereiche'}`;
  document.querySelector('#feature-empty').hidden = visibleCount !== 0;
}

featureSearch.addEventListener('input', filterFeatures);
featureFilters.forEach(button => button.addEventListener('click', () => {
  activeFeatureFilter = button.dataset.featureFilter;
  featureFilters.forEach(filter => filter.classList.toggle('is-active', filter === button));
  filterFeatures();
}));
document.addEventListener('keydown', event => {
  if (event.key === '/' && state.view === 'features' && document.activeElement !== featureSearch) {
    event.preventDefault();
    featureSearch.focus();
  }
});

const productTour = document.querySelector('#product-tour');
const tourSteps = [
  { view: 'features', target: '.feature-hero', kicker: 'Orientierung', title: 'Vom Datensatz bis zum Display', description: 'Kiosky verbindet Veranstaltungen, Medien und Slides mit Kanälen, Zeitplänen und gekoppelten Playern. Die sechs Stationen zeigen den vollständigen Weg bis zur überwachten Ausspielung.', tip: 'Das ausführliche Praxis-Handbuch unter „Funktionen & Hilfe“ erklärt danach jeden Schritt mit den genauen Menüpunkten.' },
  { view: 'events', target: '[data-view-panel="events"]', kicker: '1 · Programmdaten', title: 'Veranstaltungen übernehmen und ergänzen', description: 'Lege Veranstaltungen manuell an oder importiere Projekte und Jobs über CrewBrain beziehungsweise easyjob. Prüfe Status, öffentliche Texte, Ablaufzeiten, Raum und Veranstaltungsbild; für mehrere importierte Termine stehen Massenaktionen bereit.', tip: 'easyjob-Bilder der Dokumentenart „Veranstaltungsbild“ werden automatisch in die Mediendatenbank übernommen. Jobbilder haben Vorrang vor Projektbildern.' },
  { view: 'channels', target: '[data-view-panel="channels"]', kicker: '2 · Inhalt', title: 'Slide gestalten und Kanal bauen', description: 'Erstelle eine Slide leer oder aus einer Vorlage, wähle feste oder responsive Ausrichtung und platziere Text, Medien, Wetter, QR-Code, Countdown, Wegweisung und dynamische Veranstaltungsfelder. Ordne fertige Slides anschließend mit Dauer und Übergang in einem Kanal.', tip: 'Fehlt ein Veranstaltungswert, bleibt der Platz des dynamischen Elements erhalten, sein sichtbarer Inhalt wird aber vollständig ausgeblendet.' },
  { view: 'schedule', target: '[data-view-panel="schedule"]', kicker: '3 · Planung', title: 'Inhalt einem Ziel und Zeitraum zuweisen', description: 'Ziehe einen veröffentlichten Kanal oder eine einzelne Slide in der Tages- oder Wochenansicht auf ein Display, eine Gruppe oder eine Matrix. Lege Start, Ende, Wiederholung und Priorität fest und entscheide bei Konflikten zwischen zusätzlicher oder ersetzender Planung.', tip: 'Ohne aktive Planung läuft der Standardkanal des Displays beziehungsweise der Matrix weiter.' },
  { view: 'displays', target: '[data-view-panel="displays"]', kicker: '4 · Player', title: 'Display anlegen und Player koppeln', description: 'Lege zuerst das Display mit Ausrichtung, Auflösungsmodus, Standort und Standardkanal an. Starte dann einen Browser-, Windows-, Linux- oder macOS-Universal-Player. Dessen sechsstelligen Code trägst du beim Display unter „Universal Player koppeln“ ein.', tip: 'Ein direkt beim Display heruntergeladener zugeordneter Desktop-Player enthält die feste Player-URL bereits und benötigt keinen Kopplungscode.' },
  { view: 'operations', target: '[data-view-panel="operations"]', kicker: '5 · Ausspielung', title: 'Betrieb kontrollieren und eingreifen', description: 'Prüfe Online-Status, zuletzt gemeldeten Inhalt und Offline-Cache. Fordere Synchronisierung oder Neuladen an und nutze Betriebspresets, Warnvorlagen oder DWD-Warnungen für eine gezielte, priorisierte Übernahme.', tip: 'Geschafft! Im Praxis-Handbuch findest du zusätzlich Einrichtung, Fehlerprüfung, Werbeautomatik, Schnittstellen, Benutzer und Updates.' }
];
let activeTourStep = 0;
let tourHighlight = null;

function clearTourHighlight() {
  tourHighlight?.classList.remove('tour-highlight');
  tourHighlight = null;
}

function renderTourStep() {
  const step = tourSteps[activeTourStep];
  clearTourHighlight();
  if (state.view !== step.view) setView(step.view);
  requestAnimationFrame(() => {
    tourHighlight = document.querySelector(step.target);
    tourHighlight?.classList.add('tour-highlight');
    tourHighlight?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  document.querySelector('#tour-step-label').textContent = `Station ${activeTourStep + 1} von ${tourSteps.length}`;
  document.querySelector('#tour-progress-bar').style.width = `${((activeTourStep + 1) / tourSteps.length) * 100}%`;
  document.querySelector('#tour-kicker').textContent = step.kicker;
  document.querySelector('#tour-title').textContent = step.title;
  document.querySelector('#tour-description').textContent = step.description;
  document.querySelector('#tour-tip').innerHTML = `<strong>Praxis-Tipp</strong><span>${step.tip}</span>`;
  document.querySelector('#tour-previous').disabled = activeTourStep === 0;
  document.querySelector('#tour-next').textContent = activeTourStep === tourSteps.length - 1 ? 'Tour abschließen' : 'Weiter';
}

function openProductTour() {
  activeTourStep = 0;
  productTour.hidden = false;
  document.body.classList.add('tour-open');
  renderTourStep();
  document.querySelector('#close-product-tour').focus();
}

function closeProductTour(completed = false) {
  clearTourHighlight();
  productTour.hidden = true;
  document.body.classList.remove('tour-open');
  if (completed) {
    setView('features');
    showToast('Tour abgeschlossen – du bist bereit für deinen ersten Workflow.');
  }
  document.querySelector('#start-product-tour')?.focus();
}

document.querySelector('#start-product-tour').addEventListener('click', openProductTour);
productTour.addEventListener('click', event => {
  const action = event.target.closest('#close-product-tour, #tour-previous, #tour-next');
  if (!action) return;
  if (action.id === 'close-product-tour') { closeProductTour(); return; }
  if (action.id === 'tour-previous') { if (activeTourStep > 0) { activeTourStep -= 1; renderTourStep(); } return; }
  if (activeTourStep === tourSteps.length - 1) closeProductTour(true);
  else { activeTourStep += 1; renderTourStep(); }
});
document.addEventListener('keydown', event => {
  if (productTour.hidden) return;
  if (event.key === 'Escape') closeProductTour();
  if (event.key === 'ArrowRight') document.querySelector('#tour-next').click();
  if (event.key === 'ArrowLeft' && activeTourStep > 0) document.querySelector('#tour-previous').click();
});
navigationToggle.addEventListener('click', toggleNavigation);
navigationBackdrop.addEventListener('click', closeCompactNavigation);
sidebarClose.addEventListener('click', closeCompactNavigation);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && compactNavigation.matches && sidebar.classList.contains('is-open')) closeCompactNavigation();
});

document.querySelectorAll('[data-action="new-event"]').forEach(button => button.addEventListener('click', async () => {
  button.disabled=true;try{setView('events');await loadEvents();await openEventEditor();}finally{button.disabled=false;}
}));

document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', async () => {setView('operations');await loadOperations();const preset=state.presets.find(item=>item.id===`preset-${button.dataset.preset}`);if(preset){document.querySelector(`[data-apply-preset="${preset.id}"]`)?.click();}else showToast('Preset wurde nicht gefunden.');}));

// Authentication and account
const roleLabels = { admin: 'Administrator', editor: 'Redakteur', designer: 'Mediengestalter', viewer: 'Betrachter' };

let fontCatalogRequest=null,fontCatalogLoadedAt=0,pendingNativeFont=null;
async function loadFontCatalog(force=false){
  if(!force&&fontCatalogLoadedAt&&performance.now()-fontCatalogLoadedAt<30000)return;
  fontCatalogRequest??=apiRequest('/api/fonts').then(result=>{globalThis.KioskyFonts?.setCatalog(result.fonts);fontCatalogLoadedAt=performance.now();}).catch(()=>{}).finally(()=>{fontCatalogRequest=null;});return fontCatalogRequest;
}
function renderFontSettings(){
  const fonts=globalThis.KioskyFonts?.catalog()||[];
  document.querySelector('#font-settings-list').innerHTML=fonts.length?fonts.map(font=>`<div class="font-settings-item"><div><strong>${escapeHtml(font.name)}</strong><small>${escapeHtml(font.format)} · ${Math.round(font.size/1024)} KB</small></div><button class="button button-secondary" type="button" data-delete-font="${font.id}">Entfernen</button></div>`).join(''):'<p>Noch keine eigenen Schriften hinterlegt. Die Systemschriften stehen bereits zur Auswahl.</p>';
}
async function loadFontSettings(){
  document.querySelector('#font-native-select').hidden=kioskyRuntime.platform==='standalone';
  try{const result=await apiRequest('/api/settings/fonts');globalThis.KioskyFonts?.setCatalog(result.fonts);renderFontSettings();}catch(error){document.querySelector('#font-settings-message').textContent=error.message;}
}
document.querySelector('#font-native-select').addEventListener('click',()=>openMediaLibrary(asset=>{pendingNativeFont=asset;document.querySelector('#font-selected-file').textContent=asset.name;if(!document.querySelector('#font-upload-name').value)document.querySelector('#font-upload-name').value=asset.name.replace(/\.(woff2?|ttf|otf)$/i,'');},'font','Vorhandene Schriftdatei auswählen'));
document.querySelector('#font-upload-file').addEventListener('change',event=>{const file=event.target.files[0];if(file&&!document.querySelector('#font-upload-name').value)document.querySelector('#font-upload-name').value=file.name.replace(/\.(woff2?|ttf|otf)$/i,'');});
document.querySelector('#font-upload-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.currentTarget.querySelector('button[type=submit]'),message=document.querySelector('#font-settings-message');button.disabled=true;message.textContent='';
  try{
    const payload={name:document.querySelector('#font-upload-name').value.trim()};
    const file=document.querySelector('#font-upload-file').files[0];
    if(file||kioskyRuntime.platform==='standalone'){if(!file||file.size>2000000)throw new Error('Bitte eine Schriftdatei mit höchstens 2 MB auswählen.');
      await new FontFace('KioskyUploadValidation',await file.arrayBuffer()).load();
      payload.data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Die Schriftdatei konnte nicht gelesen werden.'));reader.readAsDataURL(file);});
    }else{if(!pendingNativeFont)throw new Error('Bitte eine Schriftdatei im CMS-Medienbrowser auswählen.');payload.assetId=pendingNativeFont.id;}
    const result=await apiRequest('/api/settings/fonts',{method:'POST',body:JSON.stringify(payload)});globalThis.KioskyFonts?.setCatalog(result.fonts);fontCatalogLoadedAt=performance.now();renderFontSettings();event.target.reset();pendingNativeFont=null;document.querySelector('#font-selected-file').textContent='';message.textContent='Schriftart gespeichert und im Editor verfügbar.';
  }catch(error){message.textContent=error.message||'Die Schriftdatei konnte nicht gespeichert werden.';}finally{button.disabled=false;}
});
document.querySelector('#font-settings-list').addEventListener('click',async event=>{const button=event.target.closest('[data-delete-font]');if(!button)return;button.disabled=true;try{const result=await apiRequest('/api/settings/fonts/'+button.dataset.deleteFont,{method:'DELETE'});globalThis.KioskyFonts?.setCatalog(result.fonts);renderFontSettings();}catch(error){document.querySelector('#font-settings-message').textContent=error.message;button.disabled=false;}});

const apiPendingReads=new Map();let apiMutationEpoch=0;
function obsoleteApiRequest(){const error=new Error('');error.name='AbortError';error.code='OBSOLETE_REQUEST';return error;}
function apiRequestCurrent(identity,epoch,protectSnapshot){return state.currentUser===identity&&(!protectSnapshot||apiMutationEpoch===epoch);}
function protectedCatalogueRead(path,options,read){return read&&options.responseType!=='blob'&&/^\/api\/(?:slides|channels|templates|events|displays|locations|display-groups|matrix-displays|schedules|schedule-target-order|operations|presets|warnings|warning-templates|trash|media|settings)(?:[/?]|$)/.test(path);}
async function performApiRequest(path,options,identity,epoch,read){
  const protectSnapshot=protectedCatalogueRead(path,options,read);
  const method=String(options.method||'GET').toUpperCase(),controller=new AbortController(),callerSignal=options.signal;
  const defaultTimeout=read&&options.responseType!=='blob'?(path.startsWith('/api/integrations/')||path.startsWith('/api/updates')?120000:30000):0;
  const timeoutMs=Number.isFinite(options.timeoutMs)&&options.timeoutMs>=0?Math.min(options.timeoutMs,300000):defaultTimeout;
  let timedOut=false;const abort=()=>controller.abort(callerSignal.reason);
  if(callerSignal?.aborted)abort();else callerSignal?.addEventListener('abort',abort,{once:true});
  const timer=timeoutMs>0?setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs):null;
  try{
    const {responseType,timeoutMs:ignoredTimeout,...requestOptions}=options;
    const response=await fetch(apiUrl(path),{...requestOptions,signal:controller.signal,credentials:'same-origin',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...kioskyRuntime.requestHeaders,...(options.headers||{})}});
    if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();
    if(response.ok&&responseType==='blob'){const result=await response.blob();if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();return result;}
    if(response.ok&&(response.status===204||method==='HEAD'))return null;
    let result=null;try{result=await response.json();}catch(error){if(controller.signal.aborted)throw error;}
    if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();
    if(!response.ok){
      if(response.status===401&&!cmsManagedServices&&state.currentUser&&!path.startsWith('/api/auth/'))await showLogin();
      const error=new Error(result?.error?.message||`Serveranfrage fehlgeschlagen (HTTP ${response.status}).`);error.code=result?.error?.code;error.status=response.status;throw error;
    }
    if(!result||typeof result!=='object'){const error=new Error('Der Server hat keine gültigen Kiosky-Daten geliefert. Der bisherige Stand bleibt erhalten. Bitte Anmeldung und Verbindung prüfen.');error.code='INVALID_RESPONSE';throw error;}
    return result;
  }catch(error){
    if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();
    if(timedOut){const failure=new Error(read?'Die Serverantwort dauert zu lange. Der bisherige Stand bleibt erhalten. Bitte Verbindung prüfen und erneut laden.':'Die Bestätigung dauert zu lange. Ob die Anfrage verarbeitet wurde, ist unklar. Bitte zuerst neu laden und prüfen, bevor du sie wiederholst.');failure.code='REQUEST_TIMEOUT';throw failure;}
    if(callerSignal?.aborted)throw callerSignal.reason||new DOMException('Anfrage abgebrochen.','AbortError');
    if(error instanceof TypeError){const failure=new Error(read?'Der Server ist nicht erreichbar. Der bisherige Stand bleibt erhalten. Bitte Verbindung prüfen.':'Die Verbindung wurde unterbrochen. Ob die Anfrage verarbeitet wurde, ist unklar. Bitte zuerst neu laden und prüfen, bevor du sie wiederholst.');failure.code='NETWORK_ERROR';throw failure;}
    throw error;
  }finally{if(timer!==null)clearTimeout(timer);callerSignal?.removeEventListener('abort',abort);}
}
async function apiRequest(path,options={}){
  const method=String(options.method||'GET').toUpperCase(),read=method==='GET'||method==='HEAD';
  if(!read){apiMutationEpoch++;apiPendingReads.clear();}
  const protectSnapshot=protectedCatalogueRead(path,options,read);
  const identity=state.currentUser,epoch=apiMutationEpoch,share=method==='GET'&&Object.keys(options).every(key=>key==='method'),existing=share?apiPendingReads.get(path):null;
  if(existing&&existing.identity===identity&&existing.epoch===epoch){const value=await existing.promise;if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();return structuredClone(value);}
  const entry={identity,epoch,promise:performApiRequest(path,options,identity,epoch,read)},stored=share&&apiPendingReads.size<100;
  if(stored)apiPendingReads.set(path,entry);
  try{const value=await entry.promise;if(!apiRequestCurrent(identity,epoch,protectSnapshot))throw obsoleteApiRequest();return share?structuredClone(value):value;}finally{if(stored&&apiPendingReads.get(path)===entry)apiPendingReads.delete(path);}
}
const catalogLoadSequences=new Map();
function beginCatalogLoad(key){const sequence=(catalogLoadSequences.get(key)||0)+1,identity=state.currentUser;catalogLoadSequences.set(key,sequence);return()=>catalogLoadSequences.get(key)===sequence&&state.currentUser===identity;}
function retainContentSelection(selected,records){const ids=new Set(records.map(record=>record.id));return new Set([...selected].filter(id=>ids.has(id)));}

const eventStatusLabels = {review:'Entwurf',ready:'Bereit',draft:'Entwurf',published:'Veröffentlicht',postponed:'Verlegt',cancelled:'Abgesagt',archived:'Archiviert',removed:'Gelöscht'};
const eventStatusTones = { review: 'blue', draft: 'muted', ready: 'coral', published: 'green', postponed:'coral', cancelled: 'coral', archived: 'muted', removed:'muted' };

function eventDateInput(value) {
  if (!value) return '';
  const digits = String(value).replace(/\D/g, '').slice(0, 8);
  return digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}` : '';
}

function eventTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isNaN(date.valueOf()) && /(?:T|Z|[+-]\d{2}:?\d{2})/.test(String(value))) {
    return new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  }
  const match = String(value).match(/T?(\d{2}):?(\d{2})(?::?\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/);
  return match ? `${match[1]}:${match[2]}` : '';
}

const eventTimeFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function eventLocalDateTime(value){const time=Date.parse(value||'');if(!Number.isFinite(time))return '';const parts=Object.fromEntries(eventTimeFormatter.formatToParts(time).map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;}
function eventTimestamp(date,time){
  if(!date||!time)return undefined;const local=`${date}T${time.length===5?time+':00':time}`,desired=Date.parse(local+'Z');if(!Number.isFinite(desired)||new Date(desired).toISOString().slice(0,19)!==local)throw new Error('Datum oder Uhrzeit ist ungültig.');
  const candidates=[];for(const hours of [-36,-12,0,12,36]){const sample=desired+hours*3600000,offset=Date.parse(eventLocalDateTime(new Date(sample).toISOString())+'Z')-sample,candidate=desired-offset;if(eventLocalDateTime(new Date(candidate).toISOString())===local)candidates.push(candidate);}
  if(!candidates.length)throw new Error('Diese Uhrzeit existiert wegen der Zeitumstellung nicht.');return new Date(Math.min(...candidates)).toISOString();
}
function eventEditorTimestamp(date,time,key){
  if(!date||!time)return undefined;const original=state.eventEditorOriginalInput||{},value=original[key],wall=eventLocalDateTime(value),anchor=eventDateInput(original.date)||eventLocalDateTime(original.eventStart).slice(0,10);
  if(wall&&anchor){if(date===anchor&&time===wall.slice(11,16))return value;const days=(Date.parse(wall.slice(0,10))-Date.parse(anchor))/86400000;date=new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);if(time===wall.slice(11,16))time=wall.slice(11);}
  return eventTimestamp(date,time);
}

function sortListRows(items,sort,valueFor,tieFor=item=>String(item.title||item.name||'')){
  const collator=new Intl.Collator('de-DE',{numeric:true,sensitivity:'base'}),direction=sort.direction==='desc'?-1:1;
  const missing=value=>value===undefined||value===null||String(value).trim()===''||(typeof value==='number'&&!Number.isFinite(value));
  return items.map((item,index)=>({item,index,value:valueFor(item,sort.key),tie:tieFor(item)})).sort((a,b)=>{
    const am=missing(a.value),bm=missing(b.value);if(am!==bm)return am?1:-1;
    const order=am?0:typeof a.value==='number'&&typeof b.value==='number'?a.value-b.value:collator.compare(String(a.value),String(b.value));
    return order*direction||collator.compare(String(a.tie),String(b.tie))||a.index-b.index;
  }).map(entry=>entry.item);
}
function eventListSortValue(item,key){
  if(key==='date'){const date=eventDateInput(item.date)||eventLocalDateTime(item.eventStart).slice(0,10);return date?date+'T'+(eventTimeInput(item.eventStart)||'00:00'):'';}
  if(key==='source')return item.sourceId==='source-crewbrain'?'CrewBrain':item.sourceId==='source-easyjob'?'easyjob':'Manuell';
  if(key==='status')return eventStatusLabels[item.status]||item.status;
  if(key==='venue')return item.venue||item.room||'';
  return item.title||'';
}
function sortEventRows(items){return sortListRows(items,state.eventSort||{key:'date',direction:'asc'},eventListSortValue,item=>eventListSortValue(item,'date')+' '+(item.title||''));}
function sortSlideRows(items){
  const events=new Map((state.events||[]).map(event=>[event.id,event]));
  return sortListRows(items,state.slideSort||{key:'updatedAt',direction:'desc'},(item,key)=>{
    if(['startsAt','endsAt','createdAt','updatedAt'].includes(key))return item[key]?Date.parse(item[key]):null;
    if(key==='date')return eventListSortValue(events.get(item.eventId)||{},'date');
    if(key==='source')return events.has(item.eventId)?eventListSortValue(events.get(item.eventId),'source'):item.automationKey?'Automatisch':'Manuell';
    if(key==='type')return slideTypeLabels[item.type]||item.type;
    if(key==='orientation')return orientationLabels[item.orientation||item.ratio]||item.orientation||item.ratio;
    if(key==='status')return eventStatusLabels[item.status]||item.status;
    if(key==='version')return Number(item.currentVersion||0);
    if(key==='tags')return (item.tags||[]).join(', ');
    return item.title||item.name||'';
  });
}
function eventSortHeader(key,label,selection=''){
  const sort=state.eventSort||{key:'date',direction:'asc'},active=sort.key===key,order=active?(sort.direction==='desc'?'descending':'ascending'):'none',next=active&&sort.direction==='asc'?'absteigend':'aufsteigend';
  return `<span role="columnheader" aria-sort="${order}">${selection}<button class="table-sort-button" type="button" data-event-sort="${key}" aria-label="${label} ${next} sortieren">${label}<i aria-hidden="true">${active?(sort.direction==='desc'?'↓':'↑'):'↕'}</i></button></span>`;
}
function setEventListSort(key,toggle=false){
  const previous=state.eventSort||{key:'date',direction:'asc'};state.eventSort={key,direction:toggle&&previous.key===key&&previous.direction==='asc'?'desc':'asc'};renderEvents();
}
function visibleEventRows(){
  const query = document.querySelector('#event-search').value.trim().toLowerCase();
  const statuses = new Set([...document.querySelectorAll('#event-status-filter input:checked')].map(input=>input.value));
  const objectType = document.querySelector('#event-object-filter').value;
  return sortEventRows(state.events.filter(item => (!query || [item.title, item.venue, item.externalNumber,item.organizer,item.eventType].some(value => String(value || '').toLowerCase().includes(query))) && statuses.has(item.status)&&(!objectType||item.externalObjectType===objectType)));
}
function renderEvents() {
  const rows = visibleEventRows(),selectable=rows.filter(item=>item.status!=='removed');
  const sort=state.eventSort||{key:'date',direction:'asc'};document.querySelector('#event-sort-column').value=sort.key;document.querySelector('#event-sort-direction').value=sort.direction;
  document.querySelector('#event-table').innerHTML = `<div class="table-row table-head" role="row">${eventSortHeader('title','Veranstaltung',`<label class="table-check"><input type="checkbox" id="event-select-all" aria-label="Alle sichtbaren Veranstaltungen auswählen" ${selectable.length&&selectable.every(item=>state.selectedEvents.has(item.id))?'checked':''} ${selectable.length?'':'disabled'}></label>`)}${eventSortHeader('date','Termin')}${eventSortHeader('venue','Ort')}${eventSortHeader('source','Quelle')}${eventSortHeader('status','Status')}<span role="columnheader" aria-label="Aktionen"></span></div>${rows.map(item => {
    const date = eventDateInput(item.date);
    const formattedDate = date ? new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Termin offen';
    const time = eventTimeInput(item.eventStart);
    const source = item.sourceId === 'source-crewbrain' ? 'CrewBrain' : item.sourceId === 'source-easyjob' ? 'easyjob' : 'Manuell';
    const syncLabel = item.syncStatus === 'manually_modified' ? 'redaktionell angepasst' : item.syncStatus === 'synced' ? 'synchronisiert' : 'manuell';
    const objectLabel=item.externalObjectType==='PROJECT'?'Projekt':item.externalObjectType==='JOB'?'Job':'';
    return `<div class="table-row" role="row" data-event-row="${escapeHtml(item.id)}"><span><label class="table-check"><input type="checkbox" data-event-select="${escapeHtml(item.id)}" ${state.selectedEvents.has(item.id)?'checked':''} ${item.status==='removed'?'disabled':''}><span><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.externalNumber || 'Eigene Veranstaltung')} · ${escapeHtml([objectLabel,item.eventType,item.organizer,syncLabel].filter(Boolean).join(' · '))}</small></span></label></span><span>${escapeHtml(formattedDate)}${time ? ` · ${escapeHtml(time)}` : ''}</span><span>${escapeHtml(item.venue || item.room || '–')}</span><span class="source-label">${escapeHtml(source)}</span><span><i class="tag ${eventStatusTones[item.status] || 'muted'}">${escapeHtml(eventStatusLabels[item.status] || item.status)}</i></span><button class="row-menu" type="button" data-edit-event="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.title)} bearbeiten">${item.status==='removed'?'Ansehen':'Bearbeiten'}</button></div>`;
  }).join('') || '<div class="event-table-empty">Keine passenden Veranstaltungen vorhanden. Importiere Termine aus CrewBrain oder easyjob oder lege eine Veranstaltung manuell an.</div>'}`;
  const checked=selectable.filter(item=>state.selectedEvents.has(item.id)).length;
  document.querySelector('#event-select-all').indeterminate=checked>0&&checked<selectable.length;
  const visibleIds=new Set(rows.map(item=>item.id)),drafts=state.events.filter(item=>state.selectedEvents.has(item.id)&&item.status==='draft').length,hidden=[...state.selectedEvents].filter(id=>!visibleIds.has(id)).length;
  const publishButton=document.querySelector('#bulk-publish-events');publishButton.disabled=!drafts||Boolean(state.eventPublicationBusy);publishButton.textContent=drafts?`${drafts} ${drafts===1?'gewählten Entwurf':'gewählte Entwürfe'} veröffentlichen`:'Gewählte Entwürfe veröffentlichen';
  document.querySelector('#event-selection-count').textContent=state.selectedEvents.size?`${state.selectedEvents.size} ausgewählt${hidden?` · ${hidden} außerhalb des aktuellen Filters`:''}`:'';
  const selected=state.selectedEvents.size,selectedImported=state.events.filter(item=>state.selectedEvents.has(item.id)&&item.sourceId).length;document.querySelector('#bulk-edit-events').disabled=!selectedImported;document.querySelector('#bulk-edit-events').title=selected&&!selectedImported?'Massenänderungen gelten nur für importierte Veranstaltungen':'';document.querySelector('#bulk-archive-events').disabled=!selected;document.querySelector('#bulk-delete-events').disabled=!selected||state.currentUser?.role!=='admin';
}

const eventEditorFieldLabels={title:'Titel (Pflichtfeld)',subtitle:'Untertitel',status:'Status',organizer:'Veranstalter / Kunde',eventType:'Veranstaltungs-/Jobtyp',date:'Datum',venue:'Spielort',room:'Raum / Saal',setupStart:'Aufbau / Veranstalter vor Ort',admissionStart:'Einlass',eventStart:'Beginn',breakStart:'Pause von',breakEnd:'Pause bis',eventEnd:'Ende',description:'Öffentliche Beschreibung',publicNotes:'Öffentliche Hinweise',internalNotes:'Interne Notizen',ticketUrl:'Ticket-Links / Anbieter',remainingTickets:'Ticketstatus / Restkarten',imageUrl:'Veranstaltungsbild / Mediathek',advertisingVideo:'Werbevideo / Mediathek',boxOfficeAvailable:'Abendkasse verfügbar',boxOfficeOpenAt:'Abendkasse öffnet',schedule:'Ablauf / Raumnutzung'};
const eventEditorFieldIds={title:'event-title',subtitle:'event-subtitle',status:'event-status',organizer:'event-organizer',eventType:'event-type',date:'event-date',venue:'event-venue',room:'event-room',setupStart:'event-setup',admissionStart:'event-admission',eventStart:'event-start',breakStart:'event-break',breakEnd:'event-break-end',eventEnd:'event-end',description:'event-description',publicNotes:'event-public-notes',internalNotes:'event-internal-notes',ticketUrl:'event-ticket-url',remainingTickets:'event-remaining-tickets',imageUrl:'event-image-url',advertisingVideo:'event-advertising-video-url',boxOfficeAvailable:'event-box-office',boxOfficeOpenAt:'event-box-office-open'};
function applyEventEditorFields(){
  const fields=state.eventFieldSettings?.fields||{};
  for(const [key,id] of Object.entries(eventEditorFieldIds)){const input=document.getElementById(id),wrapper=input.closest('.form-field,.toggle-label'),visible=key==='title'||fields[key]!==false;wrapper.hidden=!visible;wrapper.querySelectorAll('input,select,textarea,button').forEach(control=>{if(!visible&&!control.disabled){control.dataset.eventFieldDisabled='true';control.disabled=true;}else if(visible&&control.dataset.eventFieldDisabled==='true'){control.disabled=false;delete control.dataset.eventFieldDisabled;}});}
  if(document.querySelector('#event-type-new-controls').hidden)document.querySelector('#event-type-new').disabled=true;
  document.querySelector('#event-schedule-section').hidden=!state.currentScheduleEventId||fields.schedule===false;
  syncEventRescheduling();
  if(state.editingEventTemplateId)for(const id of ['event-status','event-date'])document.getElementById(id).closest('label').hidden=true;
}
function syncEventRescheduling(){const input=document.querySelector('#event-rescheduled-at'),show=document.querySelector('#event-status').value==='postponed'&&!state.editingEventTemplateId;input.closest('label').hidden=!show;input.disabled=!show;input.required=show;}
document.querySelector('#event-status').addEventListener('change',syncEventRescheduling);
function renderEventFieldSettings(settings={}){state.eventFieldSettings=settings;document.querySelector('#event-field-settings-options').innerHTML=Object.entries(eventEditorFieldLabels).map(([key,label])=>`<label class="toggle-label"><input type="checkbox" data-event-field-setting="${key}" ${key==='title'||settings.fields?.[key]!==false?'checked':''} ${key==='title'?'disabled':''}> ${escapeHtml(label)}</label>`).join('');}
async function loadEventFieldSettings(){try{const result=await apiRequest('/api/settings/events');renderEventFieldSettings(result.settings||{});await loadEventTypeCatalog();}catch(error){showToast(error.message);}}
document.querySelector('#event-field-settings-all').addEventListener('click',()=>{document.querySelectorAll('[data-event-field-setting]').forEach(input=>{input.checked=true;});});
document.querySelector('#event-field-settings-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;const fields=Object.fromEntries([...document.querySelectorAll('[data-event-field-setting]')].map(input=>[input.dataset.eventFieldSetting,input.checked]));try{const result=await apiRequest('/api/settings/events',{method:'PUT',body:JSON.stringify({fields})});renderEventFieldSettings(result.settings);if(document.querySelector('#event-dialog').open)applyEventEditorFields();showToast('Veranstaltungseinstellungen wurden gespeichert.');}catch(error){showToast(error.message);}finally{button.disabled=false;}});

async function loadEvents() {
  const isCurrent=beginCatalogLoad('events');
  try {
    const result = await licensedRead('/api/events');
    if(!isCurrent())return null;
    if(!Array.isArray(result?.data))throw new Error('Veranstaltungen konnten nicht vollständig geladen werden. Der bisherige Stand bleibt erhalten.');
    state.events = licenseAllows('events')?(result.data || []):[];
    state.selectedEvents=retainContentSelection(state.selectedEvents,state.events.filter(event=>event.status!=='removed'));
    rememberOverviewClock(result);state.overviewLoadedAt=performance.now();
    state.eventFieldSettings=result.fieldSettings||{};state.eventCatalogTypes=result.eventTypes||null;
    renderEvents();return result;
  } catch (error) { if(!isCurrent())return;showToast(error.message);return null; }
}

let eventTypeDrafts=[];
function renderEventTypeOptions(selected=''){
  const types=[...new Set([...(state.eventCatalogTypes||state.events.filter(event=>!event.deletedAt).map(event=>event.eventType)),...eventTypeDrafts,selected].map(value=>String(value||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
  document.querySelector('#event-type').innerHTML='<option value="">Kein Typ</option>'+types.map(value=>`<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
  document.querySelector('#event-type').value=selected;
}
function showNewEventType(show){
  const input=document.querySelector('#event-type-new');document.querySelector('#event-type-new-controls').hidden=!show;input.disabled=!show;input.required=show;input.value='';input.setCustomValidity('');if(show)input.focus();
}
function applyNewEventType(){
  const input=document.querySelector('#event-type-new');if(input.disabled)return true;
  const value=input.value.trim();input.setCustomValidity(value?'':'Bitte einen Typ eingeben.');if(!input.reportValidity())return false;
  const existing=[...document.querySelector('#event-type').options].find(option=>option.value.toLocaleLowerCase('de-DE')===value.toLocaleLowerCase('de-DE'))?.value,selected=existing||value;
  if(!existing)eventTypeDrafts.push(value);renderEventTypeOptions(selected);showNewEventType(false);return true;
}
document.querySelector('#event-type-add').addEventListener('click',()=>showNewEventType(true));
document.querySelector('#event-type-apply').addEventListener('click',()=>{if(applyNewEventType())document.querySelector('#event-type').focus();});
document.querySelector('#event-type-cancel').addEventListener('click',()=>{showNewEventType(false);document.querySelector('#event-type').focus();});
document.querySelector('#event-type-new').addEventListener('input',event=>event.target.setCustomValidity(''));
document.querySelector('#event-type-new').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();if(applyNewEventType())document.querySelector('#event-type').focus();}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();showNewEventType(false);document.querySelector('#event-type').focus();}});
document.querySelector('#event-type').addEventListener('change',()=>showNewEventType(false));

async function openEventEditor(item = null,options={}) {
  if(item?.status==='removed'||item?.readOnly){const dialog=document.querySelector('#removed-event-dialog');dialog.querySelector('[data-removed-event-title]').textContent=item.title||'Veranstaltung';dialog.querySelector('[data-removed-event-date]').textContent=eventDateInput(item.date)||'Kein Datum hinterlegt';dialog.showModal();return;}

  const template=options.template||null;state.editingEventTemplateId=template?.id||null;state.eventEditorOriginalInput=structuredClone(item||{});

  document.querySelector('#event-form').reset();
  document.querySelector('#event-id').value = item?.id || '';
  document.querySelector('#event-dialog-title').textContent = template?'Veranstaltungsvorlage bearbeiten':item ? 'Veranstaltung bearbeiten' : 'Veranstaltung anlegen';
  const name=document.querySelector('#event-template-name');name.value=template?.name||'';name.disabled=!template;name.required=Boolean(template);name.closest('label').hidden=!template;
  document.querySelector('#save-event-button').textContent=template?'Vorlage speichern':'Veranstaltung speichern';
  document.querySelector('#duplicate-event-button').hidden=!item?.id||Boolean(template)||state.currentUser?.role==='viewer';
  document.querySelector('#save-event-template-button').hidden=!item?.id||Boolean(template)||state.currentUser?.role==='viewer';
  document.querySelector('#event-source-note').textContent = item?.sourceId === 'source-crewbrain' ? `Aus CrewBrain importiert${item.externalNumber ? ` · ${item.externalNumber}` : ''} · manuelle Änderungen werden geschützt` : item?.sourceId === 'source-easyjob' ? `Aus easyjob importiert${item.externalNumber ? ` · ${item.externalNumber}` : ''} · manuelle Änderungen werden geschützt` : 'Manuell angelegte Veranstaltung';
  document.querySelector('#event-title').value = item?.title || '';
  document.querySelector('#event-subtitle').value = item?.subtitle || '';
  document.querySelector('#event-organizer').value = item?.organizer || '';
  eventTypeDrafts=[];renderEventTypeOptions(item?.eventType||'');showNewEventType(false);
  document.querySelector('#event-status').value = item?.status || 'draft';
  document.querySelector('#event-rescheduled-at').value=eventLocalDateTime(item?.rescheduledAt).slice(0,16);
  document.querySelector('#event-status').disabled=!item?.id;
  document.querySelector('#event-status option[value=removed]').disabled=state.currentUser?.role!=='admin';
  const referenceDate=eventDateInput(item?.date)||eventLocalDateTime(item?.eventStart||item?.setupStart||item?.admissionStart||item?.breakStart||item?.breakEnd||item?.eventEnd||item?.boxOfficeOpenAt).slice(0,10)||(template?(eventLocalDateTime(template.schedule?.[0]?.startAt).slice(0,10)||eventLocalDateTime(new Date().toISOString()).slice(0,10)):'');
  document.querySelector('#event-date').value=referenceDate;if(referenceDate&&!state.eventEditorOriginalInput.date)state.eventEditorOriginalInput.date=referenceDate.replaceAll('-','');
  document.querySelector('#event-venue').value = item?.venue || '';
  document.querySelector('#event-room').value = item?.room || '';
  document.querySelector('#event-setup').value = eventTimeInput(item?.setupStart);
  document.querySelector('#event-admission').value = eventTimeInput(item?.admissionStart);
  document.querySelector('#event-start').value = eventTimeInput(item?.eventStart);
  document.querySelector('#event-break').value = eventTimeInput(item?.breakStart);
  document.querySelector('#event-break-end').value = eventTimeInput(item?.breakEnd);
  document.querySelector('#event-end').value = eventTimeInput(item?.eventEnd);
  document.querySelector('#event-description').value = item?.description || '';
  document.querySelector('#event-public-notes').value = item?.publicNotes || '';
  document.querySelector('#event-internal-notes').value = item?.internalNotes || '';
  renderEventTicketLinks(item);
  document.querySelector('#event-remaining-tickets').value = item?.remainingTickets || '';
  document.querySelector('#event-image-url').value = item?.imageUrl || '';eventImageEdit=globalThis.KioskyEventImage?.normalize(item?.imageEdit)||null;
  renderEventImagePreview();
  setEventAdvertisingVideo(item?.advertisingVideo);
  document.querySelector('#event-box-office').checked = Boolean(item?.boxOfficeAvailable);
  document.querySelector('#event-box-office-open').value = eventTimeInput(item?.boxOfficeOpenAt);
  document.querySelector('#archive-event-button').hidden = !item?.id || Boolean(template) || state.currentUser?.role === 'viewer';
  document.querySelector('#delete-event-button').hidden = !item?.id || Boolean(template) || state.currentUser?.role !== 'admin';
  state.currentScheduleEventId=template?'template:'+template.id:item?.id||null;
  state.eventSchedule=[];
  document.querySelector('#event-schedule-section').hidden=!item;
  document.querySelector('#new-event-schedule-entry').hidden=state.currentUser?.role==='viewer';
  if(template){state.eventSchedule=structuredClone(template.schedule||[]).map((entry,index)=>({...entry,id:'template-entry-'+index,source:'manual',active:true,displayCaption:entry.caption||entry.type,category:entry.category}));renderEventScheduleFilters();renderEventSchedule();}else if(item?.id)await loadEventSchedule(item.id);
  applyEventEditorFields();
  await openParkPayEditor(item,Boolean(template));
  document.querySelector('#event-dialog').showModal();
}

async function openEventTemplates(){
  const dialog=document.querySelector('#event-templates-dialog');if(!dialog.open)dialog.showModal();const list=document.querySelector('#event-template-list');list.textContent='Vorlagen werden geladen …';
  try{const result=await apiRequest('/api/event-templates'),editable=state.currentUser?.role!=='viewer';state.eventTemplates=result.data||[];list.innerHTML=state.eventTemplates.map(template=>`<article class="event-template-card"><div><strong>${escapeHtml(template.name)}</strong><p>${escapeHtml(template.title)}${template.eventType?' · '+escapeHtml(template.eventType):''}</p><small>${Number(template.scheduleCount||0)} Ablaufpunkte</small></div>${editable?`<div class="event-template-actions"><button type="button" class="button button-primary" data-event-template-use="${escapeHtml(template.id)}">Verwenden</button><button type="button" class="button button-secondary" data-event-template-edit="${escapeHtml(template.id)}">Bearbeiten</button><button type="button" class="button button-secondary" data-event-template-delete="${escapeHtml(template.id)}">Löschen</button></div>`:''}</article>`).join('')||'<p class="property-note">Noch keine Veranstaltungsvorlagen. Öffne eine bestehende Veranstaltung und wähle „Als Veranstaltungsvorlage“.</p>';}catch(error){list.textContent=error.message;}
}
document.querySelector('#open-event-templates').addEventListener('click',openEventTemplates);
document.querySelector('#event-template-list').addEventListener('click',async event=>{
  const button=event.target.closest('button');if(!button)return;const id=button.dataset.eventTemplateUse||button.dataset.eventTemplateEdit||button.dataset.eventTemplateDelete;button.disabled=true;
  try{
    if(button.dataset.eventTemplateDelete){if(!confirm('Diese Veranstaltungsvorlage löschen? Bereits erstellte Veranstaltungen bleiben erhalten.'))return;await apiRequest('/api/event-templates/'+encodeURIComponent(id),{method:'DELETE'});await openEventTemplates();return;}
    const {template}=await apiRequest('/api/event-templates/'+encodeURIComponent(id));
    if(button.dataset.eventTemplateEdit){document.querySelector('#event-templates-dialog').close();await openEventEditor(template.input,{template});return;}
    openEventReuse({kind:'template',id:template.id,input:template.input,name:template.name,scheduleCount:template.schedule.length});
  }catch(error){showToast(error.message);}finally{button.disabled=false;}
});
function openEventReuse(context){
  state.eventReuse=context;const duplicate=context.kind==='duplicate';document.querySelector('#event-reuse-heading').textContent=duplicate?'Veranstaltung duplizieren':'Veranstaltung aus Vorlage';document.querySelector('#event-reuse-source').textContent=duplicate?'Aktuelle Veranstaltungsangaben und gespeicherte Ablaufpunkte übernehmen.':'Vorlage: '+context.name;
  document.querySelector('#event-reuse-title').value=duplicate?(context.input.title+' (Kopie)').slice(0,300):context.input.title;
  let date=eventDateInput(context.input.date);if(!date&&context.input.eventStart)date=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(context.input.eventStart));
  document.querySelector('#event-reuse-date').value=date;document.querySelector('#event-reuse-date').closest('label').hidden=state.eventFieldSettings?.fields?.date===false;document.querySelector('#event-reuse-dialog').showModal();
}
document.querySelector('#duplicate-event-button').addEventListener('click',()=>{try{openEventReuse({kind:'duplicate',id:document.querySelector('#event-id').value,input:collectEventEditor()});}catch(error){showToast(error.message);}});
document.querySelector('#event-reuse-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;const context=state.eventReuse,payload={title:document.querySelector('#event-reuse-title').value.trim(),date:document.querySelector('#event-reuse-date').value||undefined,...(context.kind==='duplicate'?{input:context.input}:{})};
  try{const path=context.kind==='duplicate'?'/api/events/'+encodeURIComponent(context.id)+'/duplicate':'/api/event-templates/'+encodeURIComponent(context.id)+'/create-event',{event:created}=await apiRequest(path,{method:'POST',body:JSON.stringify(payload)});for(const id of ['event-reuse-dialog','event-templates-dialog','event-dialog']){const dialog=document.getElementById(id);if(dialog.open)dialog.close();}await loadEvents();await openEventEditor(created);showToast('Neue Veranstaltung als Entwurf angelegt. Bitte Angaben prüfen und speichern.');}catch(error){showToast(error.message);}finally{button.disabled=false;}
});
document.querySelector('#save-event-template-button').addEventListener('click',()=>{try{state.pendingEventTemplate={eventId:document.querySelector('#event-id').value,input:collectEventEditor()};document.querySelector('#event-template-save-name').value=(state.pendingEventTemplate.input.title+' Vorlage').slice(0,160);document.querySelector('#event-template-save-dialog').showModal();}catch(error){showToast(error.message);}});
document.querySelector('#event-template-save-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{await apiRequest('/api/event-templates',{method:'POST',body:JSON.stringify({...state.pendingEventTemplate,name:document.querySelector('#event-template-save-name').value.trim()})});document.querySelector('#event-template-save-dialog').close();showToast('Veranstaltungsvorlage wurde gespeichert.');}catch(error){showToast(error.message);}finally{button.disabled=false;}});

const scheduleCategoryLabels={access:'Zugang',setup:'Aufbau',rehearsal:'Probe',event:'Veranstaltung',break:'Pause',hospitality:'Gastronomie',teardown:'Abbau',internal:'Intern',cancelled:'Storniert',other:'Sonstiges'};
function scheduleDateTimeInput(value){return eventLocalDateTime(value).slice(0,16);}
function eventScheduleTimestamp(value){return value?eventTimestamp(value.slice(0,10),value.slice(11)):undefined;}
function renderEventSchedule(){
  const search=document.querySelector('#event-schedule-search').value.trim().toLowerCase(),room=document.querySelector('#event-schedule-room-filter').value,category=document.querySelector('#event-schedule-category-filter').value,type=document.querySelector('#event-schedule-type-filter').value;
  const entries=state.eventSchedule.filter(entry=>(!search||[entry.displayCaption,entry.type,entry.roomName,entry.roomConfiguration].some(value=>String(value||'').toLowerCase().includes(search)))&&(!room||entry.roomName===room)&&(!category||entry.category===category)&&(!type||entry.type===type));
  document.querySelector('#event-schedule-list').innerHTML=entries.map(entry=>{
    const date=new Date(entry.startAt),time=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(date),day=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit'}).format(date),editable=entry.source==='manual'&&state.currentUser?.role!=='viewer';
    return `<div class="event-schedule-row"><span class="event-schedule-time">${entry.isApproximate?'ca. ':''}${escapeHtml(time)}<small>${escapeHtml(day)}</small></span><span><strong>${escapeHtml(entry.displayCaption)}</strong><small class="${entry.category==='other'?'event-schedule-unknown':''}">${escapeHtml(entry.type)}${entry.category==='other'?' · nicht zugeordnet':''}</small></span><span>${escapeHtml(entry.roomName||'–')}<small>${escapeHtml(entry.roomConfiguration||'')}</small></span><span><i class="tag muted">${escapeHtml(scheduleCategoryLabels[entry.category]||entry.category||'Automatisch')}</i><small class="event-schedule-source">${entry.source==='easyjob'?'easyjob · schreibgeschützt':'Manuell'}</small></span><span class="event-schedule-actions">${editable?`<button type="button" data-edit-schedule="${escapeHtml(entry.id)}">Bearbeiten</button><button type="button" data-delete-schedule="${escapeHtml(entry.id)}">Löschen</button>`:''}</span></div>`;
  }).join('')||'<p class="event-table-empty">Keine passenden Ablaufpunkte vorhanden.</p>';
}
function renderEventScheduleFilters(){
    const rooms=[...new Set(state.eventSchedule.map(entry=>entry.roomName).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de')),types=[...new Set(state.eventSchedule.map(entry=>entry.type))].sort((a,b)=>a.localeCompare(b,'de')),categories=[...new Set(state.eventSchedule.map(entry=>entry.category).filter(Boolean))];
    document.querySelector('#event-schedule-room-filter').innerHTML='<option value="">Alle Räume</option>'+rooms.map(value=>`<option>${escapeHtml(value)}</option>`).join('');
    document.querySelector('#event-schedule-type-filter').innerHTML='<option value="">Alle Typen</option>'+types.map(value=>`<option>${escapeHtml(value)}</option>`).join('');
    document.querySelector('#event-schedule-category-filter').innerHTML='<option value="">Alle Kategorien</option>'+categories.map(value=>`<option value="${escapeHtml(value)}">${escapeHtml(scheduleCategoryLabels[value]||value)}</option>`).join('');
}
async function loadEventSchedule(eventId){
  try{
    const result=await apiRequest(`/api/events/${encodeURIComponent(eventId)}/schedule`);
    state.eventSchedule=result.data||[];
    renderEventScheduleFilters();
    renderEventSchedule();
  }catch(error){document.querySelector('#event-schedule-list').innerHTML=`<p class="auth-message">${escapeHtml(error.message)}</p>`;}
}
function openScheduleEditor(entry=null){
  document.querySelector('#event-schedule-form').reset();document.querySelector('#event-schedule-entry-id').value=entry?.id||'';
  document.querySelector('#event-schedule-dialog-title').textContent=entry?'Ablaufpunkt bearbeiten':'Ablaufpunkt anlegen';
  document.querySelector('#event-schedule-type').value=entry?.type||'';document.querySelector('#event-schedule-caption').value=entry?.caption||'';
  document.querySelector('#event-schedule-start').value=scheduleDateTimeInput(entry?.startAt);document.querySelector('#event-schedule-end').value=scheduleDateTimeInput(entry?.endAt);
  document.querySelector('#event-schedule-room').value=entry?.roomName||'';document.querySelector('#event-schedule-room-configuration').value=entry?.roomConfiguration||'';
  document.querySelector('#event-schedule-category').value=entry?.category||'';document.querySelector('#event-schedule-approximate').checked=Boolean(entry?.isApproximate);
  document.querySelector('#event-schedule-dialog').showModal();
}
document.querySelector('#new-event-schedule-entry').addEventListener('click',()=>openScheduleEditor());
['event-schedule-search','event-schedule-room-filter','event-schedule-category-filter','event-schedule-type-filter'].forEach(id=>document.querySelector(`#${id}`).addEventListener(id.endsWith('search')?'input':'change',renderEventSchedule));
document.querySelector('#event-schedule-list').addEventListener('click',async event=>{
  const edit=event.target.closest('[data-edit-schedule]'),remove=event.target.closest('[data-delete-schedule]');
  if(edit)openScheduleEditor(state.eventSchedule.find(entry=>entry.id===edit.dataset.editSchedule));
  if(remove&&confirm('Diesen manuellen Ablaufpunkt löschen?')){if(state.editingEventTemplateId){state.eventSchedule=state.eventSchedule.filter(entry=>entry.id!==remove.dataset.deleteSchedule);renderEventScheduleFilters();renderEventSchedule();return;}try{await apiRequest(`/api/events/${encodeURIComponent(state.currentScheduleEventId)}/schedule/${encodeURIComponent(remove.dataset.deleteSchedule)}`,{method:'DELETE'});await loadEventSchedule(state.currentScheduleEventId);showToast('Ablaufpunkt gelöscht.');}catch(error){showToast(error.message);}}
});
document.querySelector('#event-schedule-form').addEventListener('submit',async event=>{
  event.preventDefault();try{const id=document.querySelector('#event-schedule-entry-id').value,payload={type:document.querySelector('#event-schedule-type').value.trim(),caption:document.querySelector('#event-schedule-caption').value.trim(),startAt:eventScheduleTimestamp(document.querySelector('#event-schedule-start').value),endAt:document.querySelector('#event-schedule-end').value?eventScheduleTimestamp(document.querySelector('#event-schedule-end').value):undefined,roomName:document.querySelector('#event-schedule-room').value.trim(),roomConfiguration:document.querySelector('#event-schedule-room-configuration').value.trim(),category:document.querySelector('#event-schedule-category').value||undefined,isApproximate:document.querySelector('#event-schedule-approximate').checked};
  if(state.editingEventTemplateId){if(payload.endAt&&payload.endAt<payload.startAt){showToast('Das Ende liegt vor dem Beginn.');return;}const entry={...payload,id:id||'template-entry-'+Date.now()+'-'+Math.random().toString(36).slice(2,6),source:'manual',active:true,displayCaption:payload.caption||payload.type,category:payload.category,sortOrder:state.eventSchedule.find(item=>item.id===id)?.sortOrder||0},index=state.eventSchedule.findIndex(item=>item.id===id);if(index<0)state.eventSchedule.push(entry);else state.eventSchedule[index]=entry;document.querySelector('#event-schedule-dialog').close();renderEventScheduleFilters();renderEventSchedule();return;}
  await apiRequest(`/api/events/${encodeURIComponent(state.currentScheduleEventId)}/schedule${id?`/${encodeURIComponent(id)}`:''}`,{method:id?'PATCH':'POST',body:JSON.stringify(payload)});document.querySelector('#event-schedule-dialog').close();await loadEventSchedule(state.currentScheduleEventId);showToast('Ablaufpunkt gespeichert.');}catch(error){showToast(error.message);}
});

function collectEventTicketLinks(){
  const links=[{label:document.querySelector('#event-ticket-provider').value.trim(),url:document.querySelector('#event-ticket-url').value.trim()}];
  document.querySelectorAll('#event-ticket-links .event-ticket-row').forEach(row=>links.push({label:row.querySelector('[data-event-ticket-label]').value.trim(),url:row.querySelector('[data-event-ticket-url]').value.trim()}));
  return links.filter(link=>link.label||link.url);
}
function renderEventTicketLinks(event={}){
  const links=Array.isArray(event?.ticketLinks)&&event.ticketLinks.length?event.ticketLinks:event?.ticketUrl?[{label:'',url:event.ticketUrl}]:[];
  document.querySelector('#event-ticket-provider').value=links[0]?.label||'';document.querySelector('#event-ticket-url').value=links[0]?.url||'';
  document.querySelector('#event-ticket-links').innerHTML=links.slice(1).map(link=>`<div class="event-ticket-row"><label>Anbieter<input data-event-ticket-label maxlength="80" value="${escapeHtml(link.label||'')}" placeholder="z. B. ADticket"></label><label>Ticket-Link<input data-event-ticket-url type="url" maxlength="2000" value="${escapeHtml(link.url||'')}" placeholder="https://…"></label><div class="event-ticket-actions"><button type="button" class="button button-secondary" data-event-ticket-primary>Als Hauptlink</button><button type="button" class="button button-secondary" data-event-ticket-remove aria-label="Ticket-Link entfernen">Entfernen</button></div></div>`).join('');
  document.querySelector('#event-ticket-add').disabled=links.length>=10;
}
document.querySelector('#event-ticket-add').addEventListener('click',()=>{
  const rows=[...document.querySelectorAll('#event-ticket-links .event-ticket-row')];
  if(rows.length>=9){showToast('Höchstens 10 Ticket-Links pro Veranstaltung.');return;}
  const links=[{label:document.querySelector('#event-ticket-provider').value,url:document.querySelector('#event-ticket-url').value},...rows.map(row=>({label:row.querySelector('[data-event-ticket-label]').value,url:row.querySelector('[data-event-ticket-url]').value})),{label:'',url:''}];
  renderEventTicketLinks({ticketLinks:links});document.querySelector('#event-ticket-links .event-ticket-row:last-child input').focus();
});
document.querySelector('#event-ticket-links').addEventListener('click',event=>{
  const button=event.target.closest('[data-event-ticket-remove],[data-event-ticket-primary]');if(!button)return;
  const rows=[...document.querySelectorAll('#event-ticket-links .event-ticket-row')],row=button.closest('.event-ticket-row'),links=[{label:document.querySelector('#event-ticket-provider').value,url:document.querySelector('#event-ticket-url').value},...rows.map(item=>({label:item.querySelector('[data-event-ticket-label]').value,url:item.querySelector('[data-event-ticket-url]').value}))],index=rows.indexOf(row)+1;
  if(button.hasAttribute('data-event-ticket-remove'))links.splice(index,1);else [links[0],links[index]]=[links[index],links[0]];
  renderEventTicketLinks({ticketLinks:links});
});

function collectEventEditor() {
  if(!applyNewEventType())throw new Error('Bitte einen gültigen Veranstaltungs-/Jobtyp eingeben.');
  const date = document.querySelector('#event-date').value;
  const moved=document.querySelector('#event-rescheduled-at').value,rescheduledAt=document.querySelector('#event-status').value==='postponed'?(moved?eventTimestamp(moved.slice(0,10),moved.slice(11)):undefined):state.eventEditorOriginalInput?.rescheduledAt;
  if(document.querySelector('#event-status').value==='postponed'&&!rescheduledAt)throw new Error('Bitte einen neuen Termin unter „Verlegt auf“ angeben.');
  return { ...(!state.editingEventTemplateId?collectParkPayEvent():{}),title: document.querySelector('#event-title').value.trim(), subtitle: document.querySelector('#event-subtitle').value.trim(), organizer:document.querySelector('#event-organizer').value.trim(),eventType:document.querySelector('#event-type').value.trim(), status: document.querySelector('#event-status').value,rescheduledAt, date: date ? date.replaceAll('-', '') : undefined, venue: document.querySelector('#event-venue').value.trim(), room: document.querySelector('#event-room').value.trim(), setupStart:eventEditorTimestamp(date,document.querySelector('#event-setup').value,'setupStart'), admissionStart: eventEditorTimestamp(date,document.querySelector('#event-admission').value,'admissionStart'), eventStart: eventEditorTimestamp(date,document.querySelector('#event-start').value,'eventStart'), breakStart: eventEditorTimestamp(date,document.querySelector('#event-break').value,'breakStart'), breakEnd:eventEditorTimestamp(date,document.querySelector('#event-break-end').value,'breakEnd'), eventEnd: eventEditorTimestamp(date,document.querySelector('#event-end').value,'eventEnd'), description: document.querySelector('#event-description').value.trim(), publicNotes: document.querySelector('#event-public-notes').value.trim(), internalNotes: document.querySelector('#event-internal-notes').value.trim(), ticketUrl: document.querySelector('#event-ticket-url').value.trim(), ticketLinks:collectEventTicketLinks(), remainingTickets: document.querySelector('#event-remaining-tickets').value.trim(), imageUrl: document.querySelector('#event-image-url').value.trim(), imageEdit:eventImageEdit,advertisingVideo:collectEventAdvertisingVideo(), boxOfficeAvailable: document.querySelector('#event-box-office').checked, boxOfficeOpenAt: eventEditorTimestamp(date,document.querySelector('#event-box-office-open').value,'boxOfficeOpenAt') };
}

document.querySelector('#event-sort-column').addEventListener('change',event=>setEventListSort(event.target.value));
document.querySelector('#event-sort-direction').addEventListener('change',event=>{state.eventSort={key:document.querySelector('#event-sort-column').value,direction:event.target.value};renderEvents();});
document.querySelector('#event-search').addEventListener('input', renderEvents);
function updateEventStatusFilter(save=false){
  const inputs=[...document.querySelectorAll('#event-status-filter input')],selected=inputs.filter(input=>input.checked),labels=selected.map(input=>eventStatusLabels[input.value]);
  document.querySelector('#event-status-filter summary').textContent=selected.length===inputs.length?'Status: Alle':!selected.length?'Status: Keine':selected.length<=2?`Status: ${labels.join(' + ')}`:`Status: ${selected.length} ausgewählt`;
  if(save)try{localStorage.setItem('kiosky-event-status-filter',JSON.stringify(selected.map(input=>input.value)));}catch{}
}
try{const saved=JSON.parse(localStorage.getItem('kiosky-event-status-filter'));if(Array.isArray(saved)&&saved.every(value=>['draft','published','cancelled','postponed','archived','removed'].includes(value))){if(saved.length===3&&['draft','published','cancelled'].every(value=>saved.includes(value)))saved.push('postponed');document.querySelectorAll('#event-status-filter input').forEach(input=>{input.checked=saved.includes(input.value);});}}catch{}
updateEventStatusFilter();
document.querySelector('#event-status-filter').addEventListener('change',()=>{updateEventStatusFilter(true);renderEvents();});
document.querySelector('#event-status-filter').addEventListener('click',event=>{
  const button=event.target.closest('[data-event-status-preset]');if(!button)return;
  const preset=button.dataset.eventStatusPreset;
  document.querySelectorAll('#event-status-filter input').forEach(input=>{input.checked=preset==='all'||preset==='current'&&['draft','published','cancelled','postponed'].includes(input.value);});updateEventStatusFilter(true);renderEvents();
});
document.querySelector('#event-object-filter').addEventListener('change', renderEvents);
document.querySelector('#event-table').addEventListener('click', event => {
  const sort=event.target.closest('[data-event-sort]');if(sort){const key=sort.dataset.eventSort;setEventListSort(key,true);document.querySelector(`[data-event-sort="${key}"]`).focus({preventScroll:true});return;}
  const button = event.target.closest('[data-edit-event]');
  if (button) openEventEditor(state.events.find(item => item.id === button.dataset.editEvent));
});
document.querySelector('#event-table').addEventListener('change',event=>{
  if(event.target.id==='event-select-all'){visibleEventRows().filter(item=>item.status!=='removed').forEach(item=>event.target.checked?state.selectedEvents.add(item.id):state.selectedEvents.delete(item.id));renderEvents();return;}
  if(event.target.matches('[data-event-select]')){event.target.checked?state.selectedEvents.add(event.target.dataset.eventSelect):state.selectedEvents.delete(event.target.dataset.eventSelect);renderEvents();}
});
function renderEventBulkFields(){
  const field=document.querySelector('#event-bulk-field').value,isBreak=field==='breakStart',isImage=field==='imageUrl',timeBox=document.querySelector('[data-event-bulk-time]'),breakBox=document.querySelector('[data-event-bulk-break]'),imageBox=document.querySelector('[data-event-bulk-image]'),time=document.querySelector('#event-bulk-time'),breakStart=document.querySelector('#event-bulk-break-start'),breakEnd=document.querySelector('#event-bulk-break-end');
  timeBox.hidden=isBreak||isImage;breakBox.hidden=!isBreak;imageBox.hidden=!isImage;time.disabled=isBreak||isImage;time.required=!isBreak&&!isImage;breakStart.disabled=!isBreak;breakStart.required=isBreak;breakEnd.disabled=!isBreak;
  document.querySelector('#event-bulk-time-label').textContent=field==='admissionStart'?'Anwarts-/Einlasszeit':field==='eventStart'?'Beginnzeit':'Endzeit';
}
function openEventBulkDialog(){
  const selected=state.events.filter(item=>state.selectedEvents.has(item.id)),imported=selected.filter(item=>item.sourceId);if(!imported.length)return;
  document.querySelector('#event-bulk-form').reset();document.querySelector('#event-bulk-image-url').value='';document.querySelector('#event-bulk-image-preview').textContent='Noch kein Bild ausgewählt';document.querySelector('#event-bulk-selection-note').textContent=`${imported.length} importierte Veranstaltung${imported.length===1?'':'en'} ausgewählt${selected.length>imported.length?` · ${selected.length-imported.length} manuelle werden übersprungen`:''}.`;renderEventBulkFields();document.querySelector('#event-bulk-dialog').showModal();
}
document.querySelector('#bulk-edit-events').addEventListener('click',openEventBulkDialog);
document.querySelector('#event-bulk-field').addEventListener('change',renderEventBulkFields);
function renderEventImagePreview(){
  const preview=document.querySelector('#event-image-preview'),value=document.querySelector('#event-image-url').value.trim();
  preview.replaceChildren();document.querySelector('#event-image-edit').disabled=!value;if(!value){preview.textContent='Noch kein Veranstaltungsbild ausgewählt.';return;}
  try{const url=new URL(value,window.location.href);if(!['https:','http:'].includes(url.protocol))return;const img=document.createElement('img');img.src=url.href;img.alt='Vorschau des Veranstaltungsbildes';img.loading='lazy';img.decoding='async';if(eventImageEdit&&globalThis.KioskyEventImage)preview.innerHTML=KioskyEventImage.markup({imageUrl:url.href,imageEdit:eventImageEdit},'contain');else preview.append(img);}catch{}
}
let eventImagePreviewTimer,eventImageEdit=null;
document.querySelector('#event-image-url').addEventListener('input',()=>{eventImageEdit=null;clearTimeout(eventImagePreviewTimer);eventImagePreviewTimer=setTimeout(renderEventImagePreview,300);});
document.querySelector('#event-image-select').addEventListener('click',async()=>{try{if(kioskyRuntime.platform==='standalone')await refreshMedia();openMediaLibrary(asset=>{const src=String(asset.src||''),reference=src.startsWith('data:image/')?runtimeUrl(kioskyRuntime.apiBaseUrl,`/media/library/${encodeURIComponent(asset.id)}`):src;eventImageEdit=null;document.querySelector('#event-image-url').value=new URL(reference,window.location.href).href;renderEventImagePreview();},'image-only','Veranstaltungsbild auswählen oder hochladen');}catch(error){showToast(error.message);}});
document.querySelector('#event-image-clear').addEventListener('click',()=>{clearTimeout(eventImagePreviewTimer);eventImageEdit=null;document.querySelector('#event-image-url').value='';renderEventImagePreview();});
const eventImageEditorDialog=document.querySelector('#event-image-editor-dialog');
let eventCropDraft=null;
eventImageEditorDialog.addEventListener('close',()=>{
  const image=document.querySelector('#event-image-editor-source');image.onload=null;image.onerror=null;image.removeAttribute('src');
  document.querySelector('#event-image-editor-preview').replaceChildren();eventCropDraft=null;
});
function renderEventCrop(){
  if(!eventCropDraft)return;eventCropDraft=KioskyEventImage.normalize(eventCropDraft);
  const crop=eventCropDraft,box=document.querySelector('#event-image-crop-box');Object.assign(box.style,{left:crop.x+'%',top:crop.y+'%',width:crop.width+'%',height:crop.height+'%'});
  for(const key of ['x','y','width','height'])document.querySelector('#event-image-crop-'+key).value=Number(crop[key].toFixed(2));
  const zoom=100/Math.max(crop.width,crop.height);document.querySelector('#event-image-crop-zoom').value=Math.max(1,Math.min(10,zoom));document.querySelector('#event-image-crop-zoom-label').textContent=Math.round(zoom*100)+' %';
  const preview=document.querySelector('#event-image-editor-preview'),event={imageUrl:document.querySelector('#event-image-url').value.trim(),imageEdit:crop};
  if(!KioskyEventImage.update(preview.querySelector('svg'),event))preview.innerHTML=KioskyEventImage.markup(event,'contain');
}
document.querySelector('#event-image-edit').addEventListener('click',()=>{
  const src=document.querySelector('#event-image-url').value.trim();if(!src)return;
  const img=document.querySelector('#event-image-editor-source'),message=document.querySelector('#event-image-editor-message'),apply=document.querySelector('#event-image-crop-apply');apply.disabled=true;message.textContent='Bild wird geladen …';eventCropDraft=null;document.querySelector('#event-image-crop-ratio').value='free';
  img.onload=()=>{eventCropDraft=KioskyEventImage.normalize({...eventImageEdit,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight});document.querySelector('#event-image-editor-stage').style.width=`min(100%,${360*img.naturalWidth/img.naturalHeight}px)`;apply.disabled=false;message.textContent='';renderEventCrop();};
  img.onerror=()=>{apply.disabled=true;message.textContent='Bild konnte nicht geladen werden. Bitte Bild-Link und Erreichbarkeit prüfen.';};
  img.src=src;eventImageEditorDialog.showModal();
});
for(const key of ['x','y','width','height'])document.querySelector('#event-image-crop-'+key).addEventListener('change',event=>{if(!eventCropDraft)return;eventCropDraft[key]=Number(event.target.value);if(['width','height'].includes(key))document.querySelector('#event-image-crop-ratio').value='free';renderEventCrop();});
function setEventCropRatio(ratio,zoom=1){
  if(!eventCropDraft)return;const crop=eventCropDraft,normalizedRatio=ratio/(crop.naturalWidth/crop.naturalHeight),baseWidth=Math.min(100,100*normalizedRatio),baseHeight=Math.min(100,100/normalizedRatio),boundedZoom=Math.max(1,Math.min(zoom,Math.min(baseWidth,baseHeight)/5)),width=baseWidth/boundedZoom,height=baseHeight/boundedZoom,cx=crop.x+crop.width/2,cy=crop.y+crop.height/2;
  Object.assign(crop,{width:Math.max(5,width),height:Math.max(5,height),x:Math.max(0,Math.min(100-width,cx-width/2)),y:Math.max(0,Math.min(100-height,cy-height/2))});renderEventCrop();
}
document.querySelector('#event-image-crop-ratio').addEventListener('change',event=>{if(!eventCropDraft||event.target.value==='free')return;setEventCropRatio(event.target.value==='original'?eventCropDraft.naturalWidth/eventCropDraft.naturalHeight:Number(event.target.value));});
document.querySelector('#event-image-crop-zoom').addEventListener('input',event=>{if(eventCropDraft)setEventCropRatio(eventCropDraft.width*eventCropDraft.naturalWidth/(eventCropDraft.height*eventCropDraft.naturalHeight),Number(event.target.value));});
document.querySelector('#event-image-crop-reset').addEventListener('click',()=>{if(!eventCropDraft)return;eventCropDraft={...eventCropDraft,x:0,y:0,width:100,height:100};document.querySelector('#event-image-crop-ratio').value='free';renderEventCrop();});
document.querySelector('#event-image-crop-box').addEventListener('pointerdown',event=>{
  if(!eventCropDraft||event.button!==0)return;event.preventDefault();const box=event.currentTarget,rect=document.querySelector('#event-image-editor-stage').getBoundingClientRect(),start={...eventCropDraft},x=event.clientX,y=event.clientY,resize=Boolean(event.target.closest('[data-event-crop-resize]'));box.setPointerCapture(event.pointerId);
  const move=e=>{const dx=(e.clientX-x)/rect.width*100,dy=(e.clientY-y)/rect.height*100;
    if(resize){let width=Math.max(5,Math.min(100-start.x,start.width+dx)),height=Math.max(5,Math.min(100-start.y,start.height+dy));if(document.querySelector('#event-image-crop-ratio').value!=='free'){height=width*start.height/start.width;if(height>100-start.y){height=100-start.y;width=height*start.width/start.height;}}eventCropDraft={...start,width,height};}
    else eventCropDraft={...start,x:Math.max(0,Math.min(100-start.width,start.x+dx)),y:Math.max(0,Math.min(100-start.height,start.y+dy))};renderEventCrop();};
  const end=e=>{if(e.type==='pointercancel'){eventCropDraft=start;renderEventCrop();}box.removeEventListener('pointermove',move);box.removeEventListener('pointerup',end);box.removeEventListener('pointercancel',end);if(box.hasPointerCapture(event.pointerId))box.releasePointerCapture(event.pointerId);};box.addEventListener('pointermove',move);box.addEventListener('pointerup',end);box.addEventListener('pointercancel',end);
});
document.querySelector('#event-image-editor-form').addEventListener('submit',event=>{event.preventDefault();if(!eventCropDraft||document.querySelector('#event-image-crop-apply').disabled)return;eventImageEdit=KioskyEventImage.normalize(eventCropDraft);eventImageEditorDialog.close();renderEventImagePreview();});

document.querySelector('#event-bulk-image-select').addEventListener('click',async()=>{try{if(kioskyRuntime.platform==='standalone')await refreshMedia();openMediaLibrary(asset=>{const imageUrl=String(asset.src||'').startsWith('data:image/')?`/media/library/${encodeURIComponent(asset.id)}`:asset.src;document.querySelector('#event-bulk-image-url').value=imageUrl;document.querySelector('#event-bulk-image-preview').innerHTML=`<img src="${escapeHtml(asset.src)}" alt="${escapeHtml(asset.name||'Ausgewähltes Veranstaltungsbild')}">`;},'image-only','Veranstaltungsbild für die ausgewählten Termine auswählen oder hochladen');}catch(error){showToast(error.message);}});
document.querySelector('#event-bulk-form').addEventListener('submit',async event=>{
  event.preventDefault();const ids=[...state.selectedEvents],field=document.querySelector('#event-bulk-field').value,payload={ids,action:'update',field};
  if(field==='breakStart'){payload.time=document.querySelector('#event-bulk-break-start').value;payload.breakEndTime=document.querySelector('#event-bulk-break-end').value||undefined;}
  else if(field==='imageUrl'){payload.imageUrl=document.querySelector('#event-bulk-image-url').value;if(!payload.imageUrl){showToast('Bitte zuerst ein Veranstaltungsbild auswählen.');return;}}
  else payload.time=document.querySelector('#event-bulk-time').value;
  const button=event.submitter;button.disabled=true;
  try{const result=await apiRequest('/api/events/bulk',{method:'POST',body:JSON.stringify(payload)});document.querySelector('#event-bulk-dialog').close();state.selectedEvents.clear();await Promise.all([loadEvents(),loadContent()]);const skipped=Number(result.skippedManual||0)+Number(result.skippedWithoutDate||0);showToast(`${result.count} importierte Veranstaltung${result.count===1?'':'en'} aktualisiert${skipped?` · ${skipped} übersprungen`:''}.`);}catch(error){showToast(error.message);}finally{button.disabled=false;}
});
async function bulkEvents(action){const ids=[...state.selectedEvents];if(!ids.length)return;const label=action==='archive'?'archivieren':'löschen und auf Name, Datum und Herkunft reduzieren (nicht wiederherstellbar)';if(!confirm(`${ids.length} gewählte Veranstaltung${ids.length===1?'':'en'} ${label}?`))return;try{await apiRequest('/api/events/bulk',{method:'POST',body:JSON.stringify({ids,action})});state.selectedEvents.clear();await Promise.all([loadEvents(),loadContent()]);showToast(`${ids.length} Veranstaltung${ids.length===1?'':'en'} wurde${ids.length===1?'':'n'} verarbeitet.`);}catch(error){showToast(error.message);}}
document.querySelector('#bulk-publish-events').addEventListener('click',async()=>{
  if(state.eventPublicationBusy)return;
  const ids=state.events.filter(item=>state.selectedEvents.has(item.id)&&item.status==='draft').map(item=>item.id);
  if(!ids.length)return;if(ids.length>1000){showToast('Bitte höchstens 1000 Entwürfe gleichzeitig veröffentlichen.');return;}
  if(!confirm(`${ids.length} ${ids.length===1?'gewählten Entwurf':'gewählte Entwürfe'} veröffentlichen? Sie werden entsprechend den Freigaben in Werbung und Veranstaltungskalender sichtbar.`))return;
  state.eventPublicationBusy=true;renderEvents();
  try{
    const result=await apiRequest('/api/events/bulk',{method:'POST',body:JSON.stringify({ids,action:'publish'})});
    state.selectedEvents.clear();await Promise.all([loadEvents(),loadContent()]);
    showToast(`${result.count} Veranstaltung${result.count===1?'':'en'} veröffentlicht${result.skipped||result.missing?` · ${result.skipped+result.missing} übersprungen`:''}.`);
  }catch(error){showToast(error.message);}finally{state.eventPublicationBusy=false;renderEvents();}
});
document.querySelector('#bulk-archive-events').addEventListener('click',()=>bulkEvents('archive'));
document.querySelector('#bulk-delete-events').addEventListener('click',()=>bulkEvents('delete'));
document.querySelector('#event-form').addEventListener('submit', async event => {
  event.preventDefault();
  const id = document.querySelector('#event-id').value;
  if(document.querySelector('#event-status').value==='removed'&&!confirm('Veranstaltung löschen? Nur Name, Datum und Herkunft bleiben erhalten. Weitere Daten und Ablaufpunkte werden unwiderruflich entfernt.'))return;
  const button = document.querySelector('#save-event-button'); button.disabled = true;
  try {
    if(state.editingEventTemplateId){await apiRequest('/api/event-templates/'+encodeURIComponent(state.editingEventTemplateId),{method:'PUT',body:JSON.stringify({name:document.querySelector('#event-template-name').value.trim(),input:collectEventEditor(),schedule:state.eventSchedule})});document.querySelector('#event-dialog').close();await openEventTemplates();showToast('Veranstaltungsvorlage wurde gespeichert.');return;}
    await apiRequest(id ? `/api/events/${encodeURIComponent(id)}` : '/api/events', { method: id ? 'PUT' : 'POST', body: JSON.stringify(collectEventEditor()) });
    document.querySelector('#event-dialog').close();
    await loadEvents();
    showToast(id ? 'Veranstaltung wurde aktualisiert.' : 'Veranstaltung wurde angelegt.');
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});
document.querySelector('#archive-event-button').addEventListener('click', async () => {
  const id = document.querySelector('#event-id').value;
  const title = document.querySelector('#event-title').value.trim();
  if (!id || !window.confirm(`Veranstaltung „${title}“ wirklich archivieren? Sie bleibt in der Liste und kann über ihren Status wieder aktiviert werden.`)) return;
  try {
    await apiRequest(`/api/events/${encodeURIComponent(id)}`, { method: 'PUT', body:JSON.stringify({...collectEventEditor(),status:'archived'}) });
    document.querySelector('#event-dialog').close();
    await loadEvents();
    showToast(`Veranstaltung „${title}“ wurde archiviert.`);
  } catch (error) { showToast(error.message); }
});
document.querySelector('#delete-event-button').addEventListener('click', async () => {
  const id = document.querySelector('#event-id').value;
  const title = document.querySelector('#event-title').value.trim();
  if (!id || !window.confirm(`Veranstaltung „${title}“ endgültig löschen? Verknüpfte Slides und Kanäle bleiben erhalten, verlieren aber ihre Veranstaltungszuordnung. Dieser Vorgang kann nicht rückgängig gemacht werden.`)) return;
  try {
    await apiRequest(`/api/events/${encodeURIComponent(id)}/permanent`, { method: 'DELETE' });
    document.querySelector('#event-dialog').close();
    await Promise.all([loadEvents(), loadContent()]);
    showToast(`Veranstaltung „${title}“ wurde endgültig gelöscht.`);
  } catch (error) { showToast(error.message); }
});

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'K';
}

function showAuthMessage(id, message, success = false) {
  const element = document.querySelector(`#${id}`);
  element.textContent = message;
  element.classList.toggle('is-success', success);
}

async function applyCurrentUser(user) {
  const requestedView = kioskyRuntime.initialView || window.location.hash.slice(1);
  state.currentUser = user;
  document.querySelector('#content-access-button').hidden=!['admin','editor'].includes(user.role);
  await loadFeatureSettings();
  if(state.currentUser!==user)return;
  if (!cmsManagedServices && !user.mustChangePassword && sessionStorage.getItem('kiosky-menu-return') === '1') { sessionStorage.removeItem('kiosky-menu-return'); location.assign('/speisekarten'); return; }
  const federated = !cmsManagedServices && user.authenticationProvider === 'zugangswerk';
  document.querySelector('#change-password-form').hidden = federated;
  if (document.querySelector('#zugangswerk-account')) document.querySelector('#zugangswerk-account').hidden = !federated;
  document.querySelector('[data-action="invite-user"]').hidden = Boolean(state.zugangswerkEnabled);
  updateDashboardHeading();
  document.querySelector('#profile-name').textContent = user.displayName;
  document.querySelector('#profile-role').textContent = roleLabels[user.role];
  document.querySelector('#profile-avatar').textContent = initials(user.displayName);
  document.querySelector('#integration-user-name').textContent = user.displayName;
  document.querySelector('#integration-user-avatar').textContent = initials(user.displayName);
  document.querySelector('#account-name').textContent = user.displayName;
  document.querySelector('#account-email').textContent = `@${user.username}${user.email ? ` · ${user.email}` : ''} · ${roleLabels[user.role]}`;
  document.querySelector('#account-dialog-close').hidden = user.mustChangePassword;
  document.body.dataset.userRole = user.role;
  document.querySelectorAll('[data-quality-tool]').forEach(button=>{if(user.qualityPermissions&&user.qualityPermissions[button.dataset.qualityTool]===false)button.hidden=true;});
  document.querySelectorAll('.admin-only').forEach(element => { element.hidden = user.role !== 'admin' || user.canManageSettings === false; });
  applyNavigationConfig(state.featureSettings || {}, state.navigationOrder || []);
  document.querySelector('#auth-screen').hidden = true;
  document.querySelector('#app-shell').hidden = false;
  if(user.role==='admin'&&user.canManageSettings!==false){if(licenseAllows('integrations'))loadIntegrationSources();if(licenseAllows('updates'))loadUpdates();}
  setView(pageMeta[requestedView] ? requestedView : 'dashboard');
  loadFeatureSettings();
  if (user.mustChangePassword) {
    showAuthMessage('account-message', 'Bitte ändere das Startpasswort, bevor du weiterarbeitest.');
    document.querySelector('#account-dialog').showModal();
  }
}
setInterval(()=>{updateDashboardHeading();if(state.currentUser&&state.currentUser.role!=='designer'&&state.view==='dashboard'&&!document.hidden&&!document.querySelector('dialog[open]')&&!dashboardRequests)void loadDashboard(true);},60_000);

function setAuthView(view) {
  document.querySelector('#auth-status-view').hidden = view !== 'status';
  document.querySelector('#login-view').hidden = view !== 'login';
  document.querySelector('#setup-view').hidden = view !== 'setup';
  document.querySelector('#invite-view').hidden = view !== 'invite';
}

async function showInvitation(token) {
  document.querySelector('#app-shell').hidden = true;
  document.querySelector('#auth-screen').hidden = false;
  setAuthView('invite');
  showAuthMessage('invite-message', 'Einladung wird geprüft …');
  try {
    const result = await apiRequest(`/api/auth/invitations/${encodeURIComponent(token)}`);
    document.querySelector('#invite-summary').textContent = `Einladung für ${result.invitation.email} als ${roleLabels[result.invitation.role]}.`;
    document.querySelector('#invite-form').dataset.token = token;
    showAuthMessage('invite-message', '');
  } catch (error) {
    if (!cmsManagedServices && error.code === 'ZUGANGSWERK_REQUIRED') { await showLogin(); return; }
    showAuthMessage('invite-message', error.message);
    document.querySelector('#invite-form button[type="submit"]').disabled = true;
  }
}

async function showLogin() {
  const previousUser=state.currentUser;
  state.currentUser = null;
  if(previousUser&&!cmsManagedServices){document.querySelector('#app-shell').hidden=true;document.querySelector('#auth-screen').hidden=false;setAuthView('status');document.querySelectorAll('dialog[open]').forEach(dialog=>{dialog.style.visibility='hidden';});window.location.reload();return;}
  document.querySelector('#app-shell').hidden = true;
  document.querySelector('#auth-screen').hidden = false;
  setAuthView('status');
  document.querySelector('#auth-status-title').textContent = 'Kiosky wird vorbereitet';
  document.querySelector('#auth-status-message').textContent = 'Der Einrichtungsstatus wird geprüft …';
  document.querySelector('#auth-status-retry').hidden = true;
  try {
    const status = await apiRequest('/api/auth/setup-status');
    state.zugangswerkEnabled = Boolean(status.zugangswerk);
    if (!cmsManagedServices) {
      document.querySelector('#login-form').hidden = state.zugangswerkEnabled;
      document.querySelector('#zugangswerk-login').hidden = !state.zugangswerkEnabled;
      document.querySelector('#auth-setup-check').hidden = state.zugangswerkEnabled;
      document.querySelector('#login-description').textContent = state.zugangswerkEnabled ? 'Diese Installation erlaubt ausschließlich die Anmeldung über Zugangswerk.' : 'Mit deinem Kiosky-Konto anmelden.';
      document.querySelector('#zugangswerk-login-message').textContent = new URLSearchParams(location.search).get('zugangswerk') === 'error' ? 'Die Zugangswerk-Anmeldung ist fehlgeschlagen. Bitte erneut versuchen oder die Administration kontaktieren. Es wurde kein lokaler Zugang freigegeben.' : '';
    }
    setAuthView(status.needsSetup ? 'setup' : 'login');
  } catch (error) {
    document.querySelector('#auth-status-title').textContent = 'Einrichtung konnte nicht geladen werden';
    document.querySelector('#auth-status-message').textContent = 'Der Kiosky-Server ist nicht erreichbar oder noch nicht aktualisiert. Bitte den Server neu starten und anschließend erneut prüfen.';
    document.querySelector('#auth-status-retry').hidden = false;
  }
}

async function initializeAuthentication() {
  const invitationToken = new URLSearchParams(window.location.search).get('invite');
  if (invitationToken) { await showInvitation(invitationToken); return; }
  try {
    const result = await apiRequest('/api/auth/me');
    state.zugangswerkEnabled = Boolean(result.zugangswerk);
    await applyCurrentUser(result.user);
    if (!cmsManagedServices && new URLSearchParams(location.search).get('zugangswerk') === 'linked') {
      history.replaceState({}, '', '/#settings');
      setView('settings'); showSettingsLevel('zugangswerk'); await loadZugangswerkSettings();
      showAuthMessage('zugangswerk-message', 'Zugangswerk-Anmeldung erfolgreich. Dein Konto ist verknüpft; die exklusive Anmeldung kann jetzt aktiviert werden.', true);
    }
    if (!cmsManagedServices && new URLSearchParams(location.search).get('zugangswerk') === 'error' && result.user.role === 'admin') {
      history.replaceState({}, '', '/#settings');
      setView('settings'); showSettingsLevel('zugangswerk'); await loadZugangswerkSettings();
      showAuthMessage('zugangswerk-message', 'Die Zugangswerk-Anmeldung konnte nicht bestätigt werden. Bitte Client-Konfiguration, Kontozuordnung und Serververbindung prüfen.');
    }
  } catch (error) {
    await showLogin();
  }
}

document.querySelector('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showAuthMessage('login-message', 'Anmeldung wird geprüft …');
  try {
    const result = await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ identifier: document.querySelector('#login-email').value, password: document.querySelector('#login-password').value }) });
    form.reset();
    showAuthMessage('login-message', '');
    await applyCurrentUser(result.user);
  } catch (error) {
    showAuthMessage('login-message', error.message);
  } finally { button.disabled = false; }
});

document.querySelector('#invite-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, password = document.querySelector('#invite-password').value;
  if (password !== document.querySelector('#invite-password-confirm').value) { showAuthMessage('invite-message', 'Die Passwörter stimmen nicht überein.'); return; }
  const button = form.querySelector('button[type="submit"]'); button.disabled = true;
  try {
    const result = await apiRequest(`/api/auth/invitations/${encodeURIComponent(form.dataset.token)}`, { method: 'POST', body: JSON.stringify({ displayName: document.querySelector('#invite-name').value, username: document.querySelector('#invite-username').value, password }) });
    window.history.replaceState({}, '', window.location.pathname);
    form.reset(); await applyCurrentUser(result.user); showToast('Dein Kiosky-Konto ist eingerichtet.');
  } catch (error) { showAuthMessage('invite-message', error.message); button.disabled = false; }
});

document.querySelector('#auth-status-retry').addEventListener('click', showLogin);
document.querySelector('#auth-setup-check').addEventListener('click', showLogin);

document.querySelector('#setup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const password = document.querySelector('#setup-password').value;
  if (password !== document.querySelector('#setup-password-confirm').value) { showAuthMessage('setup-message', 'Die Passwörter stimmen nicht überein.'); return; }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await apiRequest('/api/auth/setup', { method: 'POST', body: JSON.stringify({ displayName: document.querySelector('#setup-name').value, email: document.querySelector('#setup-email').value, password }) });
    form.reset();
    await applyCurrentUser(result.user);
  } catch (error) {
    showAuthMessage('setup-message', error.message);
  } finally { button.disabled = false; }
});

document.querySelector('#profile-button').addEventListener('click', () => document.querySelector('#account-dialog').showModal());
document.querySelector('#account-dialog').addEventListener('cancel', event => { if (state.currentUser?.mustChangePassword) event.preventDefault(); });
document.querySelectorAll('[data-action="logout"]').forEach(button => button.addEventListener('click', async () => {
  await apiRequest('/api/auth/logout', { method: 'POST' });
  document.querySelector('#account-dialog').close();
  await showLogin();
}));

document.querySelector('#change-password-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const newPassword = document.querySelector('#new-password').value;
  if (newPassword !== document.querySelector('#new-password-confirm').value) { showAuthMessage('account-message', 'Die neuen Passwörter stimmen nicht überein.'); return; }
  try {
    const result = await apiRequest('/api/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword: document.querySelector('#current-password').value, newPassword }) });
    state.currentUser = result.user;
    if (!cmsManagedServices && sessionStorage.getItem('kiosky-menu-return') === '1') { sessionStorage.removeItem('kiosky-menu-return'); location.assign('/speisekarten'); return; }
    document.querySelector('#account-dialog-close').hidden = false;
    form.reset();
    showAuthMessage('account-message', 'Passwort wurde erfolgreich geändert.', true);
    setTimeout(() => document.querySelector('#account-dialog').close(), 900);
  } catch (error) { showAuthMessage('account-message', error.message); }
});

async function loadZugangswerkSettings() {
  if (cmsManagedServices || state.currentUser?.role !== 'admin') return;
  try {
    const settings = await apiRequest('/api/settings/zugangswerk');
    state.zugangswerkEnabled = settings.enabled;
    document.querySelector('#zugangswerk-public-url').value = settings.publicUrl;
    document.querySelector('#zugangswerk-client-id').value = settings.clientId;
    document.querySelector('#zugangswerk-secret').value = '';
    document.querySelector('#zugangswerk-secret').placeholder = settings.hasSecret ? 'Gespeichert; leer lassen zum Beibehalten' : 'Client-Secret hinterlegen';
    document.querySelector('#zugangswerk-redirect').value = settings.redirectUri;
    for (const id of ['zugangswerk-public-url', 'zugangswerk-client-id', 'zugangswerk-secret', 'zugangswerk-save']) document.getElementById(id).disabled = settings.enabled;
    const toggle = document.querySelector('#zugangswerk-enabled');
    toggle.checked = settings.enabled; toggle.disabled = !settings.enabled && !settings.canActivate;
    document.querySelector('#zugangswerk-connect').disabled = !settings.hasSecret;
    document.querySelector('#zugangswerk-user').innerHTML = settings.users.map(user => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.displayName)} (${escapeHtml(roleLabels[user.role])})</option>`).join('');
    document.querySelector('#zugangswerk-identities').innerHTML = settings.identities.map(identity => {
      const user = settings.users.find(user => user.id === identity.userId);
      return `<p><strong>${escapeHtml(user?.displayName || identity.userId)}</strong> · <code>${escapeHtml(identity.subject)}</code> <button class="button button-secondary" type="button" data-unlink-zugangswerk="${escapeHtml(identity.userId)}">Zuordnung entfernen</button></p>`;
    }).join('') || '<p class="property-note">Noch keine Konten zugeordnet.</p>';
    showAuthMessage('zugangswerk-message', settings.enabled ? 'Aktiv: Ausschließlich Zugangswerk-Anmeldungen sind erlaubt.' : settings.canActivate ? 'Verbindung erfolgreich geprüft. Die exklusive Anmeldung kann aktiviert werden.' : 'Verbindung speichern und mit einem aktiven Administrator prüfen, bevor du Zugangswerk aktivierst.');
  } catch (error) { showAuthMessage('zugangswerk-message', error.message); }
}

document.querySelector('#zugangswerk-public-url')?.addEventListener('input', event => {
  try { document.querySelector('#zugangswerk-redirect').value = new URL(event.target.value).origin + '/api/auth/zugangswerk/callback'; } catch { document.querySelector('#zugangswerk-redirect').value = ''; }
});
document.querySelector('#zugangswerk-config-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await apiRequest('/api/settings/zugangswerk', { method: 'PUT', body: JSON.stringify({ clientId: document.querySelector('#zugangswerk-client-id').value, clientSecret: document.querySelector('#zugangswerk-secret').value, publicUrl: document.querySelector('#zugangswerk-public-url').value }) });
    await loadZugangswerkSettings();
  } catch (error) { showAuthMessage('zugangswerk-message', error.message); }
});
document.querySelector('#zugangswerk-connect')?.addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  try { const result = await apiRequest('/api/settings/zugangswerk/connect', { method: 'POST' }); location.assign(result.url); }
  catch (error) { event.target.disabled = false; showAuthMessage('zugangswerk-message', error.message); }
});
document.querySelector('#zugangswerk-enabled')?.addEventListener('change', async event => {
  const enabled = event.target.checked;
  if (!confirm(enabled ? 'Ausschließlich Zugangswerk zulassen? Alle bestehenden Sitzungen werden beendet. Lokale Anmeldungen bleiben auch bei einer Zugangswerk-Störung gesperrt.' : 'Zugangswerk deaktivieren und die lokale Anmeldung wieder zulassen? Alle Sitzungen werden beendet.')) { event.target.checked = !enabled; return; }
  event.target.disabled = true;
  try { await apiRequest('/api/settings/zugangswerk/enabled', { method: 'PUT', body: JSON.stringify({ enabled }) }); location.assign('/'); }
  catch (error) { await loadZugangswerkSettings(); showAuthMessage('zugangswerk-message', error.message); }
});
document.querySelector('#zugangswerk-identity-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await apiRequest('/api/settings/zugangswerk/identities', { method: 'PUT', body: JSON.stringify({ userId: document.querySelector('#zugangswerk-user').value, subject: document.querySelector('#zugangswerk-subject').value }) });
    document.querySelector('#zugangswerk-subject').value = ''; await loadZugangswerkSettings();
  } catch (error) { showAuthMessage('zugangswerk-message', error.message); }
});
document.querySelector('#zugangswerk-identities')?.addEventListener('click', async event => {
  const button = event.target.closest('[data-unlink-zugangswerk]');
  if (!button || !confirm('Kontozuordnung entfernen und Sitzungen dieses Benutzers beenden?')) return;
  try { await apiRequest('/api/settings/zugangswerk/identities', { method: 'DELETE', body: JSON.stringify({ userId: button.dataset.unlinkZugangswerk }) }); await loadZugangswerkSettings(); }
  catch (error) { showAuthMessage('zugangswerk-message', error.message); }
});

// CrewBrain administration
const crewbrainForm = document.querySelector('#crewbrain-config-form');
const crewbrainFields = document.querySelector('#crewbrain-config-fields');
const crewbrainTokenInput = document.querySelector('#crewbrain-access-token');
const crewbrainUsernameInput = document.querySelector('#crewbrain-username');
const crewbrainPasswordInput = document.querySelector('#crewbrain-password');
const crewbrainAccessMessage = document.querySelector('#crewbrain-access-message');
const crewbrainConnectionBadge = document.querySelector('#crewbrain-connection-badge');
const crewbrainSaveState = document.querySelector('#crewbrain-save-state');
const crewbrainPreviewButton = document.querySelector('#crewbrain-preview-button');
const crewbrainPreviewMessage = document.querySelector('#crewbrain-preview-message');
const crewbrainConfigImportFile = document.querySelector('#crewbrain-config-import-file');
let crewbrainPreviewRequestId = 0;

state.crewbrainConfigLoaded = false;
state.crewbrainHasCredential = false;
state.crewbrainCredentialUnreadable = false;

function setConnectionMessage(message, type = '') {
  crewbrainAccessMessage.textContent = message;
  crewbrainAccessMessage.className = `connection-message${type ? ` is-${type}` : ''}`;
}

function setConnectionBadge(label, tone = 'muted') {
  crewbrainConnectionBadge.textContent = label;
  crewbrainConnectionBadge.className = `tag ${tone}`;
}

async function crewbrainApi(path, options = {}) {
  return apiRequest(path, options);
}

function normalizeCrewBrainUrl(value) {
  const trimmed = value.trim().replace(/\/+$/, '');
  const withProtocol = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return /\/api\/v2$/i.test(withProtocol) ? withProtocol : `${withProtocol}/api/v2`;
}

function crewbrainAuthMethod() {
  return document.querySelector('input[name="crewbrain-auth-method"]:checked').value;
}

function setCrewBrainAuthMethod(method) {
  document.querySelectorAll('input[name="crewbrain-auth-method"]').forEach(input => { input.checked = input.value === method; });
  document.querySelector('#crewbrain-token-panel').hidden = method !== 'token';
  document.querySelector('#crewbrain-login-panel').hidden = method !== 'login';
}

function fillCrewBrainForm(config, mapping) {
  document.querySelector('#crewbrain-base-url').value = config.baseUrl || 'https://shwz.crewbrain.com/api/v2';
  document.querySelector('#crewbrain-auto-import-time').value = config.autoImportTime || '03:00';
  document.querySelector('#crewbrain-lookback').value = String(config.lookbackDays ?? 30);
  document.querySelector('#crewbrain-lookahead').value = String(config.lookaheadDays ?? 365);
  document.querySelector('#crewbrain-page-size').value = String(config.pageSize || 100);
  document.querySelector('#crewbrain-import-strategy').value = config.importStrategy || 'project';
  document.querySelector('#crewbrain-sync-enabled').checked = Boolean(config.syncEnabled);
  document.querySelector('#crewbrain-auto-import-time').disabled = !config.syncEnabled;
  document.querySelector('#crewbrain-auto-channels').checked = Boolean(config.autoCreateChannels);
  document.querySelector('#crewbrain-auto-slides').checked = Boolean(config.autoCreateSlides);
  document.querySelectorAll('[data-mapping-target]').forEach(select => {
    if (mapping[select.dataset.mappingTarget] && [...select.options].some(option => option.value === mapping[select.dataset.mappingTarget])) select.value = mapping[select.dataset.mappingTarget];
  });
  state.crewbrainHasCredential = Boolean(config.hasCredential);
  state.crewbrainCredentialUnreadable = Boolean(config.credentialUnreadable);
  crewbrainTokenInput.value = '';
  crewbrainUsernameInput.value = '';
  crewbrainPasswordInput.value = '';
  crewbrainTokenInput.placeholder = state.crewbrainHasCredential ? 'Token ist sicher gespeichert · leer lassen zum Beibehalten' : 'CrewBrain-Access-Token eingeben';
  document.querySelector('#crewbrain-token-hint').textContent = state.crewbrainCredentialUnreadable ? 'Der bisherige Zugang kann nicht mehr entschlüsselt werden und muss ersetzt werden.' : state.crewbrainHasCredential ? 'Ein Zugang ist hinterlegt. Ein neuer Wert ersetzt den bisherigen Token.' : 'Der Token wird verschlüsselt gespeichert und danach nicht mehr angezeigt.';
  setCrewBrainAuthMethod(state.crewbrainHasCredential ? 'token' : 'login');
  const tenant = (() => { try { return new URL(config.baseUrl).hostname; } catch (error) { return '–'; } })();
  document.querySelector('#crewbrain-tenant-label').textContent = tenant;
  document.querySelector('#crewbrain-version-label').textContent = config.lastApiVersion || 'Noch nicht getestet';
  document.querySelector('#crewbrain-sync-label').textContent = config.syncEnabled ? `Täglich um ${config.autoImportTime || '03:00'} Uhr` : 'Deaktiviert';
  document.querySelector('#crewbrain-last-sync').textContent = config.lastSyncAt ? `Letzter Auto-Import ${new Date(config.lastSyncAt).toLocaleString('de-DE')}` : config.lastSuccessAt ? `Verbindung geprüft ${new Date(config.lastSuccessAt).toLocaleString('de-DE')}` : 'Noch kein erfolgreicher Verbindungstest';
  crewbrainFields.disabled = false;
  crewbrainPreviewButton.disabled = !state.crewbrainHasCredential;
  crewbrainSaveState.textContent = state.crewbrainCredentialUnreadable ? 'Zugang ersetzen' : 'Geladen';
  crewbrainSaveState.className = `tag ${state.crewbrainCredentialUnreadable ? 'coral' : 'green'}`;
  setConnectionBadge(state.crewbrainCredentialUnreadable ? 'Neuer Zugang nötig' : config.lastError ? 'Prüfung fehlgeschlagen' : config.lastSuccessAt ? 'Verbunden' : 'Konfiguriert', state.crewbrainCredentialUnreadable || config.lastError ? 'coral' : config.lastSuccessAt ? 'green' : 'blue');
}

async function loadCrewBrainConfiguration() {
  setConnectionMessage('Konfiguration wird geladen …');
  try {
    const [config, mapping] = await Promise.all([crewbrainApi('/api/integrations/crewbrain'), crewbrainApi('/api/integrations/crewbrain/mapping')]);
    fillCrewBrainForm(config, mapping);
    await loadIntegrationSources();
    state.crewbrainConfigLoaded = true;
    setConnectionMessage(config.credentialUnreadable ? 'Der Verschlüsselungsschlüssel wurde geändert. Bitte Access-Token oder CrewBrain-Login neu hinterlegen.' : 'Administrationszugang aktiv', config.credentialUnreadable ? 'error' : 'success');
    return true;
  } catch (error) {
    state.crewbrainConfigLoaded = false;
    crewbrainFields.disabled = true;
    setConnectionBadge('Nicht verbunden', 'coral');
    setConnectionMessage(error.message, 'error');
    return false;
  }
}

function collectFieldMapping() {
  return Object.fromEntries([...document.querySelectorAll('[data-mapping-target]')].map(select => [select.dataset.mappingTarget, select.value]));
}

function collectCrewBrainConfig() {
  const baseUrl = normalizeCrewBrainUrl(document.querySelector('#crewbrain-base-url').value);
  document.querySelector('#crewbrain-base-url').value = baseUrl;
  const token = crewbrainTokenInput.value.trim();
  return {
    baseUrl,
    documentationUrl: baseUrl,
    authType: 'api_key',
    ...(token ? { credential: { apiKey: token } } : {}),
    syncEnabled: document.querySelector('#crewbrain-sync-enabled').checked,
    syncIntervalMinutes: 1440,
    autoImportTime: document.querySelector('#crewbrain-auto-import-time').value,
    lookbackDays: Number(document.querySelector('#crewbrain-lookback').value),
    lookaheadDays: Number(document.querySelector('#crewbrain-lookahead').value),
    pageSize: Number(document.querySelector('#crewbrain-page-size').value),
    importStrategy: document.querySelector('#crewbrain-import-strategy').value,
    titleExclusions: state.titleExclusions,
    autoCreateChannels: document.querySelector('#crewbrain-auto-channels').checked,
    autoCreateSlides: document.querySelector('#crewbrain-auto-slides').checked
  };
}

async function saveCrewBrainConfiguration(silent = false) {
  if (!crewbrainForm.reportValidity()) return false;
  const authMethod = crewbrainAuthMethod();
  if (authMethod === 'token' && !state.crewbrainHasCredential && !crewbrainTokenInput.value.trim()) { crewbrainTokenInput.focus(); showToast('Bitte einen CrewBrain-Access-Token eingeben.'); return false; }
  if (authMethod === 'login' && (!crewbrainUsernameInput.value.trim() || !crewbrainPasswordInput.value)) { (!crewbrainUsernameInput.value.trim() ? crewbrainUsernameInput : crewbrainPasswordInput).focus(); showToast('Bitte CrewBrain-Benutzername und Passwort eingeben.'); return false; }
  crewbrainSaveState.textContent = 'Speichert …';
  crewbrainSaveState.className = 'tag muted';
  try {
    const connection = collectCrewBrainConfig();
    let config;
    if (authMethod === 'login') {
      const username = crewbrainUsernameInput.value.trim();
      const password = crewbrainPasswordInput.value;
      crewbrainPasswordInput.value = '';
      config = await crewbrainApi('/api/integrations/crewbrain/access-token', { method: 'POST', body: JSON.stringify({ ...connection, username, password, credential: undefined }) });
    } else {
      config = await crewbrainApi('/api/integrations/crewbrain', { method: 'PUT', body: JSON.stringify(connection) });
    }
    const mapping = await crewbrainApi('/api/integrations/crewbrain/mapping', { method: 'PUT', body: JSON.stringify(collectFieldMapping()) });
    fillCrewBrainForm(config, mapping);
    await loadIntegrationSources();
    state.crewbrainConfigLoaded = true;
    setConnectionMessage('Konfiguration sicher gespeichert', 'success');
    if (!silent) showToast('CrewBrain-Konfiguration wurde gespeichert.');
    return true;
  } catch (error) {
    crewbrainSaveState.textContent = 'Fehler';
    crewbrainSaveState.className = 'tag coral';
    setConnectionMessage(error.message, 'error');
    showToast(error.message);
    return false;
  }
}

document.querySelectorAll('input[name="crewbrain-auth-method"]').forEach(input => input.addEventListener('change', () => setCrewBrainAuthMethod(input.value)));
document.querySelector('#crewbrain-sync-enabled').addEventListener('change', event => {
  document.querySelector('#crewbrain-auto-import-time').disabled = !event.currentTarget.checked;
});

document.querySelector('[data-action="focus-crewbrain-config"]').addEventListener('click', () => {
  document.querySelector('#crewbrain-config-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (crewbrainFields.disabled) loadCrewBrainConfiguration();
});
crewbrainForm.addEventListener('submit', async event => { event.preventDefault(); await saveCrewBrainConfiguration(); });

function normalizeEasyJobUrl(value){
  const input=value.trim();
  if(!input)return'';
  const withProtocol=/^https?:\/\//i.test(input)?input:`https://${input}`;
  const url=new URL(withProtocol);
  url.pathname=url.pathname.replace(/\/(?:token|api\.json(?:\/.*)?)\/?$/i,'').replace(/\/+$/,'')+'/';
  url.search='';
  url.hash='';
  return url.toString();
}
function easyJobTestSummary(result){
  const checks=[['Projektliste',result.projectsReadable],['Projektdetails',result.projectDetailsReadable],['Jobliste',result.jobsReadable],['Jobdetails',result.jobDetailsReadable],['Raumkalender',result.roomCalendarReadable]];
  if(!result.ok)return {ok:false,message:result.error?.message||'Verbindung fehlgeschlagen.'};
  const counts=[];
  if(result.projectsReadable===true)counts.push(`${Number(result.projectCount||0)} Projekte`);
  if(result.jobsReadable===true)counts.push(`${Number(result.jobCount||0)} Jobs`);
  return {ok:!checks.some(([,ok])=>ok===false),message:[counts.length?`${counts.join(' und ')} lesbar.`:'Verbindung hergestellt.',checks.map(([name,ok])=>`${name}: ${ok===true?'OK':ok===false?'Fehler':'nicht prüfbar'}`).join(' · '),...(result.warnings||[])].join(' · ')};
}
async function loadEasyJobConfiguration(){
  try{
    const [config,mapping,typeRules]=await Promise.all([apiRequest('/api/integrations/easyjob'),apiRequest('/api/integrations/easyjob/mapping'),apiRequest('/api/integrations/easyjob/schedule/types')]);
    document.querySelector('#easyjob-base-url').value=config.baseUrl||'';
    document.querySelector('#easyjob-import-mode').value=config.importMode||'projects_with_jobs';
    document.querySelector('#easyjob-auto-import-time').value=config.autoImportTime||'03:00';
    document.querySelector('#easyjob-lookback').value=config.lookbackDays??30;
    document.querySelector('#easyjob-lookahead').value=config.lookaheadDays??365;
    document.querySelector('#easyjob-allow-insecure-http').checked=Boolean(config.allowInsecureHttp);
    document.querySelector('#easyjob-allow-self-signed-certificate').checked=Boolean(config.allowSelfSignedCertificate);
    document.querySelector('#easyjob-sync-enabled').checked=Boolean(config.syncEnabled);
    document.querySelector('#easyjob-auto-channels').checked=config.autoCreateChannels!==false;
    document.querySelectorAll('[data-easyjob-mapping-target]').forEach(select=>{
      const selected=mapping[select.dataset.easyjobMappingTarget];
      if(selected&&[...select.options].some(option=>option.value===selected))select.value=selected;
    });
    document.querySelector('#easyjob-password').placeholder=config.hasCredential?'Passwort ist verschlüsselt gespeichert':'Passwort eingeben';
    document.querySelector('#easyjob-server-label').textContent=config.baseUrl?new URL(config.baseUrl).host:'Noch nicht konfiguriert';
    document.querySelector('#easyjob-mode-label').textContent={projects:'Nur Projekte',jobs:'Nur Jobs',projects_with_jobs:'Projekte mit Jobs'}[config.importMode]||'Projekte mit Jobs';
    document.querySelector('#easyjob-connection-badge').textContent=config.lastSuccessAt?'Verbunden':config.hasCredential?'Konfiguriert':'Nicht konfiguriert';
    document.querySelector('#easyjob-connection-badge').className=`tag source-state ${config.lastSuccessAt?'green':config.hasCredential?'blue':'muted'}`;
    document.querySelector('#easyjob-save-state').textContent='Geladen';
    renderEasyJobRoomUseTypes(typeRules.data||[]);
    await loadIntegrationSources();
  }catch(error){
    document.querySelector('#easyjob-message').hidden=false;
    document.querySelector('#easyjob-message').textContent=error.message;
  }
}
function renderEasyJobRoomUseTypes(rules){
  const categories=Object.entries(scheduleCategoryLabels).map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
  document.querySelector('#easyjob-room-use-types').innerHTML=rules.map(rule=>`<div class="room-use-type-row" data-room-use-type="${escapeHtml(rule.normalizedType)}" data-original-label="${escapeHtml(rule.originalLabel)}"><strong>${escapeHtml(rule.originalLabel)}<small>${escapeHtml(rule.normalizedType)}</small></strong><select data-type-rule="category">${categories}</select><label><input data-type-rule="isApproximate" type="checkbox" ${rule.isApproximate?'checked':''}> ca.</label><label><input data-type-rule="visible" type="checkbox" ${rule.visible!==false?'checked':''}> sichtbar</label><input data-type-rule="sortPriority" type="number" value="${Number(rule.sortPriority||0)}" aria-label="Sortierpriorität"></div>`).join('');
  rules.forEach(rule=>{const row=document.querySelector(`[data-room-use-type="${CSS.escape(rule.normalizedType)}"]`);if(row)row.querySelector('[data-type-rule="category"]').value=rule.category;});
}
document.querySelector('#easyjob-room-use-types').addEventListener('change',async event=>{
  const row=event.target.closest('[data-room-use-type]');if(!row)return;
  const payload={originalLabel:row.dataset.originalLabel,category:row.querySelector('[data-type-rule="category"]').value,isApproximate:row.querySelector('[data-type-rule="isApproximate"]').checked,visible:row.querySelector('[data-type-rule="visible"]').checked,sortPriority:Number(row.querySelector('[data-type-rule="sortPriority"]').value)};
  try{await apiRequest('/api/integrations/easyjob/schedule/types',{method:'PUT',body:JSON.stringify(payload)});showToast('Raumnutzungsart gespeichert.');}catch(error){showToast(error.message);}
});
function collectEasyJobFieldMapping(){return Object.fromEntries([...document.querySelectorAll('[data-easyjob-mapping-target]')].map(select=>[select.dataset.easyjobMappingTarget,select.value]));}
async function loadTitleExclusions(){
  const status=document.querySelector('#integration-title-exclusions-state');
  try{
    const result=await apiRequest('/api/integrations/title-exclusions');
    state.titleExclusions=Array.isArray(result.titleExclusions)?result.titleExclusions:[];
    document.querySelector('#integration-title-exclusions').value=state.titleExclusions.join('\n');
    status.textContent='Geladen';
    status.className='tag green';
  }catch(error){
    status.textContent='Fehler';
    status.className='tag coral';
    showToast(error.message);
  }
}
document.querySelector('#integration-title-exclusions-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const titleExclusions=[...new Set(document.querySelector('#integration-title-exclusions').value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean))];
  try{
    const result=await apiRequest('/api/integrations/title-exclusions',{method:'PUT',body:JSON.stringify({titleExclusions})});
    state.titleExclusions=result.titleExclusions||[];
    document.querySelector('#integration-title-exclusions').value=state.titleExclusions.join('\n');
    document.querySelector('#integration-title-exclusions-state').textContent='Gespeichert';
    document.querySelector('#integration-title-exclusions-state').className='tag green';
    showToast('Die Titel-Ausschlussliste gilt jetzt für alle Datenquellen.');
  }catch(error){showToast(error.message);}
});
document.querySelector('[data-action="focus-easyjob-config"]').addEventListener('click',()=>document.querySelector('#easyjob-config-form').scrollIntoView({behavior:'smooth',block:'start'}));
document.querySelector('#easyjob-config-form').addEventListener('submit',async event=>{event.preventDefault();const username=document.querySelector('#easyjob-username').value.trim(),password=document.querySelector('#easyjob-password').value;let baseUrl;try{baseUrl=normalizeEasyJobUrl(document.querySelector('#easyjob-base-url').value);document.querySelector('#easyjob-base-url').value=baseUrl;}catch{showToast('Die easyjob-Serveradresse ist ungültig.');return;}const payload={baseUrl,...(username||password?{username,password}:{}),allowInsecureHttp:document.querySelector('#easyjob-allow-insecure-http').checked,allowSelfSignedCertificate:document.querySelector('#easyjob-allow-self-signed-certificate').checked,importMode:document.querySelector('#easyjob-import-mode').value,autoImportTime:document.querySelector('#easyjob-auto-import-time').value,lookbackDays:Number(document.querySelector('#easyjob-lookback').value),lookaheadDays:Number(document.querySelector('#easyjob-lookahead').value),pageSize:100,syncEnabled:document.querySelector('#easyjob-sync-enabled').checked,autoCreateChannels:document.querySelector('#easyjob-auto-channels').checked};try{await apiRequest('/api/integrations/easyjob',{method:'PUT',body:JSON.stringify(payload)});await apiRequest('/api/integrations/easyjob/mapping',{method:'PUT',body:JSON.stringify(collectEasyJobFieldMapping())});document.querySelector('#easyjob-password').value='';await loadEasyJobConfiguration();showToast('easyjob-Konfiguration und Feldzuordnung wurden gespeichert.');}catch(error){showToast(error.message);}});
document.querySelector('[data-action="test-easyjob"]').addEventListener('click',async()=>{try{const result=await apiRequest('/api/integrations/easyjob/test',{method:'POST',body:'{}'}),summary=easyJobTestSummary(result);document.querySelector('#easyjob-message').hidden=false;document.querySelector('#easyjob-message').className=`connection-message ${summary.ok?'is-success':'is-error'}`;document.querySelector('#easyjob-message').textContent=summary.message;await loadEasyJobConfiguration();}catch(error){document.querySelector('#easyjob-message').hidden=false;document.querySelector('#easyjob-message').className='connection-message is-error';document.querySelector('#easyjob-message').textContent=error.message;}});
function easyJobTime(value){if(!value)return'–';const date=new Date(value);return Number.isNaN(date.valueOf())?String(value):new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(date);}
function renderEasyJobFieldAnalysis(analysis={}){const panel=document.querySelector('#easyjob-field-analysis'),content=document.querySelector('#easyjob-field-analysis-content');const groups=[['Projekte',analysis.projects],['Jobs',analysis.jobs],['Raumnutzungen',analysis.roomUses]].filter(([,rows])=>rows?.length);panel.hidden=!groups.length;content.innerHTML=groups.map(([label,rows])=>`<section><h4>${label} <span class="tag muted">${rows.length} Felder</span></h4><div class="easyjob-field-table">${rows.map(field=>`<div><code>${escapeHtml(field.path)}</code><span>${escapeHtml((field.types||[]).join(', '))}</span><span>${Number(field.present||0)}×</span><small>${escapeHtml((field.samples||[]).join(' · '))}</small></div>`).join('')}</div></section>`).join('');}
function renderEasyJobPreview(data=[]){const table=document.querySelector('#easyjob-preview-table');table.innerHTML=data.map(item=>{const projectId=escapeHtml(item.easyjob.projectId),quality=item.quality||{},warnings=[...(quality.errors||[]),...(quality.warnings||[])];return`<details class="easyjob-project" ${data.length===1?'open':''}><summary><input type="checkbox" data-easyjob-project="${projectId}" ${quality.valid===false?'disabled':''}><span><strong>${escapeHtml(item.event?.title||item.easyjob.caption||'Ohne Titel')}</strong><small>${escapeHtml(item.easyjob.number||item.easyjob.projectId)} · ${easyJobTime(item.event?.eventStart)}–${easyJobTime(item.event?.eventEnd)} · ${escapeHtml(item.event?.organizer||'Veranstalter nicht hinterlegt')}</small></span><span class="tag ${quality.valid===false?'coral':'green'}">${quality.valid===false?'Prüfen':'Verarbeitbar'}</span></summary>${warnings.length?`<div class="easyjob-quality">${warnings.map(value=>`<span>${escapeHtml(value)}</span>`).join('')}</div>`:''}<div class="easyjob-job-list">${(item.jobs||[]).map(job=>`<label class="easyjob-job"><input type="checkbox" data-easyjob-job="${escapeHtml(job.easyjob.jobId)}" data-project-id="${projectId}" ${job.quality?.valid===false?'disabled':''}><span><strong>${escapeHtml(job.event.title)}</strong><small>${escapeHtml(job.easyjob.number||job.easyjob.jobId)} · ${escapeHtml(job.event.eventType||'Typ nicht hinterlegt')} · ${escapeHtml(job.event.organizer||item.event.organizer||'Veranstalter offen')}</small><small>Aufbau ${easyJobTime(job.event.setupStart)} · Einlass ${easyJobTime(job.event.admissionStart)} · Pause ${easyJobTime(job.event.breakStart)}–${easyJobTime(job.event.breakEnd)}</small></span><span>Beginn ${easyJobTime(job.event.eventStart)}<br>Ende ${easyJobTime(job.event.eventEnd)}</span><span>${(job.roomUses||[]).length} Raumnutzungen</span></label>`).join('')||'<p class="property-note">Keine Jobs im Projekt geliefert.</p>'}</div>${(item.roomUses||[]).length?`<div class="easyjob-room-uses"><strong>Raumnutzungen</strong>${item.roomUses.map(use=>`<span>${escapeHtml(use.room||'Raum')} · ${escapeHtml(use.type||'Nutzung')} · ${easyJobTime(use.start)}–${easyJobTime(use.end)}</span>`).join('')}</div>`:''}</details>`;}).join('')||'<p class="property-note">Keine passenden easyjob-Projekte gefunden.</p>';table.onchange=event=>{if(event.target.matches('[data-easyjob-project]'))table.querySelectorAll(`[data-project-id="${CSS.escape(event.target.dataset.easyjobProject)}"]:not(:disabled)`).forEach(input=>{input.checked=event.target.checked;});const checked=table.querySelector('[data-easyjob-project]:checked,[data-easyjob-job]:checked');document.querySelector('#easyjob-import-selected').disabled=!checked;};}
document.querySelector('#easyjob-preview-form').addEventListener('submit',async event=>{event.preventDefault();const table=document.querySelector('#easyjob-preview-table'),from=document.querySelector('#easyjob-preview-from').value,until=document.querySelector('#easyjob-preview-until').value;table.innerHTML='<p class="property-note">Projektdetails, Jobs und Raumkalender werden geprüft …</p>';try{const result=await apiRequest('/api/integrations/easyjob/import-preview',{method:'POST',body:JSON.stringify({from:from||undefined,until:until||undefined,search:document.querySelector('#easyjob-preview-search').value.trim(),eventType:document.querySelector('#easyjob-preview-event-type').value.trim(),objectType:document.querySelector('#easyjob-preview-object-type').value,limit:100,offset:0})});renderEasyJobPreview(result.data||[]);renderEasyJobFieldAnalysis(result.fieldAnalysis||{});}catch(error){table.innerHTML=`<p class="auth-message">${escapeHtml(error.message)}</p>`;}});
document.querySelector('#easyjob-import-selected').addEventListener('click',async event=>{const projectChecks=[...document.querySelectorAll('[data-easyjob-project]:checked')],jobChecks=[...document.querySelectorAll('[data-easyjob-job]:checked')],ids=[...new Set([...projectChecks.map(input=>input.dataset.easyjobProject),...jobChecks.map(input=>input.dataset.projectId)])],jobIds=jobChecks.map(input=>input.dataset.easyjobJob);if(!ids.length)return;const button=event.currentTarget;button.disabled=true;button.textContent='Importiert …';try{const result=await apiRequest('/api/integrations/easyjob/import',{method:'POST',body:JSON.stringify({ids,jobIds,importKind:document.querySelector('#easyjob-import-kind').value,from:document.querySelector('#easyjob-preview-from').value||undefined,until:document.querySelector('#easyjob-preview-until').value||undefined})});await Promise.all([loadEvents(),loadContent()]);const errors=(result.results||[]).filter(item=>item.action==='error');const scheduleCount=(result.results||[]).reduce((sum,item)=>sum+Number(item.schedule?.created||0)+Number(item.schedule?.updated||0),0);const summary=`${result.summary.created} neu, ${result.summary.updated} aktualisiert, ${result.summary.unchanged} unverändert, ${result.summary.excluded||0} ausgeschlossen, ${scheduleCount} Ablaufpunkte übernommen${result.summary.errors?`, ${result.summary.errors} Fehler`:''}.`;document.querySelector('#easyjob-message').hidden=false;document.querySelector('#easyjob-message').className=`connection-message ${errors.length?'is-error':'is-success'}`;document.querySelector('#easyjob-message').textContent=errors.length?`${summary} ${errors.slice(0,3).map(item=>`Projekt ${item.projectId}: ${item.reason}`).join(' · ')}`:summary;if(result.summary.created||result.summary.updated||result.summary.unchanged){setView('events');showToast('Die easyjob-Auswahl wurde unter Veranstaltungen übernommen.');}else showToast(errors[0]?.reason||'Es wurde keine Veranstaltung importiert.');}catch(error){document.querySelector('#easyjob-message').hidden=false;document.querySelector('#easyjob-message').className='connection-message is-error';document.querySelector('#easyjob-message').textContent=error.message;showToast(error.message);}finally{button.disabled=false;button.textContent='Auswahl importieren';}});

const navigationModules=[
  {view:'dashboard',label:'Übersicht',icon:'⌂',description:'Dashboard, Kennzahlen und Schnellaktionen.'},
  {view:'events',label:'Veranstaltungen',icon:'◫',description:'Programm, Termine und Veröffentlichungsdaten.'},
  {view:'displays',label:'Displays',icon:'▣',description:'Displays, Gruppen, Matrizen und Standorte.'},
  {view:'channels',label:'Slides & Kanäle',icon:'▤',description:'Slide-Editor, Bibliothek und Abspielkanäle.'},
  {view:'menus',label:'Speisekarten',icon:'▤',description:'Karten, Vorlagen und Inhaltseditor für Küche und Restaurant.'},
  {view:'advertising',label:'Werbung',icon:'◇',description:'Werbeslides und standortbezogene Werbekanäle.'},
  {view:'media',label:'Mediendatenbank',icon:'▧',description:'Bilder, Videos, Vektoren und Ordner.'},
  {view:'schedule',label:'Zeitplanung',icon:'▦',description:'Tages- und Wochenplanung für alle Ziele.'},
  {view:'operations',label:'Presets & Warnhinweise',icon:'⌁',description:'Betriebspresets, Warnungen und DWD.'},
  {view:'updates',label:'Updates',icon:'↻',description:'Versionen prüfen, Release Notes lesen und Kiosky aktualisieren.'},
  {view:'settings',label:'Einstellungen',icon:'⚙',description:'System-, Benutzer- und Schnittstellenkonfiguration.'}
];
const defaultNavigationOrder=navigationModules.map(module=>module.view);
const legacyFeatureViewMap={events:'events',displays:'displays',channels:'content',advertising:'advertising',media:'content',schedule:'schedule',integrations:'integrations',operations:'presets_warnings'};

function normalizedNavigationOrder(order){
  const requested=Array.isArray(order)?order.map(String):[];
  return[...new Set([...requested.filter(view=>defaultNavigationOrder.includes(view)),...defaultNavigationOrder])];
}

function moduleEnabled(view,settings=state.featureSettings||{}){
  if(view==='settings')return true;
  if(typeof settings[view]==='boolean')return settings[view];
  const legacyKey=legacyFeatureViewMap[view];
  return legacyKey?settings[legacyKey]!==false:true;
}

function licenseAllows(module){if(['settings','users'].includes(module))return true;if(!Array.isArray(state.licensedModules))return false;return state.licensedModules.includes(module)&&(!['crewbrain','easyjob'].includes(module)||state.licensedModules.includes('integrations'));}
function licenseModuleForFeature(key){return key==='content'||key.startsWith('editor_')?'channels':key==='presets_warnings'?'operations':key;}
async function licensedRead(path,empty={data:[]}){const match=path.match(/^\/api\/(slides|templates|channels|media|locations|displays|events|schedules|presets|warning-templates)/);const module=match?({slides:'channels',templates:'channels',locations:'displays',schedules:'schedule',presets:'operations','warning-templates':'operations'}[match[1]]||match[1]):null;if(module&&!licenseAllows(module))return empty;const result=await apiRequest(path);return module&&!licenseAllows(module)?empty:result;}

function navigationViewAvailable(view){
  if(!pageMeta[view])return false;
  if(view!=='settings'&&view!=='users'&&!licenseAllows(licenseModuleForFeature(view)))return false;
  if(view==='menus'&&state.currentUser?.role!=='admin'&&state.menuAccess===false)return false;
  if(!['integrations','users'].includes(view)&&!moduleEnabled(view))return false;
  if(cmsManagedServices&&['media','users'].includes(view))return false;
  if(['integrations','updates','settings','users'].includes(view)&&(state.currentUser?.role!=='admin'||state.currentUser?.canManageSettings===false))return false;
  if(state.currentUser?.role==='designer'&&!['events','channels','media',...(state.menuAccess===true?['menus']:[])].includes(view))return false;
  if(state.currentUser?.role==='viewer'&&['media','operations'].includes(view))return false;
  return true;
}

function firstAvailableNavigationView(){
  return normalizedNavigationOrder(state.navigationOrder).find(navigationViewAvailable)||'dashboard';
}

function syncCmsModuleNavigation(){
  if(kioskyRuntime.platform!=='wordpress'||window.parent===window)return;
  const views={kiosky:'dashboard','kiosky-events':'events','kiosky-displays':'displays','kiosky-content':'channels','kiosky-advertising':'advertising','kiosky-menus':'menus','kiosky-schedule':'schedule','kiosky-operations':'operations','kiosky-integrations':'integrations','kiosky-update-center':'updates','kiosky-settings':'settings'};
  try{
    for(const link of window.parent.document.querySelectorAll('#toplevel_page_kiosky .wp-submenu a[href]')){
      const view=views[new URL(link.href).searchParams.get('page')];if(view){const row=link.closest('li');if(row)row.hidden=!navigationViewAvailable(view);}
    }
  }catch{/* Parent navigation can be inaccessible in isolated embeddings. API gates remain authoritative. */}
}
// License visibility is independent of local visibility switches and async loading state.
function applyLicenseVisibility(){const dwdDialog=document.querySelector?.('#dwd-trigger-dialog');if(dwdDialog?.open&&(!state.currentUser||!licenseAllows('operations')||!licenseAllows('displays')))dwdDialog.close();
  const tool=document.querySelector?.('#quality-dialog');if(tool?.open){const modules=(tool.dataset.licenseModules||'').split(/\s+/).filter(Boolean);if(!state.currentUser||state.currentUser.role==='viewer'||modules.some(module=>!licenseAllows(module)||!moduleEnabled(module)))tool.close();}
  for(const node of document.querySelectorAll('[data-license-modules],[data-license-any]')){
    const all=(node.dataset.licenseModules||'').split(/\s+/).filter(Boolean),any=(node.dataset.licenseAny||'').split(/\s+/).filter(Boolean);
    const allowed=all.every(licenseAllows)&&(!any.length||any.some(licenseAllows));
    if(!allowed){
      if(node.dataset.licenseHidden!=='true'){node.dataset.licensePreviousHidden=String(node.hidden);node.dataset.licensePreviousInert=String(node.inert);}
      node.dataset.licenseHidden='true';node.hidden=true;node.inert=true;
    }else if(node.dataset.licenseHidden==='true'){
      if(node.dataset.licensePreviousHidden!=='true')node.hidden=false;
      if(node.dataset.licensePreviousInert!=='true')node.inert=false;
      delete node.dataset.licenseHidden;delete node.dataset.licensePreviousHidden;delete node.dataset.licensePreviousInert;
    }
  }
}
function configureLicenseVisibility(){
  for(const section of document.querySelectorAll('[data-view-panel]')){const module=licenseModuleForFeature(section.dataset.viewPanel);if(Object.hasOwn(licenseModuleLabels,module))section.dataset.licenseModules=module;}
  for(const link of document.querySelectorAll('[data-view-link]')){
    const module=licenseModuleForFeature(link.dataset.viewLink);if(pageMeta[link.dataset.viewLink]&&(Object.hasOwn(licenseModuleLabels,module)||['settings','users'].includes(module))){const node=link.closest('.feature-card')||link;node.dataset.licenseModules=module;}
  }
  for(const node of document.querySelectorAll('[data-settings-open],[data-settings-detail]')){
    const key=node.dataset.settingsOpen||node.dataset.settingsDetail,module=licensedSettingsModules[key];if(module)node.dataset.licenseModules=module;
  }
  document.body.dataset.licenseMissing=Object.keys(licenseModuleLabels).filter(module=>!licenseAllows(module)).join(' ');
  for(const button of document.querySelectorAll('[data-preset]'))button.dataset.licenseModules='operations';
  const areas={
    'crewbrain-config-form':'integrations crewbrain','easyjob-config-form':'integrations easyjob','external-api-panel':'api',
    'dashboard-event-count':'events','dashboard-display-count':'displays','dashboard-channel-count':'channels','dashboard-next-time':'schedule'
  };
  for(const [id,modules] of Object.entries(areas)){let node=document.getElementById(id);if(!node)continue;if(id.startsWith('dashboard-'))node=node.closest('.metric-card')||node;node.dataset.licenseModules=modules;}
  const overview=document.querySelector('.display-overview');if(overview)overview.dataset.licenseModules='displays';
  const next=document.getElementById('dashboard-change-count')?.parentElement;if(next)next.dataset.licenseModules='schedule';
  for(const id of ['sidebar-sync-status','source-strip-text']){const node=document.getElementById(id)?.parentElement;if(node){node.dataset.licenseModules='integrations';node.dataset.licenseAny='crewbrain easyjob';}}
  for(const card of document.querySelectorAll('[data-source-card]'))card.dataset.licenseModules='integrations '+card.dataset.sourceCard;
  for(const button of document.querySelectorAll('[data-settings-anchor]')){
    const target=document.getElementById(button.dataset.settingsAnchor);if(target?.dataset.licenseModules)button.dataset.licenseModules=target.dataset.licenseModules;
  }
}
const licensedSettingsModules={editor:'channels',advertising:'advertising',calendar:'events',events:'events'};
function applyNavigationConfig(settings={},order=[]){
  state.featureSettings=settings;
  state.navigationOrder=normalizedNavigationOrder(order);
  const navigation=document.querySelector('#main-navigation'),help=navigation.querySelector('.nav-help');
  state.navigationOrder.forEach(view=>{const item=navigation.querySelector(`.nav-item[data-view="${CSS.escape(view)}"]`);if(item)navigation.insertBefore(item,help);});
  navigation.querySelectorAll('.nav-item[data-view]').forEach(item=>{if(item.classList.contains('nav-help'))return;item.hidden=!navigationViewAvailable(item.dataset.view);});
  for(const button of document.querySelectorAll('[data-settings-open]')){const module=licensedSettingsModules[button.dataset.settingsOpen];if(module){button.disabled=!licenseAllows(module);button.title=button.disabled?'Nicht durch die Lizenz freigeschaltet':'';}}
  configureLicenseVisibility();applyLicenseVisibility();applyEditorElementVisibility();syncCmsModuleNavigation();
  const editingHiddenSettings=state.view==='settings'&&state.currentUser?.role==='admin'&&state.currentUser?.canManageSettings!==false;
  if(state.currentUser&&state.view&&!navigationViewAvailable(state.view)&&!editingHiddenSettings)setView(firstAvailableNavigationView());
}

function renderModuleSwitching(){
  const list=document.querySelector('#module-switching-list'),order=normalizedNavigationOrder(state.navigationOrder).filter(view=>licenseAllows(licenseModuleForFeature(view)));
  list.innerHTML=order.map((view,index)=>{const module=navigationModules.find(item=>item.view===view);return`<article class="module-switching-item" draggable="true" data-module-view="${escapeHtml(view)}"><button class="module-drag-handle" type="button" aria-label="${escapeHtml(module.label)} verschieben" title="Ziehen zum Sortieren">⠿</button><span class="module-switching-icon">${module.icon}</span><span class="module-switching-copy"><strong>${escapeHtml(module.label)}</strong><small>${escapeHtml(module.description)}</small></span><label class="module-visibility-toggle"><input type="checkbox" data-feature-setting="${escapeHtml(view)}" ${moduleEnabled(view)?'checked':''} ${!licenseAllows(licenseModuleForFeature(view))?'disabled':''}><span>${!licenseAllows(licenseModuleForFeature(view))?'Nicht lizenziert':view==='menus'?'Modul aktivieren':'In Seitenleiste anzeigen'}</span></label><span class="module-order-actions"><button type="button" data-module-move="-1" aria-label="${escapeHtml(module.label)} nach oben" ${index===0?'disabled':''}>↑</button><button type="button" data-module-move="1" aria-label="${escapeHtml(module.label)} nach unten" ${index===order.length-1?'disabled':''}>↓</button></span></article>`;}).join('');
}

const editorElementLabels={'seasonal-overlay':'Animierte Deko',text:'Text',ticker:'Laufelement',weather:'Wetterdaten','qr-code':'QR-Code',countdown:'Countdown',image:'Bild',video:'Video',web:'Website',event:'Eventdaten','event-overview':'Veranstaltungsübersicht','event-table':'Event-Tabelle','event-stamp':'Event-Stempel','event-field':'Eventfeld',wayfinding:'Wegweisung','alert-icon':'Warnsymbol'};
function editorElementLicensed(type){return licenseAllows('channels')&&(!['event','event-table','event-field','event-stamp','event-overview'].includes(type)||licenseAllows('events'))&&(!['image','video'].includes(type)||licenseAllows('media'));}
function editorElementEnabled(type,settings=state.featureSettings||{}){return editorElementLicensed(type)&& (!['event','event-table','event-field','event-stamp','event-overview'].includes(type)||licenseAllows('events'))&&settings[`editor_${type}`]!==false;}
function applyEditorElementVisibility(){document.querySelectorAll('[data-add-element]').forEach(button=>{button.hidden=!editorElementEnabled(button.dataset.addElement);});const picker=document.querySelector('.editor-icon-picker');if(picker)picker.hidden=!editorElementEnabled('alert-icon');const videoUrl=document.querySelector('#add-video-url');if(videoUrl)videoUrl.hidden=!editorElementEnabled('video');}
function renderEditorElementSettings(){
  const list=document.querySelector('#editor-element-settings');if(!list)return;
  list.innerHTML=Object.entries(editorElementLabels).filter(([type])=>editorElementLicensed(type)).map(([type,label])=>`<label><input type="checkbox" data-editor-element-setting="${escapeHtml(type)}" ${editorElementEnabled(type)?'checked':''} ${!licenseAllows('channels')||(['event','event-table','event-field','event-stamp','event-overview'].includes(type)&&!licenseAllows('events'))?'disabled':''}><span><strong>${escapeHtml(label)}</strong><small>Im Slide-Editor verfügbar</small></span></label>`).join('');
}

let featureSettingsRequest=null,featureSettingsSnapshot='';
async function loadFeatureSettings({background=false}={}){
  if(featureSettingsRequest)return featureSettingsRequest;
  featureSettingsRequest=(async()=>{
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25_000);
    try{
      const result=await apiRequest('/api/settings/features',{cache:'no-store',signal:controller.signal}),snapshot=JSON.stringify(result);
      if(background&&snapshot===featureSettingsSnapshot)return result;
      featureSettingsSnapshot=snapshot;
      const previous=state.licensedModules;state.licensedModules=Array.isArray(result.licensedModules)?result.licensedModules:[];state.menuAccess=Boolean(result.menuAccess);
      const revoked=Array.isArray(previous)&&previous.some(module=>!licenseAllows(module));
      if(revoked&&!licenseAllows(licenseModuleForFeature(state.view||''))){
        for(const dialog of document.querySelectorAll('dialog[open]'))if(dialog.id!=='account-dialog')dialog.close();
        showToast('Die Lizenzfreigabe wurde geändert. Dieses Modul ist nicht mehr verfügbar.');
      }
      if(revoked&&!licenseAllows('events')){state.events=[];state.editorEventSchedules={};state.overviewLoadedAt=0;if(slideDialog.open)renderEditorCanvas();}
      if(state.activeSource&&!licenseAllows(state.activeSource))renderSource();
      if(Array.isArray(state.licensedModules))renderLicenseGrants(state.licensedModules);
      applyNavigationConfig(result.data||{},result.navigationOrder||[]);
      const blockedSetting=[...document.querySelectorAll('[data-settings-detail]')].find(detail=>(!detail.hidden||detail.dataset.licensePreviousHidden==='false')&&licensedSettingsModules[detail.dataset.settingsDetail]&&!licenseAllows(licensedSettingsModules[detail.dataset.settingsDetail]));
      if(blockedSetting)showSettingsLevel();
      if(state.view==='settings'){renderModuleSwitching();renderEditorElementSettings();}
      if(Array.isArray(previous)&&state.view==='integrations'){
        void loadIntegrationSources();
        if(licenseAllows('crewbrain')&&(!previous.includes('crewbrain')||!previous.includes('integrations')))void loadCrewBrainConfiguration();
        if(licenseAllows('easyjob')&&(!previous.includes('easyjob')||!previous.includes('integrations')))void loadEasyJobConfiguration();
        if(licenseAllows('api')&&!previous.includes('api'))void loadApiUsers();
      }
      return result;
    }catch(error){if(!background)showToast(error.message);return null;}finally{clearTimeout(timeout);}
  })();
  try{return await featureSettingsRequest;}finally{featureSettingsRequest=null;}
}
function refreshLicensedModules(){
  if(!state.currentUser||state.currentUser.mustChangePassword||document.hidden)return;
  void loadFeatureSettings({background:true});
}
setInterval(refreshLicensedModules,60_000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshLicensedModules();});
window.addEventListener('focus',refreshLicensedModules);

async function loadPublicCalendarSettings(){
  try{
    const result=await apiRequest('/api/settings/public-calendar'),settings=result.settings||{};
    document.querySelector('#public-calendar-title').value=settings.title||'Veranstaltungskalender';
    if(!cmsManagedServices){document.querySelector('#public-calendar-enabled').checked=settings.publicEnabled===true;document.querySelector('#public-calendar-embed').value=`<iframe src="${new URL('/calendar',window.location.href).toString()}" title="Veranstaltungskalender" width="100%" height="900" style="border:0" loading="lazy"></iframe>`;}
    document.querySelector('#public-calendar-upcoming-title').value=settings.upcomingTitle||'Nächste Veranstaltungen';
    document.querySelector('#public-calendar-upcoming-count').value=settings.upcomingCount||10;
    document.querySelector('#public-calendar-show-search').checked=settings.showSearch!==false;
    document.querySelector('#public-calendar-show-upcoming').checked=settings.showUpcoming!==false;
    document.querySelectorAll('[data-public-calendar-field]').forEach(input=>{const value=settings[input.dataset.publicCalendarField];if(input.type==='checkbox')input.checked=value!==false;else if(value!==undefined)input.value=value;});
    syncPublicCalendarControls();
    return result;
  }catch(error){showToast(error.message);return null;}
}

function syncPublicCalendarControls(){const fieldset=document.querySelector('#public-calendar-colors');if(fieldset)fieldset.disabled=document.querySelector('[data-public-calendar-field=colorMode]').value!=='custom';}
document.querySelector('[data-public-calendar-field=colorMode]')?.addEventListener('change',syncPublicCalendarControls);
document.querySelector('#public-calendar-settings-form')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const payload={
    title:document.querySelector('#public-calendar-title').value.trim(),
    upcomingTitle:document.querySelector('#public-calendar-upcoming-title').value.trim(),
    upcomingCount:Number(document.querySelector('#public-calendar-upcoming-count').value),
    showSearch:document.querySelector('#public-calendar-show-search').checked,
    showUpcoming:document.querySelector('#public-calendar-show-upcoming').checked,
  };
  document.querySelectorAll('[data-public-calendar-field]').forEach(input=>{payload[input.dataset.publicCalendarField]=input.type==='checkbox'?input.checked:input.value;});
  if(!cmsManagedServices)payload.publicEnabled=document.querySelector('#public-calendar-enabled').checked;
  try{await apiRequest('/api/settings/public-calendar',{method:'PUT',body:JSON.stringify(payload)});showToast('Website-Kalender wurde gespeichert.');}
  catch(error){showToast(error.message);}
});

const moduleSwitchingList=document.querySelector('#module-switching-list');
moduleSwitchingList.addEventListener('change',event=>{if(event.target.matches('[data-feature-setting]'))state.featureSettings={...(state.featureSettings||{}),[event.target.dataset.featureSetting]:event.target.checked};});
moduleSwitchingList.addEventListener('click',event=>{
  const button=event.target.closest('[data-module-move]'),row=event.target.closest('[data-module-view]');if(!button||!row)return;
  const order=normalizedNavigationOrder(state.navigationOrder),index=order.indexOf(row.dataset.moduleView);let target=index+Number(button.dataset.moduleMove);
  while(target>=0&&target<order.length&&!licenseAllows(licenseModuleForFeature(order[target])))target+=Number(button.dataset.moduleMove);
  if(index<0||target<0||target>=order.length)return;
  [order[index],order[target]]=[order[target],order[index]];state.navigationOrder=order;renderModuleSwitching();
});
moduleSwitchingList.addEventListener('dragstart',event=>{const row=event.target.closest('[data-module-view]');if(!row)return;event.dataTransfer.setData('application/x-kiosky-module',row.dataset.moduleView);row.classList.add('is-dragging');});
moduleSwitchingList.addEventListener('dragend',()=>moduleSwitchingList.querySelectorAll('.module-switching-item').forEach(row=>row.classList.remove('is-dragging','drag-before','drag-after')));
moduleSwitchingList.addEventListener('dragover',event=>{const row=event.target.closest('[data-module-view]');if(!row)return;event.preventDefault();const after=event.clientY>row.getBoundingClientRect().top+row.getBoundingClientRect().height/2;row.classList.toggle('drag-before',!after);row.classList.toggle('drag-after',after);});
moduleSwitchingList.addEventListener('dragleave',event=>event.target.closest('[data-module-view]')?.classList.remove('drag-before','drag-after'));
moduleSwitchingList.addEventListener('drop',event=>{
  const row=event.target.closest('[data-module-view]'),moving=event.dataTransfer.getData('application/x-kiosky-module');if(!row||!moving||moving===row.dataset.moduleView)return;
  event.preventDefault();const order=normalizedNavigationOrder(state.navigationOrder).filter(view=>view!==moving),target=order.indexOf(row.dataset.moduleView),after=row.classList.contains('drag-after');
  order.splice(Math.max(0,target+(after?1:0)),0,moving);state.navigationOrder=order;renderModuleSwitching();
});
document.querySelector('#feature-settings-form').addEventListener('submit',async event=>{
  event.preventDefault();const features=Object.fromEntries([...document.querySelectorAll('[data-feature-setting]')].filter(input=>!input.disabled).map(input=>[input.dataset.featureSetting,input.checked])),payload={...features,navigationOrder:normalizedNavigationOrder(state.navigationOrder)};
  try{const result=await apiRequest('/api/settings/features',{method:'PUT',body:JSON.stringify(payload)});applyNavigationConfig(result.data||features,result.navigationOrder||payload.navigationOrder);renderModuleSwitching();showToast('Modul-Sichtbarkeit und Reihenfolge wurden gespeichert.');}
  catch(error){showToast(error.message);}
});
document.querySelector('#editor-element-settings-form').addEventListener('submit',async event=>{
  event.preventDefault();const editorSettings=Object.fromEntries([...document.querySelectorAll('[data-editor-element-setting]')].filter(input=>!input.disabled).map(input=>[`editor_${input.dataset.editorElementSetting}`,input.checked]));
  try{const result=await apiRequest('/api/settings/features',{method:'PUT',body:JSON.stringify(editorSettings)});applyNavigationConfig(result.data||{...state.featureSettings,...editorSettings},result.navigationOrder||state.navigationOrder);renderEditorElementSettings();showToast('Die verfügbaren Slide-Editor-Elemente wurden gespeichert.');}
  catch(error){showToast(error.message);}
});


let menuAssetsPromise;
async function mountMenuModule(id,mode){
  const root=document.getElementById(id);
  if(!root)return;
  if(root.menuEditor){await root.menuEditor.reload();return root.menuEditor;}
  if(root.menuLoading)return root.menuLoading;
  root.menuLoading=(async()=>{
    if(!menuAssetsPromise)menuAssetsPromise=(async()=>{
      const version=new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get('v')||String(Date.now());
      const css=document.createElement('link');css.rel='stylesheet';css.href=assetUrl(`/menus.css?v=${encodeURIComponent(version)}`);document.head.append(css);
      await import(assetUrl(`/menus.js?v=${encodeURIComponent(version)}`));
      const response=await fetch(assetUrl(`/menus.html?v=${encodeURIComponent(version)}`));
      if(!response.ok)throw new Error('Der Speisekarten-Editor konnte nicht geladen werden.');
      return new DOMParser().parseFromString(await response.text(),'text/html').body;
    })().catch(error=>{menuAssetsPromise=null;throw error;});
    const template=await menuAssetsPromise;
    root.classList.add('menu-app','is-embedded');
    root.replaceChildren(...[...template.children].filter(node=>node.tagName!=='SCRIPT').map(node=>node.cloneNode(true)));
    root.querySelectorAll('[id]').forEach(node=>{node.dataset.menuId=node.id;node.removeAttribute('id');});
    return window.KioskyMenus.mount(root,{runtime:kioskyRuntime,mode,onChanged:async()=>{await loadContent();await loadMenuShareSettings();},editTemplate:async template=>{await loadContent();state.templates=[...state.templates.filter(item=>item.id!==template.id),template];editTemplate(template.id);await new Promise(resolve=>slideDialog.addEventListener('close',resolve,{once:true}));await loadContent();},editSlide:async card=>{await loadContent();state.slides=[...state.slides.filter(item=>item.id!==card.id),slideForUi(card)];openSlideEditor(slideForUi(card),{menuCard:true});await new Promise(resolve=>slideDialog.addEventListener('close',resolve,{once:true}));await loadContent();}});
  })();
  try{return await root.menuLoading;}catch(error){root.textContent=error.message;showToast(error.message);}finally{root.menuLoading=null;}
}
async function loadMenuModuleSettings(loadLinks=false){
  const form=document.querySelector('#menu-module-settings-form');form.inert=true;
  try{
    const [result,templateResult]=await Promise.all([apiRequest('/api/settings/menus'),licenseAllows('channels')?apiRequest('/api/templates'):apiRequest('/api/menus/templates')]),settings=result.settings;
    const own=(templateResult.data||[]).filter(item=>item.document?.menuTemplate===true);
    document.querySelector('#menu-default-template').innerHTML='<option value="blue">Blau · Klar</option><option value="light">Hell · Bistro</option><option value="dark">Dunkel · Abendkarte</option>'+own.map(item=>`<option value="template:${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('');
    if(settings.defaultTemplate?.startsWith('template:')&&!own.some(item=>`template:${item.id}`===settings.defaultTemplate))document.querySelector('#menu-default-template').add(new Option('Gespeicherte Vorlage nicht mehr verfügbar',settings.defaultTemplate));
    for(const [key,id] of Object.entries({defaultTemplate:'template',defaultOrientation:'orientation',defaultTitle:'title',defaultSubtitle:'subtitle',defaultFooter:'footer'}))document.querySelector(`#menu-default-${id}`).value=settings[key];
    if(loadLinks)await mountMenuModule('menu-module-management-root','links');
  }catch(error){showAuthMessage('menu-module-settings-message',error.message);}finally{form.inert=false;}
}
document.querySelector('#menu-module-settings-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter,form=event.currentTarget;button.disabled=true;form.inert=true;
  try{
    const settings=Object.fromEntries(Object.entries({defaultTemplate:'template',defaultOrientation:'orientation',defaultTitle:'title',defaultSubtitle:'subtitle',defaultFooter:'footer'}).map(([key,id])=>[key,document.querySelector(`#menu-default-${id}`).value]));
    await apiRequest('/api/settings/menus',{method:'PUT',body:JSON.stringify(settings)});
    await mountMenuModule('menu-module-root','cards');
    showAuthMessage('menu-module-settings-message','Speisekarten-Einstellungen wurden gespeichert.',true);
  }catch(error){showAuthMessage('menu-module-settings-message',error.message);}finally{button.disabled=false;form.inert=false;}
});

function menuShareUrl(shareId){
  if(!shareId)return '';
  const fallback=kioskyRuntime.playerBaseUrl?new URL('../speisekarten',new URL(kioskyRuntime.playerBaseUrl,location.href)):new URL('speisekarten',location.href);
  const url=new URL(kioskyRuntime.menuBaseUrl||fallback,location.href);url.search='';url.hash='';url.searchParams.set('freigabe',shareId);return url.href;
}
let menuShareResetPending=false,menuShareSettingsDirty=false,menuShareLoadSequence=0;
async function loadMenuShareSettings(){
  if(state.currentUser?.role!=='admin'||state.currentUser?.canManageSettings===false||menuShareSettingsDirty)return;
  const form=document.querySelector('#menu-share-settings-form'),sequence=++menuShareLoadSequence;form.inert=true;
  try{
    const [share,cards]=await Promise.all([apiRequest('/api/settings/menu-share'),apiRequest('/api/menus')]);
    if(sequence!==menuShareLoadSequence)return;
    document.querySelector('#menu-share-enabled').checked=share.enabled;
    document.querySelector('#menu-share-password').value='';
    document.querySelector('#menu-share-password-status').textContent=share.hasPassword?'Ein Freigabepasswort ist gesetzt. Leer lassen behält es bei.':'Noch kein Freigabepasswort gesetzt.';
    document.querySelector('#menu-share-cards').innerHTML=(cards.data||[]).map(slide=>`<label class="toggle-label"><input type="checkbox" value="${escapeHtml(slide.id)}" ${share.slideIds.includes(slide.id)?'checked':''}>${escapeHtml(slide.name)}</label>`).join('')||'<p>Zuerst eine Speisekarte anlegen.</p>';
    const active=share.enabled&&share.hasPassword&&share.moduleEnabled,url=menuShareUrl(share.shareId);
    document.querySelector('#menu-share-state').textContent=active?'Aktiv: Mit Link und Passwort sind ausschließlich die ausgewählten Karten bearbeitbar.':'Inaktiv: Karten auswählen, Passwort setzen und den Inhaltszugang aktivieren.';
    document.querySelector('#menu-share-url').value=url;document.querySelector('#menu-share-copy').disabled=!active||!url;
    const open=document.querySelector('#menu-share-open');open.hidden=!active||!url;open.href=url||'#';
  }catch(error){if(sequence===menuShareLoadSequence)showAuthMessage('menu-share-message',error.message);}
  finally{if(sequence===menuShareLoadSequence)form.inert=false;}
}
document.querySelectorAll('[data-open-menu-share]').forEach(button=>button.addEventListener('click',()=>{
  setView('menus');const panel=document.querySelector('#menu-share-panel');panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'start'});panel.querySelector('summary').focus();
}));
document.querySelector('#menu-share-settings-form').addEventListener('input',()=>{menuShareSettingsDirty=true;});
document.querySelector('#menu-share-reset').addEventListener('click',()=>{menuShareResetPending=true;menuShareSettingsDirty=true;showAuthMessage('menu-share-message','Beim nächsten Speichern wird ein neuer Link erzeugt; der bisherige Link wird ungültig.');});
document.querySelector('#menu-share-copy').addEventListener('click',async()=>{try{await copyText(document.querySelector('#menu-share-url').value);showToast('Speisekarten-Link kopiert.');}catch{showAuthMessage('menu-share-message','Bitte den angezeigten Link markieren und kopieren.');}});
document.querySelector('#menu-share-settings-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;form.inert=true;
  try{await apiRequest('/api/settings/menu-share',{method:'PUT',body:JSON.stringify({enabled:document.querySelector('#menu-share-enabled').checked,password:document.querySelector('#menu-share-password').value,slideIds:[...document.querySelectorAll('#menu-share-cards input:checked')].map(input=>input.value),resetLink:menuShareResetPending})});
    menuShareResetPending=false;menuShareSettingsDirty=false;await loadMenuShareSettings();showAuthMessage('menu-share-message','Freigabe gespeichert. Link und Passwort getrennt weitergeben. Bestehende Freigabesitzungen wurden beendet.',true);
  }catch(error){showAuthMessage('menu-share-message',error.message);}finally{document.querySelector('#menu-share-password').value='';form.inert=false;}
});

function addAdvertisingInterstitial(orientation,id='',every=1,duration=null){
  const container=document.querySelector('#advertising-interstitial-'+orientation);if(container.children.length>=10){showToast('Höchstens zehn Zwischenslides je Format.');return;}
  const row=document.createElement('div');row.className='advertising-interstitial-row';
  row.innerHTML=`<select aria-label="Zwischenslide"><option value="">Slide auswählen</option>${(state.advertisingSlideChoices||state.slides).map(slide=>`<option value="${escapeHtml(slide.id)}">${escapeHtml(slide.name||slide.title)}${slide.status!=='published'?' (nicht veröffentlicht)':''}</option>`).join('')}</select><label class="interstitial-interval">Nach jeder <input type="number" min="1" max="500" step="1" value="1" required data-interstitial-interval aria-label="Abstand in Werbeslides">. Werbung</label><label class="interstitial-interval">Laufzeit <input type="number" min="3" max="600" step="1" data-interstitial-duration title="Leer: Videolänge oder allgemeine Werbedauer verwenden (3–600 Sekunden bei eigener Angabe)" placeholder="Auto" aria-label="Laufzeit in Sekunden"> Sekunden</label><button type="button" class="icon-button" data-move="up" aria-label="Nach oben">↑</button><button type="button" class="icon-button" data-move="down" aria-label="Nach unten">↓</button><button type="button" class="icon-button danger-action" data-remove aria-label="Zwischenslide entfernen">×</button>`;
  if(id&&!row.querySelector(`option[value="${CSS.escape(id)}"]`)){const option=new Option('Nicht mehr verfügbar',id);row.querySelector('select').add(option);}row.querySelector('select').value=id;row.querySelector('[data-interstitial-interval]').value=every;row.querySelector('[data-interstitial-duration]').value=duration??'';
  row.querySelector('[data-remove]').onclick=()=>row.remove();row.querySelector('[data-move="up"]').onclick=()=>{if(row.previousElementSibling)container.insertBefore(row,row.previousElementSibling);};row.querySelector('[data-move="down"]').onclick=()=>{if(row.nextElementSibling)container.insertBefore(row.nextElementSibling,row);};container.append(row);
}
document.querySelectorAll('[data-add-interstitial]').forEach(button=>button.addEventListener('click',()=>addAdvertisingInterstitial(button.dataset.addInterstitial)));
document.querySelectorAll('[data-create-event-overview]').forEach(button=>button.addEventListener('click',async()=>{
  const count=Number(button.dataset.createEventOverview),orientation=count===6?'landscape':'portrait',name=`Nächste Veranstaltungen · ${count} · ${orientation==='landscape'?'Quer':'Hochkant'}`;button.disabled=true;
  try{const payload={name,orientation,type:'custom',status:'draft',tags:['Veranstaltungsübersicht'],document:{designOrientation:orientation,settings:{...defaultSlideSettings(),background:{mode:'solid',color1:'#0b1220'}},elements:[{id:'overview-heading',type:'text',x:4,y:3,width:92,height:7,text:'DEMNÄCHST BEI UNS',fontSize:orientation==='landscape'?36:28,fontSizeUnit:'pt',responsiveText:true,color:'#e2e8f0',fontWeight:700,background:'transparent'},{...createEditorElement('event-overview'),eventCount:count}]}};const result=await apiRequest('/api/slides',{method:'POST',body:JSON.stringify(payload)});await loadContent();setView('channels');openSlideEditor(state.slides.find(slide=>slide.id===result.slide.id));showToast('Dynamische Übersicht als Entwurf erstellt.');}catch(error){showToast(error.message);}finally{button.disabled=false;}
}));
function renderAdvertisingSettings(status){
  state.advertising=status;
  for(const orientation of ['landscape','portrait']){const container=document.querySelector('#advertising-interstitial-'+orientation);container.replaceChildren();(status.settings?.interstitialSlideIds?.[orientation]||[]).forEach((id,index)=>addAdvertisingInterstitial(orientation,id,status.settings?.interstitialIntervals?.[orientation]?.[index]??1,status.settings?.interstitialDurations?.[orientation]?.[index]??null));}
  const settings=status.settings||{},types=status.availableEventTypes||[],selected=new Set(settings.eventTypes||[]);
  state.advertisingAvailableTypes=types;
  state.advertisingTypeDefaultMedia={...(settings.eventTypeDefaultMedia||{})};
  document.querySelector('#advertising-enabled').checked=Boolean(settings.enabled);
  document.querySelector('#advertising-channel-name').value=settings.channelName||'Werbung';
  document.querySelector('#advertising-maximum-events').value=settings.maximumEvents||15;
  document.querySelector('#advertising-maximum-slides').value=settings.maximumSlides??settings.maximumEvents??15;
  document.querySelector('#advertising-duration').value=settings.durationSeconds||12;
  document.querySelector('#advertising-show-date').checked=Boolean(settings.showDate);
  document.querySelector('#advertising-show-time').checked=settings.showTime!==false;
  document.querySelector('#advertising-show-seconds').checked=Boolean(settings.showSeconds);
  document.querySelector('#advertising-hour12').checked=Boolean(settings.hour12);
  const selectedLocations=new Set(settings.locationIds||[]);
  document.querySelector('#advertising-location-options').innerHTML=state.locations.length?state.locations.map(location=>`<label class="toggle-label"><input type="checkbox" value="${escapeHtml(location.id)}" ${selectedLocations.has(location.id)?'checked':''}> ${escapeHtml(location.name)}</label>`).join(''):'<p class="property-note">Noch keine Standorte vorhanden.</p>';
  document.querySelector('#advertising-status-tag').textContent=settings.enabled?'Aktiv':'Deaktiviert';
  document.querySelector('#advertising-status-tag').className=`tag ${settings.enabled?'green':'muted'}`;
  renderAdvertisingTypeOptions(types,selected);
  document.querySelector('#advertising-summary').innerHTML=`<strong>${Number(status.generatedSlides||0)} Veranstaltungen im Hintergrund · ${Number(status.taggedSlides||0)} getaggte Werbeslides</strong><span>${Number(status.eligibleEvents||0)} passende zukünftige Veranstaltungen · ${(status.channels||[status.channel]).filter(Boolean).map(channel=>`${escapeHtml(channel.name)}: ${Number(channel.itemCount)} Slides`).join(' · ')}</span>${status.lastSynchronizedAt?`<small>Zuletzt synchronisiert: ${escapeHtml(new Date(status.lastSynchronizedAt).toLocaleString('de-DE'))}</small>`:''}`;
}
async function loadAdvertisingSettings(){
  if(!document.querySelector('#advertising-settings-form'))return;
  try{const[result,templates,locations,media,slides]=await Promise.all([apiRequest('/api/settings/advertising'),licensedRead('/api/templates'),licensedRead('/api/locations'),licensedRead('/api/media',{folders:[],assets:[]}),licensedRead('/api/slides')]);state.advertisingSlideChoices=slides.data||[];state.locations=locations.data||state.locations||[];state.mediaFolders=media.folders||[];state.mediaAssets=media.assets||[];const select=document.querySelector('#advertising-template');select.innerHTML=`<option value="">Automatisch anpassbare Werbevorlage erstellen</option>${(templates.data||[]).map(template=>`<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)} · ${escapeHtml(orientationLabels[template.orientation]||template.orientation)}</option>`).join('')}`;select.value=result.settings?.templateLandscapeId||result.settings?.templateId||'';const portrait=document.querySelector('#advertising-template-portrait');portrait.innerHTML=select.innerHTML;portrait.value=result.settings?.templatePortraitId||result.settings?.templateId||'';renderAdvertisingSettings(result);await loadEventTypeCatalog();}catch(error){showToast(error.message);}
}
function eventTypeCard(type,advertising=false,selected=new Set()){
  const entry=state.eventTypeCatalog?.find(item=>item.name===type),assetId=entry?.mediaId??state.advertisingTypeDefaultMedia?.[type],asset=entry?.media||state.mediaAssets?.find(item=>item.id===assetId&&!item.deletedAt&&item.type==='image');
  return `<article class="advertising-type-default" data-event-type-card="${escapeHtml(type)}"><div class="advertising-type-default-preview">${asset?`<img src="${escapeHtml(asset.src)}" alt="" loading="lazy">`:'Kein<br>Standardbild'}</div><div class="advertising-type-default-body">${advertising?`<label class="toggle-label"><input type="checkbox" data-advertising-event-type value="${escapeHtml(type)}" ${selected.has(type)?'checked':''}> ${escapeHtml(type)}</label>`:`<strong>${escapeHtml(type)}</strong>`}<small title="${escapeHtml(asset?.name||'')}">${escapeHtml(asset?.name||(assetId?'Bild nicht mehr verfügbar':'Kein Standardbild'))}</small><small>Website-Kalender: ${entry?.calendarVisible===false?'ausgeblendet':'sichtbar'}</small><div class="advertising-type-default-actions"><button class="button button-secondary" type="button" data-event-type-edit="${escapeHtml(type)}">Bearbeiten</button><button class="button button-ghost danger-action" type="button" data-event-type-delete="${escapeHtml(type)}">Art löschen</button></div></div></article>`;
}
function renderAdvertisingTypeOptions(types=state.advertisingAvailableTypes||[],selected=new Set([...document.querySelectorAll('#advertising-event-types input[data-advertising-event-type]:checked')].map(input=>input.value))){
  const list=document.querySelector('#advertising-event-types');if(!list)return;
  list.innerHTML=types.map(type=>eventTypeCard(type,true,selected)).join('')||'<p class="property-note">Noch keine Arten vorhanden. Mit „Neue Art anlegen“ hinzufügen.</p>';filterEventTypeCards();
}
function filterEventTypeCards(){document.querySelectorAll('[data-event-type-search]').forEach(input=>{const query=input.value.trim().toLocaleLowerCase('de-DE');document.getElementById(input.dataset.eventTypeSearch)?.querySelectorAll('[data-event-type-card]').forEach(card=>{card.hidden=!card.dataset.eventTypeCard.toLocaleLowerCase('de-DE').includes(query);});});}
document.querySelectorAll('[data-event-type-search]').forEach(input=>input.addEventListener('input',filterEventTypeCards));
function rememberEventTypeCatalog(types,renameFrom='',renameTo=''){
  const selected=new Set(types.filter(item=>item.advertisingVisible).map(item=>item.name));
  state.eventTypeCatalog=types;state.eventCatalogTypes=types.map(item=>item.name);state.advertisingAvailableTypes=state.eventCatalogTypes;state.advertisingTypeDefaultMedia=Object.fromEntries(types.filter(item=>item.mediaId).map(item=>[item.name,item.mediaId]));
  document.querySelector('#settings-event-types').innerHTML=types.map(item=>eventTypeCard(item.name)).join('')||'<p class="property-note">Noch keine Arten vorhanden. Mit „Neue Art anlegen“ hinzufügen.</p>';
  renderAdvertisingTypeOptions(state.advertisingAvailableTypes,selected);
}
async function loadEventTypeCatalog(){const result=await apiRequest('/api/settings/event-types');rememberEventTypeCatalog(result.types||[]);}
let editingEventType=null,eventTypeSelectedImage=null;
function eventTypeImagePreview(){const preview=document.querySelector('#event-type-settings-preview');preview.replaceChildren();if(eventTypeSelectedImage?.src){const img=document.createElement('img');img.src=eventTypeSelectedImage.src;img.alt=eventTypeSelectedImage.name||'';preview.append(img);}else preview.textContent='Kein Standardbild';document.querySelector('#event-type-settings-image-remove').disabled=!eventTypeSelectedImage;}
async function openEventTypeEditor(type=null){try{if(!state.eventTypeCatalog)await loadEventTypeCatalog();editingEventType=type;const entry=state.eventTypeCatalog.find(item=>item.name===type);document.getElementById('event-type-settings-advertising').checked=entry?entry.advertisingVisible!==false:true;document.getElementById('event-type-settings-calendar').checked=entry?.calendarVisible!==false;eventTypeSelectedImage=entry?.media||(entry?.mediaId?{id:entry.mediaId,name:'Bild nicht mehr verfügbar',src:''}:null);document.querySelector('#event-type-settings-name').value=type||'';document.querySelector('#event-type-settings-title').textContent=type?'Veranstaltungsart bearbeiten':'Neue Veranstaltungsart';document.querySelector('#event-type-settings-rename-label').hidden=!type;document.querySelector('#event-type-settings-rename').checked=true;document.querySelector('#event-type-settings-error').hidden=true;eventTypeImagePreview();document.querySelector('#event-type-settings-dialog').showModal();document.querySelector('#event-type-settings-name').focus();}catch(error){showToast(error.message);}}
document.querySelectorAll('[data-event-type-create]').forEach(button=>button.addEventListener('click',()=>openEventTypeEditor()));
document.querySelectorAll('[data-close-event-type]').forEach(button=>button.addEventListener('click',()=>document.querySelector('#event-type-settings-dialog').close()));
for(const id of ['advertising-event-types','settings-event-types'])document.getElementById(id).addEventListener('click',async event=>{const edit=event.target.closest('[data-event-type-edit]'),remove=event.target.closest('[data-event-type-delete]');if(edit)return openEventTypeEditor(edit.dataset.eventTypeEdit);if(remove){const type=remove.dataset.eventTypeDelete;if(!window.confirm(`Art „${type}“ und ihre Standardbild-Zuordnung löschen? Veranstaltungen, individuelle Bilder und Mediendateien bleiben erhalten.`))return;remove.disabled=true;try{const result=await apiRequest('/api/settings/event-types',{method:'DELETE',body:JSON.stringify({name:type})});rememberEventTypeCatalog(result.types||[],type,'');eventTypeDrafts=eventTypeDrafts.filter(n=>n!==type);showToast('Veranstaltungsart gelöscht.');}catch(error){showToast(error.message);remove.disabled=false;}}});
document.querySelector('#event-type-settings-image').addEventListener('click',async()=>{try{if(kioskyRuntime.platform==='standalone')await refreshMedia();openMediaLibrary(asset=>{eventTypeSelectedImage=asset;eventTypeImagePreview();},'image-only','Standardbild der Veranstaltungsart auswählen oder hochladen');}catch(error){showToast(error.message);}});
document.querySelector('#event-type-settings-image-remove').addEventListener('click',()=>{eventTypeSelectedImage=null;eventTypeImagePreview();});
document.querySelector('#event-type-settings-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{const next=document.querySelector('#event-type-settings-name').value.normalize('NFKC').replace(/\s+/gu,' ').trim(),result=await apiRequest('/api/settings/event-types',{method:editingEventType?'PUT':'POST',body:JSON.stringify({name:next,previousName:editingEventType,mediaId:eventTypeSelectedImage?.id||'',advertisingVisible:document.getElementById('event-type-settings-advertising').checked,calendarVisible:document.getElementById('event-type-settings-calendar').checked,renameExisting:document.querySelector('#event-type-settings-rename').checked})});rememberEventTypeCatalog(result.types||[],editingEventType||'',next);eventTypeDrafts=eventTypeDrafts.filter(n=>n!==editingEventType);document.querySelector('#event-type-settings-dialog').close();if(result.updatedEvents)await loadEvents();showToast(`Veranstaltungsart gespeichert${result.updatedEvents?' · '+result.updatedEvents+' Veranstaltungen umbenannt':''}.`);}catch(error){showAuthMessage('event-type-settings-error',error.message);}finally{button.disabled=false;}});
function advertisingPayload(){const eventTypes=[...document.querySelectorAll('#advertising-event-types input[data-advertising-event-type]:checked')].map(input=>input.value),eventTypeDefaultMedia={...(state.advertisingTypeDefaultMedia||{})};return{typeVisibilityExplicit:true,interstitialDurations:Object.fromEntries(['landscape','portrait'].map(orientation=>[orientation,[...document.querySelectorAll('#advertising-interstitial-'+orientation+' .advertising-interstitial-row')].filter(row=>row.querySelector('select').value).map(row=>{const value=row.querySelector('[data-interstitial-duration]').value;return value===''?null:Number(value);})])),interstitialIntervals:Object.fromEntries(['landscape','portrait'].map(orientation=>[orientation,[...document.querySelectorAll('#advertising-interstitial-'+orientation+' .advertising-interstitial-row')].filter(row=>row.querySelector('select').value).map(row=>Number(row.querySelector('input').value))])),interstitialSlideIds:Object.fromEntries(['landscape','portrait'].map(orientation=>[orientation,[...document.querySelectorAll('#advertising-interstitial-'+orientation+' select')].map(select=>select.value).filter(Boolean)])),enabled:document.querySelector('#advertising-enabled').checked,channelName:document.querySelector('#advertising-channel-name').value.trim(),maximumSlides:Number(document.querySelector('#advertising-maximum-slides').value),maximumEvents:Number(document.querySelector('#advertising-maximum-events').value),durationSeconds:Number(document.querySelector('#advertising-duration').value),templateId:state.advertising?.settings?.templateId||undefined,templateLandscapeId:document.querySelector('#advertising-template').value,templatePortraitId:document.querySelector('#advertising-template-portrait').value,showDate:document.querySelector('#advertising-show-date').checked,showTime:document.querySelector('#advertising-show-time').checked,showSeconds:document.querySelector('#advertising-show-seconds').checked,hour12:document.querySelector('#advertising-hour12').checked,eventTypes,eventTypeDefaultMedia,locationIds:[...document.querySelectorAll('#advertising-location-options input:checked')].map(input=>input.value)};}
document.querySelector('#advertising-event-types').addEventListener('change',event=>{if(event.target.matches('[data-advertising-event-type]'))renderAdvertisingTypeOptions(state.advertisingAvailableTypes,new Set([...document.querySelectorAll('#advertising-event-types input[data-advertising-event-type]:checked')].map(input=>input.value)));});
document.querySelector('#advertising-settings-form').addEventListener('submit',async event=>{event.preventDefault();try{await apiRequest('/api/settings/advertising',{method:'PUT',body:JSON.stringify(advertisingPayload())});await loadAdvertisingSettings();await loadContent();showToast('Werbung wurde gespeichert und synchronisiert.');}catch(error){showToast(error.message);}});
for(const [button,select] of [['advertising-edit-template','advertising-template'],['advertising-edit-template-portrait','advertising-template-portrait']])document.querySelector('#'+button).addEventListener('click',async()=>{try{await loadContent();const id=document.querySelector('#'+select).value;if(!id){showToast('Bitte Werbung zuerst aktivieren und speichern.');return;}editTemplate(id);}catch(error){showToast(error.message);}});
document.querySelector('#advertising-sync').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await apiRequest('/api/advertising/synchronize',{method:'POST',body:'{}'});await loadAdvertisingSettings();await loadContent();showToast('Werbeslides und Werbekanal wurden synchronisiert.');}catch(error){showToast(error.message);}finally{button.disabled=false;}});

document.querySelector('[data-action="export-crewbrain-config"]').addEventListener('click', async event => {
  if (!window.confirm('Die JSON-Datei enthält den CrewBrain-Zugang im Klartext. Konfiguration jetzt exportieren?')) return;
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Export wird erstellt …';
  try {
    const exported = await crewbrainApi('/api/integrations/crewbrain/configuration-export');
    const tenant = (() => { try { return new URL(exported.connection.baseUrl).hostname; } catch (error) { return 'crewbrain'; } })();
    const date = new Date().toISOString().slice(0, 10);
    const blobUrl = URL.createObjectURL(new Blob([`${JSON.stringify(exported, null, 2)}\n`], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `kiosky-crewbrain-${tenant}-${date}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(blobUrl);
    setConnectionMessage('CrewBrain-Konfiguration wurde als JSON exportiert', 'success');
    showToast('CrewBrain-Konfiguration wurde exportiert.');
  } catch (error) {
    setConnectionMessage(error.message, 'error');
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'JSON exportieren';
  }
});

document.querySelector('[data-action="import-crewbrain-config"]').addEventListener('click', () => {
  crewbrainConfigImportFile.value = '';
  crewbrainConfigImportFile.click();
});

crewbrainConfigImportFile.addEventListener('change', async event => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  if (file.size > 1_000_000) {
    showToast('Die JSON-Datei ist zu groß.');
    return;
  }
  if (!window.confirm('Der Import ersetzt die CrewBrain-Verbindung, alle Ausnahmen und sämtliche Feldzuordnungen. Fortfahren?')) return;
  const button = document.querySelector('[data-action="import-crewbrain-config"]');
  button.disabled = true;
  button.textContent = 'Import läuft …';
  try {
    let payload;
    try { payload = JSON.parse(await file.text()); }
    catch { throw new Error('Die ausgewählte Datei enthält kein gültiges JSON.'); }
    const imported = await crewbrainApi('/api/integrations/crewbrain/configuration-import', { method: 'POST', body: JSON.stringify(payload) });
    fillCrewBrainForm(imported.config, imported.mapping);
    state.crewbrainConfigLoaded = true;
    setConnectionMessage('CrewBrain-Konfiguration vollständig importiert', 'success');
    showToast('CrewBrain-Konfiguration wurde importiert.');
  } catch (error) {
    setConnectionMessage(error.message, 'error');
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'JSON importieren';
    event.currentTarget.value = '';
  }
});

// Focused portable content packages. No system settings are transferred here.
let pendingContentPackage = null;
let contentPackageBusy = false;
function contentPackageCounts(pkg) {
  const sections = pkg.sections || {};
  return [
    ['Slides', sections.slides?.records], ['Kanäle', sections.channels?.records],
    ['Vorlagen', sections.slides?.templates], ['Medien', sections.slides?.mediaAssets],
    ['Veranstaltungen', sections.events?.records], ['Standorte', sections.displays?.locations]
  ].filter(([, records]) => Array.isArray(records) && records.length).map(([label, records]) => `${records.length} ${label}`);
}
function showContentPackagePreview(pkg, filename) {
  if (pkg?.format !== 'kiosky-content-package' || pkg?.version !== 1 || !pkg.sections || typeof pkg.sections !== 'object') throw new Error('Bitte ein Kiosky-Inhaltspaket für Slides, Kanäle oder Vorlagen auswählen.');
  const counts = contentPackageCounts(pkg);
  if (!counts.length) throw new Error('Das Inhaltspaket enthält keine Inhalte.');
  pendingContentPackage = pkg;
  document.querySelector('#content-package-source').textContent = `${filename} · Quelle: ${String(pkg.source?.platform || 'Kiosky')} ${String(pkg.source?.version || '')}`;
  document.querySelector('#content-package-summary').innerHTML = counts.map(value => `<span>${escapeHtml(value)}</span>`).join('');
  document.querySelector('#content-package-notices').textContent = Array.isArray(pkg.notices) ? pkg.notices.join(' ') : '';
  document.querySelector('#content-package-message').textContent = '';
  document.querySelector('#content-package-dialog').showModal();
}
async function exportContentPackage(selection, button) {
  if (contentPackageBusy || state.currentUser?.role === 'viewer') return;
  contentPackageBusy = true;
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Export wird erstellt …'; }
  try {
    if (selection.channels?.includes(state.activeChannelId)) await flushChannelAutosave();
    if (slideDialog.open && !state.editingTemplateId) await flushSlideAutosave();
    const pkg = await apiRequest('/api/content-packages/export', { method: 'POST', body: JSON.stringify({ selection }) });
    downloadTransferJson(pkg, `kiosky-inhalte-${new Date().toISOString().slice(0, 10)}.json`, true);
    showToast(`Exportiert: ${contentPackageCounts(pkg).join(', ')}.${pkg.notices?.length ? ` ${pkg.notices.join(' ')}` : ''}`);
  } catch (error) { showToast(error.message); }
  finally { contentPackageBusy = false; if (button) { button.disabled = false; button.textContent = label; } }
}
document.querySelector('#slide-bulk-export').addEventListener('click', event => exportContentPackage({ slides: [...state.selectedSlides] }, event.currentTarget));
document.querySelector('#channel-export').addEventListener('click', event => {
  if (state.activeChannelId) exportContentPackage({ channels: [state.activeChannelId] }, event.currentTarget);
});
document.querySelector('#templates-export').addEventListener('click', event => exportContentPackage({ templates: state.templates.map(template => template.id) }, event.currentTarget));
document.querySelector('#slide-editor-export').addEventListener('click', async event => {
  const button = event.currentTarget;
  try {
    if (state.editingTemplateId) {
      const payload = slideEditorPayload();
      if (!payload) throw new Error('Bitte einen Namen für die Vorlage eingeben.');
      const current=state.templates.find(template=>template.id===state.editingTemplateId);
      if(current?.document?.menuTemplate)payload.document.menuTemplate=true;
      if(current?.document?.advertisingTemplate)payload.document.advertisingTemplate=true;
      await apiRequest(current?.document?.menuTemplate?`/api/menus/templates/${encodeURIComponent(state.editingTemplateId)}`:`/api/templates/${encodeURIComponent(state.editingTemplateId)}`, { method: 'PUT', body: JSON.stringify({ name: payload.name, orientation: payload.orientation, status: 'active', document: payload.document, description: current?.description || '' }) });
      await exportContentPackage({ templates: [state.editingTemplateId] }, button);
    } else {
      await flushSlideAutosave({ force: true, silent: true });
      const id = document.querySelector('#slide-edit-id').value;
      if (!id) throw new Error('Bitte die Slide zuerst benennen und speichern.');
      await exportContentPackage({ slides: [id] }, button);
    }
  } catch (error) { showToast(error.message); }
});
document.querySelectorAll('[data-import-content-package]').forEach(button => button.addEventListener('click', () => {
  if (contentPackageBusy || state.currentUser?.role === 'viewer') return;
  const input = document.querySelector('#content-package-file'); input.value = ''; input.click();
}));
document.querySelector('#content-package-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 250_000_000) throw new Error('Das Inhaltspaket ist größer als 250 MB. Bitte kleinere Pakete importieren.');
    const pkg = JSON.parse(await file.text());
    showContentPackagePreview(pkg, file.name);
  } catch (error) { pendingContentPackage = null; showToast(error.message); }
  finally { input.value = ''; }
});
document.querySelector('#content-package-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingContentPackage || contentPackageBusy) return;
  const button = event.currentTarget.querySelector('[type="submit"]');
  const cancel = document.querySelector('#content-package-cancel');
  contentPackageBusy = true; button.disabled = true; cancel.disabled = true; button.textContent = 'Import läuft …';
  document.querySelector('#content-package-message').textContent = '';
  try {
    await flushChannelAutosave();
    if (slideDialog.open && !state.editingTemplateId) await flushSlideAutosave();
    const result = await apiRequest('/api/content-packages/import', { method: 'POST', body: JSON.stringify(pendingContentPackage) });
    pendingContentPackage = null;
    document.querySelector('#content-package-dialog').close();
    await loadEvents();
    await loadContent();
    if (document.querySelector('#template-chooser-dialog').open) document.querySelector('#template-chooser-dialog').close();
    showToast(`Importiert: ${Object.entries(result.imported.counts || {}).filter(([key, value]) => ['slides','channels','templates','mediaAssets'].includes(key) && Number(value)>0).map(([key,value]) => `${value} ${{slides:'Slides',channels:'Kanäle',templates:'Vorlagen',mediaAssets:'Medien'}[key]}`).join(', ')}.`);
  } catch (error) { document.querySelector('#content-package-message').textContent = error.message; }
  finally { contentPackageBusy = false; button.disabled = false; cancel.disabled = false; button.textContent = 'Jetzt importieren'; }
});
document.querySelector('#content-package-dialog').addEventListener('cancel', event => { if (contentPackageBusy) event.preventDefault(); });
document.querySelector('#content-package-dialog').addEventListener('close', () => { pendingContentPackage = null; });

const contentTransferFile = document.querySelector('#content-transfer-import-file');
const contentTransferMessage = document.querySelector('#content-transfer-message');
const contentTransferExportDialog = document.querySelector('#content-transfer-export-dialog');
const contentTransferImportDialog = document.querySelector('#content-transfer-import-dialog');
let pendingContentTransfer = null;
let pendingSystemMigration=null,systemMigrationPreview=null,systemMigrationBusy=false;
const contentTransferSectionLabels = {
  settings: 'Einstellungen', events: 'Veranstaltungen', displays: 'Displays', slides: 'Slides',
  channels: 'Kanäle', schedules: 'Zeitplanung', operations: 'Presets & Warnhinweise',
  users: 'Benutzer', api: 'API-Schnittstellen', integrations: 'Weitere Schnittstellen'
};

function setContentTransferMessage(message, type = '') {
  contentTransferMessage.hidden = false;
  contentTransferMessage.textContent = message;
  contentTransferMessage.className = `connection-message${type ? ` is-${type}` : ''}`;
}

function downloadTransferJson(value, filename, compact = false) {
  const blobUrl = URL.createObjectURL(new Blob([`${JSON.stringify(value, null, compact ? 0 : 2)}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to acquire the Blob before releasing its memory.
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function contentTransferRecordCount(payload, section) {
  const data = payload.sections?.[section];
  if (!data || typeof data !== 'object') return section === 'settings' || section === 'integrations' ? 1 : 0;
  if (section === 'settings' || section === 'integrations') return Object.keys(data).length;
  return Object.values(data).reduce((sum, value) => sum + (Array.isArray(value) ? value.length : 0), 0);
}

document.querySelector('[data-action="export-content-transfer"]').addEventListener('click', () => {
  showAuthMessage('content-transfer-export-error', '');
  contentTransferExportDialog.showModal();
});

document.querySelectorAll('[data-transfer-selection]').forEach(button => button.addEventListener('click', () => {
  const checked = button.dataset.transferSelection === 'all';
  document.querySelectorAll('input[name="transfer-section"]').forEach(input => { input.checked = checked; });
}));

document.querySelector('#content-transfer-export-form').addEventListener('submit', async event => {
  event.preventDefault();
  if(document.querySelector('#transfer-mode').value==='migration'){await exportSystemMigration(event.currentTarget);return;}
  const sections = [...document.querySelectorAll('input[name="transfer-section"]:checked')].map(input => input.value);
  if (!sections.length) {
    showAuthMessage('content-transfer-export-error', 'Bitte wähle mindestens einen Bereich aus.');
    return;
  }
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  button.textContent = 'Export wird erstellt …';
  try {
    const exported = await apiRequest('/api/content-transfer/export', { method: 'POST', body: JSON.stringify({ sections }) });
    downloadTransferJson(exported, `kiosky-transfer-${new Date().toISOString().slice(0, 10)}.json`);
    const summary = exported.includedSections.map(section => `${contentTransferSectionLabels[section] || section}: ${contentTransferRecordCount(exported, section)}`).join(' · ');
    setContentTransferMessage(`Transferpaket erstellt. ${summary}`, 'success');
    contentTransferExportDialog.close();
    showToast('Transferpaket wurde exportiert.');
  } catch (error) {
    showAuthMessage('content-transfer-export-error', error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Transferpaket erstellen';
  }
});

document.querySelector('[data-action="import-content-transfer"]').addEventListener('click', () => {
  contentTransferFile.value = '';
  contentTransferFile.click();
});

contentTransferFile.addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 250_000_000) {
    setContentTransferMessage('Das Transferpaket ist größer als 250 MB und kann nicht importiert werden.', 'error');
    input.value = '';
    return;
  }
  try {
    if(/\"format\"\s*:\s*\"kiosky-system-migration\"/.test(await file.slice(0,2048).text())){openSystemMigration(file);return;}
    try { pendingContentTransfer = JSON.parse(await file.text()); }
    catch { throw new Error('Die ausgewählte Datei enthält kein gültiges JSON.'); }
    if (pendingContentTransfer?.format === 'kiosky-content-package') {
      showContentPackagePreview(pendingContentTransfer, file.name); pendingContentTransfer = null; return;
    }
    const portable = pendingContentTransfer?.format === 'kiosky-system-transfer' && pendingContentTransfer?.version === 2;
    const sections = portable ? pendingContentTransfer.includedSections || Object.keys(pendingContentTransfer.sections || {}) : ['slides', 'channels', 'displays'];
    if (!portable && pendingContentTransfer?.format !== 'kiosky-content-transfer') throw new Error('Die Datei ist kein unterstütztes Kiosky-Transferpaket.');
    document.querySelector('#content-transfer-import-source').textContent = portable
      ? `Quelle: ${pendingContentTransfer.source?.platform || 'Kiosky'} ${pendingContentTransfer.source?.version || ''} · Exportiert ${new Date(pendingContentTransfer.exportedAt).toLocaleString('de-DE')}`
      : 'Älteres Kiosky-Transferpaket mit Slides, Kanälen und Displays.';
    document.querySelector('#content-transfer-import-summary').innerHTML = sections.map(section => {
      const count = portable ? contentTransferRecordCount(pendingContentTransfer, section) : (pendingContentTransfer[section] || []).length;
      return `<span>${escapeHtml(contentTransferSectionLabels[section] || section)} · ${count}</span>`;
    }).join('');
    contentTransferImportDialog.showModal();
  } catch (error) {
    pendingContentTransfer = null;
    setContentTransferMessage(error.message, 'error');
    showToast(error.message);
  } finally {
    input.value = '';
  }
});

document.querySelector('#content-transfer-import-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingContentTransfer) return;
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  button.textContent = 'Import läuft …';
  try {
    const result = await apiRequest('/api/content-transfer/import', { method: 'POST', body: JSON.stringify(pendingContentTransfer) });
    const imported = result.imported;
    await loadEvents();
    await loadContent(null);
    await loadDisplays();
    await Promise.allSettled([loadScheduling(), loadOperations(), loadFeatureSettings(), loadUsers(), loadApiUsers(), loadDashboard()]);
    const counts = imported.counts || { slides: imported.slides, channels: imported.channels, displays: imported.displays };
    const summary = Object.entries(counts).filter(([, count]) => Number(count) > 0).map(([name, count]) => `${count} ${contentTransferSectionLabels[name] || name}`).join(', ') || 'Keine neuen Datensätze';
    const notices = imported.notices || [];
    if (imported.renamedDisplaySlugs?.length) notices.push(`${imported.renamedDisplaySlugs.length} URL-Kennungen wurden angepasst`);
    if (imported.regeneratedPlayerKeys) notices.push(`${imported.regeneratedPlayerKeys} Player-Schlüssel wurden neu erzeugt`);
    if (imported.apiCredentials?.length) downloadTransferJson({
      generatedAt: new Date().toISOString(),
      warning: 'Diese Schlüssel werden nur einmal angezeigt. Sicher speichern und diese Datei anschließend löschen.',
      apiCredentials: imported.apiCredentials
    }, `kiosky-neue-api-schluessel-${new Date().toISOString().slice(0, 10)}.json`);
    setContentTransferMessage(`${summary} importiert.${notices.length ? ` ${notices.join(' ')}` : ''}`, 'success');
    contentTransferImportDialog.close();
    pendingContentTransfer = null;
    showToast('Transferpaket wurde importiert.');
  } catch (error) {
    setContentTransferMessage(error.message, 'error');
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Jetzt importieren';
  }
});

const systemMigrationDialog=document.querySelector('#system-migration-dialog');
const migrationExportPassword=document.querySelector('#migration-export-password');
document.querySelector('#transfer-mode').addEventListener('change',event=>{
  const full=event.target.value==='migration';document.querySelector('#migration-export-options').hidden=!full;document.querySelector('#transfer-merge-options').hidden=full;document.querySelectorAll('#migration-export-options input').forEach(input=>{input.disabled=!full;});
});
function downloadMigrationBlob(blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`kiosky-systemumzug-${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function exportSystemMigration(form){
  const pass=migrationExportPassword.value,button=form.querySelector('[type="submit"]');
  if(new TextEncoder().encode(pass).length<12||new TextEncoder().encode(pass).length>256||pass!==document.querySelector('#migration-export-password-repeat').value){showAuthMessage('content-transfer-export-error','Bitte ein Paketpasswort mit 12 bis 256 UTF-8-Bytes zweimal gleich eingeben.');return;}
  button.disabled=true;button.textContent='Systemumzug wird erstellt …';
  try{const blob=await apiRequest('/api/content-transfer/migration/export',{method:'POST',responseType:'blob',body:JSON.stringify({password:pass,includeCredentials:document.querySelector('#migration-export-credentials').checked})});downloadMigrationBlob(blob);setContentTransferMessage('Verschlüsseltes Umzugspaket erstellt. Passwort getrennt davon aufbewahren.','success');contentTransferExportDialog.close();}
  catch(error){showAuthMessage('content-transfer-export-error',error.message);}finally{button.disabled=false;button.textContent='Transferpaket erstellen';migrationExportPassword.value='';document.querySelector('#migration-export-password-repeat').value='';}
}
contentTransferExportDialog.addEventListener('close',()=>{migrationExportPassword.value='';document.querySelector('#migration-export-password-repeat').value='';});
function resetSystemMigrationPreview(){systemMigrationPreview=null;document.querySelector('#system-migration-review').hidden=true;document.querySelector('#system-migration-import').disabled=true;document.querySelector('#system-migration-confirmation').value='';document.querySelector('#system-migration-replace').checked=false;document.querySelectorAll('#system-migration-review input,#system-migration-review select').forEach(control=>{control.disabled=true;});}
function openSystemMigration(file){pendingContentTransfer=null;pendingSystemMigration=file;resetSystemMigrationPreview();document.querySelector('#system-migration-password').value='';document.querySelector('#system-migration-error').textContent='';document.querySelector('#system-migration-file').textContent=file.name;systemMigrationDialog.showModal();}
function migrationRequest(options={}){return new Blob(['{"password":',JSON.stringify(document.querySelector('#system-migration-password').value),',"package":',pendingSystemMigration,',"options":',JSON.stringify(options),'}'],{type:'application/json'});}
function setSystemMigrationBusy(busy){systemMigrationBusy=busy;systemMigrationDialog.querySelectorAll('button,input,select').forEach(control=>{control.disabled=busy;});document.querySelector('#system-migration-import').disabled=busy||!systemMigrationPreview;if(!systemMigrationPreview)document.querySelectorAll('#system-migration-review input,#system-migration-review select').forEach(control=>{control.disabled=true;});}
document.querySelector('#system-migration-password').addEventListener('input',resetSystemMigrationPreview);
document.querySelector('#system-migration-preview').addEventListener('click',async()=>{
  if(!pendingSystemMigration||systemMigrationBusy)return;resetSystemMigrationPreview();setSystemMigrationBusy(true);document.querySelector('#system-migration-error').textContent='';
  try{const {preview}=await apiRequest('/api/content-transfer/migration/preview',{method:'POST',body:migrationRequest()});systemMigrationPreview=preview;
    document.querySelector('#system-migration-source').textContent=`Quelle: ${preview.source.platform} ${preview.source.version} · ${preview.alreadyImported?'Dieses Paket wurde bereits übernommen.':'Vorschau; noch keine Umzugsdaten geschrieben.'}`;
    document.querySelector('#system-migration-counts').textContent=Object.entries(preview.counts).map(([key,count])=>`${key}: ${count}`).join(' · ');
    document.querySelector('#system-migration-notices').textContent=preview.notices.join(' ');
    const users=document.querySelector('#system-migration-users');users.replaceChildren();
    for(const source of preview.users){const label=document.createElement('label');label.textContent=source.displayName||source.username||source.id;const select=document.createElement('select');select.dataset.migrationUser=source.id;select.add(new Option('Nicht zuordnen / als gesperrtes Profil übernehmen',''));for(const target of preview.targetUsers)select.add(new Option(`${target.displayName||target.name||target.username||target.id} (${target.role})`,target.id));label.append(select);users.append(label);}
    document.querySelector('#system-migration-review').hidden=false;
  }catch(error){document.querySelector('#system-migration-error').textContent=error.message;}finally{setSystemMigrationBusy(false);}
});
document.querySelector('#system-migration-form').addEventListener('submit',async event=>{
  event.preventDefault();if(!pendingSystemMigration||!systemMigrationPreview||systemMigrationBusy)return;
  const confirmation=document.querySelector('#system-migration-confirmation').value;
  if(confirmation!=='KIOSKY UMZIEHEN'||!document.querySelector('#system-migration-replace').checked){document.querySelector('#system-migration-error').textContent='Bitte das Ersetzen bestätigen und KIOSKY UMZIEHEN eingeben.';return;}
  const userMap=Object.fromEntries([...systemMigrationDialog.querySelectorAll('[data-migration-user]')].filter(input=>input.value).map(input=>[input.dataset.migrationUser,input.value]));
  const options={confirmation,replaceExisting:true,userMap,targetDigest:systemMigrationPreview.targetDigest,sourceDigest:systemMigrationPreview.sourceDigest};setSystemMigrationBusy(true);
  try{await apiRequest('/api/content-transfer/migration/import',{method:'POST',body:migrationRequest(options)});systemMigrationDialog.close();setContentTransferMessage('Systemumzug abgeschlossen. Ansicht wird neu geladen.','success');window.location.reload();}
  catch(error){document.querySelector('#system-migration-error').textContent=error.message;if(error.status===409)resetSystemMigrationPreview();}finally{setSystemMigrationBusy(false);}
});
systemMigrationDialog.addEventListener('cancel',event=>{if(systemMigrationBusy)event.preventDefault();});
systemMigrationDialog.addEventListener('close',()=>{pendingSystemMigration=null;systemMigrationPreview=null;document.querySelector('#system-migration-password').value='';});

document.querySelector('[data-action="test-crewbrain"]').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Verbindung wird geprüft …';
  try {
    if (!await saveCrewBrainConfiguration(true)) return;
    const result = await crewbrainApi('/api/integrations/crewbrain/test', { method: 'POST' });
    setConnectionBadge('Verbunden', 'green');
    document.querySelector('#crewbrain-version-label').textContent = result.apiVersion || 'API v2';
    document.querySelector('#crewbrain-last-sync').textContent = `Verbindung geprüft ${new Date(result.checkedAt).toLocaleString('de-DE')}`;
    crewbrainPreviewButton.disabled = false;
    setConnectionMessage('Identität, Rechte und Veranstaltungszugriff erfolgreich geprüft', 'success');
    showToast('CrewBrain-Verbindung ist vollständig einsatzbereit.');
  } catch (error) {
    setConnectionBadge('Prüfung fehlgeschlagen', 'coral');
    setConnectionMessage(error.message, 'error');
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Verbindung testen';
  }
});

function crewbrainTimestamp(date, endOfDay = false) {
  return date ? `${date.replaceAll('-', '')}T${endOfDay ? '235959' : '000000'}Z` : undefined;
}

function renderCrewBrainPreview(result) {
  const rows = result.data || [];
  state.crewbrainPreview = rows;
  state.crewbrainPreviewTotal = Number(result.totalItems ?? rows.length);
  state.crewbrainPreviewExcluded = Number(result.excludedCount || 0);
  document.querySelector('#crewbrain-preview-empty').hidden = true;
  document.querySelector('#crewbrain-preview-results').hidden = false;
  const start = state.crewbrainPreviewPageSize === 'all' || !rows.length ? (rows.length ? 1 : 0) : ((state.crewbrainPreviewPage - 1) * Number(state.crewbrainPreviewPageSize)) + 1;
  const end = !rows.length ? 0 : state.crewbrainPreviewPageSize === 'all' ? rows.length : Math.min(start + rows.length - 1, state.crewbrainPreviewTotal);
  document.querySelector('#crewbrain-preview-count').textContent = `${start}–${end} von ${state.crewbrainPreviewTotal} Treffern`;
  const excludedLabel = state.crewbrainPreviewExcluded ? ` · ${state.crewbrainPreviewExcluded} auf dieser Seite durch Titelliste ausgeschlossen` : '';
  document.querySelector('#crewbrain-preview-total').textContent = excludedLabel.replace(/^ · /, '');
  document.querySelector('#crewbrain-preview-table').innerHTML = `<div class="preview-table-row is-head"><span>Auswahl</span><span>Veranstaltung</span><span>Datum</span><span>Spielort</span><span>Status</span></div>${rows.map(item => {
    const event = item.event || {};
    const date = event.date && /^\d{8}$/.test(event.date) ? `${event.date.slice(6, 8)}.${event.date.slice(4, 6)}.${event.date.slice(0, 4)}` : event.date || '–';
    const id = String(item.crewbrain?.id || '');
    return `<div class="preview-table-row"><span><input class="preview-event-checkbox" type="checkbox" value="${escapeHtml(id)}" ${state.crewbrainPreviewSelection.has(id) ? 'checked' : ''} aria-label="${escapeHtml(event.title || 'Veranstaltung')} auswählen"></span><span><strong>${escapeHtml(event.title || 'Ohne Titel')}</strong><small>${escapeHtml(item.crewbrain?.number || item.crewbrain?.type || '')}</small></span><span>${escapeHtml(date)}</span><span>${escapeHtml(event.venue || '–')}</span><span><i class="tag blue">Bereit zum Import</i></span></div>`;
  }).join('') || '<div class="preview-table-row"><span>Keine passenden Veranstaltungen gefunden.</span></div>'}`;
  renderCrewBrainPagination();
  updateCrewBrainPreviewSelection();
}

function setCrewBrainPreviewMessage(message = '', type = '') {
  crewbrainPreviewMessage.hidden = !message;
  crewbrainPreviewMessage.textContent = message;
  crewbrainPreviewMessage.className = `preview-message${type ? ` is-${type}` : ''}`;
}

function previewPageButtons(pageCount) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const candidates = new Set([1, pageCount, state.crewbrainPreviewPage - 1, state.crewbrainPreviewPage, state.crewbrainPreviewPage + 1]);
  return [...candidates].filter(page => page > 0 && page <= pageCount).sort((left, right) => left - right);
}

function renderCrewBrainPagination() {
  const pageCount = state.crewbrainPreviewPageSize === 'all' ? 1 : Math.max(1, Math.ceil(state.crewbrainPreviewTotal / Number(state.crewbrainPreviewPageSize)));
  const pages = previewPageButtons(pageCount);
  const pageMarkup = pages.map((page, index) => `${index && page - pages[index - 1] > 1 ? '<span class="pagination-gap">…</span>' : ''}<button type="button" class="${page === state.crewbrainPreviewPage ? 'is-active' : ''}" data-preview-page="${page}" ${page === state.crewbrainPreviewPage ? 'aria-current="page"' : ''}>${page}</button>`).join('');
  const markup = `<div class="pagination-pages"><button type="button" data-preview-page="${state.crewbrainPreviewPage - 1}" ${state.crewbrainPreviewPage <= 1 ? 'disabled' : ''} aria-label="Vorherige Seite">←</button>${pageMarkup}<button type="button" data-preview-page="${state.crewbrainPreviewPage + 1}" ${state.crewbrainPreviewPage >= pageCount ? 'disabled' : ''} aria-label="Nächste Seite">→</button></div><label>Elemente pro Seite <select class="crewbrain-preview-page-size"><option value="10">10</option><option value="25">25</option><option value="100">100</option><option value="all">Alle</option></select></label>`;
  document.querySelectorAll('[data-preview-pagination]').forEach(container => {
    container.innerHTML = markup;
    container.querySelector('.crewbrain-preview-page-size').value = state.crewbrainPreviewPageSize;
  });
}

function updateCrewBrainPreviewSelection() {
  const inputs = [...document.querySelectorAll('.preview-event-checkbox')];
  const selectedOnPage = inputs.filter(input => input.checked).length;
  const selectPage = document.querySelector('#crewbrain-preview-select-page');
  selectPage.checked = inputs.length > 0 && selectedOnPage === inputs.length;
  selectPage.indeterminate = selectedOnPage > 0 && selectedOnPage < inputs.length;
  document.querySelector('#crewbrain-import-selected').disabled = state.crewbrainPreviewSelection.size === 0;
  const count = state.crewbrainPreviewSelection.size;
  document.querySelector('#crewbrain-preview-selection-count').textContent = `${count} ${count === 1 ? 'Element' : 'Elemente'} ausgewählt`;
}

function crewbrainPreviewPayload(limit, offset) {
  return {
    from: crewbrainTimestamp(document.querySelector('#crewbrain-preview-from').value),
    until: crewbrainTimestamp(document.querySelector('#crewbrain-preview-until').value, true),
    search: document.querySelector('#crewbrain-preview-search').value.trim() || undefined,
    status: document.querySelector('#crewbrain-preview-status').value || undefined,
    limit,
    offset
  };
}

async function loadCrewBrainPreviewPage(page = 1) {
  const requestId = ++crewbrainPreviewRequestId;
  const requestedPageSize = state.crewbrainPreviewPageSize;
  const button = crewbrainPreviewButton;
  button.disabled = true;
  button.textContent = 'Lädt …';
  document.querySelector('#crewbrain-preview-results').classList.add('is-loading');
  document.querySelectorAll('.crewbrain-preview-page-size').forEach(select => { select.disabled = true; });
  setCrewBrainPreviewMessage('CrewBrain-Veranstaltungen werden geladen …');
  try {
    state.crewbrainPreviewPage = page;
    let result;
    if (requestedPageSize === 'all') {
      const data = [];
      let offset = 0;
      let totalItems = 0;
      let excludedCount = 0;
      do {
        const chunk = await crewbrainApi('/api/integrations/crewbrain/import-preview', { method: 'POST', body: JSON.stringify(crewbrainPreviewPayload(100, offset)) });
        data.push(...(chunk.data || []));
        totalItems = Number(chunk.totalItems || 0);
        excludedCount += Number(chunk.excludedCount || 0);
        offset += Math.max(Number(chunk.limit || 100), 1);
      } while (offset < totalItems);
      result = { data, totalItems, excludedCount };
    } else {
      const size = Number(requestedPageSize);
      result = await crewbrainApi('/api/integrations/crewbrain/import-preview', { method: 'POST', body: JSON.stringify(crewbrainPreviewPayload(size, (page - 1) * size)) });
      result.data = (result.data || []).slice(0, size);
    }
    if (requestId !== crewbrainPreviewRequestId || requestedPageSize !== state.crewbrainPreviewPageSize) return false;
    renderCrewBrainPreview(result);
    setCrewBrainPreviewMessage('Importvorschau erfolgreich geladen.', 'success');
    return true;
  } catch (error) {
    if (requestId !== crewbrainPreviewRequestId) return false;
    setConnectionMessage(error.message, 'error');
    setCrewBrainPreviewMessage(error.message, 'error');
    showToast(error.message);
    return false;
  } finally {
    if (requestId === crewbrainPreviewRequestId) {
      button.disabled = false;
      button.textContent = 'Vorschau laden';
      document.querySelector('#crewbrain-preview-results').classList.remove('is-loading');
      document.querySelectorAll('.crewbrain-preview-page-size').forEach(select => { select.disabled = false; });
    }
  }
}

document.querySelector('#crewbrain-preview-form').addEventListener('submit', async event => {
  event.preventDefault();
  state.crewbrainPreviewSelection.clear();
  if (await loadCrewBrainPreviewPage(1)) showToast('Importvorschau wurde aktualisiert.');
});

document.querySelector('#crewbrain-preview-select-page').addEventListener('change', event => {
  document.querySelectorAll('.preview-event-checkbox').forEach(input => {
    input.checked = event.currentTarget.checked;
    if (input.checked) state.crewbrainPreviewSelection.add(input.value);
    else state.crewbrainPreviewSelection.delete(input.value);
  });
  updateCrewBrainPreviewSelection();
});
document.querySelector('#crewbrain-preview-table').addEventListener('change', event => {
  if (!event.target.classList.contains('preview-event-checkbox')) return;
  if (event.target.checked) state.crewbrainPreviewSelection.add(event.target.value);
  else state.crewbrainPreviewSelection.delete(event.target.value);
  updateCrewBrainPreviewSelection();
});
document.querySelector('#crewbrain-preview-results').addEventListener('click', async event => {
  const button = event.target.closest('[data-preview-page]');
  if (!button || button.disabled) return;
  await loadCrewBrainPreviewPage(Number(button.dataset.previewPage));
});
document.querySelector('#crewbrain-preview-results').addEventListener('change', async event => {
  if (!event.target.classList.contains('crewbrain-preview-page-size')) return;
  state.crewbrainPreviewPageSize = event.target.value;
  document.querySelectorAll('.crewbrain-preview-page-size').forEach(select => { select.value = state.crewbrainPreviewPageSize; });
  await loadCrewBrainPreviewPage(1);
});
document.querySelector('#crewbrain-preview-select-all').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Alle werden ausgewählt …';
  const requestId = ++crewbrainPreviewRequestId;
  const selection = new Set(state.crewbrainPreviewSelection);
  document.querySelector('#crewbrain-preview-results').classList.add('is-loading');
  try {
    let offset = 0;
    let totalItems = 0;
    do {
      const chunk = await crewbrainApi('/api/integrations/crewbrain/import-preview', { method: 'POST', body: JSON.stringify(crewbrainPreviewPayload(100, offset)) });
      (chunk.data || []).forEach(item => {
        const id = String(item.crewbrain?.id || '');
        if (id) selection.add(id);
      });
      totalItems = Number(chunk.totalItems || 0);
      offset += Math.max(Number(chunk.limit || 100), 1);
    } while (offset < totalItems);
    if (requestId === crewbrainPreviewRequestId) {
      state.crewbrainPreviewSelection = selection;
      document.querySelectorAll('.preview-event-checkbox').forEach(input => { input.checked = state.crewbrainPreviewSelection.has(input.value); });
      updateCrewBrainPreviewSelection();
      showToast(`${state.crewbrainPreviewSelection.size} Elemente wurden ausgewählt.`);
    }
  } catch (error) {
    if (requestId === crewbrainPreviewRequestId) {
      setCrewBrainPreviewMessage(error.message, 'error');
      showToast(error.message);
    }
  } finally {
    button.disabled = false;
    button.textContent = 'Alle Elemente auswählen';
    if (requestId === crewbrainPreviewRequestId) {
      document.querySelector('#crewbrain-preview-results').classList.remove('is-loading');
    }
  }
});
document.querySelector('#crewbrain-import-selected').addEventListener('click', async event => {
  const ids = [...state.crewbrainPreviewSelection];
  if (!ids.length) { showToast('Bitte mindestens eine Veranstaltung auswählen.'); return; }
  const button = event.currentTarget; button.disabled = true; button.textContent = 'Importiert …';
  try {
    const summary = { created: 0, updated: 0, unchanged: 0, excluded: 0, errors: 0 };
    for (let index = 0; index < ids.length; index += 100) {
      button.textContent = `Importiert ${Math.min(index + 100, ids.length)} / ${ids.length} …`;
      const result = await crewbrainApi('/api/integrations/crewbrain/import', { method: 'POST', body: JSON.stringify({ ids: ids.slice(index, index + 100) }) });
      Object.keys(summary).forEach(key => { summary[key] += Number(result.summary?.[key] || 0); });
    }
    setCrewBrainPreviewMessage(`${summary.created || 0} neu importiert, ${summary.updated || 0} aktualisiert, ${summary.unchanged || 0} unverändert${summary.errors ? `, ${summary.errors} Fehler` : ''}.`, summary.errors ? 'error' : 'success');
    await loadEvents();
    setView('events');
    showToast('Ausgewählte CrewBrain-Veranstaltungen wurden in Kiosky übernommen.');
  } catch (error) { setCrewBrainPreviewMessage(error.message, 'error'); showToast(error.message); }
  finally { button.disabled = false; button.textContent = 'Ausgewählte importieren'; }
});

// External API users
const externalApiBase = new URL(kioskyRuntime.externalApiBaseUrl || apiUrl('/api/v1'), window.location.href).toString();
document.querySelector('#external-api-base-url').value = externalApiBase;
document.querySelectorAll('a[href="/docs/external-api.md"],a[href="/docs/openapi.yaml"]').forEach(link => { link.href = assetUrl(link.getAttribute('href')); });
function renderApiUsers() {
  const active = state.apiUsers.filter(user => user.status === 'active');
  document.querySelector('#api-user-count').textContent = `${active.length} aktiv · ${state.apiUsers.length} insgesamt`;
  document.querySelector('#api-user-list').innerHTML = state.apiUsers.length ? state.apiUsers.map(user => `
    <article class="api-user-row ${user.status === 'revoked' ? 'is-revoked' : ''}">
      <span class="api-user-icon">⌁</span>
      <span class="api-user-identity"><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.description || 'Keine Beschreibung')}</small><code>${escapeHtml(user.tokenPrefix)}</code></span>
      <span class="api-user-usage"><small>Zuletzt verwendet</small><strong>${escapeHtml(formatUserDate(user.lastUsedAt))}</strong></span>
      <span class="tag ${user.status === 'active' ? 'green' : 'muted'}">${user.status === 'active' ? 'Aktiv' : 'Widerrufen'}</span>
      ${user.status === 'active' ? `<button class="api-revoke-button" type="button" data-revoke-api-user="${escapeHtml(user.id)}">Widerrufen</button>` : ''}
    </article>`).join('') : '<div class="user-table-empty">Noch keine API-Benutzer angelegt.</div>';
}

async function loadApiUsers() {
  if (state.currentUser?.role !== 'admin'||!licenseAllows('api')) return;
  try {
    const result = await apiRequest('/api/api-users');
    state.apiUsers = result.data || [];
    renderApiUsers();
  } catch (error) { showToast(error.message); }
}

document.querySelector('#api-user-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await apiRequest('/api/api-users', { method: 'POST', body: JSON.stringify({ name: document.querySelector('#api-user-name').value, description: document.querySelector('#api-user-description').value }) });
    form.reset();
    document.querySelector('#api-secret-token').value = result.token;
    document.querySelector('#api-secret-result').hidden = false;
    await loadApiUsers();
    showToast(`API-Benutzer „${result.apiUser.name}“ wurde angelegt.`);
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
});

document.querySelector('#api-user-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-revoke-api-user]');
  if (!button) return;
  const apiUser = state.apiUsers.find(user => user.id === button.dataset.revokeApiUser);
  if (!apiUser || !window.confirm(`API-Zugang „${apiUser.name}“ wirklich widerrufen?`)) return;
  button.disabled = true;
  try {
    await apiRequest(`/api/api-users/${encodeURIComponent(apiUser.id)}`, { method: 'DELETE' });
    await loadApiUsers();
    showToast('API-Zugang wurde sofort widerrufen.');
  } catch (error) { button.disabled = false; showToast(error.message); }
});

document.querySelector('#copy-api-secret').addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.querySelector('#api-secret-token').value);
  showToast('API-Schlüssel wurde kopiert.');
});

// User administration
function formatUserDate(value) {
  return value ? new Date(value).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'Noch nie';
}

function renderUsers() {
  const activeUsers = state.users.filter(user => user.status === 'active');
  const administrators = activeUsers.filter(user => user.role === 'admin');
  const latestLogin = [...state.users].filter(user => user.lastLoginAt).sort((a, b) => String(b.lastLoginAt).localeCompare(String(a.lastLoginAt)))[0];
  document.querySelector('#active-user-count').textContent = String(activeUsers.length);
  document.querySelector('#admin-user-count').textContent = String(administrators.length);
  document.querySelector('#last-user-login').textContent = latestLogin ? formatUserDate(latestLogin.lastLoginAt) : '–';
  const accounts = state.users.map(user => `<div class="user-table-row"><span class="user-identity"><i class="avatar">${escapeHtml(initials(user.displayName))}</i><span><strong>${escapeHtml(user.displayName)}</strong><small>@${escapeHtml(user.username)}${user.email ? ` · ${escapeHtml(user.email)}` : ''}</small></span></span><span><i class="role-badge ${escapeHtml(user.role)}">${escapeHtml(roleLabels[user.role])}</i></span><span>${escapeHtml(formatUserDate(user.lastLoginAt))}</span><span><i class="tag ${user.status === 'active' ? 'green' : 'muted'}">${user.status === 'active' ? 'Aktiv' : 'Deaktiviert'}</i>${user.mustChangePassword && !state.zugangswerkEnabled ? '<small>Passwortwechsel offen</small>' : ''}</span><span class="user-actions"><button type="button" data-edit-user="${escapeHtml(user.id)}">Bearbeiten</button>${user.id === state.currentUser.id ? '' : `<button type="button" data-toggle-user="${escapeHtml(user.id)}">${user.status === 'active' ? 'Deaktivieren' : 'Aktivieren'}</button><button type="button" data-delete-user="${escapeHtml(user.id)}">Löschen</button>${state.zugangswerkEnabled ? '' : `<button type="button" data-reset-user="${escapeHtml(user.id)}">Passwort</button>`}`}</span></div>`).join('');
  const invitations = (state.zugangswerkEnabled ? [] : state.userInvitations).map(invitation => `<div class="user-table-row invitation-row"><span class="user-identity"><i class="avatar">✉</i><span><strong>${escapeHtml(invitation.email)}</strong><small>Einladung bis ${escapeHtml(formatUserDate(invitation.expiresAt))}</small></span></span><span><i class="role-badge ${escapeHtml(invitation.role)}">${escapeHtml(roleLabels[invitation.role])}</i></span><span>–</span><span><i class="tag ${invitation.status === 'active' ? 'blue' : 'muted'}">${invitation.status === 'active' ? 'Einladung offen' : 'Deaktiviert'}</i></span><span class="user-actions"><button type="button" data-toggle-invitation="${escapeHtml(invitation.id)}">${invitation.status === 'active' ? 'Deaktivieren' : 'Aktivieren'}</button><button type="button" data-delete-invitation="${escapeHtml(invitation.id)}">Löschen</button></span></div>`).join('');
  document.querySelector('#user-table').innerHTML = `<div class="user-table-row is-head"><span>Benutzer</span><span>Rolle</span><span>Letzte Anmeldung</span><span>Status</span><span></span></div>${accounts}${invitations || ''}` || '<div class="user-table-empty">Noch keine Benutzer vorhanden.</div>';
  renderUserLocationMatrix();
}

function renderUserLocationMatrix(){
  const matrix=document.querySelector('#user-location-matrix');if(!matrix)return;
  if(!state.locations.length){matrix.innerHTML='<p class="user-table-empty">Lege zuerst im Display-Modul mindestens einen Standort an.</p>';return;}
  const columnStyle=`--location-columns:${state.locations.length+1}`;
  matrix.innerHTML=`<div class="user-location-matrix-row is-head" style="${columnStyle}"><strong>Benutzer</strong><span>Alle</span>${state.locations.map(location=>`<span title="${escapeHtml(location.name)}">${escapeHtml(location.name)}</span>`).join('')}</div>${state.users.map(user=>`<div class="user-location-matrix-row" style="${columnStyle}" data-user-location-row="${escapeHtml(user.id)}"><strong>${escapeHtml(user.displayName)}<small>${escapeHtml(roleLabels[user.role])}</small></strong><label title="Alle aktuellen und künftigen Standorte"><input type="checkbox" data-user-location-all ${user.allLocations?'checked':''}><span>Alle</span></label>${state.locations.map(location=>`<label title="${escapeHtml(location.name)}"><input type="checkbox" value="${escapeHtml(location.id)}" data-user-location-id ${user.allLocations||user.locationIds?.includes(location.id)?'checked':''} ${user.allLocations?'disabled':''}><span>${escapeHtml(location.name)}</span></label>`).join('')}</div>`).join('')}`;
}

async function loadUsers() {
  if (state.currentUser?.role !== 'admin') return;
  try {
    const [result, invitationResult, locationResult] = await Promise.all([apiRequest('/api/users'), apiRequest('/api/users/invitations'), licensedRead('/api/locations')]);
    state.users = result.data;
    state.userInvitations = invitationResult.data || [];
    state.locations=locationResult.data||[];
    renderUsers();
  } catch (error) { showToast(error.message); }
}

document.querySelector('#user-location-matrix').addEventListener('change',event=>{
  const row=event.target.closest('[data-user-location-row]');if(!row)return;
  if(event.target.matches('[data-user-location-all]')){
    row.querySelectorAll('[data-user-location-id]').forEach(input=>{input.disabled=event.target.checked;if(event.target.checked)input.checked=true;});
  }
});
document.querySelector('#save-user-location-matrix').addEventListener('click',async event=>{
  const button=event.currentTarget;button.disabled=true;
  try{
    await Promise.all([...document.querySelectorAll('[data-user-location-row]')].map(row=>{const allLocations=row.querySelector('[data-user-location-all]').checked,locationIds=[...row.querySelectorAll('[data-user-location-id]:checked')].map(input=>input.value);return apiRequest(`/api/users/${encodeURIComponent(row.dataset.userLocationRow)}/locations`,{method:'PUT',body:JSON.stringify({allLocations,locationIds})});}));
    await loadUsers();showToast('Die Standortzugriffe wurden gespeichert.');
  }catch(error){showToast(error.message);}finally{button.disabled=false;}
});

function openUserDialog(user = null) {
  document.querySelector('#user-form').reset();
  document.querySelector('#user-form-message').textContent = '';
  document.querySelector('#user-id').value = user?.id || '';
  document.querySelector('#user-dialog-title').textContent = user ? 'Benutzer bearbeiten' : 'Benutzer anlegen';
  document.querySelector('#user-name').value = user?.displayName || '';
  document.querySelector('#user-username').value = user?.username || '';
  document.querySelector('#user-email').value = user?.email || '';
  document.querySelector('#user-role').value = user?.role || 'editor';
  document.querySelector('#user-status').value = user?.status || 'active';
  document.querySelector('#user-status-field').hidden = !user;
  document.querySelector('#user-password-field').hidden = Boolean(user) || Boolean(state.zugangswerkEnabled);
  document.querySelector('#user-password').required = !user && !state.zugangswerkEnabled;
  document.querySelector('#user-dialog').showModal();
}

document.querySelector('[data-action="new-user"]').addEventListener('click', () => openUserDialog());
document.querySelector('#user-table').addEventListener('click', async event => {
  const editButton = event.target.closest('[data-edit-user]');
  if (editButton) openUserDialog(state.users.find(user => user.id === editButton.dataset.editUser));
  const resetButton = event.target.closest('[data-reset-user]');
  if (resetButton) {
    document.querySelector('#reset-user-id').value = resetButton.dataset.resetUser;
    document.querySelector('#reset-password-form').reset();
    document.querySelector('#reset-password-message').textContent = '';
    document.querySelector('#reset-password-dialog').showModal();
  }
  const toggleUserButton = event.target.closest('[data-toggle-user]');
  if (toggleUserButton) {
    const user = state.users.find(item => item.id === toggleUserButton.dataset.toggleUser);
    const status = user?.status === 'active' ? 'disabled' : 'active';
    if (!user || (status === 'disabled' && !window.confirm(`Benutzer „${user.displayName}“ deaktivieren? Alle aktiven Sitzungen werden sofort beendet.`))) return;
    toggleUserButton.disabled = true;
    try {
      await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: 'PUT', body: JSON.stringify({ displayName: user.displayName, username: user.username, email: user.email || '', role: user.role, status }) });
      await loadUsers();
      showToast(status === 'disabled' ? 'Benutzer wurde deaktiviert.' : 'Benutzer wurde aktiviert.');
    } catch (error) { toggleUserButton.disabled = false; showToast(error.message); }
  }
  const deleteUserButton = event.target.closest('[data-delete-user]');
  if (deleteUserButton) {
    const user = state.users.find(item => item.id === deleteUserButton.dataset.deleteUser);
    if (!user || !window.confirm(`Benutzer „${user.displayName}“ dauerhaft löschen?`)) return;
    deleteUserButton.disabled = true;
    try {
      await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
      await loadUsers();
      showToast('Benutzer wurde gelöscht.');
    } catch (error) { deleteUserButton.disabled = false; showToast(error.message); }
  }
  const toggleInvitationButton = event.target.closest('[data-toggle-invitation]');
  if (toggleInvitationButton) {
    const invitation = state.userInvitations.find(item => item.id === toggleInvitationButton.dataset.toggleInvitation);
    const status = invitation?.status === 'active' ? 'disabled' : 'active';
    if (!invitation || (status === 'disabled' && !window.confirm(`Einladung für „${invitation.email}“ deaktivieren? Der Einladungslink wird sofort ungültig.`))) return;
    toggleInvitationButton.disabled = true;
    try {
      await apiRequest(`/api/users/invitations/${encodeURIComponent(invitation.id)}`, { method: 'PUT', body: JSON.stringify({ status }) });
      await loadUsers();
      showToast(status === 'disabled' ? 'Einladung wurde deaktiviert.' : 'Einladung wurde aktiviert.');
    } catch (error) { toggleInvitationButton.disabled = false; showToast(error.message); }
  }
  const deleteInvitationButton = event.target.closest('[data-delete-invitation]');
  if (deleteInvitationButton) {
    const invitation = state.userInvitations.find(item => item.id === deleteInvitationButton.dataset.deleteInvitation);
    if (!invitation || !window.confirm(`Einladung für „${invitation.email}“ dauerhaft löschen?`)) return;
    deleteInvitationButton.disabled = true;
    try {
      await apiRequest(`/api/users/invitations/${encodeURIComponent(invitation.id)}`, { method: 'DELETE' });
      await loadUsers();
      showToast('Einladung wurde gelöscht.');
    } catch (error) { deleteInvitationButton.disabled = false; showToast(error.message); }
  }
});

document.querySelector('#user-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const id = document.querySelector('#user-id').value;
  const payload = { displayName: document.querySelector('#user-name').value, username: document.querySelector('#user-username').value, email: document.querySelector('#user-email').value, role: document.querySelector('#user-role').value, status: document.querySelector('#user-status').value, ...(!id ? { password: document.querySelector('#user-password').value } : {}) };
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await apiRequest(id ? `/api/users/${encodeURIComponent(id)}` : '/api/users', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    document.querySelector('#user-dialog').close();
    await loadUsers();
    if (id === state.currentUser.id) applyCurrentUser((await apiRequest('/api/auth/me')).user);
    showToast(id ? 'Benutzer wurde aktualisiert.' : 'Benutzer wurde angelegt.');
  } catch (error) { showAuthMessage('user-form-message', error.message); }
  finally { button.disabled = false; }
});

document.querySelector('[data-action="invite-user"]').addEventListener('click', () => {
  document.querySelector('#invite-user-form').reset(); document.querySelector('#invitation-result').hidden = true; showAuthMessage('invite-user-message', ''); document.querySelector('#invite-user-dialog').showModal();
});
document.querySelector('#invite-user-form').addEventListener('submit', async event => {
  event.preventDefault(); const form = event.currentTarget, button = form.querySelector('button[type="submit"]'); button.disabled = true;
  try {
    const result = await apiRequest('/api/users/invitations', { method: 'POST', body: JSON.stringify({ email: document.querySelector('#invite-user-email').value, role: document.querySelector('#invite-user-role').value }) });
    document.querySelector('#invitation-result').hidden = false; document.querySelector('#invitation-result-title').textContent = result.delivery.sent ? 'Einladung versendet' : 'Einladung erstellt'; document.querySelector('#invitation-result-message').textContent = result.delivery.message; document.querySelector('#invitation-link').value = result.inviteUrl; showAuthMessage('invite-user-message', result.delivery.sent ? 'Die eingeladene Person erhält jetzt eine E-Mail.' : 'Der Link ist sieben Tage gültig.', true); await loadUsers();
  } catch (error) { showAuthMessage('invite-user-message', error.message); }
  finally { button.disabled = false; }
});
document.querySelector('#copy-invitation-link').addEventListener('click', async () => { await navigator.clipboard.writeText(document.querySelector('#invitation-link').value); showToast('Einladungslink wurde kopiert.'); });

document.querySelector('#reset-password-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await apiRequest(`/api/users/${encodeURIComponent(document.querySelector('#reset-user-id').value)}/reset-password`, { method: 'POST', body: JSON.stringify({ password: document.querySelector('#reset-user-password').value }) });
    document.querySelector('#reset-password-dialog').close();
    await loadUsers();
    showToast('Startpasswort wurde gesetzt und aktive Sitzungen wurden beendet.');
  } catch (error) { showAuthMessage('reset-password-message', error.message); }
  finally { button.disabled = false; }
});

const previewToday = new Date();
const previewUntil = new Date(previewToday); previewUntil.setFullYear(previewUntil.getFullYear() + 1);
document.querySelector('#crewbrain-preview-from').value = previewToday.toISOString().slice(0, 10);
document.querySelector('#crewbrain-preview-until').value = previewUntil.toISOString().slice(0, 10);

function renderSource(){
  if(state.activeSource&&!licenseAllows(state.activeSource))state.activeSource=null;
  const names={crewbrain:'CrewBrain',easyjob:'easyjob'},activeName=state.activeSource?names[state.activeSource]:'';
  const strip=document.querySelector('#source-strip-text');
  strip.dataset.status = state.activeSource ? 'active' : 'inactive';
  document.querySelector('#sidebar-sync-status').parentElement.dataset.status = strip.dataset.status;
  strip.innerHTML=state.activeSource?`<strong>${activeName}</strong> ist die aktive Datenquelle`:'<strong>Keine Datenquelle aktiv</strong> · nur manuelle Eingaben möglich';
  document.querySelector('#sidebar-sync-status').textContent=state.activeSource?`${activeName} ist aktive Datenquelle`:'Keine Datenquelle aktiv';
  document.querySelectorAll('.leading-source-name').forEach(element=>{element.textContent=activeName||'Keine';});
  document.querySelectorAll('[data-source-card]').forEach(card=>card.classList.toggle('is-leading',card.dataset.sourceCard===state.activeSource));
  document.querySelectorAll('[data-source-toggle]').forEach(input=>{
    const source=input.dataset.sourceToggle,configured=Boolean(state.integrationSources[source]?.configured);
    input.checked=state.activeSource===source;
    input.disabled=!configured||!licenseAllows(source);
    const hint=document.querySelector(`#${source}-activation-hint`);
    if(hint)hint.textContent=!configured?'Zuerst Zugangsdaten speichern':input.checked?'Aktiv · alle anderen Quellen sind deaktiviert':'Inaktiv';
  });
}

async function loadIntegrationSources(){
  if(!licenseAllows('integrations')){state.activeSource=null;state.integrationSources={};renderSource();return null;}
  try{
    if(licenseAllows('parkpay'))void loadParkPayConfig();
    const result=await apiRequest('/api/integrations/sources');
    state.activeSource=result.activeSource||null;
    state.integrationSources=result.sources||{};
    renderSource();applyLicenseVisibility();
    return result;
  }catch(error){
    if(state.view==='integrations')showToast(error.message);
    return null;
  }
}

document.querySelectorAll('[data-source-toggle]').forEach(input=>input.addEventListener('change',async event=>{
  const toggle=event.currentTarget,requested=toggle.checked?toggle.dataset.sourceToggle:null;
  if(!licenseAllows('integrations')||(requested&&!licenseAllows(requested))){toggle.checked=false;return;}
  document.querySelectorAll('[data-source-toggle]').forEach(item=>{item.disabled=true;});
  try{
    const result=await apiRequest('/api/integrations/sources',{method:'PUT',body:JSON.stringify({activeSource:requested})});
    state.activeSource=result.activeSource||null;
    state.integrationSources=result.sources||{};
    renderSource();
    showToast(requested?`${requested==='crewbrain'?'CrewBrain':'easyjob'} ist jetzt die aktive Datenquelle.`:'Externe Datenquellen wurden deaktiviert. Manuelle Eingaben bleiben möglich.');
  }catch(error){
    await loadIntegrationSources();
    showToast(error.message);
  }
}));

// Slides and channel builder
function readStoredJson(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch (error) {
    return fallback;
  }
}

state.displays = [];
state.groups = [];
state.slides = [];
state.channels = [];
state.templates = [];
state.mediaFolders = [];
state.mediaAssets = [];
state.activeMediaFolderId = null;
state.activeMediaPageFolderId = null;
state.mediaPageTypeFilter = '';
state.mediaPageTrash = false;
state.mediaSelectHandler = null;
state.editingTemplateId = null;
state.activeChannelId = null;
state.playlist = [];
state.contentLoaded = false;
state.channelDirty = false;
state.channelAutosaveTimer = null;
state.channelSaveChain = Promise.resolve();
state.channelSaveRevision = 0;
state.channelUndo = [];
state.channelRedo = [];
state.channelHistoryCurrent = null;

const slideTypeLabels = {
  custom: 'Eigene Slide', 'seasonal-overlay':'Animierte Deko', 'event-stamp':'Event-Stempel', 'event-overview':'Veranstaltungsübersicht','event-table':'Event-Tabelle', event: 'Veranstaltung', 'event-field': 'Dynamisches Eventfeld', text: 'Freitext', ticker: 'Laufelement', weather: 'Wetterdaten', 'qr-code': 'QR-Code', countdown: 'Countdown', image: 'Bild', video: 'Video', web: 'Website', pdf: 'PDF', wayfinding: 'Beschilderung / Wegweisung'
};
const orientationLabels = { auto: 'Automatisch / responsiv', landscape: 'Querformat', portrait: 'Hochformat' };

function safeEmbedUrl(value){try{const text=String(value||'').trim();if(!text)return 'about:blank';const url=new URL(text,location.href);return ['https:','http:'].includes(url.protocol)?url.href:'about:blank';}catch{return 'about:blank';}}
function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

function slideThumb(slide,eventOverride=undefined) {
  const defaults = defaultSlideSettings();
  const settings = { ...defaults, ...(slide.settings || {}), background: { ...defaults.background, ...(slide.settings?.background || {}) }, logo: { ...defaults.logo, ...(slide.settings?.logo || {}) }, clock: { ...defaults.clock, ...(slide.settings?.clock || {}) } };
  const event=eventOverride!==undefined?eventOverride:selectSlideEvent(state.events||[],slide.document?.eventSelection||{},(state.events||[]).find(event=>event.id===slide.eventId)||null);
  const elements = (slide.elements || []).map(element => thumbnailElementMarkup(element, settings,event)).join('');
  return `<span class="slide-thumb slide-thumb-designed type-${escapeHtml(slide.type)} ${slide.ratio === 'auto' ? 'is-auto' : ''}"><span class="slide-thumb-surface ${slide.ratio === 'portrait' ? 'is-portrait' : ''}">${slideDecorationsMarkup(settings)}${elements || `<span class="slide-thumb-empty">${escapeHtml(slideTypeLabels[slide.type] || 'Slide')}</span>`}</span>${slide.ratio === 'auto' ? '<i class="slide-thumb-auto-badge">AUTO</i>' : ''}</span>`;
}

function youtubeVideoId(value){
  try{const u=new URL(String(value).trim());if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;
    const host=u.hostname.toLowerCase();let id=null;
    if(host==='youtu.be')id=u.pathname.slice(1);
    else if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host))id=u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1];
    return /^[a-zA-Z0-9_-]{11}$/.test(id||'')?id:null;
  }catch{return null;}
}
function vimeoVideo(value){return globalThis.KioskyVimeo?.parse(value)||null;}
function embeddedVideo(value){return Boolean(youtubeVideoId(value)||vimeoVideo(value));}
function embeddedVideoMarkup(element,src,autoplay=false){return youtubeVideoId(src)?youtubeVideoMarkup(element,src,autoplay):globalThis.KioskyVimeo?.markup(element,src,autoplay)||'';}
function youtubeVideoMarkup(element,src,autoplay=false){
  const id=youtubeVideoId(src);if(!id)return '';
  const url=new URL('https://www.youtube-nocookie.com/embed/'+id);for(const [key,value] of Object.entries({autoplay:autoplay?'1':'0',mute:element.muted===false?'0':'1',cc_load_policy:element.hideCaptions===false?'1':'0',enablejsapi:'1',loop:'1',playlist:id,playsinline:'1',controls:element.showControls===true||(!autoplay&&element.showControls===undefined)?'1':'0',rel:'0',disablekb:'1'}))url.searchParams.set(key,value);
  if(globalThis.location?.origin&&/^https?:$/.test(globalThis.location.protocol))url.searchParams.set('origin',globalThis.location.origin);
  const start=Math.max(0,Math.floor(Number(element.trimStart)||0)),end=Math.floor(Number(element.trimEnd)||0);if(start)url.searchParams.set('start',String(start));if(end>start)url.searchParams.set('end',String(end));
  return `<span class="media-placement"><iframe data-kiosky-video="youtube" data-video-muted="${element.muted!==false}" data-video-hide-captions="${element.hideCaptions!==false}" src="${escapeHtml(url.href)}" title="YouTube-Werbevideo" ${KioskyMediaPlacement.attributes(element)} allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" tabindex="-1"></iframe></span>`;
}
function mediaContentMarkup(element,src,video=false,extra=''){
  if(video&&vimeoVideo(src))return embeddedVideoMarkup(element,src,/\bautoplay\b/.test(extra));
  if(video&&youtubeVideoId(src)){if(/\bautoplay\b/.test(extra))return youtubeVideoMarkup(element,src,true);return `<span class="media-placement"><img src="https://i.ytimg.com/vi/${youtubeVideoId(src)}/hqdefault.jpg" alt="YouTube-Video" loading="lazy" ${KioskyMediaPlacement.attributes(element)}></span>`;}
  if(!video&&element.eventImageEdit&&globalThis.KioskyEventImage)return `<span class="media-placement">${KioskyEventImage.markup({imageUrl:src,imageEdit:element.eventImageEdit},element.mediaFit,'placed-media event-image-crop',element)}</span>`;
  return `<span class="media-placement">${video?`<video data-video-hide-captions="${element.hideCaptions!==false}" ${element.showControls===true?'controls':'disablepictureinpicture'} controlslist="nodownload noremoteplayback" src="${escapeHtml(src)}" ${element.posterSrc?`poster="${escapeHtml(element.posterSrc)}"`:""} ${KioskyMediaPlacement.attributes(element)} playsinline ${extra}></video>`:`<img src="${escapeHtml(src)}" alt="" ${KioskyMediaPlacement.attributes(element)} ${extra}>`}</span>`;
}
function previewTypography(value) {
  if(Array.isArray(value))return value.map(previewTypography);
  if(!value||typeof value!=='object')return value;
  const result=Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,previewTypography(entry)]));
  if(result.fontSizeUnit==='pt')result.responsiveText=true;
  return result;
}
function thumbnailElementMarkup(element, settings,event=null) {
  element=previewTypography(element);
  const style = `left:${Number(element.x || 0)}%;top:${Number(element.y || 0)}%;width:${Number(element.width || 40)}%;height:${Number(element.height || 20)}%;background:${escapeHtml(element.background || 'transparent')};color:${escapeHtml(element.color || '#ffffff')};${textFontStyle(element,24,`${Math.max(3,textFontPixels(element,24)/8)}px`)};text-align:${escapeHtml(element.align || 'left')};transform:rotate(${Number(element.rotation || 0)}deg);opacity:${Number(element.opacity ?? 100) / 100};padding:${Math.max(0, Number(element.padding || 0) / 8)}px;border-radius:${Math.max(0, Number(element.radius || 0) / 8)}px`;
  if(element.type==='text'&&!eventTextVisible(element,event))return '';
  let content = escapeHtml(element.text || '');
  if(element.type==='seasonal-overlay')content=KioskySeasonal.markup(element,false);
  if (element.type === 'wayfinding') content = wayfindingMarkup(element, settings);
  if (element.type === 'ticker') content = `<span class="slide-thumb-ticker">⇠ ${escapeHtml(tickerElementItems(element).map(item => item.kind === 'text' ? item.text : item.kind === 'countdown' ? 'Countdown' : item.kind === 'qr-code' ? 'QR-Code' : item.icon || 'Icon').join(' · '))}</span>`;
  if (element.type === 'weather') content = '<span class="slide-thumb-weather">☀ 21°</span>';
  if (element.type === 'qr-code') content = eventQrMarkup(element,event);
  if (element.type === 'countdown') content = `<span class="slide-thumb-countdown" ${hiddenEventValueAttributes(!countdownHidden(element))}>${escapeHtml(element.prefix || '')}${countdownText(element)}${escapeHtml(element.suffix || '')}</span>`;
  if (element.type === 'image') content = element.src||event?.imageUrl ? mediaContentMarkup(!element.src&&event?.imageEdit?{...element,eventImageEdit:event.imageEdit}:element,element.src||event?.imageUrl) : '<span class="slide-thumb-symbol">▧</span>';
  if (element.type === 'video') content = element.src ? mediaContentMarkup(element,element.src,true,'muted preload="none"')+'<span class="slide-thumb-video-mark" aria-hidden="true">▶</span>' : '<span class="slide-thumb-symbol">▶</span>';
  if (element.type === 'web') content = '<span class="slide-thumb-symbol">↗</span>';
  if (element.type === 'event') content = `<span class="slide-thumb-event">${eventWelcomeBlockMarkup(event,element.event||element.text||'Veranstaltung',element)}</span>`;
  if (element.type === 'event-stamp') content=eventStampMarkup(element,event,!event);
  if (element.type === 'event-overview') content=eventOverviewMarkup(element,state.events||[]);
  if (element.type === 'event-table') content = eventTableMarkup(event,element);
  if (element.type === 'event-field') content = isEventQrField(element.field)?eventFieldContent(event,element):escapeHtml(event?eventFieldPresentation(event,element.field,element).text:`${element.prefix||''}${element.fallback||'Veranstaltungsfeld'}`);
  return `<span class="slide-thumb-element type-${escapeHtml(element.type)}" style="${escapeHtml(style)}">${content}</span>`;
}

function setAutosaveStatus(scope, status, message) {
  const node = document.querySelector(`#${scope}-autosave-status`);
  if (!node) return;
  node.dataset.state = status;
  node.textContent = message;
}

function savedAtLabel() {
  return `Gespeichert · ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
}

function saveChannelState(options = {}) {
  if (!activeChannel()) return false;
  state.channelDirty = true;
  state.channelSaveRevision += 1;
  clearTimeout(state.channelAutosaveTimer);
  setAutosaveStatus('channel', 'pending', 'Änderungen ausstehend');
  state.channelAutosaveTimer = setTimeout(() => {
    flushChannelAutosave({ successMessage: options.successMessage }).catch(() => {});
  }, options.immediate ? 0 : 650);
  return true;
}

function channelSnapshot() {
  return JSON.stringify({
    playlist: structuredClone(state.playlist),
    transition: document.querySelector('#channel-transition').value,
    orientation: document.querySelector('#channel-orientation').value,
    repeatEnabled: document.querySelector('#channel-repeat').checked
  });
}

function syncChannelHistoryButtons() {
  const available = Boolean(activeChannel());
  const undo = document.querySelector('#channel-undo-button');
  const redo = document.querySelector('#channel-redo-button');
  if (undo) undo.disabled = !available || !state.channelUndo?.length;
  if (redo) redo.disabled = !available || !state.channelRedo?.length;
}

function commitChannelHistoryStep() {
  const next = channelSnapshot();
  if (state.channelHistoryCurrent && next !== state.channelHistoryCurrent) {
    state.channelUndo.push(state.channelHistoryCurrent);
    if (state.channelUndo.length > 60) state.channelUndo.shift();
    state.channelRedo = [];
  }
  state.channelHistoryCurrent = next;
  syncChannelHistoryButtons();
}

function restoreChannelSnapshot(snapshot) {
  const value = JSON.parse(snapshot);
  state.playlist = structuredClone(value.playlist || []);
  document.querySelector('#channel-transition').value = value.transition || 'fade';
  document.querySelector('#channel-orientation').value = value.orientation || 'auto';
  document.querySelector('#channel-repeat').checked = value.repeatEnabled !== false;
  renderPlaylist();
}

function undoChannel() {
  if (!state.channelUndo?.length || !activeChannel()) return;
  state.channelRedo.push(channelSnapshot());
  const snapshot = state.channelUndo.pop();
  restoreChannelSnapshot(snapshot);
  state.channelHistoryCurrent = snapshot;
  syncChannelHistoryButtons();
  saveChannelState({ immediate: true, successMessage: 'Schritt wurde zurückgenommen und gespeichert.' });
}

function redoChannel() {
  if (!state.channelRedo?.length || !activeChannel()) return;
  state.channelUndo.push(channelSnapshot());
  const snapshot = state.channelRedo.pop();
  restoreChannelSnapshot(snapshot);
  state.channelHistoryCurrent = snapshot;
  syncChannelHistoryButtons();
  saveChannelState({ immediate: true, successMessage: 'Schritt wurde wiederholt und gespeichert.' });
}

function slideValidityLabel(record) {
  const now = Date.now();
  const startsAt = record.startsAt ? Date.parse(record.startsAt) : null;
  const endsAt = record.endsAt ? Date.parse(record.endsAt) : null;
  const format = value => new Date(value).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  if (startsAt && startsAt > now) return `aktiv ab ${format(startsAt)}`;
  if (endsAt && endsAt <= now) return `abgelaufen seit ${format(endsAt)}`;
  if (endsAt) return `aktiv bis ${format(endsAt)}`;
  if (startsAt) return `aktiv seit ${format(startsAt)}`;
  return '';
}

function slideForUi(record) {
  const documentData = hydrateMediaReferences(structuredClone(record.document || {}));
  const validity = slideValidityLabel(record);
  return { ...record, title: record.name, ratio: record.orientation, designOrientation: documentData.designOrientation || (record.orientation === 'portrait' ? 'portrait' : 'landscape'), elements: Array.isArray(documentData.elements) ? documentData.elements : [], settings: documentData.settings || {}, meta: `Version ${record.currentVersion} · ${record.status === 'published' ? 'veröffentlicht' : record.status === 'ready' ? 'bereit' : 'Entwurf'}${validity ? ` · ${validity}` : ''}`, thumbTitle: documentData.thumbTitle || record.name, thumbSub: documentData.thumbSub || orientationLabels[record.orientation] || 'Querformat' };
}

function tagInput(value){return[...new Set(String(value||'').split(',').map(tag=>tag.trim()).filter(Boolean))];}
function contentTagMarkup(tags=[]){return tags.length?`<span class="content-tags">${tags.map(tag=>`<i>${escapeHtml(tag)}</i>`).join('')}</span>`:'';}
function isAdvertisingContent(item){return Boolean(item?.automationKey?.startsWith('advertising:'))||(item?.tags||[]).some(tag=>String(tag).trim().toLocaleLowerCase('de-DE').replace(/\s+/g,' ').match(/^werbung(?: quer| hochkant)?$/));}
function scopedSlides(){return state.slides;}
function scopedChannels(){return state.channels.filter(channel=>state.contentScope!=='advertising'||isAdvertisingContent(channel));}
function scopedTags(tags=[]){return state.contentScope==='advertising'?[...new Set([...tags,'Werbung'])]:tags;}
function applyContentScopeUi(){
  const advertising=state.contentScope==='advertising';
  document.querySelector('#content-module-eyebrow').textContent=advertising?'Werbemodul':'Content-Baukasten';
  document.querySelector('#content-module-title').textContent=advertising?'Werbung':'Slides & Kanäle';
  document.querySelector('#content-module-description').textContent=advertising?'Veranstaltungswerbung läuft automatisch in den Werbekanälen. Hier können zusätzlich eigene getaggte Werbeslides erstellt werden.':'Slides einmal erstellen, in beliebig vielen Kanälen verwenden und pro Kanal individuell anordnen.';
  document.querySelector('#content-slide-library-title').textContent=advertising?'Werbeslides':'Verfügbare Slides';
}
function populateContentTagFilters(){
  const populate=(selector,items)=>{const select=document.querySelector(selector),selected=select.value,tags=[...new Set(items.flatMap(item=>item.tags||[]))].sort((a,b)=>a.localeCompare(b,'de'));select.innerHTML=`<option value="">Alle Tags</option>${tags.map(tag=>`<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join('')}`;select.value=tags.includes(selected)?selected:'';};
  populate('#slide-tag-filter',scopedSlides());populate('#channel-tag-filter',scopedChannels());
}

function hydrateMediaReferences(value,preserveVideoTrim=false) {
  if (Array.isArray(value)) return value.map(entry=>hydrateMediaReferences(entry));
  if (!value || typeof value !== 'object') return value;
  const hydrated = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, hydrateMediaReferences(entry,key==='advertisingVideo')]));
  if (hydrated.mediaAssetId) {
    const asset = state.mediaAssets.find(item => item.id === hydrated.mediaAssetId && !item.deletedAt);
    if (asset) {
      if ('imageSrc' in hydrated) hydrated.imageSrc = asset.src;
      else hydrated.src = asset.src;
      if (asset.type === 'video' && !preserveVideoTrim && hydrated.eventVideoTrim !== true) {
        hydrated.trimStart = asset.metadata?.trimStart || 0;
        hydrated.trimEnd = asset.metadata?.trimEnd;
      }
    }
  }
  return hydrated;
}

function activeChannel() {
  return state.channels.find(channel => channel.id === state.activeChannelId) || null;
}

function tagFolderGroups(items) {
  const counts=new Map();
  for(const item of items)for(const tag of new Set(item.tags||[]))counts.set(tag,(counts.get(tag)||0)+1);
  return [...counts].sort(([a],[b])=>a.localeCompare(b,'de')).map(([tag,count])=>({tag,count}));
}
function renderContentTagFolders(kind) {
  const prefix=kind==='slides'?'slide':'channel',root=document.getElementById(`${prefix}-tag-folders`),view=document.getElementById(`${prefix}-tag-view`),filter=document.getElementById(`${prefix}-tag-filter`);
  if(!root||!view||!filter)return;
  const folders=view.value==='folders';root.hidden=!folders;filter.hidden=folders;
  if(!folders)return;
  const items=kind==='slides'?scopedSlides():scopedChannels(),selected=filter.value;
  root.innerHTML=[{tag:'',count:items.length},...tagFolderGroups(items)].map(({tag,count})=>`<button type="button" data-content-tag="${escapeHtml(tag)}" aria-pressed="${selected===tag}"><span aria-hidden="true">▰</span><strong>${escapeHtml(tag||'Alle Inhalte')}</strong><small>${count}</small></button>`).join('');
}
for(const [prefix,kind,render] of [['slide','slides',renderSlideLibrary],['channel','channels',renderChannelOverview]]){
  const view=document.getElementById(`${prefix}-tag-view`),key=`kiosky-content-view:${kioskyRuntime.platform}:${kind}`;
  try{view.value=localStorage.getItem(key)==='folders'?'folders':'filter';}catch{}
  view.addEventListener('change',()=>{try{localStorage.setItem(key,view.value);}catch{}renderContentTagFolders(kind);});
  document.getElementById(`${prefix}-tag-folders`).addEventListener('click',event=>{const button=event.target.closest('[data-content-tag]');if(!button)return;document.getElementById(`${prefix}-tag-filter`).value=button.dataset.contentTag;render();});
}

function populateContentEventOptions() {
  const options = state.events.filter(event=>!['archived','removed'].includes(event.status)).map(event => `<option value="${escapeHtml(event.id)}">${escapeHtml(event.title)}</option>`).join('');
  for(const id of ['channel-event','slide-event']){const select=document.getElementById(id),selected=select.value;select.innerHTML=`<option value="">Keine feste Veranstaltung</option>${options}`;if([...select.options].some(option=>option.value===selected))select.value=selected;}

}

function applyActiveChannel() {
  const channel = activeChannel();
  clearTimeout(state.channelAutosaveTimer);
  state.playlist = channel ? channel.items.map(item => ({ slideId: item.slideId, duration: item.durationSeconds, transition: item.transition, advertisingInterstitial:item.advertisingInterstitial===true })) : [];
  document.querySelector('#channel-builder-title').textContent = channel?.name || 'Noch keinen Kanal angelegt';
  document.querySelector('#channel-builder-meta').innerHTML = `<span class="status-dot"></span> ${escapeHtml(channel ? `${channel.status === 'published' ? 'Veröffentlicht' : channel.status === 'ready' ? 'Bereit' : channel.status === 'paused' ? 'Pausiert' : 'Entwurf'}${channel.description ? ` · ${channel.description}` : ''}` : 'Kanal auswählen oder neu anlegen')}`;
  document.querySelector('#channel-transition').value = channel?.defaultTransition || 'fade';
  document.querySelector('#channel-orientation').value = channel?.orientation || 'auto';
  document.querySelector('#channel-repeat').checked = channel?.repeatEnabled ?? true;
  ['channel-transition','channel-orientation','channel-repeat'].forEach(id=>document.getElementById(id).disabled=state.currentUser?.role==='designer');
  document.querySelectorAll('[data-action="duplicate-channel"], [data-action="edit-channel"], [data-action="save-channel"]').forEach(button => { button.disabled = !channel; });
  document.querySelector('#channel-export').disabled = !channel;
  state.channelDirty = false;
  state.channelUndo = [];
  state.channelRedo = [];
  state.channelHistoryCurrent = channel ? channelSnapshot() : null;
  syncChannelHistoryButtons();
  setAutosaveStatus('channel', channel ? 'saved' : 'idle', channel ? 'Alle Änderungen gespeichert' : 'Autosave bereit');
  renderPlaylist();
  renderChannelOverview();
  renderSlideBulkAddButton();
}

async function loadContent(preferredChannelId = state.activeChannelId) {
  const isCurrent=beginCatalogLoad('content');
  try {
    const mediaRequest = state.currentUser?.role === 'viewer' ? Promise.resolve({ folders: [], assets: [] }) : licensedRead('/api/media',{folders:[],assets:[]});
    const [slidesResult, channelsResult, templatesResult, mediaResult, locationResult] = await Promise.all([licensedRead('/api/slides'), licensedRead('/api/channels'), licensedRead('/api/templates'), mediaRequest, licensedRead('/api/locations'), state.events.length ? Promise.resolve() : loadEvents(),globalThis.KioskyFonts?loadFontCatalog():Promise.resolve()]);
    if(!isCurrent())return;
    if(![slidesResult?.data,channelsResult?.data,templatesResult?.data,mediaResult?.folders,mediaResult?.assets,locationResult?.data].every(Array.isArray))throw new Error('Inhalte konnten nicht vollständig geladen werden. Der bisherige Stand bleibt erhalten.');
    state.mediaFolders = mediaResult.folders || [];
    state.mediaAssets = mediaResult.assets || [];
    state.locations = locationResult.data || [];
    state.slides = (slidesResult.data || []).map(slideForUi);
    state.selectedSlides = retainContentSelection(state.selectedSlides,scopedSlides());
    state.channels = channelsResult.data || [];
    state.virtualAdvertisingSlides=new Map(state.channels.flatMap(channel=>channel.items.filter(item=>item.slide?.virtual).map(item=>[item.slideId,slideForUi(item.slide)])));
    state.selectedChannels = retainContentSelection(state.selectedChannels,scopedChannels());
    state.templates = (templatesResult.data || []).map(template => ({ ...template, document: hydrateMediaReferences(structuredClone(template.document || {})) }));
    const availableChannels=scopedChannels();
    state.activeChannelId = availableChannels.some(channel => channel.id === preferredChannelId) ? preferredChannelId : availableChannels[0]?.id || null;
    state.contentLoaded = true;
    applyContentScopeUi();
    populateContentEventOptions();
    populateContentTagFilters();
    renderSlideLibrary();
    renderChannelOverview();
    renderTemplates();
    applyActiveChannel();
  } catch (error) { if(!isCurrent())return;showToast(error.message); }
}

function formatDuration(seconds){const value=Math.max(0,Number(seconds||0));if(!value)return'0 Sek.';const hours=Math.floor(value/3600),minutes=Math.floor(value%3600/60),rest=value%60;return[hours?`${hours} Std.`:'',minutes?`${minutes} Min.`:'',rest?`${rest} Sek.`:''].filter(Boolean).join(' ');}
function channelDuration(channel){return Number(channel?.totalDurationSeconds??channel?.items?.reduce((sum,item)=>sum+Number(item.durationSeconds||0),0)??0);}
function channelStatusLabel(status){return status==='published'?'Veröffentlicht':status==='ready'?'Bereit':status==='paused'?'Pausiert':'Entwurf';}
function visibleChannels(){
  const query=document.querySelector('#channel-search').value.trim().toLowerCase(),tag=document.querySelector('#channel-tag-filter').value,channels=scopedChannels().filter(channel=>(!tag||(channel.tags||[]).includes(tag))&&(!query||`${channel.name} ${channel.description||''} ${(channel.tags||[]).join(' ')} ${channel.items.map(item=>(state.virtualAdvertisingSlides?.get(item.slideId)||state.slides.find(slide=>slide.id===item.slideId))?.title||'').join(' ')}`.toLowerCase().includes(query)));
  return channels;
}
function renderChannelOverview(){
  renderContentTagFolders('channels');
  const table=document.querySelector('#channel-overview');if(!table)return;
  const scoped=scopedChannels(),channels=visibleChannels();
  const editable=['admin','editor'].includes(state.currentUser?.role),busy=state.channelBulkBusy;
  const selectedVisible=channels.filter(channel=>state.selectedChannels.has(channel.id)).length;
  const selectAll=document.querySelector('#channel-select-all');
  selectAll.checked=Boolean(channels.length)&&selectedVisible===channels.length;
  selectAll.indeterminate=selectedVisible>0&&selectedVisible<channels.length;
  selectAll.disabled=!editable||busy||!channels.length;
  document.querySelector('#channel-bulk-toolbar').hidden=!editable;
  document.querySelector('#channel-selection-count').textContent=`${state.selectedChannels.size} ausgewählt`;
  for(const action of ['rename','export','tags','duplicate','archive','delete'])document.querySelector(`#channel-bulk-${action}`).disabled=!editable||busy||!state.selectedChannels.size||(action==='delete'&&state.currentUser?.role!=='admin');
  document.querySelector('#channel-count').textContent=scoped.length;
  table.innerHTML=channels.map(channel=>`<div class="channel-selection-row">${editable?`<label class="channel-library-check"><input type="checkbox" data-channel-select="${escapeHtml(channel.id)}" aria-label="${escapeHtml(channel.name)} auswählen" ${state.selectedChannels.has(channel.id)?'checked':''} ${busy?'disabled':''}></label>`:''}<button class="channel-list-item ${channel.id===state.activeChannelId?'is-active':''}" type="button" aria-pressed="${channel.id===state.activeChannelId}" data-channel-switch="${escapeHtml(channel.id)}"><span class="channel-list-title"><strong>${escapeHtml(channel.name)}</strong><small>${escapeHtml(channel.description||'Ohne Beschreibung')}</small>${contentTagMarkup(channel.tags)}</span><span class="channel-list-status ${channel.status}"><i></i>${escapeHtml(channelStatusLabel(channel.status))}</span><span class="channel-list-meta">${channel.items.length} Slide${channel.items.length===1?'':'s'} · ${escapeHtml(formatDuration(channelDuration(channel)))} · ${channel.locationIds?.length?`${channel.locationIds.length} Standort${channel.locationIds.length===1?'':'e'}`:'alle Standorte'}</span><span class="channel-list-arrow" aria-hidden="true">›</span></button></div>`).join('')||'<p class="channel-list-empty">Keine passenden Kanäle gefunden.</p>';
}
document.querySelector('#channel-search').addEventListener('input',renderChannelOverview);
document.querySelector('#channel-tag-filter').addEventListener('change',renderChannelOverview);
document.querySelector('#channel-overview').addEventListener('click',async event=>{
  const button=event.target.closest('[data-channel-switch]');if(!button||button.dataset.channelSwitch===state.activeChannelId)return;
  try{await flushChannelAutosave();state.activeChannelId=button.dataset.channelSwitch;applyActiveChannel();}catch(error){showToast(error.message);}
});

document.querySelector('#channel-select-all').addEventListener('change',event=>{
  if(state.channelBulkBusy||state.currentUser?.role==='viewer')return;
  visibleChannels().forEach(channel=>event.target.checked?state.selectedChannels.add(channel.id):state.selectedChannels.delete(channel.id));
  renderChannelOverview();
});
document.querySelector('#channel-overview').addEventListener('change',event=>{
  const checkbox=event.target.closest('[data-channel-select]');
  if(!checkbox||state.channelBulkBusy||state.currentUser?.role==='viewer')return;
  checkbox.checked?state.selectedChannels.add(checkbox.dataset.channelSelect):state.selectedChannels.delete(checkbox.dataset.channelSelect);
  renderChannelOverview();
});
function channelUpdatePayload(channel,changes={}){
  const {name,description,eventId,status,orientation,defaultTransition,repeatEnabled,items,tags,locationIds}=channel;
  return {name,description,eventId,status,orientation,defaultTransition,repeatEnabled,items,tags,locationIds,...changes};
}
async function bulkChannels(action){
  if(state.channelBulkBusy||state.currentUser?.role==='viewer'||(action==='delete'&&state.currentUser?.role!=='admin'))return;
  const ids=[...retainContentSelection(state.selectedChannels,scopedChannels())];
  if(!ids.length)return;
  state.channelBulkBusy=true;renderChannelOverview();
  let completed=0;
  try{
    await flushChannelAutosave();
    const result=await apiRequest('/api/channels');
    const channels=ids.map(id=>{const channel=result.data.find(item=>item.id===id);if(!channel)throw new Error('Ein ausgewählter Kanal ist nicht mehr verfügbar.');return channel;});
    const updates=[];
    if(action==='rename'){
      const names=new Set(result.data.map(channel=>channel.name.toLocaleLowerCase('de-DE')));
      for(const channel of channels){
        const answer=window.prompt(`Neuer Name für „${channel.name}“:`,channel.name);
        if(answer===null)continue;
        const name=answer.trim();
        if(!name)throw new Error('Ein Kanalname darf nicht leer sein.');
        if(name===channel.name)continue;
        if(names.has(name.toLocaleLowerCase('de-DE')))throw new Error(`Der Kanalname „${name}“ ist bereits vergeben. Bitte eindeutige Namen wählen.`);
        names.add(name.toLocaleLowerCase('de-DE'));updates.push({channel,name});
      }
      for(const {channel,name} of updates){await apiRequest(`/api/channels/${encodeURIComponent(channel.id)}`,{method:'PUT',body:JSON.stringify(channelUpdatePayload(channel,{name}))});state.selectedChannels.delete(channel.id);completed++;}
    }else{
      const label=action==='duplicate'?'duplizieren':action==='archive'?'archivieren (im Papierkorb wiederherstellbar)':'endgültig löschen';
      if(!window.confirm(`${channels.length} Kanal/Kanäle ${label}?${action==='delete'?' Zugehörige Zeitplaneinträge und Ausspielzuweisungen werden entfernt; Display- und Preset-Verweise werden gelöst. Diese Aktion kann nicht rückgängig gemacht werden.':action==='archive'?' Zugewiesene Displays, Zeitpläne und Presets können diese Kanäle bis zur Wiederherstellung nicht mehr abspielen.':''}`))return;
      for(const channel of channels){
        await apiRequest(`/api/channels/${encodeURIComponent(channel.id)}${action==='duplicate'?'/duplicate':action==='delete'?'/permanent':''}`,{method:action==='duplicate'?'POST':'DELETE'});
        state.selectedChannels.delete(channel.id);completed++;
      }
    }
    if(completed)showToast(`${completed} Kanal/Kanäle verarbeitet.`);
  }catch(error){showToast(`${completed?`${completed} Kanal/Kanäle verarbeitet. `:''}${error.message}`);}
  finally{state.channelBulkBusy=false;await loadContent();}
}
for(const action of ['rename','duplicate','archive','delete'])document.querySelector(`#channel-bulk-${action}`).addEventListener('click',()=>bulkChannels(action));
document.querySelector('#channel-bulk-export').addEventListener('click',async event=>{try{await flushChannelAutosave();await exportContentPackage({channels:[...state.selectedChannels]},event.currentTarget);}catch(error){showToast(error.message);}});
document.querySelector('#channel-bulk-tags').addEventListener('click',()=>openSlideTagPicker('channels'));

function renderSlideBulkAddButton(){
  const button=document.querySelector('#slide-bulk-add-channel'),canEdit=state.currentUser?.role!=='viewer';
  button.hidden=!canEdit;button.disabled=!canEdit||!state.selectedSlides.size||!activeChannel();button.title=activeChannel()?`Zu „${activeChannel().name}“ hinzufügen`:'Zuerst einen Kanal auswählen';
}
async function addSlidesToPlaylist(slideIds, insertAt = state.playlist.length) {
  if (state.currentUser?.role === 'viewer' || !activeChannel()) { showToast('Bitte zuerst einen bearbeitbaren Kanal auswählen.'); return; }
  const slides = [...new Set(slideIds)].map(id => state.slides.find(slide => slide.id === id)).filter(Boolean);
  if (!slides.length) return;
  if(state.currentUser?.role==='designer'){
    try{const result=await apiRequest(`/api/content-access/channels/${encodeURIComponent(activeChannel().id)}/slides`,{method:'POST',body:JSON.stringify({slideIds:slides.map(slide=>slide.id)})});await loadContent(result.channel.id);showToast('Eigene Slides wurden dem freigegebenen Kanal hinzugefügt.');}catch(error){showToast(error.message);}return;
  }
  state.playlist.splice(insertAt, 0, ...slides.map(slide => ({ slideId: slide.id, duration: slide.type === 'video' ? 18 : 12 })));
  commitChannelHistoryStep();
  saveChannelState({ immediate: true, successMessage: `${slides.length} Slide(s) wurden hinzugefügt und gespeichert.` });
  renderPlaylist();
}
function addSlideToPlaylist(slideId, insertAt = state.playlist.length) { addSlidesToPlaylist([slideId], insertAt); }
function draggedLibrarySlideIds(transfer) {
  const multiple=transfer.getData('application/x-kiosky-slides');
  if(multiple){try{const ids=JSON.parse(multiple);return Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[];}catch{return [];}}
  const single=transfer.getData('application/x-kiosky-slide');return single?[single]:[];
}
document.querySelector('#slide-bulk-add-channel').addEventListener('click',()=>addSlidesToPlaylist(state.slides.filter(slide=>state.selectedSlides.has(slide.id)).map(slide=>slide.id)));

document.querySelector('#slide-sort-column').addEventListener('change',event=>{state.slideSort={key:event.target.value,direction:'asc'};document.querySelector('#slide-sort-direction').value='asc';renderSlideLibrary();});
document.querySelector('#slide-sort-direction').addEventListener('change',event=>{state.slideSort={key:document.querySelector('#slide-sort-column').value,direction:event.target.value};renderSlideLibrary();});
function renderSlideLibrary() {
  renderContentTagFolders('slides');
  const library = document.querySelector('#slide-library');
  if (!library) return;
  const search = document.querySelector('#slide-search').value.trim().toLowerCase();
  const filter = document.querySelector('#slide-filter').value;
  const tag=document.querySelector('#slide-tag-filter').value;
  const availableSlides=scopedSlides();
  const visibleSlides = sortSlideRows(availableSlides.filter(slide => {
    const matchesSearch = !search || `${slide.title} ${slide.meta} ${(slide.tags||[]).join(' ')}`.toLowerCase().includes(search);
    return matchesSearch && (!tag||(slide.tags||[]).includes(tag)) && (filter === 'all' || slide.type === filter);
  }));
  document.querySelector('#slide-count').textContent = availableSlides.length;
  const selectedVisible = visibleSlides.filter(slide => state.selectedSlides.has(slide.id)).length;
  const selectAll = document.querySelector('#slide-select-all');
  selectAll.checked = Boolean(visibleSlides.length) && selectedVisible === visibleSlides.length;
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visibleSlides.length;
  selectAll.disabled = !visibleSlides.length;
  document.querySelector('#slide-selection-count').textContent = `${state.selectedSlides.size} ausgewählt`;
  ['slide-bulk-rename', 'slide-bulk-duplicate', 'slide-bulk-archive', 'slide-bulk-tags', 'slide-bulk-export'].forEach(id => { document.querySelector(`#${id}`).disabled = !state.selectedSlides.size; });
  document.querySelector('#slide-bulk-delete').disabled = !state.selectedSlides.size || state.currentUser?.role !== 'admin';
  const canEditContent = state.currentUser?.role !== 'viewer';
  renderSlideBulkAddButton();
  document.querySelector('#open-slide-archive').hidden = !canEditContent;
  library.innerHTML = visibleSlides.map(slide => `
    <div class="slide-library-card ${state.selectedSlides.has(slide.id) ? 'is-selected' : ''}" draggable="${canEditContent}" data-slide-id="${escapeHtml(slide.id)}">
      ${canEditContent ? `<label class="slide-library-check"><input type="checkbox" data-slide-select="${escapeHtml(slide.id)}" aria-label="${escapeHtml(slide.title)} auswählen" ${state.selectedSlides.has(slide.id) ? 'checked' : ''}></label>` : '<span></span>'}
      ${slideThumb(slide)}
      <span class="slide-card-info"><strong>${escapeHtml(slide.title)}</strong><small>${escapeHtml(slideTypeLabels[slide.type])} · ${escapeHtml(slide.meta)}</small>${contentTagMarkup(slide.tags)}${slide.document?.customerUpload?.status==='pending'?'<b class="customer-pending-badge">Wartet auf Freigabe</b>':''}</span>
      <span class="slide-card-actions">${canEditContent ? `<button type="button" data-add-library-slide="${escapeHtml(slide.id)}" title="Zum Kanal hinzufügen" aria-label="${escapeHtml(slide.title)} zum Kanal hinzufügen">＋</button>` : ''}<button type="button" data-version-library-slide="${escapeHtml(slide.id)}" title="Versionen anzeigen">Versionen</button>${canEditContent ? `<button type="button" data-edit-library-slide="${escapeHtml(slide.id)}" title="Slide bearbeiten">Bearbeiten</button>` : ''}</span>
    </div>`).join('') || '<p class="property-note">Noch keine passende Slide vorhanden.</p>';

  KioskyMediaPlacement.hydrate(library);
  library.querySelectorAll('.slide-library-card').forEach(card => {
    card.addEventListener('dragstart', event => {
      if (!canEditContent || event.target.closest('input, button, label')) { event.preventDefault(); return; }
      const ids=state.selectedSlides.has(card.dataset.slideId)?state.slides.filter(slide=>state.selectedSlides.has(slide.id)).map(slide=>slide.id):[card.dataset.slideId];
      event.dataTransfer.setData('application/x-kiosky-slides', JSON.stringify(ids));
      event.dataTransfer.setData('application/x-kiosky-slide', card.dataset.slideId);
      event.dataTransfer.effectAllowed = 'copy';
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
  });
  library.querySelectorAll('[data-add-library-slide]').forEach(button => button.addEventListener('click', () => addSlideToPlaylist(button.dataset.addLibrarySlide)));
  library.querySelectorAll('[data-version-library-slide]').forEach(button => button.addEventListener('click', () => openSlideVersions(state.slides.find(slide => slide.id === button.dataset.versionLibrarySlide))));
  library.querySelectorAll('[data-edit-library-slide]').forEach(button => button.addEventListener('click', () => openSlideEditor(state.slides.find(slide => slide.id === button.dataset.editLibrarySlide))));
}

// User-archived slides use the existing reversible trash API on every platform.
let archivedSlides = [], slideArchiveBusy = false;
function renderSlideArchive() {
  const search = document.querySelector('#slide-archive-search').value.trim().toLocaleLowerCase('de-DE');
  const visible = archivedSlides.filter(slide => String(slide.name || '').toLocaleLowerCase('de-DE').includes(search));
  document.querySelector('#slide-archive-list').innerHTML = visible.map(slide => `<article class="slide-archive-row"><div><strong>${escapeHtml(slide.name)}</strong><small>Archiviert: ${escapeHtml(new Date(slide.deletedAt).toLocaleString('de-DE'))}</small></div><button class="button button-secondary" type="button" data-restore-archived-slide="${escapeHtml(slide.id)}" ${slideArchiveBusy ? 'disabled' : ''}>Wiederherstellen</button></article>`).join('') || `<p class="property-note">${search ? 'Keine passende archivierte Slide.' : 'Keine archivierten Slides vorhanden.'}</p>`;
  document.querySelector('#slide-archive-refresh').disabled = slideArchiveBusy;
  document.querySelector('#slide-archive-list').setAttribute('aria-busy', String(slideArchiveBusy));
}
async function loadSlideArchive() {
  if (slideArchiveBusy || state.currentUser?.role === 'viewer') return;
  slideArchiveBusy = true;
  document.querySelector('#slide-archive-message').textContent = 'Archiv wird geladen …';
  renderSlideArchive();
  try {
    const result = await apiRequest('/api/trash');
    archivedSlides = (result.data || []).filter(item => item.type === 'slide');
    document.querySelector('#slide-archive-message').textContent = '';
  } catch (error) { document.querySelector('#slide-archive-message').textContent = error.message; }
  finally { slideArchiveBusy = false; renderSlideArchive(); }
}
document.querySelector('#open-slide-archive').addEventListener('click', () => {
  if (state.currentUser?.role === 'viewer') return;
  archivedSlides = [];
  document.querySelector('#slide-archive-search').value = '';
  document.querySelector('#slide-archive-dialog').showModal();
  loadSlideArchive();
});
document.querySelector('#slide-archive-refresh').addEventListener('click', loadSlideArchive);
document.querySelector('#slide-archive-search').addEventListener('input', renderSlideArchive);
document.querySelector('#slide-archive-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-restore-archived-slide]');
  if (!button || slideArchiveBusy || state.currentUser?.role === 'viewer') return;
  slideArchiveBusy = true;
  document.querySelector('#slide-archive-message').textContent = 'Slide wird wiederhergestellt …';
  renderSlideArchive();
  try {
    await apiRequest(`/api/trash/slide/${encodeURIComponent(button.dataset.restoreArchivedSlide)}`, { method: 'POST' });
    archivedSlides = archivedSlides.filter(slide => slide.id !== button.dataset.restoreArchivedSlide);
    await loadContent();
    document.querySelector('#slide-archive-message').textContent = 'Slide wurde wiederhergestellt. Bestehende Gültigkeitszeiträume bleiben erhalten.';
  } catch (error) { document.querySelector('#slide-archive-message').textContent = error.message; }
  finally { slideArchiveBusy = false; renderSlideArchive(); }
});

function visibleLibrarySlides() {
  const search = document.querySelector('#slide-search').value.trim().toLowerCase();
  const filter = document.querySelector('#slide-filter').value;
  const tag=document.querySelector('#slide-tag-filter').value;
  return scopedSlides().filter(slide => (!search || `${slide.title} ${slide.meta} ${(slide.tags||[]).join(' ')}`.toLowerCase().includes(search)) && (!tag||(slide.tags||[]).includes(tag)) && (filter === 'all' || slide.type === filter));
}

document.querySelector('#slide-select-all').addEventListener('change', event => {
  visibleLibrarySlides().forEach(slide => event.target.checked ? state.selectedSlides.add(slide.id) : state.selectedSlides.delete(slide.id));
  renderSlideLibrary();
});
document.querySelector('#slide-library').addEventListener('change', event => {
  const checkbox = event.target.closest('[data-slide-select]');
  if (!checkbox) return;
  checkbox.checked ? state.selectedSlides.add(checkbox.dataset.slideSelect) : state.selectedSlides.delete(checkbox.dataset.slideSelect);
  renderSlideLibrary();
});

function slideUpdatePayload(slide, name) {
  return {
    name,
    eventId: slide.eventId || undefined,
    orientation: slide.orientation,
    type: slide.type,
    document: slide.document,
    status: slide.status,
    startsAt: slide.startsAt || undefined,
    endsAt: slide.endsAt || undefined,
    tags: slide.tags || [],
    locationIds: slide.locationIds || []
  };
}

async function bulkSlides(action) {
  const slides = [...state.selectedSlides].map(id => state.slides.find(slide => slide.id === id)).filter(Boolean);
  if (!slides.length) return;
  try {
    if (action === 'rename') {
      const renames = [];
      for (const slide of slides) {
        const name = window.prompt(`Neuer Name für „${slide.title}“:`, slide.title);
        if (name === null) continue;
        if (!name.trim()) { showToast('Ein Slide-Name darf nicht leer sein.'); return; }
        if (name.trim() !== slide.title) renames.push({ slide, name: name.trim() });
      }
      for (const item of renames) await apiRequest(`/api/slides/${encodeURIComponent(item.slide.id)}`, { method: 'PUT', body: JSON.stringify(slideUpdatePayload(item.slide, item.name)) });
      if (!renames.length) return;
    } else {
      const label = action === 'duplicate' ? 'duplizieren' : action === 'archive' ? 'archivieren' : 'endgültig löschen';
      if (!window.confirm(`${slides.length} Slide${slides.length === 1 ? '' : 's'} ${label}?`)) return;
      for (const slide of slides) {
        if (action === 'duplicate') await apiRequest(`/api/slides/${encodeURIComponent(slide.id)}/duplicate`, { method: 'POST' });
        else await apiRequest(`/api/slides/${encodeURIComponent(slide.id)}${action === 'delete' ? '/permanent' : ''}`, { method: 'DELETE' });
      }
    }
    state.selectedSlides.clear();
    await loadContent();
    showToast(action === 'rename' ? 'Slide-Namen wurden aktualisiert.' : 'Slide-Aktion wurde ausgeführt.');
  } catch (error) { showToast(error.message); }
}
// Shared tag picker for the editor and additive bulk assignments in every platform.
function uniqueSlideTags(tags) {
  const unique = new Map();
  for (const raw of tags) {
    const tag = String(raw).trim().slice(0, 80);
    const key = tag.toLocaleLowerCase('de-DE');
    if (tag && !unique.has(key)) unique.set(key, tag);
  }
  return [...unique.values()];
}

let slideTagPicker = null;
function renderSlideTagOptions() {
  const picker = slideTagPicker;
  document.querySelector('#slide-tag-options').innerHTML = picker.available.length
    ? picker.available.map(tag => `<label class="toggle-label"><input type="checkbox" value="${escapeHtml(tag)}" ${picker.selected.has(tag) ? 'checked' : ''}> <span>${escapeHtml(tag)}</span></label>`).join('')
    : '<p class="property-note">Noch keine Tags vorhanden. Füge unten einen neuen Tag hinzu.</p>';
}

function openSlideTagPicker(mode) {
  if (state.currentUser?.role === 'viewer') return;
  const ids = mode === 'channels' ? [...retainContentSelection(state.selectedChannels,scopedChannels())] : mode === 'bulk' ? [...retainContentSelection(state.selectedSlides,scopedSlides())] : [];
  if (!['editor','import'].includes(mode) && !ids.length) return;
  const selected = mode === 'import' ? scopedTags([]) : mode === 'editor' ? uniqueSlideTags(scopedTags(tagInput(document.querySelector('#slide-tags').value))) : [];
  const available = uniqueSlideTags([...(state.currentUser?.role==='designer'?[]:['Werbung','Werbung quer','Werbung Hochkant']),...selected, ...scopedTags([...state.slides, ...state.channels].flatMap(item => item.tags || []))]).sort((a, b) => a.localeCompare(b, 'de'));
  slideTagPicker = { mode, ids, available, selected: new Set(available.filter(tag => selected.some(value => value.toLocaleLowerCase('de-DE') === tag.toLocaleLowerCase('de-DE')))), saving: false };
  document.querySelector('#slide-tags-title').textContent = mode !== 'editor' ? 'Tags zuweisen' : 'Tags auswählen';
  document.querySelector('#slide-tags-description').textContent = mode === 'import' ? 'Tags für alle ausgewählten Dateien wählen oder neu anlegen. Werbe-Tags setzen ohne vorhandenes Ablaufdatum sieben Tage. Die Slides werden als Entwürfe erstellt; für die automatische Ausspielung veröffentlichen.' : mode !== 'editor'
    ? `Tags zu ${ids.length} ausgewählten ${mode === 'channels' ? 'Kanälen' : 'Slides'} hinzufügen. Bereits zugewiesene Tags bleiben erhalten.`
    : 'Mehrere Tags auswählen oder neue Tags hinzufügen. Abgewählte Tags werden von dieser Slide entfernt.';
  document.querySelector('#slide-new-tag').value = '';
  document.querySelector('#slide-tags-message').textContent = '';
  renderSlideTagOptions();
  document.querySelector('#slide-tags-dialog').showModal();
}

function addSlidePickerTags() {
  const input = document.querySelector('#slide-new-tag');
  for (const tag of uniqueSlideTags(scopedTags(tagInput(input.value)))) {
    const existing = slideTagPicker.available.find(value => value.toLocaleLowerCase('de-DE') === tag.toLocaleLowerCase('de-DE'));
    if (!existing) slideTagPicker.available.push(tag);
    slideTagPicker.selected.add(existing || tag);
  }
  slideTagPicker.available.sort((a, b) => a.localeCompare(b, 'de'));
  input.value = '';
  renderSlideTagOptions();
}

async function applySlidePickerTags(event) {
  event.preventDefault();
  const picker = slideTagPicker;
  if (!picker || picker.saving) return;
  addSlidePickerTags();
  const tags = [...picker.selected];
  const message = document.querySelector('#slide-tags-message');
  message.textContent = '';
  if (tags.length > 30) { message.textContent = 'Bitte höchstens 30 Tags auswählen.'; return; }
  if (picker.mode === 'import') {
    picker.saving=true;
    const controls=[...document.querySelectorAll('#slide-tags-form input, #slide-tags-form button')];controls.forEach(control=>control.disabled=true);
    try{await createSlidesFromMedia(picker.assets,tags);if(state.lastBulkSlideImportSucceeded)document.querySelector('#slide-tags-dialog').close();}finally{picker.saving=false;controls.forEach(control=>control.disabled=false);}
    return;
  }
  if (picker.mode === 'editor') {
    document.querySelector('#slide-tags').value = tags.join(', ');
    pushEditorHistory();
    scheduleSlideAutosave();
    document.querySelector('#slide-tags-dialog').close();
    return;
  }
  if (!tags.length) { message.textContent = 'Bitte mindestens einen Tag auswählen oder hinzufügen.'; return; }
  picker.saving = true;
  message.textContent = 'Tags werden zugewiesen …';
  const controls = [...document.querySelectorAll('#slide-tags-form input, #slide-tags-form button')];
  controls.forEach(control => { control.disabled = true; });
  let completed = 0;
  try {
    // Fetch current data so an older library snapshot cannot overwrite slide edits.
    const channels = picker.mode === 'channels';
    if(channels)await flushChannelAutosave();
    const result = await licensedRead(channels ? '/api/channels' : '/api/slides');
    const updates = picker.ids.map(id => {
      const slide = (result.data || []).find(item => item.id === id);
      if (!slide) throw new Error(`${channels ? 'Ein ausgewählter Kanal' : 'Eine ausgewählte Slide'} ist nicht mehr verfügbar. Bitte Auswahl aktualisieren.`);
      const merged = uniqueSlideTags([...(slide.tags || []), ...tags]);
      if (merged.length > 30) throw new Error(`„${slide.name}“ hätte mehr als 30 Tags. Bitte weniger Tags auswählen.`);
      return { slide, merged };
    });
    for (const { slide, merged } of updates) {
      await apiRequest(`/api/${channels ? 'channels' : 'slides'}/${encodeURIComponent(slide.id)}`, { method: 'PUT', body: JSON.stringify(channels ? channelUpdatePayload(slide,{tags:merged}) : { ...slideUpdatePayload(slide, slide.name), tags: merged }) });
      picker.ids = picker.ids.filter(id => id !== slide.id);
      completed++;
    }
    document.querySelector('#slide-tags-dialog').close();
    showToast(`Tags wurden ${completed} ${channels ? 'Kanal/Kanälen' : 'Slides'} zugewiesen.`);
  } catch (error) {
    message.textContent = `${completed ? `${completed} ${picker.mode === 'channels' ? 'Kanäle' : 'Slides'} gespeichert. ` : ''}${error.message}`;
  } finally {
    picker.saving = false;
    controls.forEach(control => { control.disabled = false; });
    await loadContent();
  }
}

document.querySelector('#slide-select-tags').addEventListener('click', () => openSlideTagPicker('editor'));
document.querySelector('#slide-tags-dialog').addEventListener('cancel',event=>{if(slideTagPicker?.saving)event.preventDefault();});
document.querySelector('#slide-bulk-tags').addEventListener('click', () => openSlideTagPicker('bulk'));
document.querySelector('#slide-add-tag').addEventListener('click', addSlidePickerTags);
document.querySelector('#slide-new-tag').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); addSlidePickerTags(); }
});
document.querySelector('#slide-tag-options').addEventListener('change', event => {
  if (!event.target.matches('input[type="checkbox"]')) return;
  event.target.checked ? slideTagPicker.selected.add(event.target.value) : slideTagPicker.selected.delete(event.target.value);
});
document.querySelector('#slide-tags-form').addEventListener('submit', applySlidePickerTags);
document.querySelector('#slide-tags-dialog').addEventListener('cancel', event => {
  if (slideTagPicker?.saving) event.preventDefault();
});

document.querySelector('#slide-bulk-rename').addEventListener('click', () => bulkSlides('rename'));
document.querySelector('#slide-bulk-duplicate').addEventListener('click', () => bulkSlides('duplicate'));
document.querySelector('#slide-bulk-archive').addEventListener('click', () => bulkSlides('archive'));
document.querySelector('#slide-bulk-delete').addEventListener('click', () => bulkSlides('delete'));

async function openSlideVersions(slide) {
  if (!slide) return;
  const dialog = document.querySelector('#slide-versions-dialog'), list = document.querySelector('#slide-version-list');
  const canEditContent = state.currentUser?.role !== 'viewer';
  document.querySelector('#slide-versions-title').textContent = `Versionen · ${slide.title}`;
  list.innerHTML = '<p class="property-note">Versionen werden geladen …</p>'; dialog.showModal();
  try {
    const result = await apiRequest(`/api/slides/${encodeURIComponent(slide.id)}/versions`);
    list.innerHTML = (result.data || []).map(version => {
      const previewSlide = { ...slide, ratio: version.document.orientation || slide.ratio, type: version.document.type || slide.type, elements: version.document.elements || [], settings: version.document.settings || {} };
      return `<article class="slide-version-card" data-slide-version="${version.version}">${slideThumb(previewSlide)}<span><strong>Version ${version.version}${version.version === slide.currentVersion ? ' · aktuell' : ''}</strong><small>${escapeHtml(new Date(version.createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</small><p>${escapeHtml(version.changeNote || 'Im Slide-Editor gespeichert')}</p></span>${canEditContent ? `<div><button class="button button-secondary" type="button" data-preview-slide-version="${version.version}">Im Editor ansehen</button>${version.version === slide.currentVersion ? '' : `<button class="button button-primary" type="button" data-restore-slide-version="${version.version}">Wiederherstellen</button>`}</div>` : ''}</article>`;
    }).join('') || '<p class="property-note">Noch keine Versionen vorhanden.</p>';
    list.onclick = async event => {
      const preview = event.target.closest('[data-preview-slide-version]'), restore = event.target.closest('[data-restore-slide-version]');
      if (preview) {
        const version = result.data.find(item => item.version === Number(preview.dataset.previewSlideVersion)); if (!version) return;
        dialog.close(); openSlideEditor({ ...slide, ratio: version.document.orientation || slide.ratio, elements: structuredClone(version.document.elements || []), settings: structuredClone(version.document.settings || {}) }); showToast(`Version ${version.version} ist im Editor geöffnet. Beim Speichern entsteht eine neue Version.`);
      }
      if (restore) {
        const number = Number(restore.dataset.restoreSlideVersion); if (!window.confirm(`Version ${number} als neuen aktuellen Stand wiederherstellen?`)) return;
        await apiRequest(`/api/slides/${encodeURIComponent(slide.id)}/versions/${number}/restore`, { method: 'POST' }); dialog.close(); await loadContent(); showToast(`Version ${number} wurde als neuer Stand wiederhergestellt.`);
      }
    };
  } catch (error) { list.innerHTML = `<p class="auth-message">${escapeHtml(error.message)}</p>`; }
}

function updateChannelPreviewFormat() {
  const portrait=document.querySelector('#channel-orientation').value==='portrait';
  document.querySelector('#channel-preview-format').innerHTML=`<strong>Vorschau:</strong> ${portrait?'Hochformat · 1080 × 1920':'Querformat · 1920 × 1080'}`;
}

function renderPlaylist() {
  updateChannelPreviewFormat();
  const playlist = document.querySelector('#channel-playlist');
  if (!playlist) return;
  const canEditContent = ['admin','editor'].includes(state.currentUser?.role);
  const playlistTransitionLabels = { fade: 'Überblenden', slide: 'Wischen', zoom: 'Zoom', none: 'Ohne Übergang' };
  playlist.innerHTML = state.playlist.map((entry, index) => {
    const slide = state.virtualAdvertisingSlides?.get(entry.slideId)||state.slides.find(item => item.id === entry.slideId);
    if (!slide) return '';
    const editable=canEditContent&&!slide.virtual&&!entry.advertisingInterstitial;
    const automaticVideoDuration=String(activeChannel()?.automationKey||'').startsWith('advertising:channel')&&(slide.document?.responsiveLayouts?.[activeChannel()?.orientation]||slide.document?.elements||[]).some(e=>e.type==='video'&&(Number(e.durationSeconds)>0||Number(e.trimEnd)>Number(e.trimStart||0)));
    return `<div class="playlist-item" draggable="${canEditContent&&!entry.advertisingInterstitial}" data-playlist-index="${index}">
      <span class="playlist-order">${index + 1}</span>
      ${slideThumb(slide)}
      <span class="playlist-item-info"><strong>${escapeHtml(slide.title)}</strong><small>${escapeHtml(slideTypeLabels[slide.type])} · ${escapeHtml(slide.meta)}</small>${canEditContent&&!entry.advertisingInterstitial?`<span class="playlist-move-actions"><button type="button" data-playlist-move="${index}" data-move-step="-1" aria-label="${escapeHtml(slide.title)} nach oben verschieben" ${index===0?'disabled':''}>↑</button><button type="button" data-playlist-move="${index}" data-move-step="1" aria-label="${escapeHtml(slide.title)} nach unten verschieben" ${index===state.playlist.length-1?'disabled':''}>↓</button></span>`:''}</span>
      ${editable ? `<label class="transition-field"><span>Übergang danach</span><select data-transition-index="${index}" aria-label="Übergang nach ${escapeHtml(slide.title)}"><option value="inherit" ${!entry.transition || entry.transition === 'inherit' ? 'selected' : ''}>Kanaleinstellung</option><option value="fade" ${entry.transition === 'fade' ? 'selected' : ''}>Überblenden</option><option value="slide" ${entry.transition === 'slide' ? 'selected' : ''}>Wischen</option><option value="zoom" ${entry.transition === 'zoom' ? 'selected' : ''}>Zoom</option><option value="none" ${entry.transition === 'none' ? 'selected' : ''}>Ohne</option></select></label>
      <label class="duration-field"><input type="number" min="${automaticVideoDuration?0.001:3}" max="${automaticVideoDuration?86400:600}" step="${automaticVideoDuration?0.001:1}" ${automaticVideoDuration?'readonly title="Automatisch aus der Videolänge"':''} value="${entry.duration}" data-duration-index="${index}" aria-label="Dauer für ${escapeHtml(slide.title)}"><span>Sek.</span></label>
      <button class="remove-slide" type="button" data-remove-index="${index}" aria-label="${escapeHtml(slide.title)} entfernen">×</button>` : `<span class="playlist-readonly-meta">${entry.advertisingInterstitial?'Zwischenslide · Einstellungen → Werbung · ':slide.virtual?'Automatisch aus Veranstaltung · ':''}${Number(entry.duration)} Sek. · ${escapeHtml(entry.transition && entry.transition !== 'inherit' ? playlistTransitionLabels[entry.transition] || entry.transition : 'Kanalübergang')}</span>`}
    </div>`;
  }).join('');

  const totalDuration = state.playlist.reduce((total, entry) => total + Number(entry.duration), 0);
  document.querySelector('#channel-slide-summary').textContent = state.playlist.length;
  document.querySelector('#channel-duration-summary').textContent = formatDuration(totalDuration);
  document.querySelector('#preview-slide-count').textContent = `${state.playlist.length} Slides im Kanal`;

  KioskyMediaPlacement.hydrate(playlist);
  playlist.querySelectorAll('[data-playlist-move]').forEach(button=>button.addEventListener('click',()=>{
    const from=Number(button.dataset.playlistMove),step=Number(button.dataset.moveStep);let to=from+step;while(to>=0&&to<state.playlist.length&&state.playlist[to].advertisingInterstitial)to+=step;if(to<0||to>=state.playlist.length)return;
    const [moved]=state.playlist.splice(from,1);state.playlist.splice(to,0,moved);commitChannelHistoryStep();saveChannelState();renderPlaylist();playlist.querySelector(`[data-playlist-move="${to}"]:not(:disabled)`)?.focus({preventScroll:true});
  }));
  playlist.querySelectorAll('[data-remove-index]').forEach(button => button.addEventListener('click', () => {
    const removed = state.playlist.splice(Number(button.dataset.removeIndex), 1)[0];
    const slide = state.slides.find(item => item.id === removed.slideId);
    commitChannelHistoryStep();
    saveChannelState({ immediate: true, successMessage: `„${slide ? slide.title : 'Slide'}“ wurde entfernt und gespeichert.` });
    renderPlaylist();
  }));
  playlist.querySelectorAll('[data-duration-index]').forEach(input => input.addEventListener('change', () => {
    state.playlist[Number(input.dataset.durationIndex)].duration = Math.max(3, Number(input.value) || 3);
    commitChannelHistoryStep();
    saveChannelState();
    renderPlaylist();
  }));
  playlist.querySelectorAll('[data-transition-index]').forEach(select => select.addEventListener('change', () => {
    state.playlist[Number(select.dataset.transitionIndex)].transition = select.value;
    commitChannelHistoryStep();
    saveChannelState();
  }));
  playlist.querySelectorAll('.playlist-item').forEach(item => {
    item.addEventListener('dragstart', event => {
      if (!canEditContent) { event.preventDefault(); return; }
      event.dataTransfer.setData('application/x-kiosky-playlist-index', item.dataset.playlistIndex);
      event.dataTransfer.effectAllowed = 'move';
      item.classList.add('dragging');
    });
    item.addEventListener('dragend', () => item.classList.remove('dragging'));
    item.addEventListener('dragover', event => { event.preventDefault(); item.classList.add('drag-over'); });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', event => {
      event.preventDefault();event.stopPropagation();
      item.classList.remove('drag-over');
      if (!canEditContent) return;
      const librarySlides = draggedLibrarySlideIds(event.dataTransfer);
      const destination = Number(item.dataset.playlistIndex);
      if (librarySlides.length) {
        addSlidesToPlaylist(librarySlides, destination);
        return;
      }
      const sourceValue = event.dataTransfer.getData('application/x-kiosky-playlist-index');
      if (sourceValue === '') return;
      const source = Number(sourceValue);
      const [moved] = state.playlist.splice(source, 1);
      state.playlist.splice(source < destination ? destination - 1 : destination, 0, moved);
      commitChannelHistoryStep();
      saveChannelState({ immediate: true, successMessage: 'Die neue Slide-Reihenfolge wurde gespeichert.' });
      renderPlaylist();
    });
  });
}

const playlistDrop = document.querySelector('#playlist-drop');
if (playlistDrop) {
  playlistDrop.addEventListener('dragover', event => { event.preventDefault(); playlistDrop.classList.add('drag-over'); });
  playlistDrop.addEventListener('dragleave', () => playlistDrop.classList.remove('drag-over'));
  playlistDrop.addEventListener('drop', event => {
    event.preventDefault();
    playlistDrop.classList.remove('drag-over');
    const ids = draggedLibrarySlideIds(event.dataTransfer);
    if (ids.length) addSlidesToPlaylist(ids);
  });
  playlistDrop.addEventListener('click', () => document.querySelector('#slide-search').focus());
}

document.querySelector('#slide-search').addEventListener('input', renderSlideLibrary);
document.querySelector('#slide-filter').addEventListener('change', renderSlideLibrary);
document.querySelector('#slide-tag-filter').addEventListener('change',renderSlideLibrary);
const slideDialog = document.querySelector('#slide-dialog');
slideDialog.addEventListener('cancel', event => {
  if (state.editingTemplateId) return;
  event.preventDefault();
  flushSlideAutosave().then(() => slideDialog.close()).catch(() => {});
});
state.editorElements = [];
state.selectedEditorElementId = null;
state.editorSlideSettings = {};
state.showSlideSettings = false;
state.editorAutoDesignOrientation = 'landscape';
state.slideDirty = false;
state.slideAutosaveTimer = null;
state.slideSaveChain = Promise.resolve();
state.slideSaveRevision = 0;
state.slideLastScheduledSnapshot = '';

function defaultSlideSettings() {
  return { background: { mode: 'color', color1: '#17342b', color2: '#315b49', direction: '135deg', imageSrc: '', imageFit: 'cover', imageX: 50, imageY: 50, imageZoom: 100 }, logo: { src: '', position: 'top-left', theme: 'none', scale: 100, naturalWidth: 400, naturalHeight: 160, widthPercent: 20.83 }, clock: { enabled: false, position: 'bottom-right', theme: 'dark', scale: 100 } };
}

function slideDateTimeInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function slideDateTimeIso(value) {
  return value ? new Date(value).toISOString() : undefined;
}

function renderSlideLocationOptions(selectedIds=[]){
  const selected=new Set(selectedIds),container=document.querySelector('#slide-location-options'),summary=document.querySelector('#slide-location-summary');
  if(!container)return;
  container.innerHTML=state.locations.length?state.locations.map(location=>`<label><input type="checkbox" value="${escapeHtml(location.id)}" ${selected.has(location.id)?'checked':''}><span>${escapeHtml(location.name)}</span></label>`).join(''):'<small>Noch keine Standorte angelegt.</small>';
  summary.textContent=selected.size?`${selected.size} ausgewählt`:'Alle';
}

function slideEditorPayload() {
  const title = document.querySelector('#new-slide-title').value.trim();
  if (!title) return null;
  const orientation = document.querySelector('#editor-ratio').value;
  const startsAt = slideDateTimeIso(document.querySelector('#slide-starts-at').value);
  const endsAt = slideDateTimeIso(document.querySelector('#slide-ends-at').value);
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new Error('Das Sichtbar-bis-Datum muss nach dem Start liegen.');
  const canvas = document.querySelector('#slide-editor-canvas');
  const canvasRect = canvas.getBoundingClientRect();
  const designOrientation = canvasRect.height > canvasRect.width ? 'portrait' : 'landscape';
  return {
    name: title,
    eventId: document.querySelector('#slide-event').value || undefined,
    type: state.editorElements.length===1&&state.editorElements[0].type==='web'?'web':'custom',
    orientation,
    status: document.querySelector('#slide-status').value,
    startsAt,
    endsAt,
    tags:scopedTags(tagInput(document.querySelector('#slide-tags').value)),
    locationIds:[...document.querySelectorAll('#slide-location-options input:checked')].map(input=>input.value),
    document: {
      thumbTitle: title,
      thumbSub: orientationLabels[orientation] || 'Querformat',
      designOrientation,
      eventSelection: structuredClone(state.editorEventSelection||{mode:'linked'}),
      settings: structuredClone(state.editorSlideSettings),
      elements: stripOverviewRuntime(state.editorElements).map(element => ({ ...element, src: String(element.src || '').startsWith('blob:') ? '' : element.src }))
    }
  };
}

async function persistSlideEditor() {
  const payload = slideEditorPayload();
  if (!payload) throw new Error('Bitte einen Namen für die Slide eingeben.');
  const idInput = document.querySelector('#slide-edit-id');
  const id = idInput.value;
  const menuCard=state.editingMenuCard&&id?state.slides.find(slide=>slide.id===id):null;
  if(!menuCard&&payload.status==='published'&&state.slides.find(slide=>slide.id===id)?.status!=='published'){const approved=await checkCurrentSlide(true,payload);if(!approved){payload.status='draft';document.querySelector('#slide-status').value='draft';}}
  const result = await apiRequest(menuCard?`/api/menus/${id}/settings`:id ? `/api/slides/${id}` : '/api/slides', { method: id ? 'PUT' : 'POST', body: JSON.stringify(menuCard?{version:menuCard.currentVersion,name:payload.name,orientation:payload.orientation,designOrientation:payload.document.designOrientation,layoutDocument:payload.document}:payload) });
  const endField=document.querySelector('#slide-ends-at');
  if(!payload.endsAt && result.slide.endsAt && !endField.value)endField.value=slideDateTimeInputValue(result.slide.endsAt);
  idInput.value = result.slide.id;
  document.querySelector('#slide-editor-title').textContent = 'Slide bearbeiten';
  document.querySelector('#archive-slide-button').hidden = state.currentUser?.role === 'viewer'||state.editingMenuCard;
  document.querySelector('#duplicate-slide-button').hidden = false;
  document.querySelector('#delete-slide-button').hidden = state.currentUser?.role !== 'admin'||state.editingMenuCard;
  const uiSlide = slideForUi(result.slide);
  const index = state.slides.findIndex(slide => slide.id === uiSlide.id);
  if (index >= 0) state.slides[index] = uiSlide;
  else state.slides.unshift(uiSlide);
  populateContentTagFilters();
  renderSlideLibrary();
  document.querySelector('#slide-count').textContent = scopedSlides().length;
  return uiSlide;
}

function scheduleSlideAutosave(options = {}) {
  const snapshot = editorSnapshot();
  state.editorLastSnapshot = snapshot;
  if (!slideDialog.open || state.editingTemplateId) return false;
  if (snapshot === state.slideLastScheduledSnapshot) return false;
  state.slideLastScheduledSnapshot = snapshot;
  state.slideDirty = true;
  state.slideSaveRevision += 1;
  clearTimeout(state.slideAutosaveTimer);
  setAutosaveStatus('slide', 'pending', 'Speichert in 5 Sekunden …');
  state.slideAutosaveTimer = setTimeout(() => {
    flushSlideAutosave({ successMessage: options.successMessage }).catch(() => {});
  }, 5000);
  return true;
}

async function flushSlideAutosave(options = {}) {
  clearTimeout(state.slideAutosaveTimer);
  state.slideAutosaveTimer = null;
  if (state.editingTemplateId || (!state.slideDirty && !options.force)) return null;
  const revision = state.slideSaveRevision;
  state.slideDirty = false;
  setAutosaveStatus('slide', 'saving', 'Speichert …');
  const operation = state.slideSaveChain.catch(() => {}).then(() => persistSlideEditor());
  state.slideSaveChain = operation;
  try {
    const slide = await operation;
    state.slideLastScheduledSnapshot = editorSnapshot();
    if (state.slideSaveRevision === revision && !state.slideDirty) setAutosaveStatus('slide', 'saved', savedAtLabel());
    if (options.successMessage) showToast(options.successMessage);
    return slide;
  } catch (error) {
    state.slideDirty = true;
    setAutosaveStatus('slide', 'error', 'Speichern fehlgeschlagen');
    if (!options.silent) showToast(`Autosave fehlgeschlagen: ${error.message}`);
    throw error;
  }
}

function editorGeometryReference(){const portrait=document.querySelector('#slide-editor-canvas').dataset.ratio==='portrait';return{width:portrait?1080:1920,height:portrait?1920:1080};}
function geometryAxisSize(key,reference){return ['x','width'].includes(key)?reference.width:reference.height;}
function geometryToInput(value,key,unit,reference){return Number((Number(value)*(unit==='px'?geometryAxisSize(key,reference)/100:1)).toFixed(2));}
function geometryFromInput(value,key,unit,reference){
  if(String(value).trim()===''||!Number.isFinite(Number(value)))return null;
  const axis=geometryAxisSize(key,reference),percent=Number(value)*(unit==='px'?100/axis:1),minimum=['width','height'].includes(key)?100/axis:0;
  return Math.max(minimum,Math.min(100,percent));
}
function syncEditorGeometryFields(element,force=false){
  if(!element)return;const reference=editorGeometryReference(),unit=element.geometryUnit==='px'?'px':'percent';
  document.querySelector('#property-geometry-unit').value=unit;
  document.querySelector('#property-geometry-reference').textContent=`Entwurfsfläche: ${reference.width} × ${reference.height} px. Pixelwerte werden mit der gesamten Slide proportional skaliert.`;
  for(const [key,label] of [['x','X'],['y','Y'],['width','Breite'],['height','Höhe']]){
    const input=document.querySelector('#property-'+key),axis=geometryAxisSize(key,reference);input.min=['width','height'].includes(key)?String(unit==='px'?1:100/axis):'0';input.max=String(unit==='px'?axis:100);input.step='any';input.disabled=Boolean(element.locked);
    document.querySelector(`[data-geometry-label="${key}"]`).textContent=label+' '+(unit==='px'?'px':'%');
    if(force||document.activeElement!==input)input.value=geometryToInput(element[key],key,unit,reference);
  }
}
function changeEditorGeometry(key,input){
  const element=selectedEditorElement();if(!element||element.locked)return;
  const value=geometryFromInput(input.value,key,element.geometryUnit,editorGeometryReference());
  if(value!==null)updateSelectedElement(key,value);
}
function applyEditorOrientation(ratio, designOrientation) {
  const canvas = document.querySelector('#slide-editor-canvas');
  state.editorAutoDesignOrientation = designOrientation === 'portrait' ? 'portrait' : 'landscape';
  canvas.dataset.orientationMode = ratio;
  canvas.dataset.ratio = ratio === 'auto' ? state.editorAutoDesignOrientation : ratio;
  fitEditorPreview();
  syncEditorGeometryFields(selectedEditorElement());
}

function openSlideEditor(slide = null, options = {}) {
  setEditorPreview(false);
  clearTimeout(state.slideAutosaveTimer);
  state.slideDirty = false;
  state.slideLastScheduledSnapshot = '';
  state.editingTemplateId = options.templateId || null;
  state.editingMenuCard=!!options.menuCard;
  document.querySelector('#slide-edit-id').value = slide?.id || '';
  document.querySelector('#slide-editor-title').textContent = state.editingTemplateId ? 'Vorlage bearbeiten' : slide ? 'Slide bearbeiten' : 'Slide erstellen';
  document.querySelector('#new-slide-title').value = options.templateName || slide?.title || 'Neue Slide';
  document.querySelector('[data-action="save-template"]').textContent = state.editingTemplateId ? 'Vorlage aktualisieren' : 'Als Vorlage';
  document.querySelector('#create-slide-button').hidden = Boolean(state.editingTemplateId);
  document.querySelector('#editor-ratio').value = slide?.ratio || 'landscape';
  document.querySelector('#slide-event').value = slide?.eventId || '';
  state.editorEventSelection=structuredClone(slide?.document?.eventSelection||{mode:'linked',room:''});state.editorEventSchedules={};syncEditorEventSource();
  document.querySelector('#slide-status').value = slide?.status || 'draft';
  document.querySelector('#slide-starts-at').value = slideDateTimeInputValue(slide?.startsAt);
  document.querySelector('#slide-ends-at').value = slideDateTimeInputValue(slide?.endsAt);
  document.querySelector('#slide-tags').value=scopedTags(slide?.tags||[]).join(', ');
  renderSlideLocationOptions(slide?.locationIds||[]);
  document.querySelectorAll('.slide-validity-field').forEach(field => { field.hidden = Boolean(state.editingTemplateId)||state.editingMenuCard; });
  for(const id of ['slide-event','slide-status','slide-tags'])document.getElementById(id).closest('.editor-title-field').hidden=state.editingMenuCard;
  document.querySelector('[data-action="save-template"]').hidden=state.editingMenuCard;
  document.querySelector('#archive-slide-button').hidden = !slide || state.currentUser?.role === 'viewer' || state.editingMenuCard;
  document.querySelector('#duplicate-slide-button').hidden = !slide || Boolean(state.editingTemplateId);
  document.querySelector('#delete-slide-button').hidden = !slide || Boolean(state.editingTemplateId) || state.currentUser?.role !== 'admin' || state.editingMenuCard;
  state.editorElements = slide?.elements?.length ? slide.elements.map(element => ({ ...element })) : [createEditorElement('event', 10, 30)];
  state.editorSlideSettings = { ...defaultSlideSettings(), ...(slide?.settings || {}), background: { ...defaultSlideSettings().background, ...(slide?.settings?.background || {}) }, logo: { ...defaultSlideSettings().logo, ...(slide?.settings?.logo || {}) }, clock: { ...defaultSlideSettings().clock, ...(slide?.settings?.clock || {}) } };
  state.showSlideSettings = false;
  state.selectedEditorElementId = state.editorElements[0]?.id || null;
  state.selectedEditorElementIds=new Set(state.selectedEditorElementId?[state.selectedEditorElementId]:[]);
  state.editorUndo=[];state.editorRedo=[];
  applyEditorOrientation(document.querySelector('#editor-ratio').value, slide?.designOrientation);
  renderEditorCanvas();
  setEditorMobilePanel('');
  slideDialog.showModal();
  if(state.editorElements.some(element=>element.type==='event-overview'))refreshOverviewEvents();
  state.editorLastSnapshot = editorSnapshot();
  state.slideLastScheduledSnapshot = state.editorLastSnapshot;
  syncEditorHistoryButtons();
  setAutosaveStatus('slide', state.editingTemplateId ? 'idle' : 'saved', state.editingTemplateId ? 'Vorlage manuell speichern' : slide ? 'Alle Änderungen gespeichert' : 'Autosave aktiv');
}

function createEditorElement(type, x = 12, y = 16) {
  const base = { id: `element-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, x, y, width: 46, height: 20, background: '#315b49', rotation: 0, opacity: 100, padding: 0, radius: 0, fontSizeUnit:'pt', responsiveText:true };
  if(type==='seasonal-overlay')return {...base,decorationEffect:'snow',decorationAnimated:true,decorationSpeed:1,decorationCount:24,background:'transparent',x:0,y:0,width:100,height:100};
  if (type === 'text') return { ...base, text: 'Text durch Doppelklick bearbeiten', fontSize: 42, color: '#ffffff', align: 'left' };
  if (type === 'ticker') return { ...base, text: 'Aktuelle Informationen laufen hier durch das Bild', items: [{ id: `ticker-item-${Date.now()}`, kind: 'text', text: 'Aktuelle Informationen laufen hier durch das Bild' }], fontSize: 34, color: '#ffffff', background: '#17201d', align: 'left', fontWeight: 600, tickerDuration: 15, tickerDirection: 'left', x: 0, y: 82, width: 100, height: 12, padding: 0 };
  if (type === 'weather') return { ...base, weatherMode: 'temperature', fontSize: 32, fontWeight: 600, color: '#ffffff', background: '#315b49', x: 78, y: 6, width: 16, height: 12, padding: 6, radius: 10 };
  if (type === 'qr-code') return { ...base, qrKind: 'link', qrValue: 'https://example.org', wifiSsid: '', wifiPassword: '', wifiEncryption: 'WPA', wifiHidden: false, qrForeground: '#111111', background: '#ffffff', x: 64, y: 18, width: 24, height: 42, padding: 8 };
  if (type === 'countdown') return { ...base, countdownMode: 'daily', countdownDailyTime: '18:00', targetTime: '', prefix: 'Noch ', suffix: '', showSeconds: true, countdownFormat:'hhmmss', countdownEndBehavior:'countup', hideOnEnd:false, fontSize: 52, fontWeight: 700, color: '#ffffff', background: 'transparent', align: 'center', width: 48, height: 18 };
  if (type === 'event') return { ...base, eventHeading:'', event: '', text: '', fontSize: 38, color: '#ffffff', width: 80, height: 32, eventLayoutMode:'rows', eventRows:eventLayoutRowsFromDetails(base) };
  if (type === 'event-stamp') return {...base,text:'AUSVERKAUFT',stampCondition:'sold-out',stampField:'remainingTickets',stampStyle:'outline',color:'#b91c1c',background:'transparent',fontSize:48,fontWeight:800,rotation:-12,x:52,y:14,width:42,height:20};
  if (type === 'event-overview') return {...base,eventCount:6,x:4,y:13,width:92,height:81,background:'transparent',color:'#f8fafc'};
  if (type === 'event-table') {const element={...base,eventHeading:'',eventDetails:['title','subtitle','date','eventStart','eventEnd','venue','room'],eventTableLabels:true,width:80,height:70,fontSize:28,eventLayoutMode:'rows'};element.eventRows=eventLayoutRowsFromDetails(element);return element;}
  if (type === 'event-field') return { ...base, field: 'title', prefix: '', fallback: '–', locked: false, fontSize: 42, color: '#ffffff', width: 58, height: 18 };
  if (type === 'image') return { ...base, src: '', width: 42, height: 46 };
  if (type === 'alert-icon') { const picker=document.querySelector('#alert-icon-picker'),key=picker?.value||'general-warning',alt=picker?.selectedOptions?.[0]?.textContent||'Warnsymbol'; return { ...base, type: 'image', src: assetUrl(`/media/alerts/${key}.svg`), alt, background: 'transparent', width: 24, height: 36 }; }
  if (type === 'video') return { ...base, src: '', muted: true, hideCaptions:true, showControls:false, width: 52, height: 48 };
  if (type === 'wayfinding') return { ...base, x: 0, y: 0, width: 100, height: 100, background: 'transparent', color: '#ffffff', locked: false, logo: { src: '', position: 'top-left' }, clock: { enabled: false, position: 'bottom-right' }, rows: [
    { id: `row-${Date.now()}-1`, separator: false, expandCenter: false, left: { kind: 'arrow', direction: 'right' }, center: { kind: 'text', fontSizeUnit:'pt', responsiveText:true, text: 'Großer Saal', textStyle: 'heading', align: 'left' }, right: { kind: 'text', fontSizeUnit:'pt', responsiveText:true, text: '1. OG', textStyle: 'label', align: 'right' } },
    { id: `row-${Date.now()}-2`, separator: true, expandCenter: false, left: { kind: 'empty' }, center: { kind: 'text', fontSizeUnit:'pt', responsiveText:true, text: 'Foyer', textStyle: 'subheading', align: 'left' }, right: { kind: 'empty' } }
  ] };
  return { ...base, src: 'https://example.org', width: 58, height: 52 };
}

function selectedEditorElement() {
  return state.editorElements.find(element => element.id === state.selectedEditorElementId);
}

function editorElementLabel(element) {
  const type = slideTypeLabels[element.type] || 'Element';
  const detail = element.type==='event' ? element.eventHeading||editorSelectedEvent()?.title||element.event||'Event-Auswahl der Slide' : element.type === 'event-field'
    ? document.querySelector(`#property-event-field option[value="${CSS.escape(element.field || 'title')}"]`)?.textContent
    : element.type === 'image' || element.type === 'video'
      ? state.mediaAssets.find(asset => asset.id === element.mediaAssetId)?.name
      : element.text || element.event || element.alt;
  return { type, detail: String(detail || '').trim().slice(0, 42) };
}

function editorElementsOverlap(element, other) {
  if (!element || !other || element.id === other.id) return false;
  return element.x < other.x + other.width && element.x + element.width > other.x
    && element.y < other.y + other.height && element.y + element.height > other.y;
}

function renderEditorLayers() {
  const list = document.querySelector('#editor-layer-list');
  if (!list) return;
  const selectedIds = state.selectedEditorElementIds || new Set();
  const ordered = state.editorElements.map((element, index) => ({ element, index })).reverse();
  document.querySelector('#editor-layer-count').textContent = String(ordered.length);
  document.querySelector('#editor-mobile-layer-count').textContent = String(ordered.length);
  list.innerHTML = ordered.map(({ element, index }) => {
    const label = editorElementLabel(element);
    const overlapCount = state.editorElements.filter(other => editorElementsOverlap(element, other)).length;
    return `<div class="editor-layer-item ${selectedIds.has(element.id) ? 'is-selected' : ''}" data-layer-id="${escapeHtml(element.id)}">
      <button class="editor-layer-select" type="button" data-layer-select="${escapeHtml(element.id)}" aria-pressed="${selectedIds.has(element.id)}">
        <i>${index + 1}</i><span><strong>${escapeHtml(label.type)}</strong><small>${escapeHtml(label.detail || `Ebene ${index + 1}`)}</small></span>
        ${overlapCount ? `<em title="Überlagert ${overlapCount} weitere Ebene${overlapCount === 1 ? '' : 'n'}">⋂ ${overlapCount}</em>` : ''}
      </button>
      <span class="editor-layer-order">
        <button type="button" data-layer-lock aria-label="${escapeHtml(label.type)} ${element.locked?'entsperren':'sperren'}" title="${element.locked?'Entsperren':'Position sperren'}" aria-pressed="${Boolean(element.locked)}">${element.locked?'🔒':'🔓'}</button>
        <button type="button" data-layer-delete aria-label="${escapeHtml(label.type)}${label.detail?' · '+escapeHtml(label.detail):''} löschen" title="Element löschen">×</button>
        <button type="button" data-layer-direction="1" aria-label="${escapeHtml(label.type)} nach vorne" ${index === state.editorElements.length - 1 ? 'disabled' : ''}>↑</button>
        <button type="button" data-layer-direction="-1" aria-label="${escapeHtml(label.type)} nach hinten" ${index === 0 ? 'disabled' : ''}>↓</button>
      </span>
    </div>`;
  }).join('') || '<p class="editor-layer-empty">Noch keine Elemente eingefügt.</p>';
}

function setEditorMobilePanel(panel = '') {
  ['tools', 'layers', 'properties'].forEach(name => {
    slideDialog.classList.toggle(`mobile-panel-${name}`, panel === name);
    const button = slideDialog.querySelector(`[data-editor-panel-toggle="${name}"]`);
    button?.classList.toggle('is-active', panel === name);
    button?.setAttribute('aria-expanded', String(panel === name));
  });
}

function editorSnapshot(){
  return JSON.stringify({
    elements:structuredClone(state.editorElements),
    eventSelection:structuredClone(state.editorEventSelection||{mode:'linked'}),
    settings:structuredClone(state.editorSlideSettings),
    title:document.querySelector('#new-slide-title').value,
    ratio:document.querySelector('#editor-ratio').value,
    designOrientation:state.editorAutoDesignOrientation,
    eventId:document.querySelector('#slide-event').value,
    status:document.querySelector('#slide-status').value,
    startsAt:document.querySelector('#slide-starts-at').value,
    endsAt:document.querySelector('#slide-ends-at').value,
    tags:document.querySelector('#slide-tags').value,
    locationIds:[...document.querySelectorAll('#slide-location-options input:checked')].map(input=>input.value)
  });
}
function syncEditorHistoryButtons(){
  const undo=document.querySelector('#slide-undo-button'),redo=document.querySelector('#slide-redo-button');
  if(undo)undo.disabled=!state.editorUndo?.length;
  if(redo)redo.disabled=!state.editorRedo?.length;
}
function pushEditorHistory(){
  state.editorUndo=state.editorUndo||[];
  const snapshot=state.editorLastSnapshot||editorSnapshot();
  if(state.editorUndo.at(-1)!==snapshot)state.editorUndo.push(snapshot);
  if(state.editorUndo.length>60)state.editorUndo.shift();
  state.editorRedo=[];
  syncEditorHistoryButtons();
}
function restoreEditorSnapshot(snapshot){
  const value=JSON.parse(snapshot),legacy=Array.isArray(value);
  state.editorElements=structuredClone(legacy?value:value.elements||[]);
  if(!legacy){
    state.editorEventSelection=structuredClone(value.eventSelection||{mode:'linked'});
    state.editorSlideSettings=structuredClone(value.settings||defaultSlideSettings());
    document.querySelector('#new-slide-title').value=value.title||'Neue Slide';
    document.querySelector('#editor-ratio').value=value.ratio||'landscape';
    document.querySelector('#slide-event').value=value.eventId||'';syncEditorEventSource();
    document.querySelector('#slide-status').value=value.status||'draft';
    document.querySelector('#slide-starts-at').value=value.startsAt||'';
    document.querySelector('#slide-ends-at').value=value.endsAt||'';
    document.querySelector('#slide-tags').value=value.tags||'';
    renderSlideLocationOptions(value.locationIds||[]);
    applyEditorOrientation(value.ratio||'landscape',value.designOrientation);
  }
  state.selectedEditorElementIds=new Set();
  state.selectedEditorElementId=null;
  renderEditorCanvas();
  state.editorLastSnapshot=editorSnapshot();
}
function undoEditor(){if(!state.editorUndo?.length)return;state.editorRedo.push(editorSnapshot());restoreEditorSnapshot(state.editorUndo.pop());syncEditorHistoryButtons();scheduleSlideAutosave({successMessage:'Schritt wurde zurückgenommen und nach der Wartezeit gespeichert.'});}
function redoEditor(){if(!state.editorRedo?.length)return;state.editorUndo.push(editorSnapshot());restoreEditorSnapshot(state.editorRedo.pop());syncEditorHistoryButtons();scheduleSlideAutosave({successMessage:'Schritt wurde wiederholt und nach der Wartezeit gespeichert.'});}
function deleteSelectedEditorElements(){const ids=state.selectedEditorElementIds||new Set(state.selectedEditorElementId?[state.selectedEditorElementId]:[]);state.editorElements=state.editorElements.filter(element=>!ids.has(element.id)||element.locked);state.selectedEditorElementIds=new Set();state.selectedEditorElementId=null;renderEditorCanvas();scheduleSlideAutosave({immediate:true,successMessage:'Element wurde entfernt und die Slide gespeichert.'});}

function addEditorElement(type, x, y) {
  pushEditorHistory();
  const element = createEditorElement(type, x, y);
  state.editorElements.push(element);
  state.selectedEditorElementId = element.id;
  state.selectedEditorElementIds=new Set([element.id]);
  state.showSlideSettings = false;
  renderEditorCanvas();
  setEditorMobilePanel('');
  scheduleSlideAutosave({ immediate: true, successMessage: 'Element wurde hinzugefügt und die Slide gespeichert.' });
}

function videoUrlElement(element,value){
  const raw=String(value||'').trim();
  if(!raw||raw.length>2000||/[\u0000-\u001f\u007f]/.test(raw))throw new Error('Bitte eine gültige Video-URL eingeben.');
  let url;try{url=new URL(raw);}catch{throw new Error('Bitte eine vollständige Video-URL mit https:// eingeben.');}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new Error('Nur HTTP-/HTTPS-Links ohne eingebettete Zugangsdaten sind erlaubt.');
  if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com','youtu.be'].includes(url.hostname.toLowerCase())&&!youtubeVideoId(raw))throw new Error('Bitte einen gültigen YouTube-Video-Link verwenden, keinen Kanal oder eine Playlist.');
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(url.hostname.toLowerCase())&&!vimeoVideo(raw))throw new Error('Bitte einen gültigen Vimeo-Video-Link verwenden, keine Profil- oder Übersichtsseite.');
  const next={...element,type:'video',src:url.href};
  for(const key of ['mediaAssetId','trimStart','trimEnd','durationSeconds','mediaNaturalWidth','mediaNaturalHeight','posterSrc'])delete next[key];
  return next;
}
function applyMediaAssetToElement(element, asset) {
  if (!element || !asset) return;
  element.type = asset.type === 'video' ? 'video' : 'image';
  element.mediaAssetId = asset.id;
  element.src = asset.src;
  element.mediaNaturalWidth = Number(asset.metadata?.width)||undefined;
  element.mediaNaturalHeight = Number(asset.metadata?.height)||undefined;
  element.trimStart = asset.metadata?.trimStart || 0;
  element.trimEnd = asset.metadata?.trimEnd;
  element.durationSeconds=Number(asset.metadata?.duration||asset.metadata?.length)||undefined;
}

function addMediaElement(type, x, y) {
  openMediaLibrary(asset => {
    const element = createEditorElement(type, x, y);
    applyMediaAssetToElement(element, asset);
    state.editorElements.push(element);
    state.selectedEditorElementId = element.id;
    state.selectedEditorElementIds=new Set([element.id]);
    state.showSlideSettings = false;
    renderEditorCanvas();
    setEditorMobilePanel('');
    scheduleSlideAutosave({ immediate: true, successMessage: 'Medium wurde hinzugefügt und die Slide gespeichert.' });
  }, type, type === 'video' ? 'Video für die Slide auswählen' : 'Bild für die Slide auswählen');
}

const wayfindingTextStyles = { hero: 'Hero / Haupttitel', heading: 'Überschrift', subheading: 'Unterüberschrift', body: 'Fließtext', subtitle: 'Untertitel', label: 'Label / Zielangabe', note: 'Hinweis / Kleingedrucktes' };
const wayfindingTextSizes = { hero: 'clamp(30px,5vw,82px)', heading: 'clamp(24px,4vw,64px)', subheading: 'clamp(20px,3vw,48px)', body: 'clamp(16px,2.2vw,34px)', subtitle: 'clamp(14px,1.8vw,28px)', label: 'clamp(12px,1.4vw,22px)', note: 'clamp(10px,1.1vw,18px)' };
const directionGlyphs = { up: '↑', down: '↓', left: '←', right: '→', 'up-left': '↖', 'up-right': '↗', 'down-left': '↙', 'down-right': '↘', 'stairs-up-left': '▰↖', 'stairs-up-right': '▰↗', 'stairs-down-left': '▰↙', 'stairs-down-right': '▰↘' };
const arrowAssetSrc = direction => assetUrl(`/media/arrows/${Object.hasOwn(directionGlyphs,direction)?direction:'right'}.svg`);
function countdownPreview(cell, event = null) {
  return countdownText(wayfindingCountdown(cell,event));
}
function automaticContrastColor(settings = state.editorSlideSettings) {
  const background = settings?.background || defaultSlideSettings().background;
  const colors = [background.color1 || '#17342b', background.mode === 'gradient' ? background.color2 || '#315b49' : null].filter(Boolean);
  const luminance = colors.map(hex => { const clean = hex.replace('#', ''); const rgb = [0, 2, 4].map(index => parseInt(clean.slice(index, index + 2), 16) || 0); return rgb.reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0); }).reduce((sum, value) => sum + value, 0) / colors.length;
  return luminance > 145 ? '#111111' : '#ffffff';
}
function rowDisplayColor(row, settings = state.editorSlideSettings) { return row?.colorMode === 'custom' ? row.color || '#ffffff' : automaticContrastColor(settings); }
function wayfindingCellMarkup(cell, color = automaticContrastColor(), event = null) {
  if (!cell || cell.kind === 'empty') return '';
  const colorStyle = `color:${color}`;
  if (cell.kind === 'image') return cell.src ? `<img class="wf-cropped-image" src="${escapeHtml(cell.src)}" alt="" style="object-fit:${escapeHtml(cell.imageFit || 'cover')};object-position:${Number(cell.imageX ?? 50)}% ${Number(cell.imageY ?? 50)}%;transform:scale(${Number(cell.imageZoom || 100) / 100})">` : `<span class="canvas-placeholder">▧<small>Bild wählen</small></span>`;
  if (cell.kind === 'arrow') return `<span class="wf-arrow-image" style="${escapeHtml(colorStyle)};transform:scale(${wayfindingArrowZoom(cell)/100});--arrow-mask:url('${arrowAssetSrc(cell.direction)}')" role="img" aria-label="${escapeHtml(directionGlyphs[cell.direction] || 'Pfeil')}"></span>`;
  if (cell.kind === 'iframe') return cell.src ? `<iframe src="${escapeHtml(safeEmbedUrl(cell.src))}" title="Eingebettete Website"></iframe>` : '<span class="canvas-placeholder">↗<small>Website eintragen</small></span>';
  if (cell.kind === 'countdown') { const present=!countdownHidden(wayfindingCountdown(cell,event)); return `<span class="wf-countdown" ${automaticFontAttributes(cell)} ${hiddenEventValueAttributes(present)} style="${escapeHtml(colorStyle)};${countdownFontStyle(cell)}" data-editor-wayfinding-countdown="${escapeHtml(encodeURIComponent(JSON.stringify(cell)))}">${escapeHtml(cell.prefix || '')}${countdownPreview(cell,event)}${escapeHtml(cell.suffix || '')}</span>`; }
  if (cell.kind === 'event-field') { const presentation=eventFieldPresentation(event,cell.eventField,cell); return `<span class="wf-text" ${automaticFontAttributes(cell)} ${hiddenEventValueAttributes(presentation.present)} style="${escapeHtml(colorStyle)};${textFontStyle(cell,42)}">${escapeHtml(presentation.text)}</span>`; }
  return `<span class="wf-text ${cell.bold ? 'is-bold' : ''} ${cell.underline ? 'is-underlined' : ''}" ${automaticFontAttributes(cell)} style="${escapeHtml(colorStyle)};${textFontStyle(cell,textStylePixels(cell),wayfindingTextSizes[cell.textStyle] || wayfindingTextSizes.body)};text-align:${escapeHtml(cell.align || 'left')};font-weight:${cell.bold || ['hero', 'heading'].includes(cell.textStyle) ? 700 : 400}">${escapeHtml(cell.text || '')}</span>`;
}
function wayfindingMarkup(element, settings = state.editorSlideSettings, event = null) {
  const rows = (element.rows || []).map((row, index) => {
    const rowColor = rowDisplayColor(row, settings), left = wayfindingCellMarkup(row.left, rowColor,event), center = wayfindingCellMarkup(row.center, rowColor,event), right = wayfindingCellMarkup(row.right, rowColor,event);
    const centerClass = !left && !right && row.expandCenter ? ' center-full' : left && !right ? ' center-to-right' : '';
    const cells = centerClass === ' center-full' ? `<div class="wayfinding-cell is-center center-full">${center}</div>` : `${left ? `<div class="wayfinding-cell">${left}</div>` : '<div></div>'}<div class="wayfinding-cell is-center${centerClass}">${center}</div>${right && !centerClass ? `<div class="wayfinding-cell">${right}</div>` : !centerClass ? '<div></div>' : ''}`;
    return `<div class="wayfinding-row ${index && row.separator ? 'has-separator' : ''}" style="color:${escapeHtml(rowColor)}">${cells}</div>`;
  }).join('');
  const logo = element.logo?.src ? `<div class="wayfinding-overlay ${escapeHtml(element.logo.position || 'top-left')} overlay-${escapeHtml(element.logo.theme || 'none')}"><img src="${escapeHtml(element.logo.src)}" alt="Logo"></div>` : '';
  const clock = element.clock?.enabled ? `<div class="wayfinding-overlay wayfinding-clock ${escapeHtml(element.clock.position || 'bottom-right')} is-readable" style="--clock-scale:${overlayClockScale(element.clock)};${fontFamilyStyle(element.clock)}">${overlayClockTime()}</div>` : '';
  return `<div class="wayfinding-canvas" style="--wayfinding-bg:${escapeHtml(element.background || '#17342b')}">${rows}${logo}${clock}</div>`;
}

function slideBackgroundStyle(settings = state.editorSlideSettings) {
  const background = settings?.background || defaultSlideSettings().background;
  if (background.mode === 'image' && background.imageSrc) return `background-image:url('${String(background.imageSrc).replaceAll("'", '%27')}');background-size:${Number(background.imageZoom || 100)}% auto;background-position:${Number(background.imageX ?? 50)}% ${Number(background.imageY ?? 50)}%;background-repeat:no-repeat;background-color:${background.color1 || '#17342b'}`;
  if (background.mode === 'gradient') return `background:linear-gradient(${background.direction || '135deg'},${background.color1 || '#17342b'},${background.color2 || '#315b49'})`;
  return `background:${background.color1 || '#17342b'}`;
}
function slideDecorationsMarkup(settings = state.editorSlideSettings) {
  const logoSettings=settings?.logo||defaultSlideSettings().logo,naturalWidth=Math.max(1,Number(logoSettings.naturalWidth||400)),naturalHeight=Math.max(1,Number(logoSettings.naturalHeight||160)),baseWidth=Math.max(4,Math.min(80,Number(logoSettings.widthPercent||naturalWidth/1920*100))),logoWidth=Math.max(2,Math.min(90,baseWidth*Number(logoSettings.scale||100)/100));
  const logo = logoSettings.src ? `<div class="slide-global-overlay slide-logo ${escapeHtml(logoSettings.position || 'top-left')} overlay-${escapeHtml(logoSettings.theme || 'none')}" style="width:${logoWidth}%;--logo-aspect:${naturalWidth}/${naturalHeight}"><img src="${escapeHtml(logoSettings.src)}" alt="Logo"></div>` : '';
  const clock = settings?.clock?.enabled ? `<div class="slide-global-overlay slide-clock ${escapeHtml(settings.clock.position || 'bottom-right')} clock-${escapeHtml(settings.clock.theme || 'dark')}" style="--clock-scale:${overlayClockScale(settings.clock)};${fontFamilyStyle(settings.clock)}">${overlayClockTime()}</div>` : '';
  return `<div class="slide-global-background" style="${escapeHtml(slideBackgroundStyle(settings))}"></div>${logo}${clock}`;
}

function editorSelectedEvent(now=Date.now()) {
  const linked=state.events.find(item=>item.id===document.querySelector('#slide-event').value)||null;
  const event=selectSlideEvent(state.events,state.editorEventSelection||{},linked,now);
  return event?{...event,scheduleEntries:state.editorEventSchedules?.[event.id]||[]}:null;
}
function syncEditorEventSource() {
  const selection=state.editorEventSelection||{mode:'linked',room:''};
  document.querySelector('#editor-event-auto').checked=['current','today','next'].includes(selection.mode);
  document.querySelector('#editor-event-mode').value=selection.mode==='linked'?'next':selection.mode;
  document.querySelector('#editor-event-options').hidden=selection.mode==='linked';
  document.querySelector('#editor-event-room').value=selection.room||'';
  document.querySelector('#slide-event').disabled=selection.mode!=='linked';
  const event=editorSelectedEvent();
  document.querySelector('#editor-event-resolved').textContent=event?`Vorschau: ${event.title}`:'Keine passende Veranstaltung. Eventfelder bleiben leer.';
  if(event&&!state.editorEventSchedules?.[event.id]) {
    state.editorEventSchedules??={};state.editorEventSchedules[event.id]=[];
    apiRequest(`/api/events/${encodeURIComponent(event.id)}/schedule`).then(result=>{state.editorEventSchedules[event.id]=(result.data||[]).filter(entry=>!['internal','cancelled'].includes(entry.category));if(slideDialog.open){renderEditorCanvas();}}).catch(error=>{delete state.editorEventSchedules[event.id];showToast(error.message);});
  }
}
document.querySelector('#editor-mobile-save').addEventListener('click',()=>document.querySelector(state.editingTemplateId?'[data-action=\"save-template\"]':'#create-slide-button').click());
document.querySelector('#editor-mobile-close').addEventListener('click',()=>document.querySelector('[data-close-dialog=\"slide-dialog\"]').click());
for(const id of ['editor-event-auto','editor-event-mode','editor-event-room'])document.getElementById(id).addEventListener('change',()=>{
  pushEditorHistory();state.editorEventSelection={mode:document.querySelector('#editor-event-auto').checked?document.querySelector('#editor-event-mode').value:'linked',room:document.querySelector('#editor-event-room').value.trim()};syncEditorEventSource();renderEditorCanvas();scheduleSlideAutosave();
});
function editorElementMarkup(element) {
  const event=editorSelectedEvent();
  if(element.type==='seasonal-overlay')return KioskySeasonal.markup(element);
  if(element.type==='event-overview')return eventOverviewMarkup(element,state.events||[]);
  if (element.type === 'wayfinding') return wayfindingMarkup(element,state.editorSlideSettings,event);
  if (element.type === 'ticker') return `<div class="canvas-ticker ${element.tickerDirection==='right'?'is-right':''}" style="--ticker-duration:${Math.max(3,Math.min(60,Number(element.tickerDuration||15)))}s"><div class="ticker-track">${tickerItemsMarkup(element)}</div></div>`;
  if (element.type === 'weather') return weatherElementMarkup(element);
  if (element.type === 'qr-code') return `<div class="canvas-qr-code" ${hiddenEventValueAttributes(element.qrKind!=='event-ticket'||Boolean(eventTicketUrl(event)))}>${eventQrMarkup(element,event)}</div>`;
  if (element.type === 'countdown') { const countdown=resolveEventCountdown(element,event);return `<div class="canvas-countdown" data-editor-countdown="${escapeHtml(encodeURIComponent(JSON.stringify(element.countdownMode==='event'&&(element.hideOnEnd||element.countdownEndBehavior)?countdown:element)))}" ${hiddenEventValueAttributes(!countdownHidden(countdown))}>${escapeHtml(element.prefix || '')}${countdownText(countdown)}${escapeHtml(element.suffix || '')}</div>`; }
  if (element.type === 'image') { const src=element.src||event?.imageUrl||''; return src?mediaContentMarkup(!element.src&&event?.imageEdit?{...element,eventImageEdit:event.imageEdit}:element,src):'<span class="canvas-placeholder" data-event-value-missing="true" aria-hidden="true">▧<small>Bild auswählen</small></span>'; }
  if (element.type === 'video') return element.src ? mediaContentMarkup(element,element.src,true,`${element.muted!==false?'muted':''} autoplay loop`) : '<span class="canvas-placeholder">▶<small>Video auswählen</small></span>';
  if (element.type === 'web') return element.src && element.src !== 'https://example.org' ? `<iframe src="${escapeHtml(safeEmbedUrl(element.src))}" title="Eingebettete Website" loading="lazy"></iframe>` : `<span class="canvas-placeholder">↗<small>${escapeHtml(element.src || 'Website-URL eintragen')}</small></span>`;
  if (element.type === 'event-stamp') return `<div class="canvas-event-stamp">${eventStampMarkup(element,event,true)}</div>`;
  if (element.type === 'event-table') return `<div class="canvas-event-table" ${hiddenEventValueAttributes(Boolean(event))}>${eventTableMarkup(event,element)}</div>`;
  if (element.type === 'event') return `<div class="canvas-event-content" ${hiddenEventValueAttributes(Boolean(event))}>${eventWelcomeBlockMarkup(event,element.event||'Veranstaltung',element)}</div>`;
  if (element.type === 'event-field') { const presentation=eventFieldPresentation(event,element.field,element); return `<div class="${isEventQrField(element.field)?'canvas-qr-code':'canvas-text-content'}" ${hiddenEventValueAttributes(presentation.present)}>${eventFieldContent(event,element)}</div>`; }
  return `<div class="canvas-text-content ${element.type==='text'&&!eventTextVisible(element,event)?'is-condition-inactive':''}" contenteditable="false" spellcheck="true">${element.type==='text'?slideTextMarkup(element):escapeHtml(element.text || '')}</div>`;
}

try{document.querySelector('#editor-snap-enabled').checked=localStorage.getItem('kiosky-editor-snapping')!=='false';}catch{}
document.querySelector('#editor-snap-enabled').addEventListener('change',event=>{try{localStorage.setItem('kiosky-editor-snapping',String(event.target.checked));}catch{}});
function showEditorSnapGuides(canvas,guides={}){
  canvas.querySelector('.editor-snap-guides')?.remove();
  if(guides.x==null&&guides.y==null)return;
  const overlay=document.createElement('div');overlay.className='editor-snap-guides';overlay.setAttribute('aria-hidden','true');
  for(const axis of ['x','y'])if(guides[axis]!=null){const line=document.createElement('i');line.className=`editor-snap-line axis-${axis}`;line.style[axis==='x'?'left':'top']=`calc(${guides[axis]}% - ${guides[axis]===100?1:0}px)`;overlay.append(line);}
  canvas.append(overlay);
}

function selectEditorElement(id,additive=false){
  if(additive){state.selectedEditorElementIds.has(id)?state.selectedEditorElementIds.delete(id):state.selectedEditorElementIds.add(id);}
  else if(!state.selectedEditorElementIds.has(id))state.selectedEditorElementIds=new Set([id]);
  state.selectedEditorElementId=state.selectedEditorElementIds.has(id)?id:[...state.selectedEditorElementIds][0]||null;
  state.showSlideSettings=false;
  const canvas=document.querySelector('#slide-editor-canvas');
  canvas.querySelectorAll('[data-editor-element]').forEach(node=>node.classList.toggle('is-selected',state.selectedEditorElementIds.has(node.dataset.editorElement)));
  renderEditorTransformControls(canvas);renderEditorLayers();syncEditorProperties();
}
function deleteEditorElement(id){
  if(!state.editorElements.some(element=>element.id===id))return;
  pushEditorHistory();state.editorElements=state.editorElements.filter(element=>element.id!==id);
  state.selectedEditorElementIds.delete(id);
  if(state.selectedEditorElementId===id)state.selectedEditorElementId=[...state.selectedEditorElementIds][0]||null;
  renderEditorCanvas();scheduleSlideAutosave({immediate:true,successMessage:'Element wurde entfernt und die Slide gespeichert.'});
}
function toggleEditorElementLock(id){
  const element=state.editorElements.find(item=>item.id===id);if(!element)return;
  pushEditorHistory();element.locked=!element.locked;renderEditorCanvas();scheduleSlideAutosave();
}
function positionEditorTransformControls(canvas){
  const element=selectedEditorElement(),node=element&&canvas.querySelector(`[data-editor-element="${CSS.escape(element.id)}"]`),controls=canvas.querySelector('[data-editor-controls]'),toolbar=canvas.querySelector('[data-editor-toolbar]');
  if(!node||!controls||!toolbar)return;
  const width=Math.max(88,node.offsetWidth),height=Math.max(88,node.offsetHeight);
  controls.classList.toggle('is-small',width!==node.offsetWidth||height!==node.offsetHeight);
  Object.assign(controls.style,{left:Math.max(0,Math.min(canvas.clientWidth-width,node.offsetLeft+(node.offsetWidth-width)/2))+'px',top:Math.max(0,Math.min(canvas.clientHeight-height,node.offsetTop+(node.offsetHeight-height)/2))+'px',width:width+'px',height:height+'px',transform:`rotate(${Number(element.rotation||0)}deg)`});
  const rect=node.getBoundingClientRect(),surface=canvas.getBoundingClientRect();
  toolbar.style.left=Math.max(0,Math.min(surface.width-toolbar.offsetWidth,rect.left-surface.left))+'px';
  const controlRect=controls.getBoundingClientRect(),above=controlRect.top-surface.top-toolbar.offsetHeight-4,below=controlRect.bottom-surface.top+4;
  const viewport=canvas.closest('.editor-stage-wrap')?.getBoundingClientRect(),dialog=canvas.closest('dialog'),header=dialog?.querySelector('.slide-editor-header')?.getBoundingClientRect(),dock=dialog?.querySelector('.editor-mobile-dock')?.getBoundingClientRect();
  const visibleTop=Math.max(0,Math.max(viewport?.top??surface.top,header?.bottom??surface.top)-surface.top),visibleBottom=Math.min(surface.height,(viewport?.bottom??surface.bottom)-surface.top,dock?.height?dock.top-surface.top:surface.height);
  toolbar.style.top=Math.max(visibleTop,Math.min(visibleBottom-toolbar.offsetHeight,above>=visibleTop?above:below+toolbar.offsetHeight<=visibleBottom?below:controlRect.top-surface.top+32))+'px';
  const bar=toolbar.getBoundingClientRect(),overlapsHandle=[...controls.querySelectorAll('[data-editor-resize]')].some(handle=>{const r=handle.getBoundingClientRect();return bar.left<r.right+7&&bar.right>r.left-7&&bar.top<r.bottom+7&&bar.bottom>r.top-7;});
  if(overlapsHandle){const right=controlRect.right-surface.left+12,left=controlRect.left-surface.left-toolbar.offsetWidth-12;if(right+toolbar.offsetWidth<=surface.width)toolbar.style.left=right+'px';else if(left>=0)toolbar.style.left=left+'px';}
}
document.querySelector('.editor-stage-wrap').addEventListener('scroll',()=>positionEditorTransformControls(document.querySelector('#slide-editor-canvas')),{passive:true});
function renderEditorTransformControls(canvas){
  canvas.querySelectorAll('[data-editor-controls],[data-editor-toolbar]').forEach(node=>node.remove());
  const element=selectedEditorElement();if(!element)return;
  const controls=document.createElement('div');controls.className='editor-transform-controls';controls.dataset.editorControls=element.id;
  if(!element.locked)controls.innerHTML=Object.entries({nw:'oben links',n:'oben',ne:'oben rechts',e:'rechts',se:'unten rechts',s:'unten',sw:'unten links',w:'links'}).map(([edge,label])=>`<button type="button" class="resize-handle ${edge}" data-editor-resize="${edge}" aria-label="Größe ändern: ${label}"></button>`).join('');
  const toolbar=document.createElement('div');toolbar.className='editor-transform-toolbar';toolbar.dataset.editorToolbar=element.id;
  toolbar.innerHTML=element.locked?'<button type="button" data-editor-unlock aria-label="Element entsperren" title="Element entsperren">🔒</button>':'<button class="canvas-element-handle" type="button" aria-label="Element verschieben" title="Verschieben">⠿</button><button class="canvas-rotate-handle" type="button" aria-label="Element drehen" title="Drehen">↻</button>';
  toolbar.innerHTML+='<button class="canvas-delete-button" type="button" aria-label="Element löschen" title="Element löschen">×</button>';
  canvas.append(controls,toolbar);positionEditorTransformControls(canvas);
  controls.querySelectorAll('[data-editor-resize]').forEach(handle=>handle.addEventListener('pointerdown',event=>startEditorTransform(event,element,'resize',handle.dataset.editorResize)));
  toolbar.querySelector('.canvas-element-handle')?.addEventListener('pointerdown',event=>startEditorTransform(event,element,'move'));
  toolbar.querySelector('.canvas-rotate-handle')?.addEventListener('pointerdown',event=>startEditorTransform(event,element,'rotate'));
  toolbar.querySelector('[data-editor-unlock]')?.addEventListener('click',()=>toggleEditorElementLock(element.id));
  toolbar.querySelector('.canvas-delete-button').addEventListener('click',()=>deleteEditorElement(element.id));
  for(const overlay of [controls,toolbar])overlay.addEventListener('click',event=>event.stopPropagation());
}
function startEditorTransform(event,element,mode,edge=''){
  if(event.button!==0||event.isPrimary===false||element.locked||state.editorGestureCancel||slideDialog.classList.contains('is-previewing'))return;
  event.preventDefault();event.stopPropagation();
  const canvas=document.querySelector('#slide-editor-canvas'),rect=canvas.getBoundingClientRect(),pointerId=event.pointerId,startX=event.clientX,startY=event.clientY;
  const selected=mode==='move'?state.editorElements.filter(item=>state.selectedEditorElementIds.has(item.id)&&!item.locked):[element];
  const originals=new Map(selected.map(item=>[item.id,{x:item.x,y:item.y,width:item.width,height:item.height,rotation:item.rotation||0}]));
  const visualBox=item=>{const r=canvas.querySelector(`[data-editor-element="${CSS.escape(item.id)}"]`).getBoundingClientRect();return{x:(r.left-rect.left)/rect.width*100,y:(r.top-rect.top)/rect.height*100,width:r.width/rect.width*100,height:r.height/rect.height*100};};
  const box=KioskyEditorAlignment.bounds(selected.map(visualBox)),movingIds=new Set(selected.map(item=>item.id)),others=state.editorElements.filter(item=>!movingIds.has(item.id)).map(visualBox);
  const history={undo:[...(state.editorUndo||[])],redo:[...(state.editorRedo||[])],last:state.editorLastSnapshot};
  const raw=originals.get(element.id),targetNode=canvas.querySelector(`[data-editor-element="${CSS.escape(element.id)}"]`);
  const original={...raw,width:Math.max(raw.width,targetNode.offsetWidth/rect.width*100),height:Math.max(raw.height,targetNode.offsetHeight/rect.height*100)},centerX=rect.left+(original.x+original.width/2)/100*rect.width,centerY=rect.top+(original.y+original.height/2)/100*rect.height;
  const startAngle=Math.atan2(startY-centerY,startX-centerX);let changed=false;
  const capture=event.currentTarget;try{capture.setPointerCapture(pointerId);}catch{}
  const applyMove=createFrameTask(moveEvent=>{
    const dx=moveEvent.clientX-startX,dy=moveEvent.clientY-startY;
    if(!changed&&Math.hypot(dx,dy)<3)return;
    if(!changed){pushEditorHistory();changed=true;}
    if(mode==='move'){
      const movement=KioskyEditorAlignment.move(box,others,dx/rect.width*100,dy/rect.height*100,8/rect.width*100,8/rect.height*100,document.querySelector('#editor-snap-enabled').checked&&!moveEvent.altKey);
      selected.forEach(item=>{const start=originals.get(item.id);item.x=start.x+movement.dx;item.y=start.y+movement.dy;});showEditorSnapGuides(canvas,movement.guides);
    }else if(mode==='resize')Object.assign(element,KioskyEditorAlignment.resize(original,edge,dx,dy,rect.width,rect.height,element.geometryUnit==='px'?{width:100/editorGeometryReference().width,height:100/editorGeometryReference().height}:undefined));
    else element.rotation=((Math.round(original.rotation+(Math.atan2(moveEvent.clientY-centerY,moveEvent.clientX-centerX)-startAngle)*180/Math.PI)%360)+360)%360;
    for(const item of selected){const node=canvas.querySelector(`[data-editor-element="${CSS.escape(item.id)}"]`);Object.assign(node.style,{left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%',transform:`rotate(${Number(item.rotation||0)}deg)`});}
    positionEditorTransformControls(canvas);syncEditorGeometryFields(element,true);document.querySelector('#property-rotation').value=Math.round(Number(element.rotation||0));
  });
  const move=moveEvent=>{if(moveEvent.pointerId===pointerId){moveEvent.preventDefault();applyMove(moveEvent);}};
  const finish=(cancel=false,redraw=true)=>{
    if(cancel){applyMove.cancel();for(const item of selected)Object.assign(item,originals.get(item.id));if(changed){state.editorUndo=history.undo;state.editorRedo=history.redo;state.editorLastSnapshot=history.last;syncEditorHistoryButtons();}}
    else applyMove.flush();
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);window.removeEventListener('blur',cancelGesture);
    try{if(capture.hasPointerCapture(pointerId))capture.releasePointerCapture(pointerId);}catch{}
    state.editorGestureCancel=null;canvas.querySelector('.editor-snap-guides')?.remove();
    if(changed){if(redraw)renderEditorCanvas();scheduleSlideAutosave();}
  };
  const cancelGesture=()=>finish(true),stop=stopEvent=>{if(stopEvent.pointerId===pointerId)finish(stopEvent.type==='pointercancel');};
  state.editorGestureCancel=()=>finish(true,false);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);window.addEventListener('blur',cancelGesture);
}

function renderEditorCanvas() {
  state.editorGestureCancel?.();
  const canvas = document.querySelector('#slide-editor-canvas');
  if(!state.selectedEditorElementIds)state.selectedEditorElementIds=new Set(state.selectedEditorElementId?[state.selectedEditorElementId]:[]);
  const selectedEvent=editorSelectedEvent();
  canvas.innerHTML = slideDecorationsMarkup() + state.editorElements.map((element, index) => {const previewElement=previewTypography(element),selected=state.selectedEditorElementIds.has(element.id),missingEventField=element.type==='event-field'&&!eventFieldPresentation(selectedEvent,element.field,element).present,missingDynamicImage=element.type==='image'&&!element.src&&!selectedEvent?.imageUrl,missingEventBlock=['event','event-table'].includes(element.type)&&!selectedEvent,background=missingEventField||missingDynamicImage||missingEventBlock?'transparent':element.background||'transparent';return`<div class="canvas-element type-${escapeHtml(element.type)} ${selected ? 'is-selected' : ''} ${element.locked?'is-locked':''}" data-editor-element="${escapeHtml(element.id)}" ${automaticFontAttributes(previewElement)} style="left:${element.x}%;top:${element.y}%;width:${element.width}%;height:${element.height}%;z-index:${index + 1};background:${escapeHtml(background)};color:${escapeHtml(element.color || '#ffffff')};${textFontStyle(previewElement,24)};text-align:${escapeHtml(element.align || 'left')};transform:rotate(${Number(element.rotation || 0)}deg);opacity:${Number(element.opacity ?? 100) / 100};padding:${Number(element.padding || 0)}px;border-radius:${Number(element.radius || 0)}px;font-weight:${Number(element.fontWeight || 400)};line-height:${Number(element.lineHeight || 1.08)};letter-spacing:${Number(element.letterSpacing || 0)}px">${editorElementMarkup(previewElement)}</div>`;}).join('');
  KioskyMediaPlacement.hydrate(canvas);
  captureEditorVideoDurations(canvas);
  hydrateWeatherElements(canvas);
  scheduleAutomaticTextFit(canvas);

  canvas.querySelectorAll('.canvas-element').forEach(node=>{
    const element=state.editorElements.find(item=>item.id===node.dataset.editorElement);
    node.addEventListener('pointerdown',event=>{
      if(event.button!==0||event.isPrimary===false||state.editorGestureCancel||slideDialog.classList.contains('is-previewing')||event.target.closest('[contenteditable="true"],button,input,textarea,select'))return;
      selectEditorElement(element.id,event.shiftKey||event.ctrlKey||event.metaKey);
      if(state.selectedEditorElementIds.has(element.id))startEditorTransform(event,element,'move');
    });
    node.addEventListener('click',event=>{event.stopPropagation();if(event.detail===0)selectEditorElement(element.id,event.shiftKey||event.ctrlKey||event.metaKey);});
    const editable=node.querySelector('[contenteditable]');
    if(editable){
      node.addEventListener('dblclick',event=>{event.stopPropagation();selectEditorElement(element.id);editable.contentEditable='true';editable.focus();});
      editable.addEventListener('input',()=>{pushEditorHistory();Object.assign(element,readSlideTextEditor(editable));document.querySelector('#property-text').value=element.text;syncRichTextEditor(element);scheduleSlideAutosave();});
      editable.addEventListener('beforeinput',richTextBeforeInput);
      editable.addEventListener('paste',pasteSlideText);
      editable.addEventListener('drop',event=>event.preventDefault());
      editable.addEventListener('blur',()=>{editable.contentEditable='false';});
    }
    node.querySelectorAll('img,video').forEach(media=>{media.draggable=false;});
  });
  canvas.onclick=event=>{if(event.target!==canvas)return;state.selectedEditorElementId=null;state.selectedEditorElementIds=new Set();state.showSlideSettings=true;renderEditorCanvas();};
  renderEditorTransformControls(canvas);
  renderEditorLayers();
  syncEditorProperties();
}

function wayfindingRowColorControls(row, rowIndex) {
  const mode = row.colorMode || 'auto';
  return `<div class="element-color-controls row-color-controls"><label>Zeilenfarbe <select data-way-row="${rowIndex}" data-way-row-field="colorMode"><option value="auto" ${mode === 'auto' ? 'selected' : ''}>Automatischer Kontrast (${automaticContrastColor() === '#ffffff' ? 'Weiß' : 'Schwarz'})</option><option value="custom" ${mode === 'custom' ? 'selected' : ''}>Eigene Farbe</option></select></label>${mode === 'custom' ? `<label>Farbton <input type="color" data-way-row="${rowIndex}" data-way-row-field="color" value="${escapeHtml(row.color || '#ffffff')}"></label>` : ''}<small>Gilt für Text, Pfeile, Countdown und Trennlinie.</small></div>`;
}
function wayfindingCellConfig(cell, rowIndex, column, label) {
  const kind = cell?.kind || 'empty';
  let detail = '';
  if (kind === 'text') detail = `<input data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="text" value="${escapeHtml(cell.text || '')}" placeholder="Text"><select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="textStyle">${Object.entries(wayfindingTextStyles).map(([value, text]) => `<option value="${value}" ${cell.textStyle === value ? 'selected' : ''}>${text}</option>`).join('')}</select><select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="align"><option value="left" ${cell.align === 'left' ? 'selected' : ''}>Linksbündig</option><option value="center" ${cell.align === 'center' ? 'selected' : ''}>Mittig</option><option value="right" ${cell.align === 'right' ? 'selected' : ''}>Rechtsbündig</option></select><div class="wayfinding-checks"><label><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="bold" ${cell.bold ? 'checked' : ''}> Fett</label><label><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="underline" ${cell.underline ? 'checked' : ''}> Unterstrichen</label></div><label class="toggle-label"><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="autoFontSize" ${cell.autoFontSize?'checked':''}> Schrift automatisch einpassen</label>`;
  if(['text','countdown','event-field'].includes(kind))detail+=`<label>Schriftart <select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="fontId">${fontOptions(cell.fontId||'','Wie Element')}</select></label>`;
  if (kind === 'arrow') detail = `<select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="direction">${Object.entries(directionGlyphs).map(([value, glyph]) => `<option value="${value}" ${cell.direction === value ? 'selected' : ''}>${glyph} ${value.replaceAll('-', ' ')}</option>`).join('')}</select><label class="range-field"><span>Pfeil-Zoom · ${wayfindingArrowZoom(cell)} %</span><input type="range" min="10" max="250" step="5" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="arrowZoom" value="${wayfindingArrowZoom(cell)}" aria-label="Pfeil-Zoom ${label}"></label>`;
  if (kind === 'image') detail = `<button class="mini-button" type="button" data-way-media="${rowIndex}:${column}">${cell.src ? 'Bild ersetzen' : 'Aus Mediathek wählen'}</button><select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="imageFit"><option value="cover" ${cell.imageFit !== 'contain' ? 'selected' : ''}>Zuschneiden / füllen</option><option value="contain" ${cell.imageFit === 'contain' ? 'selected' : ''}>Vollständig einpassen</option></select><label class="range-field">Zoom (${Number(cell.imageZoom || 100)} %) <input type="range" min="10" max="250" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="imageZoom" value="${Number(cell.imageZoom || 100)}"></label><label class="range-field">Horizontal <input type="range" min="0" max="100" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="imageX" value="${Number(cell.imageX ?? 50)}"></label><label class="range-field">Vertikal <input type="range" min="0" max="100" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="imageY" value="${Number(cell.imageY ?? 50)}"></label>`;
  if (kind === 'countdown') detail = `<select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="targetSource"><option value="manual" ${!['event','daily'].includes(cell.targetSource) ? 'selected' : ''}>Manuelle Zielzeit</option><option value="event" ${cell.targetSource === 'event' ? 'selected' : ''}>Zeit aus Veranstaltung</option><option value="daily" ${cell.targetSource === 'daily' ? 'selected' : ''}>Täglich zu einer Uhrzeit</option></select>${cell.targetSource === 'event' ? `<select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="eventField">${eventTimeFieldOptions(cell.eventField)}</select>` : cell.targetSource === 'daily' ? `<label class="form-field"><span>Tägliche Zielzeit</span><input type="time" step="60" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="dailyTime" value="${escapeHtml(cell.dailyTime || '12:00')}"></label>` : `<input type="datetime-local" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="targetTime" value="${escapeHtml(cell.targetTime || '')}">`}<input data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="prefix" value="${escapeHtml(cell.prefix || '')}" placeholder="Text davor, z. B. Noch "><input data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="suffix" value="${escapeHtml(cell.suffix || '')}" placeholder="Text danach, z. B. bis zum Einlass">${countdownPresentationControls(cell,key=>`data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="${key}"`)}<label class="form-field"><span>Schriftgröße (pt)</span><input type="number" min="0.5" max="1000" step="0.01" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="fontSize" value="${textFontPoints(cell,68)}"></label><label class="toggle-label"><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="autoFontSize" ${cell.autoFontSize?'checked':''}> Schrift automatisch einpassen</label>`;
  if (kind === 'event-field') detail = `<select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="eventField">${eventTimeFieldOptions(cell.eventField)}</select><input data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="prefix" value="${escapeHtml(cell.prefix || '')}" placeholder="Text davor"><input data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="fallback" value="${escapeHtml(cell.fallback || '')}" placeholder="Vorlagenplatzhalter · bei fehlendem Wert unsichtbar"><label class="form-field"><span>Schriftgröße (pt)</span><input type="number" min="0.5" max="1000" step="0.01" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="fontSize" value="${textFontPoints(cell,42)}"></label><label class="toggle-label"><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="autoFontSize" ${cell.autoFontSize?'checked':''}> Schrift automatisch einpassen</label>`;
  if(kind==='text') detail+=`<label class="form-field"><span>Schriftgröße (pt)</span><input type="number" min="0.5" max="1000" step="0.01" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="fontSize" value="${textFontPoints(cell,textStylePixels(cell))}"></label>`;
  if(['text','countdown','event-field'].includes(kind)) detail+=`<label class="toggle-label"><input type="checkbox" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="responsiveText" ${cell.responsiveText?'checked':''}> Responsive · proportional zur Slide</label>`;
  if (kind === 'iframe') detail = `<input type="url" data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="src" value="${escapeHtml(cell.src || '')}" placeholder="https://…"><small class="property-note">Die Website muss das Einbetten erlauben.</small>`;
  const kinds = column === 'left' ? [['empty','Frei / leer'],['image','Bild / Icon'],['arrow','Pfeil']] : column === 'right' ? [['empty','Frei / leer'],['image','Bild / Icon'],['arrow','Pfeil'],['text','Text']] : [['empty','Frei / leer'],['text','Formatierter Text'],['image','Bild'],['countdown','Countdown'],['event-field','Veranstaltungszeit'],['iframe','iFrame / Website']];
  return `<div class="wayfinding-cell-config"><label>${label}</label><div><select data-way-row="${rowIndex}" data-way-column="${column}" data-way-field="kind">${kinds.map(([value, text]) => `<option value="${value}" ${kind === value ? 'selected' : ''}>${text}</option>`).join('')}</select>${detail}</div></div>`;
}
function eventTimeFieldOptions(selected) { return [['setupStart','Aufbau / Veranstalter vor Ort'],['admissionStart','Einlass'],['eventStart','Beginn / Start'],['breakStart','Pause von'],['breakEnd','Pause bis'],['eventEnd','Ende']].map(([value, text]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${text}</option>`).join(''); }

function normalizeWayfindingRows(rows) {
  if (rows[0]) rows[0].separator = false;
}

function moveWayfindingRow(rows, sourceIndex, targetIndex) {
  if (sourceIndex < 0 || sourceIndex >= rows.length || targetIndex < 0 || targetIndex >= rows.length || sourceIndex === targetIndex) return false;
  const [row] = rows.splice(sourceIndex, 1);
  rows.splice(targetIndex, 0, row);
  normalizeWayfindingRows(rows);
  return true;
}

function dropWayfindingRow(rows, sourceId, targetId, position) {
  const sourceIndex = rows.findIndex(row => row.id === sourceId);
  let targetIndex = rows.findIndex(row => row.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return false;
  const [row] = rows.splice(sourceIndex, 1);
  if (sourceIndex < targetIndex) targetIndex -= 1;
  if (position === 'after') targetIndex += 1;
  rows.splice(Math.max(0, Math.min(rows.length, targetIndex)), 0, row);
  normalizeWayfindingRows(rows);
  return true;
}

function duplicateWayfindingRow(rows, sourceIndex) {
  const source = rows[sourceIndex];
  if (!source) return false;
  const duplicate = JSON.parse(JSON.stringify(source));
  duplicate.id = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  rows.splice(sourceIndex + 1, 0, duplicate);
  normalizeWayfindingRows(rows);
  return true;
}

function renderWayfindingProperties(element) {
  const panel = document.querySelector('#wayfinding-properties');
  if (element.type !== 'wayfinding') { panel.innerHTML = ''; return; }
  (element.rows || []).forEach((row, index) => { row.id ||= `row-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`; });
  panel.innerHTML = `<div class="wayfinding-config"><div class="wayfinding-global"><strong>Zeilenlayout</strong><p class="property-note">Hintergrund, Logo und Uhrzeit gelten für die gesamte Slide.</p><button class="mini-button" type="button" data-way-action="slide-settings">Slide-Hintergrund & Overlays</button></div>${(element.rows || []).map((row, index) => `<div class="wayfinding-row-config" data-way-row-id="${escapeHtml(row.id)}"><div class="wayfinding-row-head"><div class="wayfinding-row-title" data-way-drag-row="${escapeHtml(row.id)}" title="Zeile ${index + 1} anfassen und verschieben"><strong>Zeile ${index + 1}</strong><button class="wayfinding-row-drag" type="button" data-way-drag-handle aria-label="Zeile ${index + 1} per Drag-and-drop verschieben" title="Anfassen und verschieben"><span aria-hidden="true">⠿</span> Verschieben</button></div><div class="wayfinding-row-actions"><button class="wayfinding-row-move" type="button" data-way-move-row="${index}" data-way-direction="-1" aria-label="Zeile ${index + 1} nach oben verschieben" title="Nach oben" ${index === 0 ? 'disabled' : ''}>↑ <span>Nach oben</span></button><button class="wayfinding-row-move" type="button" data-way-move-row="${index}" data-way-direction="1" aria-label="Zeile ${index + 1} nach unten verschieben" title="Nach unten" ${index === element.rows.length - 1 ? 'disabled' : ''}>↓ <span>Nach unten</span></button><button class="wayfinding-row-duplicate" type="button" data-way-duplicate-row="${index}" aria-label="Zeile ${index + 1} duplizieren" title="Zeile duplizieren">⧉ Duplizieren</button><button class="wayfinding-row-delete" type="button" data-way-delete-row="${index}" ${element.rows.length === 1 ? 'disabled' : ''}>Entfernen</button></div></div>${wayfindingRowColorControls(row, index)}${wayfindingCellConfig(row.left, index, 'left', 'Links · ¼')}${wayfindingCellConfig(row.center, index, 'center', 'Mitte · ½')}${wayfindingCellConfig(row.right, index, 'right', 'Rechts · ¼')}<div class="wayfinding-checks"><label><input type="checkbox" data-way-row-option="separator" data-way-row="${index}" ${index > 0 && row.separator ? 'checked' : ''} ${index === 0 ? 'disabled' : ''}> Trennlinie oben</label><label><input type="checkbox" data-way-row-option="expandCenter" data-way-row="${index}" ${row.expandCenter ? 'checked' : ''}> Mitte bei freien Seiten vollbreit</label></div></div>`).join('')}<button class="button button-secondary" type="button" data-way-action="add-row">＋ Zeile / Spacer hinzufügen</button></div>`;
  panel.oninput = event => {
    const target = event.target, active = selectedEditorElement();
    if (target.dataset.wayField !== 'fontSize' || !active || active.type !== 'wayfinding') return;
    pushEditorHistory();
    const cell = active.rows[Number(target.dataset.wayRow)][target.dataset.wayColumn];
    cell.fontSize = Math.max(.5, Math.min(1000, Number(target.value) || .5));cell.fontSizeUnit='pt';
    scheduleSlideAutosave();
  };
  panel.onchange = event => {
    const target = event.target, active = selectedEditorElement(); if (!active || active.type !== 'wayfinding') return;
    if (target.dataset.wayField === 'fontSize') { renderEditorCanvas(); return; }
    pushEditorHistory();
    if (target.dataset.wayGlobal === 'clock-enabled') active.clock.enabled = target.checked;
    if (target.dataset.wayGlobal === 'clock-position') active.clock.position = target.value;
    if (target.dataset.wayGlobal === 'logo-position') active.logo.position = target.value;
    if (target.dataset.wayRowOption) active.rows[Number(target.dataset.wayRow)][target.dataset.wayRowOption] = target.checked;
    if (target.dataset.wayRowField) active.rows[Number(target.dataset.wayRow)][target.dataset.wayRowField] = target.value;
    if (target.dataset.wayField) {
      const cell = active.rows[Number(target.dataset.wayRow)][target.dataset.wayColumn];
      cell[target.dataset.wayField] = target.type === 'checkbox' ? target.checked : ['range', 'number'].includes(target.type) ? Number(target.value) : target.value;
      if(target.dataset.wayField==='textStyle')Object.assign(cell,{fontSize:textStylePixels(cell)*.75,fontSizeUnit:'pt'});
      if(target.dataset.wayField==='kind'&&['text','countdown','event-field'].includes(target.value))Object.assign(cell,{fontSizeUnit:'pt',responsiveText:true});
      if (target.dataset.wayField === 'kind') Object.assign(cell, target.value === 'text' ? { text: '', textStyle: 'body', fontSize:25.5, align: target.dataset.wayColumn === 'right' ? 'right' : 'left', bold: false, underline: false } : target.value === 'arrow' ? { direction: 'right', arrowZoom: 100 } : target.value === 'image' ? { src: '', imageFit: 'cover', imageZoom: 100, imageX: 50, imageY: 50 } : target.value === 'countdown' ? { targetSource: 'manual', targetTime: '', dailyTime: '12:00', eventField: 'eventStart', prefix: '', suffix: '', showSeconds: true, fontSize: 68 } : target.value === 'event-field' ? { eventField: 'eventStart', prefix: '', fallback: 'Zeit folgt', fontSize: 42 } : target.value === 'iframe' ? { src: '' } : {});
    }
    renderEditorCanvas();
    scheduleSlideAutosave();
  };
  panel.onclick = event => {
    const button = event.target.closest('button'); if (!button) return;
    const active = selectedEditorElement(); if (!active || active.type !== 'wayfinding') return;
    if (button.dataset.wayDragHandle != null) return;
    if (button.dataset.wayAction === 'add-row') { pushEditorHistory(); active.rows.push({ id: `row-${Date.now()}`, separator: active.rows.length > 0, expandCenter: false, colorMode: 'auto', color: '#ffffff', left: { kind: 'empty' }, center: { kind: 'empty' }, right: { kind: 'empty' } }); }
    if (button.dataset.wayAction === 'slide-settings') { state.selectedEditorElementId = null; state.showSlideSettings = true; renderEditorCanvas(); return; }
    if (button.dataset.wayMoveRow != null) {
      const sourceIndex = Number(button.dataset.wayMoveRow), targetIndex = sourceIndex + Number(button.dataset.wayDirection);
      if (targetIndex >= 0 && targetIndex < active.rows.length) { pushEditorHistory(); moveWayfindingRow(active.rows, sourceIndex, targetIndex); }
    }
    if (button.dataset.wayDuplicateRow != null) { pushEditorHistory(); duplicateWayfindingRow(active.rows, Number(button.dataset.wayDuplicateRow)); }
    if (button.dataset.wayDeleteRow != null && active.rows.length > 1) { pushEditorHistory(); active.rows.splice(Number(button.dataset.wayDeleteRow), 1); normalizeWayfindingRows(active.rows); }
    if (button.dataset.wayAction === 'logo') openMediaLibrary(asset => { pushEditorHistory(); active.logo.mediaAssetId = asset.id; active.logo.src = asset.src; renderEditorCanvas(); scheduleSlideAutosave({ immediate: true }); }, 'image', 'Logo für die Wegweisung auswählen');
    if (button.dataset.wayMedia) { const [rowIndex, column] = button.dataset.wayMedia.split(':'); const cell = active.rows[Number(rowIndex)][column]; openMediaLibrary(asset => { pushEditorHistory(); cell.kind = 'image'; cell.mediaAssetId = asset.id; cell.src = asset.src; cell.imageFit ||= 'cover'; cell.imageZoom ||= 100; cell.imageX ??= 50; cell.imageY ??= 50; renderEditorCanvas(); scheduleSlideAutosave({ immediate: true }); }, 'image', 'Bild für die Wegweisung auswählen'); }
    if (!button.dataset.wayMedia && button.dataset.wayAction !== 'logo') { renderEditorCanvas(); scheduleSlideAutosave({ immediate: true }); }
  };
  const clearDropIndicators = () => panel.querySelectorAll('.wayfinding-row-config').forEach(row => row.classList.remove('is-dragging', 'drag-before', 'drag-after'));
  panel.onpointerdown = event => {
    const handle = event.target.closest('[data-way-drag-row]'); if (!handle) return;
    if (event.button != null && event.button !== 0) return;
    const draggedRowId = handle.dataset.wayDragRow, sourceRow = handle.closest('.wayfinding-row-config');
    const startX = event.clientX, startY = event.clientY;
    let isDragging = false, targetRowId = '', dropPosition = 'before';
    handle.setPointerCapture?.(event.pointerId);
    handle.setAttribute('aria-grabbed', 'true');
    event.preventDefault();
    const move = moveEvent => {
      if (!isDragging && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return;
      isDragging = true;
      moveEvent.preventDefault();
      sourceRow.classList.add('is-dragging');
      const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest('.wayfinding-row-config');
      panel.querySelectorAll('.wayfinding-row-config').forEach(row => row.classList.remove('drag-before', 'drag-after'));
      if (!target || target === sourceRow || !panel.contains(target)) { targetRowId = ''; return; }
      const bounds = target.getBoundingClientRect();
      dropPosition = moveEvent.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
      targetRowId = target.dataset.wayRowId;
      target.classList.add(dropPosition === 'before' ? 'drag-before' : 'drag-after');
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      handle.releasePointerCapture?.(event.pointerId);
      handle.setAttribute('aria-grabbed', 'false');
      clearDropIndicators();
      const active = selectedEditorElement();
      if (isDragging && targetRowId && active?.type === 'wayfinding') {
        pushEditorHistory();
        dropWayfindingRow(active.rows, draggedRowId, targetRowId, dropPosition);
        renderEditorCanvas();
        scheduleSlideAutosave({ immediate: true, successMessage: 'Zeilenreihenfolge wurde gespeichert.' });
      }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
}

function imageSourceDimensions(src) {
  return new Promise(resolve=>{const image=new Image();image.onload=()=>resolve({width:image.naturalWidth||400,height:image.naturalHeight||160});image.onerror=()=>resolve({width:400,height:160});image.src=src;});
}

function renderSlideSettingsProperties() {
  const panel=document.querySelector('#slide-settings-properties'),settings=state.editorSlideSettings,background=settings.background,logo=settings.logo;
  panel.innerHTML=`<div class="slide-settings-panel">
    <div class="property-heading"><strong>Slide-Einstellungen</strong></div>
    <section><strong>Hintergrund</strong>
      <label class="form-field"><span>Art</span><select data-slide-setting="background.mode"><option value="color" ${background.mode==='color'?'selected':''}>Einzelfarbe</option><option value="gradient" ${background.mode==='gradient'?'selected':''}>Farbverlauf</option><option value="image" ${background.mode==='image'?'selected':''}>Hintergrundbild</option></select></label>
      <div class="property-row"><label class="form-field"><span>Farbe 1</span><input type="color" data-slide-setting="background.color1" value="${escapeHtml(background.color1||'#17342b')}"></label>${background.mode==='gradient'?`<label class="form-field"><span>Farbe 2</span><input type="color" data-slide-setting="background.color2" value="${escapeHtml(background.color2||'#315b49')}"></label>`:''}</div>
      ${background.mode==='gradient'?`<label class="form-field"><span>Verlaufsrichtung</span><select data-slide-setting="background.direction"><option value="90deg" ${background.direction==='90deg'?'selected':''}>Links → rechts</option><option value="180deg" ${background.direction==='180deg'?'selected':''}>Oben → unten</option><option value="135deg" ${background.direction==='135deg'?'selected':''}>Diagonal ↘</option><option value="45deg" ${background.direction==='45deg'?'selected':''}>Diagonal ↗</option></select></label>`:''}
      ${background.mode==='image'?`<button class="mini-button" type="button" data-slide-media="background">${background.imageSrc?'Hintergrundbild ersetzen':'Hintergrundbild wählen'}</button><label class="range-field">Zoom <input type="range" min="100" max="250" data-slide-setting="background.imageZoom" value="${Number(background.imageZoom||100)}"></label><label class="range-field">Horizontal <input type="range" min="0" max="100" data-slide-setting="background.imageX" value="${Number(background.imageX??50)}"></label><label class="range-field">Vertikal <input type="range" min="0" max="100" data-slide-setting="background.imageY" value="${Number(background.imageY??50)}"></label>`:''}
    </section>
    <section><strong>Logo-Overlay</strong>
      <button class="mini-button" type="button" data-slide-media="logo">${logo.src?'Logo ersetzen':'Logo aus Bibliothek wählen'}</button>${logo.src?'<button class="mini-button" type="button" data-slide-action="remove-logo">Logo entfernen</button>':''}
      ${logo.src?`<p class="property-note">Originaldatei: ${Number(logo.naturalWidth||400)} × ${Number(logo.naturalHeight||160)} px · Seitenverhältnis bleibt erhalten.</p>`:''}
      <label class="form-field"><span>Position</span><select data-slide-setting="logo.position"><option value="top-left" ${logo.position==='top-left'?'selected':''}>Oben links</option><option value="top-right" ${logo.position==='top-right'?'selected':''}>Oben rechts</option><option value="bottom-left" ${logo.position==='bottom-left'?'selected':''}>Unten links</option><option value="bottom-right" ${logo.position==='bottom-right'?'selected':''}>Unten rechts</option></select></label>
      <label class="form-field"><span>Hintergrund</span><select data-slide-setting="logo.theme"><option value="none" ${logo.theme==='none'||!logo.theme?'selected':''}>Kein Hintergrund · transparent</option><option value="light" ${logo.theme==='light'?'selected':''}>Heller Hintergrund</option><option value="dark" ${logo.theme==='dark'?'selected':''}>Dunkler Hintergrund</option></select></label>
      <label class="range-field">Größe proportional · ${Number(logo.scale||100)} %<input type="range" min="10" max="300" step="5" data-slide-setting="logo.scale" value="${Number(logo.scale||100)}"></label>
    </section>
    <section><strong>Uhr-Overlay</strong>
      <label class="toggle-label"><input type="checkbox" data-slide-setting="clock.enabled" ${settings.clock.enabled?'checked':''}> Uhrzeit einblenden</label>
      <p class="property-note">Im Player gilt die Zeitzone des Display-Standorts, ersatzweise die Display-Zeitzone. Die Editorvorschau verwendet Europe/Berlin.</p>
      <label class="range-field"><span>Zoom · <output id="clock-scale-value">${Math.round(overlayClockScale(settings.clock)*100)} %</output></span><input aria-label="Uhr-Overlay Zoom" type="range" min="50" max="300" step="5" data-slide-setting="clock.scale" value="${Math.round(overlayClockScale(settings.clock)*100)}"></label>
      <label class="form-field"><span>Position</span><select data-slide-setting="clock.position"><option value="bottom-right" ${settings.clock.position==='bottom-right'?'selected':''}>Unten rechts</option><option value="bottom-left" ${settings.clock.position==='bottom-left'?'selected':''}>Unten links</option><option value="top-right" ${settings.clock.position==='top-right'?'selected':''}>Oben rechts</option><option value="top-left" ${settings.clock.position==='top-left'?'selected':''}>Oben links</option></select></label>
      <label class="form-field"><span>Schriftart</span><select data-slide-setting="clock.fontId">${fontOptions(settings.clock.fontId||'')}</select></label>
      <label class="form-field"><span>Farbschema</span><select data-slide-setting="clock.theme"><option value="dark" ${settings.clock.theme==='dark'?'selected':''}>Dunkler Hintergrund · weiße Uhrzeit</option><option value="light" ${settings.clock.theme==='light'?'selected':''}>Heller Hintergrund · schwarze Uhrzeit</option><option value="none-light" ${settings.clock.theme==='none-light'?'selected':''}>Kein Hintergrund · weiße Uhrzeit</option><option value="none-dark" ${settings.clock.theme==='none-dark'?'selected':''}>Kein Hintergrund · schwarze Uhrzeit</option></select></label>
    </section>
  </div>`;
  panel.oninput=event=>{const target=event.target;if(target.dataset.slideSetting!=='clock.scale')return;const scale=overlayClockScale({scale:target.value});document.querySelector('#clock-scale-value').textContent=`${Math.round(scale*100)} %`;document.querySelectorAll('#slide-editor-canvas .slide-clock').forEach(clock=>clock.style.setProperty('--clock-scale',scale));};
  panel.onchange=event=>{const target=event.target;if(!target.dataset.slideSetting)return;pushEditorHistory();const[group,field]=target.dataset.slideSetting.split('.');settings[group][field]=target.type==='checkbox'?target.checked:target.type==='range'?Number(target.value):target.value;if(group==='clock'&&field==='scale')panel.oninput(event);else renderEditorCanvas();scheduleSlideAutosave();};
  panel.onclick=event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.slideMedia==='background')openMediaLibrary(asset=>{pushEditorHistory();settings.background.mode='image';settings.background.mediaAssetId=asset.id;settings.background.imageSrc=asset.src;renderEditorCanvas();scheduleSlideAutosave({immediate:true});},'image','Hintergrundbild auswählen');if(button.dataset.slideMedia==='logo')openMediaLibrary(async asset=>{pushEditorHistory();const measured=await imageSourceDimensions(asset.src),width=Number(asset.metadata?.width||measured.width),height=Number(asset.metadata?.height||measured.height);Object.assign(settings.logo,{mediaAssetId:asset.id,src:asset.src,naturalWidth:width,naturalHeight:height,widthPercent:Math.max(4,Math.min(80,width/1920*100)),scale:100,theme:settings.logo.theme||'none'});renderEditorCanvas();scheduleSlideAutosave({immediate:true});},'image','Logo-Overlay auswählen');if(button.dataset.slideAction==='remove-logo'){pushEditorHistory();settings.logo.mediaAssetId='';settings.logo.src='';renderEditorCanvas();scheduleSlideAutosave({immediate:true,successMessage:'Logo wurde entfernt und die Slide gespeichert.'});}};
}

function normalizeTickerItems(element) {
  if (!Array.isArray(element.items) || !element.items.length) element.items = tickerElementItems(element).map(item => ({ ...item, id: item.id || `ticker-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }));
  return element.items;
}

function tickerItemEditorMarkup(item, index, total) {
  let fields = '';
  if (item.kind === 'text') fields = `<label class="form-field"><span>Text</span><textarea rows="2" data-ticker-item-field="text">${escapeHtml(item.text || '')}</textarea></label>`;
  if (item.kind === 'countdown') fields = `<label class="form-field"><span>Ziel</span><select data-ticker-item-field="countdownMode"><option value="daily" ${item.countdownMode !== 'datetime' ? 'selected' : ''}>Täglich</option><option value="datetime" ${item.countdownMode === 'datetime' ? 'selected' : ''}>Datum und Uhrzeit</option></select></label>${item.countdownMode === 'datetime' ? `<label class="form-field"><span>Zeitpunkt</span><input type="datetime-local" data-ticker-item-field="targetTime" value="${escapeHtml(String(item.targetTime || '').slice(0, 16))}"></label>` : `<label class="form-field"><span>Uhrzeit</span><input type="time" data-ticker-item-field="countdownDailyTime" value="${escapeHtml(item.countdownDailyTime || '18:00')}"></label>`}<label class="form-field"><span>Text davor</span><input data-ticker-item-field="prefix" value="${escapeHtml(item.prefix || '')}"></label><label class="form-field"><span>Text danach</span><input data-ticker-item-field="suffix" value="${escapeHtml(item.suffix || '')}"></label>${countdownPresentationControls(item,key=>`data-ticker-item-field="${key}"`)}`;
  if (item.kind === 'qr-code') fields = `<label class="form-field"><span>QR‑Inhalt</span><input data-ticker-item-field="qrValue" value="${escapeHtml(item.qrValue || 'https://example.org')}" placeholder="Link oder Text"></label><div class="property-row"><label class="form-field"><span>Code</span><input type="color" data-ticker-item-field="qrForeground" value="${escapeHtml(item.qrForeground || '#111111')}"></label><label class="form-field"><span>Fläche</span><input type="color" data-ticker-item-field="qrBackground" value="${escapeHtml(item.qrBackground || '#ffffff')}"></label></div>`;
  if (item.kind === 'icon') fields = `<label class="form-field"><span>Icon / Symbol</span><input data-ticker-item-field="icon" value="${escapeHtml(item.icon || '★')}" maxlength="12"></label><label class="form-field"><span>Alternativtext</span><input data-ticker-item-field="label" value="${escapeHtml(item.label || '')}" placeholder="z. B. Information"></label>`;
  const labels = { text: 'Text', countdown: 'Countdown', 'qr-code': 'QR‑Code', icon: 'Icon' };
  return `<article class="ticker-item-card" data-ticker-item-index="${index}"><header><strong>${index + 1}. ${labels[item.kind] || 'Inhalt'}</strong><span><button type="button" data-ticker-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="Nach vorne">↑</button><button type="button" data-ticker-move="1" ${index === total - 1 ? 'disabled' : ''} aria-label="Nach hinten">↓</button><button type="button" data-ticker-remove aria-label="Entfernen">×</button></span></header>${fields}</article>`;
}

function renderTickerProperties(element) {
  const panel = document.querySelector('#ticker-items-editor');
  if (element.type !== 'ticker') { panel.innerHTML = ''; return; }
  const items = normalizeTickerItems(element);
  panel.innerHTML = items.map((item, index) => tickerItemEditorMarkup(item, index, items.length)).join('');
}

function syncEditorProperties() {
  const element = selectedEditorElement();
  document.querySelector('#no-element-selected').hidden = true;
  document.querySelector('#element-properties').hidden = !element;
  document.querySelector('#slide-settings-properties').hidden = false;
  renderSlideSettingsProperties();
  if (!element) return;
  document.querySelector('#property-element-type').textContent = slideTypeLabels[element.type] || 'Element';
  document.querySelectorAll('[data-property-section]').forEach(section => { section.hidden = section.dataset.propertySection !== element.type && !(section.dataset.propertySection==='event'&&element.type==='event-table') && !(section.dataset.propertySection === 'text' && ['event','event-table','event-stamp','event-field','event-overview','ticker','countdown','weather'].includes(element.type)); });
  document.querySelector('#property-text-field').hidden = ['ticker','weather','event','event-table','event-field','event-overview'].includes(element.type);
  const plainTextInput=document.querySelector('#property-text');if(plainTextInput.value!==(element.text||''))plainTextInput.value=element.text||'';
  syncRichTextEditor(element);
  if(element.type==='seasonal-overlay'){const decoration=KioskySeasonal.settings(element);document.querySelector('#property-decoration-effect').value=decoration.effect;document.querySelector('#property-decoration-animated').checked=decoration.animated;document.querySelector('#property-decoration-color').value=decoration.color;document.querySelector('#property-decoration-speed').value=decoration.speed;document.querySelector('#property-decoration-count').value=decoration.count;document.querySelector('#property-decoration-density').hidden=!['snow','stars','lights'].includes(decoration.effect);}
  document.querySelector('#property-font-family').innerHTML=fontOptions(element.fontId||'');document.querySelector('#property-font-family-field').hidden=['image','video','web','seasonal-overlay'].includes(element.type);
  document.querySelector('#property-font-size').value = textFontPoints(element,24);
  document.querySelector('#property-responsive-text').checked=Boolean(element.responsiveText);
  document.querySelector('#property-auto-font-size').checked=Boolean(element.autoFontSize);
  document.querySelector('#property-font-size').disabled=Boolean(element.autoFontSize);
  document.querySelector('#property-color').value = element.color || '#ffffff';
  document.querySelector('#property-event').value = element.event || '';
  renderEventLayoutEditor(element);renderOverviewEditor(element);
  document.querySelector('#property-event-heading').value=element.eventHeading??'Herzlich willkommen zu';
  document.querySelector('#property-overview-count').value=overviewEventCount(element.eventCount);
  if(element.type==='event-overview'){const available=editorOverviewEvents(state.events||[]).length;document.querySelector('#property-overview-status').textContent=`${Math.min(available,overviewEventCount(element.eventCount))} von ${overviewEventCount(element.eventCount)} Karten · ${available} passende kommende Veranstaltungen (bis 50).`;}
  document.querySelector('#property-event-table-labels').checked=element.eventTableLabels!==false;
  document.querySelector('#property-event-table-empty').checked=element.eventTableShowEmpty===true;
  const details=new Set(element.type==='event-table'?eventTableFields(element):eventDetailsForElement(element));document.querySelectorAll('[data-event-detail]').forEach(input=>{input.checked=details.has(input.dataset.eventDetail);});
  for(const field of Object.keys(eventDetailLabels)){
    const row=element.eventDetailSettings?.[field]||{};
    document.querySelector(`[data-event-row-font="${field}"]`).innerHTML=fontOptions(row.fontId||'','Wie Element');
    document.querySelector(`[data-event-row-options="${field}"]`).hidden=!details.has(field);
    document.querySelector(`[data-event-row-align="${field}"]`).value=['left','center','right'].includes(row.align)?row.align:'inherit';
    document.querySelector(`[data-event-row-empty="${field}"]`).value=['collapse','space','placeholder'].includes(row.empty)?row.empty:'inherit';
    document.querySelector(`[data-event-row-placeholder="${field}"]`).value=row.placeholder??'';
    document.querySelector(`[data-event-row-placeholder-label="${field}"]`).hidden=eventDetailOptions(element,field).empty!=='placeholder';
  }
  document.querySelector('#property-event-field').value = element.field || 'title';
  document.querySelector('#property-text-condition-section').hidden=element.type!=='text';
  document.querySelector('#property-text-condition').value=element.eventCondition||'always';
  document.querySelector('#property-text-condition-field').value=element.eventConditionField||'ticketUrl';
  document.querySelector('#property-text-condition-value').value=element.eventConditionValue||'';
  document.querySelector('#property-text-condition-custom').hidden=!String(element.eventCondition||'always').startsWith('field-');
  document.querySelector('#property-text-condition-value').closest('label').hidden=!['field-equals','field-contains'].includes(element.eventCondition);
  document.querySelector('#property-text-condition-state').textContent=eventTextVisible(element,editorSelectedEvent())?'Bedingung erfüllt: Der Text wird angezeigt.':'Bedingung nicht erfüllt: Nur die blasse Editorvorschau ist sichtbar. Ohne passendes Event bleiben bedingte Texte ausgeblendet.';
  document.querySelector('#property-stamp-condition').value=element.stampCondition||'sold-out';
  document.querySelector('#property-stamp-field').value=element.stampField||'remainingTickets';
  document.querySelector('#property-stamp-value').value=element.stampValue||'';
  document.querySelector('#property-stamp-style').value=element.stampStyle||'outline';
  document.querySelector('#property-stamp-text-color').value=element.stampTextColor||'#ffffff';
  document.querySelector('#property-stamp-custom').hidden=!String(element.stampCondition||'sold-out').startsWith('field-');
  document.querySelector('#property-stamp-value').closest('label').hidden=!['field-equals','field-contains'].includes(element.stampCondition);
  document.querySelector('#property-stamp-state').textContent=eventStampVisible(element,editorSelectedEvent())?'Bedingung erfüllt: Der Stempel wird auf dem Player angezeigt.':'Bedingung nicht erfüllt: Die gestrichelte Vorschau wird auf dem Player ausgeblendet.';
  document.querySelector('#property-event-prefix').value = element.prefix || '';
  document.querySelector('#property-event-fallback').value = element.fallback || '';
  document.querySelector('#property-event-locked').checked = Boolean(element.locked);
  const selectedAsset = state.mediaAssets.find(asset => asset.id === element.mediaAssetId);
  document.querySelector('#property-image-selection').textContent = element.type === 'image' ? selectedAsset?.name || (element.src ? 'Bestehendes Bild · bitte bei Bedarf neu zuordnen' : 'Noch kein Bild ausgewählt') : '';
  document.querySelector('#property-video-selection').textContent = element.type === 'video' ? selectedAsset?.name || (element.src ? 'Video per URL verknüpft' : 'Noch kein Video ausgewählt') : '';
  document.querySelector('#property-video-url').value = element.type==='video'?element.src||'':'';
  document.querySelector('#property-video-url-status').textContent=element.type==='video'&&element.src?(youtubeVideoId(element.src)?'YouTube-Video verlinkt. Die Laufzeit folgt der Kanaleinstellung.':'Videoquelle übernommen. Die Datei muss vom Player erreichbar sein.'):'Direkte Videodatei oder YouTube-Video verlinken. Die Datei wird nicht kopiert.';
  document.querySelector('#property-video-hide-captions').checked=element.hideCaptions!==false;
  document.querySelector('#property-video-controls').checked=element.showControls===true;
  document.querySelector('#property-web-url').value = element.type === 'web' ? element.src || '' : '';
  document.querySelector('#property-video-muted').checked = element.muted !== false;
  syncMediaPlacementProperties(element);
  syncEditorGeometryFields(element);
  document.querySelector('#property-background').value = /^#[0-9a-f]{6}$/i.test(element.background || '') ? element.background : '#315b49';
  document.querySelector('#property-background-field').hidden = element.type === 'wayfinding';
  document.querySelector('#property-background-mode').value = !element.background || element.background === 'transparent' ? 'transparent' : 'color';
  document.querySelector('#property-background').disabled = document.querySelector('#property-background-mode').value === 'transparent';
  document.querySelector('#property-rotation').value = element.rotation || 0;
  document.querySelector('#property-opacity').value = element.opacity ?? 100;
  document.querySelector('#property-padding').value = element.padding || 0;
  document.querySelector('#property-radius').value = element.radius || 0;
  document.querySelector('#property-font-weight').value = String(element.fontWeight || 400);
  document.querySelector('#property-line-height').value = element.lineHeight || 1.08;
  document.querySelector('#property-letter-spacing').value = element.letterSpacing || 0;
  document.querySelector('#property-text-align').value = element.align || 'left';
  document.querySelector('#property-ticker-duration').value = Math.max(3, Math.min(60, Number(element.tickerDuration || 15)));
  document.querySelector('#property-ticker-duration-label').textContent = `${document.querySelector('#property-ticker-duration').value} Sekunden je Durchlauf · weniger ist schneller`;
  document.querySelector('#property-ticker-direction').value = element.tickerDirection === 'right' ? 'right' : 'left';
  document.querySelector('#property-qr-kind').value = element.qrKind || 'link';
  document.querySelector('#property-qr-value').value = element.qrValue || '';
  document.querySelector('#property-wifi-ssid').value = element.wifiSsid || '';
  document.querySelector('#property-wifi-password').value = element.wifiPassword || '';
  document.querySelector('#property-wifi-encryption').value = element.wifiEncryption || 'WPA';
  document.querySelector('#property-wifi-hidden').checked = Boolean(element.wifiHidden);
  document.querySelector('#property-qr-foreground').value = element.qrForeground || '#111111';
  const wifiQr = element.type === 'qr-code' && element.qrKind === 'wifi';
  document.querySelector('#property-qr-value-field').hidden = wifiQr||element.qrKind==='event-ticket';
  const dynamicQr=element.type==='qr-code'&&element.qrKind==='event-ticket'||element.type==='event-field'&&isEventQrField(element.field);
  renderQrCaptionEditor(element);
  for(const id of ['property-event-prefix','property-event-fallback'])document.getElementById(id).closest('label').hidden=element.type==='event-field'&&isEventQrField(element.field);
  document.querySelector('#property-event-ticket-note').hidden=!dynamicQr;
  document.querySelector('#property-event-ticket-note').textContent=eventTicketUrl(editorSelectedEvent())?'Bei mehreren Ticketanbietern öffnet der QR-Code die Anbieterauswahl; bei einem Anbieter direkt den Ticketshop. Die Auswahl ist für veröffentlichte Veranstaltungen verfügbar.':'Kein gültiger Ticket-Link für dieses Event. Der QR-Code bleibt auf dem Player ausgeblendet.';
  document.querySelector('#property-qr-wifi-fields').hidden = !wifiQr;
  document.querySelector('#property-countdown-mode').value = element.countdownMode || 'daily';
  document.querySelector('#property-countdown-daily-time').value = element.countdownDailyTime || '18:00';
  document.querySelector('#property-countdown-target').value = String(element.targetTime || '').slice(0, 16);
  document.querySelector('#property-countdown-prefix').value = element.prefix || '';
  document.querySelector('#property-countdown-suffix').value = element.suffix || '';
  document.querySelector('#property-countdown-format').value=countdownFormatValue(element);
  document.querySelector('#property-countdown-hide-on-end').checked=!!element.hideOnEnd;
  document.querySelector('#property-countdown-end-behavior').value=countdownEndBehavior(element);
  document.querySelector('#property-countdown-end-behavior').disabled=!!element.hideOnEnd;
  document.querySelector('#property-countdown-end-behavior option[value=next_day]').hidden=element.countdownMode!=='daily';
  document.querySelector('#property-countdown-daily-field').hidden = ['datetime','event'].includes(element.countdownMode);
  document.querySelector('#property-countdown-datetime-field').hidden = element.countdownMode !== 'datetime';
  document.querySelector('#property-countdown-event-fields').hidden=element.countdownMode!=='event';
  document.querySelector('#property-countdown-event-field').value=element.countdownEventField||'eventStart';
  document.querySelector('#property-countdown-schedule-fields').hidden=element.countdownEventField!=='schedule';
  for(const [id,key] of [['category','countdownScheduleCategory'],['caption','countdownScheduleCaption'],['edge','countdownScheduleEdge']])document.querySelector(`#property-countdown-schedule-${id}`).value=element[key]|| (id==='edge'?'start':'');
  const offset=Number(element.countdownOffsetSeconds)||0;
  document.querySelector('#property-countdown-offset-direction').value=String(offset<0?-1:offset>0?1:(element.countdownOffsetDirection||-1));
  document.querySelector('#property-countdown-offset-minutes').value=Math.floor(Math.abs(offset)/60);
  document.querySelector('#property-countdown-offset-seconds').value=Math.abs(offset)%60;
  document.querySelector('#property-weather-mode').value = element.weatherMode || 'today';
  document.querySelector('#property-weather-location-note').textContent = 'Der Standort wird automatisch vom abspielenden Display übernommen. Ohne Display-Standort erscheint „Bitte Standort wählen“.';
  renderTickerProperties(element);
  renderWayfindingProperties(element);
}

function syncMediaPlacementProperties(element){
  const visible=['image','video'].includes(element.type);document.querySelector('#media-placement-properties').hidden=!visible;
  if(!visible)return;
  const value=KioskyMediaPlacement.settings(element);document.querySelector('#property-media-fit').value=value.fit;
  for(const [id,key] of [['zoom','zoom'],['zoom-number','zoom'],['x','x'],['y','y']])document.querySelector(`#property-media-${id}`).value=value[key];
  for(const key of ['zoom','x','y'])document.querySelector(`#property-media-${key}-value`).textContent=`${value[key]} %`;
}
function refreshMediaPlacement(element){
  const media=document.querySelector(`#slide-editor-canvas [data-editor-element="${CSS.escape(element.id)}"] .placed-media`);
  if(media)KioskyMediaPlacement.apply(media,element);
  syncMediaPlacementProperties(element);scheduleSlideAutosave();
}
for(const [id,key] of [['fit','mediaFit'],['zoom','mediaZoom'],['zoom-number','mediaZoom'],['x','mediaX'],['y','mediaY']]){
  const input=document.querySelector(`#property-media-${id}`);
  input.addEventListener(id==='fit'?'change':'input',()=>{
    const value=id==='fit'?input.value:Math.max(id.startsWith('zoom')?10:0,Math.min(id.startsWith('zoom')?400:100,Number(input.value)||0));
    const element=selectedEditorElement();if(!element||!['image','video'].includes(element.type)||element[key]===value)return;
    if(input.tagName==='SELECT'||input.dataset.mediaHistoryCaptured!=='true')pushEditorHistory();
    if(input.tagName!=='SELECT')input.dataset.mediaHistoryCaptured='true';
    element[key]=value;refreshMediaPlacement(element);
  });
  for(const event of ['change','blur','pointerup','pointercancel'])input.addEventListener(event,()=>delete input.dataset.mediaHistoryCaptured);
}
document.querySelector('#media-placement-reset').addEventListener('click',()=>{
  const element=selectedEditorElement();if(!element||!['image','video'].includes(element.type))return;
  pushEditorHistory();Object.assign(element,{mediaFit:element.menuPdfImage?'contain':'cover',mediaZoom:100,mediaX:50,mediaY:50});refreshMediaPlacement(element);
});

function updateSelectedElement(property, value) {
  const element = selectedEditorElement();
  if (!element) return;
  if (element[property] === value && (property!=='fontSize'||element.fontSizeUnit==='pt')) return;
  pushEditorHistory();
  if(property==='fontSize')element.fontSizeUnit='pt';
  if(property==='field'&&isEventQrField(value)){element.width=24;element.height=document.querySelector('#editor-ratio').value==='portrait'?13.5:42.67;}
  element[property] = value;
  if(property==='text')delete element.textRuns;
  renderEditorCanvas();
  scheduleSlideAutosave();
}

document.querySelectorAll('[data-action="new-slide"]').forEach(button => button.addEventListener('click', () => {
  openTemplateChooser();
}));

document.querySelectorAll('[data-add-element]').forEach(button => {
  button.addEventListener('click', () => ['image', 'video'].includes(button.dataset.addElement) ? addMediaElement(button.dataset.addElement) : addEditorElement(button.dataset.addElement));
  button.addEventListener('dragstart', event => event.dataTransfer.setData('application/x-kiosky-editor-element', button.dataset.addElement));
});
const editorCanvas = document.querySelector('#slide-editor-canvas');
editorCanvas.addEventListener('dragover', event => { event.preventDefault(); editorCanvas.classList.add('drag-over'); });
editorCanvas.addEventListener('dragleave', () => editorCanvas.classList.remove('drag-over'));
editorCanvas.addEventListener('drop', event => {
  event.preventDefault(); editorCanvas.classList.remove('drag-over');
  const type = event.dataTransfer.getData('application/x-kiosky-editor-element');
  if (!type) return;
  const rect = editorCanvas.getBoundingClientRect();
  const x = Math.max(0, ((event.clientX - rect.left) / rect.width) * 100 - 20);
  const y = Math.max(0, ((event.clientY - rect.top) / rect.height) * 100 - 10);
  if (['image', 'video'].includes(type)) addMediaElement(type, x, y);
  else addEditorElement(type, x, y);
});
document.querySelector('#editor-ratio').addEventListener('change', event => {
  pushEditorHistory();
  const previousDesign = editorCanvas.dataset.ratio === 'portrait' ? 'portrait' : 'landscape';
  applyEditorOrientation(event.target.value, previousDesign);
  scheduleSlideAutosave();
});
document.querySelector('#slide-event').addEventListener('change',()=>{pushEditorHistory();syncEditorEventSource();renderEditorCanvas();scheduleSlideAutosave();});
document.querySelector('#slide-status').addEventListener('change',()=>{pushEditorHistory();scheduleSlideAutosave();});
document.querySelector('#slide-starts-at').addEventListener('change',()=>{pushEditorHistory();scheduleSlideAutosave();});
document.querySelector('#slide-ends-at').addEventListener('change',()=>{pushEditorHistory();scheduleSlideAutosave();});
document.querySelector('#slide-tags').addEventListener('input',()=>{pushEditorHistory();scheduleSlideAutosave();});
document.querySelector('#slide-location-options').addEventListener('change',()=>{pushEditorHistory();const selected=[...document.querySelectorAll('#slide-location-options input:checked')].map(input=>input.value);document.querySelector('#slide-location-summary').textContent=selected.length?`${selected.length} ausgewählt`:'Alle';scheduleSlideAutosave();});
document.querySelector('#new-slide-title').addEventListener('input',()=>{pushEditorHistory();scheduleSlideAutosave();});

document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', async () => {
  const dialog = document.querySelector(`#${button.dataset.closeDialog}`);
  if (dialog.id === 'schedule-entry-dialog') { await closeScheduleEntryDialog(); return; }
  if (dialog === slideDialog && !state.editingTemplateId) {
    try { await flushSlideAutosave(); } catch { return; }
  }
  dialog.close();
}));
document.querySelectorAll('[data-command]').forEach(button=>bindRichTextCommand(button,button.dataset.command));
document.querySelectorAll('[data-align]').forEach(button => button.addEventListener('click', () => updateSelectedElement('align', button.dataset.align)));
document.addEventListener('keydown',event=>{if(!slideDialog.open||slideDialog.classList.contains('is-previewing')||document.querySelector('#slide-tags-dialog').open||document.querySelector('#content-package-dialog').open)return;const target=event.target,typing=target?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(target?.tagName);if(typing)return;const command=event.metaKey||event.ctrlKey;if(command&&event.key.toLowerCase()==='z'){event.preventDefault();event.shiftKey?redoEditor():undoEditor();return;}if(command&&event.key.toLowerCase()==='d'){event.preventDefault();const selected=state.editorElements.filter(item=>state.selectedEditorElementIds?.has(item.id));if(!selected.length)return;pushEditorHistory();const copies=selected.map(item=>({...item,id:`element-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,x:Math.min(100-item.width,item.x+3),y:Math.min(100-item.height,item.y+3)}));state.editorElements.push(...copies);state.selectedEditorElementIds=new Set(copies.map(item=>item.id));state.selectedEditorElementId=copies[0].id;renderEditorCanvas();scheduleSlideAutosave({immediate:true,successMessage:'Elemente wurden dupliziert und gespeichert.'});return;}if(['Delete','Backspace'].includes(event.key)){event.preventDefault();pushEditorHistory();deleteSelectedEditorElements();return;}if(event.key==='Escape'){state.selectedEditorElementIds=new Set();state.selectedEditorElementId=null;renderEditorCanvas();return;}if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();pushEditorHistory();const amount=event.shiftKey?2:0.25;state.editorElements.filter(item=>state.selectedEditorElementIds?.has(item.id)&&!item.locked).forEach(item=>{if(event.key==='ArrowLeft')item.x=Math.max(0,item.x-amount);if(event.key==='ArrowRight')item.x=Math.min(100-item.width,item.x+amount);if(event.key==='ArrowUp')item.y=Math.max(0,item.y-amount);if(event.key==='ArrowDown')item.y=Math.min(100-item.height,item.y+amount);});renderEditorCanvas();scheduleSlideAutosave();}});
function fitEditorPreview(){
  if(!slideDialog.open||!slideDialog.classList.contains('is-previewing'))return;
  const stage=slideDialog.querySelector('.editor-stage-wrap'),canvas=document.querySelector('#slide-editor-canvas'),style=getComputedStyle(stage);
  const width=stage.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),height=stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom),ratio=canvas.dataset.ratio==='portrait'?9/16:16/9;
  if(width<=0||height<=0)return;
  const nativeWidth=ratio<1?1080:1920,nativeHeight=ratio<1?1920:1080,scale=Math.min(width/nativeWidth,height/nativeHeight);
  canvas.style.width=nativeWidth+'px';canvas.style.height=nativeHeight+'px';canvas.style.transform='scale('+scale+')';
}
function setEditorPreview(active){
  state.editorGestureCancel?.();slideDialog.classList.toggle('is-previewing',active);
  const button=slideDialog.querySelector('[data-editor-action="preview"]'),canvas=document.querySelector('#slide-editor-canvas');
  button.textContent=active?'Editor anzeigen':'▶ Vorschau';button.setAttribute('aria-pressed',String(active));
  if(active)fitEditorPreview();else{canvas.style.removeProperty('width');canvas.style.removeProperty('height');canvas.style.removeProperty('transform');}
}
const editorPreviewResizeObserver=new ResizeObserver(fitEditorPreview);
editorPreviewResizeObserver.observe(slideDialog.querySelector('.editor-stage-wrap'));
window.addEventListener('resize',fitEditorPreview);
slideDialog.addEventListener('close',()=>setEditorPreview(false));
document.querySelectorAll('[data-editor-action]').forEach(button => button.addEventListener('click', () => {
  const action = button.dataset.editorAction;
  const element = selectedEditorElement();
  if (action === 'preview') { setEditorPreview(!slideDialog.classList.contains('is-previewing')); return; }
  if (action === 'slide-settings') { state.selectedEditorElementId = null; state.showSlideSettings = true; renderEditorCanvas(); return; }
  if (!element) return;
  const index = state.editorElements.indexOf(element);
  if (action === 'delete') {pushEditorHistory();deleteSelectedEditorElements();return;}
  if (action === 'duplicate') {pushEditorHistory(); const copy = { ...structuredClone(element), id: `element-${Date.now()}`, x: Math.min(90, element.x + 4), y: Math.min(90, element.y + 4) }; state.editorElements.push(copy); state.selectedEditorElementId = copy.id;state.selectedEditorElementIds=new Set([copy.id]); }
  if (action === 'forward' && index < state.editorElements.length - 1) {pushEditorHistory();[state.editorElements[index], state.editorElements[index + 1]] = [state.editorElements[index + 1], state.editorElements[index]];}
  if (action === 'backward' && index > 0) {pushEditorHistory();[state.editorElements[index], state.editorElements[index - 1]] = [state.editorElements[index - 1], state.editorElements[index]];}
  renderEditorCanvas();
  scheduleSlideAutosave({ immediate: ['duplicate', 'forward', 'backward'].includes(action) });
}));

document.querySelectorAll('[data-editor-panel-toggle]').forEach(button => button.addEventListener('click', () => {
  const panel = button.dataset.editorPanelToggle;
  setEditorMobilePanel(slideDialog.classList.contains(`mobile-panel-${panel}`) ? '' : panel);
}));
document.querySelectorAll('[data-editor-panel-close]').forEach(button => button.addEventListener('click', () => setEditorMobilePanel('')));
document.querySelector('#editor-layer-list').addEventListener('click', event => {
  const select = event.target.closest('[data-layer-select]');
  const direction = event.target.closest('[data-layer-direction]');
  const row = event.target.closest('[data-layer-id]');
  if (!row) return;
  const id = row.dataset.layerId;
  if(event.target.closest('[data-layer-delete]')){deleteEditorElement(id);return;}
  if(event.target.closest('[data-layer-lock]')){toggleEditorElementLock(id);return;}
  if (select) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      state.selectedEditorElementIds.has(id) ? state.selectedEditorElementIds.delete(id) : state.selectedEditorElementIds.add(id);
    } else {
      state.selectedEditorElementIds = new Set([id]);
    }
    state.selectedEditorElementId = state.selectedEditorElementIds.has(id) ? id : [...state.selectedEditorElementIds][0] || null;
    state.showSlideSettings = false;
    renderEditorCanvas();
    return;
  }
  if (direction) {
    const index = state.editorElements.findIndex(element => element.id === id);
    const target = index + Number(direction.dataset.layerDirection);
    if (index < 0 || target < 0 || target >= state.editorElements.length) return;
    pushEditorHistory();
    [state.editorElements[index], state.editorElements[target]] = [state.editorElements[target], state.editorElements[index]];
    renderEditorCanvas();
    scheduleSlideAutosave({ immediate: true, successMessage: 'Ebenenreihenfolge wurde gespeichert.' });
  }
});

document.querySelector('#event-detail-choices').innerHTML=Object.entries(eventDetailLabels).map(([field,label])=>`<div class="event-detail-choice"><label class="toggle-label"><input type="checkbox" data-event-detail="${field}"> ${escapeHtml(label)}</label><div class="event-detail-row-settings" data-event-row-options="${field}"><label class="form-field"><span>Schriftart</span><select data-event-row-font="${field}">${fontOptions('','Wie Element')}</select></label><label class="form-field"><span>Ausrichtung</span><select data-event-row-align="${field}" aria-label="${escapeHtml(label)}: Ausrichtung"><option value="inherit">Wie Element</option><option value="left">Links</option><option value="center">Zentriert</option><option value="right">Rechts</option></select></label><label class="form-field"><span>Wenn leer</span><select data-event-row-empty="${field}" aria-label="${escapeHtml(label)}: Wenn leer"><option value="inherit">Wie Element</option><option value="collapse">Ausblenden · nachrücken</option><option value="space">Platz freihalten</option><option value="placeholder">Ersatztext anzeigen</option></select></label><label class="form-field event-detail-placeholder" data-event-row-placeholder-label="${field}"><span>Ersatztext</span><input type="text" maxlength="2000" data-event-row-placeholder="${field}" aria-label="${escapeHtml(label)}: Ersatztext" placeholder="–"></label></div></div>`).join('');
document.querySelectorAll('[data-event-detail]').forEach(input=>input.addEventListener('change',()=>{const element=selectedEditorElement();if(!['event','event-table'].includes(element?.type))return;pushEditorHistory();element.eventDetails=[...document.querySelectorAll('[data-event-detail]:checked')].map(input=>input.dataset.eventDetail);renderEditorCanvas();scheduleSlideAutosave();}));
for(const [attribute,key] of [['align','align'],['font','fontId'],['empty','empty'],['placeholder','placeholder']])document.querySelectorAll(`[data-event-row-${attribute}]`).forEach(input=>input.addEventListener(attribute==='placeholder'?'input':'change',()=>{
  const element=selectedEditorElement(),field=input.getAttribute(`data-event-row-${attribute}`);if(!['event','event-table'].includes(element?.type))return;
  pushEditorHistory();element.eventDetails??=eventDetailsForElement(element);element.eventDetailSettings??={};element.eventDetailSettings[field]={...element.eventDetailSettings[field],[key]:input.value};renderEditorCanvas();scheduleSlideAutosave();
}));

let eventLayoutTarget=null,eventLayoutDrag=null,eventLayoutIgnoreClick=0;
function changeEventLayout(change){
  const element=selectedEditorElement();if(!['event','event-table'].includes(element?.type))return;
  pushEditorHistory();change(element);renderEditorCanvas();scheduleSlideAutosave();
}
function eventLayoutInsert(row,token,beforeId=null){
  if(row.tokens.length>=100){showToast('Bitte eine weitere Zeile verwenden: maximal 100 Text-/Feldbausteine pro Zeile.');return;}
  const index=beforeId?row.tokens.findIndex(item=>item.id===beforeId):-1;row.tokens.splice(index<0?row.tokens.length:index,0,token);
}
function eventLayoutTextTokenControls(token,row,rows){
  const label=String(token.text||'').trim()?`Text: ${String(token.text).slice(0,35)}`:'Leerzeichen / Umbruch';
  return `<details class="event-layout-text-chip" data-event-layout-token-id="${escapeHtml(token.id)}"><summary data-event-layout-drag-token="${escapeHtml(token.id)}"><span>${escapeHtml(label)}</span></summary><div class="event-layout-token-actions"><button type="button" class="event-layout-grip" data-event-layout-drag-token="${escapeHtml(token.id)}" aria-label="Textbaustein ziehen">⠿</button><button type="button" class="mini-button" data-event-layout-token-move="-1" aria-label="Text nach links">←</button><button type="button" class="mini-button" data-event-layout-token-move="1" aria-label="Text nach rechts">→</button><button type="button" class="mini-button" data-event-layout-token-delete aria-label="Textbaustein entfernen">×</button></div><label class="form-field"><span>Schriftart</span><select data-event-layout-token-setting="fontId">${fontOptions(token.fontId||'','Wie Element')}</select></label><label class="form-field"><span>Freitext / Trennzeichen</span><textarea rows="2" maxlength="8000" data-event-layout-token-setting="text">${escapeHtml(token.text||'')}</textarea></label><label class="form-field"><span>In Zeile verschieben</span><select data-event-layout-token-target>${rows.map((target,n)=>`<option value="${escapeHtml(target.id)}" ${target.id===row.id?'selected':''}>Zeile ${n+1}</option>`).join('')}</select></label></details>`;
}
function renderQrCaptionEditor(element){
  const panel=document.querySelector('#qr-caption-properties'),enabled=element.type==='qr-code'||element.type==='event-field'&&isEventQrField(element.field);panel.hidden=!enabled;if(!enabled)return;
  if(panel.contains(document.activeElement))return;const signature=JSON.stringify([element.id,element.qrCaption,element.qrCaptionPosition,element.qrCaptionFontSize,element.qrCaptionAlign,element.qrCaptionGap,element.qrCaptionColor,element.qrCaptionFontId]);if(panel.dataset.signature===signature)return;panel.dataset.signature=signature;panel.innerHTML=qrCaptionControls(element,key=>`data-qr-caption-setting="${key}"`);
}
const qrCaptionPanel=document.querySelector('#qr-caption-properties');
qrCaptionPanel.addEventListener('input',event=>{const input=event.target;if(input.matches('input[data-qr-caption-setting],textarea[data-qr-caption-setting]'))updateSelectedElement(input.dataset.qrCaptionSetting,input.type==='number'?Number(input.value):input.value);});
qrCaptionPanel.addEventListener('change',event=>{const input=event.target;if(input.matches('select[data-qr-caption-setting]'))updateSelectedElement(input.dataset.qrCaptionSetting,input.value);});
qrCaptionPanel.addEventListener('focusout',()=>setTimeout(()=>{const element=selectedEditorElement();if(element&&!qrCaptionPanel.contains(document.activeElement))renderQrCaptionEditor(element);},0));
function eventLayoutTokenFormattingControls(token){
  const numeric=(key,label,min,max,placeholder='Wie Element')=>`<label class="form-field"><span>${label}</span><input type="number" min="${min}" max="${max}" step=".05" placeholder="${placeholder}" data-event-layout-token-setting="${key}" value="${escapeHtml(String(token[key]??''))}"></label>`;
  return `<div class="event-layout-grid"><label class="form-field"><span>Schriftart</span><select data-event-layout-token-setting="fontId">${fontOptions(token.fontId||'','Wie Element')}</select></label>${numeric('fontSize','Schriftgröße (pt)',.5,1000)}${numeric('width','Breite (%)',1,100,'Automatisch')}<label class="form-field"><span>Schriftstärke</span><select data-event-layout-token-setting="fontWeight">${[['inherit','Wie Element'],['400','Normal'],['600','Halbfett'],['700','Fett'],['800','Extra fett']].map(([value,label])=>`<option value="${value}" ${String(token.fontWeight||'inherit')===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field"><span>Ausrichtung</span><select data-event-layout-token-setting="align">${[['inherit','Wie Zeile'],['left','Links'],['center','Zentriert'],['right','Rechts']].map(([value,label])=>`<option value="${value}" ${(token.align||'inherit')===value?'selected':''}>${label}</option>`).join('')}</select></label>${numeric('gapBefore','Abstand links (em)',0,6,'0')}${numeric('gapAfter','Abstand rechts (em)',0,6,'0')}${numeric('gapBelow','Abstand unten (em)',0,6,'0')}<label class="form-field"><span>Eigene Textfarbe</span><input type="color" data-event-layout-token-setting="color" value="${/^#[0-9a-f]{6}$/i.test(String(token.color))?token.color:/^#[0-9a-f]{6}$/i.test(String(selectedEditorElement()?.color))?selectedEditorElement().color:'#ffffff'}"></label></div><div class="event-layout-token-actions"><label class="toggle-label"><input type="checkbox" data-event-layout-token-setting="italic" ${token.italic?'checked':''}> Kursiv</label><label class="toggle-label"><input type="checkbox" data-event-layout-token-setting="underline" ${token.underline?'checked':''}> Unterstrichen</label><button type="button" class="mini-button" data-event-layout-token-inherit-color>Farbe vom Element</button></div>${selectedEditorElement()?.type==='event-table'?`<label class="toggle-label"><input type="checkbox" data-event-layout-token-setting="label" ${token.label!==false?'checked':''}> Feldbezeichnung anzeigen</label>`:''}${isEventQrField(token.field)?qrCaptionControls(token,key=>`data-event-layout-token-setting="${key}"`):''}`;
}
function qrCaptionControls(element,attribute){
  return `<fieldset class="qr-caption-controls"><legend>Begleittext am QR-Code</legend><label class="form-field"><span>Schriftart</span><select ${attribute('qrCaptionFontId')}>${fontOptions(element.qrCaptionFontId||'','Wie Element')}</select></label><label class="form-field"><span>Begleittext</span><textarea rows="2" maxlength="2000" ${attribute('qrCaption')}>${escapeHtml(element.qrCaption||'')}</textarea></label><div class="event-layout-grid"><label class="form-field"><span>Position</span><select ${attribute('qrCaptionPosition')}>${[['left','Links'],['right','Rechts'],['top','Darüber'],['bottom','Darunter']].map(([value,label])=>`<option value="${value}" ${(element.qrCaptionPosition||'bottom')===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field"><span>Schriftgröße (pt)</span><input type="number" min=".5" max="300" step=".5" ${attribute('qrCaptionFontSize')} value="${eventLayoutNumber(element.qrCaptionFontSize,18,.5,300)}"></label><label class="form-field"><span>Ausrichtung</span><select ${attribute('qrCaptionAlign')}>${[['left','Links'],['center','Zentriert'],['right','Rechts']].map(([value,label])=>`<option value="${value}" ${(element.qrCaptionAlign||'center')===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field"><span>Abstand (em)</span><input type="number" min="0" max="6" step=".05" ${attribute('qrCaptionGap')} value="${eventLayoutNumber(element.qrCaptionGap,.35,0,6)}"></label><label class="form-field"><span>Textfarbe</span><input type="color" ${attribute('qrCaptionColor')} value="${/^#[0-9a-f]{6}$/i.test(String(element.qrCaptionColor))?element.qrCaptionColor:'#111111'}"></label></div></fieldset>`;
}
function eventLayoutTokenControls(row,rows){return row.tokens.map(token=>token.type!=='field'?eventLayoutTextTokenControls(token,row,rows):!Object.hasOwn(eventDetailLabels,token.field)?'':`<details class="event-layout-chip" data-event-layout-token-id="${escapeHtml(token.id)}"><summary data-event-layout-drag-token="${escapeHtml(token.id)}"><span>${escapeHtml(eventDetailLabels[token.field])}</span></summary><div class="event-layout-token-actions"><button type="button" class="event-layout-grip" data-event-layout-drag-token="${escapeHtml(token.id)}" aria-label="${escapeHtml(eventDetailLabels[token.field])} ziehen">⠿</button><button type="button" class="mini-button" data-event-layout-token-move="-1" aria-label="Feld nach links">←</button><button type="button" class="mini-button" data-event-layout-token-move="1" aria-label="Feld nach rechts">→</button><button type="button" class="mini-button" data-event-layout-token-delete aria-label="Feld entfernen">×</button></div>${eventLayoutTokenFormattingControls(token)}<label class="form-field"><span>Text davor</span><input data-event-layout-token-setting="prefix" maxlength="2000" value="${escapeHtml(token.prefix||'')}"></label><label class="form-field"><span>Text danach</span><input data-event-layout-token-setting="suffix" maxlength="2000" value="${escapeHtml(token.suffix||'')}"></label><label class="form-field"><span>Wenn das Feld leer ist</span><select data-event-layout-token-setting="empty">${[['inherit','Wie bisher'],['collapse','Ausblenden'],['space','Platz freihalten'],['placeholder','Ersatztext']].map(([value,label])=>`<option value="${value}" ${(token.empty||'inherit')===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field"><span>Ersatztext</span><input data-event-layout-token-setting="placeholder" maxlength="2000" value="${escapeHtml(token.placeholder??'–')}"></label><label class="form-field"><span>In Zeile verschieben</span><select data-event-layout-token-target>${rows.map((target,n)=>`<option value="${escapeHtml(target.id)}" ${target.id===row.id?'selected':''}>Zeile ${n+1}</option>`).join('')}</select></label></details>`).join('');}
function renderEventLayoutEditor(element){
  const panel=document.querySelector('#event-layout-panel');panel.hidden=!['event','event-table'].includes(element.type);if(panel.hidden){document.querySelector('#event-detail-choices').closest('fieldset').hidden=false;document.querySelector('#property-event').closest('label').hidden=false;return;}
  const enabled=Array.isArray(element.eventRows)&&element.eventLayoutMode!=='details';
  document.querySelector('#event-detail-choices').closest('fieldset').hidden=enabled;
  document.querySelector('#property-event').closest('label').hidden=enabled;
  const signature=JSON.stringify([element.id,element.eventRows,element.eventLayoutMode,element.eventRowGap,element.eventRowLineHeight,element.eventTableLabels]);
  if(panel.dataset.signature===signature)return;
  const active=document.activeElement;if(eventLayoutDrag||panel.contains(active)&&['INPUT','TEXTAREA'].includes(active.tagName))return;
  panel.dataset.signature=signature;
  if(!enabled){panel.innerHTML='<p class="property-note">Details frei auf Zeilen verteilen, nebeneinander stellen und mit Text kombinieren.</p><button class="button button-secondary" type="button" data-event-layout-enable>Zeilenlayout bearbeiten · Details einzeln gestalten</button>';return;}
  const rows=element.eventRows;
  panel.innerHTML=`<div class="event-layout-toolbar"><strong>Zeilenlayout</strong><button type="button" class="mini-button" data-event-layout-disable>Zur Detail-Liste</button></div><div class="event-layout-grid"><label class="form-field"><span>Zeilenabstand (em)</span><input type="number" min="0" max="6" step=".05" data-event-layout-global="eventRowGap" value="${eventLayoutNumber(element.eventRowGap,.35)}"></label><label class="form-field"><span>Zeilenhöhe</span><input type="number" min=".7" max="4" step=".05" data-event-layout-global="eventRowLineHeight" value="${eventLayoutNumber(element.eventRowLineHeight,1.2,.7,4)}"></label></div><p class="property-note">Platzhalter in Zeilen oder vor andere Platzhalter ziehen. Antippen fügt an der Textauswahl ein. Freitext, Leerzeichen und Trennzeichen direkt ins Zeilenfeld schreiben. 1 em entspricht der Schriftgröße.</p><details class="event-layout-palette"><summary>Eventfelder einfügen</summary><div>${Object.entries(eventDetailLabels).map(([field,label])=>`<button type="button" data-event-layout-add-field="${field}" data-event-layout-drag-field="${field}">${escapeHtml(label)}</button>`).join('')}</div></details><div class="event-layout-insert"><button type="button" class="mini-button" data-event-layout-add-text="Text" data-event-layout-drag-text="Text">Freitext</button><button type="button" class="mini-button" data-event-layout-add-text=" " data-event-layout-drag-text=" ">Leerzeichen</button><button type="button" class="mini-button" data-event-layout-add-text=" · " data-event-layout-drag-text=" · ">Trennzeichen ·</button></div><div class="event-layout-rows">${rows.map((row,index)=>`<article class="event-layout-row-editor" data-event-layout-row-id="${escapeHtml(row.id)}"><header><button type="button" class="event-layout-grip" data-event-layout-drag-row="${escapeHtml(row.id)}" aria-label="Zeile ${index+1} ziehen">⠿</button><strong>Zeile ${index+1}</strong><button type="button" class="mini-button" data-event-layout-row-move="-1" ${index===0?'disabled':''} aria-label="Zeile ${index+1} nach oben">↑</button><button type="button" class="mini-button" data-event-layout-row-move="1" ${index===rows.length-1?'disabled':''} aria-label="Zeile ${index+1} nach unten">↓</button><button type="button" class="mini-button" data-event-layout-row-delete aria-label="Zeile ${index+1} löschen">×</button></header><label class="form-field"><span>Text und Platzhalter</span><textarea rows="3" maxlength="8000" data-event-layout-text aria-label="Zeile ${index+1}: Text und Platzhalter">${escapeHtml(eventLayoutText(row))}</textarea></label><div class="event-layout-chips">${eventLayoutTokenControls(row,rows)}</div><div class="event-layout-grid"><label class="form-field"><span>Ausrichtung</span><select data-event-layout-row-setting="align">${[['inherit','Wie Element'],['left','Links'],['center','Zentriert'],['right','Rechts']].map(([value,label])=>`<option value="${value}" ${(row.align||'inherit')===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field"><span>Schriftgröße (%)</span><input type="number" min="25" max="250" data-event-layout-row-setting="scale" value="${row.scale??100}"></label><label class="form-field"><span>Abstand danach (em)</span><input type="number" min="0" max="6" step=".05" data-event-layout-row-setting="gapAfter" placeholder="Wie Zeilenabstand" value="${row.gapAfter??''}"></label><label class="form-field"><span>Wenn die Zeile leer ist</span><select data-event-layout-row-setting="empty">${[['collapse','Ausblenden · nachrücken'],['space','Zeile freihalten'],['placeholder','Ersatztext']].map(([value,label])=>`<option value="${value}" ${(row.empty||'collapse')===value?'selected':''}>${label}</option>`).join('')}</select></label></div><label class="form-field"><span>Ersatztext der Zeile</span><input maxlength="2000" data-event-layout-row-setting="emptyText" value="${escapeHtml(row.emptyText||'')}"></label></article>`).join('')}</div><button type="button" class="button button-secondary" data-event-layout-add-row>＋ Zeile hinzufügen</button>`;
}
function eventLayoutFindInputContext(target){const element=selectedEditorElement(),row=element?.eventRows?.find(row=>row.id===target.closest('[data-event-layout-row-id]')?.dataset.eventLayoutRowId),token=row?.tokens.find(token=>token.id===target.closest('[data-event-layout-token-id]')?.dataset.eventLayoutTokenId);return{element,row,token};}
const eventLayoutPanel=document.querySelector('#event-layout-panel');
eventLayoutPanel.addEventListener('focusin',event=>{if(event.target.matches('[data-event-layout-text]')){const {element,row}=eventLayoutFindInputContext(event.target);eventLayoutTarget={elementId:element.id,rowId:row.id,start:event.target.selectionStart,end:event.target.selectionEnd};}});
for(const name of ['select','keyup','click'])eventLayoutPanel.addEventListener(name,event=>{if(event.target.matches('[data-event-layout-text]')){const {element,row}=eventLayoutFindInputContext(event.target);eventLayoutTarget={elementId:element.id,rowId:row.id,start:event.target.selectionStart,end:event.target.selectionEnd};}});
eventLayoutPanel.addEventListener('focusout',()=>setTimeout(()=>{if(!eventLayoutDrag&&!eventLayoutPanel.contains(document.activeElement)){const element=selectedEditorElement();if(element)renderEventLayoutEditor(element);}},0));
eventLayoutPanel.addEventListener('input',event=>{
  const input=event.target,{row,token}=eventLayoutFindInputContext(input);
  if(input.matches('[data-event-layout-text]')){const tokens=eventLayoutTokens(input.value,row.tokens);if(tokens.length>100){showToast('Bitte den Inhalt auf mehrere Zeilen verteilen.');input.value=eventLayoutText(row);return;}changeEventLayout(()=>{row.tokens=tokens;});input.closest('[data-event-layout-row-id]').querySelector('.event-layout-chips').innerHTML=eventLayoutTokenControls(row,selectedEditorElement().eventRows);eventLayoutTarget={elementId:selectedEditorElement().id,rowId:row.id,start:input.selectionStart,end:input.selectionEnd};}
  else if(input.matches('[data-event-layout-global]'))changeEventLayout(element=>{element[input.dataset.eventLayoutGlobal]=eventLayoutNumber(input.value,input.dataset.eventLayoutGlobal==='eventRowGap'?.35:1.2,input.dataset.eventLayoutGlobal==='eventRowGap'?0:.7,input.dataset.eventLayoutGlobal==='eventRowGap'?6:4);});
  else if(input.matches('input[data-event-layout-row-setting]'))changeEventLayout(()=>{const key=input.dataset.eventLayoutRowSetting;row[key]=key==='gapAfter'?(input.value===''?null:eventLayoutNumber(input.value,.35)):key==='scale'?eventLayoutNumber(input.value,100,25,250):input.value;});
  else if(input.matches('input[data-event-layout-token-setting],textarea[data-event-layout-token-setting]')){changeEventLayout(()=>{const key=input.dataset.eventLayoutTokenSetting;token[key]=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:Number(input.value)):input.value;});if(input.dataset.eventLayoutTokenSetting==='text')input.closest('[data-event-layout-row-id]').querySelector('[data-event-layout-text]').value=eventLayoutText(row);}
});
eventLayoutPanel.addEventListener('change',event=>{
  const input=event.target,{row,token}=eventLayoutFindInputContext(input);
  if(input.matches('select[data-event-layout-row-setting]'))changeEventLayout(()=>{row[input.dataset.eventLayoutRowSetting]=input.value;});
  else if(input.matches('select[data-event-layout-token-setting]'))changeEventLayout(()=>{const key=input.dataset.eventLayoutTokenSetting;token[key]=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:Number(input.value)):input.value;});
  else if(input.matches('[data-event-layout-token-target]'))changeEventLayout(element=>{const target=element.eventRows.find(row=>row.id===input.value);if(target&&target!==row&&target.tokens.length<100){row.tokens.splice(row.tokens.indexOf(token),1);target.tokens.push(token);}});
});
eventLayoutPanel.addEventListener('click',event=>{
  if(performance.now()<eventLayoutIgnoreClick){event.preventDefault();return;}
  const button=event.target.closest('button');if(!button)return;const {element,row,token}=eventLayoutFindInputContext(button);
  if(button.hasAttribute('data-event-layout-enable'))changeEventLayout(element=>{element.eventRows??=eventLayoutRowsFromDetails(element);element.eventLayoutMode='rows';});
  else if(button.hasAttribute('data-event-layout-disable'))changeEventLayout(element=>{element.eventLayoutMode='details';});
  else if(button.hasAttribute('data-event-layout-token-inherit-color'))changeEventLayout(()=>{delete token.color;});
  else if(button.hasAttribute('data-event-layout-add-row')){if(element.eventRows.length>=50){showToast('Maximal 50 Zeilen pro Element.');return;}changeEventLayout(element=>{element.eventRows.push({id:eventLayoutId(),tokens:[],align:'inherit',empty:'space'});});}
  else if(button.hasAttribute('data-event-layout-row-delete'))changeEventLayout(element=>{element.eventRows.splice(element.eventRows.indexOf(row),1);});
  else if(button.hasAttribute('data-event-layout-row-move'))changeEventLayout(element=>{const index=element.eventRows.indexOf(row),target=index+Number(button.dataset.eventLayoutRowMove);if(target>=0&&target<element.eventRows.length)[element.eventRows[index],element.eventRows[target]]=[element.eventRows[target],element.eventRows[index]];});
  else if(button.hasAttribute('data-event-layout-token-delete'))changeEventLayout(()=>{row.tokens.splice(row.tokens.indexOf(token),1);});
  else if(button.hasAttribute('data-event-layout-token-move'))changeEventLayout(()=>{const index=row.tokens.indexOf(token),target=index+Number(button.dataset.eventLayoutTokenMove);if(target>=0&&target<row.tokens.length)[row.tokens[index],row.tokens[target]]=[row.tokens[target],row.tokens[index]];});
  else if(button.hasAttribute('data-event-layout-add-field')||button.hasAttribute('data-event-layout-add-text'))changeEventLayout(element=>{
    let row=element.eventRows.find(row=>eventLayoutTarget?.elementId===element.id&&row.id===eventLayoutTarget.rowId)||element.eventRows.at(-1);if(!row){row={id:eventLayoutId(),tokens:[],empty:'collapse'};element.eventRows.push(row);}
    const text=eventLayoutText(row),same=eventLayoutTarget?.elementId===element.id&&eventLayoutTarget?.rowId===row.id,start=same?Math.min(text.length,eventLayoutTarget.start):text.length,end=same?Math.min(text.length,eventLayoutTarget.end):text.length,addition=button.hasAttribute('data-event-layout-add-field')?`{{${eventDetailLabels[button.dataset.eventLayoutAddField]}}}`:button.dataset.eventLayoutAddText;
    const tokens=eventLayoutAddAt(row,start,end,button.hasAttribute('data-event-layout-add-field')?{id:eventLayoutId('field'),type:'field',field:button.dataset.eventLayoutAddField}:addition);if(!tokens){showToast('Bitte eine weitere Zeile verwenden.');return;}row.tokens=tokens;eventLayoutTarget={elementId:element.id,rowId:row.id,start:start+addition.length,end:start+addition.length};
  });
});
eventLayoutPanel.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-event-layout-drag-row],[data-event-layout-drag-field],[data-event-layout-drag-token],[data-event-layout-drag-text]');if(!handle||event.button!==0||event.isPrimary===false)return;
  const {element,row,token}=eventLayoutFindInputContext(handle),startX=event.clientX,startY=event.clientY,pointerId=event.pointerId,drag={elementId:element.id,rowId:row?.id,tokenId:token?.id,field:handle.dataset.eventLayoutDragField,text:handle.dataset.eventLayoutDragText,rowOnly:handle.hasAttribute('data-event-layout-drag-row'),moved:false,ghost:null};eventLayoutDrag=drag;try{handle.setPointerCapture(pointerId);}catch{}
  const scroller=eventLayoutPanel.closest('.editor-properties');let scrollFrame=0;const highlight=()=>{eventLayoutPanel.querySelectorAll('.is-event-drop-target').forEach(node=>node.classList.remove('is-event-drop-target'));document.elementFromPoint(drag.x,drag.y)?.closest('[data-event-layout-row-id]')?.classList.add('is-event-drop-target');};const scroll=()=>{if(!eventLayoutDrag||!drag.moved)return;const rect=scroller.getBoundingClientRect(),y=drag.y;if(y<rect.top+55)scroller.scrollTop-=14;else if(y>rect.bottom-55)scroller.scrollTop+=14;highlight();scrollFrame=requestAnimationFrame(scroll);};
  const move=moveEvent=>{if(moveEvent.pointerId!==pointerId)return;if(!drag.moved&&Math.hypot(moveEvent.clientX-startX,moveEvent.clientY-startY)<8)return;moveEvent.preventDefault();drag.x=moveEvent.clientX;drag.y=moveEvent.clientY;if(!drag.moved){drag.moved=true;scrollFrame=requestAnimationFrame(scroll);}if(!drag.ghost){drag.ghost=document.createElement('div');drag.ghost.className='event-layout-drag-ghost';drag.ghost.textContent=drag.rowOnly?'Zeile verschieben':eventDetailLabels[drag.field||token?.field]||'Baustein verschieben';(eventLayoutPanel.closest('dialog')||document.body).append(drag.ghost);}drag.ghost.style.left=`${moveEvent.clientX+12}px`;drag.ghost.style.top=`${moveEvent.clientY+12}px`;eventLayoutPanel.querySelectorAll('.is-event-drop-target').forEach(node=>node.classList.remove('is-event-drop-target'));document.elementFromPoint(moveEvent.clientX,moveEvent.clientY)?.closest('[data-event-layout-row-id]')?.classList.add('is-event-drop-target');};
  const end=upEvent=>{if(upEvent.pointerId!=null&&upEvent.pointerId!==pointerId)return;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('blur',end);cancelAnimationFrame(scrollFrame);try{if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);}catch{}drag.ghost?.remove();eventLayoutDrag=null;eventLayoutPanel.querySelectorAll('.is-event-drop-target').forEach(node=>node.classList.remove('is-event-drop-target'));if(!drag.moved)return;eventLayoutIgnoreClick=performance.now()+400;
    if(upEvent.type!=='pointerup'){const element=selectedEditorElement();if(element)renderEventLayoutEditor(element);return;}
    const targetNode=document.elementFromPoint(upEvent.clientX,upEvent.clientY),targetId=targetNode?.closest('[data-event-layout-row-id]')?.dataset.eventLayoutRowId,beforeId=targetNode?.closest('[data-event-layout-token-id]')?.dataset.eventLayoutTokenId;
    if(upEvent.type==='pointerup'&&targetId&&selectedEditorElement()?.id===drag.elementId)changeEventLayout(element=>{const target=element.eventRows.find(row=>row.id===targetId),source=element.eventRows.find(row=>row.id===drag.rowId);if(!target)return;if(drag.rowOnly&&source&&target!==source){element.eventRows.splice(element.eventRows.indexOf(source),1);element.eventRows.splice(element.eventRows.indexOf(target),0,source);}else if(drag.text!==undefined)eventLayoutInsert(target,{id:eventLayoutId('text'),type:'text',text:drag.text},beforeId);else if(drag.field)eventLayoutInsert(target,{id:eventLayoutId('field'),type:'field',field:drag.field},beforeId);else if(source){const index=source.tokens.findIndex(token=>token.id===drag.tokenId);if(index<0||beforeId===drag.tokenId||target.tokens.length>=100)return;const [token]=source.tokens.splice(index,1);eventLayoutInsert(target,token,beforeId);}});
  };window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);window.addEventListener('blur',end);
});

document.querySelector('#property-stamp-text-placeholder').innerHTML=Object.entries(eventDetailLabels).filter(([field])=>!isEventQrField(field)).map(([field,label])=>`<option value="${escapeHtml(field)}">${escapeHtml(label)}</option>`).join('');
document.querySelector('#property-stamp-text-insert').addEventListener('click',()=>{const input=document.querySelector('#property-text'),field=document.querySelector('#property-stamp-text-placeholder').value;input.setRangeText(`{{${eventDetailLabels[field]||field}}}`,input.selectionStart??input.value.length,input.selectionEnd??input.value.length,'end');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();});
document.querySelector('#property-stamp-field').innerHTML=Object.entries(eventDetailLabels).filter(([field])=>!isEventQrField(field)).map(([field,label])=>`<option value="${field}">${escapeHtml(label)}</option>`).join('');
document.querySelector('#property-text-condition-field').innerHTML=document.querySelector('#property-stamp-field').innerHTML;
function renderOverviewEditor(element){
  const panel=document.querySelector('#overview-card-editor');if(element.type!=='event-overview'){panel.innerHTML='';return;}
  const opened=new Set([...panel.querySelectorAll('details[open]')].map(item=>item.dataset.overviewDetail));
  if(!element.overviewDesign){panel.innerHTML='<p class="property-note">Bild, Inhalte und Gestaltung einer Veranstaltungskarte für alle kommenden Veranstaltungen bearbeiten.</p><button type="button" class="button button-secondary" data-overview-enable>Karten gestalten</button>';return;}
  const design=overviewDesign(element),number=(key,label,min,max,step=1)=>`<label class="form-field"><span>${label}</span><input type="number" data-overview-setting="${key}" value="${design[key]}" min="${min}" max="${max}" step="${step}"></label>`;
  panel.innerHTML=`<fieldset class="overview-design-settings"><legend>Kartenlayout</legend><div class="overview-design-grid">${number('columns','Spalten (0 = automatisch)',0,6)}${number('gap','Kartenabstand (relativ)',0,10,.1)}${number('padding','Innenabstand (relativ)',0,8,.1)}${number('detailGap','Detailabstand (relativ)',0,5,.05)}${number('radius','Rundung (relativ)',0,8,.1)}<label class="form-field"><span>Kartenfarbe</span><input type="color" data-overview-setting="cardColor" value="${design.cardColor}"></label>${number('imageHeight','Bildhöhe (%)',5,70)}<label class="form-field"><span>Bilddarstellung</span><select data-overview-setting="imageFit"><option value="cover" ${design.imageFit==='cover'?'selected':''}>Inhalt beschneiden</option><option value="contain" ${design.imageFit==='contain'?'selected':''}>Inhalt einpassen</option></select></label>${number('qrSize','QR-Größe (relativ)',1,15,.1)}</div><label class="form-field"><span>Platzhalter ohne Bild</span><input data-overview-setting="imagePlaceholder" value="${escapeHtml(design.imagePlaceholder)}" maxlength="200"></label><p class="property-note">Gleiche Zeilennummern stellen Details nebeneinander dar. Breiten zusammen höchstens 100 %. Mit Pfeilen oder Ziehen umsortieren. Leere Felder entfallen automatisch.</p></fieldset><div class="overview-design-fields">${design.fields.map((field,index)=>`<details data-overview-detail="${field.key}" ${opened.has(field.key)?'open':''}><summary draggable="true" data-overview-drag="${field.key}">${field.visible?'●':'○'} ${field.label} · Zeile ${field.row}</summary><div class="overview-design-field-content"><div class="overview-design-actions"><label class="toggle-label"><input type="checkbox" data-overview-field="visible" data-overview-key="${field.key}" ${field.visible?'checked':''}> Anzeigen</label><button type="button" class="mini-button" data-overview-move="${field.key}" data-direction="-1" ${index===0?'disabled':''} aria-label="${field.label} nach oben">↑</button><button type="button" class="mini-button" data-overview-move="${field.key}" data-direction="1" ${index===design.fields.length-1?'disabled':''} aria-label="${field.label} nach unten">↓</button></div><div class="overview-design-grid">${[['row','Zeile',1,20,1],['width','Breite (%)',5,100,1],...(field.key==='imageUrl'?[]:[['fontSize','Schriftgröße (pt)',.5,150,.5]])].map(([key,label,min,max,step])=>`<label class="form-field"><span>${label}</span><input type="number" data-overview-key="${field.key}" data-overview-field="${key}" min="${min}" max="${max}" step="${step}" value="${field[key]}"></label>`).join('')}</div>${field.key==='imageUrl'?'':`<label class="form-field"><span>Schriftart</span><select data-overview-key="${field.key}" data-overview-field="fontId">${fontOptions(field.fontId,'Wie Element')}</select></label><label class="form-field"><span>Ausrichtung</span><select data-overview-key="${field.key}" data-overview-field="align">${[['left','Links'],['center','Zentriert'],['right','Rechts']].map(([key,label])=>`<option value="${key}" ${field.align===key?'selected':''}>${label}</option>`).join('')}</select></label><label class="toggle-label"><input type="checkbox" data-overview-key="${field.key}" data-overview-field="bold" ${field.bold?'checked':''}> Fett</label><label class="form-field"><span>${field.key==='ticketQr'?'QR-Begleittext':'Text davor'}</span><input data-overview-key="${field.key}" data-overview-field="prefix" maxlength="1000" value="${escapeHtml(field.prefix)}"></label><label class="form-field"><span>Text danach</span><input data-overview-key="${field.key}" data-overview-field="suffix" maxlength="1000" value="${escapeHtml(field.suffix)}"></label>`}</div></details>`).join('')}</div><button type="button" class="button button-secondary" data-overview-reset>Standardlayout wiederherstellen</button>`;
}
const overviewEditorPanel=document.querySelector('#overview-card-editor');
overviewEditorPanel.addEventListener('change',event=>{
  const input=event.target,element=selectedEditorElement();if(element?.type!=='event-overview')return;
  const design=overviewDesign(element);
  if(input.dataset.overviewSetting)design[input.dataset.overviewSetting]=input.type==='number'?Number(input.value):input.value;
  else if(input.dataset.overviewField){const field=design.fields.find(item=>item.key===input.dataset.overviewKey);if(!field)return;field[input.dataset.overviewField]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;}
  else return;
  updateSelectedElement('overviewDesign',design);
});
overviewEditorPanel.addEventListener('click',event=>{
  const element=selectedEditorElement();if(element?.type!=='event-overview')return;
  if(event.target.closest('[data-overview-enable]'))updateSelectedElement('overviewDesign',overviewDesign(element));
  if(event.target.closest('[data-overview-reset]'))updateSelectedElement('overviewDesign',null);
  const button=event.target.closest('[data-overview-move]');if(!button)return;
  const design=overviewDesign(element),index=design.fields.findIndex(field=>field.key===button.dataset.overviewMove),next=index+Number(button.dataset.direction);if(!design.fields[next])return;
  const first=design.fields[index],other=design.fields[next];[first.row,other.row]=[other.row,first.row];[first.order,other.order]=[other.order,first.order];updateSelectedElement('overviewDesign',design);
});
overviewEditorPanel.addEventListener('dragstart',event=>{const item=event.target.closest('[data-overview-drag]');if(item)event.dataTransfer.setData('application/x-kiosky-overview-field',item.dataset.overviewDrag);});
overviewEditorPanel.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('application/x-kiosky-overview-field'))event.preventDefault();});
overviewEditorPanel.addEventListener('drop',event=>{
  const key=event.dataTransfer.getData('application/x-kiosky-overview-field'),target=event.target.closest('[data-overview-detail]'),element=selectedEditorElement();if(!key||!target||element?.type!=='event-overview'||key===target.dataset.overviewDetail)return;
  event.preventDefault();event.stopPropagation();const design=overviewDesign(element),source=design.fields.find(field=>field.key===key),destination=design.fields.find(field=>field.key===target.dataset.overviewDetail);if(!source||!destination)return;
  design.fields=design.fields.filter(field=>field!==source);source.row=destination.row;design.fields.splice(design.fields.indexOf(destination),0,source);design.fields.forEach((field,index)=>{field.order=index;});updateSelectedElement('overviewDesign',design);
});
document.querySelector('#property-overview-refresh').addEventListener('click',()=>refreshOverviewEvents(true));
document.querySelector('#property-geometry-unit').addEventListener('change',event=>{updateSelectedElement('geometryUnit',event.target.value);syncEditorGeometryFields(selectedEditorElement(),true);});
for(const key of ['x','y','width','height']){
  const input=document.querySelector('#property-'+key);input.addEventListener('input',()=>changeEditorGeometry(key,input));
  input.addEventListener('change',()=>{changeEditorGeometry(key,input);syncEditorGeometryFields(selectedEditorElement(),true);});
  input.addEventListener('blur',()=>syncEditorGeometryFields(selectedEditorElement(),true));
}
function syncRichTextEditor(element){
  const field=document.querySelector('#property-rich-text-field'),editor=document.querySelector('#property-rich-text');
  field.hidden=element.type!=='text';
  if(element.type==='text'){
    document.querySelector('#property-text-field').hidden=true;
    if(document.activeElement!==editor||editor.dataset.elementId!==element.id){editor.innerHTML=slideTextMarkup(element);editor.dataset.elementId=element.id;}
  }
}
function richTextBeforeInput(event){
  if(event.inputType==='insertParagraph'||event.inputType==='insertLineBreak'){
    event.preventDefault();document.execCommand('insertText',false,'\n');
  }
}
function pasteSlideText(event){
  event.preventDefault();const text=event.clipboardData?.getData('text/plain')||'';
  document.execCommand('insertText',false,text.replace(/\r\n?/g,'\n'));
}
function richEditorSelection(){
  const selection=window.getSelection();if(!selection?.rangeCount)return null;
  const range=selection.getRangeAt(0),root=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
  const editor=root?.closest('#property-rich-text,.canvas-text-content[contenteditable="true"]');
  return editor?{editor,range:range.cloneRange()}:null;
}
let savedRichSelection=null;
document.addEventListener('selectionchange',()=>{const current=richEditorSelection();if(current)savedRichSelection=current;});
function bindRichTextCommand(button,command){
  button.addEventListener('pointerdown',event=>{const current=richEditorSelection();if(current)savedRichSelection=current;if(event.pointerType==='mouse')event.preventDefault();});
  button.addEventListener('click',()=>{
    const element=selectedEditorElement();if(element?.type!=='text')return;
    const saved=savedRichSelection,editor=saved?.editor?.isConnected?saved.editor:document.querySelector('#property-rich-text');
    if(saved&&saved.editor===editor&&editor===document.querySelector('#property-rich-text')&&editor.dataset.elementId!==element.id)return;
    editor.contentEditable='true';editor.focus();
    const selection=window.getSelection();selection.removeAllRanges();
    if(saved?.editor===editor&&editor.contains(saved.range.commonAncestorContainer))selection.addRange(saved.range);
    else{const range=document.createRange();range.selectNodeContents(editor);selection.addRange(range);}
    document.execCommand(command,false,null);
    // Some browsers do not emit input for removeFormat or list commands.
    editor.dispatchEvent(new Event('input',{bubbles:true}));
    savedRichSelection=richEditorSelection();
  });
}
const richTextInput=document.querySelector('#property-rich-text');
richTextInput.addEventListener('beforeinput',richTextBeforeInput);
richTextInput.addEventListener('paste',pasteSlideText);
richTextInput.addEventListener('drop',event=>event.preventDefault());
richTextInput.addEventListener('input',()=>{
  const element=selectedEditorElement();if(element?.type!=='text')return;
  const next=readSlideTextEditor(richTextInput);if(JSON.stringify(next)===JSON.stringify({text:element.text,textRuns:element.textRuns}))return;
  pushEditorHistory();Object.assign(element,next);document.querySelector('#property-text').value=element.text;
  renderEditorCanvas();scheduleSlideAutosave();
});
document.querySelectorAll('[data-rich-command]').forEach(button=>bindRichTextCommand(button,button.dataset.richCommand));

const propertyBindings = [
  ['property-text-condition','eventCondition',value=>value],['property-text-condition-field','eventConditionField',value=>value],['property-text-condition-value','eventConditionValue',value=>value],
  ['property-stamp-condition','stampCondition',value=>value],['property-stamp-field','stampField',value=>value],['property-stamp-value','stampValue',value=>value],['property-stamp-style','stampStyle',value=>value],['property-stamp-text-color','stampTextColor',value=>value],
  ['property-overview-count','eventCount',value=>overviewEventCount(value)], ['property-text', 'text', value => value], ['property-font-size', 'fontSize', value=>Math.max(.5,Math.min(1000,Number(value)||.5))], ['property-responsive-text','responsiveText',(_,input)=>input.checked], ['property-auto-font-size','autoFontSize',(_,input)=>input.checked], ['property-color', 'color', value => value], ['property-event', 'event', value => value], ['property-event-heading','eventHeading',value=>value], ['property-event-table-labels','eventTableLabels',(_,input)=>input.checked], ['property-event-table-empty','eventTableShowEmpty',(_,input)=>input.checked],
  ['property-web-url', 'src', value => value], ['property-video-muted', 'muted', (_, input) => input.checked], ['property-video-hide-captions','hideCaptions',(_,input)=>input.checked], ['property-video-controls','showControls',(_,input)=>input.checked],
  ['property-event-field', 'field', value => value], ['property-event-prefix', 'prefix', value => value], ['property-event-fallback', 'fallback', value => value], ['property-event-locked', 'locked', (_, input) => input.checked],
  ['property-background', 'background', value => value],
  ['property-rotation', 'rotation', Number], ['property-opacity', 'opacity', Number], ['property-padding', 'padding', Number], ['property-radius', 'radius', Number],
  ['property-font-family','fontId',value=>value], ['property-font-weight', 'fontWeight', Number], ['property-line-height', 'lineHeight', Number], ['property-letter-spacing', 'letterSpacing', Number], ['property-text-align', 'align', value => value],
  ['property-ticker-duration', 'tickerDuration', Number], ['property-ticker-direction', 'tickerDirection', value => value],
  ['property-qr-kind', 'qrKind', value => value], ['property-qr-value', 'qrValue', value => value], ['property-wifi-ssid', 'wifiSsid', value => value],
  ['property-wifi-password', 'wifiPassword', value => value], ['property-wifi-encryption', 'wifiEncryption', value => value], ['property-wifi-hidden', 'wifiHidden', (_, input) => input.checked],
  ['property-qr-foreground', 'qrForeground', value => value], ['property-countdown-mode', 'countdownMode', value => value],
  ['property-countdown-event-field','countdownEventField',value=>value], ['property-countdown-schedule-category','countdownScheduleCategory',value=>value], ['property-countdown-schedule-caption','countdownScheduleCaption',value=>value], ['property-countdown-schedule-edge','countdownScheduleEdge',value=>value], ['property-countdown-daily-time', 'countdownDailyTime', value => value], ['property-countdown-target', 'targetTime', value => value], ['property-countdown-prefix', 'prefix', value => value],
  ['property-countdown-format','countdownFormat',value=>value], ['property-countdown-suffix', 'suffix', value => value], ['property-countdown-hide-on-end','hideOnEnd',(_,input)=>input.checked], ['property-countdown-end-behavior','countdownEndBehavior',value=>value], ['property-weather-mode', 'weatherMode', value => value]
];
propertyBindings.push(['property-decoration-effect','decorationEffect',value=>value],['property-decoration-animated','decorationAnimated',(_,input)=>input.checked],['property-decoration-color','decorationColor',value=>value],['property-decoration-speed','decorationSpeed',value=>KioskySeasonal.settings({decorationSpeed:value}).speed],['property-decoration-count','decorationCount',value=>KioskySeasonal.settings({decorationCount:value}).count]);
propertyBindings.forEach(([id, property, convert]) => {
  const input = document.querySelector(`#${id}`);
  const eventName = id==='property-overview-count'||input.tagName === 'SELECT' || input.type === 'checkbox' ? 'change' : 'input';
  input.addEventListener(eventName, () => {
    updateSelectedElement(property, convert(input.value, input));
    if(id==='property-auto-font-size')document.querySelector('#property-font-size').disabled=input.checked;
    if(id==='property-ticker-duration')document.querySelector('#property-ticker-duration-label').textContent=`${input.value} Sekunden je Durchlauf · weniger ist schneller`;
  });
});

for(const id of ['direction','minutes','seconds'])document.querySelector(`#property-countdown-offset-${id}`).addEventListener('change',()=>{
  const minutes=Math.max(0,Math.min(10080,Number(document.querySelector('#property-countdown-offset-minutes').value)||0)),seconds=Math.max(0,Math.min(59,Number(document.querySelector('#property-countdown-offset-seconds').value)||0)),direction=Number(document.querySelector('#property-countdown-offset-direction').value);
  const element=selectedEditorElement();if(!element)return;pushEditorHistory();Object.assign(element,{countdownOffsetSeconds:Math.min(604800,minutes*60+seconds)*direction,countdownOffsetDirection:direction});renderEditorCanvas();scheduleSlideAutosave();
});
document.querySelector('#property-background-mode').addEventListener('change', event => {
  const transparent = event.target.value === 'transparent';
  const color = document.querySelector('#property-background');
  color.disabled = transparent;
  updateSelectedElement('background', transparent ? 'transparent' : color.value);
});

const tickerItemsEditor = document.querySelector('#ticker-items-editor');
function updateTickerItemFromInput(event) {
  const input = event.target.closest('[data-ticker-item-field]'), card = event.target.closest('[data-ticker-item-index]'), element = selectedEditorElement();
  if (!input || !card || !element || element.type !== 'ticker') return;
  const item = normalizeTickerItems(element)[Number(card.dataset.tickerItemIndex)], property = input.dataset.tickerItemField;
  if (!item) return;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  if (item[property] === value) return;
  if (card.dataset.historyCaptured !== 'true') { pushEditorHistory(); card.dataset.historyCaptured = 'true'; }
  item[property] = value;
  element.text = normalizeTickerItems(element).filter(entry => entry.kind === 'text').map(entry => entry.text).join(' · ');
  scheduleSlideAutosave();
  if (event.type === 'change') renderEditorCanvas();
}
tickerItemsEditor.addEventListener('input', updateTickerItemFromInput);
tickerItemsEditor.addEventListener('change', updateTickerItemFromInput);
tickerItemsEditor.addEventListener('focusout', event => { event.target.closest('[data-ticker-item-index]')?.removeAttribute('data-history-captured'); });
tickerItemsEditor.addEventListener('click', event => {
  const button = event.target.closest('button'), card = event.target.closest('[data-ticker-item-index]'), element = selectedEditorElement();
  if (!button || !card || !element || element.type !== 'ticker') return;
  const items = normalizeTickerItems(element), index = Number(card.dataset.tickerItemIndex);
  pushEditorHistory();
  if (button.dataset.tickerRemove !== undefined) items.splice(index, 1);
  if (button.dataset.tickerMove) {
    const target = index + Number(button.dataset.tickerMove);
    if (target >= 0 && target < items.length) [items[index], items[target]] = [items[target], items[index]];
  }
  if (!items.length) items.push({ id: `ticker-item-${Date.now()}`, kind: 'text', text: '' });
  element.text = items.filter(item => item.kind === 'text').map(item => item.text).join(' · ');
  renderEditorCanvas();
  scheduleSlideAutosave();
});
document.querySelectorAll('[data-ticker-add]').forEach(button => button.addEventListener('click', () => {
  const element = selectedEditorElement();
  if (!element || element.type !== 'ticker') return;
  pushEditorHistory();
  const kind = button.dataset.tickerAdd, base = { id: `ticker-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind };
  normalizeTickerItems(element).push(kind === 'text' ? { ...base, text: 'Neuer Text' } : kind === 'countdown' ? { ...base, countdownMode: 'daily', countdownDailyTime: '18:00', prefix: 'Noch ', suffix: '', showSeconds: true } : kind === 'qr-code' ? { ...base, qrKind: 'text', qrValue: 'https://example.org', qrForeground: '#111111', qrBackground: '#ffffff' } : { ...base, icon: '★', label: 'Icon' });
  renderEditorCanvas();
  scheduleSlideAutosave();
}));

document.querySelector('#add-video-url').addEventListener('click',()=>{if(!editorElementEnabled('video'))return;addEditorElement('video');setEditorMobilePanel('properties');document.querySelector('#property-video-url').focus();});
document.querySelector('#property-video-url-apply').addEventListener('click',()=>{
  const element=selectedEditorElement();if(!element||element.type!=='video')return;
  try{const next=videoUrlElement(element,document.querySelector('#property-video-url').value);pushEditorHistory();for(const key of Object.keys(element))delete element[key];Object.assign(element,next);renderEditorCanvas();scheduleSlideAutosave({immediate:true,successMessage:'Video-URL wurde übernommen und die Slide gespeichert.'});}
  catch(error){document.querySelector('#property-video-url-status').textContent=error.message;}
});
document.querySelector('#property-video-url').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();document.querySelector('#property-video-url-apply').click();}});
document.querySelector('#property-image-library').addEventListener('click', () => openMediaLibrary(asset => {
  const element = selectedEditorElement();
  if (!element) return;
  pushEditorHistory();
  applyMediaAssetToElement(element, asset);
  renderEditorCanvas();
  scheduleSlideAutosave({ immediate: true, successMessage: 'Bild wurde zugewiesen und die Slide gespeichert.' });
}, 'image', 'Bild für das ausgewählte Element auswählen'));
document.querySelector('#property-video-library').addEventListener('click', () => openMediaLibrary(asset => {
  const element = selectedEditorElement();
  if (!element) return;
  pushEditorHistory();
  applyMediaAssetToElement(element, asset);
  renderEditorCanvas();
  scheduleSlideAutosave({ immediate: true, successMessage: 'Video wurde zugewiesen und die Slide gespeichert.' });
}, 'video', 'Video für das ausgewählte Element auswählen'));

function openMediaLibrary(handler = null, typeFilter = '', context = 'Medium für die Slide auswählen', { multiple = false } = {}) {
  if(!licenseAllows('media'))return;
  const selectHandler = handler || (asset => {
    const selected = selectedEditorElement();
    if (selected && ['image', 'video'].includes(selected.type)) selected.type = asset.type === 'video' ? 'video' : 'image';
    else addEditorElement(asset.type === 'video' ? 'video' : 'image');
    const target = selectedEditorElement();
    applyMediaAssetToElement(target, asset);
    renderEditorCanvas();
    scheduleSlideAutosave({ immediate: true, successMessage: 'Medium wurde hinzugefügt und die Slide gespeichert.' });
  });
  if (['wordpress','typo3'].includes(kioskyRuntime.platform)) {
    void openNativeMediaLibrary(selectHandler, typeFilter, context, multiple);
    return;
  }
  state.mediaSelectHandler = selectHandler;
  state.mediaMultiSelect = multiple;
  state.mediaSelectedIds = new Set();
  document.querySelector('#media-multi-footer').hidden = !multiple;
  updateMediaMultiSelection();
  state.mediaTypeFilter = typeFilter;
  document.querySelector('#media-dialog-title').textContent = typeFilter === 'video' ? 'Video aus Mediendatenbank' : ['image','image-only'].includes(typeFilter) ? 'Bild aus Mediendatenbank' : 'Mediendatenbank';
  document.querySelector('#media-dialog-context').textContent = `${context}. Neue Dateien werden hier hochgeladen und zentral gespeichert.`;
  renderMediaBrowser('media', true);
  document.querySelector('#media-dialog').showModal();
}
async function openNativeMediaLibrary(selectHandler, typeFilter, context, multiple = false) {
  if (state.nativeMediaSelecting) return;
  state.nativeMediaSelecting = true;
  try {
    const wordpress=kioskyRuntime.platform==='wordpress',cms=wordpress?'WordPress':'TYPO3',prefix=wordpress?'wp:':'fal:';
    const picker = wordpress ? window.parent.KioskyWordPressMediaPicker : window.KioskyTypo3MediaPicker;
    if (typeof picker?.open !== 'function') throw new Error(`Bitte die Medienauswahl über die Kiosky-Seite in der ${cms}-Verwaltung öffnen.`);
    const id = await picker.open({ type: typeFilter, title: context, multiple });
    if (id === null) return;
    const media = await apiRequest('/api/media');
    state.mediaFolders = media.folders || [];
    state.mediaAssets = media.assets || [];
    const ids = multiple ? id : [id];
    if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw new Error('Bitte 1 bis 100 Bilder oder Videos auswählen.');
    const assets = [...new Set(ids)].map(value => state.mediaAssets.find(item => item.id === `${prefix}${value}` && !item.deletedAt));
    const allowed = assets.every(asset => asset && (typeFilter === 'font' ? asset.type==='file'&&(/^(font\/|application\/(?:x-font|font))/.test(String(asset.metadata?.mimeType||''))||/\.(woff2?|ttf|otf)(?:$|\?)/i.test(String(asset.src||''))) : typeFilter === 'video' ? asset.type === 'video' : typeFilter === 'image-only' ? asset.type === 'image' : typeFilter === 'image' ? ['image', 'icon'].includes(asset.type) : ['image', 'icon', 'video'].includes(asset.type)));
    if (!allowed) throw new Error(`Das ausgewählte ${cms}-Medium ist nicht verfügbar oder passt nicht zu diesem Element.`);
    // Do not call refreshMedia here: it replaces editor objects and would break
    // the captured background, logo and wayfinding selection callbacks.
    await selectHandler(multiple ? assets : assets[0]);
    renderMediaLibrary();
  } catch (error) {
    showToast(error.message || 'Das CMS-Medium konnte nicht übernommen werden.');
  } finally {
    state.nativeMediaSelecting = false;
  }
}
function renderMediaFolders(prefix, parentId = null, depth = 0) {
  const activeId = prefix === 'media-page' ? state.activeMediaPageFolderId : state.activeMediaFolderId;
  const children = state.mediaFolders.filter(folder => (folder.parentId || null) === parentId);
  return children.map(folder => `<div class="media-folder-row"><button class="media-folder-button ${activeId === folder.id ? 'is-active' : ''}" type="button" data-media-folder="${escapeHtml(folder.id)}" style="padding-left:${8 + depth * 14}px"><span>▰ ${escapeHtml(folder.name)}</span><small>${state.mediaAssets.filter(asset => !asset.deletedAt && asset.folderId === folder.id).length}</small></button>${(folder.metadata?.system || folder.system || folder.id.startsWith('system-')) ? '<span></span><span></span>' : `<button type="button" data-rename-media-folder="${escapeHtml(folder.id)}" title="Ordner umbenennen">✎</button><button type="button" data-delete-media-folder="${escapeHtml(folder.id)}" title="Ordner löschen">×</button>`}</div>${renderMediaFolders(prefix, folder.id, depth + 1)}`).join('');
}
function renderMediaBrowser(prefix, selectionMode = false) {
  const tree = document.querySelector(`#${prefix}-folder-tree`); if (!tree) return;
  const isPage = prefix === 'media-page', activeId = isPage ? state.activeMediaPageFolderId : state.activeMediaFolderId, trash = isPage && state.mediaPageTrash;
  const activeAssets = state.mediaAssets.filter(asset => !asset.deletedAt);
  tree.innerHTML = `<button class="media-folder-button ${!activeId && !trash ? 'is-active' : ''}" type="button" data-media-folder=""><span>Alle Medien</span><small>${activeAssets.length}</small></button>${renderMediaFolders(prefix)}${isPage ? `<button class="media-folder-button media-trash-button ${trash ? 'is-active' : ''}" type="button" data-media-trash><span>♲ Papierkorb</span><small>${state.mediaAssets.filter(asset => asset.deletedAt).length}</small></button>` : ''}`;
  const folder = state.mediaFolders.find(item => item.id === activeId);
  document.querySelector(`#${prefix}-breadcrumb`).textContent = trash ? 'Papierkorb' : folder ? `Mediendatenbank / ${folder.name}` : 'Alle Medien';
  const query = document.querySelector(`#${prefix}-search`).value.trim().toLowerCase(), typeFilter = isPage ? state.mediaPageTypeFilter : state.mediaTypeFilter;
  const assets = state.mediaAssets.filter(asset => Boolean(asset.deletedAt) === trash && (!activeId || asset.folderId === activeId) && ((!typeFilter && (!selectionMode || asset.type !== 'file')) || asset.type === typeFilter || (typeFilter === 'image' && asset.type === 'icon') || (typeFilter === 'image-only' && asset.type === 'image')) && (!query || asset.name.toLowerCase().includes(query)));
  const grid = document.querySelector(`#${prefix}-asset-grid`);
  grid.innerHTML = assets.map(asset => {
    const typeLabel = asset.metadata?.system ? 'Systemdatei' : asset.type === 'video' ? `Video${asset.metadata?.trimEnd ? ` · ${Number(asset.metadata.trimStart || 0).toFixed(1)}–${Number(asset.metadata.trimEnd).toFixed(1)} s` : ''}` : asset.type === 'icon' ? 'Vektorgrafik' : asset.type === 'file' ? 'Datei' : 'Bild';
    const multi = selectionMode && state.mediaMultiSelect;
    const actions = trash ? `<button type="button" data-restore-media="${escapeHtml(asset.id)}" title="Wiederherstellen">↶</button><button class="is-danger" type="button" data-purge-media="${escapeHtml(asset.id)}" title="Endgültig löschen">×</button>` : `${multi ? `<label class="media-multi-choice"><input type="checkbox" data-select-media="${escapeHtml(asset.id)}" ${state.mediaSelectedIds.has(asset.id) ? 'checked' : ''} aria-label="${escapeHtml(asset.name)} auswählen"> Auswählen</label>` : selectionMode ? `<button type="button" data-use-media="${escapeHtml(asset.id)}" title="In Slide verwenden">＋</button>` : ''}${asset.metadata?.system ? '' : `<button type="button" data-edit-media="${escapeHtml(asset.id)}" title="Bearbeiten">✎</button><button type="button" data-delete-media="${escapeHtml(asset.id)}" title="In den Papierkorb">♲</button>`}`;
    return `<article class="media-asset"><div class="media-asset-preview">${asset.type === 'file' ? '<span class="media-file-preview">▤ Datei</span>' : asset.type === 'video' ? `<video src="${escapeHtml(asset.src)}" muted preload="metadata"></video><span class="media-duration">▶</span>` : `<img src="${escapeHtml(asset.src)}" alt="">`}</div><div class="media-asset-body"><strong title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</strong><small>${typeLabel}</small><span class="media-asset-actions">${actions}</span></div></article>`;
  }).join('') || `<div class="media-empty">${trash ? 'Der Papierkorb ist leer.' : 'Noch keine Medien in diesem Ordner.<br>Lege Ordner an oder lade Bilder, Vektorgrafiken und Videos hoch.'}</div>`;
  tree.querySelectorAll('[data-media-folder]').forEach(button => button.addEventListener('click', () => { if (isPage) { state.activeMediaPageFolderId = button.dataset.mediaFolder || null; state.mediaPageTrash = false; } else state.activeMediaFolderId = button.dataset.mediaFolder || null; renderMediaBrowser(prefix, selectionMode); }));
  tree.querySelector('[data-media-trash]')?.addEventListener('click', () => { state.activeMediaPageFolderId = null; state.mediaPageTrash = true; renderMediaBrowser(prefix); });
  tree.querySelectorAll('[data-rename-media-folder]').forEach(button => button.addEventListener('click', async () => { const folder = state.mediaFolders.find(item => item.id === button.dataset.renameMediaFolder), name = folder && window.prompt('Neuer Ordnername:', folder.name); if (!name?.trim()) return; try { await apiRequest(`/api/media/folders/${encodeURIComponent(folder.id)}`, { method: 'PUT', body: JSON.stringify({ name: name.trim(), parentId: folder.parentId }) }); await refreshMedia(); } catch (error) { showToast(error.message); } }));
  tree.querySelectorAll('[data-delete-media-folder]').forEach(button => button.addEventListener('click', async () => { const folder = state.mediaFolders.find(item => item.id === button.dataset.deleteMediaFolder); if (!folder || !window.confirm(`Ordner „${folder.name}“ löschen? Enthaltene Medien werden nach „Alle Medien“ verschoben.`)) return; try { await apiRequest(`/api/media/folders/${encodeURIComponent(folder.id)}`, { method: 'DELETE' }); if (state.activeMediaFolderId === folder.id) state.activeMediaFolderId = null; if (state.activeMediaPageFolderId === folder.id) state.activeMediaPageFolderId = null; await refreshMedia(); showToast('Ordner wurde gelöscht.'); } catch (error) { showToast(error.message); } }));
  grid.querySelectorAll('[data-select-media]').forEach(input => input.addEventListener('change', () => {
    if (input.checked && state.mediaSelectedIds.size >= 100) { input.checked = false; showToast('Bitte höchstens 100 Medien je Import auswählen.'); return; }
    if (input.checked) state.mediaSelectedIds.add(input.dataset.selectMedia); else state.mediaSelectedIds.delete(input.dataset.selectMedia);
    updateMediaMultiSelection();
  }));
  grid.querySelectorAll('[data-use-media]').forEach(button => button.addEventListener('click', () => { const asset = state.mediaAssets.find(item => item.id === button.dataset.useMedia); if (asset && state.mediaSelectHandler) state.mediaSelectHandler(asset); document.querySelector('#media-dialog').close(); }));
  grid.querySelectorAll('[data-edit-media]').forEach(button => button.addEventListener('click', () => openMediaEditor(button.dataset.editMedia)));
  grid.querySelectorAll('[data-delete-media]').forEach(button => button.addEventListener('click', async () => { const asset = state.mediaAssets.find(item => item.id === button.dataset.deleteMedia); if (!asset || !window.confirm(`„${asset.name}“ in den Papierkorb verschieben?`)) return; try { await apiRequest(`/api/media/assets/${encodeURIComponent(asset.id)}`, { method: 'DELETE' }); await refreshMedia(); showToast('Medium wurde in den Papierkorb verschoben.'); } catch (error) { showToast(error.message); } }));
  grid.querySelectorAll('[data-restore-media]').forEach(button => button.addEventListener('click', async () => { try { await apiRequest(`/api/media/assets/${button.dataset.restoreMedia}/restore`, { method: 'POST' }); await refreshMedia(); showToast('Medium wurde wiederhergestellt.'); } catch (error) { showToast(error.message); } }));
  grid.querySelectorAll('[data-purge-media]').forEach(button => button.addEventListener('click', async () => { const asset = state.mediaAssets.find(item => item.id === button.dataset.purgeMedia); if (!asset || !window.confirm(`„${asset.name}“ endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden.`)) return; try { await apiRequest(`/api/media/assets/${encodeURIComponent(asset.id)}/permanent`, { method: 'DELETE' }); await refreshMedia(); showToast('Medium wurde endgültig gelöscht.'); } catch (error) { showToast(error.message); } }));
  if (isPage) { const images = activeAssets.filter(asset => asset.type !== 'video').length, videos = activeAssets.filter(asset => asset.type === 'video').length; document.querySelector('#media-page-summary').innerHTML = `<div><strong>${activeAssets.length}</strong><span>Medien gesamt</span></div><div><strong>${images}</strong><span>Bilder & Vektoren</span></div><div><strong>${videos}</strong><span>Videos</span></div><div><strong>${state.mediaFolders.length}</strong><span>Ordner</span></div>`; }
}
function renderMediaLibrary() { renderMediaBrowser('media', true); renderMediaBrowser('media-page'); }
async function refreshMedia() {
  const isCurrent=beginCatalogLoad('media');
  const result = await licensedRead('/api/media',{folders:[],assets:[]});
  if(!isCurrent())return;
  state.mediaFolders = result.folders || [];
  state.mediaAssets = result.assets || [];
  state.editorElements = hydrateMediaReferences(state.editorElements);
  state.editorSlideSettings = hydrateMediaReferences(state.editorSlideSettings);
  state.slides = state.slides.map(slide => ({ ...slide, elements: hydrateMediaReferences(slide.elements), settings: hydrateMediaReferences(slide.settings) }));
  state.templates = state.templates.map(template => ({ ...template, document: hydrateMediaReferences(template.document) }));
  renderMediaLibrary();
  if (slideDialog.open) renderEditorCanvas();
}
function updateMediaMultiSelection() {
  const count = state.mediaSelectedIds?.size || 0;
  const button = document.querySelector('#media-create-slides');
  button.disabled = !count || Boolean(state.bulkSlideImporting);
  button.textContent = `${count} Slide${count === 1 ? '' : 's'} erstellen`;
}
function requestMediaSlideImport(assets){
  document.querySelector('#media-dialog').close();
  openSlideTagPicker('import');slideTagPicker.assets=assets;
}
async function createSlidesFromMedia(assets,tags=[]) {
  if (state.bulkSlideImporting) return;
  state.lastBulkSlideImportSucceeded=false;
  state.bulkSlideImporting = true;
  document.querySelectorAll('[data-action="bulk-media-slides"]').forEach(button => { button.disabled = true; });
  updateMediaMultiSelection();
  try {
    const videoDurations=await selectedVideoDurations(assets);
    const result = await apiRequest('/api/slides/from-media', { method: 'POST', body: JSON.stringify({ mediaAssetIds: assets.map(asset => asset.id),tags,videoDurations }) });
    document.querySelector('#media-dialog').close();
    state.lastBulkSlideImportSucceeded=true;
    await loadContent();
    showToast(`${result.slides.length} Slides als Entwürfe erstellt. Du kannst sie jetzt bearbeiten und Kanälen hinzufügen.`);
  } catch (error) { showToast(error.message); }
  finally {
    state.bulkSlideImporting = false;
    document.querySelectorAll('[data-action="bulk-media-slides"]').forEach(button => { button.disabled = false; });
    updateMediaMultiSelection();
  }
}
document.querySelectorAll('[data-action="bulk-media-slides"]').forEach(button => button.addEventListener('click', async () => {
  try {
    if(kioskyRuntime.platform==='standalone')await refreshMedia();
    openMediaLibrary(requestMediaSlideImport, '', 'Bulk-Slide-Import: Eine Slide pro Bild oder Video (maximal 100)', { multiple: true });
  } catch (error) { showToast(error.message); }
}));
document.querySelector('#media-create-slides').addEventListener('click', () => {
  const assets = [...state.mediaSelectedIds].map(id => state.mediaAssets.find(asset => asset.id === id && !asset.deletedAt));
  if (assets.some(asset => !asset)) { showToast('Ein ausgewähltes Medium ist nicht mehr verfügbar. Bitte die Auswahl erneuern.'); return; }
  void requestMediaSlideImport(assets);
});
document.querySelector('[data-action="open-media-library"]').addEventListener('click', () => openMediaLibrary());
document.querySelector('#media-search').addEventListener('input', () => renderMediaBrowser('media', true));
document.querySelector('#media-page-search').addEventListener('input', () => renderMediaBrowser('media-page'));
document.querySelectorAll('[data-media-page-filter]').forEach(button => button.addEventListener('click', () => { state.mediaPageTypeFilter = button.dataset.mediaPageFilter; document.querySelectorAll('[data-media-page-filter]').forEach(item => item.classList.toggle('is-active', item === button)); renderMediaBrowser('media-page'); }));
async function createMediaFolder(page = false) { const name = window.prompt('Name des neuen Ordners:'); if (!name?.trim()) return; const parentId = page ? state.activeMediaPageFolderId : state.activeMediaFolderId; try { await apiRequest('/api/media/folders', { method: 'POST', body: JSON.stringify({ name: name.trim(), parentId: parentId || undefined }) }); await refreshMedia(); showToast(`Ordner „${name.trim()}“ wurde angelegt.`); } catch (error) { showToast(error.message); } }
async function addMediaUrl(page = false) { const src = window.prompt('Direkte Bild-, SVG- oder Video-URL (https://…):'); if (!src?.trim()) return; const name = window.prompt('Dateiname:', src.split('/').pop() || 'Externes Medium'); if (!name?.trim()) return; const type = /\.(mp4|webm)(?:\?|$)/i.test(src) ? 'video' : /\.svg(?:\?|$)/i.test(src) ? 'icon' : 'image', folderId = page ? state.activeMediaPageFolderId : state.activeMediaFolderId; try { await apiRequest('/api/media/assets', { method: 'POST', body: JSON.stringify({ name: name.trim(), folderId: folderId || undefined, type, src: src.trim() }) }); await refreshMedia(); showToast('Medien-URL wurde gespeichert.'); } catch (error) { showToast(error.message); } }
document.querySelector('[data-media-action="new-folder"]').addEventListener('click', () => createMediaFolder());
document.querySelector('[data-media-action="add-url"]').addEventListener('click', () => addMediaUrl());
document.querySelector('[data-media-page-action="new-folder"]').addEventListener('click', () => createMediaFolder(true));
document.querySelector('[data-media-page-action="add-url"]').addEventListener('click', () => addMediaUrl(true));
async function uploadMediaFiles(event,page=false){for(const file of[...event.target.files]){if(file.size>20_000_000){showToast(`„${file.name}“ ist größer als 20 MB und wurde übersprungen.`);continue;}const src=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file);}),folderId=page?state.activeMediaPageFolderId:state.activeMediaFolderId,type=file.type.startsWith('video/')?'video':file.type.includes('svg')?'icon':'image',dimensions=type==='video'?await probeVideoMetadata(src).catch(()=>({})):await imageSourceDimensions(src);try{await apiRequest('/api/media/assets',{method:'POST',body:JSON.stringify({name:file.name,folderId:folderId||undefined,type,src,metadata:{size:file.size,mimeType:file.type,width:dimensions.width,height:dimensions.height,duration:dimensions.duration}})});}catch(error){showToast(error.message);}}event.target.value='';await refreshMedia();showToast('Mediendatenbank wurde aktualisiert.');}
document.querySelector('#media-upload').addEventListener('change', event => uploadMediaFiles(event));
document.querySelector('#media-page-upload').addEventListener('change', event => uploadMediaFiles(event, true));

let mediaCropImage = null;
function drawMediaCrop() { if (!mediaCropImage) return; const canvas = document.querySelector('#media-crop-canvas'), context = canvas.getContext('2d'), ratioValue = document.querySelector('#media-crop-ratio').value, ratios = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '9:16': 9 / 16 }, ratio = ratios[ratioValue] || mediaCropImage.naturalWidth / mediaCropImage.naturalHeight; canvas.width = 960; canvas.height = Math.round(960 / ratio); const zoom = Number(document.querySelector('#media-crop-zoom').value) / 100, cover = Math.max(canvas.width / mediaCropImage.naturalWidth, canvas.height / mediaCropImage.naturalHeight) * zoom, width = mediaCropImage.naturalWidth * cover, height = mediaCropImage.naturalHeight * cover, x = (canvas.width - width) * Number(document.querySelector('#media-crop-x').value) / 100, y = (canvas.height - height) * Number(document.querySelector('#media-crop-y').value) / 100; context.clearRect(0, 0, canvas.width, canvas.height); context.drawImage(mediaCropImage, x, y, width, height); }
function mediaFolderOptions(selectedId) { return `<option value="">Alle Medien / ohne Ordner</option>${state.mediaFolders.map(folder => `<option value="${escapeHtml(folder.id)}" ${folder.id === selectedId ? 'selected' : ''}>${escapeHtml(folder.name)}</option>`).join('')}`; }
function openMediaEditor(id) { const asset = state.mediaAssets.find(item => item.id === id); if (!asset) return; document.querySelector('#media-edit-id').value = asset.id; document.querySelector('#media-edit-name').value = asset.name; document.querySelector('#media-edit-folder').innerHTML = mediaFolderOptions(asset.folderId); const imageControls = document.querySelector('#media-image-controls'), videoControls = document.querySelector('#media-video-controls'), canvas = document.querySelector('#media-crop-canvas'), video = document.querySelector('#media-trim-video'), editableImage = asset.type === 'image' && !asset.metadata?.system; imageControls.hidden = !editableImage; videoControls.hidden = asset.type !== 'video'; canvas.hidden = !editableImage; video.hidden = asset.type !== 'video'; if (editableImage) { mediaCropImage = new Image(); mediaCropImage.onload = drawMediaCrop; mediaCropImage.src = asset.src; } if (asset.type === 'video') { video.src = asset.src; document.querySelector('#media-trim-start').value = asset.metadata?.trimStart || 0; document.querySelector('#media-trim-end').value = asset.metadata?.trimEnd || ''; video.onloadedmetadata = () => { document.querySelector('#media-trim-end').max = video.duration; document.querySelector('#media-trim-start').max = video.duration; if (!document.querySelector('#media-trim-end').value) document.querySelector('#media-trim-end').value = video.duration.toFixed(1); }; } document.querySelector('#media-edit-dialog').showModal(); }
['media-crop-ratio', 'media-crop-zoom', 'media-crop-x', 'media-crop-y'].forEach(id => document.querySelector(`#${id}`).addEventListener('input', drawMediaCrop));
document.querySelector('#media-edit-form').addEventListener('submit', async event => { event.preventDefault(); const asset = state.mediaAssets.find(item => item.id === document.querySelector('#media-edit-id').value); if (!asset) return; const metadata = { ...(asset.metadata || {}) }; let src = asset.src; if (asset.type === 'image' && !asset.metadata?.system) { src = document.querySelector('#media-crop-canvas').toDataURL('image/jpeg', .9); metadata.crop = { ratio: document.querySelector('#media-crop-ratio').value, zoom: Number(document.querySelector('#media-crop-zoom').value), x: Number(document.querySelector('#media-crop-x').value), y: Number(document.querySelector('#media-crop-y').value) }; } if (asset.type === 'video') { const start = Number(document.querySelector('#media-trim-start').value || 0), end = Number(document.querySelector('#media-trim-end').value); if (!(end > start)) { showToast('Das Video-Ende muss nach dem Start liegen.'); return; } metadata.trimStart = start; metadata.trimEnd = end; metadata.duration = end - start; } try { await apiRequest(`/api/media/assets/${encodeURIComponent(asset.id)}`, { method: 'PUT', body: JSON.stringify({ name: document.querySelector('#media-edit-name').value.trim(), folderId: document.querySelector('#media-edit-folder').value || undefined, type: asset.type, src, metadata }) }); document.querySelector('#media-edit-dialog').close(); await refreshMedia(); showToast('Medium wurde aktualisiert.'); } catch (error) { showToast(error.message); } });

document.querySelector('#create-slide-button').addEventListener('click', async () => {
  const titleInput = document.querySelector('#new-slide-title');
  if (!titleInput.value.trim()) {
    titleInput.focus();
    return;
  }
  try {
    await flushSlideAutosave({ force: true, successMessage: `Slide „${titleInput.value.trim()}“ wurde gespeichert.` });
    slideDialog.close();
    await loadContent();
  } catch {}
});

document.querySelector('#archive-slide-button').addEventListener('click', async () => {
  const id = document.querySelector('#slide-edit-id').value;
  const title = document.querySelector('#new-slide-title').value.trim();
  if (!id || !window.confirm(`Slide „${title}“ wirklich archivieren?`)) return;
  try { clearTimeout(state.slideAutosaveTimer); state.slideDirty=false; await apiRequest(`/api/slides/${id}`, { method: 'DELETE' }); slideDialog.close(); await loadContent(); showToast(`Slide „${title}“ wurde archiviert.`); } catch (error) { showToast(error.message); }
});
document.querySelector('#duplicate-slide-button').addEventListener('click',async()=>{
  const id=document.querySelector('#slide-edit-id').value,title=document.querySelector('#new-slide-title').value.trim();
  if(!id)return;
  try{await flushSlideAutosave({force:true,silent:true});const result=await apiRequest(`/api/slides/${encodeURIComponent(id)}/duplicate`,{method:'POST'});slideDialog.close();await loadContent();openSlideEditor(slideForUi(result.slide),{menuCard:state.editingMenuCard});showToast(`Slide „${title}“ wurde dupliziert.`);}catch(error){showToast(error.message);}
});
document.querySelector('#delete-slide-button').addEventListener('click',async()=>{
  const id=document.querySelector('#slide-edit-id').value,title=document.querySelector('#new-slide-title').value.trim();
  if(!id||!window.confirm(`Slide „${title}“ endgültig löschen? Sie wird aus allen Kanälen entfernt und kann nicht wiederhergestellt werden.`))return;
  try{clearTimeout(state.slideAutosaveTimer);state.slideDirty=false;await apiRequest(`/api/slides/${encodeURIComponent(id)}/permanent`,{method:'DELETE'});slideDialog.close();await loadContent();showToast(`Slide „${title}“ wurde endgültig gelöscht.`);}catch(error){showToast(error.message);}
});

function renderTemplates() {
  const list=document.querySelector('#template-list'); if(!list)return;
  list.innerHTML=state.templates.map(template=>`<div class="template-list-item">${slideThumb({type:'custom',ratio:template.orientation,elements:template.document.elements||[],settings:template.document.settings||{}})}<span><strong>${escapeHtml(template.name)}</strong><small>${escapeHtml(template.description||'Wiederverwendbares Slide-Layout')} · ${escapeHtml(orientationLabels[template.orientation]||'Querformat')}</small></span><button class="button button-secondary" type="button" data-use-template-id="${escapeHtml(template.id)}">Verwenden</button><button class="button button-secondary" type="button" data-export-template-id="${escapeHtml(template.id)}">Exportieren</button><button class="button button-secondary" type="button" data-edit-template-id="${escapeHtml(template.id)}">Frei bearbeiten</button><button class="icon-button" type="button" data-delete-template-id="${escapeHtml(template.id)}" aria-label="${escapeHtml(template.name)} archivieren">×</button></div>`).join('')||'<p class="property-note">Noch keine Vorlage gespeichert.</p>';
  document.querySelector('#templates-export').disabled = !state.templates.length;
  list.querySelectorAll('[data-export-template-id]').forEach(button => button.addEventListener('click', () => exportContentPackage({ templates: [button.dataset.exportTemplateId] }, button)));
  list.querySelectorAll('[data-use-template-id]').forEach(button=>button.addEventListener('click',()=>{applyTemplate(button.dataset.useTemplateId);document.querySelector('#template-dialog').close();}));
  list.querySelectorAll('[data-edit-template-id]').forEach(button=>button.addEventListener('click',()=>{editTemplate(button.dataset.editTemplateId);document.querySelector('#template-dialog').close();}));
  list.querySelectorAll('[data-delete-template-id]').forEach(button=>button.addEventListener('click',async()=>{const template=state.templates.find(item=>item.id===button.dataset.deleteTemplateId);if(!template||!window.confirm(`Vorlage „${template.name}“ archivieren?`))return;try{await apiRequest(template.document?.menuTemplate?`/api/menus/templates/${template.id}`:`/api/templates/${template.id}`,{method:'DELETE'});await loadContent();showToast('Vorlage wurde archiviert.');}catch(error){showToast(error.message);}}));
}
function loadTemplateElements(template){state.editorElements=structuredClone(template.document.elements||[]).map(element=>({...element,...(element.type==='wayfinding'?{background:'transparent',logo:{src:'',position:'top-left'},clock:{enabled:false,position:'bottom-right'}}:{}),id:`element-${Date.now()}-${Math.random().toString(36).slice(2,6)}`}));state.editorEventSelection=structuredClone(template.document.eventSelection||{mode:'linked'});syncEditorEventSource();state.editorSlideSettings={...defaultSlideSettings(),...(structuredClone(template.document.settings||{})),background:{...defaultSlideSettings().background,...(structuredClone(template.document.settings?.background||{}))},logo:{...defaultSlideSettings().logo,...(structuredClone(template.document.settings?.logo||{}))},clock:{...defaultSlideSettings().clock,...(structuredClone(template.document.settings?.clock||{}))}};state.selectedEditorElementId=state.editorElements[0]?.id||null;document.querySelector('#editor-ratio').value=template.orientation;applyEditorOrientation(template.orientation,template.document.designOrientation);renderEditorCanvas();if(state.editorElements.some(element=>element.type==='event-overview'))refreshOverviewEvents();}
function applyTemplate(id){const template=state.templates.find(item=>item.id===id);if(!template){openSlideEditor();return;}openSlideEditor();loadTemplateElements(template);scheduleSlideAutosave({immediate:true,successMessage:`Vorlage „${template.name}“ wurde geladen und als Slide gespeichert.`});}
function editTemplate(id){const template=state.templates.find(item=>item.id===id);if(!template)return;openSlideEditor(null,{templateId:template.id,templateName:template.name});loadTemplateElements(template);}
function websiteSlidePayload(urlValue,name='',orientation='auto') {
  let url;try{url=new URL(String(urlValue).trim());}catch{throw new Error('Bitte eine vollständige HTTPS-Adresse eingeben.');}
  if(url.protocol!=='https:'||url.username||url.password||url.href.length>2048)throw new Error('Eine HTTPS-Adresse ohne eingebettete Zugangsdaten ist erforderlich.');
  if(!['auto','portrait','landscape'].includes(orientation))throw new Error('Das Slide-Format ist ungültig.');
  const title=String(name).trim()||url.hostname;if(title.length>100)throw new Error('Der Name darf höchstens 100 Zeichen enthalten.');
  return {name:title,type:'web',orientation,status:'draft',document:{designOrientation:orientation==='portrait'?'portrait':'landscape',elements:[{id:'website',type:'web',src:url.href,x:0,y:0,width:100,height:100,background:'transparent',opacity:100,rotation:0,padding:0}]}};
}
function openUrlSlideDialog() {
  if(state.currentUser?.role==='viewer')return;
  document.querySelector('#url-slide-form').reset();showAuthMessage('url-slide-message','');document.querySelector('#url-slide-dialog').showModal();
}
document.querySelectorAll('[data-action="url-slide"]').forEach(button=>button.addEventListener('click',openUrlSlideDialog));
document.querySelector('#url-slide-form').addEventListener('submit',async event=>{
  event.preventDefault();if(state.currentUser?.role==='viewer')return;
  const form=event.currentTarget;form.inert=true;
  try {
    const payload=websiteSlidePayload(document.querySelector('#url-slide-url').value,document.querySelector('#url-slide-name').value,document.querySelector('#url-slide-orientation').value);
    const result=await apiRequest('/api/slides',{method:'POST',body:JSON.stringify({...payload,tags:scopedTags([])})});
    await loadContent();document.querySelector('#url-slide-dialog').close();openSlideEditor(slideForUi(result.slide));showToast('Website-Slide als Entwurf erstellt. Vorschau prüfen und anschließend einem Kanal hinzufügen.');
  }catch(error){showAuthMessage('url-slide-message',error.message);}finally{form.inert=false;}
});

function openTemplateChooser(){const list=document.querySelector('#template-chooser-list'),templates=state.templates.map((template,index)=>`<label class="template-choice"><input type="radio" name="template-choice" value="${escapeHtml(template.id)}" ${index===0?'checked':''}><span class="template-choice-preview">${slideThumb({type:'custom',ratio:template.orientation,elements:template.document.elements||[],settings:template.document.settings||{}})}</span><span><strong>${escapeHtml(template.name)}</strong><small>${escapeHtml(orientationLabels[template.orientation]||'Querformat')} · ${escapeHtml(template.description||'Wiederverwendbares Layout')}</small></span></label>`).join('');list.innerHTML=`<label class="template-choice"><input type="radio" name="template-choice" value="__website"><span class="template-choice-preview blank-slide-preview">↗</span><span><strong>Website / externes Display</strong><small>Slide direkt aus einer HTTPS-URL erstellen</small></span></label>${templates}<label class="template-choice"><input type="radio" name="template-choice" value="__blank" ${state.templates.length?'':'checked'}><span class="template-choice-preview blank-slide-preview">＋</span><span><strong>Ohne Vorlage</strong><small>Leeren Blanko-Slide öffnen</small></span></label>`;showAuthMessage('template-chooser-message','');document.querySelector('#template-chooser-dialog').showModal();}
document.querySelector('[data-action="blank-slide"]').addEventListener('click',()=>openSlideEditor());
document.querySelector('[data-action="use-template"]').addEventListener('click',openTemplateChooser);
document.querySelector('#template-chooser-form').addEventListener('submit',event=>{event.preventDefault();const selected=document.querySelector('input[name="template-choice"]:checked');if(!selected){showAuthMessage('template-chooser-message','Bitte wähle eine Vorlage aus.');return;}document.querySelector('#template-chooser-dialog').close();selected.value==='__website'?openUrlSlideDialog():selected.value==='__blank'?openSlideEditor():applyTemplate(selected.value);});
document.querySelector('[data-action="manage-templates"]').addEventListener('click',()=>{renderTemplates();document.querySelector('#template-dialog').showModal();});
document.querySelector('[data-action="save-template"]').addEventListener('click',async()=>{const current=state.templates.find(item=>item.id===state.editingTemplateId);const suggested=document.querySelector('#new-slide-title').value.trim()||'Neue Vorlage';const name=current?suggested:window.prompt('Name der neuen Slide-Vorlage:',`${suggested} Vorlage`);if(!name)return;const wayfinding=state.editorElements.some(element=>element.type==='wayfinding');const payload={name,description:wayfinding?'Flexibles ¼–½–¼-Layout mit Zeilen, Pfeilen, Logo und Uhrzeit':`${state.editorElements.filter(element=>element.type==='event-field').length} dynamische Veranstaltungsfelder`,orientation:document.querySelector('#editor-ratio').value,status:'active',document:{...(current?.document?.menuTemplate?{menuTemplate:true}:{}),...(current?.document?.advertisingTemplate?{advertisingTemplate:true}:{}),designOrientation:state.editorAutoDesignOrientation,eventSelection:structuredClone(state.editorEventSelection||{mode:'linked'}),settings:structuredClone(state.editorSlideSettings),elements:stripOverviewRuntime(structuredClone(state.editorElements))}};try{await apiRequest(current?.document?.menuTemplate?`/api/menus/templates/${current.id}`:current?`/api/templates/${current.id}`:'/api/templates',{method:current?'PUT':'POST',body:JSON.stringify(payload)});await loadContent();if(current)slideDialog.close();if(current?.document?.menuTemplate)await loadMenuModuleSettings();showToast(`Vorlage „${name}“ wurde ${current?'aktualisiert':'gespeichert'}.`);}catch(error){showToast(error.message);}});

['channel-transition', 'channel-orientation', 'channel-repeat'].forEach(id => document.querySelector(`#${id}`).addEventListener('change', () => {
  updateChannelPreviewFormat();
  commitChannelHistoryStep();
  saveChannelState();
}));
document.querySelector('#channel-undo-button').addEventListener('click', undoChannel);
document.querySelector('#channel-redo-button').addEventListener('click', redoChannel);
document.querySelector('#slide-undo-button').addEventListener('click', undoEditor);
document.querySelector('#slide-redo-button').addEventListener('click', redoEditor);

async function persistActiveChannel() {
  const channel = activeChannel();
  if (!channel || state.currentUser?.role==='designer') return null;
  state.playlist = state.playlist.map((entry, index) => ({ ...entry, duration: Math.max(3, Number(document.querySelector(`[data-duration-index="${index}"]`)?.value || entry.duration)), transition: document.querySelector(`[data-transition-index="${index}"]`)?.value || entry.transition || 'inherit' }));
  const payload = { name: channel.name, description: channel.description, eventId: channel.eventId,tags:scopedTags(channel.tags||[]),locationIds:channel.locationIds||[], status: channel.status, orientation: document.querySelector('#channel-orientation').value, defaultTransition: document.querySelector('#channel-transition').value, repeatEnabled: document.querySelector('#channel-repeat').checked, items: state.playlist.map(entry => ({ slideId: entry.slideId, advertisingInterstitial:entry.advertisingInterstitial===true, durationSeconds: Number(entry.duration), transition: entry.transition || 'inherit' })) };
  const result = await apiRequest(`/api/channels/${channel.id}`, { method: 'PUT', body: JSON.stringify(payload) });
  const index = state.channels.findIndex(item => item.id === result.channel.id);
  if (index >= 0) state.channels[index] = result.channel;
  document.querySelector('#channel-builder-title').textContent = result.channel.name;
  renderChannelOverview();
  return result.channel;
}

async function flushChannelAutosave(options = {}) {
  clearTimeout(state.channelAutosaveTimer);
  state.channelAutosaveTimer = null;
  if (!activeChannel() || (!state.channelDirty && !options.force)) return null;
  const revision = state.channelSaveRevision;
  state.channelDirty = false;
  setAutosaveStatus('channel', 'saving', 'Speichert …');
  const operation = state.channelSaveChain.catch(() => {}).then(() => persistActiveChannel());
  state.channelSaveChain = operation;
  try {
    const channel = await operation;
    if (state.channelSaveRevision === revision && !state.channelDirty) setAutosaveStatus('channel', 'saved', savedAtLabel());
    if (options.successMessage) showToast(options.successMessage);
    return channel;
  } catch (error) {
    state.channelDirty = true;
    setAutosaveStatus('channel', 'error', 'Speichern fehlgeschlagen');
    showToast(`Autosave fehlgeschlagen: ${error.message}`);
    throw error;
  }
}

const channelDialog = document.querySelector('#channel-dialog');
function openChannelEditor(channel = null) {
  document.querySelector('#channel-form').reset();
  document.querySelector('#channel-edit-id').value = channel?.id || '';
  document.querySelector('#channel-dialog-title').textContent = channel ? 'Kanal bearbeiten' : 'Kanal anlegen';
  document.querySelector('#channel-name').value = channel?.name || '';
  document.querySelector('#channel-description').value = channel?.description || '';
  document.querySelector('#channel-tags').value=scopedTags(channel?.tags||[]).join(', ');
  const selectedLocations=new Set(channel?.locationIds||[]),locationOptions=document.querySelector('#channel-location-options');
  locationOptions.innerHTML=state.locations.length?state.locations.map(location=>`<label><input type="checkbox" value="${escapeHtml(location.id)}" ${selectedLocations.has(location.id)?'checked':''}> ${escapeHtml(location.name)}</label>`).join(''):'<p class="property-note">Noch keine Standorte vorhanden.</p>';
  document.querySelector('#channel-event').value = channel?.eventId || '';
  document.querySelector('#channel-status').value = channel?.status || 'draft';
  document.querySelector('#archive-channel-button').hidden = !channel || state.currentUser?.role === 'viewer';
  document.querySelector('#delete-channel-button').hidden = !channel || state.currentUser?.role !== 'admin';
  channelDialog.showModal();
}
document.querySelectorAll('[data-action="new-channel"]').forEach(button => button.addEventListener('click', () => openChannelEditor()));
document.querySelector('[data-action="edit-channel"]').addEventListener('click', () => openChannelEditor(activeChannel()));
document.querySelector('#channel-form').addEventListener('submit', async event => {
  event.preventDefault();
  const id = document.querySelector('#channel-edit-id').value;
  const current = id ? state.channels.find(channel => channel.id === id) : null;
  const payload = { name: document.querySelector('#channel-name').value.trim(), description: document.querySelector('#channel-description').value.trim() || undefined,tags:scopedTags(tagInput(document.querySelector('#channel-tags').value)),locationIds:[...document.querySelectorAll('#channel-location-options input:checked')].map(input=>input.value), eventId: document.querySelector('#channel-event').value || undefined, status: document.querySelector('#channel-status').value, orientation: current?.orientation || 'auto', defaultTransition: current?.defaultTransition || 'fade', repeatEnabled: current?.repeatEnabled ?? true, items: current?.items || [] };
  try {
    const result = await apiRequest(id ? `/api/channels/${id}` : '/api/channels', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    channelDialog.close();
    await loadContent(result.channel.id);
    showToast(`Kanal „${payload.name}“ wurde ${id ? 'aktualisiert' : 'angelegt'}.`);
  } catch (error) { showToast(error.message); }
});
document.querySelector('#archive-channel-button').addEventListener('click', async () => {
  const channel = activeChannel(); if (!channel || !window.confirm(`Kanal „${channel.name}“ wirklich archivieren?`)) return;
  try { await apiRequest(`/api/channels/${channel.id}`, { method: 'DELETE' }); channelDialog.close(); await loadContent(null); showToast('Kanal wurde archiviert.'); } catch (error) { showToast(error.message); }
});
document.querySelector('#delete-channel-button').addEventListener('click',async()=>{
  const id=document.querySelector('#channel-edit-id').value,channel=state.channels.find(item=>item.id===id);
  if(!channel||!window.confirm(`Kanal „${channel.name}“ endgültig löschen? Zeitpläne und Zuweisungen dieses Kanals werden ebenfalls entfernt. Dieser Vorgang kann nicht rückgängig gemacht werden.`))return;
  try{await apiRequest(`/api/channels/${encodeURIComponent(channel.id)}/permanent`,{method:'DELETE'});channelDialog.close();await loadContent(null);showToast(`Kanal „${channel.name}“ wurde endgültig gelöscht.`);}catch(error){showToast(error.message);}
});
document.querySelector('[data-action="duplicate-channel"]').addEventListener('click', async () => {
  const channel = activeChannel(); if (!channel) return;
  try { const result = await apiRequest(`/api/channels/${channel.id}/duplicate`, { method: 'POST' }); await loadContent(result.channel.id); showToast(`Kopie „${result.channel.name}“ wurde angelegt.`); } catch (error) { showToast(error.message); }
});
document.querySelector('[data-action="save-channel"]').addEventListener('click', async () => {
  try {
    await flushChannelAutosave({ force: true, successMessage: 'Kanal und Abspielreihenfolge wurden gespeichert.' });
  } catch {}
});
document.querySelector('[data-action="preview-channel"]').addEventListener('click', openChannelPreview);

// The editor preview uses the same slide renderer as the live display, without
// display registration, heartbeat, commands, offline caches or public preview URLs.
function channelPreviewItems(channel, slides, events, nowMs=Date.now()) {
  const byId=new Map(slides.map(slide=>[slide.id,slide]));
  const eventsById=new Map(events.map(event=>[event.id,event]));
  return channel.items.flatMap(entry=>{
    const slide=entry.slide||byId.get(entry.slideId);
    if(!slide||slide.deletedAt||slide.status==='archived'||(slide.startsAt&&!(Date.parse(slide.startsAt)<=nowMs))||(slide.endsAt&&!(Date.parse(slide.endsAt)>nowMs)))return[];
    const previewSlide={...slide,document:previewOverviewDocument(slide.document,events,nowMs)};return [{...entry,slide:previewSlide,event:selectSlideEvent(events,slide.document?.eventSelection||{},eventsById.get(slide.eventId||channel.eventId)||null,nowMs)}];
  });
}

function channelPreviewPosition(items, elapsedMs, repeatEnabled) {
  if(!items.length)return null;
  const durations=items.map(item=>Math.max(0.001,Number(item.durationSeconds)||12)*1000);
  const cycleMs=durations.reduce((sum,value)=>sum+value,0),elapsed=Math.max(0,elapsedMs);
  if(!repeatEnabled&&elapsed>=cycleMs)return {index:items.length-1,elapsedMs:durations.at(-1),remainingMs:0,finished:true,cycle:0};
  const cycle=repeatEnabled?Math.floor(elapsed/cycleMs):0;
  let cursor=repeatEnabled?elapsed%cycleMs:elapsed;
  for(let index=0;index<durations.length;index+=1){
    if(cursor<durations[index])return {index,elapsedMs:cursor,remainingMs:durations[index]-cursor,finished:false,cycle};
    cursor-=durations[index];
  }
  return null;
}

let channelPreviewSession=null,channelPreviewGeneration=0;
function closeChannelPreview() {
  channelPreviewGeneration+=1;
  if(channelPreviewSession){clearInterval(channelPreviewSession.timer);channelPreviewSession.resizeObserver?.disconnect();}
  channelPreviewSession=null;
  const slide=document.querySelector('#channel-preview-slide');
  releasePlaybackMedia(slide);
  // Removing embedded media also stops their network/audio/animation activity.
  slide.replaceChildren();
  document.querySelector('#channel-preview-stage').classList.remove('is-paused');
}

function scaleChannelPreview() {
  const session=channelPreviewSession;if(!session)return;
  const viewport=document.querySelector('#channel-preview-viewport'),stage=document.querySelector('#channel-preview-stage');
  const portrait=session.channel.orientation==='portrait',width=portrait?1080:1920,height=portrait?1920:1080;
  const scale=Math.min(viewport.clientWidth/width,Math.max(120,window.innerHeight*.62)/height);
  viewport.style.height=`${height*scale}px`;
  stage.style.width=`${width}px`;stage.style.height=`${height}px`;stage.style.left=`${(viewport.clientWidth-width*scale)/2}px`;stage.style.transform=`scale(${scale})`;
}

function tickChannelPreview(force=false) {
  const session=channelPreviewSession;if(!session)return;
  const root=document.querySelector('#channel-preview-stage');let surface=document.querySelector('#channel-preview-slide');
  const items=channelPreviewItems(session.channel,session.slides,session.events,editorOverviewNow());
  const signature=items.map(item=>`${item.slide.id}:${item.durationSeconds}`).join('|');
  if(signature!==session.signature){session.signature=signature;session.elapsedMs=0;session.startedAt=performance.now();session.renderKey=null;}
  const elapsed=session.elapsedMs+(session.paused?0:performance.now()-session.startedAt);
  const position=channelPreviewPosition(items,elapsed,session.channel.repeatEnabled);
  const controls=document.querySelectorAll('[data-channel-preview-control]');
  controls.forEach(control=>{control.disabled=!position;});
  if(!position){
    surface.classList.add('is-visible');if(session.renderKey!=='empty'){releasePlaybackMedia(surface);surface.innerHTML='<div class="player-empty-channel"><strong>Keine aktuell gültigen Slides</strong><p>Slides hinzufügen oder deren Gültigkeitszeitraum prüfen.</p></div>';session.renderKey='empty';}
    document.querySelector('#preview-slide-count').textContent='0 Slides abspielbar';
    return;
  }
  const item=items[position.index],key=`${position.cycle}:${position.index}`;
  if(force||session.renderKey!==key){
    session.renderKey=key;
    const orientation=item.slide.orientation==='auto'?(session.channel.orientation==='portrait'?'portrait':'landscape'):item.slide.orientation==='portrait'?'portrait':'landscape';
    surface.dataset.transition=item.transition==='inherit'||!item.transition?session.channel.defaultTransition:item.transition;
    surface=renderPlaybackSlide(surface,root,item,orientation,!session.paused,position.elapsedMs);
    // Legacy documents use viewport units. Resolve them against the preview's
    // full-resolution stage rather than the surrounding administration window.
    surface.querySelectorAll('[style]').forEach(node=>{
      node.style.fontSize=node.style.fontSize.replace(/(-?[\d.]+)vw\b/g,(_,value)=>`${Number(value)*root.clientWidth/100}px`).replace(/(-?[\d.]+)vh\b/g,(_,value)=>`${Number(value)*root.clientHeight/100}px`);
    });
    surface.getBoundingClientRect(); // Commit the initial transition style before the next animation frame.
    if(session.paused)surface.querySelectorAll('video').forEach(video=>video.pause());
  }
  const clockSecond=Math.floor(Date.now()/1000);
  if(session.clockSecond!==clockSecond){session.clockSecond=clockSecond;updatePlaybackClocks(root);}
  const label=position.finished?'Wiedergabe beendet':session.paused?'Pausiert':`${Math.ceil(position.remainingMs/1000)} Sek. verbleibend`;
  document.querySelector('#preview-slide-count').textContent=`${position.index+1} / ${items.length} · ${item.slide.name} · ${label}`;
  document.querySelector('[data-channel-preview-control="pause"]').textContent=session.paused?'Fortsetzen':'Pause';
}

async function openChannelPreview() {
  const current=activeChannel();if(!current){showToast('Bitte zuerst einen Kanal anlegen.');return;}
  closeChannelPreview();
  const generation=channelPreviewGeneration;
  // Read the current editor, including focused controls not yet autosaved.
  const channel={...structuredClone(current),orientation:document.querySelector('#channel-orientation').value,defaultTransition:document.querySelector('#channel-transition').value,repeatEnabled:document.querySelector('#channel-repeat').checked,items:state.playlist.map((entry,index)=>({slideId:entry.slideId,slide:current.items.find(item=>item.slideId===entry.slideId)?.slide,durationSeconds:Math.max(0.001,Number(document.querySelector(`[data-duration-index="${index}"]`)?.value||entry.duration)||12),transition:document.querySelector(`[data-transition-index="${index}"]`)?.value||entry.transition||'inherit'}))};
  const dialog=document.querySelector('#preview-dialog');
  document.querySelector('#channel-preview-title').textContent=current.name;
  document.querySelector('#preview-slide-count').textContent='Aktuelle Inhalte werden geladen …';
  document.querySelectorAll('[data-channel-preview-control]').forEach(control=>{control.disabled=true;});
  if(!dialog.open)dialog.showModal();
  try{
    const [slides,events]=await Promise.all([licensedRead('/api/slides'),licensedRead('/api/events')]);
    if(generation!==channelPreviewGeneration||!dialog.open)return;
    if(events.serverTime)rememberOverviewClock(events);
    if((slides.data||[]).some(slide=>JSON.stringify(slide.document||{}).includes('countdownSchedule'))) {
      const previewItems=channelPreviewItems(channel,slides.data||[],events.data||[]);
      const ids=[...new Set(previewItems.map(item=>item.event?.id).filter(Boolean))];
      await Promise.all(ids.map(async id=>{const response=await apiRequest(`/api/events/${encodeURIComponent(id)}/schedule`);const event=(events.data||[]).find(item=>item.id===id);if(event)event.scheduleEntries=(response.data||[]).filter(entry=>!['internal','cancelled'].includes(entry.category));}));
      if(generation!==channelPreviewGeneration||!dialog.open)return;
    }
    channelPreviewSession={channel,slides:(slides.data||[]).map(slide=>({...slide,document:hydrateMediaReferences(slide.document||{})})),events:events.data||[],elapsedMs:0,startedAt:performance.now(),paused:false,signature:null,renderKey:null};
    const observer=new ResizeObserver(scaleChannelPreview);channelPreviewSession.resizeObserver=observer;
    observer.observe(document.querySelector('#channel-preview-viewport'));
    scaleChannelPreview();tickChannelPreview();
    channelPreviewSession.timer=setInterval(tickChannelPreview,100);
  }catch(error){if(generation===channelPreviewGeneration&&dialog.open)document.querySelector('#preview-slide-count').textContent=`Vorschau konnte nicht geladen werden: ${error.message}`;}
}

document.querySelector('#preview-dialog').addEventListener('close',closeChannelPreview);
document.querySelector('#preview-dialog').addEventListener('cancel',closeChannelPreview);
document.querySelectorAll('[data-channel-preview-control]').forEach(button=>button.addEventListener('click',()=>{
  const session=channelPreviewSession;if(!session)return;
  const action=button.dataset.channelPreviewControl;
  const items=channelPreviewItems(session.channel,session.slides,session.events,editorOverviewNow());
  const elapsed=session.elapsedMs+(session.paused?0:performance.now()-session.startedAt);
  if(action==='pause'){
    session.elapsedMs=elapsed;session.startedAt=performance.now();session.paused=!session.paused;
    document.querySelector('#channel-preview-stage').classList.toggle('is-paused',session.paused);
    document.querySelectorAll('#channel-preview-slide video').forEach(video=>{if(session.paused)video.pause();else video.play().catch(()=>{});});
  }else{
    const position=channelPreviewPosition(items,elapsed,session.channel.repeatEnabled);
    let next=action==='restart'?0:Math.max(0,(position?.index||0)+(action==='next'?1:-1));
    if(next>=items.length)next=session.channel.repeatEnabled?0:items.length-1;
    session.elapsedMs=items.slice(0,next).reduce((sum,item)=>sum+Math.max(0.001,Number(item.durationSeconds)||12)*1000,0);
    session.startedAt=performance.now();
  }
  tickChannelPreview(action!=='pause');
}));

// Display and group management
const displayDialog = document.querySelector('#display-dialog');
const groupDialog = document.querySelector('#group-dialog');

function saveDisplayState() {
  return true;
}

function playerUrl(displayOrSlug) {
  const display=typeof displayOrSlug==='string'?state.displays.find(item=>item.slug===displayOrSlug):displayOrSlug;
  const slug=typeof displayOrSlug==='string'?displayOrSlug:displayOrSlug?.slug;
  const url = new URL(kioskyRuntime.playerBaseUrl || window.location.href, window.location.href);
  url.search = `?display=${encodeURIComponent(slug)}`;
  if(display?.playerKey)url.searchParams.set('key',display.playerKey);
  url.hash = '';
  return url.toString();
}

state.locations=[];state.matrices=[];state.trash=[];state.displayPage=1;
async function loadDisplays(){const isCurrent=beginCatalogLoad('displays');try{if(!state.contentLoaded)await loadContent();const trashRequest=state.currentUser?.role==='viewer'?Promise.resolve({data:[]}):apiRequest('/api/trash');const [displayResult,groupResult,locationResult,matrixResult,trashResult]=await Promise.all([licensedRead('/api/displays'),apiRequest('/api/display-groups'),licensedRead('/api/locations'),apiRequest('/api/matrix-displays'),trashRequest]);if(!isCurrent())return;if(![displayResult?.data,groupResult?.data,locationResult?.data,matrixResult?.data,trashResult?.data].every(Array.isArray))throw new Error('Displays konnten nicht vollständig geladen werden. Der bisherige Stand bleibt erhalten.');state.displays=displayResult.data||[];state.groups=groupResult.data||[];state.locations=locationResult.data||[];state.matrices=matrixResult.data||[];state.trash=trashResult.data||[];state.displaysLoaded=true;renderDisplayStatus(state.displays);const channelOptions=`<option value="">Kein Standardkanal</option>${[...state.channels].sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true,sensitivity:'base'})).map(channel=>`<option value="${escapeHtml(channel.id)}">${escapeHtml(channel.name)}</option>`).join('')}`;document.querySelector('#display-channel').innerHTML=channelOptions;document.querySelector('#display-default-slide').innerHTML=`<option value="">Keine Standardslide</option>${[...state.slides].sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true,sensitivity:'base'})).map(slide=>`<option value="${escapeHtml(slide.id)}">${escapeHtml(slide.name)}</option>`).join('')}`;document.querySelector('#matrix-channel').innerHTML=channelOptions;document.querySelector('#matrix-slide').innerHTML=`<option value="">Keine Standardslide</option>${[...state.slides].sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true,sensitivity:'base'})).map(slide=>`<option value="${escapeHtml(slide.id)}">${escapeHtml(slide.name)}</option>`).join('')}`;document.querySelector('#display-location').innerHTML=`<option value="">Kein Standort</option>${state.locations.map(location=>`<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)}</option>`).join('')}`;document.querySelector('#display-location-filter').innerHTML=`<option value="">Alle Standorte</option>${state.locations.map(location=>`<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)}</option>`).join('')}`;document.querySelector('#display-group-filter').innerHTML=`<option value="">Alle Gruppen</option>${state.groups.map(group=>`<option value="${escapeHtml(group.id)}">${escapeHtml(group.name)}</option>`).join('')}`;renderDisplays();renderGroupManager();renderManagementTables();void loadPlayerHealth();}catch(error){if(!isCurrent())return;showToast(error.message);}}

function displayTheme(channel) {
  if (channel === 'Restaurant') return 'restaurant';
  if (channel === 'Tagesplan') return 'daily';
  if (channel === 'Sommerkonzert') return 'concert';
  return 'neutral';
}

function displayPreviewCopy(channel) {
  if (channel === 'Restaurant') return ['RESTAURANT', 'Heute geöffnet', 'bis 23:00 Uhr'];
  if (channel === 'Tagesplan') return ['HEUTE', '4 Veranstaltungen', 'Programm ansehen'];
  if (channel === 'Sommerkonzert') return ['KIOSKY', 'Sommerkonzert', 'Einlass 18:30 · Beginn 19:30'];
  return ['KIOSKY', 'Willkommen', 'Aktuelle Informationen'];
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
  } catch (error) {
    const textarea = document.createElement('textarea');
    textarea.value = value; document.body.appendChild(textarea); textarea.select(); document.execCommand('copy'); textarea.remove();
  }
}

// CSS coordinates and backing pixels differ on HiDPI monitors. Keep CSS sizes
// for layout/matrix geometry; the raster estimate describes the browser output,
// not a claim about an HDMI mode or a TV's physical panel.
function playerResolutionInfo(width,height,ratio=1){
  const valid=value=>Number.isFinite(Number(value))&&Number(value)>0;
  if(!valid(width)||!valid(height))return null;
  const density=valid(ratio)&&Number(ratio)>=.25&&Number(ratio)<=10?Number(ratio):1;
  return{width:Math.round(Number(width)),height:Math.round(Number(height)),ratio:density,rasterWidth:Math.round(Number(width)*density),rasterHeight:Math.round(Number(height)*density)};
}
function playerResolutionLabel(info){return info?`${info.width} × ${info.height} CSS-Pixel${info.ratio!==1?` · Raster ca. ${info.rasterWidth} × ${info.rasterHeight} Pixel · Pixeldichte ${info.ratio}`:''}`:'Noch keine Browsergröße gemeldet';}
function displayPresetDimensions(preset,orientation){const sizes={'1920x1080':[1920,1080],'3840x2160':[3840,2160],'4096x2160':[4096,2160]},size=Object.hasOwn(sizes,preset)?sizes[preset]:null;return size?{width:size[orientation==='portrait'?1:0],height:size[orientation==='portrait'?0:1]}:null;}
function syncDisplayResolutionPreset(){
  const width=Number(document.querySelector('#display-width').value),height=Number(document.querySelector('#display-height').value),orientation=document.querySelector('#display-orientation').value;
  document.querySelector('#display-resolution-preset').value=['1920x1080','3840x2160','4096x2160'].find(key=>{const size=displayPresetDimensions(key,orientation);return size.width===width&&size.height===height;})||'custom';
}
function applyDisplayResolutionPreset(){const size=displayPresetDimensions(document.querySelector('#display-resolution-preset').value,document.querySelector('#display-orientation').value);if(size){document.querySelector('#display-width').value=size.width;document.querySelector('#display-height').value=size.height;}}
function displayConfiguredResolution(display){return display.resolution||{width:1920,height:1080};}
function displayEffectiveResolution(display){return display.resolutionMode==='native'&&display.detectedResolution?display.detectedResolution:displayConfiguredResolution(display);}
function displayResolutionSummary(display){if(display.resolutionMode==='native'){const current=display.detectedResolution;return current?`Automatisch · ${playerResolutionLabel(playerResolutionInfo(current.width,current.height,display.devicePixelRatio))}`:'Automatisch · Monitor / Browserfenster';}const configured=displayConfiguredResolution(display);return`Fest · ${configured.width} × ${configured.height}`;}
function displayCanControl(){return state.currentUser?.canControlDisplays??['admin','editor'].includes(state.currentUser?.role);}
function displayCanManage(){return state.currentUser?.canManageDisplays??['admin','editor'].includes(state.currentUser?.role);}
function launcherDownloadMenu(display){if(!displayCanManage())return '';const base=`/api/displays/${encodeURIComponent(display.id)}/launcher/`,desktop=kioskyRuntime.platform==='standalone'?`<strong>Zugeordneter Player für dieses Display</strong><a href="${base}windows-x64">Windows 64 Bit <small>.exe</small></a><a href="${base}linux-x64">Ubuntu / Debian 64 Bit</a><a href="${base}linux-mint-x64">Linux Mint 64 Bit <small>Autostart</small></a><a href="${base}macos-universal">macOS <small>Apple Silicon & Intel · .app</small></a>`:'',pairing=`<button type="button" data-pair-player="${escapeHtml(display.id)}">Universal Player <small>Code koppeln</small></button>`,center=kioskyRuntime.playerCenterUrl||'/player';return`<details class="launcher-download"><summary title="Player einrichten" aria-label="Player für ${escapeHtml(display.name)} einrichten">↓</summary><div>${desktop}<strong>Universal Player</strong><a href="${escapeHtml(center)}" target="_blank" rel="noopener">Player Center öffnen <small>Downloads mit Kopplungscode</small></a>${pairing}<small>Der Universal Player zeigt beim ersten Start einen sechsstelligen Code. Diesen Code hier mit dem Display koppeln.</small></div></details>`;}

function renderDisplays() {
  const grid = document.querySelector('#display-table');
  if (!grid) return;
  document.querySelector('#display-total').textContent = state.displays.length;
  document.querySelector('#display-online').textContent = state.displays.filter(display => display.online).length;
  document.querySelector('#display-group-total').textContent = state.groups.length;
  renderDisplayLiveOverview();
  const query=document.querySelector('#display-search').value.trim().toLowerCase(),status=document.querySelector('#display-status-filter').value,location=document.querySelector('#display-location-filter').value,group=document.querySelector('#display-group-filter').value,matrix=document.querySelector('#display-matrix-filter').value;
  const filtered=state.displays.filter(display=>(!query||`${display.name} ${display.location||''} ${display.channel||''}`.toLowerCase().includes(query))&&(!status||(status==='online'?display.online:status==='offline'?!display.online&&display.status!=='disabled':display.status===status))&&(!location||display.locationId===location)&&(!group||(display.groupIds||[]).includes(group))&&(!matrix||(matrix==='yes'?display.matrix:!display.matrix)));
  const pageSize=25,pages=Math.max(1,Math.ceil(filtered.length/pageSize));state.displayPage=Math.min(Math.max(1,state.displayPage),pages);const rows=filtered.slice((state.displayPage-1)*pageSize,state.displayPage*pageSize);
  grid.innerHTML=`<div class="admin-row admin-head"><span>Name</span><span>Status</span><span>Typ / Auflösung</span><span>Standort</span><span>Gruppe</span><span>Inhalt</span><span>Matrix</span><span>Aktionen</span></div>${rows.map(display=>{const groups=state.groups.filter(item=>(display.groupIds||[]).includes(item.id)).map(item=>item.name);return`<div class="admin-row"><span><strong>${escapeHtml(display.name)}</strong><small>${escapeHtml(display.slug)}</small></span><span><b class="status-pill ${display.online?'online':display.status==='disabled'?'disabled':''}">${display.status==='disabled'?'Deaktiviert':display.online?'Online':'Offline'}</b><small>${display.lastSeenAt?formatLastSeen(display.lastSeenAt):'Noch nie verbunden'}</small></span><span>${escapeHtml(display.displayType||'standard')}<small>${escapeHtml(displayResolutionSummary(display))} · ${display.orientation==='portrait'?'Hoch':'Quer'}</small></span><span>${escapeHtml(display.location||'Ohne Standort')}</span><span>${escapeHtml(groups.join(', ')||'Ohne Gruppe')}</span><span>${escapeHtml(display.channel||'Kein Inhalt')}</span><span>${display.matrix?`<b class="matrix-badge">${escapeHtml(display.matrix.name)} · ${display.matrix.row+1}/${display.matrix.column+1}</b>`:'–'}</span><span class="row-actions"><button type="button" data-reload-display="${escapeHtml(display.id)}" ${!displayCanControl()?'hidden':''} title="Browser des Players vollständig neu laden (F5)">Player neu laden (F5)</button><button type="button" data-fullscreen-display="${escapeHtml(display.id)}" ${!displayCanControl()?'hidden':''} title="Vollbild auf dem Player aktivieren">Vollbild (F11)</button><button class="identify-display-action" type="button" data-identify-display="${escapeHtml(display.id)}" ${!displayCanControl()?'hidden':''} title="Informationen auf dem Display anzeigen">Display identifizieren</button><button type="button" data-copy-display="${escapeHtml(display.id)}" ${!display.playerKey?'hidden':''} title="URL kopieren">⧉</button><button type="button" data-open-display="${escapeHtml(display.id)}" ${!display.playerKey?'hidden':''} title="Player öffnen">↗</button>${launcherDownloadMenu(display)}<button type="button" data-edit-display="${escapeHtml(display.id)}" ${!displayCanManage()?'hidden':''} title="Bearbeiten">✎</button><button class="danger-action" type="button" data-delete-display="${escapeHtml(display.id)}" ${!displayCanManage()?'hidden':''} title="Display löschen">⌫ Löschen</button></span></div>`;}).join('')||'<p class="property-note">Keine Displays passen zu den Filtern.</p>'}`;
  document.querySelector('#display-page-info').textContent=`${filtered.length} Displays · Seite ${state.displayPage} von ${pages}`;

  grid.querySelectorAll('[data-copy-display]').forEach(button => button.addEventListener('click', async () => {
    const display = state.displays.find(item => item.id === button.dataset.copyDisplay);
    await copyText(playerUrl(display));
    showToast(`Player-URL für „${display.name}“ wurde kopiert.`);
  }));
  grid.querySelectorAll('[data-reload-display]').forEach(button=>button.addEventListener('click',async()=>{
    const display=state.displays.find(item=>item.id===button.dataset.reloadDisplay);if(!display)return;button.disabled=true;
    try{await apiRequest(`/api/operations/displays/${encodeURIComponent(display.id)}/commands`,{method:'POST',body:JSON.stringify({command:'reload'})});showToast(`Browser-Refresh für „${display.name}“ angefordert. Aktive Player übernehmen ihn beim nächsten Befehlsabruf.`);}
    catch(error){showToast(error.message);}finally{button.disabled=false;}
  }));
  grid.querySelectorAll('[data-fullscreen-display]').forEach(button=>button.addEventListener('click',async()=>{
    button.disabled=true;
    try{await apiRequest(`/api/operations/displays/${encodeURIComponent(button.dataset.fullscreenDisplay)}/commands`,{method:'POST',body:JSON.stringify({command:'fullscreen'})});showToast('Vollbild angefordert. Normale Browser können eine lokale Bestätigung verlangen.');}
    catch(error){showToast(error.message);}finally{button.disabled=false;}
  }));
  grid.querySelectorAll('[data-identify-display]').forEach(button=>button.addEventListener('click',async()=>{const display=state.displays.find(item=>item.id===button.dataset.identifyDisplay);button.disabled=true;try{await apiRequest(`/api/operations/displays/${display.id}/commands`,{method:'POST',body:JSON.stringify({command:'identify'})});showToast(`Identifikation wird auf „${display.name}“ angezeigt, sobald der Player erreichbar ist.`);}catch(error){showToast(error.message);}finally{button.disabled=false;}}));
  grid.querySelectorAll('[data-pair-player]').forEach(button=>button.addEventListener('click',()=>{button.closest('details')?.removeAttribute('open');openDisplayDialog(button.dataset.pairPlayer);setTimeout(()=>document.querySelector('#display-player-pairing-code').focus(),50);}));
  grid.querySelectorAll('[data-edit-display]').forEach(button => button.addEventListener('click', () => openDisplayDialog(button.dataset.editDisplay)));
  grid.querySelectorAll('[data-open-display]').forEach(button=>button.addEventListener('click',()=>{const display=state.displays.find(item=>item.id===button.dataset.openDisplay);window.open(playerUrl(display),'_blank','noopener');}));
  grid.querySelectorAll('[data-delete-display]').forEach(button=>button.addEventListener('click',async()=>{const display=state.displays.find(item=>item.id===button.dataset.deleteDisplay);if(!confirm(`Display „${display.name}“ in den Papierkorb verschieben?`))return;try{await apiRequest(`/api/displays/${display.id}`,{method:'DELETE'});await loadDisplays();showToast('Display wurde in den Papierkorb verschoben.');}catch(error){showToast(error.message);}}));
}

const displayOutputSnapshots=new Map();let displayOutputPollRunning=false;
function visibleDisplayOutputIds(cards,matrices,height){
  const ids=new Set();
  for(const card of cards){
    if(card.bottom < -height || card.top > height*2)continue;
    if(card.displayId)ids.add(card.displayId);
    if(card.matrixId)for(const member of matrices.find(matrix=>matrix.id===card.matrixId)?.members||[])ids.add(member.displayId);
  }
  return ids;
}
async function refreshDisplayOutputs(){
  if(displayOutputPollRunning||state.view!=='displays'||document.hidden||document.querySelector('dialog[open]')||!document.querySelector('#display-live-overview').open)return;
  displayOutputPollRunning=true;
  try{
    const visible=visibleDisplayOutputIds([...document.querySelectorAll('#display-live-table [data-output-display],#display-live-table [data-output-matrix]')].map(card=>{const rect=card.getBoundingClientRect();return{displayId:card.dataset.outputDisplay,matrixId:card.dataset.outputMatrix,top:rect.top,bottom:rect.bottom};}),state.matrices,window.innerHeight);
    const queue=state.displays.filter(display=>visible.has(display.id)),ids=new Set(state.displays.map(display=>display.id));for(const id of displayOutputSnapshots.keys())if(!ids.has(id))displayOutputSnapshots.delete(id);
    await Promise.all(Array.from({length:Math.min(2,queue.length)},async()=>{while(queue.length){const display=queue.shift();if(document.hidden||document.querySelector('dialog[open]')||!document.querySelector('#display-live-overview').open||state.view!=='displays')break;
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
      try{const output=await apiRequest(`/api/displays/${encodeURIComponent(display.id)}/output`,{cache:'no-store',signal:controller.signal});if(document.querySelector('#display-live-overview').open&&state.view==='displays')displayOutputSnapshots.set(display.id,{output,receivedAt:Date.now()});}
      catch{if(document.querySelector('#display-live-overview').open&&state.view==='displays')displayOutputSnapshots.set(display.id,{error:true,receivedAt:Date.now()});}finally{clearTimeout(timeout);}
    }}));
    renderDisplayLiveOverview();
  }finally{displayOutputPollRunning=false;}
}
function liveContentForDisplay(display){
  const snapshot=displayOutputSnapshots.get(display.id),output=snapshot?.output;
  if(!output||snapshot.error)return {channel:snapshot?.error?'Ausgabe nicht abrufbar':'Ausgabe wird ermittelt …',slide:'–',slideRecord:null,reported:false,lastSeenAt:display.lastSeenAt};
  const items=output.slides||[],serverTime=Date.parse(output.serverTime)||snapshot.receivedAt,now=serverTime+Date.now()-snapshot.receivedAt;
  const elapsed=Math.max(0,now-Number(output.playbackSync?.epochMs||serverTime));
  const position=channelPreviewPosition(items,elapsed,output.channel?.repeatEnabled!==false),item=position?items[position.index]:items[0];
  const slideRecord=item?.slide?slideForUi(item.slide):null;if(slideRecord){const orientation=item.slide.orientation==='auto'?(output.display?.orientation||display.orientation):item.slide.orientation;slideRecord.elements=playbackItemElements(item,orientation);slideRecord.ratio=orientation;}
  return {channel:output.warning?.title||output.emergency?.title||output.channel?.name||output.directSlide?.name||'Kein gültiger Inhalt',slide:item?.slide?.name||'–',slideRecord,event:item?.event||null,warning:output.warning||output.emergency,source:output.warning||output.emergency?'Warnung':output.assignment?'Preset / Zuweisung':'Aktuelle Konfiguration',reported:Boolean(display.currentSlideId),lastSeenAt:display.lastSeenAt};
}
function displayLivePreview(display){
  const live=liveContentForDisplay(display);
  const preview=live.warning?`<span class="display-live-empty" style="background:${/^#[0-9a-f]{6}$/i.test(live.warning.document?.backgroundColor||'')?live.warning.document.backgroundColor:'#b91c1c'};color:${/^#[0-9a-f]{6}$/i.test(live.warning.document?.textColor||'')?live.warning.document.textColor:'#ffffff'}"><strong>${escapeHtml(live.warning.title||'Warnung')}</strong><small>${escapeHtml(live.warning.message||live.warning.instructions||'')}</small></span>`:live.slideRecord?slideThumb(live.slideRecord,live.event):`<span class="display-live-empty"><strong>${escapeHtml(live.channel)}</strong></span>`;
  return `<article class="display-live-card" data-output-display="${escapeHtml(display.id)}"><div class="display-live-screen">${preview}<span class="display-live-state ${display.online?'is-online':''}">${display.online?'Verbunden':'Offline'}</span></div><footer><span><strong>${escapeHtml(display.name)}</strong><small>${escapeHtml(live.channel)} · ${escapeHtml(live.slide)}</small><small>${escapeHtml(live.source||'Konfigurierte Ausgabe')} · ${display.online?'Player verbunden':'Wiedergabe nicht bestätigt'}</small>${display.currentSlideName?`<small>Zuletzt gemeldet: ${escapeHtml(display.currentSlideName)}</small>`:''}</span><time>${display.lastSeenAt?escapeHtml(formatLastSeen(display.lastSeenAt)):'Noch nie verbunden'}</time></footer></article>`;
}

function matrixLivePreview(matrix){
  const members=[...matrix.members].sort((a,b)=>a.row-b.row||a.column-b.column),displayById=new Map(state.displays.map(display=>[display.id,display]));
  const cells=Array.from({length:matrix.rows*matrix.columns},(_,index)=>{const row=Math.floor(index/matrix.columns),column=index%matrix.columns,member=members.find(item=>item.row===row&&item.column===column),display=member?displayById.get(member.displayId):null,live=display?liveContentForDisplay(display):null;return`<span class="matrix-live-cell">${live?.slideRecord?slideThumb(live.slideRecord,live.event):`<i>${display?escapeHtml(live.channel):'Leer'}</i>`}</span>`;}).join('');
  const online=members.filter(member=>displayById.get(member.displayId)?.online).length,lastSeenAt=members.map(member=>displayById.get(member.displayId)?.lastSeenAt).filter(Boolean).sort().at(-1);
  return`<article class="display-live-card is-matrix" data-output-matrix="${escapeHtml(matrix.id)}"><div class="display-live-screen"><div class="matrix-live-preview" style="--matrix-columns:${matrix.columns};--matrix-rows:${matrix.rows}">${cells}</div><span class="display-live-state ${online===members.length&&members.length?'is-online':''}">${online}/${members.length} verbunden</span></div><footer><span><strong>${escapeHtml(matrix.name)}</strong><small>Matrix-Display · ${matrix.rows} × ${matrix.columns}</small></span><time>${lastSeenAt?escapeHtml(formatLastSeen(lastSeenAt)):'Noch nie verbunden'}</time></footer></article>`;
}
function renderDisplayLiveOverview(){
  const overview=document.querySelector('#display-live-overview'),table=document.querySelector('#display-live-table'),updated=document.querySelector('#display-live-updated');if(!overview||!table||!updated)return;
  if(!overview.open){table.replaceChildren();updated.textContent='Minimiert';return;}
  table.innerHTML=`${state.matrices.map(matrixLivePreview).join('')}${state.displays.map(displayLivePreview).join('')}`||'<p class="property-note">Noch keine Displays angelegt.</p>';
  updated.textContent=`Stand ${new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}`;
}

function renderManagementTables(){
  const groupQuery=document.querySelector('#group-search').value.trim().toLowerCase();document.querySelector('#group-table').innerHTML=`<div class="admin-row compact admin-head"><span>Gruppe</span><span>Displays</span><span>Status</span><span>Geändert</span><span>Aktionen</span></div>${state.groups.filter(group=>!groupQuery||group.name.toLowerCase().includes(groupQuery)).map(group=>`<div class="admin-row compact"><span><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(group.description||'Keine Beschreibung')}</small></span><span>${group.displayIds.length}</span><span><b class="status-pill">${escapeHtml(group.status||'active')}</b></span><span>${new Date(group.updatedAt).toLocaleDateString('de-DE')}</span><span class="row-actions"><button data-manage-group="${escapeHtml(group.id)}">✎</button><button data-remove-group="${escapeHtml(group.id)}">⌫</button></span></div>`).join('')||'<p class="property-note">Noch keine Displaygruppen vorhanden.</p>'}`;
  const matrixQuery=document.querySelector('#matrix-search').value.trim().toLowerCase();document.querySelector('#matrix-table').innerHTML=`<div class="admin-row compact admin-head"><span>Matrix</span><span>Raster</span><span>Auflösung</span><span>Status</span><span>Aktionen</span></div>${state.matrices.filter(matrix=>!matrixQuery||matrix.name.toLowerCase().includes(matrixQuery)).map(matrix=>`<div class="admin-row compact"><span><strong>${escapeHtml(matrix.name)}</strong><small>${matrix.members.length} Displays · ${escapeHtml(matrix.channelName||'Kein Standardinhalt')}</small></span><span>${matrix.rows} × ${matrix.columns}</span><span>${matrix.totalResolution.width} × ${matrix.totalResolution.height}</span><span><b class="status-pill ${matrix.status==='disabled'?'disabled':''}">${matrix.status==='active'?'Aktiv':'Deaktiviert'}</b></span><span class="row-actions"><button data-edit-matrix="${escapeHtml(matrix.id)}" title="Bearbeiten">✎</button><button data-duplicate-matrix="${escapeHtml(matrix.id)}" title="Duplizieren">⧉</button><button class="danger-action" data-delete-matrix="${escapeHtml(matrix.id)}" title="Matrix-Display löschen">⌫ Löschen</button></span></div>`).join('')||'<p class="property-note">Noch keine Matrix-Displays vorhanden.</p>'}`;
  const locationQuery=document.querySelector('#location-search').value.trim().toLowerCase();document.querySelector('#location-table').innerHTML=`<div class="admin-row compact admin-head"><span>Standort</span><span>Adresse</span><span>Displays</span><span>Warngebiet</span><span>Aktionen</span></div>${state.locations.filter(location=>!locationQuery||`${location.name} ${location.city||''}`.toLowerCase().includes(locationQuery)).map(location=>`<div class="admin-row compact"><span><strong>${escapeHtml(location.name)}</strong><small>${escapeHtml([location.buildingPart,location.floor,location.room].filter(Boolean).join(' · ')||'')}</small></span><span>${escapeHtml([location.street,location.houseNumber,location.postalCode,location.city].filter(Boolean).join(' '))||'–'}</span><span>${location.displayCount}</span><span>${escapeHtml(location.warningAreaCode||'–')}</span><span class="row-actions"><button data-edit-location="${escapeHtml(location.id)}" title="Bearbeiten">✎</button><button class="danger-action" data-delete-location="${escapeHtml(location.id)}" title="Standort löschen">⌫ Löschen</button></span></div>`).join('')||'<p class="property-note">Noch keine Standorte vorhanden.</p>'}`;
  const trashQuery=document.querySelector('#trash-search').value.trim().toLowerCase(),trashType=document.querySelector('#trash-type-filter').value;document.querySelector('#trash-table').innerHTML=`<div class="admin-row compact admin-head"><span>Element</span><span>Typ</span><span>Gelöscht am</span><span>Gelöscht von</span><span>Aktionen</span></div>${state.trash.filter(item=>(!trashQuery||item.name.toLowerCase().includes(trashQuery))&&(!trashType||item.type===trashType)).map(item=>`<div class="admin-row compact"><span><strong>${escapeHtml(item.name)}</strong></span><span>${escapeHtml({event:'Veranstaltung',slide:'Slide',channel:'Kanal',display:'Display',display_group:'Displaygruppe',location:'Standort',matrix:'Matrix-Display'}[item.type]||item.type)}</span><span>${new Date(item.deletedAt).toLocaleString('de-DE')}</span><span>${escapeHtml(item.deletedBy||'System')}</span><span class="row-actions"><button data-restore-trash="${escapeHtml(item.type)}:${escapeHtml(item.id)}" title="Wiederherstellen">↶</button><button data-purge-trash="${escapeHtml(item.type)}:${escapeHtml(item.id)}" title="Endgültig löschen">×</button></span></div>`).join('')||'<p class="property-note">Der Papierkorb ist leer.</p>'}`;
  document.querySelectorAll('[data-manage-group]').forEach(button=>button.addEventListener('click',()=>{renderGroupManager();document.querySelector(`[data-edit-group="${CSS.escape(button.dataset.manageGroup)}"]`)?.click();groupDialog.showModal();}));
  document.querySelectorAll('[data-remove-group]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Displaygruppe in den Papierkorb verschieben?'))return;try{await apiRequest(`/api/display-groups/${button.dataset.removeGroup}`,{method:'DELETE'});await loadDisplays();}catch(error){showToast(error.message);}}));
  document.querySelectorAll('[data-edit-location]').forEach(button=>button.addEventListener('click',()=>openLocationDialog(button.dataset.editLocation)));document.querySelectorAll('[data-delete-location]').forEach(button=>button.addEventListener('click',async()=>{const location=state.locations.find(item=>item.id===button.dataset.deleteLocation);if(!confirm(`Standort „${location.name}“ in den Papierkorb verschieben? Zugeordnete Displays bleiben erhalten und werden vom Standort gelöst.`))return;try{await apiRequest(`/api/locations/${location.id}`,{method:'DELETE'});await loadDisplays();showToast('Standort wurde in den Papierkorb verschoben.');}catch(error){showToast(error.message);}}));
  document.querySelectorAll('[data-edit-matrix]').forEach(button=>button.addEventListener('click',()=>openMatrixDialog(button.dataset.editMatrix)));document.querySelectorAll('[data-duplicate-matrix]').forEach(button=>button.addEventListener('click',async()=>{try{await apiRequest(`/api/matrix-displays/${button.dataset.duplicateMatrix}/duplicate`,{method:'POST'});await loadDisplays();showToast('Matrix wurde als deaktivierte Kopie angelegt.');}catch(error){showToast(error.message);}}));document.querySelectorAll('[data-delete-matrix]').forEach(button=>button.addEventListener('click',async()=>{const matrix=state.matrices.find(item=>item.id===button.dataset.deleteMatrix);if(!confirm(`Matrix-Display „${matrix.name}“ in den Papierkorb verschieben?`))return;try{await apiRequest(`/api/matrix-displays/${matrix.id}`,{method:'DELETE'});await loadDisplays();showToast('Matrix-Display wurde in den Papierkorb verschoben.');}catch(error){showToast(error.message);}}));
  document.querySelectorAll('[data-restore-trash]').forEach(button=>button.addEventListener('click',async()=>{const [type,...idParts]=button.dataset.restoreTrash.split(':');const id=idParts.join(':');try{await apiRequest(`/api/trash/${type}/${encodeURIComponent(id)}`,{method:'POST'});await loadDisplays();if(type==='event')await loadEvents();showToast('Element wurde wiederhergestellt.');}catch(error){showToast(error.message);}}));document.querySelectorAll('[data-purge-trash]').forEach(button=>button.addEventListener('click',async()=>{const [type,...idParts]=button.dataset.purgeTrash.split(':');const id=idParts.join(':');if(!confirm('Element endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden.'))return;try{await apiRequest(`/api/trash/${type}/${encodeURIComponent(id)}`,{method:'DELETE'});await loadDisplays();if(type==='event')await Promise.all([loadEvents(),loadContent()]);showToast('Element wurde endgültig gelöscht.');}catch(error){showToast(error.message);}}));
}

document.querySelectorAll('[data-display-tab]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-display-tab]').forEach(item=>item.classList.toggle('is-active',item===button));document.querySelectorAll('[data-display-tab-panel]').forEach(panel=>panel.classList.toggle('is-active',panel.dataset.displayTabPanel===button.dataset.displayTab));}));
document.querySelector('#display-live-overview').addEventListener('toggle',()=>{if(!document.querySelector('#display-live-overview').open)displayOutputSnapshots.clear();renderDisplayLiveOverview();void refreshDisplayOutputs();});
setInterval(()=>{void refreshDisplayOutputs();},10000);
let displayOutputScrollTimer;
window.addEventListener('scroll',()=>{if(state.view!=='displays')return;clearTimeout(displayOutputScrollTimer);displayOutputScrollTimer=setTimeout(()=>void refreshDisplayOutputs(),180);},{passive:true,capture:true});
['display-search','display-status-filter','display-location-filter','display-group-filter','display-matrix-filter'].forEach(id=>document.querySelector(`#${id}`).addEventListener('input',()=>{state.displayPage=1;renderDisplays();}));
['group-search','matrix-search','location-search','trash-search','trash-type-filter'].forEach(id=>document.querySelector(`#${id}`).addEventListener('input',renderManagementTables));
document.querySelectorAll('[data-display-page]').forEach(button=>button.addEventListener('click',()=>{state.displayPage+=Number(button.dataset.displayPage);renderDisplays();}));

function slugify(value) {
  return value.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function renderDisplayGroupOptions(selectedIds = []) {
  document.querySelector('#display-group-options').innerHTML = state.groups.map(group => `<label><input type="checkbox" value="${escapeHtml(group.id)}" ${selectedIds.includes(group.id) ? 'checked' : ''}><span>${escapeHtml(group.name)}</span><small>${group.displayIds.length} Displays</small></label>`).join('') || '<p class="property-note">Noch keine Gruppen angelegt.</p>';
}

function updateDisplayUrlPreview() {
  const slug = slugify(document.querySelector('#display-slug').value || document.querySelector('#display-name').value || 'neues-display');
  document.querySelector('#new-display-url').textContent = playerUrl(slug);
}

function syncDisplayResolutionFields(display=null){
  const fixed=document.querySelector('#display-resolution-mode').value==='fixed',fields=document.querySelector('#display-fixed-resolution-fields');
  fields.hidden=!fixed;
  fields.querySelectorAll('input,select').forEach(input=>{input.disabled=!fixed;});
  syncDisplayResolutionPreset();
  const detected=display?.detectedResolution;
  document.querySelector('#display-resolution-help').textContent=(fixed?'Feste Zielmaße für Planung und Matrix; der Player füllt weiterhin sein tatsächliches Fenster.':'Automatisch passend zum Monitorfenster, auch UHD / 4K und Hochformat.')+(detected?' Zuletzt gemeldet: '+playerResolutionLabel(playerResolutionInfo(detected.width,detected.height,display.devicePixelRatio))+'.':' Die Ausgabeauflösung wird am Gerät eingestellt; die Ausgabe kann hier in Kiosky gedreht werden.');
}

function renderDisplayDefaultOptions(){
  for(const [kind,selectId,searchId,rows,empty] of [['channel','display-channel','display-channel-search',state.channels,'Kein Standardkanal'],['slide','display-default-slide','display-slide-search',state.slides,'Keine Standardslide']]){
    const select=document.getElementById(selectId),input=document.getElementById(searchId),selected=select.value,query=input.value.trim().toLocaleLowerCase('de-DE');
    const sorted=[...rows].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'de',{numeric:true,sensitivity:'base'})||String(a.id).localeCompare(String(b.id)));
    const matches=sorted.filter(row=>!query||String(row.name||'').toLocaleLowerCase('de-DE').includes(query));
    const visible=sorted.filter(row=>row.id===selected||!query||String(row.name||'').toLocaleLowerCase('de-DE').includes(query));
    select.innerHTML=`<option value="">${empty}</option>`+visible.map(row=>`<option value="${escapeHtml(row.id)}">${escapeHtml(row.name)}</option>`).join('');select.value=selected;
    document.getElementById('display-'+kind+'-search-result').textContent=query?`${matches.length} Treffer${selected&&!matches.some(row=>row.id===selected)?' · aktuelle Auswahl bleibt erhalten':''}`:'';
  }
}
for(const id of ['display-channel-search','display-slide-search'])document.getElementById(id).addEventListener('input',renderDisplayDefaultOptions);
function renderDisplayDefaultFields(){
  const slide=document.querySelector('#display-default-content-type').value==='slide';
  document.querySelector('#display-default-slide-field').hidden=!slide;
  document.querySelector('#display-default-channel-field').hidden=slide;
}
document.querySelector('#display-default-content-type').addEventListener('change',renderDisplayDefaultFields);
function openDisplayDialog(displayId = null) {
  const display = state.displays.find(item => item.id === displayId);
  document.querySelector('#display-channel-search').value='';document.querySelector('#display-slide-search').value='';renderDisplayDefaultOptions();
  document.querySelector('#display-dialog-title').textContent = display ? 'Display bearbeiten' : 'Display hinzufügen';
  document.querySelector('#display-edit-id').value = display ? display.id : '';
  document.querySelector('#display-name').value = display ? display.name : '';
  document.querySelector('#display-slug').value = display ? display.slug : '';
  document.querySelector('#display-slug').dataset.manual = display ? 'true' : 'false';
  document.querySelector('#display-orientation').value = display ? display.orientation : 'landscape';
  document.querySelector('#display-rotation').value=String(display?.rotation||0);
  document.querySelector('#display-type').value=display?.displayType||'standard';
  document.querySelector('#display-resolution-mode').value=display?.resolutionMode||(display?'fixed':'native');
  document.querySelector('#display-width').value=display?.resolution?.width||1920;
  document.querySelector('#display-height').value=display?.resolution?.height||1080;
  document.querySelector('#display-channel').value = display?.defaultChannelId || '';
  document.querySelector('#display-default-content-type').value=display?.defaultContentType||'channel';
  document.querySelector('#display-default-slide').value=display?.defaultSlideId||'';
  renderDisplayDefaultFields();
  document.querySelector('#display-location').value=display?.locationId||'';
  document.querySelector('#display-status').value=display?.status||'active';
  document.querySelector('#display-cache-enabled').checked=display?.cacheEnabled!==false;
  document.querySelector('#display-player-pairing').hidden=!display;
  if(display)void loadDisplayPlayers(display.id);
  document.querySelector('#display-player-pairing-code').value='';
  document.querySelector('#display-player-pairing-status').textContent='';
  document.querySelector('#display-player-pairing-status').className='';
  const selectedGroups = display ? display.groupIds||[] : [];
  renderDisplayGroupOptions(selectedGroups);
  syncDisplayResolutionFields(display);
  updateDisplayUrlPreview();
  displayDialog.showModal();
}

document.querySelectorAll('[data-action="new-display"]').forEach(button => button.addEventListener('click', () => openDisplayDialog()));
document.querySelector('#display-name').addEventListener('input', event => {
  const slugInput = document.querySelector('#display-slug');
  if (slugInput.dataset.manual !== 'true') slugInput.value = slugify(event.target.value);
  updateDisplayUrlPreview();
});
document.querySelector('#display-slug').addEventListener('input', event => { event.target.dataset.manual = 'true'; event.target.value = slugify(event.target.value); updateDisplayUrlPreview(); });
document.querySelector('#display-resolution-mode').addEventListener('change',()=>syncDisplayResolutionFields());
document.querySelector('#display-resolution-preset').addEventListener('change',applyDisplayResolutionPreset);
document.querySelector('#display-orientation').addEventListener('change',applyDisplayResolutionPreset);
for(const id of ['display-width','display-height'])document.querySelector('#'+id).addEventListener('input',syncDisplayResolutionPreset);
let displayPlayersSequence=0;
document.querySelector('#player-rollout-save').addEventListener('click',async()=>{try{await apiRequest('/api/settings/player-rollout',{method:'PUT',body:JSON.stringify({percentage:Number(document.querySelector('#player-rollout-percentage').value)})});showToast('Update-Freigabe gespeichert.');}catch(error){showToast(error.message);}});
async function loadDisplayPlayers(displayId){
  if(state.currentUser?.role==='admin'&&state.currentUser?.canManageSettings!==false)apiRequest('/api/settings/player-rollout').then(value=>{document.querySelector('#player-rollout-percentage').value=String(value.percentage);}).catch(error=>showToast(error.message));
  const sequence=++displayPlayersSequence,root=document.querySelector('#display-players');root.textContent='Player werden geladen …';
  try{const result=await apiRequest(`/api/displays/${encodeURIComponent(displayId)}/players`);if(sequence!==displayPlayersSequence||document.querySelector('#display-edit-id').value!==displayId)return;
    root.innerHTML=result.data.length?result.data.map((player,index)=>`<div class="display-player-connection"><span><strong>${escapeHtml(player.name||('Player '+(index+1)))} · ${escapeHtml(player.platform||'Player')}</strong><small>${escapeHtml(player.id.slice(-8))} · ${player.online?'Online':'Offline'} · ${player.lastSeenAt?escapeHtml(formatLastSeen(player.lastSeenAt)):'Noch keine Rückmeldung'}</small></span><button type="button" class="button button-secondary" data-capture-player="${escapeHtml(player.id)}" ${displayCanControl()?'':'hidden'}>Bildschirmfoto</button><button type="button" class="button button-secondary" data-name-player="${escapeHtml(player.id)}" ${displayCanManage()?'':'hidden'}>Benennen</button><button type="button" class="button button-secondary" data-identify-player="${escapeHtml(player.id)}" ${displayCanControl()?'':'hidden'}>Identifizieren</button><button type="button" class="button button-secondary" data-unpair-player="${escapeHtml(player.id)}" ${displayCanManage()?'':'hidden'}>Entkoppeln</button></div>`).join(''):'<p>Noch keine einzeln verwaltbaren Player. Bestehende Player erscheinen nach ihrem nächsten Online-Start mit aktuellem Softwarestand.</p>';
  }catch(error){if(sequence===displayPlayersSequence)root.textContent=`Player konnten nicht geladen werden: ${error.message}`;}
}
document.querySelector('#refresh-display-players').addEventListener('click',()=>loadDisplayPlayers(document.querySelector('#display-edit-id').value));
async function unpairDisplayPlayer(playerId=null){
  const id=document.querySelector('#display-edit-id').value;if(!id)return;
  if(!confirm(playerId?'Diesen Player entkoppeln? Die anderen Player und die Inhalte des Displays bleiben erhalten.':'Alle Player dieses Displays entkoppeln? Auch bisherige direkte Player-URLs werden ungültig. Das Display und seine Inhalte bleiben erhalten.'))return;
  try{await apiRequest(`/api/displays/${encodeURIComponent(id)}/players${playerId?'/'+encodeURIComponent(playerId):''}`,{method:'DELETE'});await loadDisplayPlayers(id);showToast(playerId?'Player wurde entkoppelt.':'Alle Player wurden entkoppelt.');if(!playerId){await loadDisplays();updateDisplayUrlPreview();}}catch(error){showToast(error.message);}
}
document.querySelector('#display-players').addEventListener('click',async event=>{
 const button=event.target.closest('[data-capture-player]');if(!button)return;
 const displayId=document.querySelector('#display-edit-id').value,playerId=button.dataset.capturePlayer,path=`/api/displays/${encodeURIComponent(displayId)}/players/${encodeURIComponent(playerId)}`;
 button.disabled=true;try{
  await apiRequest(path,{method:'PUT',body:JSON.stringify({command:'screenshot'})});
  const deadline=Date.now()+65000;let result;
  while(Date.now()<deadline){await new Promise(resolve=>setTimeout(resolve,2000));if(document.querySelector('#display-edit-id').value!==displayId||!document.querySelector('#display-dialog').open)return;result=await apiRequest(path);if(result.data||result.unsupported)break;}
  if(result?.unsupported){showToast('Dieser Player unterstützt noch keine automatische Bildschirmaufnahme.');return;}
  if(!result?.data){showToast('Keine Aufnahme eingetroffen. Ist der Player online?');return;}
  const dialog=document.querySelector('#player-screenshot-dialog');dialog.querySelector('img').src=result.data;dialog.querySelector('time').textContent='Aufgenommen: '+new Date(result.capturedAt).toLocaleString();dialog.showModal();
 }catch(error){showToast(error.message);}finally{button.disabled=false;}
});
document.querySelector('#display-players').addEventListener('click',async event=>{
  const control=event.target.closest('[data-name-player],[data-identify-player]');if(!control)return;
  const displayId=document.querySelector('#display-edit-id').value,id=control.dataset.namePlayer||control.dataset.identifyPlayer;
  let input={command:'identify'};if(control.dataset.namePlayer){const name=window.prompt('Player-Name (höchstens 80 Zeichen)');if(name===null)return;input={name};}
  control.disabled=true;try{await apiRequest(`/api/displays/${encodeURIComponent(displayId)}/players/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify(input)});await loadDisplayPlayers(displayId);showToast(input.command?'Identifikation für diesen Player angefordert.':'Player-Name gespeichert.');}catch(error){showToast(error.message);}finally{control.disabled=false;}
});
document.querySelector('#display-players').addEventListener('click',event=>{const button=event.target.closest('[data-unpair-player]');if(button)void unpairDisplayPlayer(button.dataset.unpairPlayer);});
document.querySelector('#unpair-all-display-players').addEventListener('click',()=>unpairDisplayPlayer());
document.querySelector('#scan-pairing-code').addEventListener('click',()=>window.KioskyPairingScanner.open({vendorUrl:assetUrl('vendor/jsqr/jsQR.js'),onCode:code=>{document.querySelector('#display-player-pairing-code').value=code;document.querySelector('#display-player-pairing-status').textContent='QR-Code erkannt. Bitte zum Koppeln bestätigen.';document.querySelector('#pair-display-player').focus();}}));
document.querySelector('#display-player-pairing-code').addEventListener('input',event=>{event.target.value=event.target.value.toUpperCase().replace(/[^23456789A-HJ-NP-Z]/g,'').slice(0,6);});
document.querySelector('#display-player-pairing-code').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();document.querySelector('#pair-display-player').click();}});
document.querySelector('#pair-display-player').addEventListener('click',async()=>{
  const displayId=document.querySelector('#display-edit-id').value,code=document.querySelector('#display-player-pairing-code').value.trim().toUpperCase(),status=document.querySelector('#display-player-pairing-status'),button=document.querySelector('#pair-display-player');
  if(!displayId)return;
  if(code.length!==6){status.textContent='Bitte den vollständigen sechsstelligen Code eingeben.';status.className='is-error';return;}
  button.disabled=true;status.textContent='Kopplung wird geprüft …';status.className='';
  try{const display=state.displays.find(item=>item.id===displayId);await apiRequest(`/api/displays/${displayId}/pair`,{method:'POST',body:JSON.stringify({code})});status.textContent=`Player wurde erfolgreich mit „${display?.name||'dem Display'}“ gekoppelt.`;status.className='is-success';document.querySelector('#display-player-pairing-code').value='';showToast('Player wurde gekoppelt.');await loadDisplayPlayers(displayId);}
  catch(error){status.textContent=error.message;status.className='is-error';}
  finally{button.disabled=false;}
});
document.querySelector('#display-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.querySelector('#display-name').value.trim();
  const slug = slugify(document.querySelector('#display-slug').value);
  if (!name || !slug) { event.preventDefault(); showToast('Bitte Name und URL-Kennung ausfüllen.'); return; }
  const editId = document.querySelector('#display-edit-id').value;
  if (state.displays.some(display => display.slug === slug && display.id !== editId)) { event.preventDefault(); showToast('Diese URL-Kennung ist bereits vergeben.'); return; }
  const selectedGroups = [...document.querySelectorAll('#display-group-options input:checked')].map(input => input.value);
  const payload={name,slug,rotation:Number(document.querySelector('#display-rotation').value),orientation:document.querySelector('#display-orientation').value,displayType:document.querySelector('#display-type').value,resolutionMode:document.querySelector('#display-resolution-mode').value,width:Number(document.querySelector('#display-width').value)||1920,height:Number(document.querySelector('#display-height').value)||1080,defaultContentType:document.querySelector('#display-default-content-type').value,defaultSlideId:document.querySelector('#display-default-content-type').value==='slide'?document.querySelector('#display-default-slide').value||undefined:undefined,defaultChannelId:document.querySelector('#display-default-content-type').value==='channel'?document.querySelector('#display-channel').value||undefined:undefined,locationId:document.querySelector('#display-location').value||undefined,timezone:state.displays.find(display=>display.id===editId)?.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Berlin',status:document.querySelector('#display-status').value,cacheEnabled:document.querySelector('#display-cache-enabled').checked,groupIds:selectedGroups};
  try{await apiRequest(editId?`/api/displays/${editId}`:'/api/displays',{method:editId?'PUT':'POST',body:JSON.stringify(payload)});displayDialog.close();await loadDisplays();showToast(`Display „${name}“ wurde gespeichert.`);}catch(error){showToast(error.message);}
});

function renderGroupManager() {
  document.querySelector('#group-list').innerHTML = state.groups.map(group => `<div class="group-list-item"><button type="button" data-edit-group="${escapeHtml(group.id)}"><span class="target-icon">▦</span><span><strong>${escapeHtml(group.name)}</strong><small>${group.displayIds.length} Displays</small></span></button><button class="danger-action" type="button" data-delete-group="${escapeHtml(group.id)}" aria-label="${escapeHtml(group.name)} löschen">⌫ Löschen</button></div>`).join('');
  document.querySelector('#group-display-options').innerHTML = state.displays.map(display => `<label><input type="checkbox" value="${escapeHtml(display.id)}"><span>${escapeHtml(display.name)}</span><small>${display.orientation === 'portrait' ? 'Hochformat' : 'Querformat'}</small></label>`).join('');
  document.querySelectorAll('[data-edit-group]').forEach(button => button.addEventListener('click', () => {
    const group = state.groups.find(item => item.id === button.dataset.editGroup);
    document.querySelector('#group-edit-id').value = group.id;
    document.querySelector('#group-name').value = group.name;
    document.querySelectorAll('#group-display-options input').forEach(input => { input.checked = group.displayIds.includes(input.value); });
  }));
  document.querySelectorAll('[data-delete-group]').forEach(button => button.addEventListener('click', async () => {
    const group = state.groups.find(item => item.id === button.dataset.deleteGroup);
    if (!window.confirm(`Display-Gruppe „${group.name}“ in den Papierkorb verschieben?`)) return;
    try{await apiRequest(`/api/display-groups/${group.id}`,{method:'DELETE'});await loadDisplays();renderSchedule();showToast('Display-Gruppe wurde in den Papierkorb verschoben.');}catch(error){showToast(error.message);}
  }));
}

function resetGroupForm() {
  document.querySelector('#group-edit-id').value = '';
  document.querySelector('#group-name').value = '';
  document.querySelectorAll('#group-display-options input').forEach(input => { input.checked = false; });
}

document.querySelectorAll('[data-action="manage-groups"]').forEach(button => button.addEventListener('click', () => { renderGroupManager(); resetGroupForm(); groupDialog.showModal(); }));
document.querySelector('#reset-group-form').addEventListener('click', resetGroupForm);
document.querySelector('#group-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.querySelector('#group-name').value.trim();
  if (!name) return;
  const editId = document.querySelector('#group-edit-id').value;
  const displayIds = [...document.querySelectorAll('#group-display-options input:checked')].map(input => input.value);
  try{await apiRequest(editId?`/api/display-groups/${editId}`:'/api/display-groups',{method:editId?'PUT':'POST',body:JSON.stringify({name,displayIds})});await loadDisplays();renderSchedule();resetGroupForm();showToast(`Display-Gruppe „${name}“ wurde gespeichert.`);}catch(error){showToast(error.message);}
});

const locationDialog=document.querySelector('#location-dialog'),matrixDialog=document.querySelector('#matrix-dialog');
let warncellSearchTimer=0,warncellSearchSequence=0;
function resetWarncellSearch(location){clearTimeout(warncellSearchTimer);warncellSearchSequence+=1;const results=document.querySelector('#location-warning-results'),status=document.querySelector('#location-warning-status'),search=document.querySelector('#location-warning-search');search.value='';results.innerHTML='';results.hidden=true;status.className='warncell-search-status';status.textContent=location?.warningAreaCode?`Aktuell zugewiesen: ${location.warningAreaCode}`:'Mindestens zwei Zeichen eingeben.';}
function renderWarncellResults(items,query){const results=document.querySelector('#location-warning-results'),status=document.querySelector('#location-warning-status');results.innerHTML=items.map(item=>`<button class="warncell-result" type="button" role="option" data-warncell-id="${escapeHtml(item.id)}" data-warncell-name="${escapeHtml(item.name)}"><strong>${escapeHtml(item.name)}</strong><code>${escapeHtml(item.id)}</code><small>${escapeHtml([item.shortName!==item.name?item.shortName:'',item.abbreviation,item.state].filter(Boolean).join(' · '))}</small></button>`).join('');results.hidden=!items.length;status.className='warncell-search-status';status.textContent=items.length?`${items.length} passende Warngebiete – gewünschtes Gebiet auswählen.`:`Keine DWD-Warngebiete für „${query}“ gefunden.`;results.querySelectorAll('[data-warncell-id]').forEach(button=>button.addEventListener('click',()=>{document.querySelector('#location-warning-code').value=button.dataset.warncellId;status.className='warncell-search-status warncell-selection';status.textContent=`Ausgewählt: ${button.dataset.warncellName} · ${button.dataset.warncellId}`;results.hidden=true;}));}
async function searchWarncells(query){const sequence=++warncellSearchSequence,status=document.querySelector('#location-warning-status'),results=document.querySelector('#location-warning-results');if(query.length<2){results.hidden=true;results.innerHTML='';status.className='warncell-search-status';status.textContent='Mindestens zwei Zeichen eingeben.';return;}status.className='warncell-search-status';status.textContent='DWD-Warngebiete werden durchsucht …';try{const response=await apiRequest(`/api/dwd/warncells?q=${encodeURIComponent(query)}`);if(sequence!==warncellSearchSequence)return;renderWarncellResults(response.data||[],query);}catch(error){if(sequence!==warncellSearchSequence)return;results.hidden=true;status.className='warncell-search-status is-error';status.textContent=error.message;}}
document.querySelector('#location-warning-search').addEventListener('input',event=>{clearTimeout(warncellSearchTimer);const query=event.target.value.trim();warncellSearchTimer=window.setTimeout(()=>searchWarncells(query),250);});
function openLocationDialog(id=null){const location=state.locations.find(item=>item.id===id);document.querySelector('#location-form').reset();document.querySelector('#location-edit-id').value=location?.id||'';document.querySelector('#location-dialog-title').textContent=location?'Standort bearbeiten':'Standort anlegen';for(const [field,key] of Object.entries({name:'name',street:'street','house-number':'houseNumber','postal-code':'postalCode',city:'city',country:'country','building-part':'buildingPart',floor:'floor',room:'room','warning-code':'warningAreaCode',latitude:'latitude',longitude:'longitude',description:'description',timezone:'timezone','player-background':'playerBackgroundColor'}))document.querySelector(`#location-${field}`).value=location?.[key]??(field==='country'?'Deutschland':field==='timezone'?'Europe/Berlin':field==='player-background'?'#000000':'');document.querySelector('#location-coordinate-status').firstChild.textContent=location?.latitude!=null&&location?.longitude!=null?'Gespeicherte Koordinaten werden bei einer Adressänderung automatisch aktualisiert. Daten © ':'Koordinaten werden beim Speichern automatisch aus der Adresse ermittelt. Daten © ';resetWarncellSearch(location);locationDialog.showModal();}
document.querySelector('[data-action="new-location"]').addEventListener('click',()=>openLocationDialog());
document.querySelector('#location-form').addEventListener('submit',async event=>{event.preventDefault();const timezone=document.querySelector('#location-timezone').value.trim();try{new Intl.DateTimeFormat('de-DE',{timeZone:timezone}).format();}catch{showToast('Bitte eine gültige IANA-Zeitzone für den Standort eingeben, z. B. Europe/Berlin.');return;}const id=document.querySelector('#location-edit-id').value,payload={name:document.querySelector('#location-name').value.trim(),street:document.querySelector('#location-street').value.trim()||undefined,houseNumber:document.querySelector('#location-house-number').value.trim()||undefined,postalCode:document.querySelector('#location-postal-code').value.trim()||undefined,city:document.querySelector('#location-city').value.trim()||undefined,country:document.querySelector('#location-country').value.trim()||'Deutschland',buildingPart:document.querySelector('#location-building-part').value.trim()||undefined,floor:document.querySelector('#location-floor').value.trim()||undefined,room:document.querySelector('#location-room').value.trim()||undefined,warningAreaCode:document.querySelector('#location-warning-code').value.trim()||undefined,latitude:document.querySelector('#location-latitude').value||undefined,longitude:document.querySelector('#location-longitude').value||undefined,description:document.querySelector('#location-description').value.trim()||undefined,timezone,playerBackgroundColor:document.querySelector('#location-player-background').value,status:'active'};try{const result=await apiRequest(id?`/api/locations/${id}`:'/api/locations',{method:id?'PUT':'POST',body:JSON.stringify(payload)});locationDialog.close();await loadDisplays();const messages={found:'Standort gespeichert und Koordinaten automatisch ermittelt.',not_found:'Standort gespeichert, aber für die Adresse wurden keine Koordinaten gefunden.',error:`Standort gespeichert, aber die Koordinatensuche ist fehlgeschlagen: ${result.geocoding?.message||'Adressdienst nicht erreichbar.'}`,incomplete:'Standort gespeichert. Für die Koordinatensuche werden Ort sowie Straße oder Postleitzahl benötigt.',manual:'Standort mit den manuell angegebenen Koordinaten gespeichert.',disabled:'Standort gespeichert; die automatische Koordinatensuche ist deaktiviert.',unchanged:'Standort wurde gespeichert.'};showToast(messages[result.geocoding?.status]||'Standort wurde gespeichert.');}catch(error){showToast(error.message);}});

function matrixCellMembers(){return[...document.querySelectorAll('#matrix-grid select')].map(select=>{const display=state.displays.find(item=>item.id===select.value),resolution=display?displayEffectiveResolution(display):null;let previous={};try{previous=JSON.parse(decodeURIComponent(select.dataset.matrixMember||'%7B%7D'));}catch{}if(!display)return null;const same=previous.displayId===display.id;return{...(same?previous:{}),displayId:display.id,row:Number(select.dataset.row),column:Number(select.dataset.column),orientation:same?previous.orientation||display.orientation:display.orientation,physicalWidth:same?previous.physicalWidth||resolution.width:resolution.width,physicalHeight:same?previous.physicalHeight||resolution.height:resolution.height,scale:same?previous.scale||1:1};}).filter(Boolean);}
function syncMatrixContentFields(){const slide=document.querySelector('#matrix-content-type').value==='slide';document.querySelector('#matrix-slide-field').hidden=!slide;document.querySelector('#matrix-channel-field').hidden=slide;}
document.querySelector('#matrix-content-type').addEventListener('change',syncMatrixContentFields);
function renderMatrixGrid(existing=[]){const rows=Number(document.querySelector('#matrix-rows').value),columns=Number(document.querySelector('#matrix-columns').value),grid=document.querySelector('#matrix-grid');grid.style.gridTemplateColumns=`repeat(${columns},minmax(120px,1fr))`;grid.innerHTML=Array.from({length:rows*columns},(_,index)=>{const row=Math.floor(index/columns),column=index%columns,current=existing.find(item=>item.row===row&&item.column===column);return`<label class="matrix-cell" data-row="${row}" data-column="${column}"><small>Zeile ${row+1} · Spalte ${column+1}</small><select data-matrix-member="${escapeHtml(encodeURIComponent(JSON.stringify(current||{})))}" data-row="${row}" data-column="${column}"><option value="">Feld frei</option>${state.displays.map(display=>{const resolution=displayEffectiveResolution(display);return`<option value="${escapeHtml(display.id)}" ${current?.displayId===display.id?'selected':''}>${escapeHtml(display.name)} · ${resolution.width}×${resolution.height}${display.resolutionMode==='native'?' responsiv':''}</option>`;}).join('')}</select></label>`;}).join('');grid.querySelectorAll('select').forEach(select=>select.addEventListener('change',()=>{const duplicates=matrixCellMembers().filter((item,index,array)=>array.findIndex(other=>other.displayId===item.displayId)!==index);if(duplicates.length){showToast('Ein Display kann nur ein Matrixfeld belegen.');select.value='';}updateMatrixResolution();}));grid.querySelectorAll('.matrix-cell').forEach(cell=>{cell.addEventListener('dragover',event=>event.preventDefault());cell.addEventListener('drop',event=>{event.preventDefault();cell.querySelector('select').value=event.dataTransfer.getData('application/x-kiosky-display');cell.querySelector('select').dispatchEvent(new Event('change'));});});updateMatrixResolution();}
function updateMatrixResolution(){const members=matrixCellMembers(),rows=Number(document.querySelector('#matrix-rows').value),columns=Number(document.querySelector('#matrix-columns').value),width=Array.from({length:columns},(_,column)=>Math.max(0,...members.filter(item=>item.column===column).map(item=>item.orientation==='portrait'?item.physicalHeight:item.physicalWidth))).reduce((sum,value)=>sum+value,0),height=Array.from({length:rows},(_,row)=>Math.max(0,...members.filter(item=>item.row===row).map(item=>item.orientation==='portrait'?item.physicalWidth:item.physicalHeight))).reduce((sum,value)=>sum+value,0);document.querySelector('#matrix-resolution').textContent=`Gesamtauflösung: ${width} × ${height} px · ${members.length} Displays`;}
function openMatrixDialog(id=null){const matrix=state.matrices.find(item=>item.id===id);document.querySelector('#matrix-form').reset();document.querySelector('#matrix-edit-id').value=matrix?.id||'';document.querySelector('#matrix-dialog-title').textContent=matrix?'Matrix-Display bearbeiten':'Matrix-Display anlegen';document.querySelector('#matrix-name').value=matrix?.name||'';document.querySelector('#matrix-rows').value=matrix?.rows||1;document.querySelector('#matrix-columns').value=matrix?.columns||2;document.querySelector('#matrix-content-type').value=matrix?.defaultContentType||'channel';document.querySelector('#matrix-slide').value=matrix?.defaultSlideId||'';document.querySelector('#matrix-channel').value=matrix?.defaultChannelId||'';syncMatrixContentFields();document.querySelector('#matrix-status').value=matrix?.status||'active';document.querySelector('#matrix-description').value=matrix?.description||'';document.querySelector('#matrix-display-pool').innerHTML=state.displays.map(display=>`<button type="button" draggable="true" data-matrix-pool="${escapeHtml(display.id)}">${escapeHtml(display.name)}<small>${display.matrix?` · ${escapeHtml(display.matrix.name)}`:''}</small></button>`).join('');document.querySelectorAll('[data-matrix-pool]').forEach(button=>button.addEventListener('dragstart',event=>event.dataTransfer.setData('application/x-kiosky-display',button.dataset.matrixPool)));renderMatrixGrid(matrix?.members||[]);matrixDialog.showModal();}
document.querySelector('[data-action="new-matrix"]').addEventListener('click',()=>openMatrixDialog());['matrix-rows','matrix-columns'].forEach(id=>document.querySelector(`#${id}`).addEventListener('change',()=>renderMatrixGrid(matrixCellMembers())));
document.querySelector('#matrix-form').addEventListener('submit',async event=>{event.preventDefault();const id=document.querySelector('#matrix-edit-id').value,payload={name:document.querySelector('#matrix-name').value.trim(),description:document.querySelector('#matrix-description').value.trim()||undefined,rows:Number(document.querySelector('#matrix-rows').value),columns:Number(document.querySelector('#matrix-columns').value),defaultContentType:document.querySelector('#matrix-content-type').value,defaultSlideId:document.querySelector('#matrix-content-type').value==='slide'?document.querySelector('#matrix-slide').value||null:null,defaultChannelId:document.querySelector('#matrix-content-type').value==='channel'?document.querySelector('#matrix-channel').value||null:null,status:document.querySelector('#matrix-status').value,members:matrixCellMembers()};if(!payload.members.length){showToast('Bitte mindestens ein Display in der Matrix platzieren.');return;}try{await apiRequest(id?`/api/matrix-displays/${id}`:'/api/matrix-displays',{method:id?'PUT':'POST',body:JSON.stringify(payload)});matrixDialog.close();await loadDisplays();showToast('Matrix-Display wurde gespeichert.');}catch(error){showToast(error.message);}});

// Display scheduler
const dayKeys=['mo','di','mi','do','fr','sa','so'];
state.scheduleEntries=[];state.scheduleTargetOrder=[];state.scheduleDay=dayKeys[(new Date().getDay()+6)%7];state.scheduleView='day';state.scheduleEntrySavePromise=null;state.scheduleEntrySnapshot='';
state.scheduleTargetSearch='';
state.scheduleOnlineOnly=false;
try { state.scheduleOnlineOnly=localStorage.getItem('kiosky.scheduleOnlineOnly')==='true'; } catch {}
document.querySelector('#schedule-online-only').checked=state.scheduleOnlineOnly;
try{const saved=JSON.parse(localStorage.getItem('kiosky.scheduleViewState'));if(saved&&/^\d{4}-\d{2}-\d{2}$/.test(saved.weekStart)&&dayKeys.includes(saved.day)&&['day','week'].includes(saved.view)){const date=new Date(saved.weekStart+'T12:00:00'),base=scheduleBaseWeekStart(),offset=(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())-Date.UTC(base.getFullYear(),base.getMonth(),base.getDate()))/(7*86400000);if(Number.isInteger(offset)&&Math.abs(offset)<520){state.weekOffset=offset;state.scheduleDay=saved.day;state.scheduleView=saved.view;}}}catch{}
function rememberScheduleView(){try{localStorage.setItem('kiosky.scheduleViewState',JSON.stringify({weekStart:dateInputValue(scheduleWeekStart()),day:state.scheduleDay,view:state.scheduleView}));}catch{}}

function scheduleWeekStart(){const date=new Date();const day=(date.getDay()+6)%7;date.setHours(0,0,0,0);date.setDate(date.getDate()-day+(state.weekOffset||0)*7);return date;}
function scheduleDayDate(key){const date=scheduleWeekStart();date.setDate(date.getDate()+dayKeys.indexOf(key));return date;}
function scheduleWeekRangeLabel(start) {
  const end=new Date(start);end.setDate(end.getDate()+6);
  if(start.getFullYear()!==end.getFullYear())return`${start.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})}–${end.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})}`;
  if(start.getMonth()!==end.getMonth())return`${start.toLocaleDateString('de-DE',{day:'numeric',month:'long'})}–${end.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})}`;
  return`${start.getDate()}.–${end.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})}`;
}
function updateWeekNavigation(){rememberScheduleView();const start=scheduleWeekStart(),trigger=document.querySelector('#schedule-week-picker-trigger');trigger.querySelector('span').textContent=scheduleWeekRangeLabel(start);trigger.setAttribute('aria-label',`${scheduleWeekRangeLabel(start)}. Andere Woche auswählen`);document.querySelectorAll('[data-day]').forEach((button,index)=>{const date=new Date(start);date.setDate(date.getDate()+index);button.querySelector('strong').textContent=date.getDate();button.classList.toggle('is-active',button.dataset.day===state.scheduleDay);});const chosen=scheduleDayDate(state.scheduleDay);document.querySelector('.schedule-canvas-head h3').textContent=state.scheduleView==='week'?`Woche ${scheduleIsoWeekNumber(start)} · ${scheduleWeekRangeLabel(start)}`:chosen.toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'long'});if(document.querySelector('#schedule-week-picker')?.matches(':popover-open'))renderScheduleWeekPicker();}

let scheduleCalendarCursor=null;
function scheduleLocalDayNumber(date){return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;}
function scheduleIsoWeekNumber(date){
  const target=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  target.setUTCDate(target.getUTCDate()+4-(target.getUTCDay()||7));
  const yearStart=new Date(Date.UTC(target.getUTCFullYear(),0,1));
  return Math.ceil((((target-yearStart)/86400000)+1)/7);
}
function scheduleBaseWeekStart(){
  const date=new Date(),day=(date.getDay()+6)%7;date.setHours(0,0,0,0);date.setDate(date.getDate()-day);return date;
}
function renderScheduleWeekPicker(){
  const selected=scheduleWeekStart();
  if(!scheduleCalendarCursor)scheduleCalendarCursor=new Date(selected.getFullYear(),selected.getMonth(),1);
  const cursor=new Date(scheduleCalendarCursor.getFullYear(),scheduleCalendarCursor.getMonth(),1);
  document.querySelector('#schedule-calendar-title').textContent=cursor.toLocaleDateString('de-DE',{month:'long',year:'numeric'});
  const gridStart=new Date(cursor),weekday=(gridStart.getDay()+6)%7;gridStart.setDate(gridStart.getDate()-weekday);
  const today=new Date(),selectedDay=scheduleLocalDayNumber(selected);
  const weeks=Array.from({length:6},(_,weekIndex)=>{
    const weekStart=new Date(gridStart);weekStart.setDate(weekStart.getDate()+weekIndex*7);
    const days=Array.from({length:7},(_,dayIndex)=>{
      const date=new Date(weekStart);date.setDate(date.getDate()+dayIndex);
      const classes=[date.getMonth()!==cursor.getMonth()?'is-outside-month':'',scheduleLocalDayNumber(date)===scheduleLocalDayNumber(today)?'is-today':''].filter(Boolean).join(' ');
      return`<span class="${classes}">${date.getDate()}</span>`;
    }).join('');
    const selectedClass=scheduleLocalDayNumber(weekStart)===selectedDay?' is-selected':'';
    return`<button class="schedule-calendar-week${selectedClass}" type="button" data-calendar-week="${dateInputValue(weekStart)}" aria-label="${escapeHtml(scheduleWeekRangeLabel(weekStart))} auswählen"><span class="calendar-week-number">${scheduleIsoWeekNumber(weekStart)}</span>${days}</button>`;
  }).join('');
  const container=document.querySelector('#schedule-calendar-weeks');container.innerHTML=weeks;
  container.querySelectorAll('[data-calendar-week]').forEach(button=>button.addEventListener('click',()=>{
    const weekStart=new Date(`${button.dataset.calendarWeek}T00:00:00`);
    state.weekOffset=Math.round((scheduleLocalDayNumber(weekStart)-scheduleLocalDayNumber(scheduleBaseWeekStart()))/7);
    updateWeekNavigation();renderSchedule();
    document.querySelector('#schedule-week-picker').hidePopover();
  }));
}
function positionScheduleWeekPicker(){
  const trigger=document.querySelector('#schedule-week-picker-trigger'),picker=document.querySelector('#schedule-week-picker');
  if(!picker.matches(':popover-open'))return;
  const rect=trigger.getBoundingClientRect(),gap=8;
  const left=Math.max(12,Math.min(window.innerWidth-picker.offsetWidth-12,rect.left+(rect.width-picker.offsetWidth)/2));
  const preferredTop=rect.bottom+gap,top=preferredTop+picker.offsetHeight<=window.innerHeight-12?preferredTop:Math.max(12,rect.top-picker.offsetHeight-gap);
  picker.style.left=`${left}px`;picker.style.top=`${top}px`;
}
async function loadScheduling(){const isCurrent=beginCatalogLoad('scheduling');try{if(!state.displaysLoaded)await loadDisplays();if(!state.contentLoaded)await loadContent();const [result,order]=await Promise.all([licensedRead('/api/schedules'),apiRequest('/api/schedule-target-order')]);if(!isCurrent())return;if(!Array.isArray(result.data)||!Array.isArray(order.data))throw new Error('Zeitplan konnte nicht vollständig geladen werden. Bestehende Einträge bleiben erhalten.');state.scheduleEntries=result.data;state.scheduleTargetOrder=order.data;syncScheduleView();renderScheduleContents();updateWeekNavigation();renderSchedule();await loadPresetTriggers();await loadEventAutomation();if(state.scheduleOnlineOnly)void refreshScheduleOnlineStatus();}catch(error){if(!isCurrent())return;setScheduleSaveStatus('error');showToast(error.message);}}
function renderScheduleContents(){const list=document.querySelector('#schedule-content-list'),query=document.querySelector('#schedule-content-search').value.trim().toLowerCase(),showChannels=document.querySelector('#schedule-show-channels').checked,showSlides=document.querySelector('#schedule-show-slides').checked;const channels=showChannels?state.channels.filter(item=>!query||`${item.name} ${item.description||''}`.toLowerCase().includes(query)).map(channel=>`<button draggable="true" data-schedule-content="channel:${escapeHtml(channel.id)}" data-content-type="${channel.eventId?'event':'default'}"><i class="content-swatch ${channel.eventId?'coral':'blue'}"></i><span><strong>${escapeHtml(channel.name)}</strong><small>${channel.eventId?'Eventkanal':'Kanal'} · ${channel.items.length} Slides</small></span><b>⠿</b></button>`):[];const slides=showSlides?state.slides.filter(item=>!query||`${item.title} ${item.meta}`.toLowerCase().includes(query)).map(slide=>`<button draggable="true" data-schedule-content="slide:${escapeHtml(slide.id)}" data-content-type="slide"><i class="content-swatch green"></i><span><strong>${escapeHtml(slide.title)}</strong><small>Einzelne Slide · ${escapeHtml(slideTypeLabels[slide.type]||slide.type)}</small></span><b>⠿</b></button>`):[];list.innerHTML=[...channels,...slides].join('')||'<p class="property-note">Keine passenden Kanäle oder Slides gefunden.</p>';list.querySelectorAll('[data-schedule-content]').forEach(button=>{button.classList.toggle('is-selected',button.dataset.scheduleContent===state.selectedScheduleContent);button.addEventListener('click',()=>{state.selectedScheduleContent=button.dataset.scheduleContent;renderScheduleContents();document.querySelector('#schedule-drag-hint').textContent=`„${button.querySelector('strong').textContent}“ gewählt – jetzt ${state.scheduleView==='week'?'einen Tag':'eine Uhrzeit'} anklicken.`;});button.addEventListener('dragstart',event=>{state.selectedScheduleContent=button.dataset.scheduleContent;event.dataTransfer.setData('application/x-kiosky-schedule',button.dataset.scheduleContent);button.classList.add('dragging');});button.addEventListener('dragend',()=>button.classList.remove('dragging'));});}
['schedule-show-channels','schedule-show-slides'].forEach(id=>document.querySelector(`#${id}`).addEventListener('change',renderScheduleContents));document.querySelector('#schedule-content-search').addEventListener('input',renderScheduleContents);

function scheduleTargetCatalog() {
  const catalog = {};
  state.displays.forEach(display => { catalog[`display:${display.id}`] = { label: display.name, count: 1, displayIds: [display.id], kind: 'Einzelnes Display', orientation: display.orientation }; });
  state.groups.forEach(group => { catalog[group.id] = { label: group.name, count: group.displayIds.length, displayIds: group.displayIds, kind: 'Gruppe' }; });
  state.matrices.forEach(matrix=>{catalog[`matrix:${matrix.id}`]={label:matrix.name,count:matrix.members.length,displayIds:matrix.members.map(member=>member.displayId),kind:'Matrix-Display'};});
  return catalog;
}

function orderedScheduleTargets() {
  const catalog=scheduleTargetCatalog(),known=state.scheduleTargetOrder.filter(key=>catalog[key]);
  return [...known,...Object.keys(catalog).filter(key=>!known.includes(key))];
}

function visibleScheduleTargets() {
  const targets=orderedScheduleTargets(),query=String(state.scheduleTargetSearch||'').trim().toLowerCase();
  if(!state.scheduleOnlineOnly&&!query)return targets;
  const catalog=scheduleTargetCatalog(),online=new Set(state.displays.filter(display=>display.online===true).map(display=>display.id)),names=new Map(state.displays.map(display=>[display.id,display.name]));
  return targets.filter(key=>{
    const item=catalog[key];
    return(!state.scheduleOnlineOnly||item.displayIds.some(id=>online.has(id)))&&(!query||`${item.label} ${item.kind} ${item.displayIds.map(id=>names.get(id)||'').join(' ')}`.toLowerCase().includes(query));
  });
}

function mergeVisibleScheduleOrder(next) {
  const full=orderedScheduleTargets(),ordered=[...new Set(next.filter(key=>full.includes(key)))],visible=new Set(ordered);
  let index=0;
  return full.map(key=>visible.has(key)?ordered[index++]:key);
}

function scheduleListEntries(block) {
  const visible=state.scheduleOnlineOnly||state.scheduleTargetSearch?new Set(visibleScheduleTargets()):null;
  return block.entries.filter(entry=>entry.targetType!=='unassigned'&&(!visible||visible.has(scheduleTargetValue(entry))));
}

async function refreshScheduleOnlineStatus(reportErrors=false) {
  const busy=()=>document.hidden||document.querySelector('dialog[open], #visual-schedule .is-linked, #visual-schedule .is-sorting');
  if(state.view!=='schedule'||!state.scheduleOnlineOnly||state.scheduleOnlineLoading||busy())return;
  state.scheduleOnlineLoading=true;
  try {
    const result=await apiRequest('/api/displays');
    if(state.view!=='schedule'||!state.scheduleOnlineOnly||busy()||!Array.isArray(result.data))return;
    const before=visibleScheduleTargets().join('|');
    state.displays=result.data;
    if(before!==visibleScheduleTargets().join('|'))renderSchedule();
  } catch(error) {
    if(reportErrors)showToast(error.message||'Der Online-Status konnte nicht aktualisiert werden.');
  } finally { state.scheduleOnlineLoading=false; }
}

document.querySelector('#schedule-target-search').addEventListener('input',event=>{
  state.scheduleTargetSearch=event.target.value;
  document.querySelector('.schedule-target-scroll').scrollTop=0;
  renderSchedule();
});
document.querySelector('#schedule-online-only').addEventListener('change',event=>{
  state.scheduleOnlineOnly=event.target.checked;
  try { localStorage.setItem('kiosky.scheduleOnlineOnly',String(state.scheduleOnlineOnly)); } catch {}
  renderSchedule();
  if(state.scheduleOnlineOnly)void refreshScheduleOnlineStatus(true);
});
setInterval(()=>{void refreshScheduleOnlineStatus();},15000);

function setScheduleSaveStatus(status) {
  const labels={pending:'Änderungen noch nicht gespeichert · Schließen zum Speichern',saving:'Wird gespeichert und veröffentlicht …',saved:'Veröffentlicht',error:'Speichern oder Veröffentlichen fehlgeschlagen'};
  for(const element of [document.querySelector('#schedule-save-status'),document.querySelector('#schedule-dialog-save-status')]){
    if(!element)continue;element.classList.toggle('is-saving',status==='saving');element.classList.toggle('is-error',status==='error');element.querySelector('span:last-child').textContent=labels[status]||labels.saved;
  }
}

function scheduleTargetValue(entry) {
  if (entry.targetType === 'display') return `display:${entry.targetId}`;
  if (entry.targetType === 'matrix') return `matrix:${entry.targetId}`;
  if (entry.targetType === 'group') return entry.targetId;
  return '';
}

function scheduleTargetPayload(target) {
  if (target.startsWith('display:')) return { targetType:'display',targetId:target.slice(8) };
  if (target.startsWith('matrix:')) return { targetType:'matrix',targetId:target.slice(7) };
  return { targetType:'group',targetId:target };
}

function schedulePayload(entry, overrides={}) {
  return {
    targetType:entry.targetType,targetId:entry.targetId,contentType:entry.contentType||'channel',contentId:entry.contentId||entry.channelId,
    startsAt:entry.startsAt,endsAt:entry.endsAt,recurrence:entry.recurrence,
    recurrenceStartsAt:entry.recurrenceStartsAt,recurrenceEndsAt:entry.recurrenceEndsAt,recurrenceTimezone:entry.recurrenceTimezone,recurrenceInterval:entry.recurrenceInterval,recurrenceWeekdays:entry.recurrenceWeekdays,
    priority:entry.priority,stackOrder:entry.stackOrder,...overrides,status:'published',active:true
  };
}

function scheduleDayBlocks() {
  const dayStart=scheduleDayDate(state.scheduleDay),dayEnd=new Date(dayStart);dayEnd.setDate(dayEnd.getDate()+1);
  const groups=new Map();
  state.scheduleEntries.filter(entry=>new Date(entry.startsAt)<dayEnd&&new Date(entry.endsAt)>dayStart).forEach(entry=>{
    const key=[entry.contentType,entry.contentId||entry.channelId,entry.startsAt,entry.endsAt,entry.recurrence,entry.priority,entry.status].join('|');
    if(!groups.has(key))groups.set(key,{...entry,entries:[]});
    groups.get(key).entries.push(entry);
  });
  return [...groups.values()].sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
}

function scheduleWeekBlocks() {
  const weekStart=scheduleWeekStart(),weekEnd=new Date(weekStart);weekEnd.setDate(weekEnd.getDate()+7);
  const groups=new Map();
  state.scheduleEntries.filter(entry=>new Date(entry.startsAt)<weekEnd&&new Date(entry.endsAt)>weekStart).forEach(entry=>{
    const key=[entry.contentType,entry.contentId||entry.channelId,entry.startsAt,entry.endsAt,entry.recurrence,entry.priority,entry.status].join('|');
    if(!groups.has(key))groups.set(key,{...entry,entries:[]});
    groups.get(key).entries.push(entry);
  });
  return [...groups.values()].sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
}

function timeInputValue(date) {
  return `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
}

function dateInputValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function scheduleDateTimeInputValue(dateId,timeId) {
  const dateValue=document.querySelector(`#${dateId}`).value,timeValue=document.querySelector(`#${timeId}`).value;
  return dateValue&&timeValue?new Date(`${dateValue}T${timeValue}`):new Date(NaN);
}

function minuteOfScheduleDay(date) {
  const day=scheduleDayDate(state.scheduleDay);
  return Math.round((date-day)/60000);
}

function scheduleDateAtMinute(minute) {
  const date=scheduleDayDate(state.scheduleDay);
  date.setMinutes(minute,0,0);
  return date;
}

function scheduleBlockWindow(block,startOffset=0,endOffset=startOffset) {
  const rawStart=minuteOfScheduleDay(new Date(block.startsAt))+startOffset,rawEnd=minuteOfScheduleDay(new Date(block.endsAt))+endOffset;
  const visibleStart=Math.max(0,Math.min(1440,rawStart)),visibleEnd=Math.max(0,Math.min(1440,rawEnd));
  return{rawStart,rawEnd,visibleStart,visibleEnd};
}

function scheduleTimeRangeLabel(startsAt,endsAt) {
  const start=new Date(startsAt),end=new Date(endsAt),startDay=new Date(start);startDay.setHours(0,0,0,0);
  const endDay=new Date(end);endDay.setHours(0,0,0,0);
  const dayDifference=Math.round((endDay-startDay)/86400000);
  const dayLabel=dayDifference===1?' (+1 Tag)':dayDifference===-1?' (−1 Tag)':dayDifference?` (${dayDifference>0?'+':''}${dayDifference} Tage)`:'';
  return`${timeInputValue(start)}–${timeInputValue(end)}${dayLabel}`;
}

function linkedScheduleElements(canvas,index) {
  return[...canvas.querySelectorAll(`[data-block-index="${index}"]`)];
}

function markLinkedScheduleElements(canvas,index,active,moving=false) {
  linkedScheduleElements(canvas,index).forEach(element=>{
    element.classList.toggle('is-linked',active);
    element.classList.toggle('is-moving',active&&moving);
    element.closest('.schedule-lane')?.classList.toggle('has-linked-assignment',active);
  });
}

function previewScheduleBlockElements(canvas,index,block,startOffset=0,endOffset=startOffset) {
  const window=scheduleBlockWindow(block,startOffset,endOffset);
  const startsAt=scheduleDateAtMinute(window.rawStart),endsAt=scheduleDateAtMinute(window.rawEnd);
  linkedScheduleElements(canvas,index).forEach(element=>{
    element.style.left=`${window.visibleStart/14.4}%`;
    element.style.width=`${Math.max(1,window.visibleEnd-window.visibleStart)/14.4}%`;
    element.querySelector('small').textContent=scheduleTimeRangeLabel(startsAt,endsAt);
  });
  return{...window,startsAt,endsAt};
}

function scheduleAssignmentConflicts(assignments,target) {
  return state.scheduleEntries.filter(entry=>{
    if(scheduleTargetValue(entry)!==target)return false;
    const entryStart=new Date(entry.startsAt),entryEnd=new Date(entry.endsAt);
    return assignments.some(({start,end})=>entryStart<end&&entryEnd>start);
  });
}

function chooseScheduleConflictAction(conflicts,target) {
  const dialog=document.querySelector('#schedule-conflict-dialog'),targetLabel=scheduleTargetCatalog()[target]?.label||'dieses Ziel';
  document.querySelector('#schedule-conflict-summary').textContent=`Auf „${targetLabel}“ ${conflicts.length===1?'überschneidet sich bereits ein Eintrag':'überschneiden sich bereits mehrere Einträge'} mit dem neuen Zeitraum. Soll der vorhandene Inhalt ersetzt oder der neue zusätzlich eingeplant werden?`;
  dialog.returnValue='cancel';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue||'cancel'),{once:true}));
}

async function assignScheduleContent(startMinute,target,options={}) {
  if (!state.selectedScheduleContent) {
    showToast('Bitte zuerst einen Kanal oder eine Slide auswählen.');
    return;
  }
  const priority = document.querySelector('#schedule-priority').value;
  const duration = document.querySelector('#schedule-duration').value;
  const recurrence = document.querySelector('#schedule-recurrence').value;
  const assignmentDay=options.day||state.scheduleDay,[contentType,contentId]=state.selectedScheduleContent.split(':'),days=recurrence==='daily'?dayKeys:[assignmentDay];
  const assignments=days.map(day=>{const start=scheduleDayDate(day);start.setMinutes(options.fullDay?0:Math.max(0,Math.min(1439,startMinute)),0,0);const end=new Date(start);if(options.fullDay)end.setDate(end.getDate()+1);else if(duration==='midnight')end.setHours(24,0,0,0);else end.setMinutes(end.getMinutes()+(duration==='event'?120:Number(duration)*60));return{day,start,end};});
  const conflicts=state.scheduleView==='week'&&options.fullDay?scheduleAssignmentConflicts(assignments,target):[];
  const conflictAction=conflicts.length?await chooseScheduleConflictAction(conflicts,target):'add';
  if(conflictAction==='cancel')return;
  let assigned=0;setScheduleSaveStatus('saving');
  try{
    for(const {start,end} of assignments){await apiRequest('/api/schedules',{method:'POST',body:JSON.stringify({...scheduleTargetPayload(target),contentType,contentId,startsAt:start.toISOString(),endsAt:end.toISOString(),recurrence,recurrenceStartsAt:start.toISOString(),priority,status:'published'})});assigned+=1;}
    if(conflictAction==='replace')await Promise.all([...new Map(conflicts.map(entry=>[entry.id,entry])).values()].map(entry=>apiRequest(`/api/schedules/${entry.id}`,{method:'DELETE'})));
    await loadScheduling();setScheduleSaveStatus('saved');
  }catch(error){setScheduleSaveStatus('error');showToast(error.message);return;}
  const recurrenceLabel = recurrence === 'daily' ? ' täglich' : recurrence === 'weekly' ? ' wöchentlich' : '';
  const conflictLabel=conflictAction==='replace'?' · vorhandenen Inhalt ersetzt':conflicts.length?' · zusätzlich hinzugefügt':'';
  showToast(`${assigned} Zuweisung${assigned===1?'':'en'} wurde${assigned===1?'':'n'} automatisch gespeichert und veröffentlicht${options.fullDay?' · 00:00–24:00 Uhr':''}${recurrenceLabel}${conflictLabel}.`);
}

async function deleteScheduleBlock(block,ask=false) {
  if(ask&&!confirm(`„${block.contentName||block.channelName}“ aus dem Zeitplan entfernen?`))return;
  setScheduleSaveStatus('saving');try{await Promise.all(block.entries.map(entry=>apiRequest(`/api/schedules/${entry.id}`,{method:'DELETE'})));const dialog=document.querySelector('#schedule-entry-dialog');if(dialog.open)dialog.close();await loadScheduling();setScheduleSaveStatus('saved');showToast('Zeitplan-Eintrag wurde entfernt.');}catch(error){setScheduleSaveStatus('error');showToast(error.message);}
}

function openScheduleEntryDialog(block) {
  const catalog=scheduleTargetCatalog(),targets=new Set(block.entries.map(scheduleTargetValue).filter(Boolean));
  for(const id of targets)if(!catalog[id])catalog[id]={label:'Bestehendes, derzeit nicht verfügbares Ziel',kind:'Zum Entfernen ausdrücklich abwählen',count:0};
  document.querySelector('#schedule-entry-ids').value=block.entries.map(entry=>entry.id).join(',');
  document.querySelector('#schedule-entry-title').textContent=block.contentName||block.channelName;
  document.querySelector('#schedule-entry-content').value=block.contentName||block.channelName;
  const start=new Date(block.startsAt),end=new Date(block.endsAt);
  document.querySelector('#schedule-entry-start-date').value=dateInputValue(start);
  document.querySelector('#schedule-entry-start-time').value=timeInputValue(start);
  document.querySelector('#schedule-entry-end-date').value=dateInputValue(end);
  document.querySelector('#schedule-entry-end-time').value=timeInputValue(end);
  state.scheduleEntryOpeningTimes={startDate:document.querySelector('#schedule-entry-start-date').value,startTime:document.querySelector('#schedule-entry-start-time').value,endDate:document.querySelector('#schedule-entry-end-date').value,endTime:document.querySelector('#schedule-entry-end-time').value,startsAt:block.startsAt,endsAt:block.endsAt};
  document.querySelector('#schedule-entry-priority').value=block.priority;
  document.querySelector('#schedule-entry-recurrence').value=block.recurrence;
  document.querySelector('#schedule-entry-targets').innerHTML=[...new Set([...orderedScheduleTargets(),...targets])].map(id=>{const target=catalog[id];return`<label><input type="checkbox" value="${escapeHtml(id)}" ${targets.has(id)?'checked':''}><span><strong>${escapeHtml(target.label)}</strong><small>${escapeHtml(target.kind)} · ${target.count} Display${target.count===1?'':'s'}</small></span></label>`;}).join('')||'<p class="property-note">Noch keine Displays oder Gruppen vorhanden.</p>';
  setScheduleSaveStatus('saved');
  state.scheduleEntrySnapshot=scheduleEntryFormSnapshot();state.scheduleEntryOriginals=structuredClone(block.entries);state.scheduleEntryRemovedTargets=new Set();
  document.querySelector('#schedule-entry-dialog').showModal();
}

async function saveScheduleBlockTimes(block,startsAt,endsAt) {
  setScheduleSaveStatus('saving');try{await Promise.all(block.entries.map(entry=>apiRequest(`/api/schedules/${entry.id}`,{method:'PUT',body:JSON.stringify(schedulePayload(entry,{startsAt,endsAt}))})));await loadScheduling();setScheduleSaveStatus('saved');}catch(error){setScheduleSaveStatus('error');showToast(error.message);await loadScheduling();}
}

function bindScheduleResize(handle,block,edge,index) {
  handle.addEventListener('pointerdown',event=>{
    event.preventDefault();event.stopPropagation();handle.setPointerCapture(event.pointerId);
    const element=handle.closest('.schedule-block'),track=element.closest('.schedule-lane-track'),canvas=element.closest('#visual-schedule'),rect=track.getBoundingClientRect();
    const originalStart=minuteOfScheduleDay(new Date(block.startsAt)),originalEnd=minuteOfScheduleDay(new Date(block.endsAt));
    markLinkedScheduleElements(canvas,index,true);
    const move=moveEvent=>{
      const minute=Math.max(-1440,Math.min(2880,Math.round((moveEvent.clientX-rect.left)/rect.width*1440)));
      const start=edge==='start'?Math.min(minute,originalEnd-1):originalStart;
      const end=edge==='end'?Math.max(minute,originalStart+1):originalEnd;
      const preview=previewScheduleBlockElements(canvas,index,block,start-originalStart,end-originalEnd);
      element.dataset.pendingStart=String(preview.rawStart);element.dataset.pendingEnd=String(preview.rawEnd);
    };
    let finished=false;
    const cleanup=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',cancel);handle.removeEventListener('lostpointercapture',lost);};
    const up=async()=>{
      finished=true;cleanup();
      const startMinute=Number(element.dataset.pendingStart??originalStart),endMinute=Number(element.dataset.pendingEnd??originalEnd);
      delete element.dataset.pendingStart;delete element.dataset.pendingEnd;
      const start=scheduleDateAtMinute(startMinute),end=scheduleDateAtMinute(endMinute);
      await saveScheduleBlockTimes(block,start.toISOString(),end.toISOString());
    };
    const cancel=()=>{finished=true;cleanup();renderSchedule();};
    const lost=()=>{if(!finished){cleanup();renderSchedule();}};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',cancel);handle.addEventListener('lostpointercapture',lost);
  });
}

function bindScheduleMove(element,block,index) {
  let pointerActive=false;
  element.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('.schedule-resize-handle,.schedule-block-delete'))return;
    event.preventDefault();pointerActive=true;
    const canvas=element.closest('#visual-schedule'),track=element.closest('.schedule-lane-track'),rect=track.getBoundingClientRect(),sourceTarget=track.dataset.target;
    const pointerStart=event.clientX;let moved=false,offset=0,lastX=event.clientX,lastY=event.clientY;
    element.setPointerCapture(event.pointerId);
    markLinkedScheduleElements(canvas,index,true);
    const move=moveEvent=>{
      lastX=moveEvent.clientX;lastY=moveEvent.clientY;const pixels=moveEvent.clientX-pointerStart;
      if(!moved&&Math.abs(pixels)<4)return;
      moved=true;moveEvent.preventDefault();
      offset=Math.round(pixels/rect.width*1440);
      previewScheduleBlockElements(canvas,index,block,offset);
      markLinkedScheduleElements(canvas,index,true,true);
    };
    let finished=false;
    const cleanup=()=>{element.removeEventListener('pointermove',move);element.removeEventListener('pointerup',up);element.removeEventListener('pointercancel',cancel);element.removeEventListener('lostpointercapture',lost);};
    const finish=async eventType=>{
      finished=true;cleanup();pointerActive=false;
      if(eventType==='cancel'){renderSchedule();return;}
      if(!moved){markLinkedScheduleElements(canvas,index,false);openScheduleEntryDialog(block);return;}
      const start=new Date(block.startsAt),end=new Date(block.endsAt);start.setMinutes(start.getMinutes()+offset);end.setMinutes(end.getMinutes()+offset);
      const destination=document.elementFromPoint(lastX,lastY)?.closest('.schedule-lane-track')?.dataset.target;
      if(destination&&destination!==sourceTarget){
        const sourceEntry=block.entries.find(entry=>scheduleTargetValue(entry)===sourceTarget);if(!sourceEntry)return renderSchedule();
        setScheduleSaveStatus('saving');try{await apiRequest(`/api/schedules/${sourceEntry.id}`,{method:'PUT',body:JSON.stringify(schedulePayload(sourceEntry,{...scheduleTargetPayload(destination),startsAt:start.toISOString(),endsAt:end.toISOString(),stackOrder:Date.now()}))});await loadScheduling();setScheduleSaveStatus('saved');showToast('Zeitplaneintrag wurde in die andere Zielzeile verschoben.');}catch(error){setScheduleSaveStatus('error');showToast(error.message);await loadScheduling();}
      }else await saveScheduleBlockTimes(block,start.toISOString(),end.toISOString());
    };
    const up=()=>finish('up');
    const cancel=()=>finish('cancel');
    const lost=()=>{if(!finished){pointerActive=false;cleanup();renderSchedule();}};
    element.addEventListener('pointermove',move);element.addEventListener('pointerup',up);element.addEventListener('pointercancel',cancel);element.addEventListener('lostpointercapture',lost);
  });
  element.addEventListener('mouseenter',()=>markLinkedScheduleElements(element.closest('#visual-schedule'),index,true));
  element.addEventListener('mouseleave',()=>{if(!pointerActive)markLinkedScheduleElements(element.closest('#visual-schedule'),index,false);});
  element.addEventListener('keydown',event=>{if(event.target===element&&['Enter',' '].includes(event.key)){event.preventDefault();openScheduleEntryDialog(block);}});
}

function scheduleBlockType(block) {
  return block.contentType==='slide'?'preset':state.channels.find(channel=>channel.id===block.channelId)?.eventId?'event':'default';
}

function scheduleBlockStackOrder(block,target) {
  return Math.max(0,...block.entries.filter(entry=>scheduleTargetValue(entry)===target).map(entry=>Number(entry.stackOrder||0)));
}

function scheduleTargetIcon(item) {
  return item.kind==='Gruppe'||item.kind==='Matrix-Display'?'▦':item.orientation==='portrait'?'▯':'▣';
}

function renderScheduleEntryList(blocks,title) {
  const assignedBlocks=blocks.map(block=>({block,entries:scheduleListEntries(block)})).filter(item=>item.entries.length),entryList=document.querySelector('#schedule-entry-list');
  entryList.innerHTML=assignedBlocks.length?`<h4>${title}</h4>${assignedBlocks.map(({block,entries})=>`<div><time>${scheduleTimeRangeLabel(block.startsAt,block.endsAt)}</time><strong>${escapeHtml(block.contentName||block.channelName)}</strong><span>${entries.length} Ziel${entries.length===1?'':'e'} · ${block.status==='published'?'veröffentlicht':'Entwurf'}${entries.length>1?' · Überlappungen werden gestapelt':''}</span></div>`).join('')}`:'';
}

function scheduleWeekCellTimeLabel(block,dayStart) {
  const dayEnd=new Date(dayStart);dayEnd.setDate(dayEnd.getDate()+1);
  const startsAt=new Date(block.startsAt),endsAt=new Date(block.endsAt);
  if(startsAt<=dayStart&&endsAt>=dayEnd)return'00:00–24:00 Uhr';
  const visibleStart=startsAt<dayStart?dayStart:startsAt,visibleEnd=endsAt>dayEnd?dayEnd:endsAt;
  return`${timeInputValue(visibleStart)}–${visibleEnd.getTime()===dayEnd.getTime()?'24:00':timeInputValue(visibleEnd)} Uhr`;
}

function renderScheduleWeek(canvas,catalog,targets,readOnly) {
  const blocks=scheduleWeekBlocks(),weekStart=scheduleWeekStart();
  canvas.className='visual-schedule is-week-view';
  canvas.innerHTML=`<div class="schedule-week-columns"><div class="schedule-week-corner"></div>${dayKeys.map((day,index)=>{const date=new Date(weekStart);date.setDate(date.getDate()+index);return`<div class="schedule-week-day"><span>${date.toLocaleDateString('de-DE',{weekday:'short'})}</span><small>${date.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})}</small></div>`;}).join('')}</div>`;
  const cardMarkup=(block,index,dayStart)=>{const recurrenceLabel=block.recurrence==='daily'?' · täglich':block.recurrence==='weekly'?' · wöchentlich':'',name=block.contentName||block.channelName,deleteButton=readOnly?'':`<button class="schedule-block-delete" type="button" aria-label="${escapeHtml(name)} löschen">×</button>`;return`<article class="schedule-week-card ${scheduleBlockType(block)} priority-${escapeHtml(block.priority)}" data-week-block-index="${index}" tabindex="0" role="button" aria-label="${escapeHtml(name)} bearbeiten"><strong>${escapeHtml(name)}</strong><small>${scheduleWeekCellTimeLabel(block,dayStart)}${recurrenceLabel}</small>${deleteButton}</article>`;};
  canvas.insertAdjacentHTML('beforeend',targets.map(target=>{const item=catalog[target];return`<div class="schedule-lane schedule-week-lane" data-schedule-row="${escapeHtml(target)}"><div class="schedule-lane-label" draggable="${readOnly?'false':'true'}" data-schedule-row-handle="${escapeHtml(target)}" title="Ziehen, um die Reihenfolge zu ändern"><span class="schedule-row-grip">⠿</span><span class="target-icon">${scheduleTargetIcon(item)}</span><span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.kind)}</small></span></div>${dayKeys.map((day,index)=>{const dayStart=new Date(weekStart);dayStart.setDate(dayStart.getDate()+index);const dayEnd=new Date(dayStart);dayEnd.setDate(dayEnd.getDate()+1);const dayBlocks=blocks.map((block,blockIndex)=>({block,blockIndex})).filter(({block})=>new Date(block.startsAt)<dayEnd&&new Date(block.endsAt)>dayStart&&block.entries.some(entry=>scheduleTargetValue(entry)===target));return`<div class="schedule-week-day-cell" data-target="${escapeHtml(target)}" data-week-day="${day}" aria-label="${dayStart.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'})} · ${escapeHtml(item.label)}">${dayBlocks.length?dayBlocks.map(({block,blockIndex})=>cardMarkup(block,blockIndex,dayStart)).join(''):'<span class="schedule-week-empty">Ganztägig zuweisen</span>'}</div>`;}).join('')}</div>`;}).join('')||`<div class="schedule-empty-targets">${state.scheduleTargetSearch?'Keine passenden Displays, Gruppen oder Matrizen. Suche ändern oder Filter zurücksetzen.':state.scheduleOnlineOnly?'Keine Online-Displays. Schalte den Filter aus, um alle Ziele anzuzeigen.':'Bitte zuerst ein Display, eine Displaygruppe oder ein Matrix-Display anlegen.'}</div>`);
  if(!readOnly)canvas.querySelectorAll('.schedule-week-day-cell').forEach(cell=>{
    cell.addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('application/x-kiosky-schedule-row'))return;event.preventDefault();cell.classList.add('drag-over');});
    cell.addEventListener('dragleave',()=>cell.classList.remove('drag-over'));
    cell.addEventListener('drop',event=>{const content=event.dataTransfer.getData('application/x-kiosky-schedule');if(!content)return;event.preventDefault();event.stopPropagation();cell.classList.remove('drag-over');state.selectedScheduleContent=content||state.selectedScheduleContent;assignScheduleContent(0,cell.dataset.target,{day:cell.dataset.weekDay,fullDay:true});});
    cell.addEventListener('click',event=>{if(event.target.closest('.schedule-week-card')||!state.selectedScheduleContent)return;assignScheduleContent(0,cell.dataset.target,{day:cell.dataset.weekDay,fullDay:true});});
  });
  if(!readOnly)canvas.querySelectorAll('[data-week-block-index]').forEach(element=>{const block=blocks[Number(element.dataset.weekBlockIndex)];element.querySelector('.schedule-block-delete')?.addEventListener('click',event=>{event.stopPropagation();deleteScheduleBlock(block);});element.addEventListener('click',event=>{if(!event.target.closest('.schedule-block-delete'))openScheduleEntryDialog(block);});element.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();openScheduleEntryDialog(block);}});});
  if(!readOnly)bindScheduleRowSorting(canvas,targets);
  renderScheduleEntryList(blocks,'Wochen-Timetable');
}

function renderSchedule() {
  const canvas=document.querySelector('#visual-schedule');if(!canvas)return;
  const catalog=scheduleTargetCatalog(),targets=visibleScheduleTargets(),readOnly=state.currentUser?.role==='viewer';
  if(state.scheduleView==='week'){renderScheduleWeek(canvas,catalog,targets,readOnly);return;}
  const blocks=scheduleDayBlocks();
  canvas.className='visual-schedule';
  canvas.innerHTML=`<div class="schedule-hours">${Array.from({length:24},(_,hour)=>`<div class="schedule-hour">${String(hour).padStart(2,'0')}:00</div>`).join('')}</div>`;
  const blockMarkup=(block,index,stackLevel)=>{const window=scheduleBlockWindow(block),recurrenceLabel=block.recurrence==='daily'?' · täglich':block.recurrence==='weekly'?' · wöchentlich':'',name=block.contentName||block.channelName,deleteButton=readOnly?'':`<button class="schedule-block-delete" type="button" aria-label="${escapeHtml(name)} löschen">×</button>`;return`<div class="schedule-block ${scheduleBlockType(block)} priority-${escapeHtml(block.priority)}" data-block-index="${index}" data-stack-level="${stackLevel}" tabindex="0" role="button" style="left:${window.visibleStart/14.4}%;width:${Math.max(1,window.visibleEnd-window.visibleStart)/14.4}%;z-index:${100+stackLevel}" aria-label="${escapeHtml(name)} bearbeiten und verschieben"><button class="schedule-resize-handle start" type="button" aria-label="Startzeit ändern"></button><strong>${escapeHtml(name)}</strong><small>${scheduleTimeRangeLabel(block.startsAt,block.endsAt)}${recurrenceLabel}</small>${deleteButton}<button class="schedule-resize-handle end" type="button" aria-label="Endzeit ändern"></button></div>`;};
  canvas.insertAdjacentHTML('beforeend',targets.map(target=>{const item=catalog[target],targetBlocks=blocks.map((block,index)=>({block,index,stackOrder:scheduleBlockStackOrder(block,target)})).filter(({block})=>block.entries.some(entry=>scheduleTargetValue(entry)===target)).sort((a,b)=>a.stackOrder-b.stackOrder);return`<div class="schedule-lane" data-schedule-row="${escapeHtml(target)}"><div class="schedule-lane-label" draggable="true" data-schedule-row-handle="${escapeHtml(target)}" title="Ziehen, um die Reihenfolge zu ändern"><span class="schedule-row-grip">⠿</span><span class="target-icon">${scheduleTargetIcon(item)}</span><span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.kind)}</small></span></div><div class="schedule-lane-track" data-target="${escapeHtml(target)}">${targetBlocks.map(({block,index},stackLevel)=>blockMarkup(block,index,stackLevel)).join('')}</div></div>`;}).join('')||`<div class="schedule-empty-targets">${state.scheduleTargetSearch?'Keine passenden Displays, Gruppen oder Matrizen. Suche ändern oder Filter zurücksetzen.':state.scheduleOnlineOnly?'Keine Online-Displays. Schalte den Filter aus, um alle Ziele anzuzeigen.':'Bitte zuerst ein Display, eine Displaygruppe oder ein Matrix-Display anlegen.'}</div>`);
  if(!readOnly)canvas.querySelectorAll('.schedule-lane-track').forEach(track=>{
    track.addEventListener('dragover',event=>{event.preventDefault();track.classList.add('drag-over');});
    track.addEventListener('dragleave',()=>track.classList.remove('drag-over'));
    track.addEventListener('drop',event=>{const content=event.dataTransfer.getData('application/x-kiosky-schedule');if(!content)return;event.preventDefault();event.stopPropagation();track.classList.remove('drag-over');state.selectedScheduleContent=content||state.selectedScheduleContent;const rect=track.getBoundingClientRect();assignScheduleContent(Math.round((event.clientX-rect.left)/rect.width*1440),track.dataset.target);});
    track.addEventListener('click',event=>{if(event.target!==track||!state.selectedScheduleContent)return;const rect=track.getBoundingClientRect(),minute=Math.round((event.clientX-rect.left)/rect.width*1440);assignScheduleContent(minute,track.dataset.target);});
  });
  if(!readOnly)canvas.querySelectorAll('[data-block-index]').forEach(element=>{const index=Number(element.dataset.blockIndex),block=blocks[index];element.querySelector('.schedule-block-delete')?.addEventListener('click',event=>{event.stopPropagation();deleteScheduleBlock(block);});bindScheduleResize(element.querySelector('.schedule-resize-handle.start'),block,'start',index);bindScheduleResize(element.querySelector('.schedule-resize-handle.end'),block,'end',index);bindScheduleMove(element,block,index);});
  if(!readOnly)bindScheduleRowSorting(canvas,targets);
  renderScheduleEntryList(blocks,'Tages-Timetable');
}


function bindScheduleRowSorting(canvas,targets) {
  canvas.querySelectorAll('[data-schedule-row-handle]').forEach(handle=>{handle.addEventListener('dragstart',event=>{event.dataTransfer.setData('application/x-kiosky-schedule-row',handle.dataset.scheduleRowHandle);handle.closest('.schedule-lane').classList.add('is-sorting');});handle.addEventListener('dragend',()=>canvas.querySelectorAll('.schedule-lane').forEach(lane=>lane.classList.remove('is-sorting','sort-before','sort-after')));});
  canvas.querySelectorAll('[data-schedule-row]').forEach(lane=>{lane.addEventListener('dragover',event=>{if(!event.dataTransfer.types.includes('application/x-kiosky-schedule-row'))return;event.preventDefault();const after=event.clientY>lane.getBoundingClientRect().top+lane.getBoundingClientRect().height/2;lane.classList.toggle('sort-before',!after);lane.classList.toggle('sort-after',after);});lane.addEventListener('dragleave',()=>lane.classList.remove('sort-before','sort-after'));lane.addEventListener('drop',event=>{const moving=event.dataTransfer.getData('application/x-kiosky-schedule-row');if(!moving)return;event.preventDefault();const destination=lane.dataset.scheduleRow,after=lane.classList.contains('sort-after'),next=targets.filter(target=>target!==moving),index=next.indexOf(destination);next.splice(Math.max(0,index+(after?1:0)),0,moving);const fullOrder=mergeVisibleScheduleOrder(next);state.scheduleTargetOrder=fullOrder;renderSchedule();saveScheduleTargetOrder(fullOrder);});});
}

async function saveScheduleTargetOrder(targetKeys) {
  setScheduleSaveStatus('saving');
  try{const result=await apiRequest('/api/schedule-target-order',{method:'PUT',body:JSON.stringify({targetKeys})});state.scheduleTargetOrder=result.data||targetKeys;setScheduleSaveStatus('saved');}
  catch(error){setScheduleSaveStatus('error');showToast(error.message);await loadScheduling();}
}

function scheduleEntryFormSnapshot() {
  const fields=['schedule-entry-start-date','schedule-entry-start-time','schedule-entry-end-date','schedule-entry-end-time','schedule-entry-priority','schedule-entry-recurrence'].map(id=>document.querySelector(`#${id}`).value);
  const targets=[...document.querySelectorAll('#schedule-entry-targets input:checked')].map(input=>input.value).sort();
  return JSON.stringify([fields,targets]);
}

async function persistScheduleEntryDialog() {
  const ids=document.querySelector('#schedule-entry-ids').value.split(',').filter(Boolean),entries=ids.map(id=>state.scheduleEntries.find(entry=>entry.id===id)).filter(Boolean);
  if(!entries.length){setScheduleSaveStatus('error');showToast('Der Zeitplaneintrag ist nicht mehr verfügbar.');return false;}
  const start=scheduleDateTimeInputValue('schedule-entry-start-date','schedule-entry-start-time'),end=scheduleDateTimeInputValue('schedule-entry-end-date','schedule-entry-end-time');
  if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())){setScheduleSaveStatus('error');showToast('Bitte für „Von“ und „Bis“ ein gültiges Datum mit Uhrzeit angeben.');return false;}
  if(end<=start){setScheduleSaveStatus('error');showToast('„Bis“ muss nach „Von“ liegen.');return false;}
  const targets=[...document.querySelectorAll('#schedule-entry-targets input:checked')].map(input=>input.value);
  if(!targets.length){setScheduleSaveStatus('error');showToast('Ein Zeitplaneintrag benötigt mindestens ein Ziel.');return false;}
  const priority=document.querySelector('#schedule-entry-priority').value,recurrence=document.querySelector('#schedule-entry-recurrence').value;
  const original=state.scheduleEntryOpeningTimes||{},startsAt=original.startDate===document.querySelector('#schedule-entry-start-date').value&&original.startTime===document.querySelector('#schedule-entry-start-time').value?original.startsAt:start.toISOString(),endsAt=original.endDate===document.querySelector('#schedule-entry-end-date').value&&original.endTime===document.querySelector('#schedule-entry-end-time').value?original.endsAt:end.toISOString();
  setScheduleSaveStatus('saving');
  try {
    const result=await apiRequest('/api/schedules/block',{method:'PUT',body:JSON.stringify({entries:state.scheduleEntryOriginals,removedIds:state.scheduleEntryOriginals.filter(entry=>state.scheduleEntryRemovedTargets?.has(scheduleTargetValue(entry))&&!targets.includes(scheduleTargetValue(entry))).map(entry=>entry.id),targets:targets.map(scheduleTargetPayload),changes:{startsAt,endsAt,priority,recurrence}})});
    state.scheduleEntries=state.scheduleEntries.filter(entry=>!ids.includes(entry.id)).concat(result.entries);
    document.querySelector('#schedule-entry-ids').value=result.entries.map(entry=>entry.id).join(',');
    state.scheduleEntryOriginals=structuredClone(result.entries);
    await loadScheduling();setScheduleSaveStatus('saved');return true;
  } catch(error){setScheduleSaveStatus('error');showToast(error.message);return false;}
}

async function closeScheduleEntryDialog() {
  const dialog=document.querySelector('#schedule-entry-dialog'),form=document.querySelector('#schedule-entry-form');
  if(!dialog.open)return;
  if(state.scheduleEntrySavePromise)return state.scheduleEntrySavePromise;
  if(scheduleEntryFormSnapshot()===state.scheduleEntrySnapshot){dialog.close();return;}
  if(!form.reportValidity())return;
  form.inert=true;
  state.scheduleEntrySavePromise=(async()=>{
    if(await persistScheduleEntryDialog())dialog.close();
  })();
  try{await state.scheduleEntrySavePromise;}finally{state.scheduleEntrySavePromise=null;form.inert=false;}
}

function markScheduleEntryDraft() {
  setScheduleSaveStatus(scheduleEntryFormSnapshot()===state.scheduleEntrySnapshot?'saved':'pending');
}

document.querySelector('#schedule-entry-form').addEventListener('submit',event=>{event.preventDefault();markScheduleEntryDraft();});
['schedule-entry-start-date','schedule-entry-start-time','schedule-entry-end-date','schedule-entry-end-time','schedule-entry-priority','schedule-entry-recurrence'].forEach(id=>document.querySelector(`#${id}`).addEventListener('input',markScheduleEntryDraft));
document.querySelector('#schedule-entry-targets').addEventListener('change',event=>{
  if(!event.target.matches('input[type="checkbox"]'))return;
  if(!document.querySelectorAll('#schedule-entry-targets input:checked').length){event.target.checked=true;showToast('Mindestens ein Ziel muss ausgewählt bleiben.');return;}
  if(!state.scheduleEntryRemovedTargets)state.scheduleEntryRemovedTargets=new Set();
  event.target.checked?state.scheduleEntryRemovedTargets.delete(event.target.value):state.scheduleEntryRemovedTargets.add(event.target.value);
  markScheduleEntryDraft();
});
document.querySelector('#schedule-entry-dialog').addEventListener('cancel',event=>{
  if(state.scheduleEntrySavePromise||scheduleEntryFormSnapshot()!==state.scheduleEntrySnapshot){event.preventDefault();showToast('Bitte „Schließen“ drücken, um die Änderungen zu speichern.');}
});
document.querySelector('#delete-schedule-entry').addEventListener('click',()=>{const ids=document.querySelector('#schedule-entry-ids').value.split(',').filter(Boolean),entries=ids.map(id=>state.scheduleEntries.find(entry=>entry.id===id)).filter(Boolean);if(entries.length)deleteScheduleBlock({...entries[0],entries},true);});

function syncScheduleView() {
  const weekView=state.scheduleView==='week';
  document.querySelectorAll('[data-schedule-view]').forEach(button=>{const active=button.dataset.scheduleView===state.scheduleView;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));});
  document.querySelector('.day-tabs').hidden=weekView;
  document.querySelector('#schedule-duration').disabled=weekView;
  document.querySelector('#schedule-full-day-note').hidden=!weekView;
  document.querySelector('#schedule-drag-hint').textContent=weekView?'Inhalt auf einen Wochentag ziehen oder auswählen und einen Tag anklicken. Zuweisungen gelten von 00:00 bis 24:00 Uhr.':'Inhalt ziehen oder auswählen, danach Uhrzeit anklicken.';
  const help=document.querySelectorAll('.schedule-help span');
  if(help[0])help[0].textContent=weekView?'ⓘ Zielnamen ziehen: Reihenfolge ändern · Inhalt in ein Tagesfeld ziehen: ganztägig zuweisen':'ⓘ Zielnamen ziehen: Reihenfolge ändern · Inhalt in eine Zielzeile ziehen: zuweisen';
  if(help[1])help[1].textContent=weekView?'Karte anklicken: bearbeiten · Neue Zuweisungen laufen am gewählten Tag von 00:00 bis 24:00 Uhr':'Block anklicken: bearbeiten · Block ziehen: verschieben · Kanten ziehen: Zeit ändern · Hover: alle Ziele markieren';
}

document.querySelectorAll('[data-schedule-view]').forEach(button=>button.addEventListener('click',()=>{
  if(button.dataset.scheduleView===state.scheduleView)return;
  state.scheduleView=button.dataset.scheduleView;
  syncScheduleView();updateWeekNavigation();renderSchedule();
}));

document.querySelectorAll('[data-day]').forEach(button => button.addEventListener('click', () => {
  state.scheduleDay = button.dataset.day;
  document.querySelectorAll('[data-day]').forEach(item => item.classList.toggle('is-active', item === button));
  updateWeekNavigation();
  renderSchedule();
}));

document.querySelectorAll('[data-week-direction]').forEach(button => button.addEventListener('click', () => {
  state.weekOffset += button.dataset.weekDirection === 'next' ? 1 : -1;
  updateWeekNavigation();renderSchedule();
}));
const scheduleWeekPicker=document.querySelector('#schedule-week-picker');
const scheduleWeekPickerTrigger=document.querySelector('#schedule-week-picker-trigger');
scheduleWeekPickerTrigger.addEventListener('click',()=>{
  if(scheduleWeekPicker.matches(':popover-open')){scheduleWeekPicker.hidePopover();return;}
  const selected=scheduleWeekStart();scheduleCalendarCursor=new Date(selected.getFullYear(),selected.getMonth(),1);
  renderScheduleWeekPicker();scheduleWeekPicker.showPopover();requestAnimationFrame(positionScheduleWeekPicker);
});
scheduleWeekPicker.addEventListener('toggle',event=>scheduleWeekPickerTrigger.setAttribute('aria-expanded',String(event.newState==='open')));
scheduleWeekPicker.querySelectorAll('[data-calendar-direction]').forEach(button=>button.addEventListener('click',()=>{
  scheduleCalendarCursor.setMonth(scheduleCalendarCursor.getMonth()+Number(button.dataset.calendarDirection));
  scheduleCalendarCursor.setDate(1);renderScheduleWeekPicker();requestAnimationFrame(positionScheduleWeekPicker);
}));
document.querySelector('#schedule-calendar-today').addEventListener('click',()=>{
  const today=new Date();
  state.weekOffset=0;
  state.scheduleDay=dayKeys[(today.getDay()+6)%7];
  scheduleCalendarCursor=new Date(today.getFullYear(),today.getMonth(),1);
  updateWeekNavigation();renderSchedule();
  scheduleWeekPicker.hidePopover();
});
window.addEventListener('resize',positionScheduleWeekPicker);

// Player monitoring and emergency takeover
const emergencyTypeLabels = { evacuation:'EVAKUIERUNG',weather:'UNWETTERWARNUNG',severe_weather:'UNWETTERWARNUNG',security:'SICHERHEITSHINWEIS',technical:'TECHNISCHE STÖRUNG',power_outage:'STROMAUSFALL',fire:'BRANDALARM',medical:'MEDIZINISCHER NOTFALL',all_clear:'ENTWARNUNG',info:'WICHTIGE INFORMATION' };

state.activeEmergency=null;state.activeWarning=null;state.presets=[];state.warningTemplates=[];state.warnings=[];
const dwdAvailability=new Map();let dwdCatalogLoading=false,dwdCatalogLoadSequence=0,dwdOverviewSequence=0,dwdTriggerSelection=null,dwdTriggerBusy=false,dwdOpenSequence=0;
function dwdAvailableButtons(warnings,locationId){
  return warnings.filter(warning=>Date.parse(warning.endsAt)>Date.now()+dwdPreviewClockOffset).map(warning=>`<button type="button" data-overview-dwd="${escapeHtml(warning.externalId)}" data-dwd-location="${escapeHtml(locationId)}"><strong>${escapeHtml(warning.title)}</strong><small>${escapeHtml(warning.areaName||'')} · Stufe ${Number(warning.severity)}</small><small>${dwdDate(warning.startsAt)} – ${dwdDate(warning.endsAt)}</small><span>Ziele und Laufzeit wählen →</span></button>`).join('');
}
async function loadDwdOverview(force=false,knownLocations=null){
  const root=document.querySelector('#dwd-overview');if(!root)return;
  if(!state.currentUser||state.currentUser.canTriggerWarnings===false||!['admin','editor'].includes(state.currentUser.role)||!licenseAllows('operations')||!licenseAllows('displays')){root.hidden=true;return;}
  const sequence=++dwdOverviewSequence,select=document.querySelector('#dwd-overview-location'),status=document.querySelector('#dwd-overview-status'),refresh=document.querySelector('#dwd-overview-refresh');refresh.disabled=true;
  try{
    const locations=knownLocations||(await licensedRead('/api/locations')).data||[];
    if(sequence!==dwdOverviewSequence)return;
    const choices=locations.filter(location=>location.warningAreaCode),previous=select.value;
    select.innerHTML=choices.length?choices.map(location=>`<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)} · ${escapeHtml(location.warningAreaCode)}</option>`).join(''):'<option value="">Kein Warngebiet hinterlegt</option>';
    if(choices.some(location=>location.id===previous))select.value=previous;
    root.hidden=false;
    if(!select.value){status.textContent='Bitte im Standort eine DWD-WarnCellID hinterlegen.';document.querySelector('#dwd-overview-buttons').replaceChildren();return;}
    const locationId=select.value,configuration=knownLocations?{enabled:knownLocations.find(location=>location.id===locationId)?.dwdEnabled!==false}:(await apiRequest('/api/dwd/config/'+encodeURIComponent(locationId))).configuration;
    if(sequence!==dwdOverviewSequence||locationId!==select.value)return;
    if(configuration.enabled===false){status.textContent='DWD ist für diesen Standort deaktiviert.';document.querySelector('#dwd-overview-buttons').replaceChildren();return;}
    status.textContent='DWD-Warnungen werden geladen. Es wird noch nichts ausgespielt.';
    let cached=dwdAvailability.get(locationId);
    if(force||!cached||Date.now()-cached.loadedAt>60000){const result=await apiRequest('/api/dwd/warnings/'+encodeURIComponent(locationId));if(sequence!==dwdOverviewSequence||locationId!==select.value)return;if(Number.isFinite(Date.parse(result.updatedAt)))dwdPreviewClockOffset=Date.parse(result.updatedAt)-Date.now();cached={data:result.data,loadedAt:Date.now()};dwdAvailability.set(locationId,cached);}
    document.querySelector('#dwd-overview-buttons').innerHTML=dwdAvailableButtons(cached.data,locationId);
    status.textContent=cached.data.length?'Warnung auswählen, dann Ziele und Laufzeit festlegen. Die Warnung wird beim Auslösen nochmals amtlich geprüft.':'Derzeit keine aktuellen oder angekündigten DWD-Warnungen für diesen Standort.';
  }catch(error){if(sequence!==dwdOverviewSequence)return;if(error.status===403){root.hidden=true;return;}status.textContent=`Abruf fehlgeschlagen: ${error.message} Ein vorhandener Stand bleibt erhalten.`;}
  finally{if(sequence===dwdOverviewSequence)refresh.disabled=false;applyLicenseVisibility();}
}
function dwdTriggerTiming(){
  const mode=document.querySelector('#dwd-trigger-mode').value;
  document.querySelector('#dwd-trigger-duration').hidden=mode==='continuous';document.querySelector('#dwd-trigger-interval-field').hidden=mode!=='interval';
  for(const id of ['dwd-trigger-minutes','dwd-trigger-seconds'])document.getElementById(id).disabled=dwdTriggerBusy||mode==='continuous';
  document.querySelector('#dwd-trigger-interval').disabled=dwdTriggerBusy||mode!=='interval';
  const end=document.querySelector('#dwd-trigger-end-mode');
  for(const option of end.options)option.disabled=mode!=='interval'&&['count','both'].includes(option.value);
  if(mode!=='interval'&&['count','both'].includes(end.value))end.value=end.value==='both'?'minutes':'warning';
  const count=['count','both'].includes(end.value),total=['minutes','both'].includes(end.value);
  document.querySelector('#dwd-trigger-count-field').hidden=!count;document.querySelector('#dwd-trigger-total-field').hidden=!total;
  document.querySelector('#dwd-trigger-count').disabled=dwdTriggerBusy||!count;document.querySelector('#dwd-trigger-total').disabled=dwdTriggerBusy||!total;
}
async function loadWarningTargetCatalog(){
  const isCurrent=beginCatalogLoad('warning-targets');
  const [displays,groups,locations,matrices]=await Promise.all([licensedRead('/api/displays'),apiRequest('/api/display-groups'),licensedRead('/api/locations'),apiRequest('/api/matrix-displays')]);
  if(!isCurrent())throw obsoleteApiRequest();
  if(![displays,groups,locations,matrices].every(result=>Array.isArray(result.data)))throw new Error('Die Ausspielziele konnten nicht vollständig geladen werden.');
  state.displays=displays.data;state.groups=groups.data;state.locations=locations.data;state.matrices=matrices.data;
}
function dwdActiveGroupId(warnings,locationId,groupId){return typeof groupId==='string'&&warnings.some(item=>item.source==='dwd'&&item.locationId===locationId&&['active','pending'].includes(item.status)&&item.document?.dwdActivation?.groupId===groupId)?groupId:undefined;}
async function openDwdTrigger(warning,locationId){
  if(dwdTriggerBusy)return;
  const sequence=++dwdOpenSequence;
  try{
    await loadWarningTargetCatalog();
    const [configResult,stored]=await Promise.all([apiRequest('/api/dwd/config/'+encodeURIComponent(locationId)),apiRequest('/api/warnings')]);
    if(sequence!==dwdOpenSequence)return;
    const configuration=configResult.configuration;
    if(configuration.enabled===false)throw new Error('DWD ist für diesen Standort deaktiviert.');
    const existing=stored.data.find(item=>item.source==='dwd'&&item.locationId===locationId&&item.externalId===warning.externalId),activation=existing?.document?.dwdActivation;
    const presentation={mode:'once',durationSeconds:30,intervalMinutes:10,...(activation?.presentation||configuration.presentation||{})};
    dwdTriggerSelection={externalId:warning.externalId,locationId,replaceGroupId:dwdActiveGroupId(stored.data,locationId,activation?.groupId)};
    const available=(dwdAvailability.get(locationId)?.data||(document.querySelector('#dwd-location').value===locationId?dwdPreviewWarnings:[])||[]).filter(item=>Date.parse(item.endsAt)>Date.now()+dwdPreviewClockOffset);
    if(!available.some(item=>item.externalId===warning.externalId))available.push(warning);
    const selectedIds=new Set(activation?.groupId?stored.data.filter(item=>item.source==='dwd'&&item.locationId===locationId&&item.document?.dwdActivation?.groupId===activation.groupId&&['active','pending'].includes(item.status)).map(item=>item.externalId):[warning.externalId]);
    selectedIds.add(warning.externalId);
    document.querySelector('#dwd-trigger-warning-options').innerHTML=available.map(item=>`<label><input type="checkbox" value="${escapeHtml(item.externalId)}" ${selectedIds.has(item.externalId)?'checked':''}><span><strong>${escapeHtml(item.title)}</strong><small>Stufe ${Number(item.severity)} · ${dwdDate(item.startsAt)} – ${dwdDate(item.endsAt)}</small></span></label>`).join('');
    document.querySelector('#dwd-trigger-heading').textContent=warning.title;
    document.querySelector('#dwd-trigger-description').textContent=warning.instructions||warning.description||'';
    document.querySelector('#dwd-trigger-official').textContent=`${warning.areaName||'DWD'} · Amtlicher Beginn: ${dwdDate(warning.startsAt)} · Ende: ${dwdDate(warning.endsAt)}. Vor dem Beginn wird die Warnung nur vorgemerkt.`;
    document.querySelector('#dwd-trigger-targets').innerHTML=warningTargetMarkup(activation?.targets||existing?.targets||configuration.targets||['location:'+locationId]);
    document.querySelector('#dwd-trigger-mode').value=presentation.mode;document.querySelector('#dwd-trigger-layout').value=presentation.layout||'fullscreen';
    document.querySelector('#dwd-trigger-minutes').value=Math.floor(presentation.durationSeconds/60);document.querySelector('#dwd-trigger-seconds').value=presentation.durationSeconds%60;
    document.querySelector('#dwd-trigger-interval').value=presentation.intervalMinutes;
    const hasCount=Number.isInteger(activation?.maxPresentations),hasTotal=Boolean(activation?.playbackEndsAt);
    document.querySelector('#dwd-trigger-end-mode').value=hasCount&&hasTotal?'both':hasCount?'count':hasTotal?'minutes':'warning';
    document.querySelector('#dwd-trigger-count').value=activation?.maxPresentations||3;
    document.querySelector('#dwd-trigger-total').value=activation?.totalDurationMinutes||Math.max(1,Math.ceil((Date.parse(activation?.playbackEndsAt||'')-Date.now()-dwdPreviewClockOffset)/60000))||60;
    document.querySelector('#dwd-trigger-status').textContent='Diese Auswahl gilt nur für diese Warnung.';dwdTriggerTiming();
    const dialog=document.querySelector('#dwd-trigger-dialog');if(!dialog.open)dialog.showModal();
  }catch(error){showToast(error.message);}
}
document.querySelector('#dwd-overview-refresh').addEventListener('click',()=>loadDwdOverview(true));
document.querySelector('#dwd-overview-location').addEventListener('change',()=>loadDwdOverview(true));
document.querySelector('#dwd-trigger-mode').addEventListener('change',dwdTriggerTiming);
document.querySelector('#dwd-trigger-end-mode').addEventListener('change',dwdTriggerTiming);
document.querySelector('#dwd-trigger-select-all').addEventListener('click',()=>{if(dwdTriggerBusy)return;const inputs=[...document.querySelectorAll('#dwd-trigger-warning-options input')];inputs.forEach((input,index)=>{input.checked=index<20;});});
document.querySelector('[data-dwd-dismiss]').addEventListener('click',()=>{if(!dwdTriggerBusy)document.querySelector('#dwd-trigger-dialog').close();});
document.querySelector('#dwd-trigger-dialog').addEventListener('cancel',event=>{if(dwdTriggerBusy)event.preventDefault();});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-overview-dwd],[data-open-dwd-warning]');if(!button)return;
  const locationId=button.dataset.dwdLocation||document.querySelector('#dwd-location').value,externalId=button.dataset.overviewDwd||button.dataset.openDwdWarning;
  const warning=(button.dataset.overviewDwd?dwdAvailability.get(locationId)?.data:dwdPreviewWarnings)?.find(item=>item.externalId===externalId);
  if(warning)void openDwdTrigger(warning,locationId);
});
document.querySelector('#dwd-trigger-form').addEventListener('submit',async event=>{
  event.preventDefault();if(dwdTriggerBusy||!dwdTriggerSelection)return;
  const externalIds=[...document.querySelectorAll('#dwd-trigger-warning-options input:checked')].map(input=>input.value),targets=[...document.querySelectorAll('#dwd-trigger-targets input[type="checkbox"]:checked')].map(input=>input.value),mode=document.querySelector('#dwd-trigger-mode').value;
  const durationSeconds=mode==='continuous'?30:Number(document.querySelector('#dwd-trigger-minutes').value)*60+Number(document.querySelector('#dwd-trigger-seconds').value),intervalMinutes=mode==='interval'?Number(document.querySelector('#dwd-trigger-interval').value):10;
  const status=document.querySelector('#dwd-trigger-status');
  if(!externalIds.length||externalIds.length>20){status.textContent='Bitte eine bis zwanzig Warnungen auswählen.';return;}
  if(!targets.length){status.textContent='Bitte einen Standort oder mindestens ein Ziel auswählen.';return;}
  if(!Number.isInteger(durationSeconds)||durationSeconds<1||durationSeconds>86400||!Number.isInteger(intervalMinutes)||intervalMinutes<1||intervalMinutes>10080||mode==='interval'&&durationSeconds>intervalMinutes*60){status.textContent='Bitte eine gültige Anzeigedauer und ein passendes Wiederholungsintervall eingeben.';return;}
  const endMode=document.querySelector('#dwd-trigger-end-mode').value,maxPresentations=Number(document.querySelector('#dwd-trigger-count').value),totalDurationMinutes=Number(document.querySelector('#dwd-trigger-total').value),limits={};
  if(['count','both'].includes(endMode)){if(mode!=='interval'||!Number.isInteger(maxPresentations)||maxPresentations<1||maxPresentations>1000){status.textContent='Bitte 1 bis 1000 Einblendungen im Wiederholungsmodus wählen.';return;}limits.maxPresentations=maxPresentations;}
  if(['minutes','both'].includes(endMode)){if(!Number.isInteger(totalDurationMinutes)||totalDurationMinutes<1||totalDurationMinutes>10080){status.textContent='Bitte eine Gesamtlaufzeit von 1 bis 10080 Minuten wählen.';return;}limits.totalDurationMinutes=totalDurationMinutes;}
  dwdTriggerBusy=true;const controls=[...event.currentTarget.querySelectorAll('button,input,select')];controls.forEach(control=>control.disabled=true);
  status.textContent='DWD prüft die Warnung. Anschließend wird nur die bestätigte Auswahl gestartet …';
  const selection={...dwdTriggerSelection};
  try{
    const result=await apiRequest('/api/dwd/trigger/'+encodeURIComponent(selection.locationId),{method:'POST',body:JSON.stringify({externalIds,...(selection.replaceGroupId?{replaceGroupId:selection.replaceGroupId}:{}),targets,presentation:{mode,durationSeconds,intervalMinutes,layout:document.querySelector('#dwd-trigger-layout').value},...limits})});
    const started=result.warnings||[result.warning],ids=new Set(started.map(item=>item.id));
    state.warnings=[...started,...(state.warnings||[]).filter(item=>!ids.has(item.id)).map(item=>selection.replaceGroupId&&item.document?.dwdActivation?.groupId===selection.replaceGroupId?{...item,status:'ended'}:item)];
    dwdPreviewWarnings=dwdPreviewWarnings.map(item=>{const saved=started.find(saved=>saved.externalId===item.externalId);return saved?{...item,...saved}:item;});
    if(document.querySelector('#dwd-location').value===selection.locationId)renderDwdWarnings(dwdPreviewWarnings);
    document.querySelector('#dwd-trigger-dialog').close();void loadOperationsLive();showToast(started.length>1?'DWD-Warnungen gemeinsam für die gewählten Ziele ausgelöst.':'DWD-Warnung für die gewählten Ziele ausgelöst.');
  }catch(error){status.textContent=error.message;}
  finally{dwdTriggerBusy=false;controls.forEach(control=>control.disabled=false);dwdTriggerTiming();}
});
function warningTargetData(){
  const sort=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),'de',{numeric:true});
  return [
    {value:'global',name:'Alle Displays',kind:'global',description:'Alle Standorte'},
    ...[...state.locations].sort(sort).map(item=>({value:`location:${item.id}`,name:item.name,kind:'location',description:'Standort'})),
    ...[...state.groups].sort(sort).map(item=>({value:`group:${item.id}`,name:item.name,kind:'group',description:'Display-Gruppe'})),
    ...[...state.matrices].sort(sort).map(item=>({value:`matrix:${item.id}`,name:item.name,kind:'matrix',description:'Matrix'})),
    ...[...state.displays].sort(sort).map(item=>({value:`display:${item.id}`,name:item.name,kind:'display',description:`${item.location||'Ohne Standort'} · ${item.online?'Online':'Offline'}`}))
  ];
}
function warningTargetDisplays(values){
  const selected=new Set(values),ids=new Set();
  for(const group of state.groups)if(selected.has(`group:${group.id}`)||selected.has(group.id))for(const id of group.displayIds||[])ids.add(id);
  for(const matrix of state.matrices)if(selected.has(`matrix:${matrix.id}`))for(const member of matrix.members||[])ids.add(member.displayId);
  return state.displays.filter(display=>!display.deletedAt&&display.status!=='archived'&&(selected.has('global')||selected.has('all')||selected.has(`display:${display.id}`)||selected.has(`location:${display.locationId}`)||ids.has(display.id)));
}
function warningTargetSummary(values){
  const displays=warningTargetDisplays(values),online=displays.filter(display=>display.online).length;
  return `<strong>${displays.length} ${displays.length===1?'Display':'Displays'}</strong> · ${online} online · ${displays.length-online} offline${values.includes('global')?'<span class="warning-target-global-note">Gilt für alle Standorte.</span>':''}`;
}
function warningTargetMarkup(selectedValues=[]){
  const selected=new Set(selectedValues.map(value=>value==='all'?'global':state.groups.some(group=>group.id===value)?`group:${value}`:value)),rows=warningTargetData(),known=new Set(rows.map(row=>row.value));
  const mode=selected.size===1&&selected.has('global')?'global':selected.size===1&&String([...selected][0]).startsWith('location:')?'location':'custom';
  const checked=[...selected],targets=rows.concat(checked.filter(value=>!known.has(value)).map(value=>({value,name:`Nicht mehr verfügbar: ${value}`,kind:'missing',description:'Prüfen oder abwählen; wird nicht automatisch ersetzt'})));
  const options=[...state.locations].sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true})).map(location=>`<option value="location:${escapeHtml(location.id)}" ${selected.has(`location:${location.id}`)?'selected':''}>${escapeHtml(location.name)}</option>`).join('');
  return `<div class="warning-routing" data-warning-routing data-mode="${mode}">
    <div class="warning-routing-modes" role="group" aria-label="Ausspielweg">${[['location','Standort'],['global','Alle Displays'],['custom','Eigene Auswahl']].map(([value,label])=>`<button type="button" class="button button-secondary" data-warning-mode="${value}" aria-pressed="${mode===value}">${label}</button>`).join('')}</div>
    <label class="warning-location-choice" ${mode==='location'?'':'hidden'}><span>Standort</span><select data-warning-location aria-label="Standort für die Warnung"><option value="">Standort wählen</option>${options}</select></label>
    <div class="warning-target-custom" ${mode==='custom'?'':'hidden'}>
      <div class="warning-target-search"><label><span>Ziele suchen</span><input type="search" data-warning-search placeholder="Name, Standort oder Gruppe" autocomplete="off"></label><label><span>Zieltyp</span><select data-warning-kind><option value="">Alle Zieltypen</option><option value="location">Standorte</option><option value="group">Gruppen</option><option value="matrix">Matrizen</option><option value="display">Displays</option></select></label></div>
      <div class="warning-target-rows">${targets.map(row=>`<label data-warning-row data-kind="${row.kind}" data-search="${escapeHtml(`${row.name} ${row.description}`.toLocaleLowerCase('de'))}"><input type="checkbox" value="${escapeHtml(row.value)}" ${selected.has(row.value)?'checked':''}><span><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.description)}</small></span></label>`).join('')}</div>
      <p class="property-note" data-warning-no-matches hidden>Keine passenden Ziele. Die bestehende Auswahl bleibt erhalten.</p>
    </div>
    <p class="warning-target-summary" data-warning-summary aria-live="polite">${warningTargetSummary(checked)}</p>
    <details class="warning-target-preview"><summary>Betroffene Displays anzeigen</summary><div data-warning-preview>${warningTargetDisplays(checked).map(display=>`<span>${escapeHtml(display.name)} <small>${display.online?'Online':'Offline'}</small></span>`).join('')||'<p>Derzeit keine Displays in dieser Auswahl.</p>'}</div></details>
    <p class="property-note">Standorte und Gruppen umfassen auch später hinzugefügte Displays. Offline-Displays bleiben zugewiesen und erhalten gültige Warnungen nach der Verbindung.</p>
  </div>`;
}
function updateWarningTargets(root){
  const values=[...root.querySelectorAll('input[type="checkbox"]:checked')].map(input=>input.value),mode=root.dataset.mode;
  root.querySelector('.warning-location-choice').hidden=mode!=='location';root.querySelector('.warning-target-custom').hidden=mode!=='custom';
  root.querySelectorAll('[data-warning-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.warningMode===mode)));
  root.querySelector('[data-warning-summary]').innerHTML=warningTargetSummary(values);
  root.querySelector('[data-warning-preview]').innerHTML=warningTargetDisplays(values).map(display=>`<span>${escapeHtml(display.name)} <small>${display.online?'Online':'Offline'}</small></span>`).join('')||'<p>Derzeit keine Displays in dieser Auswahl.</p>';
  const query=root.querySelector('[data-warning-search]').value.toLocaleLowerCase('de').trim(),kind=root.querySelector('[data-warning-kind]').value;let matches=0;
  root.querySelectorAll('[data-warning-row]').forEach(row=>{row.hidden=Boolean(query&&!row.dataset.search.includes(query)||kind&&row.dataset.kind!==kind);if(!row.hidden)matches++;});
  root.querySelector('[data-warning-no-matches]').hidden=matches>0;
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-warning-mode]');if(!button)return;const root=button.closest('[data-warning-routing]'),mode=button.dataset.warningMode;
  root.dataset.mode=mode;
  if(mode==='global')root.querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=input.value==='global';});
  if(mode==='location'){
    const select=root.querySelector('[data-warning-location]');if(!select.value)select.value=root.closest('#dwd-target-options')?`location:${document.querySelector('#dwd-location').value}`:'';
    root.querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=input.value===select.value&&Boolean(select.value);});
  }
  if(mode==='custom')root.querySelector('input[value="global"]').checked=false;
  updateWarningTargets(root);
});
document.addEventListener('change',event=>{
  const root=event.target.closest('[data-warning-routing]');if(!root)return;
  if(event.target.matches('[data-warning-location]'))root.querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=input.value===event.target.value;});
  updateWarningTargets(root);
});
document.addEventListener('input',event=>{if(event.target.matches('[data-warning-search]'))updateWarningTargets(event.target.closest('[data-warning-routing]'));});
let operationsStatusSequence=0,operationsStatusRequests=0;
function operationsConnectionLevel(display){
  if(display.online===true)return 'online';
  const age=Date.now()-Date.parse(display.lastSeenAt||'');return Number.isFinite(age)&&age>=0&&age<10*60000?'warning':'offline';
}
function applyOperationsStatus(result){
  if(!Array.isArray(result?.displays))throw new Error('Der Player-Status konnte nicht vollständig geladen werden.');
  state.displays=result.displays;state.activeEmergency=result.emergency||null;state.warnings=result.warnings||[];state.activeWarning=state.warnings.find(item=>item.status==='active')||null;
}
async function refreshOperationsStatus(updateControls=false){
  const sequence=++operationsStatusSequence;operationsStatusRequests++;
  try{const result=await apiRequest('/api/operations');if(sequence!==operationsStatusSequence)return;applyOperationsStatus(result);renderDisplayStatus(state.displays);renderOperations(updateControls);void loadOperationsLive();}
  catch(error){if(sequence===operationsStatusSequence)showToast(error.message);}
  finally{operationsStatusRequests--;}
}
async function loadOperations(preserveDwdRequest=false){const isCurrent=beginCatalogLoad('operations'),statusSequence=++operationsStatusSequence,catalogSequence=++dwdCatalogLoadSequence;dwdCatalogLoading=true;dwdControls(true);try{if(!state.displaysLoaded)await loadDisplays();const [result,presets,templates]=await Promise.all([apiRequest('/api/operations'),licensedRead('/api/presets'),licensedRead('/api/warning-templates')]);if(!isCurrent())return;if(statusSequence===operationsStatusSequence)applyOperationsStatus(result);void loadOperationsLive();state.presets=presets.data||[];state.warningTemplates=templates.data||[];if(!state.contentLoaded)await loadContent();if(!isCurrent())return;renderOperations();renderPresets();renderWarningTemplates();renderDwdLocationOptions();if(!preserveDwdRequest&&document.querySelector('#dwd-location').value)await loadDwdConfiguration();}catch(error){if(!isCurrent())return;showToast(error.message);}finally{if(catalogSequence===dwdCatalogLoadSequence){dwdCatalogLoading=false;dwdControls();}}}
let presetTriggersLoading=null,presetTriggersRendered='',presetTriggersRevision=0;
async function loadPresetTriggers(silent=false){
  const panel=document.querySelector('#preset-trigger-panel'),allowed=Boolean(state.currentUser)&&state.currentUser.role!=='viewer'&&licenseAllows('schedule')&&licenseAllows('operations');
  panel.hidden=!allowed;document.querySelectorAll('[data-action="new-preset-trigger"],[data-schedule-preset]').forEach(button=>button.hidden=!allowed);
  if(!allowed)return;const revision=silent?presetTriggersRevision:++presetTriggersRevision;
  while(presetTriggersLoading){if(silent)return;try{await presetTriggersLoading;}catch{}}
  if(revision!==presetTriggersRevision)return;
  const started=Date.now(),request=apiRequest('/api/preset-triggers');presetTriggersLoading=request;
  try{const result=await request;if(revision!==presetTriggersRevision)return;state.presetTriggers=result.data||[];state.presetTriggerRuns=result.runs||[];if(result.serverTime)state.presetTriggerClockOffset=Date.parse(result.serverTime)-(started+Date.now())/2;const rendered=JSON.stringify([state.presetTriggers,state.presetTriggerRuns]);if(rendered!==presetTriggersRendered){presetTriggersRendered=rendered;renderPresetTriggers();}}
  catch(error){if(!silent)showToast(error.message);}finally{if(presetTriggersLoading===request)presetTriggersLoading=null;}
}
function presetTriggerTime(value,zone='Europe/Berlin'){
  if(!value)return '–';try{return new Intl.DateTimeFormat('de-DE',{timeZone:zone,dateStyle:'short',timeStyle:'medium'}).format(new Date(value));}catch{return 'Ungültige Zeit';}
}
const presetTriggerStatusLabels={success:'Ausgeführt',failed:'Fehlgeschlagen',skipped:'Übersprungen',running:'In Ausführung'};
function renderPresetTriggers(){
  const list=document.querySelector('#preset-trigger-list'),rows=state.presetTriggers||[];
  list.innerHTML=rows.map(row=>`<article><div><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.presetName||'Preset nicht vorhanden')} · ${escapeHtml({once:'Einmalig',daily:'Täglich',weekly:'Wöchentlich',interval:'Alle X Tage'}[row.recurrence]||row.recurrence)}${row.interval>1?` · Intervall ${row.interval}`:''}</small><p>${!row.enabled?'Pausiert':row.nextRunAt?`Nächster Termin: ${escapeHtml(presetTriggerTime(row.nextRunAt,row.timezone))} · ${escapeHtml(row.timezone)}`:'Kein weiterer Termin'}</p>${row.lastStatus?`<small class="${row.lastStatus==='failed'?'error-message':''}">${escapeHtml(presetTriggerStatusLabels[row.lastStatus]||row.lastStatus)} · ${escapeHtml(presetTriggerTime(row.lastRunAt,row.timezone))}${row.lastError?` · ${escapeHtml(row.lastError)}`:''}</small>`:''}</div><div class="preset-trigger-actions"><button type="button" class="button button-secondary" data-edit-preset-trigger="${escapeHtml(row.id)}">Bearbeiten</button><button type="button" class="button button-secondary" data-toggle-preset-trigger="${escapeHtml(row.id)}">${row.enabled?'Pausieren':'Aktivieren'}</button><button type="button" class="button danger-action" data-delete-preset-trigger="${escapeHtml(row.id)}">Entfernen</button></div></article>`).join('')||'<p class="property-note">Noch keine Preset-Termine. Über „＋ Preset-Termin“ ein Preset zu einer Uhrzeit auslösen lassen.</p>';
  list.querySelectorAll('[data-edit-preset-trigger]').forEach(button=>button.addEventListener('click',()=>openPresetTriggerDialog(rows.find(row=>row.id===button.dataset.editPresetTrigger))));
  list.querySelectorAll('[data-toggle-preset-trigger]').forEach(button=>button.addEventListener('click',async()=>{const row=rows.find(row=>row.id===button.dataset.togglePresetTrigger);button.disabled=true;try{await apiRequest(`/api/preset-triggers/${encodeURIComponent(row.id)}`,{method:'PUT',body:JSON.stringify({...row,enabled:!row.enabled})});await loadPresetTriggers();}catch(error){showToast(error.message);}finally{button.disabled=false;}}));
  list.querySelectorAll('[data-delete-preset-trigger]').forEach(button=>button.addEventListener('click',async()=>{const row=rows.find(row=>row.id===button.dataset.deletePresetTrigger);if(!confirm(`Preset-Termin „${row.name}“ entfernen? Bereits ausgeführte Aktionen bleiben erhalten.`))return;button.disabled=true;try{await apiRequest(`/api/preset-triggers/${encodeURIComponent(row.id)}`,{method:'DELETE'});await loadPresetTriggers();}catch(error){showToast(error.message);}finally{button.disabled=false;}}));
  document.querySelector('#preset-trigger-history-list').innerHTML=(state.presetTriggerRuns||[]).map(run=>`<article><div><strong>${escapeHtml(run.triggerName||run.presetName)}</strong><small>${escapeHtml(presetTriggerTime(run.scheduledAt,run.timezone))} · ${escapeHtml(run.timezone||'Europe/Berlin')} · ${escapeHtml(presetTriggerStatusLabels[run.status]||run.status)}</small>${run.error?`<p>${escapeHtml(run.error)}</p>`:''}</div></article>`).join('')||'<p class="property-note">Noch keine Ausführungen protokolliert.</p>';
}
function syncPresetTriggerFields(){
  const repeat=document.querySelector('#preset-trigger-recurrence').value;
  document.querySelector('#preset-trigger-interval-field').hidden=repeat==='once';
  document.querySelector('#preset-trigger-until-field').hidden=repeat==='once';
  document.querySelector('#preset-trigger-weekdays').hidden=repeat!=='weekly';
  document.querySelector('#preset-trigger-interval').disabled=repeat==='once';document.querySelector('#preset-trigger-until').disabled=repeat==='once';document.querySelectorAll('#preset-trigger-weekdays input').forEach(input=>input.disabled=repeat!=='weekly');
  const preset=state.presets.find(item=>item.id===document.querySelector('#preset-trigger-preset').value),config=preset?.config||{};
  document.querySelector('#preset-trigger-target-summary').textContent=preset?`${preset.type==='emergency'?`${(config.targets||[]).length} Warnungsziele`:`${(config.assignments||[]).length} direkte Zuweisungen · ${(config.channelUpdates||[]).length} Kanalzustände · ${(config.schedules||[]).length} Zeitzuweisungen`}. Es gelten die Ziele des Presets.`:'';
}
async function openPresetTriggerDialog(trigger=null,presetId=''){
  if(state.currentUser?.role==='viewer'||!licenseAllows('schedule')||!licenseAllows('operations')){showToast('Zeitplanung und Presets müssen verfügbar sein.');return;}
  try{
    const result=await licensedRead('/api/presets');state.presets=result.data||[];await loadPresetTriggers();
    const dialog=document.querySelector('#preset-trigger-dialog');document.querySelector('#preset-trigger-form').reset();dialog.presetTriggerOriginal=trigger;
    document.querySelector('#preset-trigger-title').textContent=trigger?'Preset-Termin bearbeiten':'Preset-Termin anlegen';document.querySelector('#preset-trigger-id').value=trigger?.id||'';
    const select=document.querySelector('#preset-trigger-preset'),selected=trigger?.presetId||presetId;
    select.innerHTML='<option value="">Bitte Preset auswählen</option>'+state.presets.filter(preset=>preset.status==='active').map(preset=>`<option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</option>`).join('');
    if(selected&&!state.presets.some(preset=>preset.id===selected))select.insertAdjacentHTML('beforeend',`<option value="${escapeHtml(selected)}">${escapeHtml(trigger?.presetName||'Preset nicht mehr aktiv')}</option>`);select.value=selected;
    const zone=trigger?.timezone||state.locations.find(location=>location.status==='active')?.timezone||'Europe/Berlin';
    document.querySelector('#preset-trigger-name').value=trigger?.name||state.presets.find(item=>item.id===selected)?.name||'';
    document.querySelector('#preset-trigger-timezone').value=zone;
    document.querySelector('#preset-trigger-start').value=presetWallTime(trigger?.startsAt||new Date(Date.now()+(state.presetTriggerClockOffset||0)+300000).toISOString(),zone);
    document.querySelector('#preset-trigger-until').value=trigger?.until?presetWallTime(trigger.until,zone):'';
    document.querySelector('#preset-trigger-recurrence').value=trigger?.recurrence||'once';document.querySelector('#preset-trigger-interval').value=trigger?.interval||1;
    document.querySelector('#preset-trigger-enabled').checked=trigger?.enabled!==false;
    document.querySelectorAll('#preset-trigger-weekdays input').forEach(input=>input.checked=(trigger?.weekdays||[]).includes(Number(input.value)));
    syncPresetTriggerFields();dialog.showModal();
  }catch(error){showToast(error.message);}
}
document.querySelectorAll('[data-action="new-preset-trigger"]').forEach(button=>button.addEventListener('click',()=>openPresetTriggerDialog()));
document.querySelector('[data-action="refresh-preset-triggers"]').addEventListener('click',()=>loadPresetTriggers());
document.querySelector('#preset-trigger-recurrence').addEventListener('change',syncPresetTriggerFields);
document.querySelector('#preset-trigger-preset').addEventListener('change',()=>{const preset=state.presets.find(item=>item.id===document.querySelector('#preset-trigger-preset').value);if(!document.querySelector('#preset-trigger-name').value)document.querySelector('#preset-trigger-name').value=preset?.name||'';syncPresetTriggerFields();});
document.querySelector('#preset-trigger-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter||document.querySelector('#preset-trigger-form button[type="submit"]');button.disabled=true;
  try{
    const original=document.querySelector('#preset-trigger-dialog').presetTriggerOriginal,timezone=document.querySelector('#preset-trigger-timezone').value.trim(),recurrence=document.querySelector('#preset-trigger-recurrence').value,until=document.querySelector('#preset-trigger-until').value;
    const payload={name:document.querySelector('#preset-trigger-name').value.trim(),presetId:document.querySelector('#preset-trigger-preset').value,startsAt:presetEditedTimestamp(document.querySelector('#preset-trigger-start').value,timezone,original?.startsAt,original?.timezone),timezone,recurrence,interval:recurrence==='once'?1:Number(document.querySelector('#preset-trigger-interval').value),weekdays:recurrence==='weekly'?[...document.querySelectorAll('#preset-trigger-weekdays input:checked')].map(input=>Number(input.value)):[],until:recurrence!=='once'&&until?presetEditedTimestamp(until,timezone,original?.until,original?.timezone):undefined,enabled:document.querySelector('#preset-trigger-enabled').checked};
    const id=document.querySelector('#preset-trigger-id').value;await apiRequest('/api/preset-triggers'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:JSON.stringify(payload)});
    document.querySelector('#preset-trigger-dialog').close();await loadPresetTriggers();showToast('Preset-Termin gespeichert.');
  }catch(error){showToast(error.message);}finally{button.disabled=false;}
});
setInterval(()=>{if(state.view==='schedule'&&!document.hidden)void loadPresetTriggers(true);},15000);

function presetTargets(){return[...document.querySelectorAll('#preset-target-options input:checked')].map(input=>input.value);}
function renderPresets(){const grid=document.querySelector('#preset-grid');if(!grid)return;grid.innerHTML=state.presets.map(preset=>{const channelUpdates=preset.config?.channelUpdates?.length||0,assignments=preset.config?.assignments?.length||0;return`<article><span class="preset-symbol">${preset.type==='emergency'?'!':preset.type==='reset'?'↺':'▶'}</span><div><strong>${escapeHtml(preset.name)}</strong><small>${preset.type==='emergency'?`${escapeHtml(emergencyTypeLabels[preset.config.warningType||preset.config.type]||'Warnhinweis')} · ${(preset.config.targets||[]).length} Ziele`:`${channelUpdates} Kanalzustände · ${assignments} Ausspielungen · ${preset.config?.schedules?.length||0} Zeitzuweisungen`} · ${preset.config?.presetTimers?.length||0} Folge-Timer</small></div><button class="button ${preset.type==='emergency'?'emergency-button':'button-primary'}" type="button" data-execute-preset="${escapeHtml(preset.id)}">${preset.type==='emergency'?'Jetzt auslösen':'Preset aufrufen'}</button><div class="preset-card-actions"><button class="icon-button" type="button" data-schedule-preset="${escapeHtml(preset.id)}" ${licenseAllows('schedule')?'':'hidden'} title="Zeitgesteuert auslösen" aria-label="Preset zeitgesteuert auslösen">◷</button><button class="icon-button" type="button" data-rename-preset="${escapeHtml(preset.id)}" title="Preset umbenennen" aria-label="Preset umbenennen">✎</button><button class="icon-button" type="button" data-duplicate-preset="${escapeHtml(preset.id)}" title="Preset duplizieren" aria-label="Preset duplizieren">⧉</button><button class="icon-button danger-action" type="button" data-delete-preset="${escapeHtml(preset.id)}" title="Preset löschen" aria-label="Preset löschen">⌫</button></div></article>`;}).join('')||'<p class="property-note">Noch keine Presets vorhanden.</p>';grid.querySelectorAll('[data-execute-preset]').forEach(button=>button.addEventListener('click',async()=>{const preset=state.presets.find(item=>item.id===button.dataset.executePreset);if(!confirm(`Preset „${preset.name}“ jetzt ausführen?`))return;button.disabled=true;try{const executed=await apiRequest(`/api/presets/${preset.id}/execute`,{method:'POST',body:'{}'});for(const update of executed.result?.channelUpdates||[]){const channel=state.channels.find(item=>item.id===update.id);if(channel&&Array.isArray(update.items))channel.items=update.items;}await refreshOperationsStatus(true);showToast(`Preset „${preset.name}“ wurde ausgeführt.`);}catch(error){showToast(error.message);}finally{button.disabled=false;}}));grid.querySelectorAll('[data-schedule-preset]').forEach(button=>button.addEventListener('click',()=>openPresetTriggerDialog(null,button.dataset.schedulePreset)));grid.querySelectorAll('[data-rename-preset]').forEach(button=>button.addEventListener('click',()=>renamePreset(button.dataset.renamePreset)));grid.querySelectorAll('[data-duplicate-preset]').forEach(button=>button.addEventListener('click',()=>duplicatePreset(button.dataset.duplicatePreset)));grid.querySelectorAll('[data-delete-preset]').forEach(button=>button.addEventListener('click',()=>deletePreset(button.dataset.deletePreset)));}
const presetDialog=document.querySelector('#preset-dialog');
let warningPresetDesign={backgroundColor:'#9f1d20',elements:[],selectedId:null};
function warningElementId(){return`warning-element-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;}
function defaultWarningElements(documentData={},title='',message=''){
  const saved=Array.isArray(documentData?.layout?.elements)?documentData.layout.elements:null;
  if(saved?.length)return structuredClone(saved);
  return[
    {id:warningElementId(),type:'icon',text:documentData.symbol||'⚠',x:44,y:7,width:12,fontSize:72,color:documentData.textColor||'#ffffff',align:'center',bold:true},
    {id:warningElementId(),type:'title',role:'title',text:title||documentData.title||'Wichtiger Warnhinweis',x:10,y:27,width:80,fontSize:50,color:documentData.textColor||'#ffffff',align:'center',bold:true},
    {id:warningElementId(),type:'text',role:'instructions',text:message||documentData.instructions||'Bitte beachten Sie die Anweisungen des Personals.',x:18,y:59,width:64,fontSize:28,color:documentData.textColor||'#ffffff',align:'center',bold:false}
  ];
}
function resetWarningPresetDesign(documentData={},title='',message=''){
  warningPresetDesign={backgroundColor:documentData.backgroundColor||'#9f1d20',elements:defaultWarningElements(documentData,title,message),selectedId:null};
  document.querySelector('#preset-design-background').value=warningPresetDesign.backgroundColor;
  renderWarningPresetDesign();
}
function selectedWarningElement(){return warningPresetDesign.elements.find(element=>element.id===warningPresetDesign.selectedId);}
function renderWarningPresetProperties(){
  const element=selectedWarningElement(),empty=document.querySelector('.warning-property-empty'),fields=document.querySelector('.warning-property-fields');
  empty.hidden=Boolean(element);fields.hidden=!element;
  if(!element)return;
  document.querySelector('#warning-element-content').value=element.text||'';
  document.querySelector('#warning-element-x').value=Number(element.x||0).toFixed(1);
  document.querySelector('#warning-element-y').value=Number(element.y||0).toFixed(1);
  document.querySelector('#warning-element-width').value=Number(element.width||30).toFixed(1);
  document.querySelector('#warning-element-font').innerHTML=fontOptions(element.fontId||'');
  document.querySelector('#warning-element-size').value=textFontPoints(element,32);
  document.querySelector('#warning-element-responsive').checked=Boolean(element.responsiveText);
  document.querySelector('#warning-element-color').value=element.color||'#ffffff';
  document.querySelector('#warning-element-align').value=element.align||'left';
  document.querySelector('#warning-element-bold').checked=Boolean(element.bold);
  document.querySelector('.warning-icon-field').hidden=element.type!=='icon';
  if(element.type==='icon'){const picker=document.querySelector('#warning-element-icon');if(![...picker.options].some(option=>option.value===element.text))picker.add(new Option(element.text,element.text));picker.value=element.text;}
}
function renderWarningPresetDesign(){
  const canvas=document.querySelector('#warning-preset-canvas');
  if(!canvas)return;
  canvas.style.background=warningPresetDesign.backgroundColor;
  canvas.innerHTML=warningPresetDesign.elements.map(element=>`<div class="warning-design-element ${element.type==='icon'?'is-icon':''} ${element.id===warningPresetDesign.selectedId?'is-selected':''}" data-warning-element-id="${escapeHtml(element.id)}" style="left:${Number(element.x||0)}%;top:${Number(element.y||0)}%;width:${Number(element.width||30)}%;color:${escapeHtml(element.color||'#ffffff')};${textFontStyle(element,32)};text-align:${element.align||'left'};font-weight:${element.bold?800:400}">${escapeHtml(element.text||'')}</div>`).join('');
  canvas.querySelectorAll('[data-warning-element-id]').forEach(node=>{
    node.addEventListener('pointerdown',event=>{
      event.preventDefault();
      const element=warningPresetDesign.elements.find(item=>item.id===node.dataset.warningElementId);if(!element)return;
      warningPresetDesign.selectedId=element.id;renderWarningPresetProperties();
      canvas.querySelectorAll('.warning-design-element').forEach(item=>item.classList.toggle('is-selected',item===node));
      const bounds=canvas.getBoundingClientRect(),startX=event.clientX,startY=event.clientY,originalX=Number(element.x||0),originalY=Number(element.y||0);
      node.setPointerCapture(event.pointerId);node.classList.add('is-dragging');
      const move=moveEvent=>{element.x=Math.max(0,Math.min(100-Number(element.width||30),(originalX+(moveEvent.clientX-startX)/bounds.width*100)));element.y=Math.max(0,Math.min(96,(originalY+(moveEvent.clientY-startY)/bounds.height*100)));node.style.left=`${element.x}%`;node.style.top=`${element.y}%`;document.querySelector('#warning-element-x').value=element.x.toFixed(1);document.querySelector('#warning-element-y').value=element.y.toFixed(1);};
      const end=()=>{node.classList.remove('is-dragging');node.removeEventListener('pointermove',move);node.removeEventListener('pointerup',end);node.removeEventListener('pointercancel',end);};
      node.addEventListener('pointermove',move);node.addEventListener('pointerup',end);node.addEventListener('pointercancel',end);
    });
  });
  renderWarningPresetProperties();
}
function addWarningPresetElement(type){
  const defaults=type==='icon'?{text:'⚠',x:44,y:10,width:12,fontSize:72,align:'center',bold:true}:type==='title'?{text:'Neue Überschrift',x:20,y:28,width:60,fontSize:56,align:'center',bold:true}:{text:'Neuer Text',x:25,y:58,width:50,fontSize:28,align:'center',bold:false};
  const element={id:warningElementId(),type,color:'#ffffff',...defaults,fontSize:defaults.fontSize*.75,fontSizeUnit:'pt',responsiveText:true};warningPresetDesign.elements.push(element);warningPresetDesign.selectedId=element.id;renderWarningPresetDesign();
}
function updateSelectedWarningElement(key,value){
  const element=selectedWarningElement();if(!element)return;
  if(['x','y','width','fontSize'].includes(key)){
    if(!Number.isFinite(value))return;
    if(key==='width')value=Math.max(3,Math.min(100,value));
    if(key==='fontSize'){value=Math.max(.5,Math.min(1000,value));element.fontSizeUnit='pt';}
    if(key==='x')value=Math.max(0,Math.min(100-Number(element.width||30),value));
    if(key==='y')value=Math.max(0,Math.min(96,value));
  }
  element[key]=value;
  if(element.role==='title'&&key==='text')document.querySelector('#preset-alert-title').value=value;
  if(element.role==='instructions'&&key==='text')document.querySelector('#preset-alert-message').value=value;
  renderWarningPresetDesign();
}
function warningPresetDocument(base={}){
  return{...base,backgroundColor:warningPresetDesign.backgroundColor,layout:{version:1,aspectRatio:'16:9',elements:structuredClone(warningPresetDesign.elements)}};
}
function applyTemplateToPreset(template){if(!template)return;const doc=template.document||{};document.querySelector('#preset-alert-type').value=['weather','security','technical','evacuation','info'].includes(template.warningType)?template.warningType:template.warningType==='severe_weather'?'weather':'info';document.querySelector('#preset-alert-title').value=doc.title||template.name;document.querySelector('#preset-alert-description').value=doc.description||template.description||'';document.querySelector('#preset-alert-message').value=doc.instructions||'';document.querySelector('#preset-priority').value=template.priority||900;resetWarningPresetDesign(doc,doc.title||template.name,doc.instructions||'');}
function presetContentOptions(selected=''){return`${state.channels.map(channel=>`<option value="channel:${escapeHtml(channel.id)}" ${selected===`channel:${channel.id}`?'selected':''}>Kanal · ${escapeHtml(channel.name)}</option>`).join('')}${state.slides.map(slide=>`<option value="slide:${escapeHtml(slide.id)}" ${selected===`slide:${slide.id}`?'selected':''}>Slide · ${escapeHtml(slide.name)}</option>`).join('')}`;}
function presetAssignmentTargetOptions(selected=''){const groups=state.groups.map(item=>({value:`group:${item.id}`,label:`Gruppe · ${item.name}`})),matrices=state.matrices.map(item=>({value:`matrix:${item.id}`,label:`Matrix · ${item.name}`})),displays=state.displays.map(item=>({value:`display:${item.id}`,label:`Display · ${item.name}`}));return[...matrices,...groups,...displays].map(item=>`<option value="${escapeHtml(item.value)}" ${selected===item.value?'selected':''}>${escapeHtml(item.label)}</option>`).join('');}
function addPresetTimerAction(action={}){
  const row=document.createElement('div');row.className='preset-timer-action';row.timerOriginal=action;
  const timing=action.timing||{},zone=timing.timezone||'Europe/Berlin',self=document.querySelector('#preset-edit-id').value;
  row.innerHTML=`<label class="form-field"><span>Folge-Preset</span><select data-preset-timer-target required><option value="">Bitte auswählen</option>${state.presets.filter(p=>p.id!==self&&p.status==='active').map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select></label><label class="form-field"><span>Zeitbezug</span><select data-preset-timer-mode><option value="time">Uhrzeit am Auslösetag</option><option value="datetime">Festes Datum und Uhrzeit</option></select></label><label class="form-field"><span>Uhrzeit</span><input data-preset-timer-clock type="time" step="1" required></label><label class="form-field"><span>Datum und Uhrzeit</span><input data-preset-timer-datetime type="datetime-local" step="1" required></label><label class="form-field"><span>Zeitzone</span><input data-preset-timer-zone list="location-timezones" required value="${escapeHtml(zone)}"></label><button class="button button-secondary danger-action" type="button" data-remove-preset-timer>Timer entfernen</button>`;
  const target=row.querySelector('[data-preset-timer-target]');if(action.presetId&&!state.presets.some(p=>p.id===action.presetId))target.insertAdjacentHTML('beforeend',`<option value="${escapeHtml(action.presetId)}">Preset nicht mehr aktiv</option>`);target.value=action.presetId||'';
  row.querySelector('[data-preset-timer-mode]').value=timing.mode||'time';row.querySelector('[data-preset-timer-clock]').value=timing.startTime||'';row.querySelector('[data-preset-timer-datetime]').value=timing.startsAt?presetWallTime(timing.startsAt,zone):'';
  function sync(){const clock=row.querySelector('[data-preset-timer-mode]').value==='time';for(const [selector,visible] of [['[data-preset-timer-clock]',clock],['[data-preset-timer-datetime]',!clock]]){const input=row.querySelector(selector);input.disabled=!visible;input.parentElement.hidden=!visible;}}
  row.querySelector('[data-preset-timer-mode]').addEventListener('change',sync);sync();row.querySelector('[data-remove-preset-timer]').addEventListener('click',()=>row.remove());document.querySelector('#preset-timer-actions').append(row);
}
function presetTimerActions(){
  return [...document.querySelectorAll('.preset-timer-action')].map(row=>{
    const presetId=row.querySelector('[data-preset-timer-target]').value,mode=row.querySelector('[data-preset-timer-mode]').value,timezone=row.querySelector('[data-preset-timer-zone]').value.trim();
    if(!presetId)throw new Error('Bitte für jeden Folge-Timer ein Preset auswählen.');
    if(mode==='time')return {presetId,timing:{mode,startTime:row.querySelector('[data-preset-timer-clock]').value,timezone}};
    return {presetId,timing:{mode,startsAt:presetEditedTimestamp(row.querySelector('[data-preset-timer-datetime]').value,timezone,row.timerOriginal?.timing?.startsAt,row.timerOriginal?.timing?.timezone),timezone}};
  });
}

function addPresetChannelAction(action={}){const container=document.querySelector('#preset-channel-actions'),row=document.createElement('div');row.className='preset-action-row preset-channel-action';row.innerHTML=`<label>Kanal<select data-preset-action-channel>${state.channels.map(channel=>`<option value="${escapeHtml(channel.id)}" ${action.channelId===channel.id?'selected':''}>${escapeHtml(channel.name)}</option>`).join('')}</select></label><label>Slides in Reihenfolge<select multiple size="5" data-preset-action-slides>${state.slides.map(slide=>`<option value="${escapeHtml(slide.id)}" ${(action.slideIds||[]).includes(slide.id)?'selected':''}>${escapeHtml(slide.name)}</option>`).join('')}</select></label><button class="icon-button danger-action" type="button" aria-label="Kanalzustand entfernen">×</button>`;row.querySelector('button').addEventListener('click',()=>row.remove());container.append(row);}
function addPresetAssignmentAction(action={}){const container=document.querySelector('#preset-assignment-actions'),row=document.createElement('div');row.className='preset-action-row preset-assignment-action';const target=action.targetType&&action.targetId?`${action.targetType}:${action.targetId}`:'',content=action.contentType&&action.contentId?`${action.contentType}:${action.contentId}`:'';row.innerHTML=`<label>Ziel<select data-preset-action-target>${presetAssignmentTargetOptions(target)}</select></label><label>Inhalt<select data-preset-action-content>${presetContentOptions(content)}</select></label><button class="icon-button danger-action" type="button" aria-label="Zuweisung entfernen">×</button>`;row.querySelector('button').addEventListener('click',()=>row.remove());container.append(row);}
function presetWallTime(value,timezone='Europe/Berlin'){
  if(!value)return '';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}
function presetLocalTimestamp(value,timezone){
  const local=value.length===16?value+':00':value,desired=Date.parse(local+'Z');
  if(!Number.isFinite(desired)||new Date(desired).toISOString().slice(0,19)!==local)throw new Error('Bitte gültige Start- und Endzeitpunkte eingeben.');
  const candidates=[];for(const hours of [-36,-12,0,12,36]){const sample=desired+hours*3600000,offset=Date.parse(presetWallTime(new Date(sample).toISOString(),timezone)+'Z')-sample,candidate=desired-offset;if(presetWallTime(new Date(candidate).toISOString(),timezone)===local)candidates.push(candidate);}
  if(!candidates.length)throw new Error('Diese Uhrzeit existiert wegen der Zeitumstellung nicht.');return new Date(Math.min(...candidates)).toISOString();
}
function presetEditedTimestamp(value,timezone,original,originalZone){
  const local=value.length===16?value+':00':value;
  if(original&&timezone===originalZone&&local===presetWallTime(original,timezone))return new Date(original).toISOString();
  return presetLocalTimestamp(value,timezone);
}
function groupPresetSchedules(schedules=[]){
  const groups=new Map();for(const schedule of schedules){const key=JSON.stringify({...schedule,target:undefined});if(!groups.has(key))groups.set(key,{...schedule,targets:[]});groups.get(key).targets.push(schedule.target);}return [...groups.values()];
}
function addPresetScheduleAction(action={}){
  const row=document.createElement('section'),timing=action.timing||{},zone=timing.timezone||'Europe/Berlin',today=presetWallTime(new Date().toISOString(),zone).slice(0,10),targets=action.targets||(action.target?[action.target]:[]);
  row.className='preset-schedule-action';row.dataset.schedule=JSON.stringify(action);
  const available=[...state.displays.map(item=>({type:'display',id:item.id,name:'Display · '+item.name})),...state.groups.map(item=>({type:'group',id:item.id,name:'Gruppe · '+item.name}))];
  for(const target of targets)if(!available.some(item=>item.type===target.type&&item.id===target.id))available.push({...target,name:'Nicht mehr verfügbar · '+target.id});
  const fixed=timing.mode==='datetime'||Boolean(timing.date);let start=timing.mode==='datetime'?presetWallTime(timing.startsAt,zone):`${timing.date||today}T${timing.startTime||'18:00'}`,end=timing.mode==='datetime'?presetWallTime(timing.endsAt,zone):`${timing.date||today}T${timing.endTime||'19:00'}`;
  if(timing.mode!=='datetime'&&fixed&&end.slice(11)<start.slice(11))end=new Date(Date.parse(end+'Z')+86400000).toISOString().slice(0,19);
  row.innerHTML=`<div class="preset-builder-head"><strong>Zeitzuweisung</strong><button class="button button-secondary" type="button" data-remove-preset-schedule>Entfernen</button></div><div class="form-grid"><label class="form-field"><span>Inhalt</span><select required data-preset-schedule-content><option value="">Bitte wählen</option>${presetContentOptions(action.content?`${action.content.type}:${action.content.id}`:'')}</select></label><label class="form-field"><span>Zeitbezug</span><select data-preset-schedule-mode><option value="time">Uhrzeit am Auslösetag</option><option value="datetime">Festes Datum und Uhrzeit</option></select></label><label class="form-field"><span>Von</span><input required type="time" step="1" data-preset-schedule-start></label><label class="form-field"><span>Bis</span><input required type="time" step="1" data-preset-schedule-end></label><label class="form-field"><span>Zeitzone</span><input required data-preset-schedule-zone value="${escapeHtml(zone)}"></label><label class="form-field"><span>Priorität</span><select data-preset-schedule-priority><option value="normal">Normal</option><option value="high">Hoch</option><option value="takeover">Übernahme</option></select></label><label class="form-field"><span>Wiederholung</span><select data-preset-schedule-recurrence><option value="once">Einmalig</option><option value="daily">Täglich</option><option value="weekly">Wöchentlich</option><option value="interval">Tagesintervall</option></select></label><label class="form-field"><span>Intervall (Tage / Wochen)</span><input type="number" min="1" max="365" required data-preset-schedule-interval value="${Number(timing.interval||1)}"></label></div><fieldset class="preset-schedule-targets"><legend>Displays und Gruppen</legend><div>${available.map(item=>`<label><input type="checkbox" data-preset-schedule-target value="${escapeHtml(item.type+':'+item.id)}" ${targets.some(target=>target.type===item.type&&target.id===item.id)?'checked':''}><span>${escapeHtml(item.name)}</span></label>`).join('')||'<p>Bitte zuerst ein Display oder eine Gruppe anlegen.</p>'}</div></fieldset><fieldset class="preset-schedule-weekdays"><legend>Wochentage (leer = Tag des Starts)</legend>${['So','Mo','Di','Mi','Do','Fr','Sa'].map((day,index)=>`<label><input type="checkbox" data-preset-schedule-weekday value="${index}" ${(timing.weekdays||[]).includes(index)?'checked':''}>${day}</label>`).join('')}</fieldset><p class="property-note">Ohne Datum gilt der Tag des Tastendrucks. Liegt „Bis“ vor „Von“, endet die Ausspielung am nächsten Tag. Jeder Aufruf legt neue Einträge im Zeitplan an.</p>`;
  const mode=row.querySelector('[data-preset-schedule-mode]'),a=row.querySelector('[data-preset-schedule-start]'),b=row.querySelector('[data-preset-schedule-end]');mode.value=fixed?'datetime':'time';
  function sync(first=false){const dated=mode.value==='datetime',oldA=a.value,oldB=b.value;a.type=b.type=dated?'datetime-local':'time';a.value=first?(dated?start:(timing.startTime||'18:00')):dated?`${today}T${oldA}`:oldA.slice(11);b.value=first?(dated?end:(timing.endTime||'19:00')):dated?`${today}T${oldB}`:oldB.slice(11);}
  sync(true);mode.addEventListener('change',()=>sync());row.querySelector('[data-preset-schedule-priority]').value=action.priority||'normal';const recurrence=row.querySelector('[data-preset-schedule-recurrence]');recurrence.value=timing.recurrence||'once';const weekdays=row.querySelector('.preset-schedule-weekdays');function syncRecurrence(){weekdays.hidden=recurrence.value!=='weekly';row.querySelector('[data-preset-schedule-interval]').parentElement.hidden=recurrence.value==='once';}recurrence.addEventListener('change',syncRecurrence);syncRecurrence();row.querySelector('[data-remove-preset-schedule]').addEventListener('click',()=>row.remove());document.querySelector('#preset-schedule-actions').append(row);
}
function presetScheduleActions(){
  const schedules=[];for(const row of document.querySelectorAll('.preset-schedule-action')){
    const get=name=>row.querySelector(`[data-preset-schedule-${name}]`).value,original=JSON.parse(row.dataset.schedule),timezone=get('zone').trim(),mode=get('mode'),start=get('start'),end=get('end');
    const timing={...original.timing,mode,timezone,recurrence:get('recurrence'),interval:Number(get('interval')),weekdays:[...row.querySelectorAll('[data-preset-schedule-weekday]:checked')].map(input=>Number(input.value))};delete timing.date;delete timing.startTime;delete timing.endTime;delete timing.startsAt;delete timing.endsAt;
    if(mode==='time'){presetWallTime(new Date().toISOString(),timezone);if(start===end)throw new Error('Start- und Endzeit müssen verschieden sein.');timing.startTime=start;timing.endTime=end;}else{timing.startsAt=presetEditedTimestamp(start,timezone,original.timing?.startsAt,original.timing?.timezone||'Europe/Berlin');timing.endsAt=presetEditedTimestamp(end,timezone,original.timing?.endsAt,original.timing?.timezone||'Europe/Berlin');if(timing.endsAt<=timing.startsAt)throw new Error('Das Ende muss nach dem Start liegen.');}
    const targets=[...row.querySelectorAll('[data-preset-schedule-target]:checked')];if(!targets.length)throw new Error('Bitte für jede Zeitzuweisung mindestens ein Display oder eine Gruppe wählen.');
    const [type,id]=get('content').split(':');for(const target of targets){const [targetType,targetId]=target.value.split(':');schedules.push({target:{type:targetType,id:targetId},content:{type,id},timing,priority:get('priority'),active:original.active!==false,description:original.description||''});}
  }if(schedules.length>500)throw new Error('Ein Preset darf höchstens 500 Zeitzuweisungen enthalten.');return schedules;
}

function syncPresetTypeFields(){const warning=document.querySelector('#preset-type').value==='emergency';document.querySelector('#preset-warning-fields').hidden=!warning;document.querySelector('#preset-state-fields').hidden=warning;document.querySelectorAll('#preset-schedule-actions input,#preset-schedule-actions select').forEach(control=>control.disabled=warning);presetDialog.classList.toggle('preset-dialog-warning',warning);}
function openPresetDialog(preset=null){document.querySelector('#preset-form').reset();document.querySelector('#preset-edit-id').value=preset?.id||'';document.querySelector('#preset-dialog-title').textContent=preset?'Preset bearbeiten':'Preset anlegen';document.querySelector('#preset-name').value=preset?.name||'';document.querySelector('#preset-type').value=preset?.type||'channel';document.querySelector('#preset-template').innerHTML=`<option value="">Ohne Vorlage</option>${state.warningTemplates.map(template=>`<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)}</option>`).join('')}`;document.querySelector('#preset-template').value=preset?.config?.templateId||'';document.querySelector('#preset-alert-type').value=preset?.config?.warningType||preset?.config?.type||'evacuation';document.querySelector('#preset-severity').value=preset?.config?.severity||3;document.querySelector('#preset-alert-title').value=preset?.config?.title||'';document.querySelector('#preset-alert-description').value=preset?.config?.description||'';document.querySelector('#preset-alert-message').value=preset?.config?.instructions||preset?.config?.message||'';document.querySelector('#preset-priority').value=preset?.config?.priority||900;document.querySelector('#preset-duration').value=preset?.config?.durationMinutes||0;document.querySelector('#preset-target-options').innerHTML=warningTargetMarkup(preset?.config?.targets||[]);document.querySelector('#preset-channel-actions').innerHTML='';document.querySelector('#preset-assignment-actions').innerHTML='';document.querySelector('#preset-schedule-actions').innerHTML='';document.querySelector('#preset-timer-actions').innerHTML='';(preset?.config?.presetTimers||[]).forEach(addPresetTimerAction);groupPresetSchedules(preset?.config?.schedules||[]).forEach(addPresetScheduleAction);(preset?.config?.channelUpdates||[]).forEach(addPresetChannelAction);(preset?.config?.assignments||[]).forEach(addPresetAssignmentAction);resetWarningPresetDesign(preset?.config?.document||{},preset?.config?.title||'',preset?.config?.instructions||preset?.config?.message||'');syncPresetTypeFields();presetDialog.showModal();}
function renamePreset(id){const preset=state.presets.find(item=>item.id===id);if(!preset)return;openPresetDialog(preset);document.querySelector('#preset-dialog-title').textContent='Preset umbenennen oder bearbeiten';document.querySelector('#preset-name').focus();document.querySelector('#preset-name').select();}
async function duplicatePreset(id){const preset=state.presets.find(item=>item.id===id);if(!preset)return;const payload={name:`${preset.name} Kopie`,type:preset.type,channelId:preset.channelId||undefined,config:structuredClone(preset.config||{}),status:'active'};try{await apiRequest('/api/presets',{method:'POST',body:JSON.stringify(payload)});await loadOperations();showToast(`Preset „${preset.name}“ wurde dupliziert.`);}catch(error){showToast(error.message);}}
async function deletePreset(id){const preset=state.presets.find(item=>item.id===id);if(!preset||!confirm(`Preset „${preset.name}“ löschen?`))return;try{await apiRequest(`/api/presets/${id}`,{method:'DELETE'});await loadOperations();showToast(`Preset „${preset.name}“ wurde gelöscht.`);}catch(error){showToast(error.message);}}
document.querySelector('#preset-template').addEventListener('change',event=>applyTemplateToPreset(state.warningTemplates.find(item=>item.id===event.target.value)));
document.querySelector('#preset-type').addEventListener('change',syncPresetTypeFields);document.querySelector('[data-add-preset-channel]').addEventListener('click',()=>addPresetChannelAction());document.querySelector('[data-add-preset-assignment]').addEventListener('click',()=>addPresetAssignmentAction());document.querySelector('[data-add-preset-timer]').addEventListener('click',()=>addPresetTimerAction());document.querySelector('[data-add-preset-schedule]').addEventListener('click',()=>addPresetScheduleAction());
document.querySelectorAll('[data-add-warning-element]').forEach(button=>button.addEventListener('click',()=>addWarningPresetElement(button.dataset.addWarningElement)));
document.querySelector('#preset-design-background').addEventListener('input',event=>{warningPresetDesign.backgroundColor=event.target.value;renderWarningPresetDesign();});
document.querySelector('#warning-element-content').addEventListener('input',event=>updateSelectedWarningElement('text',event.target.value));
document.querySelector('#warning-element-icon').addEventListener('change',event=>updateSelectedWarningElement('text',event.target.value));
document.querySelector('#warning-element-font').addEventListener('change',event=>updateSelectedWarningElement('fontId',event.target.value));
[['#warning-element-x','x'],['#warning-element-y','y'],['#warning-element-width','width'],['#warning-element-size','fontSize']].forEach(([selector,key])=>document.querySelector(selector).addEventListener('input',event=>updateSelectedWarningElement(key,Number(event.target.value))));
document.querySelector('#warning-element-color').addEventListener('input',event=>updateSelectedWarningElement('color',event.target.value));
document.querySelector('#warning-element-align').addEventListener('change',event=>updateSelectedWarningElement('align',event.target.value));
document.querySelector('#warning-element-responsive').addEventListener('change',event=>updateSelectedWarningElement('responsiveText',event.target.checked));
document.querySelector('#warning-element-bold').addEventListener('change',event=>updateSelectedWarningElement('bold',event.target.checked));
document.querySelector('#delete-warning-element').addEventListener('click',()=>{warningPresetDesign.elements=warningPresetDesign.elements.filter(element=>element.id!==warningPresetDesign.selectedId);warningPresetDesign.selectedId=null;renderWarningPresetDesign();});
document.querySelector('#preset-alert-title').addEventListener('input',event=>{const element=warningPresetDesign.elements.find(item=>item.role==='title');if(element){element.text=event.target.value;renderWarningPresetDesign();}});
document.querySelector('#preset-alert-message').addEventListener('input',event=>{const element=warningPresetDesign.elements.find(item=>item.role==='instructions');if(element){element.text=event.target.value;renderWarningPresetDesign();}});
document.querySelector('[data-action="new-preset"]').addEventListener('click',()=>openPresetDialog());document.querySelector('#preset-form').addEventListener('submit',async event=>{event.preventDefault();let schedules=[],presetTimers=[];try{presetTimers=presetTimerActions();if(document.querySelector('#preset-type').value!=='emergency')schedules=presetScheduleActions();}catch(error){showToast(error.message);return;}const id=document.querySelector('#preset-edit-id').value,type=document.querySelector('#preset-type').value,template=state.warningTemplates.find(item=>item.id===document.querySelector('#preset-template').value),targets=presetTargets(),channelUpdates=[...document.querySelectorAll('.preset-channel-action')].map(row=>({channelId:row.querySelector('[data-preset-action-channel]').value,slideIds:[...row.querySelector('[data-preset-action-slides]').selectedOptions].map(option=>option.value)})),assignments=[...document.querySelectorAll('.preset-assignment-action')].map(row=>{const[targetType,targetId]=row.querySelector('[data-preset-action-target]').value.split(':'),[contentType,contentId]=row.querySelector('[data-preset-action-content]').value.split(':');return{targetType,targetId,contentType,contentId};});if(type==='emergency'&&!targets.length){showToast('Bitte mindestens einen Zielbereich für das Warn-Preset wählen.');return;}if(type==='emergency'&&!warningPresetDesign.elements.length){showToast('Bitte mindestens ein Element im Warnhinweis-Editor anlegen.');return;}if(type!=='emergency'&&!channelUpdates.length&&!assignments.length&&!schedules.length&&!presetTimers.length){showToast('Bitte mindestens einen Kanalzustand, eine Content-Zuweisung, eine Zeitzuweisung oder einen Folge-Preset-Timer definieren.');return;}if(channelUpdates.some(action=>!action.slideIds.length)){showToast('Bitte für jeden Kanalzustand mindestens eine Slide auswählen.');return;}const payload={name:document.querySelector('#preset-name').value.trim(),type,config:type==='emergency'?{presetTimers,templateId:template?.id,warningType:document.querySelector('#preset-alert-type').value,severity:Number(document.querySelector('#preset-severity').value),title:document.querySelector('#preset-alert-title').value.trim(),description:document.querySelector('#preset-alert-description').value.trim(),instructions:document.querySelector('#preset-alert-message').value.trim(),priority:Number(document.querySelector('#preset-priority').value),durationMinutes:Number(document.querySelector('#preset-duration').value),targets,document:warningPresetDocument(template?.document||{}),returnBehavior:'resume_current_schedule'}:{channelUpdates,assignments,schedules,presetTimers},status:'active'};try{await apiRequest(id?`/api/presets/${id}`:'/api/presets',{method:id?'PUT':'POST',body:JSON.stringify(payload)});presetDialog.close();await loadOperations();showToast(`Preset „${payload.name}“ wurde gespeichert.`);}catch(error){showToast(error.message);}});

const warningTemplateDialog=document.querySelector('#warning-template-dialog');
function applyWarningTemplate(template){if(!template)return;const doc=template.document||{};document.querySelector('#emergency-template').value=template.id;document.querySelector('#emergency-type').value=['weather','security','technical','evacuation','info'].includes(template.warningType)?template.warningType:template.warningType==='severe_weather'?'weather':'info';document.querySelector('#emergency-title').value=doc.title||template.name;document.querySelector('#emergency-description').value=doc.description||template.description||'';document.querySelector('#emergency-message').value=doc.instructions||'';document.querySelector('#emergency-priority').value=template.priority||900;document.querySelector('#emergency-background').value=doc.backgroundColor||'#9f1d20';document.querySelector('#emergency-text-color').value=doc.textColor||'#ffffff';updateEmergencyPreview();}
function renderWarningTemplates(){const grid=document.querySelector('#warning-template-grid'),select=document.querySelector('#emergency-template');if(!grid||!select)return;select.innerHTML=`<option value="">Ohne Vorlage</option>${state.warningTemplates.map(template=>`<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)}</option>`).join('')}`;grid.innerHTML=state.warningTemplates.map(template=>{const doc=template.document||{};return`<article style="--warning-template-bg:${escapeHtml(doc.backgroundColor||'#315b49')};--warning-template-fg:${escapeHtml(doc.textColor||'#ffffff')}"><span>${escapeHtml(emergencyTypeLabels[template.warningType]||template.warningType.toUpperCase())}</span><strong>${escapeHtml(template.name)}</strong><p>${escapeHtml(doc.title||template.description||'')}</p><small>Priorität ${template.priority}</small><div><button class="button button-secondary" data-use-warning-template="${escapeHtml(template.id)}">Verwenden</button><button class="icon-button" data-edit-warning-template="${escapeHtml(template.id)}" title="Vorlage bearbeiten" aria-label="Vorlage bearbeiten">✎</button><button class="icon-button" data-delete-warning-template="${escapeHtml(template.id)}" title="Vorlage löschen" aria-label="Vorlage löschen">⌫</button></div></article>`;}).join('')||'<p class="property-note">Noch keine Warnvorlagen vorhanden.</p>';grid.querySelectorAll('[data-use-warning-template]').forEach(button=>button.addEventListener('click',()=>applyWarningTemplate(state.warningTemplates.find(item=>item.id===button.dataset.useWarningTemplate))));grid.querySelectorAll('[data-edit-warning-template]').forEach(button=>button.addEventListener('click',()=>openWarningTemplateDialog(state.warningTemplates.find(item=>item.id===button.dataset.editWarningTemplate))));grid.querySelectorAll('[data-delete-warning-template]').forEach(button=>button.addEventListener('click',()=>deleteWarningTemplate(button.dataset.deleteWarningTemplate)));}
function openWarningTemplateDialog(template=null){const doc=template?.document||{};document.querySelector('#warning-template-form').reset();document.querySelector('#warning-template-edit-id').value=template?.id||'';document.querySelector('#warning-template-dialog-title').textContent=template?'Warnvorlage bearbeiten':'Warnvorlage anlegen';document.querySelector('#warning-template-name').value=template?.name||'';document.querySelector('#warning-template-type').value=template?.warningType==='severe_weather'?'weather':template?.warningType||'info';document.querySelector('#warning-template-description').value=template?.description||'';document.querySelector('#warning-template-title').value=doc.title||'';document.querySelector('#warning-template-display-description').value=doc.description||'';document.querySelector('#warning-template-instructions').value=doc.instructions||'';document.querySelector('#warning-template-priority').value=template?.priority||900;document.querySelector('#warning-template-symbol').value=doc.symbol||'';document.querySelector('#warning-template-background').value=doc.backgroundColor||'#9f1d20';document.querySelector('#warning-template-text-color').value=doc.textColor||'#ffffff';document.querySelector('#warning-template-ticker').value=doc.ticker||'';document.querySelector('#warning-template-image').value=doc.image||doc.logo||'';document.querySelector('#warning-template-qr').value=doc.qrCode||'';document.querySelector('#warning-template-audio').value=doc.audio||'';document.querySelector('#archive-warning-template').hidden=!template;warningTemplateDialog.showModal();}
document.querySelector('#archive-warning-template').textContent='Vorlage löschen';
document.querySelector('[data-action="new-warning-template"]').addEventListener('click',()=>openWarningTemplateDialog());
document.querySelector('#warning-template-form').addEventListener('submit',async event=>{event.preventDefault();const id=document.querySelector('#warning-template-edit-id').value,payload={name:document.querySelector('#warning-template-name').value.trim(),warningType:document.querySelector('#warning-template-type').value,description:document.querySelector('#warning-template-description').value.trim(),priority:Number(document.querySelector('#warning-template-priority').value),status:'active',document:{title:document.querySelector('#warning-template-title').value.trim(),description:document.querySelector('#warning-template-display-description').value.trim(),instructions:document.querySelector('#warning-template-instructions').value.trim(),symbol:document.querySelector('#warning-template-symbol').value.trim(),backgroundColor:document.querySelector('#warning-template-background').value,textColor:document.querySelector('#warning-template-text-color').value,ticker:document.querySelector('#warning-template-ticker').value.trim(),image:document.querySelector('#warning-template-image').value.trim(),qrCode:document.querySelector('#warning-template-qr').value.trim(),audio:document.querySelector('#warning-template-audio').value.trim()}};try{await apiRequest(id?`/api/warning-templates/${id}`:'/api/warning-templates',{method:id?'PUT':'POST',body:JSON.stringify(payload)});warningTemplateDialog.close();await loadOperations();showToast(`Warnvorlage „${payload.name}“ wurde gespeichert.`);}catch(error){showToast(error.message);}});
async function deleteWarningTemplate(id){const template=state.warningTemplates.find(item=>item.id===id);if(!template||!confirm(`Warnvorlage „${template.name}“ löschen? Bereits gespeicherte Presets bleiben erhalten.`))return;try{await apiRequest(`/api/warning-templates/${id}`,{method:'DELETE'});if(warningTemplateDialog.open)warningTemplateDialog.close();await loadOperations();showToast(`Warnvorlage „${template.name}“ wurde gelöscht.`);}catch(error){showToast(error.message);}}
document.querySelector('#archive-warning-template').addEventListener('click',()=>deleteWarningTemplate(document.querySelector('#warning-template-edit-id').value));
document.querySelector('#emergency-template').addEventListener('change',event=>applyWarningTemplate(state.warningTemplates.find(item=>item.id===event.target.value)));

let dwdRequestSequence=0,dwdPreviewWarnings=[],dwdPreviewClockOffset=0;
function dwdStatus(message){document.querySelector('#dwd-status').textContent=message;}
function dwdControls(busy=false){busy=busy||dwdCatalogLoading;document.querySelectorAll('.dwd-controls input,.dwd-controls select:not(#dwd-location),.dwd-presentation-controls input,.dwd-presentation-controls select,#dwd-target-options input,#dwd-target-options select,#dwd-target-options button').forEach(input=>{input.disabled=busy;});const selected=Boolean(document.querySelector('#dwd-location').value);for(const action of ['save-dwd-config','preview-dwd','sync-dwd'])document.querySelector(`[data-action="${action}"]`).disabled=busy||!selected||action==='sync-dwd'&&!document.querySelector('#dwd-enabled').checked;document.querySelectorAll('#dwd-warning-list [data-open-dwd-warning]').forEach(button=>{button.disabled=busy||!selected||!document.querySelector('#dwd-enabled').checked;});}
function dwdCurrent(locationId,sequence){return sequence===dwdRequestSequence&&document.querySelector('#dwd-location').value===locationId;}
function dwdDate(value){return new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin'});}
function dwdMatches(warning){const types=document.querySelector('#dwd-event-types').value.split(',').map(value=>value.trim().toLocaleLowerCase('de-DE')).filter(Boolean);return (!warning.endsAt||Date.parse(warning.endsAt)>Date.now()+dwdPreviewClockOffset)&&warning.severity>=Number(document.querySelector('#dwd-min-severity').value||2)&&(!types.length||types.some(type=>String(warning.warningType||'').toLocaleLowerCase('de-DE').includes(type)));}
function renderDwdLocationOptions(){const select=document.querySelector('#dwd-location');if(!select)return;const current=select.value;select.innerHTML=`<option value="">Standort wählen</option>${state.locations.map(location=>`<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)}${location.warningAreaCode?` · ${escapeHtml(location.warningAreaCode)}`:' · Kennung fehlt'}</option>`).join('')}`;if(state.locations.some(location=>location.id===current))select.value=current;document.querySelector('#dwd-target-options').innerHTML=warningTargetMarkup(current?[`location:${current}`]:[]);dwdControls();}
async function loadDwdConfiguration(){const locationId=document.querySelector('#dwd-location').value,sequence=++dwdRequestSequence;dwdPreviewWarnings=[];document.querySelector('#dwd-warning-list').replaceChildren();document.querySelector('#dwd-target-options').innerHTML=warningTargetMarkup(locationId?[`location:${locationId}`]:[]);dwdControls(true);if(!locationId){dwdStatus('Bitte einen Standort mit DWD-WarnCellID wählen.');dwdControls();return false;}dwdStatus('DWD-Einstellungen werden geladen …');try{const result=await apiRequest(`/api/dwd/config/${locationId}`);if(!dwdCurrent(locationId,sequence))return false;const config=result.configuration;document.querySelector('#dwd-min-severity').value=config.minSeverity??2;document.querySelector('#dwd-event-types').value=(config.eventTypes||[]).join(', ');document.querySelector('#dwd-enabled').checked=config.enabled!==false;const presentation={mode:'continuous',durationSeconds:30,intervalMinutes:10,...config.presentation};document.querySelector('#dwd-display-mode').value=presentation.mode;document.querySelector('#dwd-warning-layout').value=presentation.layout||'fullscreen';document.querySelector('#dwd-duration-minutes').value=Math.floor(presentation.durationSeconds/60);document.querySelector('#dwd-duration-seconds').value=presentation.durationSeconds%60;document.querySelector('#dwd-repeat-minutes').value=presentation.intervalMinutes;dwdPresentationFields();document.querySelector('#dwd-auto-publish').checked=config.confirmationRequired===false;document.querySelector('#dwd-target-options').innerHTML=warningTargetMarkup(config.targets||[`location:${locationId}`]);const location=state.locations.find(item=>item.id===locationId);dwdStatus(`Warngebiet ${location?.warningAreaCode||'fehlt'}${config.lastCheckedAt?` · Letzter Abgleich ${dwdDate(config.lastCheckedAt)} MEZ/MESZ`:''}. ${config.enabled===false?'Import deaktiviert. Vorschau bleibt möglich.':'Abrufen zeigt eine Vorschau; Übernehmen speichert passende Warnungen.'}`);return true;}catch(error){if(dwdCurrent(locationId,sequence)){dwdStatus(error.message);showToast(error.message);}return false;}finally{if(dwdCurrent(locationId,sequence))dwdControls();}}
function dwdPresentationFields(){const mode=document.querySelector('#dwd-display-mode').value,minutes=Number(document.querySelector('#dwd-duration-minutes').value),seconds=Number(document.querySelector('#dwd-duration-seconds').value),interval=Number(document.querySelector('#dwd-repeat-minutes').value);document.querySelector('#dwd-duration-field').hidden=mode==='continuous';document.querySelector('#dwd-interval-field').hidden=mode!=='interval';document.querySelector('#dwd-presentation-help').textContent=mode==='continuous'?'Die Warnung bleibt bis zu ihrem amtlichen Ende sichtbar.':mode==='once'?`Je Warnung und Display einmal für ${minutes}:${String(seconds).padStart(2,'0')} Minuten:Sekunden; danach regulärer Inhalt. Die Zuordnung bleibt beim Neustart erhalten.`:`Alle ${interval} Minuten erneut beginnen, jeweils ${minutes}:${String(seconds).padStart(2,'0')} Minuten:Sekunden; dazwischen regulärer Inhalt. Das DWD-Ende begrenzt jede Einblendung.`;}
function dwdPresentationPayload(){const mode=document.querySelector('#dwd-display-mode').value,minutes=Number(document.querySelector('#dwd-duration-minutes').value),seconds=Number(document.querySelector('#dwd-duration-seconds').value);let durationSeconds=minutes*60+seconds,intervalMinutes=Number(document.querySelector('#dwd-repeat-minutes').value);const validDuration=Number.isInteger(minutes)&&minutes>=0&&Number.isInteger(seconds)&&seconds>=0&&seconds<=59&&durationSeconds>=1&&durationSeconds<=86400,validInterval=Number.isInteger(intervalMinutes)&&intervalMinutes>=1&&intervalMinutes<=10080;if(mode==='continuous'){if(!validDuration)durationSeconds=30;if(!validInterval)intervalMinutes=10;}else if(!validDuration||mode==='interval'&&(!validInterval||durationSeconds>intervalMinutes*60))throw new Error('Bitte eine gültige Anzeigedauer in Minuten:Sekunden wählen. Die Dauer darf das Wiederholungsintervall nicht überschreiten.');if(mode==='once'&&!validInterval)intervalMinutes=10;return{mode,durationSeconds,intervalMinutes,layout:document.querySelector('#dwd-warning-layout').value};}
function dwdConfigurationPayload(){const targets=[...document.querySelectorAll('#dwd-target-options input:checked')].map(input=>input.value);if(!targets.length)throw new Error('Bitte einen Standort oder mindestens ein Ziel wählen.');return{presentation:dwdPresentationPayload(),enabled:document.querySelector('#dwd-enabled').checked,confirmationRequired:!document.querySelector('#dwd-auto-publish').checked,minSeverity:Number(document.querySelector('#dwd-min-severity').value),eventTypes:document.querySelector('#dwd-event-types').value.split(',').map(value=>value.trim()).filter(Boolean),targets};}
async function saveDwdConfiguration(locationId=document.querySelector('#dwd-location').value){if(!locationId){showToast('Bitte zuerst einen Standort wählen.');return false;}const payload=dwdConfigurationPayload();if(!payload.targets.length){showToast('Bitte mindestens ein Ziel für DWD-Warnungen wählen.');return false;}await apiRequest(`/api/dwd/config/${locationId}`,{method:'PUT',body:JSON.stringify(payload)});return true;}
function renderDwdWarnings(warnings=[]){const availableLocation=document.querySelector('#dwd-location').value;if(availableLocation)dwdAvailability.set(availableLocation,{data:warnings,loadedAt:Date.now()});dwdPreviewWarnings=warnings;const list=document.querySelector('#dwd-warning-list'),levels={1:'Wetterwarnung',2:'Markante Warnung',3:'Unwetterwarnung',4:'Extremes Unwetter'};list.innerHTML=warnings.length?warnings.map(warning=>{const expired=warning.endsAt&&Date.parse(warning.endsAt)<=Date.now()+dwdPreviewClockOffset,future=warning.startsAt&&Date.parse(warning.startsAt)>Date.now()+dwdPreviewClockOffset,filtered=!warning.id&&!dwdMatches(warning);return `<article><span class="warning-level level-${Number(warning.severity)}">Stufe ${Number(warning.severity)} · ${escapeHtml(levels[warning.severity]||'Sonderstufe')}</span><div><strong>${escapeHtml(warning.title)}</strong><small>${escapeHtml(warning.areaName||'Warngebiet')} · ${warning.startsAt?dwdDate(warning.startsAt):'ab sofort'} bis ${warning.endsAt?dwdDate(warning.endsAt):'auf Weiteres'} MEZ/MESZ${warning.updatedAt?` · aktualisiert ${dwdDate(warning.updatedAt)}`:''}</small>${expired?'<span class="tag">Abgelaufen · wird nicht übernommen</span>':future?'<span class="tag">Angekündigt · Beginn liegt in der Zukunft</span>':''}${filtered&&!expired?'<span class="tag">Nicht passend zu Mindestwarnstufe / Warnarten</span>':''}<p>${escapeHtml(warning.description||'')}</p><em>${escapeHtml(warning.instructions||'')}</em>${warning.status==='active'?'<span class="tag red">Bestätigt / veröffentlicht</span>':warning.status==='ended'?'<span class="tag">Beendet</span>':''}${!expired?`<button class="button emergency-button" type="button" data-open-dwd-warning="${escapeHtml(warning.externalId)}">${warning.status==='active'?'Ausspielung ändern / neu starten':'Ziele wählen und auslösen'}</button>`:''}</article>`;}).join(''):'<p class="property-note">Der DWD meldet für dieses Warngebiet derzeit keine Warnungen.</p>';}
document.querySelector('#dwd-location').addEventListener('change',loadDwdConfiguration);
document.querySelector('#dwd-enabled').addEventListener('change',()=>dwdControls());
for(const id of ['dwd-display-mode','dwd-duration-minutes','dwd-duration-seconds','dwd-repeat-minutes'])document.querySelector('#'+id).addEventListener('input',dwdPresentationFields);
for(const id of ['dwd-min-severity','dwd-event-types'])document.querySelector('#'+id).addEventListener(id==='dwd-event-types'?'input':'change',()=>{if(dwdPreviewWarnings.length)renderDwdWarnings(dwdPreviewWarnings);});
document.querySelector('[data-action="save-dwd-config"]').addEventListener('click',async()=>{const locationId=document.querySelector('#dwd-location').value,sequence=++dwdRequestSequence;dwdControls(true);try{if(await saveDwdConfiguration(locationId)&&dwdCurrent(locationId,sequence)){dwdStatus('DWD-Einstellungen gespeichert.');showToast('DWD-Einstellungen wurden gespeichert.');}}catch(error){if(dwdCurrent(locationId,sequence)){dwdStatus(error.message);showToast(error.message);}}finally{if(dwdCurrent(locationId,sequence))dwdControls();}});
document.querySelector('[data-action="preview-dwd"]').addEventListener('click',async()=>{const locationId=document.querySelector('#dwd-location').value;if(!locationId)return showToast('Bitte zuerst einen Standort wählen.');const sequence=++dwdRequestSequence;dwdControls(true);dwdStatus('Gemeindegenauer DWD-Abruf läuft …');try{const result=await apiRequest(`/api/dwd/warnings/${locationId}`);if(!dwdCurrent(locationId,sequence))return;if(!Array.isArray(result.data))throw new Error('Ungültige DWD-Antwort. Die bisherige Vorschau bleibt erhalten.');if(Number.isFinite(Date.parse(result.updatedAt||'')))dwdPreviewClockOffset=Date.parse(result.updatedAt)-Date.now();renderDwdWarnings(result.data);dwdStatus(`${result.data.length} DWD-Warnungen abgerufen · ${result.data.filter(dwdMatches).length} passen zu den aktuellen Filtern. Vorschau ohne Veröffentlichung.`);}catch(error){if(dwdCurrent(locationId,sequence)){dwdStatus(`Abruf fehlgeschlagen: ${error.message} Eine vorhandene Vorschau ist unverändert, aber nicht aktualisiert.`);showToast(error.message);}}finally{if(dwdCurrent(locationId,sequence))dwdControls();}});
document.querySelector('[data-action="sync-dwd"]').addEventListener('click',async()=>{const locationId=document.querySelector('#dwd-location').value;if(!locationId)return showToast('Bitte zuerst einen Standort wählen.');const sequence=++dwdRequestSequence;dwdControls(true);try{if(!await saveDwdConfiguration(locationId)||!dwdCurrent(locationId,sequence))return;const result=await apiRequest(`/api/dwd/sync/${locationId}`,{method:'POST',body:'{}'});if(!dwdCurrent(locationId,sequence))return;await loadOperations(true);if(!dwdCurrent(locationId,sequence))return;if(!await loadDwdConfiguration())return;renderDwdWarnings(result.data||[]);dwdStatus(`${result.fetched??0} DWD-Warnungen abgerufen · ${result.data?.length||0} übernommen · ${result.ended||0} abgelaufene / zurückgenommene Meldungen beendet. ${result.autoPublished?'Neue passende Warnungen wurden freigegeben.':'Neue passende Warnungen warten auf Bestätigung.'}`);}catch(error){if(dwdCurrent(locationId,sequence)){dwdStatus(`Übernahme fehlgeschlagen: ${error.message}`);showToast(error.message);}}finally{if(dwdCurrent(locationId,sequence))dwdControls();}});

function formatLastSeen(dateString) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(dateString).getTime()) / 1000));
  if (seconds < 60) return `vor ${seconds} Sek.`;
  if (seconds < 3600) return `vor ${Math.round(seconds / 60)} Min.`;
  return `vor ${Math.round(seconds / 3600)} Std.`;
}

function renderEmergencyControls() {
  const targets = document.querySelector('#emergency-target-options');
  if (!targets) return;
  const activeAlert=state.activeWarning||state.activeEmergency,selected=activeAlert?.targets||[];
  targets.innerHTML=warningTargetMarkup(selected);
  const active=Boolean(state.activeWarning||state.activeEmergency?.active);
  document.querySelector('#emergency-state').textContent = active ? 'AKTIV' : 'Bereit';
  document.querySelector('#emergency-state').classList.toggle('is-active', active);
  document.querySelector('[data-action="cancel-emergency"]').disabled = !active;
}

let operationsLiveBusy=false,operationsLiveLastAttempt=0,operationsLiveData=null,operationsLiveClockOffset=0;
const warningLayoutLabels={fullscreen:'Vollbild','bottom-left':'Pop-up unten links','bottom-right':'Pop-up unten rechts','lower-band':'Bauchbinde unten',content:'Inhaltszuweisung'};
function operationsLiveDate(value,timezone){try{return new Date(value).toLocaleString('de-DE',{timeZone:timezone||'Europe/Berlin',dateStyle:'short',timeStyle:'medium'});}catch{return new Date(value).toISOString();}}
function operationsLiveDuration(ms){const seconds=Math.max(0,Math.ceil(ms/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60;return hours?`${hours}:${String(minutes).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:`${minutes}:${String(seconds%60).padStart(2,'0')}`;}
function tickOperationsLive(){
  if(state.view!=='operations'||document.hidden||!state.currentUser)return;
  const now=Date.now()+operationsLiveClockOffset;
  document.querySelectorAll('[data-operations-live-until]').forEach(node=>{node.textContent=operationsLiveDuration(Number(node.dataset.operationsLiveUntil)-now);});
  const boundaries=(operationsLiveData?.rows||[]).flatMap(row=>[row.nextStartAtMs,row.status==='active'?row.endsAtMs:null,row.totalEndsAtMs]).filter(value=>Number.isFinite(value)&&value>Number(operationsLiveData?.serverTimeMs));
  if((Date.now()-operationsLiveLastAttempt>15000||boundaries.some(value=>value<=now)&&Date.now()-operationsLiveLastAttempt>5000)&&licenseAllows('operations')&&licenseAllows('displays'))void loadOperationsLive();
}
function renderOperationsLive(){
  const list=document.querySelector('#operations-live-list');if(!list||!operationsLiveData)return;
  const query=document.querySelector('#operations-live-search').value.trim().toLocaleLowerCase('de'),showDone=document.querySelector('#operations-live-completed').checked;
  const labels={active:'Zur Ausspielung aktiv',paused:'Wiederholungspause',waiting:'Wartet auf Player-Abruf',suppressed:'Durch andere Ausspielung überlagert',finished:'Ausspielung abgeschlossen'};
  const rows=operationsLiveData.rows.filter(row=>(showDone||row.status!=='finished')&&(!query||`${row.displayName} ${row.title} ${(row.titles||[]).join(' ')}`.toLocaleLowerCase('de').includes(query)));
  list.innerHTML=rows.map(row=>{
    const countdown=(at,label)=>Number.isFinite(at)?`${label} <strong data-operations-live-until="${Number(at)}"></strong>`:'';
    const timing=row.status==='active'?countdown(row.endsAtMs,'Noch')||(row.kind==='warning'?'Bis Rücknahme oder amtlichem Ende':'Bis nächste Zuweisung oder manuelles Beenden'):row.status==='paused'?countdown(row.nextStartAtMs,'Nächste Einblendung in'):labels[row.status]||'';
    return `<article class="operations-live-card is-${escapeHtml(row.status)}"><div><strong>${escapeHtml(row.displayName)}</strong><small>${row.online?'● Player online':'○ Player offline / nicht bestätigt'} · ${{warning:'Warnmeldung',preset:'Preset',assignment:'Zuweisung'}[row.kind]||'Ausspielung'}</small><h3>${escapeHtml(row.title)}</h3>${row.titles?.length?`<details><summary>${row.titles.length} Warnmeldungen ansehen</summary><ul>${row.titles.map(title=>`<li>${escapeHtml(title)}</li>`).join('')}</ul></details>`:''}<p>${escapeHtml(warningLayoutLabels[row.layout]||'Vollbild')} · ${escapeHtml(labels[row.status]||'')}</p></div><div class="operations-live-timing"><p>${timing}</p>${Number.isFinite(row.maxPresentations)?`<small>${Number(row.shownCount)} / ${Number(row.maxPresentations)} Einblendungen</small>`:''}${row.totalEndsAtMs&&row.status!=='finished'?`<small>Gesamtende: ${escapeHtml(operationsLiveDate(row.totalEndsAtMs,row.timezone))}</small>`:''}</div></article>`;
  }).join('')||'<p class="property-note">Keine passenden laufenden Ausspielungen.</p>';
  document.querySelector('#operations-live-status').textContent=`Stand: ${new Date(operationsLiveData.serverTimeMs).toLocaleTimeString('de-DE')}${operationsLiveData.truncated?' · Anzeige auf 1000 Einträge begrenzt.':''}`;
  tickOperationsLive();
}
async function loadOperationsLive(){
  if(operationsLiveBusy||!state.currentUser||state.view!=='operations'||document.hidden||!licenseAllows('operations')||!licenseAllows('displays'))return;
  operationsLiveBusy=true;operationsLiveLastAttempt=Date.now();
  try{const data=await apiRequest('/api/operations/live');if(!Array.isArray(data.rows)||!Number.isFinite(data.serverTimeMs))throw new Error('Ungültiger Ausspielstatus.');operationsLiveData=data;operationsLiveClockOffset=data.serverTimeMs-Date.now();renderOperationsLive();}
  catch(error){document.querySelector('#operations-live-status').textContent='Status konnte nicht aktualisiert werden: '+error.message;}
  finally{operationsLiveBusy=false;}
}
document.querySelector('#operations-live-refresh').addEventListener('click',()=>loadOperationsLive());
document.querySelector('#operations-live-search').addEventListener('input',renderOperationsLive);
document.querySelector('#operations-live-completed').addEventListener('change',renderOperationsLive);
setInterval(tickOperationsLive,1000);

function renderOperations(updateControls=true) {
  const table = document.querySelector('#device-monitor-table');
  if (!table) return;
  const statuses = state.displays.map(display => ({ display, status: {lastSeen:display.lastSeenAt||display.updatedAt,channel:display.channel,currentContent:display.channel,cached:display.cached,online:display.online,version:display.playerVersion||'Player noch nicht verbunden'} }));
  let onlineCount = 0;
  let warningCount = 0;
  table.innerHTML = `<div class="device-row device-head"><span>Player</span><span>Zustand</span><span>Aktueller Inhalt</span><span>Offline-Cache</span><span>Aktionen</span></div>${statuses.map(({ display, status }) => {
    const level = operationsConnectionLevel(display);
    if (level === 'online') onlineCount += 1; else warningCount += 1;
    return `<div class="device-row"><span><strong>${escapeHtml(display.name)}</strong><small>${escapeHtml(status.version || 'Player 1.0')} · ${display.orientation === 'portrait' ? 'Hochformat' : 'Querformat'}</small></span><span><b class="player-state ${level}">${level === 'online' ? '● Online' : level === 'warning' ? '● Verzögert' : '● Offline'}</b><small>${formatLastSeen(status.lastSeen)}</small></span><span><strong>${escapeHtml(status.currentContent || display.channel)}</strong><small>${escapeHtml(status.channel || display.channel)}</small></span><span><b class="cache-state ${status.cached ? 'ready' : ''}">${status.cached ? '✓ Bereit' : 'Nicht vollständig'}</b><small>lokal gespeichert</small></span><span class="device-actions"><button type="button" data-command-display="${escapeHtml(display.id)}" data-command="sync" title="Jetzt synchronisieren">↻</button><button type="button" data-command-display="${escapeHtml(display.id)}" data-command="reload" title="Player neu laden">⟳</button><a href="${escapeHtml(playerUrl(display))}" target="_blank" title="Player öffnen">↗</a></span></div>`;
  }).join('')}`;
  document.querySelector('#ops-online-count').textContent = onlineCount;
  document.querySelector('#ops-warning-count').textContent = warningCount;
  document.querySelector('#ops-cached-count').textContent = statuses.filter(item => item.status.cached).length;
  document.querySelector('#ops-display-count').textContent = statuses.length;
  table.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', async () => {
    try{await apiRequest(`/api/operations/displays/${button.dataset.commandDisplay}/commands`,{method:'POST',body:JSON.stringify({command:button.dataset.command})});showToast(button.dataset.command === 'reload' ? 'Neustart-Befehl wurde an den Player gesendet.' : 'Synchronisierung wurde angefordert.');}catch(error){showToast(error.message);}
  }));
  if(updateControls)renderEmergencyControls();
}

function updateEmergencyPreview(){
  document.querySelector('#emergency-preview small').textContent = emergencyTypeLabels[document.querySelector('#emergency-type').value];
  document.querySelector('#emergency-preview strong').textContent = document.querySelector('#emergency-title').value;
  document.querySelector('#emergency-preview p').textContent = document.querySelector('#emergency-message').value;
  document.querySelector('#emergency-preview').style.background=document.querySelector('#emergency-background').value;
  document.querySelector('#emergency-preview').style.color=document.querySelector('#emergency-text-color').value;
  const template=state.warningTemplates.find(item=>item.id===document.querySelector('#emergency-template').value),tickerValue=String(template?.document?.ticker||'').trim(),ticker=document.querySelector('#emergency-preview-ticker'),tickerText=document.querySelector('#emergency-preview-ticker-text');
  tickerText.textContent=tickerValue;
  ticker.hidden=!tickerValue;
}
['emergency-type','emergency-title','emergency-message','emergency-background','emergency-text-color'].forEach(id=>document.querySelector(`#${id}`).addEventListener('input',updateEmergencyPreview));

document.querySelector('[data-action="activate-emergency"]').addEventListener('click', async () => {
  const targets = [...document.querySelectorAll('#emergency-target-options input:checked')].map(input => input.value);
  if (!targets.length) { showToast('Bitte mindestens einen Zielbereich auswählen.'); return; }
  if (!window.confirm('Warnhinweis jetzt auf den ausgewählten Displays veröffentlichen?')) return;
  const duration=Number(document.querySelector('#emergency-duration').value),template=state.warningTemplates.find(item=>item.id===document.querySelector('#emergency-template').value),startsAt=new Date().toISOString(),endsAt=duration?new Date(Date.now()+duration*60000).toISOString():undefined,payload={source:'manual',warningType:document.querySelector('#emergency-type').value,severity:Number(document.querySelector('#emergency-severity').value),title:document.querySelector('#emergency-title').value.trim(),description:document.querySelector('#emergency-description').value.trim(),instructions:document.querySelector('#emergency-message').value.trim(),startsAt,endsAt,priority:Number(document.querySelector('#emergency-priority').value),targets,document:{...(template?.document||{}),backgroundColor:document.querySelector('#emergency-background').value,textColor:document.querySelector('#emergency-text-color').value},returnBehavior:document.querySelector('#emergency-return').value};
  try{const result=await apiRequest('/api/warnings',{method:'POST',body:JSON.stringify(payload)});await apiRequest(`/api/warnings/${result.warning.id}/publish`,{method:'POST',body:'{}'});await loadOperations();showToast('Warnhinweis ist aktiv und übersteuert die gewählten Displays.');}catch(error){showToast(error.message);}
});

document.querySelector('[data-action="cancel-emergency"]').addEventListener('click', async () => {
  try{if(state.activeWarning)await apiRequest(`/api/warnings/${state.activeWarning.id}/end`,{method:'POST',body:'{}'});else await apiRequest('/api/operations/emergency',{method:'DELETE'});await loadOperations();showToast('Warnhinweis wurde beendet. Die reguläre Planung läuft weiter.');}catch(error){showToast(error.message);}
});
document.querySelector('[data-action="save-warning-as-preset"]').addEventListener('click',()=>{openPresetDialog();document.querySelector('#preset-name').value=document.querySelector('#emergency-title').value||'Warnhinweis';document.querySelector('#preset-type').value='emergency';syncPresetTypeFields();document.querySelector('#preset-template').value=document.querySelector('#emergency-template').value;document.querySelector('#preset-alert-type').value=document.querySelector('#emergency-type').value;document.querySelector('#preset-severity').value=document.querySelector('#emergency-severity').value;document.querySelector('#preset-alert-title').value=document.querySelector('#emergency-title').value;document.querySelector('#preset-alert-description').value=document.querySelector('#emergency-description').value;document.querySelector('#preset-alert-message').value=document.querySelector('#emergency-message').value;document.querySelector('#preset-priority').value=document.querySelector('#emergency-priority').value;document.querySelector('#preset-duration').value=document.querySelector('#emergency-duration').value;const selected=new Set([...document.querySelectorAll('#emergency-target-options input:checked')].map(input=>input.value));document.querySelectorAll('#preset-target-options input').forEach(input=>{input.checked=selected.has(input.value);});});

document.querySelector('[data-action="refresh-operations"]').addEventListener('click', async () => { await loadOperations(); showToast('Player-Status wurde aktualisiert.'); });

renderSource();
renderSlideLibrary();
renderPlaylist();
renderDisplays();
renderGroupManager();
renderSchedule();
renderOperations();
setInterval(() => { if (state.view === 'operations' && !document.hidden && !document.querySelector('dialog[open]')&&!operationsStatusRequests) void refreshOperationsStatus(); }, 15000);
setInterval(() => { if (state.view === 'displays' && !document.hidden && !document.querySelector('dialog[open]')) loadDisplays(); }, 30000);
setInterval(() => {
  if (!slideDialog.open) return;
  const textEvent=editorSelectedEvent();document.querySelectorAll('.canvas-element.type-text').forEach(node=>{const element=state.editorElements.find(item=>item.id===node.dataset.editorElement);if(element)node.querySelector('.canvas-text-content')?.classList.toggle('is-condition-inactive',!eventTextVisible(element,textEvent));});
  const overlayTime=overlayClockTime();document.querySelectorAll('#slide-editor-canvas .slide-clock,#slide-editor-canvas .wayfinding-clock').forEach(clock=>{if(clock.textContent!==overlayTime)clock.textContent=overlayTime;});
  if(state.editorEventSelection?.mode!=='linked'){const eventId=editorSelectedEvent()?.id||'';if(state.editorResolvedEventId!==eventId){state.editorResolvedEventId=eventId;syncEditorEventSource();renderEditorCanvas();}}
  document.querySelectorAll('.canvas-element.type-countdown').forEach(node => {
    const element = state.editorElements.find(item => item.id === node.dataset.editorElement);
    const countdown = node.querySelector('.canvas-countdown');
    if (element && countdown) {const snapshot=JSON.parse(decodeURIComponent(countdown.dataset.editorCountdown));updateCountdownNode(countdown,resolveEventCountdown(snapshot,editorSelectedEvent()));}
  });
  document.querySelectorAll('.canvas-ticker [data-ticker-countdown]').forEach(node => {
    try {
      const item = JSON.parse(decodeURIComponent(node.dataset.tickerCountdown || ''));
      updateCountdownNode(node,item);
    } catch {}
  });
  document.querySelectorAll('[data-editor-wayfinding-countdown]').forEach(node => {
    try {
      const cell = JSON.parse(decodeURIComponent(node.dataset.editorWayfindingCountdown || ''));
      updateCountdownNode(node,wayfindingCountdown(cell,editorSelectedEvent()));
    } catch {}
  });
}, 1000);

initializeAuthentication();
const licenseModuleLabels={dashboard:'Übersicht',events:'Veranstaltungen',channels:'Slides und Kanäle',menus:'Speisekarten',advertising:'Werbung',media:'Mediendatenbank',displays:'Displays',schedule:'Zeitplanung',operations:'Presets und Warnhinweise',integrations:'Schnittstellen',easyjob:'Easyjob',crewbrain:'CrewBrain',parkpay:'ParkPay',api:'Externe API',updates:'Updates'};
let licenseRegistry=null,editingLicense=null;
const licenseTime=value=>value?new Date(value).toLocaleString('de-DE'):'Noch kein Abgleich';
function renderLicenseGrants(modules){const effective=modules.filter(module=>!['crewbrain','easyjob'].includes(module)||modules.includes('integrations'));document.querySelector('#license-grants').textContent='Freigegeben: '+(effective.map(key=>licenseModuleLabels[key]||key).join(', ')||'Keine Module');}
function renderLicenseEditor(license=null){editingLicense=license;const form=document.querySelector('#license-create-form');form.reset();form.elements.label.value=license?.label||'';form.elements.seats.value=license?.seats||1;form.elements.revoked.checked=!!license?.revoked;document.querySelector('#license-edit-heading').textContent=license?'Lizenz bearbeiten':'Lizenz erstellen';document.querySelector('#license-module-options').innerHTML=Object.entries(licenseModuleLabels).map(([key,label])=>`<label class="toggle-label"><input type="checkbox" name="module" value="${key}" ${!license||license.modules.includes(key)?'checked':''}>${escapeHtml(label)}</label>`).join('');}
async function loadLicensing(){
 try{const result=await apiRequest('/api/settings/licensing');document.querySelector('#license-status').textContent=result.mode==='master'?'Dieser Standalone-Server ist die zentrale Lizenzverwaltung.':result.mode==='staged'?'Übergangsbetrieb: Lizenzpflicht ist noch nicht serverseitig eingerichtet. Bestehende Funktionen bleiben verfügbar.':`${result.hasLicenseKey?'Lizenz hinterlegt':'Keine Lizenz aktiviert'} · Letzter Erfolg: ${licenseTime(result.lastSuccess)}`;
  document.querySelector('#license-authority').textContent=result.serverUrl?`Lizenzserver: ${result.serverUrl} · Schlüssel-Fingerabdruck: ${result.fingerprint||'Konfiguration ungültig'}`:'Für verwaltete Installationen KIOSKY_LICENSE_SERVER_URL und KIOSKY_LICENSE_PUBLIC_KEY serverseitig hinterlegen. Diese Vertrauensbasis kann hier nicht geändert werden.';
  document.querySelector('#license-client-form').inert=!result.configured||result.mode==='master';document.querySelector('#license-client-form [name=name]').value=result.name;renderLicenseGrants(result.modules);
  const masterSetup=document.querySelector('#license-master-setup');if(masterSetup)masterSetup.hidden=!result.masterAvailable||result.mode==='master'||cmsManagedServices;document.querySelector('#license-master').hidden=result.mode!=='master';
  showAuthMessage('license-message',result.error||'Lizenzstatus geladen.',!result.error);
  if(result.mode==='master')await loadLicenseRegistry();
 }catch(error){showAuthMessage('license-message',error.message);}
}
async function loadLicenseRegistry(){
 licenseRegistry=await apiRequest('/api/settings/licensing/master');document.querySelector('#license-public-key').value=licenseRegistry.publicKey;
 document.querySelector('#license-registry').innerHTML=licenseRegistry.licenses.map(license=>`<details class="license-record"><summary>${escapeHtml(license.label)} · ${license.revoked?'Gesperrt':'Aktiv'} · ${license.instances.filter(i=>!i.revoked).length}/${license.seats} Installationen</summary><p>${license.modules.map(key=>escapeHtml(licenseModuleLabels[key]||key)).join(', ')||'Keine Module'}</p><p>Schlüsselkennung: ${escapeHtml(license.prefix)}…</p><button type="button" class="button button-secondary" data-license-edit="${escapeHtml(license.id)}">Lizenz bearbeiten</button><div class="license-instance-list">${license.instances.map(instance=>`<article><strong>${escapeHtml(instance.name)}</strong><p>${escapeHtml(instance.url)}</p><p>${escapeHtml(instance.platform)} · Kiosky ${escapeHtml(instance.version)} · ${instance.revoked?'Gesperrt':'Aktiv'}</p><p>Letzter Abgleich: ${escapeHtml(licenseTime(instance.lastSeen))}</p><small>Instanz-ID: ${escapeHtml(instance.id)}</small><button type="button" class="button button-secondary" data-license-instance="${escapeHtml(instance.id)}" data-license-id="${escapeHtml(license.id)}" data-revoked="${!instance.revoked}">${instance.revoked?'Instanz freigeben':'Instanz sperren'}</button></article>`).join('')||'<p>Noch keine Installation registriert.</p>'}</div></details>`).join('')||'<p>Noch keine Lizenzen angelegt.</p>';
 if(!editingLicense)renderLicenseEditor();
}
document.querySelector('#license-client-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,button=event.submitter;button.disabled=true;try{const input={name:form.elements.name.value,...(form.elements.licenseKey.value?{licenseKey:form.elements.licenseKey.value}:{})};const result=await apiRequest('/api/settings/licensing/sync',{method:'POST',body:JSON.stringify(input)});await loadFeatureSettings();await loadLicensing();showAuthMessage('license-message',result.error||'Signierte Lizenzfreigabe gespeichert.',!result.error);}catch(error){showAuthMessage('license-message',error.message);}finally{form.elements.licenseKey.value='';button.disabled=false;}});
document.querySelector('#license-master-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,button=event.submitter;button.disabled=true;try{await apiRequest('/api/settings/licensing/master/activate',{method:'POST',body:JSON.stringify({masterKey:form.elements.masterKey.value})});await loadFeatureSettings();await loadLicensing();showAuthMessage('license-message','Zentrale Lizenzverwaltung aktiviert.',true);}catch(error){showAuthMessage('license-message',error.message);}finally{form.elements.masterKey.value='';button.disabled=false;}});
document.querySelector('#license-create-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,button=event.submitter;button.disabled=true;try{const modules=[...form.querySelectorAll('[name=module]:checked')].map(input=>input.value),input={label:form.elements.label.value,seats:Number(form.elements.seats.value),modules,revoked:form.elements.revoked.checked,...(editingLicense?{revision:editingLicense.revision}:{})};const result=await apiRequest('/api/settings/licensing/master/licenses'+(editingLicense?'/'+encodeURIComponent(editingLicense.id):''),{method:editingLicense?'PUT':'POST',body:JSON.stringify(input)});editingLicense=null;await loadLicenseRegistry();renderLicenseEditor();if(result.licenseKey){document.querySelector('#license-new-key').hidden=false;document.querySelector('#license-new-key-value').value=result.licenseKey;}showAuthMessage('license-message',result.licenseKey?'Lizenz erstellt. Den einmalig angezeigten Schlüssel jetzt kopieren.':'Lizenz aktualisiert. Instanzen übernehmen die Änderung beim nächsten erfolgreichen Abgleich.',true);}catch(error){showAuthMessage('license-message',error.message);}finally{button.disabled=false;}});
document.querySelector('#license-new').addEventListener('click',()=>{renderLicenseEditor();document.querySelector('#license-new-key-value').value='';document.querySelector('#license-new-key').hidden=true;});
document.querySelector('#license-registry').addEventListener('click',async event=>{const edit=event.target.closest('[data-license-edit]');if(edit){const license=licenseRegistry.licenses.find(item=>item.id===edit.dataset.licenseEdit);renderLicenseEditor(license);document.querySelector('#license-create-form').scrollIntoView({behavior:'smooth',block:'start'});return;}const button=event.target.closest('[data-license-instance]');if(!button)return;if(button.dataset.revoked==='true'&&!confirm('Diese Instanz sperren? Nach dem nächsten erfolgreichen Lizenzabgleich wird auch ihre Ausspielung gesperrt.'))return;button.disabled=true;try{await apiRequest('/api/settings/licensing/master/instance',{method:'PUT',body:JSON.stringify({licenseId:button.dataset.licenseId,instanceId:button.dataset.licenseInstance,revoked:button.dataset.revoked==='true'})});await loadLicenseRegistry();showAuthMessage('license-message','Instanzfreigabe aktualisiert.',true);}catch(error){showAuthMessage('license-message',error.message);}finally{button.disabled=false;}});

let contentAccessData={users:[],channels:[]};
function renderContentAccessChannels(){
  const user=contentAccessData.users.find(item=>item.id===document.querySelector('#content-access-user').value);
  document.querySelector('#content-access-channels>div').innerHTML=contentAccessData.channels.map(channel=>`<label class="toggle-label"><input type="checkbox" value="${escapeHtml(channel.id)}" ${(user?.channelIds||[]).includes(channel.id)?'checked':''}><span>${escapeHtml(channel.name)}</span></label>`).join('')||'<p>Keine manuell verwalteten Kanäle vorhanden.</p>';
  document.querySelector('#content-access-form button[type="submit"]').disabled=!user;
}
document.querySelector('#content-access-button').addEventListener('click',async()=>{
  try{contentAccessData=await apiRequest('/api/content-access');document.querySelector('#content-access-user').innerHTML=contentAccessData.users.map(user=>`<option value="${escapeHtml(user.id)}">${escapeHtml(user.displayName)}</option>`).join('')||'<option value="">Keine Mediengestalter vorhanden</option>';renderContentAccessChannels();document.querySelector('#content-access-message').textContent='';document.querySelector('#content-access-dialog').showModal();}catch(error){showToast(error.message);}
});
document.querySelector('#content-access-user').addEventListener('change',renderContentAccessChannels);
document.querySelectorAll('[data-content-access-close]').forEach(button=>button.addEventListener('click',()=>document.querySelector('#content-access-dialog').close()));
document.querySelector('#content-access-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;
  try{const id=document.querySelector('#content-access-user').value,channelIds=[...document.querySelectorAll('#content-access-channels input:checked')].map(input=>input.value);await apiRequest(`/api/content-access/users/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify({channelIds})});const user=contentAccessData.users.find(user=>user.id===id);if(user)user.channelIds=channelIds;document.querySelector('#content-access-dialog').close();showToast('Kanalfreigaben gespeichert.');}catch(error){document.querySelector('#content-access-message').textContent=error.message;}finally{button.disabled=false;}
});

// Shared operational tools. The dialog owns its requests and never controls a real player.
const qualityDialog=document.querySelector('#quality-dialog');
let qualityGeneration=0,qualityHistoryId='',qualityHistoryRows=[],qualityCurrentToken='',qualityReportRows=[],qualityDisplays=[],publicationDecision=null;
const qualityFieldLabels={name:'Name',title:'Titel',subtitle:'Untertitel',document_json:'Inhalt / Layout',document:'Inhalt / Layout',_items:'Abfolge',items:'Abfolge',_locationIds:'Standorte',locationIds:'Standorte',status:'Status',starts_at:'Beginn',startsAt:'Beginn',ends_at:'Ende',endsAt:'Ende',deleted_at:'Archivierung',deletedAt:'Archivierung',target_id:'Ziel',targetId:'Ziel',target_type:'Zieltyp',targetType:'Zieltyp',content_id:'Inhalt',contentId:'Inhalt',slide_id:'Slide',slideId:'Slide',channel_id:'Kanal',channelId:'Kanal',tags_json:'Tags',tags:'Tags',ticket_links_json:'Ticketanbieter',ticketLinks:'Ticketanbieter',ticket_url:'Ticket-Link',ticketUrl:'Ticket-Link',event_start:'Veranstaltungsbeginn',eventStart:'Veranstaltungsbeginn',event_end:'Veranstaltungsende',eventEnd:'Veranstaltungsende'};
Object.assign(qualityFieldLabels,{description:'Beschreibung',orientation:'Ausrichtung',_orientation:'Ausrichtung',repeat_enabled:'Wiederholung',repeatEnabled:'Wiederholung',default_transition:'Überblendung',defaultTransition:'Überblendung',priority:'Priorität',stack_order:'Reihenfolge',stackOrder:'Reihenfolge',recurrence:'Wiederholungsregel',active:'Aktiv',image_url:'Veranstaltungsbild',imageUrl:'Veranstaltungsbild',image_edit_json:'Bildausschnitt',imageEdit:'Bildausschnitt',date:'Datum',admission_start:'Einlass',admissionStart:'Einlass',event_id:'Veranstaltungsbezug',eventId:'Veranstaltungsbezug',startsAt:'Sichtbar ab',endsAt:'Sichtbar bis'});
function qualityMessage(message){document.querySelector('#quality-status').textContent=message;}
function qualityTime(value){return value?presetTriggerTime(value,'Europe/Berlin'):'–';}
function qualityBegin(section,title){qualityGeneration++;qualityDialog.dataset.licenseModules=section==='simulation'?'displays schedule':section==='report'?'advertising':section==='history'?({slide:'channels',channel:'channels',event:'events',schedule:'schedule'}[document.querySelector('#quality-history-type').value]||'channels'):'channels';for(const name of ['history','simulation','report','publication'])document.querySelector('#quality-'+name).hidden=name!==section;document.querySelector('#quality-title').textContent=title;qualityMessage('');if(!qualityDialog.open)qualityDialog.showModal();return qualityGeneration;}
function qualityClose(){qualityDialog.close();}
qualityDialog.addEventListener('close',()=>{qualityGeneration++;releasePlaybackMedia(document.querySelector('#quality-preview-slide'));document.querySelector('#quality-preview-slide').replaceChildren();if(publicationDecision){const resolve=publicationDecision;publicationDecision=null;resolve(false);}});
document.querySelectorAll('[data-quality-close]').forEach(button=>button.addEventListener('click',qualityClose));
function qualityPermission(tool){return state.currentUser?.qualityPermissions?.[tool]!==false;}
function qualityAllowed(type){if(!qualityPermission('history:'+type))return false;return type==='slide'||type==='channel'?licenseAllows('channels')&&moduleEnabled('channels'):type==='event'?licenseAllows('events')&&moduleEnabled('events'):licenseAllows('schedule')&&moduleEnabled('schedule');}
async function openQualityHistory(type,id=''){
 if(state.currentUser?.role==='viewer'||!qualityAllowed(type))return;
 try{if(slideDialog.open&&state.slideDirty)await flushSlideAutosave();if(state.channelDirty)await flushChannelAutosave();}catch{return;}
 const select=document.querySelector('#quality-history-type');for(const option of select.options)option.hidden=!qualityAllowed(option.value)||state.currentUser?.role==='designer'&&!['slide','event'].includes(option.value);
 select.value=type;qualityHistoryId=id;document.querySelector('#quality-history-search').value='';qualityBegin('history','Änderungsverlauf');await loadQualityHistory();
}
async function loadQualityHistory(){
 const generation=qualityGeneration,type=document.querySelector('#quality-history-type').value;qualityMessage('Verlauf wird geladen …');
 try{const result=await apiRequest('/api/history/'+type+(qualityHistoryId?'/'+encodeURIComponent(qualityHistoryId):''));if(generation!==qualityGeneration||!qualityDialog.open)return;qualityHistoryRows=result.data||[];qualityCurrentToken=result.currentToken||'';qualityMessage('');renderQualityHistory();}catch(error){if(generation===qualityGeneration)qualityMessage(error.message);}
}
function renderQualityHistory(){
 const query=document.querySelector('#quality-history-search').value.trim().toLocaleLowerCase('de-DE');
 const rows=qualityHistoryRows.filter(row=>[row.title,row.actorName,row.actorId,qualityTime(row.createdAt)].join(' ').toLocaleLowerCase('de-DE').includes(query));
 document.querySelector('#quality-history-list').innerHTML=rows.map(row=>`<article class="quality-record"><div><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(qualityTime(row.createdAt))} · ${escapeHtml(row.actorName||row.actorId)} · ${row.action==='deleted'?'Entfernt':row.action==='baseline'?'Vorheriger Stand':'Gespeichert'}</small><p>Geändert: ${escapeHtml([...new Set((row.fields||[]).filter(k=>!['id','owner_id','ownerId'].includes(k)).map(k=>qualityFieldLabels[k]||'Weitere Inhaltsangaben'))].join(', ')||'Ausgangsstand')}</p></div><div class="quality-record-actions">${qualityHistoryId?`<button type="button" class="button button-secondary" data-quality-restore="${escapeHtml(row.id)}" ${row.restorable?'':'disabled'}>Diesen Stand wiederherstellen</button>`:`<button type="button" class="button button-secondary" data-quality-history-id="${escapeHtml(row.entityId)}">Stände ansehen</button>`}</div></article>`).join('')||'<p>Noch keine passenden Stände vorhanden. Der Verlauf beginnt mit Änderungen nach diesem Update.</p>';
}
document.querySelector('#quality-history-type').addEventListener('change',()=>{qualityHistoryId='';loadQualityHistory();});
document.querySelector('#quality-history-search').addEventListener('input',renderQualityHistory);
document.querySelector('#quality-history-all').addEventListener('click',()=>{qualityHistoryId='';loadQualityHistory();});
document.querySelector('#quality-history-reload').addEventListener('click',loadQualityHistory);
document.querySelector('#quality-history-list').addEventListener('click',async event=>{
 const select=event.target.closest('[data-quality-history-id]');if(select){qualityHistoryId=select.dataset.qualityHistoryId;document.querySelector('#quality-history-search').value='';await loadQualityHistory();return;}
 const button=event.target.closest('[data-quality-restore]');if(!button)return;const row=qualityHistoryRows.find(row=>row.id===button.dataset.qualityRestore);if(!row||!window.confirm(`Stand von ${qualityTime(row.createdAt)} wiederherstellen? Der aktuelle gespeicherte Inhalt wird ersetzt und als eigener Stand im Verlauf erhalten. Fehlende Verknüpfungen werden nicht automatisch neu angelegt.`))return;
 button.disabled=true;const type=document.querySelector('#quality-history-type').value;
 try{await apiRequest(`/api/history/${type}/${encodeURIComponent(qualityHistoryId)}/${encodeURIComponent(row.id)}/restore`,{method:'POST',body:JSON.stringify({expectedToken:qualityCurrentToken})});
  if(type==='slide'){clearTimeout(state.slideAutosaveTimer);state.slideDirty=false;if(slideDialog.open)slideDialog.close();}if(type==='channel'){clearTimeout(state.channelAutosaveTimer);state.channelDirty=false;}
  if(type==='event')await loadEvents();else if(type==='schedule')await loadScheduling();else await loadContent();
  await loadQualityHistory();qualityMessage('Der gewählte Stand wurde wiederhergestellt.');
 }catch(error){qualityMessage(error.message);button.disabled=false;}
});
function qualityDisplayOptions(target,all=false){const query=document.querySelector('#quality-display-search').value.toLocaleLowerCase('de-DE'),old=target.value;target.innerHTML=(all?'<option value="">Alle freigegebenen Displays</option>':'')+qualityDisplays.filter(d=>all||String(d.name).toLocaleLowerCase('de-DE').includes(query)).map(d=>`<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('');if([...target.options].some(o=>o.value===old))target.value=old;}
async function openQualitySimulation(){
 if(!qualityPermission('simulation')||!['admin','editor'].includes(state.currentUser?.role)||!qualityAllowed('schedule'))return;const generation=qualityBegin('simulation','Zeitplansimulation');qualityMessage('Displays werden geladen …');document.querySelector('#quality-simulation-result').hidden=true;document.querySelector('#quality-at').value=presetWallTime(new Date().toISOString(),'Europe/Berlin').slice(0,19);document.querySelector('#quality-display-search').value='';
 try{const [displays,presets]=await Promise.all([licensedRead('/api/displays'),licensedRead('/api/presets')]);if(generation!==qualityGeneration)return;qualityDisplays=(displays.data||[]).sort((a,b)=>String(a.name).localeCompare(String(b.name),'de'));qualityDisplayOptions(document.querySelector('#quality-display'));document.querySelector('#quality-preset').innerHTML='<option value="">Kein zusätzliches Preset</option>'+(presets.data||[]).filter(p=>p.status==='active').map(p=>`<option value="${escapeHtml(p.id)}">Preset testen: ${escapeHtml(p.name)}</option>`).join('');qualityMessage('');}catch(error){qualityMessage(error.message);}
}
document.querySelector('#quality-display-search').addEventListener('input',()=>qualityDisplayOptions(document.querySelector('#quality-display')));
function renderQualitySimulation(result){
 const output=result.output,reason=output.selectionReason||{},labels={warning:'Warnung / Warn-Preset',assignment:'Preset / direkte Zuweisung',schedule:'Zeitzuweisung',default:'Standardinhalt'},root=document.querySelector('.quality-simulation-screen');
 document.querySelector('#quality-simulation-result').hidden=false;document.querySelector('#quality-simulation-reason').textContent=`${labels[reason.kind]||'Ausgabe'}: ${output.warning?.title||output.channel?.name||output.directSlide?.name||'Kein gültiger Inhalt'}${reason.targetName?' · Ziel: '+reason.targetName:reason.targetType?' · Zieltyp: '+reason.targetType:''}${reason.emptyFallback?' · Geplanter Inhalt ist leer oder aktuell nicht sichtbar; Standardinhalt greift.':''}`;
 const surface=document.querySelector('#quality-preview-slide');releasePlaybackMedia(surface);const item=output.slides?.[0];
 if(output.warning){surface.replaceChildren();const title=document.createElement('strong');title.textContent=output.warning.title||'Warnung';surface.append(title);const text=document.createElement('p');text.textContent=output.warning.message||output.warning.instructions||'';surface.append(text);}
 else if(item){const orientation=output.display?.orientation||'landscape';root.style.aspectRatio=orientation==='portrait'?'9 / 16':'16 / 9';renderPlaybackSlide(surface,root,item,orientation,false,0,output.matrix?.mode==='matrix');applyPlayerBackground(output.display,root);updatePlaybackClocks(root,output.display,Date.parse(output.serverTime));}
 else surface.textContent='Kein gültiger Inhalt zugewiesen.';
 document.querySelector('#quality-simulation-note').textContent=(result.note||'')+(output.channel?` Die Vorschau zeigt den ersten Inhalt des Kanals (${output.slides.length} Slides). Die Zeitleiste zeigt Wechsel der Zuweisung.`:'')+(result.simulatedPresets?.length?` ${result.simulatedPresets.length} geplante Preset-Auslösungen berücksichtigt.`:'');
 document.querySelector('#quality-timeline').innerHTML=(result.timeline||[]).map(row=>`<li><button class="button button-secondary" type="button" data-quality-at="${escapeHtml(row.at)}">${escapeHtml(qualityTime(row.at))}</button><span><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(labels[row.kind]||row.kind)} · ${row.slideCount} Slides</small></span></li>`).join('');
}
document.querySelector('#quality-simulation-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=event.submitter,generation=qualityGeneration;if(button)button.disabled=true;qualityMessage('Simulation wird berechnet …');
 try{const id=document.querySelector('#quality-display').value,at=presetLocalTimestamp(document.querySelector('#quality-at').value,'Europe/Berlin'),result=await apiRequest(`/api/displays/${encodeURIComponent(id)}/simulate`,{method:'POST',body:JSON.stringify({at,hours:Number(document.querySelector('#quality-hours').value),presetId:document.querySelector('#quality-preset').value||undefined})});if(generation!==qualityGeneration)return;qualityMessage('');renderQualitySimulation(result);}catch(error){if(generation===qualityGeneration)qualityMessage(error.message);}finally{if(button)button.disabled=false;}
});
document.querySelector('#quality-timeline').addEventListener('click',event=>{const button=event.target.closest('[data-quality-at]');if(button){document.querySelector('#quality-at').value=presetWallTime(button.dataset.qualityAt,'Europe/Berlin');document.querySelector('#quality-simulation-form').requestSubmit();}});
async function openQualityReport(){
 if(!qualityPermission('report')||!['admin','editor'].includes(state.currentUser?.role)||!licenseAllows('advertising')||!moduleEnabled('advertising'))return;const generation=qualityBegin('report','Werbe-Ausspielnachweise');qualityReportRows=[];document.querySelector('#quality-report-csv').disabled=true;document.querySelector('#quality-report-list').replaceChildren();document.querySelector('#quality-report-summary').textContent='';
 const today=presetWallTime(new Date().toISOString(),'Europe/Berlin').slice(0,10);document.querySelector('#quality-report-from').value=today.slice(0,7)+'-01';document.querySelector('#quality-report-until').value=today;
 try{const result=await licensedRead('/api/displays');if(generation!==qualityGeneration)return;qualityDisplays=(result.data||[]).sort((a,b)=>String(a.name).localeCompare(String(b.name),'de'));qualityDisplayOptions(document.querySelector('#quality-report-display'),true);}catch(error){qualityMessage(error.message);}
}
document.querySelector('#quality-report-form').addEventListener('submit',async event=>{
 event.preventDefault();const generation=qualityGeneration,button=event.submitter;if(button)button.disabled=true;qualityMessage('Bericht wird geladen …');
 try{const from=presetLocalTimestamp(document.querySelector('#quality-report-from').value+'T00:00:00','Europe/Berlin'),last=new Date(document.querySelector('#quality-report-until').value+'T00:00:00Z');last.setUTCDate(last.getUTCDate()+1);const until=presetLocalTimestamp(last.toISOString().slice(0,10)+'T00:00:00','Europe/Berlin'),query=new URLSearchParams({from,until,displayId:document.querySelector('#quality-report-display').value}),result=await apiRequest('/api/reports/advertising?'+query);if(generation!==qualityGeneration)return;qualityReportRows=result.data||[];document.querySelector('#quality-report-csv').disabled=!qualityReportRows.length;qualityMessage('');const seconds=qualityReportRows.reduce((n,r)=>n+Number(r.seconds||0),0);document.querySelector('#quality-report-summary').textContent=qualityReportRows.length?`${qualityReportRows.length} Kombinationen aus Display, Kanal und Slide · ${Math.round(seconds)} bestätigte Sekunden`:'Noch keine Player-Nachweise in diesem Zeitraum. Die Erfassung beginnt nach dem Update und bei verbundenen Playern.';
  document.querySelector('#quality-report-list').innerHTML=qualityReportRows.map(row=>`<article class="quality-record"><div><strong>${escapeHtml(row.slideName)}</strong><small>${escapeHtml(row.displayName||row.displayId)} · ${escapeHtml(row.channelName||'Direkte Slide')}</small><p>${escapeHtml(qualityTime(row.firstAt))} bis ${escapeHtml(qualityTime(row.lastAt))}</p></div><div><strong>${Number(row.seconds).toLocaleString('de-DE')} s</strong><small>${Number(row.plays)} Wiedergabesitzungen · ${Number(row.intervals)} Intervalle</small></div></article>`).join('');
 }catch(error){if(generation===qualityGeneration)qualityMessage(error.message);}finally{if(button)button.disabled=false;}
});
function qualityCsv(rows){const cell=value=>'"'+String(/^[\s\uFEFF]*[=+@\-]|^[\t\r\n]/u.test(String(value??''))?"'"+value:value??'').replaceAll('"','""')+'"';return [['Display','Kanal','Slide','Erste Meldung','Letzte Meldung','Bestätigte Sekunden','Wiedergabesitzungen','Intervalle'],...rows.map(r=>[r.displayName||r.displayId,r.channelName,r.slideName,r.firstAt,r.lastAt,r.seconds,r.plays,r.intervals])].map(row=>row.map(cell).join(';')).join('\r\n');}
document.querySelector('#quality-report-csv').addEventListener('click',()=>{if(!qualityReportRows.length)return;const url=URL.createObjectURL(new Blob(['\ufeff'+qualityCsv(qualityReportRows)],{type:'text/csv;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download='kiosky-werbeausspielung.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
async function checkCurrentSlide(pending=false,payload=slideEditorPayload()){
 if(!payload||!qualityPermission('check'))return false;const generation=qualityBegin('publication','Veröffentlichungsprüfung');qualityMessage('Inhalt wird geprüft …');
 try{const result=await apiRequest('/api/slides/publication-check',{method:'POST',body:JSON.stringify({slide:{...payload,id:document.querySelector('#slide-edit-id').value||undefined}})});if(generation!==qualityGeneration)return false;qualityMessage(`${result.errors} Fehler · ${result.warnings} Hinweise · Formate: ${result.checkedLayouts.join(', ')}`);
  document.querySelector('#quality-publication-list').innerHTML=result.issues.map(issue=>`<article class="quality-record is-${escapeHtml(issue.level)}"><div><strong>${({error:'Fehler',warning:'Hinweis',info:'Information'})[issue.level]||'Hinweis'}</strong><p>${escapeHtml(issue.message)}</p><small>${escapeHtml(issue.layout||'')}${issue.elementId?' · Element '+escapeHtml(issue.elementId):''}</small></div></article>`).join('')||'<p>Keine Auffälligkeiten erkannt. Bitte auch die Vorschau kontrollieren.</p>';
  document.querySelector('#quality-publication-draft').hidden=!pending;document.querySelector('#quality-publication-publish').hidden=!pending||result.errors>0;
  if(pending&&!result.errors&&!result.warnings){qualityDialog.close();return true;}
  if(!pending)return false;return await new Promise(resolve=>{publicationDecision=resolve;});
 }catch(error){qualityMessage(error.message);return false;}
}
document.querySelector('#quality-publication-draft').addEventListener('click',qualityClose);
document.querySelector('#quality-publication-publish').addEventListener('click',()=>{const resolve=publicationDecision;publicationDecision=null;qualityDialog.close();resolve?.(true);});
document.querySelectorAll('[data-quality-tool]').forEach(button=>button.addEventListener('click',async()=>{
 const type=button.dataset.qualityTool;
 if(type==='simulation')await openQualitySimulation();else if(type==='report')await openQualityReport();else if(type==='check')await checkCurrentSlide();else if(type.startsWith('history:')){const entity=type.slice(8),id=button.dataset.qualityCurrent==='slide'?document.querySelector('#slide-edit-id').value:button.dataset.qualityCurrent==='channel'?state.activeChannelId:'';await openQualityHistory(entity,id||'');}
}));


// One bounded polling request; no media URLs or player keys enter this overview.
let playerHealthResult=null,playerHealthLoading=false,playerHealthPage=1;
const playerHealthLabels={ok:'Gesund',error:'Warnung',pending:'Wartezeit läuft',offline:'Nicht erreichbar',unknown:'Diagnose fehlt',unpaired:'Noch nicht verbunden',paused:'Überwachung pausiert',background:'Player im Hintergrund'};
function healthTime(value){if(!value)return 'Noch nicht gemeldet';const date=new Date(value);return Number.isNaN(date.getTime())?'Unbekannt':date.toLocaleString('de-DE',{timeZone:'Europe/Berlin'});}
function renderPlayerHealth(){
 const result=playerHealthResult;if(!result)return;const rows=result.data||[],query=document.querySelector('#player-health-search').value.trim().toLowerCase(),filter=document.querySelector('#player-health-filter').value;
 const selected=rows.filter(row=>(!query||`${row.name} ${row.location}`.toLowerCase().includes(query))&&(!filter||(filter==='offline'?!row.online&&row.lastSeenAt:row.status===filter))).sort((a,b)=>String(a.name).localeCompare(String(b.name),'de',{numeric:true}));
 const pages=Math.max(1,Math.ceil(selected.length/25));playerHealthPage=Math.min(Math.max(1,playerHealthPage),pages);
 document.querySelector('#player-health-summary').textContent=`${rows.filter(row=>row.status==='ok').length} gesund · ${result.activeAlerts} Warnungen · ${rows.filter(row=>row.status==='pending').length} in Wartezeit`;
 const banner=document.querySelector('#player-health-banner');banner.hidden=!result.activeAlerts||!licenseAllows('displays')||!moduleEnabled('displays');document.querySelector('#player-health-banner-text').textContent=`${result.activeAlerts} Ausspielproblem${result.activeAlerts===1?'':'e'} erkannt.`;
 document.querySelector('#player-health-list').innerHTML=selected.slice((playerHealthPage-1)*25,playerHealthPage*25).map(row=>`<article class="health-card is-${escapeHtml(row.status)}"><header><div><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.location||'Ohne Standort')}</small></div><b class="health-badge">${escapeHtml(playerHealthLabels[row.status]||row.status)}</b></header><dl><div><dt>Verbindung</dt><dd>${row.online?'Online':'Offline'} · ${escapeHtml(healthTime(row.lastSeenAt))}</dd></div><div><dt>Player-Version</dt><dd>${escapeHtml(row.appVersion||row.playerVersion||'Noch nicht gemeldet')}${row.updateAvailable?' · Update verfügbar':''}</dd></div><div><dt>Letzter erfolgreicher Inhaltsabruf</dt><dd>${escapeHtml(healthTime(row.lastSuccessfulStateAt))}${row.lastFetchMs!==null?` · ${Number(row.lastFetchMs)} ms`:''}</dd></div><div><dt>Medien</dt><dd>${!row.telemetrySupported?'Diagnose noch nicht verfügbar':row.mediaErrors.length?`${row.mediaErrors.length} Fehler: ${row.mediaErrors.map(error=>escapeHtml(({IMAGE_LOAD_FAILED:'Bild nicht geladen',VIDEO_LOAD_FAILED:'Video nicht geladen',VIDEO_DECODE_FAILED:'Videoformat/Decodierung'}[error.code])||error.code)).join(', ')}`:'Keine gemeldeten Ladefehler'}</dd></div></dl>${row.alerts.map(alert=>`<p class="health-issue">${escapeHtml(alert.message)} · seit ${escapeHtml(healthTime(alert.since))}</p>`).join('')}${row.pending.map(alert=>`<p class="health-pending">${escapeHtml(alert.message)} · Warnung ab ${escapeHtml(healthTime(alert.activeAt))}</p>`).join('')}${!row.telemetrySupported&&row.online?'<p>Player neu laden, um die aktuelle Diagnose zu aktivieren.</p>':''}${result.canControl?`<button type="button" data-health-pause="${escapeHtml(row.id)}" data-health-paused="${row.paused?'false':'true'}">${row.paused?'Überwachung fortsetzen':'Überwachung pausieren'}</button>`:''}</article>`).join('')||'<p>Keine Player passen zu dieser Ansicht.</p>';
 document.querySelector('#player-health-page').textContent=`${selected.length} Player · Seite ${playerHealthPage} von ${pages}`;document.querySelector('#player-health-prev').disabled=playerHealthPage<=1;document.querySelector('#player-health-next').disabled=playerHealthPage>=pages;
 document.querySelector('#player-health-settings').hidden=!result.canManageSettings;
 const form=document.querySelector('#player-health-settings-form');if(!form.dataset.loaded){document.querySelector('#health-enabled').checked=result.settings.enabled;for(const key of ['offlineDelay','mediaDelay','staleDelay','emptyDelay'])document.querySelector('#health-'+key).value=result.settings[key];form.dataset.loaded='1';}
}
async function loadPlayerHealth(){
 if(playerHealthLoading||document.hidden||state.view!=='displays'||!document.querySelector('#player-health-panel').open||!state.currentUser||state.currentUser.role==='designer'||!licenseAllows('displays')||!moduleEnabled('displays'))return;playerHealthLoading=true;
 try{const result=await apiRequest('/api/displays/health');playerHealthResult=result;renderPlayerHealth();document.querySelector('#player-health-status').textContent='Stand: '+healthTime(result.checkedAt)+' · Zeiten Europe/Berlin';}
 catch(error){document.querySelector('#player-health-status').textContent='Prüfung fehlgeschlagen: '+error.message+' Der letzte bestätigte Stand bleibt sichtbar.';}finally{playerHealthLoading=false;}
}
document.querySelector('#player-health-panel').addEventListener('toggle',()=>{if(document.querySelector('#player-health-panel').open)void loadPlayerHealth();});
document.querySelector('#player-health-reload').addEventListener('click',()=>void loadPlayerHealth());
document.querySelector('#player-health-open').addEventListener('click',()=>{setView('displays');document.querySelector('#player-health-panel').open=true;document.querySelector('#player-health-panel').scrollIntoView({block:'start'});});
for(const id of ['player-health-search','player-health-filter'])document.querySelector('#'+id).addEventListener('input',()=>{playerHealthPage=1;renderPlayerHealth();});
document.querySelector('#player-health-prev').addEventListener('click',()=>{playerHealthPage--;renderPlayerHealth();});document.querySelector('#player-health-next').addEventListener('click',()=>{playerHealthPage++;renderPlayerHealth();});
document.querySelector('#player-health-list').addEventListener('click',async event=>{const button=event.target.closest('[data-health-pause]');if(!button)return;button.disabled=true;try{await apiRequest('/api/displays/'+encodeURIComponent(button.dataset.healthPause)+'/monitoring',{method:'POST',body:JSON.stringify({paused:button.dataset.healthPaused==='true'})});await loadPlayerHealth();}catch(error){showToast(error.message);}finally{button.disabled=false;}});
document.querySelector('#player-health-settings-form').addEventListener('submit',async event=>{event.preventDefault();const values={enabled:document.querySelector('#health-enabled').checked};for(const key of ['offlineDelay','mediaDelay','staleDelay','emptyDelay'])values[key]=Number(document.querySelector('#health-'+key).value);const button=event.target.querySelector('button[type=submit]');button.disabled=true;try{await apiRequest('/api/settings/player-health',{method:'PUT',body:JSON.stringify(values)});await loadPlayerHealth();showToast('Überwachung gespeichert. Neue Wartezeiten gelten ab jetzt.');}catch(error){showToast(error.message);}finally{button.disabled=false;}});
setInterval(()=>{if(state.view==='displays'&&document.querySelector('#player-health-panel').open&&!document.querySelector('dialog[open]'))void loadPlayerHealth();},15000);

// Customer capabilities are separate from CMS sessions and live content permissions.
let customerModel=null,customerDisplays=[],customerEvents=[],customerReview=null,customerLoading=false;
function customerCanManage(){return state.currentUser?.canManageCustomerContent??(['admin','editor'].includes(state.currentUser?.role)&&displayCanControl());}
function customerLocal(iso){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(iso)).replace(' ','T');}
function customerInstant(value){if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))throw new Error('Bitte Datum und Uhrzeit angeben.');const wanted=Date.parse(value+'Z');let at=wanted;for(let n=0;n<4;n++)at+=wanted-Date.parse(customerLocal(new Date(at).toISOString())+'Z');if(customerLocal(new Date(at).toISOString())!==value)throw new Error('Diese Ortszeit existiert wegen der Zeitumstellung nicht.');return new Date(at).toISOString();}
function customerPublicEndpoint(){
 if(kioskyRuntime.platform==='standalone')return '/api';
 if(kioskyRuntime.platform==='typo3'){const url=new URL(kioskyRuntime.externalApiBaseUrl||new URL('..',kioskyRuntime.playerBaseUrl||location.href).toString()+'kiosky-api/v1',location.href);url.pathname=url.pathname.replace(/\/v1\/?$/,'/');url.search='';url.hash='';return url.toString();}
 const url=new URL(kioskyRuntime.apiEndpoint,location.href);const route=url.searchParams.get('rest_route');url.search='';if(route)url.searchParams.set('rest_route',route);url.hash='';return url.toString();
}
function renderCustomerContent(){
 if(!customerModel)return;const query=document.querySelector('#customer-content-search').value.trim().toLowerCase(),status=document.querySelector('#customer-content-filter').value,invites=new Map(customerModel.invitations.map(i=>[i.id,i]));
 const findEvent=id=>customerEvents.find(e=>e.id===id)?.title||'Veranstaltung nicht mehr verfügbar',match=(i,p)=>!query||`${i.customerName} ${i.tag} ${findEvent(i.eventId)} ${p?.name||''}`.toLowerCase().includes(query);
 document.querySelector('#customer-content-count').textContent=`${customerModel.proposals.filter(p=>p.status==='pending').length} warten auf Freigabe`;
 const proposals=customerModel.proposals.filter(p=>(!status||p.status===status)&&match(invites.get(p.invitationId)||{},p));
 document.querySelector('#customer-content-proposals').innerHTML=proposals.slice(-50).reverse().map(p=>{const i=invites.get(p.invitationId);return `<article class="customer-card"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(i?.customerName)} · ${escapeHtml(findEvent(i?.eventId))}</p><p><strong>${escapeHtml(({pending:'Wartet auf Freigabe',approved:'Freigegeben',rejected:'Abgelehnt'}[p.status])||p.status)}</strong></p><p>${escapeHtml(customerLocal(p.startsAt).replace('T',' '))} bis ${escapeHtml(customerLocal(p.endsAt).replace('T',' '))} Uhr</p><p>${escapeHtml(p.displayIds.map(id=>customerDisplays.find(d=>d.id===id)?.name||'Nicht mehr verfügbar').join(', '))} · ${p.items.length} Slides</p>${p.note?`<p>${escapeHtml(p.note)}</p>`:''}<button type="button" class="button button-secondary" data-customer-review="${escapeHtml(p.id)}">${p.status==='pending'?'Prüfen und freigeben':'Details'}</button></article>`;}).join('')||'<p>Keine passenden Vorschläge.</p>';
 document.querySelector('#customer-content-invitations').innerHTML=customerModel.invitations.filter(i=>match(i)).slice(-50).reverse().map(i=>`<article class="customer-card"><h3>${escapeHtml(i.customerName)}</h3><p>${escapeHtml(findEvent(i.eventId))} · ${escapeHtml(i.tag)}</p><p>Link ${i.revokedAt?'widerrufen':Date.parse(i.editUntil)<=Date.now()?'abgelaufen':'gültig bis '+escapeHtml(customerLocal(i.editUntil).replace('T',' '))+' Uhr'}</p>${!i.revokedAt?`<button type="button" class="button button-secondary" data-customer-revoke="${escapeHtml(i.id)}">Link widerrufen und Entwürfe verwerfen</button>`:''} <button type="button" class="button button-secondary" data-customer-delete="${escapeHtml(i.id)}">Link löschen</button></article>`).join('')||'<p>Noch keine Kundenfreigaben.</p>';
}
async function loadCustomerContent(){const panel=document.querySelector('#customer-content-panel');const allowed=customerCanManage()&&['channels','events','displays','schedule','media'].every(m=>licenseAllows(m)&&moduleEnabled(m));panel.hidden=!allowed;if(!allowed||customerLoading)return;customerLoading=true;try{const [model,displays,events]=await Promise.all([apiRequest('/api/customer-content'),licensedRead('/api/displays'),licensedRead('/api/events')]);customerModel=model;customerDisplays=displays.data||[];customerEvents=(events.data||[]).filter(e=>!e.deletedAt&&!['removed','archived'].includes(e.status));renderCustomerContent();document.querySelector('#customer-content-status').textContent='Aktueller Stand geladen. Angezeigt werden die letzten 50 Treffer; zum Eingrenzen die Suche verwenden.';}catch(error){document.querySelector('#customer-content-status').textContent='Kundenfreigaben konnten nicht geladen werden: '+error.message;}finally{customerLoading=false;}}
function customerEventOptions(){const select=document.querySelector('#customer-invitation-event'),chosen=select.value,query=document.querySelector('#customer-invitation-event-search').value.trim().toLowerCase();select.innerHTML='<option value="">Veranstaltung auswählen</option>'+customerEvents.filter(e=>e.id===chosen||!query||`${e.title} ${e.date||e.eventStart||''}`.toLowerCase().includes(query)).sort((a,b)=>String(a.eventStart||a.date||'').localeCompare(String(b.eventStart||b.date||''))).map(e=>`<option value="${escapeHtml(e.id)}">${escapeHtml((e.date||e.eventStart||'').slice(0,10))} · ${escapeHtml(e.title)}</option>`).join('');select.value=chosen;}
function customerDisplayOptions(){const query=document.querySelector('#customer-invitation-display-search').value.trim().toLowerCase();document.querySelectorAll('#customer-invitation-displays label').forEach(n=>n.hidden=Boolean(query&&!n.textContent.toLowerCase().includes(query)));}
document.querySelector('#customer-content-create').addEventListener('click',async()=>{await loadCustomerContent();if(!customerModel)return;document.querySelector('#customer-invitation-form').reset();document.querySelector('#customer-link-result').hidden=true;document.querySelector('#customer-link-copy').hidden=true;document.querySelector('#customer-link-submit').hidden=false;document.querySelector('#customer-invitation-message').textContent='';customerEventOptions();document.querySelector('#customer-invitation-displays').innerHTML=customerDisplays.filter(d=>d.status==='active').sort((a,b)=>a.name.localeCompare(b.name,'de')).map(d=>`<label><input type="checkbox" value="${escapeHtml(d.id)}">${escapeHtml(d.name)}${d.location?' · '+escapeHtml(d.location):''}</label>`).join('');document.querySelector('#customer-invitation-dialog').showModal();});
document.querySelector('#customer-invitation-event-search').addEventListener('input',customerEventOptions);document.querySelector('#customer-invitation-display-search').addEventListener('input',customerDisplayOptions);
document.querySelector('#customer-invitation-event').addEventListener('change',event=>{const e=customerEvents.find(e=>e.id===event.target.value);if(!e)return;const start=Number.isFinite(Date.parse(e.eventStart))?Date.parse(e.eventStart):Date.now(),end=Date.parse(e.eventEnd)>Math.max(start,Date.now())?Date.parse(e.eventEnd):Math.max(start,Date.now())+86400000;document.querySelector('#customer-window-start').value=customerLocal(new Date(start).toISOString());for(const id of ['customer-window-end','customer-edit-until'])document.querySelector('#'+id).value=customerLocal(new Date(end).toISOString());});
// Shortening the playback window must not leave the auto-filled link deadline outside it.
document.querySelector('#customer-window-end').addEventListener('change',()=>{const end=document.querySelector('#customer-window-end'),edit=document.querySelector('#customer-edit-until');if(end.validity.valid&&end.value&&(!edit.value||edit.value>end.value))edit.value=end.value;});
document.querySelector('#customer-invitation-form').addEventListener('submit',async event=>{event.preventDefault();const button=document.querySelector('#customer-link-submit');button.disabled=true;try{const result=await apiRequest('/api/customer-content',{method:'POST',body:JSON.stringify({customerName:document.querySelector('#customer-invitation-name').value,tag:document.querySelector('#customer-invitation-tag').value||document.querySelector('#customer-invitation-name').value,eventId:document.querySelector('#customer-invitation-event').value,displayIds:[...document.querySelectorAll('#customer-invitation-displays input:checked')].map(n=>n.value),startsAt:customerInstant(document.querySelector('#customer-window-start').value),endsAt:customerInstant(document.querySelector('#customer-window-end').value),editUntil:customerInstant(document.querySelector('#customer-edit-until').value)})});const url=new URL('event-calendar/customer.html',document.baseURI);url.searchParams.set('api',customerPublicEndpoint());url.hash=result.token;document.querySelector('#customer-invitation-url').value=url.toString();document.querySelector('#customer-link-result').hidden=false;document.querySelector('#customer-link-copy').hidden=false;button.hidden=true;document.querySelector('#customer-invitation-message').textContent='Kundenlink erstellt. Jeder mit diesem Link kann innerhalb dieser Freigabe Vorschläge einreichen. Bitte vertraulich weitergeben.';await loadCustomerContent();}catch(error){document.querySelector('#customer-invitation-message').textContent=error.message;}finally{button.disabled=false;}});
document.querySelector('#customer-link-copy').addEventListener('click',async()=>{const input=document.querySelector('#customer-invitation-url');try{await navigator.clipboard.writeText(input.value);showToast('Kundenlink kopiert.');}catch{input.select();showToast('Link markieren und kopieren.');}});
document.querySelector('#customer-content-reload').addEventListener('click',()=>void loadCustomerContent());for(const id of ['customer-content-search','customer-content-filter'])document.querySelector('#'+id).addEventListener('input',renderCustomerContent);
document.querySelector('#customer-content-panel').addEventListener('toggle',()=>{if(document.querySelector('#customer-content-panel').open)void loadCustomerContent();});
document.querySelector('#customer-content-invitations').addEventListener('click',async event=>{const b=event.target.closest('[data-customer-revoke],[data-customer-delete]');if(!b)return;const deleting=Boolean(b.dataset.customerDelete);if(!confirm(deleting?'Kundenlink löschen und ungeprüfte Entwürfe verwerfen? Bereits freigegebene Slides, Kanäle und Zeitzuweisungen bleiben erhalten.':'Kundenlink widerrufen und ungeprüfte Entwürfe verwerfen? Bereits freigegebene Ausspielungen bleiben erhalten.'))return;b.disabled=true;try{await apiRequest('/api/customer-content/'+encodeURIComponent(b.dataset.customerDelete||b.dataset.customerRevoke)+(deleting?'':'/revoke'),deleting?{method:'DELETE'}:{method:'POST',body:'{}'});await loadCustomerContent();await loadContent();}catch(error){showToast(error.message);}finally{b.disabled=false;}});
document.querySelector('#customer-content-proposals').addEventListener('click',event=>{const b=event.target.closest('[data-customer-review]');if(!b)return;const p=customerModel.proposals.find(p=>p.id===b.dataset.customerReview);customerReview=structuredClone(p);const i=customerModel.invitations.find(i=>i.id===p.invitationId);document.querySelector('#customer-review-summary').innerHTML=`<h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(i.customerName)} · ${escapeHtml(i.tag)}</p><p>${escapeHtml(customerLocal(p.startsAt).replace('T',' '))} bis ${escapeHtml(customerLocal(p.endsAt).replace('T',' '))} Uhr (Europe/Berlin)</p><p>${escapeHtml(p.displayIds.map(id=>customerDisplays.find(d=>d.id===id)?.name||'Nicht mehr verfügbar').join(', '))}</p><ol>${p.items.map(x=>{const f=customerModel.uploads.find(f=>f.id===x.uploadId);return `<li>${escapeHtml(f?.name||'Datei fehlt')} · ${x.durationSeconds} Sekunden ${f&&f.status!=='removed'?`<button type="button" class="button button-secondary" data-customer-file="${escapeHtml(x.uploadId)}">Vorschau</button>`:'· Bereits freigegeben'}</li>`;}).join('')}</ol>`;document.querySelector('#customer-review-note').value='';document.querySelector('#customer-review-status').textContent=Date.parse(p.startsAt)<Date.now()&&p.status==='pending'?'Der Beginn liegt in der Vergangenheit. Eine Freigabe kann sofort auf den Displays wirksam werden.':'';for(const id of ['customer-review-approve','customer-review-reject'])document.querySelector('#'+id).hidden=p.status!=='pending';document.querySelector('#customer-review-dialog').showModal();});
document.querySelector('#customer-review-summary').addEventListener('click',async event=>{const b=event.target.closest('[data-customer-file]');if(!b)return;b.disabled=true;try{const file=await apiRequest('/api/customer-content/'+encodeURIComponent(b.dataset.customerFile)+'/file'),host=document.querySelector('#customer-review-preview');host.querySelector('video')?.pause();host.querySelectorAll('[data-customer-blob]').forEach(n=>URL.revokeObjectURL(n.dataset.customerBlob));host.replaceChildren();const media=document.createElement(file.mime.startsWith('video/')?'video':'img');const [prefix,encoded]=file.data.split(','),bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));media.dataset.customerBlob=URL.createObjectURL(new Blob([bytes],{type:file.mime}));media.src=media.dataset.customerBlob;if(media.tagName==='VIDEO'){media.controls=true;media.preload='metadata';}else media.alt='Kundeninhalt zur Freigabe';host.append(media);}catch(error){document.querySelector('#customer-review-status').textContent=error.message;}finally{b.disabled=false;}});
for(const action of ['approve','reject'])document.querySelector('#customer-review-'+action).addEventListener('click',async()=>{if(!customerReview)return;const buttons=[document.querySelector('#customer-review-approve'),document.querySelector('#customer-review-reject')];buttons.forEach(b=>b.disabled=true);try{await apiRequest('/api/customer-content/'+encodeURIComponent(customerReview.id)+'/'+action,{method:'POST',body:JSON.stringify({expectedRevision:customerReview.revision,note:document.querySelector('#customer-review-note').value})});document.querySelector('#customer-review-dialog').close();showToast(action==='approve'?'Kundenkanal freigegeben und Zeitzuweisungen angelegt.':'Vorschlag abgelehnt.');await loadCustomerContent();await loadContent();}catch(error){document.querySelector('#customer-review-status').textContent=error.message+' Bitte schließen und die Vorschläge neu laden.';}finally{buttons.forEach(b=>b.disabled=false);}});
document.querySelector('#customer-review-dialog').addEventListener('close',()=>{document.querySelector('#customer-review-preview video')?.pause();document.querySelectorAll('#customer-review-preview [data-customer-blob]').forEach(n=>URL.revokeObjectURL(n.dataset.customerBlob));document.querySelector('#customer-review-preview').replaceChildren();customerReview=null;});

// Event-based workflows reuse the real display resolver for preview and playback.
let eventFlowModel=null,eventFlowLoading=false;
const eventFlowAnchors={setupStart:'Aufbau',admissionStart:'Einlass',eventStart:'Beginn',breakStart:'Pause beginnt',breakEnd:'Pause endet',eventEnd:'Veranstaltungsende'};
const eventFlowStatuses={selected:'Ausgewählt',overridden:'Überlagert',ended:'Beendet'};
function eventFlowAllowed(){return ['admin','editor'].includes(state.currentUser?.role)&&state.currentUser?.allLocations!==false&&displayCanControl()&&['events','schedule','operations','channels','displays'].every(m=>licenseAllows(m)&&moduleEnabled(m));}
const flowEscape=value=>escapeHtml(String(value??''));
function eventFlowOptions(rows,selected,label='name'){return [...rows].sort((a,b)=>String(a[label]).localeCompare(String(b[label]),'de',{numeric:true})).map(r=>`<option value="${flowEscape(r.id)}" ${r.id===selected?'selected':''}>${flowEscape(r[label])}${r.status?' · '+flowEscape(r.status):''}</option>`).join('');}
function eventFlowTime(value){return value?new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}):'';}
async function loadEventAutomation(){
 const panel=document.querySelector('#event-flow-panel');panel.hidden=!eventFlowAllowed();if(panel.hidden||eventFlowLoading)return;eventFlowLoading=true;const status=document.querySelector('#event-flow-status');status.textContent='Veranstaltungsabläufe werden geladen …';
 try{eventFlowModel=await apiRequest('/api/event-automation');renderEventAutomation();status.textContent='Aktueller Stand geladen. Zeitangaben werden in Europe/Berlin angezeigt.';}catch(error){status.textContent=error.message;}finally{eventFlowLoading=false;}
}
function renderEventAutomation(){
 const model=eventFlowModel;if(!model)return;
 document.querySelector('#event-flow-templates').innerHTML=model.templates.map(t=>`<article><strong>${flowEscape(t.name)}</strong><p>${t.steps.length} Ablaufschritte</p><div class="section-actions"><button type="button" class="button button-secondary" data-flow-action="edit-template" data-flow-id="${flowEscape(t.id)}">Bearbeiten</button><button type="button" class="button button-secondary" data-flow-action="copy-template" data-flow-id="${flowEscape(t.id)}">Kopieren</button><button type="button" class="button button-secondary" data-flow-action="delete-template" data-flow-id="${flowEscape(t.id)}">Löschen</button></div></article>`).join('')||'<p>Noch keine Ablaufvorlage. Mit „Ablaufvorlage“ den ersten Schritt anlegen.</p>';
 const eventName=id=>model.events.find(e=>e.id===id)?.title||'Veranstaltung nicht mehr vorhanden',templateName=id=>model.templates.find(t=>t.id===id)?.name||'Vorlage fehlt';
 document.querySelector('#event-flow-bindings').innerHTML=model.bindings.map(b=>`<article><strong>${flowEscape(eventName(b.eventId))}</strong><p>${flowEscape(templateName(b.templateId))} · ${b.targets.length} Ziele · ${b.enabled?'Aktiv':'Deaktiviert'}</p><div class="section-actions"><button type="button" class="button button-secondary" data-flow-action="edit-binding" data-flow-id="${flowEscape(b.id)}">Bearbeiten</button><button type="button" class="button button-secondary" data-flow-action="toggle-binding" data-flow-id="${flowEscape(b.id)}">${b.enabled?'Deaktivieren':'Aktivieren'}</button><button type="button" class="button button-secondary" data-flow-action="delete-binding" data-flow-id="${flowEscape(b.id)}">Entfernen</button></div></article>`).join('')||'<p>Noch keine Veranstaltung zugeordnet.</p>';
 document.querySelector('#event-flow-plans').innerHTML=[...model.diagnostics.map(d=>`<article>${flowEscape(eventName(model.bindings.find(b=>b.id===d.bindingId)?.eventId))}: ${flowEscape(d.reason)}</article>`),...model.schedules.slice(0,150).map(p=>`<article><strong>${flowEscape(p.ruleName)}</strong><p>${flowEscape(p.eventTitle)} · ${flowEscape(eventFlowTime(p.startsAt))} bis ${flowEscape(eventFlowTime(p.endsAt))}</p><small>${flowEscape(p.targetType)}: ${flowEscape((model.catalog[{display:'displays',group:'groups',matrix:'matrices'}[p.targetType]]||[]).find(t=>t.id===p.targetId)?.name||p.targetId)}</small></article>`)].join('')||'<p>Keine aktiven Zeitfenster. Fehlende Zeiten werden angezeigt, sobald eine Veranstaltung zugeordnet ist.</p>';
 if(model.schedules.length>150)document.querySelector('#event-flow-plans').insertAdjacentHTML('beforeend','<p>Die Übersicht zeigt die ersten 150 Zeitfenster. Die Simulation berücksichtigt alle.</p>');
 const display=document.querySelector('#event-flow-display'),selected=display.value;display.innerHTML=eventFlowOptions(model.catalog.displays,selected);
 if(!document.querySelector('#event-flow-at').value)document.querySelector('#event-flow-at').value=presetWallTime(new Date().toISOString(),'Europe/Berlin').slice(0,19);
 document.querySelector('#event-flow-history').innerHTML=[...model.runs].reverse().map(r=>`<article><strong>${flowEscape(eventFlowStatuses[r.status]||r.status)} · ${flowEscape(r.ruleName)}</strong><p>${flowEscape(eventFlowTime(r.at))} · ${flowEscape(r.displayName)} · ${flowEscape(r.eventTitle)}</p><p>${flowEscape(r.why)}${r.trigger?' · '+flowEscape(eventFlowAnchors[r.trigger]||r.trigger)+' '+flowEscape(r.offsetSeconds)+' s':''}</p><small>Inhalt: ${flowEscape(r.contentType)} ${flowEscape(r.contentName||r.contentId)} · Auswahl: ${flowEscape(r.selected)}</small></article>`).join('')||'<p>Noch keine Serverentscheidungen protokolliert.</p>';
}
function eventFlowStepNode(step={}){
 const node=document.createElement('article');node.dataset.flowStep=step.id||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const anchors=(selected,empty=false)=>(empty?'<option value="">Dauer verwenden</option>':'')+Object.entries(eventFlowAnchors).map(([id,name])=>`<option value="${id}" ${id===selected?'selected':''}>${name}</option>`).join('');
 const contentOptions=['<option value="">Inhalt auswählen</option>'];for(const [type,key,label]of [['slide','slides','Slide'],['channel','channels','Kanal']])for(const item of eventFlowModel.catalog[key]||[])if(!['archived','removed'].includes(item.status))contentOptions.push(`<option value="${type}|${flowEscape(item.id)}" ${step.content?.type===type&&step.content.id===item.id?'selected':''}>${label}: ${flowEscape(item.name)} · ${flowEscape(item.status)}</option>`);
 node.innerHTML=`<div class="event-flow-fields"><label>Schrittname<input data-flow-field="name" maxlength="200" required value="${flowEscape(step.name||'Neuer Schritt')}"></label><label>Zeitbezug<select data-flow-field="anchor">${anchors(step.anchor||'admissionStart')}</select></label><label>Versatz in Sekunden (− vorher / + nachher)<input data-flow-field="offsetSeconds" type="number" min="-86400" max="86400" step="1" value="${step.offsetSeconds||0}" required></label><label>Inhalt<select data-flow-field="content" required>${contentOptions.join('')}</select></label><label>Bis zum Zeitbezug<select data-flow-field="untilAnchor">${anchors(step.untilAnchor,true)}</select></label><label>Endversatz in Sekunden<input data-flow-field="untilOffsetSeconds" type="number" min="-86400" max="86400" step="1" value="${step.untilOffsetSeconds||0}" required></label><label>Dauer ohne Endbezug (Minuten)<input data-flow-field="duration" type="number" min="0.1" max="1440" step="0.1" value="${(step.durationSeconds||1800)/60}" required></label></div><div class="section-actions"><button type="button" class="button button-secondary" data-flow-step-action="up" aria-label="Schritt nach oben">↑ Nach oben</button><button type="button" class="button button-secondary" data-flow-step-action="down" aria-label="Schritt nach unten">↓ Nach unten</button><button type="button" class="button button-secondary" data-flow-step-action="remove">Schritt entfernen</button></div>`;return node;
}
function openEventFlowTemplate(row,copy=false){const dialog=document.querySelector('#event-flow-template-dialog');dialog.flowId=copy?'':row?.id||'';dialog.flowRevision=eventFlowModel.revision;document.querySelector('#event-flow-template-name').value=(row?.name||'Neuer Veranstaltungsablauf')+(copy?' · Kopie':'');const steps=document.querySelector('#event-flow-steps');steps.replaceChildren(...(row?.steps||[{}]).map(s=>eventFlowStepNode(copy?{...s,id:undefined}:s)));dialog.querySelector('.event-flow-error').textContent='';dialog.showModal();}
function openEventFlowBinding(row){
 if(!eventFlowModel.templates.length){showToast('Bitte zuerst eine Ablaufvorlage anlegen.');return;}
 const dialog=document.querySelector('#event-flow-binding-dialog');dialog.flowId=row?.id||'';dialog.flowRevision=eventFlowModel.revision;document.querySelector('#event-flow-event').innerHTML=eventFlowOptions(eventFlowModel.events.filter(e=>!['removed','archived'].includes(e.status)||e.id===row?.eventId),row?.eventId,'title');document.querySelector('#event-flow-template').innerHTML=eventFlowOptions(eventFlowModel.templates,row?.templateId);document.querySelector('#event-flow-enabled').checked=row?.enabled!==false;document.querySelector('#event-flow-cancelled').checked=row?.includeCancelled===true;
 const targets=[];for(const [type,key,label]of [['display','displays','Display'],['group','groups','Gruppe'],['matrix','matrices','Matrix']])for(const item of eventFlowModel.catalog[key]||[])targets.push(`<label><input type="checkbox" value="${flowEscape(type+'|'+item.id)}" ${row?.targets.some(t=>t.type===type&&t.id===item.id)?'checked':''}><span>${label}: ${flowEscape(item.name)}</span></label>`);
 document.querySelector('#event-flow-targets').innerHTML=targets.join('')||'<p>Bitte zuerst Displays anlegen.</p>';document.querySelector('#event-flow-target-search').value='';dialog.querySelector('.event-flow-error').textContent='';dialog.showModal();
}
async function eventFlowWrite(collection,method,id,body={},revision=eventFlowModel.revision){return apiRequest('/api/event-automation/'+collection+(id?'/'+encodeURIComponent(id):''),{method,body:JSON.stringify({...body,revision})});}
document.addEventListener('click',async event=>{
 const close=event.target.closest('[data-flow-close]');if(close){close.closest('dialog').close();return;}
 const step=event.target.closest('[data-flow-step-action]');if(step){const row=step.closest('[data-flow-step]');if(step.dataset.flowStepAction==='remove')row.remove();if(step.dataset.flowStepAction==='up'&&row.previousElementSibling)row.parentElement.insertBefore(row,row.previousElementSibling);if(step.dataset.flowStepAction==='down'&&row.nextElementSibling)row.parentElement.insertBefore(row.nextElementSibling,row);return;}
 const button=event.target.closest('[data-flow-action]');if(!button||!eventFlowAllowed())return;const action=button.dataset.flowAction,id=button.dataset.flowId;
 if(action==='refresh'){await loadEventAutomation();return;}if(!eventFlowModel)return;
 if(action==='new-template'){openEventFlowTemplate();return;}if(action==='add-step'){if(document.querySelectorAll('[data-flow-step]').length>=20){showToast('Höchstens zwanzig Schritte möglich.');return;}document.querySelector('#event-flow-steps').append(eventFlowStepNode());return;}
 if(action==='new-binding'){openEventFlowBinding();return;}const row=eventFlowModel[action.includes('template')?'templates':'bindings'].find(r=>r.id===id);if(!row)return;
 if(action==='edit-template'||action==='copy-template'){openEventFlowTemplate(row,action==='copy-template');return;}if(action==='edit-binding'){openEventFlowBinding(row);return;}
 if(action.startsWith('delete')&&!confirm('Diesen Ablauf entfernen? Das Protokoll und manuelle Zeitplaneinträge bleiben erhalten.'))return;
 button.disabled=true;try{await eventFlowWrite(action.includes('template')?'templates':'bindings',action==='toggle-binding'?'PUT':'DELETE',id,action==='toggle-binding'?{...row,enabled:!row.enabled}:{});await loadEventAutomation();}catch(error){showToast(error.message);}finally{button.disabled=false;}
});
document.querySelector('#event-flow-template-form').addEventListener('submit',async event=>{
 event.preventDefault();const dialog=event.currentTarget.closest('dialog'),button=event.submitter;button.disabled=true;
 try{const steps=[...document.querySelectorAll('[data-flow-step]')].map(row=>{const get=name=>row.querySelector('[data-flow-field="'+name+'"]').value,[type,...id]=get('content').split('|');return {id:row.dataset.flowStep,name:get('name'),anchor:get('anchor'),offsetSeconds:Number(get('offsetSeconds')),durationSeconds:Math.round(Number(get('duration'))*60),untilAnchor:get('untilAnchor')||null,untilOffsetSeconds:Number(get('untilOffsetSeconds')),content:{type,id:id.join('|')}};});await eventFlowWrite('templates',dialog.flowId?'PUT':'POST',dialog.flowId,{name:document.querySelector('#event-flow-template-name').value,steps},dialog.flowRevision);dialog.close();await loadEventAutomation();showToast('Ablaufvorlage gespeichert.');}catch(error){dialog.querySelector('.event-flow-error').textContent=error.message;}finally{button.disabled=false;}
});
document.querySelector('#event-flow-binding-form').addEventListener('submit',async event=>{
 event.preventDefault();const dialog=event.currentTarget.closest('dialog'),button=event.submitter;button.disabled=true;
 try{const targets=[...document.querySelectorAll('#event-flow-targets input:checked')].map(input=>{const [type,...id]=input.value.split('|');return {type,id:id.join('|')};});await eventFlowWrite('bindings',dialog.flowId?'PUT':'POST',dialog.flowId,{templateId:document.querySelector('#event-flow-template').value,eventId:document.querySelector('#event-flow-event').value,enabled:document.querySelector('#event-flow-enabled').checked,includeCancelled:document.querySelector('#event-flow-cancelled').checked,targets},dialog.flowRevision);dialog.close();await loadEventAutomation();showToast('Veranstaltungsablauf gespeichert.');}catch(error){dialog.querySelector('.event-flow-error').textContent=error.message;}finally{button.disabled=false;}
});
document.querySelector('#event-flow-target-search').addEventListener('input',event=>{const search=event.target.value.trim().toLocaleLowerCase('de');document.querySelectorAll('#event-flow-targets label').forEach(label=>label.hidden=!label.textContent.toLocaleLowerCase('de').includes(search));});
document.querySelector('#event-flow-simulation').addEventListener('submit',async event=>{
 event.preventDefault();const button=event.submitter,output=document.querySelector('#event-flow-simulation-result');button.disabled=true;output.textContent='Simulation wird berechnet …';
 try{const at=presetLocalTimestamp(document.querySelector('#event-flow-at').value,'Europe/Berlin'),result=await apiRequest('/api/displays/'+encodeURIComponent(document.querySelector('#event-flow-display').value)+'/simulate',{method:'POST',body:JSON.stringify({at,hours:Number(document.querySelector('#event-flow-hours').value)})});output.innerHTML='<p>Vorschau ohne Änderungen am System. '+flowEscape(result.note)+'</p>'+result.timeline.map(item=>{const flow=eventFlowModel.schedules.find(p=>p.id===item.reason?.scheduleId),label={warning:'Warnung',assignment:'Preset / direkte Zuweisung',schedule:flow?'Veranstaltungsablauf: '+flow.ruleName:'Manuelle Zeitplanung',default:'Standardinhalt'}[item.kind]||item.kind;return `<article><strong>${flowEscape(eventFlowTime(item.at))} · ${flowEscape(item.name)}</strong><p>${flowEscape(label)}</p>${(item.reason?.candidates||[]).map(c=>eventFlowModel.schedules.find(p=>p.id===c.id)).filter(Boolean).map(p=>'<small>Aktiver Ablauf: '+flowEscape(p.ruleName)+' → '+flowEscape(p.contentName||p.contentId)+'</small>').join('<br>')}${item.reason?.emptyFallback?'<p>Geplanter Inhalt leer oder nicht sichtbar; Ersatzinhalt greift.</p>':''}</article>`;}).join('');}catch(error){output.textContent=error.message;}finally{button.disabled=false;}
});

// Browser metadata supplies exact video durations without fetching user URLs on the server.
const videoMetadataCache=new Map();
function probeVideoMetadata(src){
 if(videoMetadataCache.has(src))return videoMetadataCache.get(src);
 const task=new Promise((resolve,reject)=>{const video=document.createElement('video');video.preload='metadata';video.muted=true;let finished=false;
  const done=(error)=>{if(finished)return;finished=true;clearTimeout(timer);const result={duration:video.duration,width:video.videoWidth,height:video.videoHeight};video.removeAttribute('src');video.load();if(error||!Number.isFinite(result.duration)||result.duration<=0||result.duration>86400)reject(new Error('Videolänge konnte nicht ermittelt werden. Bitte direkte Videodatei und Erreichbarkeit prüfen.'));else resolve(result);};
  const timer=setTimeout(()=>done(true),8000);video.onloadedmetadata=()=>done(false);video.onerror=()=>done(true);video.src=src;
 });if(videoMetadataCache.size>=100)videoMetadataCache.delete(videoMetadataCache.keys().next().value);videoMetadataCache.set(src,task);task.catch(()=>videoMetadataCache.delete(src));return task;
}
async function selectedVideoDurations(assets){
 const durations={},videos=assets.filter(a=>a.type==='video');let index=0;
 await Promise.all(Array.from({length:Math.min(4,videos.length)},async()=>{while(index<videos.length){const asset=videos[index++];try{durations[asset.id]=(await probeVideoMetadata(asset.src)).duration;}catch{const known=Number(asset.metadata?.duration||asset.metadata?.length);if(known>0&&known<=86400)durations[asset.id]=known;}}}));return durations;
}
function captureEditorVideoDurations(canvas){
 for(const video of canvas.querySelectorAll('.canvas-element video')){const node=video.closest('[data-editor-element]'),id=node?.dataset.editorElement,source=state.editorElements.find(e=>e.id===id)?.src;
  const loaded=()=>{const element=state.editorElements.find(e=>e.id===id);if(!node?.isConnected||!element||element.type!=='video'||element.src!==source||!Number.isFinite(video.duration)||video.duration<=0||video.duration>86400||Math.abs(Number(element.durationSeconds||0)-video.duration)<.001)return;element.durationSeconds=Math.round(video.duration*1000)/1000;scheduleSlideAutosave({immediate:true,successMessage:'Videolänge wurde übernommen.'});};
  if(video.readyState>=1)loaded();else video.addEventListener('loadedmetadata',loaded,{once:true});
 }
}
let eventAdvertisingVideoDraft=null,eventAdvertisingVideoGeneration=0,eventAdvertisingVideoTimer,eventAdvertisingVideoDurationManual=false;
function setEventAdvertisingVideo(value){
 eventAdvertisingVideoGeneration++;eventAdvertisingVideoDurationManual=Boolean(value?.durationSeconds);eventAdvertisingVideoDraft=value?{...value}:null;document.querySelector('#event-advertising-video-url').value=value?.src||'';document.querySelector('#event-advertising-video-duration').value=value?.durationSeconds||'';syncEventVideoTrim();renderEventAdvertisingVideo(false);
}
function collectEventAdvertisingVideo(){
 const src=document.querySelector('#event-advertising-video-url').value.trim();if(!src)return null;if(/^(www\.|m\.)?youtube\.com$|^(www\.)?youtube-nocookie\.com$|^youtu\.be$/.test((()=>{try{return new URL(src).hostname;}catch{return '';}})())&&!youtubeVideoId(src))throw new Error('Bitte einen gültigen YouTube-Video-Link verwenden, keinen Kanal oder eine Playlist.');if(/^(www\.)?vimeo\.com$|^player\.vimeo\.com$/.test((()=>{try{return new URL(src).hostname;}catch{return '';}})())&&!vimeoVideo(src))throw new Error('Bitte einen gültigen Vimeo-Video-Link verwenden, keine Profil- oder Übersichtsseite.');const durationSeconds=Number(document.querySelector('#event-advertising-video-duration').value);if(!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>86400)throw new Error('Bitte die Ermittlung der Videolänge abwarten oder eine gültige Quelldauer eintragen.');const trimStart=Number(document.querySelector('#event-video-trim-start-value').value),trimEnd=Number(document.querySelector('#event-video-trim-end-value').value);if(!Number.isFinite(trimStart)||!Number.isFinite(trimEnd)||trimStart<0||trimEnd<=trimStart||trimEnd>durationSeconds)throw new Error('Bitte einen gültigen Videoausschnitt wählen: Start vor Ende, innerhalb der Quelldauer.');return {...(eventAdvertisingVideoDraft||{}),src,durationSeconds,trimStart,trimEnd};
}
function renderEventAdvertisingVideo(probe=true){
 syncEventVideoTrim();
 const src=document.querySelector('#event-advertising-video-url').value.trim(),video=document.querySelector('#event-advertising-video-preview'),status=document.querySelector('#event-advertising-video-status');video.hidden=!src||embeddedVideo(src);
 const youtubePreview=document.querySelector('#event-advertising-youtube-preview');youtubePreview.hidden=!embeddedVideo(src);youtubePreview.replaceChildren();
 if(youtubeVideoId(src)){video.pause();video.removeAttribute('src');video.load();youtubePreview.innerHTML=youtubeVideoMarkup({...eventAdvertisingVideoDraft,mediaFit:'contain'},src);status.textContent='YouTube-Video: Bitte die Videolänge in Sekunden eintragen (z. B. 80). Die Länge kann ohne Anbieter-API nicht automatisch ermittelt werden. Nur zur Einbettung freigegebene Videos können abgespielt werden.';return;}
 if(vimeoVideo(src)){video.pause();video.removeAttribute('src');video.load();youtubePreview.innerHTML=embeddedVideoMarkup({...eventAdvertisingVideoDraft,mediaFit:'contain'},src);status.textContent='Vimeo-Video: Quelldauer wird vom eingebetteten Player ermittelt. Falls der Anbieter nicht antwortet, die Dauer manuell eintragen. Das Video muss zur Einbettung freigegeben sein.';return;}
 if(!src){video.removeAttribute('src');video.load();status.textContent='Das Bild bleibt im Kalender erhalten. Ein Werbevideo ersetzt es nur im Medienplatzhalter der Werbung.';return;}
 if(video.getAttribute('src')!==src)video.src=src;
 if(!probe){status.textContent='Die Werbelaufzeit entspricht dem Video bzw. seinem ausgewählten Ausschnitt.';return;}
 const generation=eventAdvertisingVideoGeneration;status.textContent='Videolänge wird ermittelt …';probeVideoMetadata(src).then(meta=>{if(generation!==eventAdvertisingVideoGeneration||document.querySelector('#event-advertising-video-url').value.trim()!==src)return;document.querySelector('#event-advertising-video-duration').value=Math.round(meta.duration*1000)/1000;syncEventVideoTrim();const start=Number(eventAdvertisingVideoDraft?.trimStart||0),end=Number(eventAdvertisingVideoDraft?.trimEnd)||meta.duration;status.textContent='Automatische Werbelaufzeit: '+Math.round((end-start)*1000)/1000+' Sekunden. Das Video nutzt den Bildplatzhalter der Werbevorlage.';}).catch(error=>{if(generation===eventAdvertisingVideoGeneration)status.textContent=error.message+' Die Quelldauer kann ersatzweise manuell eingetragen werden.';});
}
document.querySelector('#event-advertising-video-url').addEventListener('input',()=>{eventAdvertisingVideoGeneration++;eventAdvertisingVideoDurationManual=false;eventAdvertisingVideoDraft=null;document.querySelector('#event-advertising-video-duration').value='';document.querySelector('#event-advertising-video-preview').pause();document.querySelector('#event-advertising-youtube-preview').replaceChildren();syncEventVideoTrim();clearTimeout(eventAdvertisingVideoTimer);eventAdvertisingVideoTimer=setTimeout(()=>renderEventAdvertisingVideo(),350);});
document.querySelector('#event-advertising-video-select').addEventListener('click',async()=>{try{if(kioskyRuntime.platform==='standalone')await refreshMedia();openMediaLibrary(asset=>{const metadata=asset.metadata||{},reference=String(asset.src||'').startsWith('data:')?runtimeUrl(kioskyRuntime.apiBaseUrl,'/media/library/'+encodeURIComponent(asset.id)):asset.src;setEventAdvertisingVideo({src:new URL(reference,window.location.href).href,mediaAssetId:asset.id,durationSeconds:Number(metadata.duration||metadata.length)||0,trimStart:Number(metadata.trimStart)||0,...(metadata.trimEnd!=null?{trimEnd:Number(metadata.trimEnd)}:{})});renderEventAdvertisingVideo();},'video','Werbevideo auswählen oder hochladen');}catch(error){showToast(error.message);}});
function syncEventVideoTrim(){
 const src=document.querySelector('#event-advertising-video-url').value.trim(),duration=Number(document.querySelector('#event-advertising-video-duration').value),valid=Boolean(src)&&Number.isFinite(duration)&&duration>0&&duration<=86400,box=document.querySelector('#event-video-trim-controls');
 box.disabled=!valid;document.querySelector('#event-video-trim-length').textContent=valid?'':'Zuerst ein Video wählen und die Quelldauer ermitteln oder eintragen.';if(!valid)return;
 const step=youtubeVideoId(src)?1:.001,gap=Math.min(step,duration),previous=eventAdvertisingVideoDraft||{};
 let start=Number(previous.trimStart)||0,end=previous.trimEnd==null||Math.abs(Number(previous.trimEnd)-Number(previous.durationSeconds))<.001?duration:Number(previous.trimEnd);end=Math.min(duration,Number.isFinite(end)&&end>0?end:duration);start=Math.max(0,Math.min(start,end-gap));
 eventAdvertisingVideoDraft={...previous,src,durationSeconds:duration,trimStart:start,trimEnd:end};
 for(const [name,value] of [['start',start],['end',end]])for(const suffix of ['', '-value']){const input=document.querySelector('#event-video-trim-'+name+suffix);input.max=duration;input.step=step;input.value=String(Math.round(value*1000)/1000);}
 const label=value=>Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0')+(value%1?','+String(Math.round(value%1*1000)).padStart(3,'0'):'');
 document.querySelector('#event-video-trim-length').textContent='Ausgewählt: '+label(start)+'–'+label(end)+' · Werbelaufzeit: '+Math.round((end-start)*1000)/1000+' Sekunden';
}
function changeEventVideoTrim(name,value,seek=true){
 if(!eventAdvertisingVideoDraft)return;const duration=Number(document.querySelector('#event-advertising-video-duration').value),gap=Math.min(youtubeVideoId(eventAdvertisingVideoDraft.src)?1:.001,duration);let number=Number(value);if(!Number.isFinite(number))return;
 if(youtubeVideoId(eventAdvertisingVideoDraft.src))number=Math.round(number);
 eventAdvertisingVideoDraft[name==='start'?'trimStart':'trimEnd']=name==='start'?Math.max(0,Math.min(number,eventAdvertisingVideoDraft.trimEnd-gap)):Math.min(duration,Math.max(number,eventAdvertisingVideoDraft.trimStart+gap));syncEventVideoTrim();
 const video=document.querySelector('#event-advertising-video-preview');if(seek&&video.readyState>=1&&!embeddedVideo(eventAdvertisingVideoDraft.src))try{video.currentTime=name==='start'?eventAdvertisingVideoDraft.trimStart:Math.max(eventAdvertisingVideoDraft.trimStart,eventAdvertisingVideoDraft.trimEnd-.05);}catch{}
}
for(const name of ['start','end'])for(const suffix of ['', '-value']){const input=document.querySelector('#event-video-trim-'+name+suffix);input.addEventListener('input',()=>changeEventVideoTrim(name,input.value));input.addEventListener('change',()=>{if(embeddedVideo(document.querySelector('#event-advertising-video-url').value))renderEventAdvertisingVideo(false);});}
document.querySelector('#event-advertising-video-duration').addEventListener('input',()=>{eventAdvertisingVideoDurationManual=true;syncEventVideoTrim();});
document.querySelector('#event-advertising-video-duration').addEventListener('change',()=>renderEventAdvertisingVideo(false));
document.querySelector('#event-video-trim-reset').addEventListener('click',()=>{if(!eventAdvertisingVideoDraft)return;eventAdvertisingVideoDraft.trimStart=0;eventAdvertisingVideoDraft.trimEnd=Number(document.querySelector('#event-advertising-video-duration').value);syncEventVideoTrim();renderEventAdvertisingVideo(false);});
document.querySelector('#event-video-trim-preview').addEventListener('click',()=>{if(!eventAdvertisingVideoDraft)return;if(embeddedVideo(eventAdvertisingVideoDraft.src)){document.querySelector('#event-advertising-youtube-preview').innerHTML=embeddedVideoMarkup({...eventAdvertisingVideoDraft,mediaFit:'contain',showControls:true},eventAdvertisingVideoDraft.src,true);return;}const video=document.querySelector('#event-advertising-video-preview');try{video.currentTime=eventAdvertisingVideoDraft.trimStart;video.play().catch(()=>showToast('Videovorschau konnte nicht gestartet werden.'));}catch{showToast('Bitte warten, bis die Videovorschau geladen ist.');}});
const eventVideoPreview=document.querySelector('#event-advertising-video-preview');
eventVideoPreview.addEventListener('loadedmetadata',()=>{if(eventAdvertisingVideoDraft)try{eventVideoPreview.currentTime=eventAdvertisingVideoDraft.trimStart||0;}catch{}});
eventVideoPreview.addEventListener('timeupdate',()=>{const clip=eventAdvertisingVideoDraft;if(!clip||eventVideoPreview.paused)return;if(eventVideoPreview.currentTime<clip.trimStart||eventVideoPreview.currentTime>=clip.trimEnd)try{eventVideoPreview.currentTime=clip.trimStart;}catch{}});
document.addEventListener('kiosky-vimeo-duration',event=>{
 const frame=event.target,duration=event.detail?.duration;if(!frame?.isConnected||frame.dataset?.kioskyVideo!=='vimeo'||typeof duration!=='number'||!Number.isFinite(duration)||duration<=0||duration>86400)return;
 const input=document.querySelector('#event-advertising-video-url'),preview=document.querySelector('#event-advertising-youtube-preview iframe');
 if(frame===preview&&document.querySelector('#event-dialog').open&&vimeoVideo(input.value)){
  const source=vimeoVideo(input.value),actual=vimeoVideo(frame.src);if(source.id!==actual?.id||source.hash!==actual?.hash)return;
  if(eventAdvertisingVideoDurationManual&&Number(document.querySelector('#event-advertising-video-duration').value)>0)return;document.querySelector('#event-advertising-video-duration').value=Math.round(duration*1000)/1000;syncEventVideoTrim();document.querySelector('#event-advertising-video-status').textContent='Vimeo-Quelldauer: '+Math.round(duration*1000)/1000+' Sekunden. Der gewählte Ausschnitt bestimmt die Werbelaufzeit.';return;
 }
 if(!document.querySelector('#slide-dialog').open)return;
 const node=frame.closest('.canvas-element[data-editor-element]'),element=node&&state.editorElements.find(e=>e.id===node.dataset.editorElement);if(!element||element.type!=='video')return;const source=vimeoVideo(element.src),actual=vimeoVideo(frame.src);if(!source||source.id!==actual?.id||source.hash!==actual?.hash||Number(element.durationSeconds)>0)return;element.durationSeconds=Math.round(duration*1000)/1000;scheduleSlideAutosave({immediate:true,successMessage:'Vimeo-Videolänge wurde übernommen.'});
});
document.addEventListener('kiosky-vimeo-error',event=>{if(event.target===document.querySelector('#event-advertising-youtube-preview iframe')&&document.querySelector('#event-dialog').open)document.querySelector('#event-advertising-video-status').textContent='Vimeo konnte nicht geladen werden. Einbettungsfreigabe, Browser-Wiedergabe und Erreichbarkeit prüfen; die Quelldauer kann manuell eingetragen werden.';});
document.querySelector('#event-advertising-video-clear').addEventListener('click',()=>{clearTimeout(eventAdvertisingVideoTimer);setEventAdvertisingVideo(null);});
document.querySelector('#event-dialog').addEventListener('close',event=>{if(event.target.open)return;eventAdvertisingVideoGeneration++;clearTimeout(eventAdvertisingVideoTimer);const video=document.querySelector('#event-advertising-video-preview');video.pause();video.removeAttribute('src');video.load();document.querySelector('#event-advertising-youtube-preview').replaceChildren();});


// ParkPay: configuration is admin-only; the event editor sees only its cached catalog and mappings.
let parkpayEditing=null,parkpayLoaded=false,parkpayObserved=null;
const parkpayInput=name=>document.getElementById('event-parkpay-'+name);
function renderParkPayConfig(v){document.getElementById('parkpay-enabled').checked=!!v.enabled;document.getElementById('parkpay-url').value=v.baseUrl||'';document.getElementById('parkpay-key').value='';document.getElementById('parkpay-key-status').textContent=v.hasKey?'Schlüssel ist geschützt gespeichert.':'Noch kein verwendbarer Schlüssel gespeichert.';document.getElementById('parkpay-config-status').textContent=v.catalogAt?'Katalog geprüft: '+new Date(v.catalogAt).toLocaleString('de-DE')+' · '+v.pending+' Nachrichten ausstehend':'Noch kein bestätigter Katalog. Verbindung speichern und prüfen.';}
async function loadParkPayConfig(){try{renderParkPayConfig(await apiRequest('/api/integrations/parkpay'));}catch(e){document.getElementById('parkpay-config-status').textContent=e.message;}}
document.getElementById('parkpay-config-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const input={enabled:document.getElementById('parkpay-enabled').checked,baseUrl:document.getElementById('parkpay-url').value,apiKey:document.getElementById('parkpay-key').value};renderParkPayConfig(await apiRequest('/api/integrations/parkpay',{method:'PUT',body:JSON.stringify(input)}));showToast('ParkPay-Verbindung gespeichert.');}catch(error){showToast(error.message);}finally{document.getElementById('parkpay-key').value='';button.disabled=false;}});
document.getElementById('parkpay-test').addEventListener('click',async e=>{e.currentTarget.disabled=true;try{renderParkPayConfig(await apiRequest('/api/integrations/parkpay/test',{method:'POST',body:'{}'}));showToast('ParkPay-Katalog erfolgreich geprüft.');}catch(error){document.getElementById('parkpay-config-status').textContent=error.message;}finally{document.getElementById('parkpay-test').disabled=false;}});
function parkpayShowFields(){document.getElementById('event-parkpay-fields').hidden=!parkpayInput('selected').checked;}
parkpayInput('selected').addEventListener('change',()=>{if(parkpayInput('selected').checked&&!parkpayInput('startsAt').value){const date=document.querySelector('#event-date').value;parkpayInput('startsAt').value=date+'T'+(document.querySelector('#event-start').value||'00:00');parkpayInput('endsAt').value=date+'T'+(document.querySelector('#event-end').value||'23:59');}parkpayShowFields();});
async function openParkPayEditor(item,template=false){
 parkpayEditing=null;parkpayLoaded=false;parkpayObserved=null;document.getElementById('event-parkpay-resolve').hidden=true;const section=document.getElementById('event-parkpay');section.hidden=template||!licenseAllows('parkpay')||!licenseAllows('integrations')||!licenseAllows('events');if(section.hidden)return;
 let v;try{v=await apiRequest('/api/events/'+encodeURIComponent(item?.id||'new')+'/parkpay');parkpayLoaded=true;}catch(error){document.getElementById('event-parkpay-status').textContent=error.message;parkpayInput('selected').disabled=true;return;}
 parkpayEditing=v.offers?.find(o=>o.occurrenceId===item.id)||null;const o=parkpayEditing?.options||{};
 parkpayInput('selected').disabled=false;for(const k of ['selected','active'])parkpayInput(k).checked=o[k]===true;parkpayInput('followEventTimes').checked=o.followEventTimes!==false;
 for(const k of ['price','title','description','comment'])parkpayInput(k).value=o[k]||'';
 for(const k of ['startsAt','endsAt','bookingOpensAt','bookingClosesAt'])parkpayInput(k).value=eventLocalDateTime(o[k]||(k==='startsAt'?item?.eventStart:k==='endsAt'?item?.eventEnd:null)).slice(0,16);
 for(const [key,items] of [['locationId',v.catalog?.locations],['templateId',v.catalog?.templates]]){const select=parkpayInput(key);select.innerHTML='<option value="">ParkPay-Vorgabe</option>'+(items||[]).map(x=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</option>`).join('');if(o[key]&&!Array.from(select.options).some(x=>x.value===o[key]))select.add(new Option('Gespeicherte Zuordnung',o[key]));select.value=o[key]||'';select.disabled=Boolean(parkpayEditing?.revision);}
 const labels={disconnected:'Nicht verbunden',pending:'Ausstehend',synchronized:'Synchronisiert',inactive:'Inaktiv',error:'Fehler'};document.getElementById('event-parkpay-status').textContent=parkpayEditing?`${labels[parkpayEditing.status]||parkpayEditing.status} · Revision ${parkpayEditing.acceptedRevision}/${parkpayEditing.revision}${parkpayEditing.lastSuccessAt?' · '+new Date(parkpayEditing.lastSuccessAt).toLocaleString('de-DE'):''}${parkpayEditing.error?' · '+parkpayEditing.error:''}`:'Keine Übertragung ausgewählt. Aktivierte Parkangebote werden erst ab „Buchbar ab“ verkauft.';
 const links=document.getElementById('event-parkpay-links');links.replaceChildren();for(const [key,label] of [['bookingUrl','Buchungslink öffnen'],['displayUrl','ParkPay-Informationsseite'],['adminUrl','ParkPay-Verwaltung']]){const value=parkpayEditing?.remote?.[key];if(!value)continue;const a=document.createElement('a');a.textContent=label;a.href=value;a.target='_blank';a.rel='noopener noreferrer';a.className='button button-secondary';links.append(a);}
 if(parkpayEditing?.remote?.bookingUrl){const b=document.createElement('button');b.type='button';b.className='button button-secondary';b.textContent='Buchungslink kopieren';b.onclick=()=>navigator.clipboard.writeText(parkpayEditing.remote.bookingUrl).then(()=>showToast('Link kopiert.')).catch(()=>showToast('Link über den Buchungsbutton kopieren.'));links.append(b);}
 for(const action of ['retry','reconcile'])document.getElementById('event-parkpay-'+action).hidden=!parkpayEditing;parkpayShowFields();
}
function collectParkPayEvent(){
 if(!parkpayLoaded||document.getElementById('event-parkpay').hidden)return {};if(!parkpayInput('selected').checked)return parkpayEditing?{parkpay:{selected:false}}:{};
 const p={selected:true,active:parkpayInput('active').checked,followEventTimes:parkpayInput('followEventTimes').checked};
 for(const k of ['price','title','locationId','templateId'])p[k]=parkpayInput(k).value;
 for(const k of ['description','comment']){const value=parkpayInput(k).value;if(value||parkpayEditing?.options?.[k]!==undefined)p[k]=value;}
 for(const k of ['startsAt','endsAt','bookingOpensAt','bookingClosesAt']){const v=parkpayInput(k).value;p[k]=v?eventTimestamp(v.slice(0,10),v.slice(11)):null;}
 return {parkpay:p};
}
for(const action of ['retry','reconcile'])document.getElementById('event-parkpay-'+action).addEventListener('click',async e=>{e.currentTarget.disabled=true;try{const id=document.getElementById('event-id').value;const checked=await apiRequest('/api/events/'+encodeURIComponent(id)+'/parkpay/'+action,{method:'POST',body:'{}'});await openParkPayEditor(state.events.find(ev=>ev.id===id));parkpayObserved=checked.observed||null;document.getElementById('event-parkpay-resolve').hidden=action!=='reconcile'||!parkpayObserved||parkpayObserved.state==='deleted'||state.currentUser?.role!=='admin';showToast(action==='retry'?'Erneut für den Hintergrundversand vorgemerkt.':'Abgleich gespeichert. Konflikte werden nicht automatisch überschrieben.');}catch(error){showToast(error.message);}finally{document.getElementById('event-parkpay-'+action).disabled=false;}});

document.getElementById('event-parkpay-resolve').addEventListener('click',async()=>{if(!parkpayObserved||!confirm('Den gespeicherten lokalen Stand mit einer neuen Revision an ParkPay senden? Vorher Änderungen im Editor speichern. Bestehende Tickets bleiben erhalten.'))return;try{const id=document.getElementById('event-id').value;await apiRequest('/api/events/'+encodeURIComponent(id)+'/parkpay/resolve',{method:'POST',body:JSON.stringify({useLocal:true,observedRevision:parkpayObserved.revision})});await openParkPayEditor(state.events.find(ev=>ev.id===id));showToast('Neue Revision für den Versand vorgemerkt.');}catch(error){showToast(error.message);}});

})();
