"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useReminder } from "@/lib/data/reminders";
import { useStash } from "@/components/shell/stash-context";

export function ReminderTarget() {
  const params = useSearchParams();
  const pathname = usePathname();
  const raw = params.get("reminder");
  const id = raw && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(raw) ? raw : null;
  const reminder = useReminder(id);
  const { openReminder } = useStash();
  useEffect(() => {
    if (!raw || (id && !reminder.isSuccess && !reminder.isError)) return;
    if (reminder.isError) { toast.error("Couldn't open the reminder. Reload to try again."); return; }
    const data = reminder.data;
    if (data) openReminder({ id: data.id, title: data.title, notes: data.notes, entryId: data.entry_id, due_at: data.due_at, all_day: data.all_day, repeat: data.repeat });
    else toast("This reminder no longer exists.");
    const next = new URLSearchParams(window.location.search);
    next.delete("reminder");
    window.history.replaceState(null, "", `${pathname}${next.size ? `?${next}` : ""}`);
  }, [raw, id, reminder.data, reminder.isSuccess, reminder.isError, openReminder, pathname]);
  return null;
}
