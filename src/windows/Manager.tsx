import { useState, useEffect, useCallback } from "react";
import { Note, Settings, createNote } from "@/store/types";
import { loadNotes, saveNotes, loadSettings, saveSettings } from "@/store/persistence";
import { openNoteWindow, closeNoteWindow } from "@/lib/windows";
import { THEMES, ThemeName } from "@/themes/theme";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { save, open } from "@tauri-apps/plugin-dialog";

function getPreviewText(html: string): string {
  if (!html) return "";
  const stripped = html.replace(/<[^>]+>/g, " ");
  const txt = document.createElement("textarea");
  txt.innerHTML = stripped;
  return txt.value.replace(/\u00a0/g, " ").trim().replace(/\s+/g, " ").slice(0, 60);
}

export default function Manager() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [search, setSearch] = useState("");
  
  // Settings view states
  const [showSettings, setShowSettings] = useState(false);
  const [ntePath, setNtePath] = useState("");
  const [syncStatus, setSyncStatus] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");

  useEffect(() => {
    loadNotes().then((loadedNotes) => {
      setNotes(loadedNotes);
      // Reopen notes that were open
      loadedNotes.forEach((n) => {
        if (!n.deleted && n.isOpen) {
          openNoteWindow(n).catch(console.error);
        }
      });
    });
    loadSettings().then((s) => {
      setSettings(s);
      setNtePath(s.localNtePath);
    });
    invoke<boolean>("is_autostart_enabled")
      .then(setAutostartEnabled)
      .catch((err) => console.error("Autostart durumu okunamadi:", err));

    const unlisten = listen<{ id: string; title: string }>("note-title-changed", (event) => {
      setNotes((prev) =>
        prev.map((n) => (n.id === event.payload.id ? { ...n, title: event.payload.title } : n))
      );
    });
    return () => { unlisten.then((f) => f()); };
  }, []);

  const theme = settings ? THEMES[settings.theme] : THEMES.cappuccino;
  const activeNotes = notes.filter((n) => !n.deleted);
  const filtered = activeNotes.filter(
    (n) =>
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.contentHtml.toLowerCase().includes(search.toLowerCase())
  );

  const handleNewNote = useCallback(async () => {
    if (!settings) return;
    const note = createNote({
      paper: settings.defaultPaper,
      pinned: settings.alwaysOnTopDefault,
    });
    const updated = [...notes, note];
    setNotes(updated);
    await saveNotes(updated);
    await openNoteWindow(note);
  }, [notes, settings]);

  const handleOpenNote = useCallback(async (note: Note) => {
    const updated = notes.map((n) =>
      n.id === note.id ? { ...n, isOpen: true } : n
    );
    setNotes(updated);
    await saveNotes(updated);
    await openNoteWindow({ ...note, isOpen: true });
  }, [notes]);

  const handleRenameSave = async (noteId: string) => {
    const trimmed = renamingTitle.trim();
    const newTitle = trimmed || "İsimsiz Not";
    const updated = notes.map((n) =>
      n.id === noteId ? { ...n, title: newTitle } : n
    );
    setNotes(updated);
    await saveNotes(updated);
    await emit("note-title-changed", { id: noteId, title: newTitle });
    setRenamingId(null);
  };

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      const updated = notes.map((n) =>
        n.id === noteId ? { ...n, deleted: true, isOpen: false } : n
      );
      setNotes(updated);
      await saveNotes(updated);
      await closeNoteWindow(noteId);
    },
    [notes]
  );

  const handleThemeChange = useCallback(
    async (t: ThemeName) => {
      if (!settings) return;
      const updated = { ...settings, theme: t };
      setSettings(updated);
      await saveSettings(updated);
    },
    [settings]
  );

  const handleToggleAutostart = async () => {
    const nextState = !autostartEnabled;
    // Optimistik guncelleme - Arayuz aninda tepki verir!
    setAutostartEnabled(nextState);
    try {
      await invoke("set_autostart", { enable: nextState });
      setSyncStatus(nextState ? "Otomatik baslatma aktif edildi!" : "Otomatik baslatma devre disi birakildi.");
      setTimeout(() => setSyncStatus(""), 3000);
    } catch (err: any) {
      // Hata durumunda eski haline geri cevir
      setAutostartEnabled(!nextState);
      setSyncStatus("Autostart hatasi: " + err.message);
    }
  };

  // Settings operations
  const handleSaveNtePath = async () => {
    if (!settings) return;
    try {
      const updated = { ...settings, localNtePath: ntePath };
      setSettings(updated);
      await saveSettings(updated);
      
      // Reload notes from the new path
      const loaded = await loadNotes();
      setNotes(loaded);
      
      setSyncStatus("Dosya yolu basariyla guncellendi!");
      setTimeout(() => setSyncStatus(""), 3000);
    } catch (err: any) {
      setSyncStatus("Yol guncellenirken hata: " + err.message);
    }
  };

  // ZIP Backup & Restore Operations
  const handleZipBackup = async () => {
    if (!settings) return;
    setIsSyncing(true);
    setSyncStatus("Yedekleme konumu seciliyor...");

    try {
      const defaultZipName = `PostItPro_Yedek_${new Date().toISOString().slice(0, 10)}_${new Date().toTimeString().slice(0, 5).replace(":", "-")}.zip`;
      
      // Save dialog ac
      const selectedPath = await save({
        title: "Yedek ZIP Dosyasini Kaydet",
        defaultPath: defaultZipName,
        filters: [{
          name: "PostItPro Yedegi",
          extensions: ["zip"]
        }]
      });

      if (!selectedPath) {
        setSyncStatus("Yedekleme iptal edildi.");
        setIsSyncing(false);
        return;
      }

      setSyncStatus("ZIP arsivi olusturuluyor...");
      await invoke("backup_notes_to_zip", {
        ntePath: settings.localNtePath,
        zipPath: selectedPath
      });

      setSyncStatus("Yedekleme basariyla tamamlandi!");
      setTimeout(() => setSyncStatus(""), 4000);
    } catch (err: any) {
      setSyncStatus("Yedekleme hatasi: " + err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleZipRestore = async () => {
    if (!settings) return;
    setIsSyncing(true);
    setSyncStatus("Yedek ZIP dosyasi seciliyor...");

    try {
      // Open file dialog ac
      const selectedPath = await open({
        title: "Geri Yuklenecek Yedek ZIP Dosyasini Sec",
        multiple: false,
        directory: false,
        filters: [{
          name: "PostItPro Yedegi",
          extensions: ["zip"]
        }]
      });

      if (!selectedPath) {
        setSyncStatus("Geri yukleme iptal edildi.");
        setIsSyncing(false);
        return;
      }

      // Onay isteyelim
      const confirmOk = window.confirm("Mevcut notlarinizin uzerine yazilacak. Devam etmek istiyor musunuz?");
      if (!confirmOk) {
        setSyncStatus("Geri yukleme iptal edildi.");
        setIsSyncing(false);
        return;
      }

      setSyncStatus("Yedek aciliyor...");
      const restoredContent = await invoke<string>("restore_notes_from_zip", {
        zipPath: selectedPath,
        ntePath: settings.localNtePath
      });

      const restoredNotes = JSON.parse(restoredContent);
      setNotes(restoredNotes);
      
      setSyncStatus("Yedekten geri yukleme basariyla tamamlandi!");
      setTimeout(() => setSyncStatus(""), 4000);
    } catch (err: any) {
      setSyncStatus("Geri yukleme hatasi: " + err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  if (!settings) return null;

  return (
    <div
      className="flex flex-col h-screen text-sm select-none relative overflow-hidden"
      style={{ backgroundColor: theme.bg, color: theme.palette[0], fontFamily: "Inter, sans-serif" }}
    >
      {/* Baslik */}
      <div
        className="flex items-center justify-between px-4 py-3 border-b flex-shrink-0"
        style={{ borderColor: theme.ui + "40" }}
        data-tauri-drag-region
      >
        <div className="flex items-center gap-2">
          <span className="text-lg">&#128204;</span>
          <span className="font-semibold tracking-wide" style={{ color: theme.palette[1] }}>
            PostItPro
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            id="btn-settings"
            onClick={() => setShowSettings(true)}
            className="p-1.5 rounded-lg opacity-75 hover:opacity-100 transition-opacity"
            style={{ color: theme.palette[1] }}
            title="Ayarlar"
          >
            ⚙️
          </button>
          <button
            id="btn-new-note"
            onClick={handleNewNote}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
            style={{ backgroundColor: theme.ui, color: theme.bg }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = theme.uiHover)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = theme.ui)}
          >
            <span className="text-base leading-none">+</span>
            <span>Yeni Not</span>
          </button>
        </div>
      </div>

      {/* Arama */}
      <div className="px-4 py-2 flex-shrink-0">
        <input
          id="search-notes"
          type="text"
          placeholder="Ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-3 py-2 rounded-lg text-xs outline-none border transition-all"
          style={{
            backgroundColor: theme.ui + "20",
            borderColor: theme.ui + "40",
            color: theme.palette[0],
          }}
        />
      </div>

      {/* Not Listesi */}
      <div className="flex-1 overflow-y-auto px-4 py-1 space-y-1.5">
        {filtered.length === 0 && (
          <div className="text-center py-10 opacity-40 text-xs">
            {activeNotes.length === 0
              ? "Henuz not yok. + ile basla!"
              : "Sonuc bulunamadi."}
          </div>
        )}
        {filtered.map((note) => (
          <div
            key={note.id}
            className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer group transition-all"
            style={{ backgroundColor: theme.palette[note.colorIndex % 6] + "20" }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = theme.palette[note.colorIndex % 6] + "35")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = theme.palette[note.colorIndex % 6] + "20")}
            onClick={() => handleOpenNote(note)}
          >
            <div
              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ backgroundColor: theme.palette[note.colorIndex % 6] }}
            />
            <div className="flex-1 min-w-0">
              {renamingId === note.id ? (
                <input
                  type="text"
                  value={renamingTitle}
                  onChange={(e) => setRenamingTitle(e.target.value)}
                  onBlur={() => handleRenameSave(note.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRenameSave(note.id);
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                  className="px-1 py-0.5 text-xs rounded border outline-none bg-transparent w-[50%] font-medium"
                  style={{ borderColor: theme.ui, color: theme.palette[1] }}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <div
                  className="truncate text-xs font-medium group/title inline-flex items-center gap-1.5 cursor-pointer max-w-[50%]"
                  style={{ color: theme.palette[1] }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingId(note.id);
                    setRenamingTitle(note.title || "");
                  }}
                  title="İsmi değiştirmek için tıklayın"
                >
                  <span className="truncate">{note.title || "İsimsiz Not"}</span>
                  <span className="opacity-0 group-hover/title:opacity-60 transition-opacity text-3xs font-normal">✏️</span>
                </div>
              )}
              <div className="truncate text-xs opacity-60">
                {note.type === "checklist"
                  ? `${note.items?.filter((i: import("@/store/types").ChecklistItem) => i.checked).length ?? 0}/${note.items?.length ?? 0} tamamlandi`
                  : getPreviewText(note.contentHtml)}
              </div>
            </div>
            <button
              id={`btn-delete-${note.id}`}
              onClick={(e) => { e.stopPropagation(); handleDeleteNote(note.id); }}
              className="opacity-0 group-hover:opacity-60 hover:!opacity-100 transition-opacity text-xs px-1"
              style={{ color: theme.palette[4] }}
              title="Sil"
            >
              &#x2715;
            </button>
          </div>
        ))}
      </div>

      {/* Tema Secici */}
      <div
        className="px-4 py-3 border-t flex items-center gap-3 flex-shrink-0"
        style={{ borderColor: theme.ui + "40" }}
      >
        <span className="text-xs opacity-50">Tema:</span>
        {(["cappuccino", "matcha", "lavender", "espresso"] as ThemeName[]).map((t) => (
          <button
            key={t}
            id={`btn-theme-${t}`}
            onClick={() => handleThemeChange(t)}
            className="w-5 h-5 rounded-full border-2 transition-all"
            style={{
              backgroundColor: THEMES[t].palette[3],
              borderColor: settings.theme === t ? THEMES[t].palette[1] : "transparent",
              transform: settings.theme === t ? "scale(1.2)" : "scale(1)",
            }}
            title={THEMES[t].label}
          />
        ))}
        <div className="flex-1" />
        <span className="text-xs opacity-30">{activeNotes.length} not</span>
      </div>

      {/* AYARLAR SLIDE-OVER DRAWER */}
      <div
        className={`absolute inset-0 z-50 flex flex-col transition-transform duration-300 ${
          showSettings ? "translate-x-0" : "translate-x-full"
        }`}
        style={{ backgroundColor: theme.bg }}
      >
        {/* Ayarlar Baslik */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b flex-shrink-0"
          style={{ borderColor: theme.ui + "40" }}
        >
          <span className="font-semibold tracking-wide" style={{ color: theme.palette[1] }}>
            ⚙️ Ayarlar
          </span>
          <button
            onClick={() => { setShowSettings(false); setSyncStatus(""); }}
            className="p-1 rounded opacity-75 hover:opacity-100 font-bold"
            style={{ color: theme.palette[1] }}
          >
            &#x2715;
          </button>
        </div>

        {/* Ayarlar Icerik */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5 select-text">
          {/* Status Alert */}
          {syncStatus && (
            <div
              className="p-2.5 rounded-lg text-xs font-medium border text-center"
              style={{
                backgroundColor: theme.ui + "15",
                borderColor: theme.ui + "40",
                color: theme.palette[1]
              }}
            >
              {syncStatus}
            </div>
          )}

          {/* Local Storage (.nte) */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider opacity-60">Local Dosya Depolama (.nte)</h4>
            <div className="space-y-1">
              <label className="text-2xs opacity-50 block">Dosya Yolu:</label>
              <input
                type="text"
                value={ntePath}
                onChange={(e) => setNtePath(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none border"
                style={{
                  backgroundColor: theme.bg,
                  borderColor: theme.ui + "40",
                  color: theme.palette[0]
                }}
              />
            </div>
            <button
              onClick={handleSaveNtePath}
              className="w-full py-1.5 rounded-lg text-xs font-medium transition-all"
              style={{ backgroundColor: theme.ui, color: theme.bg }}
            >
              Dosya Yolunu Kaydet
            </button>
          </div>

          <hr style={{ borderColor: theme.ui + "20" }} />

          {/* Sistem Ayarlari (Otomatik Baslatma) */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider opacity-60">Sistem Ayarlari</h4>
            <div className="flex items-center gap-2.5 px-1 py-1">
              <input
                id="chk-autostart"
                type="checkbox"
                checked={autostartEnabled}
                onChange={handleToggleAutostart}
                className="w-4 h-4 rounded cursor-pointer accent-current"
                style={{ color: theme.ui }}
              />
              <label htmlFor="chk-autostart" className="text-xs cursor-pointer select-none font-medium" style={{ color: theme.palette[0] }}>
                Bilgisayar acildiginda otomatik baslat
              </label>
            </div>
          </div>

          <hr style={{ borderColor: theme.ui + "20" }} />

          {/* Varsayılan Kağıt Stili */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider opacity-60">Varsayılan Kağıt Stili</h4>
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {(["blank", "lined", "squared", "dotted"] as import("@/store/types").PaperStyle[]).map((p) => (
                <button
                  key={p}
                  id={`btn-setting-paper-${p}`}
                  onClick={async () => {
                    if (!settings) return;
                    const updated = { ...settings, defaultPaper: p };
                    setSettings(updated);
                    await saveSettings(updated);
                  }}
                  className="py-1.5 rounded-lg text-2xs font-medium border transition-all cursor-pointer"
                  style={{
                    backgroundColor: settings.defaultPaper === p ? theme.ui : "transparent",
                    color: settings.defaultPaper === p ? theme.bg : theme.palette[0],
                    borderColor: theme.ui + "40",
                  }}
                >
                  {p === "blank"
                    ? "Çizgisiz"
                    : p === "lined"
                    ? "Çizgili"
                    : p === "squared"
                    ? "Kareli"
                    : "Noktalı"}
                </button>
              ))}
            </div>
          </div>

          <hr style={{ borderColor: theme.ui + "20" }} />

          {/* ZIP Backup / Restore */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider opacity-60">Yedekleme ve Geri Yukleme</h4>
            <p className="text-2xs opacity-60 leading-relaxed">
              Notlarinizi yerel bir ZIP arsivi olarak bilgisayariniza kaydedebilir veya daha once aldiginiz bir yedekten tamamen geri yukleyebilirsiniz.
            </p>
            
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={handleZipBackup}
                disabled={isSyncing}
                className="py-2 rounded-lg text-xs font-medium transition-all"
                style={{ backgroundColor: theme.ui, color: theme.bg }}
              >
                Notlari Yedekle
              </button>
              <button
                onClick={handleZipRestore}
                disabled={isSyncing}
                className="py-2 rounded-lg text-xs font-medium transition-all border"
                style={{ borderColor: theme.ui, color: theme.palette[0] }}
              >
                Yedekten Yukle
              </button>
            </div>
            <div className="text-2xs opacity-40 text-center">
              Yedekler .zip formatinda saklanir ve `notes.nte` verisini icerir.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
