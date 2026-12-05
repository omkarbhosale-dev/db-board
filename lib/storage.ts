import type { BoardDoc, ViewState } from "./types";
import { normalizeDoc } from "./model";

export const DOC_KEY = "dbboard.document.v2";
export const VIEW_KEY = "dbboard.view.v2";

export function loadDocument(): BoardDoc | null {
  if (typeof window === "undefined") return null;
  try {
    const current = window.localStorage.getItem(DOC_KEY);
    if (current) {
      const parsed = JSON.parse(current);
      if (parsed && typeof parsed === "object") return normalizeDoc(parsed);
    }
  } catch {
    // Ignore unreadable local state and start fresh.
  }
  return null;
}

export function saveDocument(doc: BoardDoc) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DOC_KEY, JSON.stringify(doc));
  } catch {
    // Storage can be full or blocked; the board still works in memory.
  }
}

export function loadView(): ViewState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ViewState>;
    if (
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      typeof parsed.z === "number" &&
      parsed.z >= 0.2 &&
      parsed.z <= 2.2
    ) {
      return { x: parsed.x, y: parsed.y, z: parsed.z };
    }
  } catch {
    // Fall through to a default camera.
  }
  return null;
}

export function saveView(view: ViewState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    // Ignore blocked storage.
  }
}

export function downloadFile(
  filename: string,
  contents: string,
  type = "text/plain;charset=utf-8",
) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(contents: string) {
  try {
    await navigator.clipboard.writeText(contents);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = contents;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}
