import { CrmProspect, CrmProspectAttachment, CrmProspectTemplate } from '../types';
import { buildTrackedCardapioUrl, renderCrmTemplate } from '../services/crmWhatsAppAdapter';
import { applyAttachmentToMessage } from './prospectAttachment';

export type ProspectScheduleMode = 'WINDOW' | 'INTERVAL';

export interface ProspectScheduleOptions {
  mode: ProspectScheduleMode;
  startDateYyyyMmDd: string;
  windowStartHHmm: string;
  windowEndHHmm: string;
  minIntervalMin: number;
  maxIntervalMin: number;
  dailyCap: number;
  alreadySentTodayCount?: number;
  skipSundays?: boolean;
  attachmentOverride?: CrmProspectAttachment | null;
  now?: Date;
  randomFn?: () => number;
}

export interface ScheduledProspectDraft {
  prospect: CrmProspect;
  template: CrmProspectTemplate;
  campanhaCodigo: string;
  mensagemRenderizada: string;
  agendadoParaIso: string;
  anexo?: CrmProspectAttachment;
}

function parseHHmmMinutes(hhmm: string, fallbackMinutes: number): number {
  const m = /^(\d{2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return fallbackMinutes;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallbackMinutes;
  return hh * 60 + mm;
}

function makeLocalDateAtMinutes(yyyyMmDd: string, totalMinutes: number): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
    : new Date();
  if (!m) base.setHours(0, 0, 0, 0);
  const hh = Math.floor(totalMinutes / 60);
  const mm = Math.floor(totalMinutes % 60);
  const dt = new Date(base.getTime());
  dt.setHours(hh, mm, 0, 0);
  return dt;
}

function formatDateKey(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function advanceDay(dateKey: string, skipSundays: boolean): string {
  const dt = makeLocalDateAtMinutes(dateKey, 0);
  do {
    dt.setDate(dt.getDate() + 1);
  } while (skipSundays && dt.getDay() === 0);
  return formatDateKey(dt);
}

export function buildProspectSchedule(
  prospects: CrmProspect[],
  templates: CrmProspectTemplate[],
  options: ProspectScheduleOptions
): ScheduledProspectDraft[] {
  if (prospects.length === 0 || templates.length === 0) return [];

  const rnd = options.randomFn || Math.random;
  const now = options.now || new Date();
  const skipSundays = Boolean(options.skipSundays);
  const dailyCap = Math.max(1, Math.floor(options.dailyCap || 20));
  const minInt = Math.max(1, Math.floor(options.minIntervalMin || 5));
  const maxInt = Math.max(minInt, Math.floor(options.maxIntervalMin || minInt));

  const winStartMin = parseHHmmMinutes(options.windowStartHHmm, 9 * 60);
  const rawWinEndMin = parseHHmmMinutes(options.windowEndHHmm, 18 * 60);
  const winEndMin = Math.max(winStartMin + 5, rawWinEndMin);

  let currentDayKey = options.startDateYyyyMmDd || formatDateKey(now);
  if (skipSundays && makeLocalDateAtMinutes(currentDayKey, 0).getDay() === 0) {
    currentDayKey = advanceDay(currentDayKey, true);
  }

  const todayKey = formatDateKey(now);
  let remainingForCurrentDay =
    currentDayKey === todayKey
      ? Math.max(0, dailyCap - Math.max(0, options.alreadySentTodayCount || 0))
      : dailyCap;

  if (remainingForCurrentDay === 0) {
    currentDayKey = advanceDay(currentDayKey, skipSundays);
    remainingForCurrentDay = dailyCap;
  }

  // Partition prospects into day buckets respecting dailyCap
  const dayBuckets: Array<{ dateKey: string; items: CrmProspect[] }> = [];
  let cursor = 0;
  while (cursor < prospects.length) {
    const take = Math.min(remainingForCurrentDay, prospects.length - cursor);
    dayBuckets.push({
      dateKey: currentDayKey,
      items: prospects.slice(cursor, cursor + take),
    });
    cursor += take;
    if (cursor < prospects.length) {
      currentDayKey = advanceDay(currentDayKey, skipSundays);
      remainingForCurrentDay = dailyCap;
    }
  }

  const drafts: ScheduledProspectDraft[] = [];
  let globalIdx = 0;

  for (let bIdx = 0; bIdx < dayBuckets.length; bIdx++) {
    const bucket = dayBuckets[bIdx];
    const isToday = bucket.dateKey === todayKey;
    const nowMin = now.getHours() * 60 + now.getMinutes() + 1;
    let effectiveStartMin = isToday ? Math.max(winStartMin, nowMin) : winStartMin;

    // If today's window already passed, push entire bucket to next valid day
    if (effectiveStartMin >= winEndMin) {
      const nextKey = advanceDay(bucket.dateKey, skipSundays);
      bucket.dateKey = nextKey;
      effectiveStartMin = winStartMin;
    }

    const count = bucket.items.length;
    const spanMin = Math.max(1, winEndMin - effectiveStartMin);

    if (options.mode === 'WINDOW') {
      const slotSize = spanMin / Math.max(1, count);
      for (let i = 0; i < count; i++) {
        const prospect = bucket.items[i];
        const template = templates[globalIdx % templates.length];
        globalIdx += 1;

        const baseOffset = i * slotSize + slotSize * 0.5;
        const jitterRange = slotSize * 0.25;
        const jitter = (rnd() * 2 - 1) * jitterRange;
        const targetMin = Math.min(
          winEndMin,
          Math.max(effectiveStartMin, Math.round(effectiveStartMin + baseOffset + jitter))
        );
        const scheduledDt = makeLocalDateAtMinutes(bucket.dateKey, targetMin);
        const linkCardapio = buildTrackedCardapioUrl(template.campanhaCodigo);
        const effectiveAnexo = options.attachmentOverride || template.anexo;
        const rendered = applyAttachmentToMessage(
          renderCrmTemplate(template.mensagem, {
            cliente: prospect.nome,
            linkCardapio,
          }),
          effectiveAnexo
        );

        drafts.push({
          prospect,
          template,
          campanhaCodigo: template.campanhaCodigo,
          mensagemRenderizada: rendered,
          agendadoParaIso: scheduledDt.toISOString(),
          ...(effectiveAnexo ? { anexo: effectiveAnexo } : {}),
        });
      }
    } else {
      // INTERVAL mode with randomized jitter [minInt, maxInt]
      let cursorMin = effectiveStartMin;
      let activeDateKey = bucket.dateKey;

      for (let i = 0; i < count; i++) {
        if (i > 0) {
          const step = minInt + Math.round(rnd() * (maxInt - minInt));
          cursorMin += step;
        }
        if (cursorMin > winEndMin) {
          activeDateKey = advanceDay(activeDateKey, skipSundays);
          cursorMin = winStartMin;
        }

        const prospect = bucket.items[i];
        const template = templates[globalIdx % templates.length];
        globalIdx += 1;

        const scheduledDt = makeLocalDateAtMinutes(activeDateKey, cursorMin);
        const linkCardapio = buildTrackedCardapioUrl(template.campanhaCodigo);
        const effectiveAnexo = options.attachmentOverride || template.anexo;
        const rendered = applyAttachmentToMessage(
          renderCrmTemplate(template.mensagem, {
            cliente: prospect.nome,
            linkCardapio,
          }),
          effectiveAnexo
        );

        drafts.push({
          prospect,
          template,
          campanhaCodigo: template.campanhaCodigo,
          mensagemRenderizada: rendered,
          agendadoParaIso: scheduledDt.toISOString(),
          ...(effectiveAnexo ? { anexo: effectiveAnexo } : {}),
        });
      }
    }
  }

  return drafts.sort(
    (a, b) => new Date(a.agendadoParaIso).getTime() - new Date(b.agendadoParaIso).getTime()
  );
}
