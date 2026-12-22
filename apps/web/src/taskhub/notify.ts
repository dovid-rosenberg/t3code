import { getClientSettings, updateClientSettings } from "~/hooks/useSettings";
import { hasDesktopNotifications } from "~/threadNotifications";
import type { TasksPayload } from "./api";
import { diffNeeds, type SeenNeeds } from "./needs.logic";

const SEEN_KEY = "taskhub:seen-needs";
/** More than this at once (the app was closed for a while) becomes one summary. */
const MAX_EACH = 3;

export const canNotify = () =>
  typeof Notification !== "undefined" &&
  Notification.permission === "granted" &&
  hasDesktopNotifications(getClientSettings().notificationMode);

/** Turns on T3's own notification setting, which also covers agents waiting for a reply. */
export async function enableNotifications() {
  if (typeof Notification === "undefined") return false;
  if ((await Notification.requestPermission()) !== "granted") return false;
  const mode = getClientSettings().notificationMode;
  if (!hasDesktopNotifications(mode))
    await updateClientSettings({
      notificationMode: mode === "sound" ? "notifications-and-sound" : "notifications",
    });
  return true;
}

function readSeen(): SeenNeeds | null {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** Mac notifications for needs that appeared since the last refresh, unless T3 is in front. */
export function notifyNeeds(
  data: TasksPayload,
  open: (taskGid: string, url: string | null) => void,
) {
  const { fresh, seen } = diffNeeds(readSeen(), data.needs);
  localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  if (fresh.length === 0 || !canNotify() || document.hasFocus()) return;
  const show = (title: string, body: string, tag: string, onClick?: () => void) => {
    // The tag makes a second open window replace the same notification instead of repeating it.
    const n = new Notification(title, { body, tag, silent: true });
    n.addEventListener("click", () => {
      n.close();
      window.focus();
      onClick?.();
    });
  };
  const taskName = (gid: string) => data.tasks.find((t) => t.gid === gid)?.name ?? "";
  if (fresh.length > MAX_EACH)
    show(
      `${fresh.length} new things need you`,
      fresh.map((n) => n.text).join("\n"),
      "taskhub:summary",
    );
  else
    for (const n of fresh)
      show(n.text, taskName(n.taskGid), `taskhub:${n.key}`, () => open(n.taskGid, n.url));
}
