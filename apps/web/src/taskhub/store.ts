import { create } from "zustand";
import { notifyNeeds } from "./notify";
import { TASKHUB_URL, th, type TaskDetail, type TasksPayload, type ThreadRefInput } from "./api";

interface Prefs {
  grouped: boolean;
  attention: boolean;
  panelOpen: boolean;
}
interface TaskHubState {
  /** null until the first attempt finishes. */
  online: boolean | null;
  data: TasksPayload | null;
  details: Record<string, TaskDetail>;
  prefs: Prefs;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
}

const PREFS_KEY = "taskhub:prefs";
const readPrefs = (): Prefs => {
  try {
    return {
      grouped: true,
      attention: false,
      panelOpen: true,
      ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}"),
    };
  } catch {
    return { grouped: true, attention: false, panelOpen: true };
  }
};

export const useTaskHub = create<TaskHubState>((set, get) => ({
  online: null,
  data: null,
  details: {},
  prefs: readPrefs(),
  setPref: (key, value) => {
    const prefs = { ...get().prefs, [key]: value };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    set({ prefs });
  },
}));

let started = false;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const watchedDetails = new Set<string>();

let openNeed: (taskGid: string, url: string | null) => void = (_gid, url) =>
  void (url && window.open(url, "_blank", "noopener"));
/** How a clicked notification opens its task. */
export function onNewNeeds(open: typeof openNeed) {
  openNeed = open;
}

export async function refreshTasks() {
  try {
    const data = await th<TasksPayload>("GET", "/tasks");
    useTaskHub.setState({ data, online: true });
    notifyNeeds(data, (gid, url) => openNeed(gid, url));
  } catch {
    useTaskHub.setState({ online: false });
  }
}

export async function refreshDetail(gid: string) {
  try {
    const d = await th<TaskDetail>("GET", `/tasks/${gid}`);
    useTaskHub.setState((s) => ({ details: { ...s.details, [gid]: d } }));
  } catch {}
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refreshTasks();
    for (const gid of watchedDetails) void refreshDetail(gid);
  }, 250);
}

/** Starts the one SSE connection and the first load. Safe to call from every hook. */
export function startTaskHub() {
  if (started || typeof EventSource === "undefined") return;
  started = true;
  void refreshTasks();
  const es = new EventSource(`${TASKHUB_URL}/events`);
  es.addEventListener("open", () => {
    useTaskHub.setState({ online: true });
    scheduleRefresh();
  });
  es.addEventListener("error", () => useTaskHub.setState({ online: false }));
  es.addEventListener("sync.status", (e) => {
    const sync = JSON.parse((e as MessageEvent<string>).data);
    useTaskHub.setState((s) => ({ online: true, data: s.data ? { ...s.data, sync } : s.data }));
  });
  for (const name of [
    "task.updated",
    "task.stage_changed",
    "mr.updated",
    "block.cleared",
    "suggestion.created",
    "service.updated",
    "run.updated",
  ])
    es.addEventListener(name, scheduleRefresh);
}

/** Keep a task's detail fresh while something on screen shows it. Returns the unwatch function. */
export function watchDetail(gid: string) {
  watchedDetails.add(gid);
  void refreshDetail(gid);
  return () => {
    watchedDetails.delete(gid);
  };
}

export async function resync() {
  await th("POST", "/sync").catch(() => undefined);
  await refreshTasks();
}

export async function focusThread(ref: ThreadRefInput) {
  await th("POST", "/focus", ref).catch(() => undefined);
}
