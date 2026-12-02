export interface VoiceNote { text: string; due_at: string | null }

const NUMBERS: Record<string, number> = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezasseis: 16, dezessete: 17, dezassete: 17, dezoito: 18, dezanove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };
const DAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

export function timeZoneOrDefault(value: unknown) {
  const zone = typeof value === "string" ? value : "Europe/Lisbon";
  try { new Intl.DateTimeFormat("pt-PT", { timeZone: zone }).format(); } catch { throw new Error("Fuso horário inválido."); }
  return zone;
}

function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day"), hour: value("hour"), minute: value("minute") };
}

function utcParts(parts: ReturnType<typeof localParts>) {
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

/** Convert wall-clock time without depending on the hosting region, including daylight-saving changes. */
export function wallClockDate(parts: ReturnType<typeof localParts>, timeZone: string) {
  const target = utcParts(parts);
  let epoch = target;
  for (let attempt = 0; attempt < 3; attempt++) epoch += target - utcParts(localParts(new Date(epoch), timeZone));
  if (utcParts(localParts(new Date(epoch), timeZone)) !== target) throw new Error("Esta hora não existe na mudança de horário. Escolhe outra hora.");
  return new Date(epoch);
}

function spokenNumber(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  const pieces = text.split(/\s+e\s+/);
  return pieces.every((piece) => piece in NUMBERS) ? pieces.reduce((sum, piece) => sum + NUMBERS[piece], 0) : NaN;
}

export function parseVoiceNote(input: string, timeZone = "Europe/Lisbon", now = new Date()): VoiceNote {
  const text = input.trim().replace(/^(?:hey\s+)?stash[,\s]*/i, "");
  if (!text || text.length > 50000) throw new Error("Diz o que queres guardar, até 50 mil caracteres.");
  const normalized = text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const number = "(?:\\d+|[a-z]+(?: e [a-z]+)?)";
  const relative = normalized.match(new RegExp(`(?:daqui a|em) (${number}) (minutos?|horas?)\\b`));
  if (relative) {
    const count = spokenNumber(relative[1]);
    if (!Number.isFinite(count) || count <= 0 || count > 10000) throw new Error("Não percebi o intervalo. Tenta, por exemplo, daqui a vinte minutos.");
    return { text, due_at: new Date(now.getTime() + count * (relative[2].startsWith("hora") ? 3600000 : 60000)).toISOString() };
  }

  const today = localParts(now, timeZoneOrDefault(timeZone));
  const day = new Date(Date.UTC(today.year, today.month - 1, today.day));
  let explicitDay = false;
  let explicitDate = false;
  if (/\bdepois de amanha\b/.test(normalized)) { day.setUTCDate(day.getUTCDate() + 2); explicitDay = true; }
  else if (/\bamanha\b/.test(normalized)) { day.setUTCDate(day.getUTCDate() + 1); explicitDay = true; }
  else if (/\bhoje\b/.test(normalized)) explicitDay = true;

  const weekday = normalized.match(new RegExp(`\\b(${DAYS.join("|")})(?:-feira)?\\b`));
  if (weekday) {
    let delta = (DAYS.indexOf(weekday[1]) - day.getUTCDay() + 7) % 7;
    if (/\bproxim[ao]\b/.test(normalized) && delta === 0) delta = 7;
    day.setUTCDate(day.getUTCDate() + delta);
    explicitDay = true;
  }
  const calendarDate = normalized.match(/\bdia (\d{1,2})(?:[/-](\d{1,2})(?:[/-](\d{4}))?)?\b/);
  if (calendarDate) {
    const date = Number(calendarDate[1]);
    const month = calendarDate[2] ? Number(calendarDate[2]) : today.month;
    const year = calendarDate[3] ? Number(calendarDate[3]) : today.year;
    day.setUTCFullYear(year, month - 1, date);
    if (day.getUTCDate() !== date || day.getUTCMonth() !== month - 1) throw new Error("A data indicada não é válida.");
    explicitDay = true;
    explicitDate = true;
  }

  const clock = normalized.match(/\b(?:as|pelas) (\d{1,2})(?:[:h](\d{1,2}))?(?:\s*horas?)?\b/);
  const spokenClock = normalized.match(/\b(?:as|pelas) ([a-z]+(?: e (?:um|dois|tres|quatro|cinco|seis|sete|oito|nove))?)(?: (e meia|e um quarto|da tarde|da noite|da manha))?\b/);
  const wordClock = spokenClock && Number.isFinite(spokenNumber(spokenClock[1])) ? spokenClock : null;
  const noon = /\b(?:ao|a|as) meio[- ]dia\b/.test(normalized);
  const midnight = /\b(?:a|as) meia[- ]noite\b/.test(normalized);
  let hour = noon ? 12 : midnight ? 0 : clock ? Number(clock[1]) : wordClock ? spokenNumber(wordClock[1]) : 9;
  const minute = clock?.[2] ? Number(clock[2]) : wordClock?.[2] === "e meia" || /\b(?:as|pelas) \d+(?: horas?)? e meia\b/.test(normalized) ? 30 : wordClock?.[2] === "e um quarto" ? 15 : 0;
  if (/\bda (?:tarde|noite)\b/.test(normalized) && hour < 12 && !midnight) hour += 12;
  const wantsReminder = explicitDay || !!clock || !!wordClock || noon || midnight || /\b(lembr|recorda|lembrete|reminder)/.test(normalized);
  if (!wantsReminder) return { text, due_at: null };
  if (!explicitDay && !clock && !wordClock && !noon && !midnight) throw new Error("Para quando? Diz, por exemplo, amanhã às nove ou daqui a vinte minutos.");
  if (!Number.isFinite(hour) || hour < 0 || hour > 23 || minute > 59) throw new Error("Não percebi a hora. Tenta, por exemplo, amanhã às 14h30.");

  const at = () => wallClockDate({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour, minute }, timeZone);
  let due = at();
  if (due <= now) {
    if (explicitDate || /\bhoje\b/.test(normalized)) throw new Error("Essa hora já passou. Indica uma hora futura.");
    day.setUTCDate(day.getUTCDate() + (weekday ? 7 : 1));
    due = at();
  }
  return { text, due_at: due.toISOString() };
}
