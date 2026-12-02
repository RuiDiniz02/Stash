import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVoiceNote, wallClockDate } from "../src/lib/voice.ts";
import { weeklyBriefing } from "../src/lib/briefing.ts";

const now = new Date("2026-12-02T10:00:00Z");

test("Portuguese voice dates respect Lisbon time and keep ordinary notes unscheduled", () => {
  assert.equal(parseVoiceNote("Lembrar de enviar o orçamento amanhã às nove", "Europe/Lisbon", now).due_at, "2026-12-03T09:00:00.000Z");
  assert.equal(parseVoiceNote("Enviar o orçamento sexta-feira às 14h30", "Europe/Lisbon", now).due_at, "2026-12-04T14:30:00.000Z");
  assert.equal(parseVoiceNote("Recorda-me daqui a vinte minutos", "Europe/Lisbon", now).due_at, "2026-12-02T10:20:00.000Z");
  assert.equal(parseVoiceNote("Guardar as ideias para o próximo vídeo", "Europe/Lisbon", now).due_at, null);
  assert.throws(() => parseVoiceNote("Lembrar de enviar orçamento", "Europe/Lisbon", now), /Para quando/);
  assert.throws(() => parseVoiceNote("Hoje às nove", "Europe/Lisbon", now), /já passou/);
});

test("Voice dates handle summer offsets and reject nonexistent local times", () => {
  assert.equal(parseVoiceNote("Amanhã às nove", "Europe/Lisbon", new Date("2026-06-02T10:00:00Z")).due_at, "2026-06-03T08:00:00.000Z");
  assert.throws(() => wallClockDate({ year: 2027, month: 3, day: 28, hour: 1, minute: 30 }, "Europe/Lisbon"), /não existe/);
});

test("Weekly briefings include old recurring reminders, count every note, and skip completed tasks", () => {
  const task = { id: "daily", title: "Daily task", due_at: "2020-01-01T11:00:00Z", repeat: "daily", completed_at: null };
  const done = { ...task, id: "done", title: "Completed task", completed_at: now.toISOString() };
  const notes = Array.from({ length: 60 }, (_, i) => ({ id: String(i), title: `Idea ${i}`, body: null, is_pinned: i === 30, is_favorite: false, updated_at: now.toISOString() }));
  const result = weeklyBriefing({ notes, reminders: [task, done] }, "Europe/Lisbon", now);
  assert.equal(result.noteCount, 60);
  assert.equal(result.upcoming.length, 7);
  assert.equal(result.ideas[0].id, "30");
  assert(!result.text.includes("Completed task"));
  assert.equal(new Set(result.upcoming.map(item => item.at)).size, 7);
});
