import { addDays, addMonths, addWeeks, addYears } from "date-fns";
import type { Reminder } from "./types";

export interface BriefingNote {
  id: string; title: string | null; body: string | null; url: string | null;
  is_pinned: boolean; is_favorite: boolean; updated_at: string;
}
export interface BriefingData { notes: BriefingNote[]; reminders: Reminder[] }

export function weeklyBriefing(data: BriefingData, timeZone = "Europe/Lisbon", now = new Date()) {
  const end = addDays(now, 7);
  const open = data.reminders.filter((reminder) => !reminder.completed_at);
  const overdue = open.filter((reminder) => new Date(reminder.due_at) < now);
  const upcoming: { id: string; title: string; at: Date }[] = [];
  for (const reminder of open) {
    const first = new Date(reminder.due_at);
    let at = first;
    // Jump near today so a long-running daily reminder doesn't need thousands of steps.
    const unitDays = reminder.repeat === "daily" ? 1 : reminder.repeat === "weekly" ? 7 : reminder.repeat === "monthly" ? 31 : 366;
    let step = Math.max(0, Math.floor((now.getTime() - first.getTime()) / (unitDays * 86400000)) - 1);
    const advance = (n: number) => reminder.repeat === "daily" ? addDays(first, n) : reminder.repeat === "weekly" ? addWeeks(first, n) : reminder.repeat === "monthly" ? addMonths(first, n) : addYears(first, n);
    if (reminder.repeat !== "none") at = advance(step);
    while (at < end) {
      if (at >= now) upcoming.push({ id: reminder.id, title: reminder.title, at });
      if (reminder.repeat === "none") break;
      at = advance(++step);
    }
  }
  upcoming.sort((a, b) => a.at.getTime() - b.at.getTime());
  const formatter = new Intl.DateTimeFormat("pt-PT", { timeZone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const compact = (value: string, maximum: number) => {
    const text = value.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
    return text.length <= maximum ? text : `${text.slice(0, maximum).replace(/\s+\S*$/, "")}…`;
  };
  const parts = [`Aqui está o teu resumo do Stash para os próximos sete dias.`];
  if (overdue.length) {
    parts.push(`Tens ${overdue.length} lembrete${overdue.length === 1 ? " pendente" : "s pendentes"} com a data já passada.`);
    parts.push(...overdue.slice(0, 3).map((reminder) => compact(reminder.title, 140)));
  }
  if (upcoming.length) {
    parts.push(`Para os próximos dias, tens ${upcoming.length} tarefa${upcoming.length === 1 ? " marcada" : "s marcadas"}.`);
    parts.push(...upcoming.slice(0, 8).map((item) => `${formatter.format(item.at)}, ${compact(item.title, 150)}.`));
    if (upcoming.length > 8) parts.push(`Há mais ${upcoming.length - 8} ocorrências no calendário.`);
  } else parts.push("Não tens lembretes marcados para os próximos sete dias.");

  const ranked = [...data.notes].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || Number(b.is_favorite) - Number(a.is_favorite) || Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const ideas: { id: string; text: string }[] = [];
  const used = new Set<string>();
  for (const note of ranked) {
    const text = compact([note.title, note.body].filter(Boolean).join(". "), 240);
    if (!text || used.has(text)) continue;
    used.add(text);
    if (ideas.length < 8) ideas.push({ id: note.id, text });
  }
  parts.push(`Tens ${data.notes.length} ideia${data.notes.length === 1 ? " guardada" : "s guardadas"} fora do arquivo.`);
  if (ideas.length) {
    parts.push("Entre as ideias fixadas, favoritas e mais recentes, estas podem merecer a tua atenção.");
    parts.push(...ideas.map((idea) => idea.text));
  }
  return {
    text: parts.join("\n\n"),
    noteCount: data.notes.length,
    overdueCount: overdue.length,
    upcoming: upcoming.slice(0, 8).map((item) => ({ ...item, at: item.at.toISOString() })),
    ideas,
    generatedAt: now.toISOString(),
    mode: "automatic" as const,
  };
}
