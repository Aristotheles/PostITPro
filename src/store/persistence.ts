import { load } from "@tauri-apps/plugin-store";
import { invoke } from "@tauri-apps/api/core";
import { Note, Settings, DEFAULT_SETTINGS } from "./types";

async function getStore() {
  return await load("postitpro.json", { autoSave: true, defaults: {} });
}

export async function loadSettings(): Promise<Settings> {
  const store = await getStore();
  const settings = await store.get<Settings>("settings");
  const merged = { ...DEFAULT_SETTINGS, ...settings };

  // Eger localNtePath bos ise default yolu al ve kaydet
  if (!merged.localNtePath) {
    try {
      const defaultPath = await invoke<string>("get_default_nte_path");
      merged.localNtePath = defaultPath;
      await store.set("settings", merged);
    } catch (err) {
      console.error("Default nte path alinamadi:", err);
    }
  }

  return merged;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const store = await getStore();
  await store.set("settings", settings);
}

export async function loadNotes(): Promise<Note[]> {
  const settings = await loadSettings();
  
  if (settings.localNtePath) {
    try {
      const content = await invoke<string>("read_nte_file", { path: settings.localNtePath });
      if (content && content.trim()) {
        const notes = JSON.parse(content);
        if (Array.isArray(notes)) {
          // Store'u da guncel tutalim
          const store = await getStore();
          await store.set("notes", notes);
          return notes;
        }
      }
    } catch (err) {
      console.warn("Local .nte dosyasi okunamadi, store'dan yukleniyor:", err);
    }
  }

  // Fallback to store
  const store = await getStore();
  const notes = await store.get<Note[]>("notes");
  const result = notes ?? [];

  // Local dosya yoksa ama yol varsa ilk defa olustur
  if (result.length > 0 && settings.localNtePath) {
    try {
      await invoke("save_nte_file", { path: settings.localNtePath, content: JSON.stringify(result, null, 2) });
    } catch (err) {
      console.error("Local .nte dosyasi olusturulamadi:", err);
    }
  }

  return result;
}

export async function saveNotes(notes: Note[]): Promise<void> {
  // Store'a kaydet
  const store = await getStore();
  await store.set("notes", notes);

  // Local .nte dosyasina kaydet
  const settings = await loadSettings();
  if (settings.localNtePath) {
    try {
      await invoke("save_nte_file", {
        path: settings.localNtePath,
        content: JSON.stringify(notes, null, 2)
      });
    } catch (err) {
      console.error("Local .nte dosyasina kaydedilemedi:", err);
    }
  }
}
