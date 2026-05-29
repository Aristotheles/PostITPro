import { useState, useEffect, useRef, useCallback } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { emit, listen } from "@tauri-apps/api/event";
import { Note, ChecklistItem, PaperStyle } from "@/store/types";
import { loadNotes, saveNotes, loadSettings } from "@/store/persistence";
import { getWindowBounds, setAlwaysOnTop, setWindowBounds } from "@/lib/windows";
import { THEMES, ThemeName } from "@/themes/theme";

function getNoteIdFromHash(): string | null {
  const match = window.location.hash.match(/^#note\/(.+)$/);
  return match ? match[1] : null;
}

export default function NoteWindow() {
  const noteId = getNoteIdFromHash();
  const [note, setNote] = useState<Note | null>(null);
  const [themeName, setThemeName] = useState<ThemeName>("cappuccino");
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [globalPaper, setGlobalPaper] = useState<PaperStyle>("blank");
  const [isDirty, setIsDirty] = useState(false);
  const [changeCounter, setChangeCounter] = useState(0);

  const editorRef = useRef<HTMLDivElement>(null);
  const saveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allNotesRef = useRef<Note[]>([]);

  useEffect(() => {
    allNotesRef.current = allNotes;
  }, [allNotes]);

  useEffect(() => {
    if (!noteId) return;
    Promise.all([loadNotes(), loadSettings()]).then(([notes, settings]) => {
      const found = notes.find((n: Note) => n.id === noteId);
      setAllNotes(notes);
      setThemeName(settings.theme);
      setGlobalPaper(settings.defaultPaper);
      if (found) {
        setNote(found);
        setWindowBounds(found.win).catch(console.error);
      }
    }).catch(console.error);
  }, [noteId]);

  // Başlık dış senkronizasyonu (Manager'dan gelen yeniden adlandırma)
  useEffect(() => {
    if (!noteId) return;
    const unlisten = listen<{ id: string; title: string }>("note-title-changed", (event) => {
      if (event.payload.id === noteId) {
        setNote((prev) => (prev ? { ...prev, title: event.payload.title } : null));
        setAllNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, title: event.payload.title } : n))
        );
      }
    });
    return () => { unlisten.then((f) => f()); };
  }, [noteId]);

  const theme = THEMES[themeName];
  const noteColor = note ? theme.palette[note.colorIndex % 6] : theme.palette[0];

  useEffect(() => {
    if (!note) return;
    const win = getCurrentWindow();
    let timeout: ReturnType<typeof setTimeout>;

    const savePos = async () => {
      const bounds = await getWindowBounds();
      updateNote({ win: bounds });
    };

    const unlistenMoved = win.onMoved(() => {
      clearTimeout(timeout);
      timeout = setTimeout(savePos, 500);
    });
    const unlistenResized = win.onResized(() => {
      clearTimeout(timeout);
      timeout = setTimeout(savePos, 500);
    });

    return () => {
      unlistenMoved.then((f) => f());
      unlistenResized.then((f) => f());
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id]);

  const updateNote = useCallback(
    async (changes: Partial<Note>) => {
      setIsDirty(true);
      setChangeCounter((c) => c + 1);
      setNote((prevNote) => {
        if (!prevNote) return null;
        const updated = { ...prevNote, ...changes, updatedAt: Date.now() };
        const updatedAll = allNotesRef.current.map((n) => (n.id === updated.id ? updated : n));
        setAllNotes(updatedAll);
        return updated;
      });
    },
    []
  );

  const handleSave = async () => {
    let latestContent = note?.contentHtml ?? "";
    if (note?.type === "text" && editorRef.current) {
      latestContent = editorRef.current.innerHTML;
    }
    setNote((prevNote) => {
      if (!prevNote) return null;
      const updated = { ...prevNote, contentHtml: latestContent, updatedAt: Date.now() };
      const latestAll = allNotesRef.current.map((n) => (n.id === updated.id ? updated : n));
      setAllNotes(latestAll);
      saveNotes(latestAll).then(() => {
        setIsDirty(false);
      }).catch(console.error);
      return updated;
    });
  };

  const handlePinToggle = async () => {
    if (!note) return;
    const pinned = !note.pinned;
    await setAlwaysOnTop(pinned);
    updateNote({ pinned });
  };

  const handleClose = async () => {
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    if (note) {
      let latestContent = note.contentHtml;
      if (note.type === "text" && editorRef.current) {
        latestContent = editorRef.current.innerHTML;
      }
      const updated = { ...note, contentHtml: latestContent, isOpen: false, updatedAt: Date.now() };
      const updatedAll = allNotesRef.current.map((n) => (n.id === updated.id ? updated : n));
      await saveNotes(updatedAll);
    }
    const win = getCurrentWindow();
    await win.close();
  };

  const handleColorChange = (idx: number) => updateNote({ colorIndex: idx });
  const handlePaperChange = (paper: PaperStyle) => updateNote({ paper });
  const handleOpacityChange = (opacity: number) => updateNote({ opacity });

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    updateNote({ title: newTitle });
    if (noteId) emit("note-title-changed", { id: noteId, title: newTitle }).catch(console.error);
  };

  const handleEditorBlur = () => {
    if (editorRef.current && note?.type === "text") {
      updateNote({ contentHtml: editorRef.current.innerHTML });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData.items;
    let containsImage = false;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        containsImage = true;
        const file = items[i].getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            if (event.target?.result) {
              const imgHtml = `<img src="${event.target.result}" style="max-width: 100%; border-radius: 8px; margin: 8px 0; box-shadow: 0 4px 12px rgba(0,0,0,0.15);" />`;
              document.execCommand("insertHTML", false, imgHtml);
              // Editor icerigi degistigi icin hemen kaydet
              if (editorRef.current) {
                updateNote({ contentHtml: editorRef.current.innerHTML });
              }
            }
          };
          reader.readAsDataURL(file);
        }
      }
    }

    if (containsImage) {
      e.preventDefault();
      return;
    }

    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
  };

  const formatCmd = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    editorRef.current?.focus();
  };

  const toggleItem = (id: string) => {
    if (!note?.items) return;
    updateNote({
      items: note.items.map((i: ChecklistItem) =>
        i.id === id ? { ...i, checked: !i.checked } : i
      ),
    });
  };

  const addItem = () => {
    if (!note) return;
    const newItem: ChecklistItem = {
      id: crypto.randomUUID(),
      text: "",
      checked: false,
    };
    updateNote({ items: [...(note.items ?? []), newItem] });
  };

  const updateItemText = (id: string, text: string) => {
    if (!note?.items) return;
    updateNote({
      items: note.items.map((i: ChecklistItem) =>
        i.id === id ? { ...i, text } : i
      ),
    });
  };

  const removeItem = (id: string) => {
    if (!note?.items) return;
    updateNote({ items: note.items.filter((i: ChecklistItem) => i.id !== id) });
  };

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 0) {
      const target = e.target as HTMLElement;
      if (
        target.tagName !== "BUTTON" &&
        target.tagName !== "INPUT" &&
        !target.closest("button") &&
        !target.closest("input")
      ) {
        getCurrentWindow().startDragging().catch((err) => {
          alert("Surukleme Hatasi: " + err);
        });
      }
    }
  };

  const handleEditorInput = () => {
    setIsDirty(true);
    setChangeCounter((c) => c + 1);
  };

  // Debounced Autosave Effect
  useEffect(() => {
    if (!isDirty || !note) return;

    const delayDebounce = setTimeout(async () => {
      let latestContent = note.contentHtml;
      if (note.type === "text" && editorRef.current) {
        latestContent = editorRef.current.innerHTML;
      }
      
      const updatedNote = { ...note, contentHtml: latestContent, updatedAt: Date.now() };
      const latestAll = allNotesRef.current.map((n) => (n.id === updatedNote.id ? updatedNote : n));
      
      try {
        await saveNotes(latestAll);
        setIsDirty(false);
      } catch (err) {
        console.error("Otomatik kaydetme hatası:", err);
      }
    }, 1500); // 1.5 saniye bekleme süresi

    return () => clearTimeout(delayDebounce);
  }, [changeCounter]);

  if (!note) return null;

  const bgOpacity = Math.round((note.opacity / 100) * 255)
    .toString(16)
    .padStart(2, "0");
  const noteColorWithOpacity = noteColor + bgOpacity;

  return (
    <div
      id="note-window"
      className="flex flex-col h-screen overflow-hidden rounded-xl relative"
      style={{
        backgroundColor: noteColorWithOpacity,
        color: theme.text,
        fontFamily: "Inter, sans-serif",
        boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
        border: `1px solid ${noteColor}80`,
        filter: `brightness(${note.brightness ?? 100}%)`,
      }}
    >
      <ResizeHandles />
      {/* Baslik seridi - surukleme bolgesi */}
      <div
        className="flex items-center gap-1.5 px-2 py-1.5 flex-shrink-0 select-none cursor-default"
        style={{ backgroundColor: "rgba(0, 0, 0, 0.08)", userSelect: "none" }}
        onMouseDown={handleHeaderMouseDown}
        data-tauri-drag-region
      >
        <button
          id="btn-pin-note"
          onClick={handlePinToggle}
          className="w-5 h-5 rounded-full flex items-center justify-center transition-all shadow-sm hover:scale-110 active:scale-95 cursor-pointer font-bold"
          style={{
            backgroundColor: note.pinned ? "#FFBD2E" : "rgba(255, 255, 255, 0.2)",
            border: `1px solid ${note.pinned ? "#D69E1E" : "rgba(255,255,255,0.3)"}`,
            color: note.pinned ? "#5C3E00" : theme.text,
            fontSize: "10px",
          }}
          title="Üstte Kal"
          data-tauri-drag-region-exclude
        >
          📌
        </button>
        <span
          className="flex-1 text-center text-xs font-semibold select-none opacity-80 pointer-events-none truncate px-4"
          style={{ color: theme.text }}
        >
          {note.title || "PostItPro"}
        </span>
        <button
          id="btn-header-close"
          onClick={handleClose}
          className="text-xs opacity-60 hover:opacity-100 transition-opacity px-2 font-bold"
          style={{ color: "#FF5F57" }}
          title="Kapat"
          data-tauri-drag-region-exclude
        >
          ✕
        </button>
      </div>

      {/* Format araclari */}
      <div
        className="flex items-center gap-0.5 px-2 py-1 border-b flex-shrink-0"
        style={{
          borderColor: theme.ui + "30",
          backgroundColor: noteColor + "30",
        }}
      >
        {note.type === "text" && (
          <>
            {(["bold", "italic", "underline"] as const).map((cmd) => (
              <button
                key={cmd}
                id={`btn-fmt-${cmd}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  formatCmd(cmd);
                }}
                className="w-6 h-6 rounded text-xs hover:bg-black/10 transition-colors flex items-center justify-center"
                style={{
                  color: theme.text,
                  fontStyle: cmd === "italic" ? "italic" : "normal",
                  fontWeight: cmd === "bold" ? "bold" : "normal",
                  textDecoration: cmd === "underline" ? "underline" : "none",
                }}
              >
                {cmd === "bold" ? "B" : cmd === "italic" ? "I" : "U"}
              </button>
            ))}
            <div
              className="w-px h-4 mx-1"
              style={{ backgroundColor: theme.ui + "40" }}
            />
            <button
              id="btn-fmt-highlight"
              onMouseDown={(e) => {
                e.preventDefault();
                formatCmd("backColor", noteColor + "99");
              }}
              className="w-6 h-6 rounded text-xs hover:bg-black/10 transition-colors flex items-center justify-center"
              title="Vurgula"
            >
              🎨
            </button>
            <button
              id="btn-fmt-clear"
              onMouseDown={(e) => {
                e.preventDefault();
                formatCmd("removeFormat");
              }}
              className="w-6 h-6 rounded text-xs hover:bg-black/10 transition-colors flex items-center justify-center opacity-50"
              title="Biçimi Temizle"
            >
              ✕
            </button>
            <div
              className="w-px h-4 mx-1"
              style={{ backgroundColor: theme.ui + "40" }}
            />
          </>
        )}

        {/* Word Madde Imi tarzında Türü Değiştir butonu */}
        <button
          id="btn-toggle-type"
          onClick={() => {
            const nextType = note.type === "text" ? "checklist" : "text";
            updateNote({ type: nextType });
          }}
          className="w-6 h-6 rounded text-xs hover:bg-black/10 transition-colors flex items-center justify-center font-bold"
          style={{ color: theme.text }}
          title={note.type === "checklist" ? "Metin Moduna Geç" : "Yapılacaklar Listesi Moduna Geç (Madde İmi)"}
        >
          ⋮☰
        </button>
      </div>

      {/* Icerik */}
      <div className="flex-1 overflow-y-auto relative">
        <PaperBackground paper={globalPaper} color={theme.text} />

        {/* Not İç Başlığı (Draggable Olmayan Gövdede) */}
        <div className="relative z-10 px-3 pt-2 pb-1">
          <input
            type="text"
            value={note.title}
            onChange={handleTitleChange}
            placeholder="Başlıksız Not..."
            className="w-full bg-transparent border-b outline-none text-xs font-bold px-1.5 py-1 transition-all placeholder:opacity-30"
            style={{
              color: theme.text,
              borderColor: theme.ui + "20"
            }}
          />
        </div>

        {note.type === "text" ? (
          <div
            id="note-editor"
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onBlur={handleEditorBlur}
            onInput={handleEditorInput}
            onPaste={handlePaste}
            dangerouslySetInnerHTML={{ __html: note.contentHtml }}
            className="relative z-10 p-3 pt-1 outline-none text-sm leading-relaxed"
            style={{ color: theme.text, minHeight: "calc(100% - 40px)" }}
          />
        ) : (
          <div className="relative z-10 p-3 space-y-1.5">
            {(note.items ?? []).map((item: ChecklistItem) => (
              <div key={item.id} className="flex items-center gap-2 group">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => toggleItem(item.id)}
                  className="rounded w-3.5 h-3.5 flex-shrink-0 cursor-pointer"
                  id={`check-${item.id}`}
                />
                <input
                  type="text"
                  value={item.text}
                  onChange={(e) => updateItemText(item.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addItem();
                  }}
                  className="flex-1 bg-transparent outline-none text-sm"
                  style={{
                    color: theme.text,
                    textDecoration: item.checked ? "line-through" : "none",
                    opacity: item.checked ? 0.5 : 1,
                  }}
                  placeholder="Madde ekle..."
                />
                <button
                  onClick={() => removeItem(item.id)}
                  className="opacity-0 group-hover:opacity-40 hover:!opacity-100 transition-opacity text-xs"
                >
                  &#x2715;
                </button>
              </div>
            ))}
            <button
              id="btn-add-item"
              onClick={addItem}
              className="text-xs opacity-40 hover:opacity-80 transition-opacity flex items-center gap-1 mt-1"
              style={{ color: theme.text }}
            >
              <span>+</span> Ekle
            </button>
          </div>
        )}
      </div>

      {/* Alt arac cubugu */}
      <div
        className="flex items-center gap-2 px-2 py-1.5 border-t flex-shrink-0"
        style={{
          borderColor: theme.ui + "30",
          backgroundColor: noteColor + "30",
        }}
      >
        {/* Renk secici */}
        <div className="flex gap-1">
          {theme.palette.map((color: string, idx: number) => (
            <button
              key={idx}
              id={`btn-color-${idx}`}
              onClick={() => handleColorChange(idx)}
              className="w-3.5 h-3.5 rounded-full border transition-transform"
              style={{
                backgroundColor: color,
                borderColor:
                  note.colorIndex === idx ? theme.text : "transparent",
                transform:
                  note.colorIndex === idx ? "scale(1.3)" : "scale(1)",
              }}
              title={`Renk ${idx + 1}`}
            />
          ))}
        </div>

        <div
          className="w-px h-3"
          style={{ backgroundColor: theme.ui + "40" }}
        />

        {/* Parlaklik (Isik) Slider */}
        <span className="text-xs select-none opacity-60" title="Işık Seviyesi">💡</span>
        <input
          id="brightness-slider"
          type="range"
          min={40}
          max={100}
          value={note.brightness ?? 100}
          onChange={(e) => updateNote({ brightness: Number(e.target.value) })}
          className="w-16 h-1 cursor-pointer"
          style={{ accentColor: theme.ui }}
          title={`Işık Seviyesi: ${note.brightness ?? 100}%`}
        />

        <div className="flex-1" />

        {/* Kaydet Butonu (Minik Disket Resmi) */}
        <button
          id="btn-save-note"
          onClick={handleSave}
          disabled={!isDirty}
          className="w-6 h-6 rounded-md transition-all flex items-center justify-center border cursor-pointer select-none"
          style={{
            backgroundColor: isDirty ? theme.ui : "transparent",
            color: isDirty ? theme.bg : theme.text + "35",
            borderColor: isDirty ? theme.ui : theme.ui + "20",
            cursor: isDirty ? "pointer" : "default",
            fontSize: "11px"
          }}
          title={isDirty ? "Kaydet (Değişiklik var)" : "Kayıtlı"}
        >
          💾
        </button>

        <div
          className="w-px h-3 mx-1"
          style={{ backgroundColor: theme.ui + "30" }}
        />

        {/* Seffaflik */}
        <span className="text-xs select-none opacity-60" title="Şeffaflık">🏁</span>
        <input
          id="opacity-slider"
          type="range"
          min={30}
          max={100}
          value={note.opacity}
          onChange={(e) => handleOpacityChange(Number(e.target.value))}
          className="w-16 h-1 cursor-pointer"
          style={{ accentColor: theme.ui }}
          title={`Seffaflik: ${note.opacity}%`}
        />
      </div>
    </div>
  );
}

function ResizeHandles() {
  const startResize = (direction: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    getCurrentWindow().startResizeDragging(direction as any).catch(console.error);
  };

  const edgePx = 6;
  const cornerPx = 12;

  return (
    <>
      <div style={{ position: "absolute", top: 0, left: cornerPx, right: cornerPx, height: edgePx, cursor: "n-resize", zIndex: 9999 }} onMouseDown={startResize("North")} />
      <div style={{ position: "absolute", bottom: 0, left: cornerPx, right: cornerPx, height: edgePx, cursor: "s-resize", zIndex: 9999 }} onMouseDown={startResize("South")} />
      <div style={{ position: "absolute", left: 0, top: cornerPx, bottom: cornerPx, width: edgePx, cursor: "w-resize", zIndex: 9999 }} onMouseDown={startResize("West")} />
      <div style={{ position: "absolute", right: 0, top: cornerPx, bottom: cornerPx, width: edgePx, cursor: "e-resize", zIndex: 9999 }} onMouseDown={startResize("East")} />
      <div style={{ position: "absolute", top: 0, left: 0, width: cornerPx, height: cornerPx, cursor: "nw-resize", zIndex: 9999 }} onMouseDown={startResize("NorthWest")} />
      <div style={{ position: "absolute", top: 0, right: 0, width: cornerPx, height: cornerPx, cursor: "ne-resize", zIndex: 9999 }} onMouseDown={startResize("NorthEast")} />
      <div style={{ position: "absolute", bottom: 0, left: 0, width: cornerPx, height: cornerPx, cursor: "sw-resize", zIndex: 9999 }} onMouseDown={startResize("SouthWest")} />
      <div style={{ position: "absolute", bottom: 0, right: 0, width: cornerPx, height: cornerPx, cursor: "se-resize", zIndex: 9999 }} onMouseDown={startResize("SouthEast")} />
    </>
  );
}

function PaperBackground({
  paper,
  color,
}: {
  paper: PaperStyle;
  color: string;
}) {
  if (paper === "blank") return null;

  const lineColor = color + "18";

  const svgContent: Record<string, string> = {
    lined: `<line x1='0' y1='24' x2='200' y2='24' stroke='${lineColor}' stroke-width='1'/>`,
    squared: `<line x1='0' y1='24' x2='200' y2='24' stroke='${lineColor}' stroke-width='1'/><line x1='24' y1='0' x2='24' y2='200' stroke='${lineColor}' stroke-width='1'/>`,
    dotted: `<circle cx='12' cy='12' r='1' fill='${lineColor}'/>`,
  };

  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'>${encodeURIComponent(
          svgContent[paper] ?? ""
        )}</svg>")`,
        backgroundSize: "24px 24px",
        backgroundRepeat: "repeat",
        backgroundPosition: "0 12px",
      }}
    />
  );
}
