import { getCurrentWindow } from "@tauri-apps/api/window";
import { LogicalSize, LogicalPosition } from "@tauri-apps/api/dpi";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Note } from "../store/types";

/** Yönetici penceresini getir */
export function getManagerWindow() {
  return getCurrentWindow();
}

/** Not penceresi aç veya öne getir */
export async function openNoteWindow(note: Note): Promise<void> {
  const label = `note-${note.id}`;

  // Zaten açıksa (gizli dahil) görünür yap ve öne getir
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    await existing.show();
    await existing.setFocus();
    return;
  }

  // Yeni pencere oluştur — koordinatlar logical piksel
  new WebviewWindow(label, {
    url: `index.html#note/${note.id}`,
    title: note.title || "Not",
    width: note.win.w,
    height: note.win.h,
    x: note.win.x,
    y: note.win.y,
    decorations: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: note.pinned,
    skipTaskbar: true,
    shadow: false,
  });
}

/** Not penceresini kapat */
export async function closeNoteWindow(noteId: string): Promise<void> {
  const label = `note-${noteId}`;
  const win = await WebviewWindow.getByLabel(label);
  if (win) await win.close();
}

/** Mevcut pencereye always-on-top toggle */
export async function setAlwaysOnTop(value: boolean): Promise<void> {
  const win = getCurrentWindow();
  await win.setAlwaysOnTop(value);
}

/** Mevcut pencereye opacity ayarla */
export async function setWindowOpacity(value: number): Promise<void> {
  console.log("opacity via CSS:", value);
}

/** Pencere konum/boyutunu logical piksel olarak kaydet */
export async function getWindowBounds() {
  const win = getCurrentWindow();
  const pos = await win.outerPosition();
  const size = await win.outerSize();
  const scale = await win.scaleFactor();
  const logPos = pos.toLogical(scale);
  const logSize = size.toLogical(scale);
  return {
    x: logPos.x,
    y: logPos.y,
    w: logSize.width,
    h: logSize.height,
  };
}

/** Pencereyi logical piksel ile konumlandır */
export async function setWindowBounds(win: Note["win"]): Promise<void> {
  const w = getCurrentWindow();
  await w.setPosition(new LogicalPosition(win.x, win.y));
  await w.setSize(new LogicalSize(win.w, win.h));
}
