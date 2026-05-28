# PostItPro — Güncel Teknik Spec

> Tauri v2 + React + TypeScript · Windows masaüstü yapışkan not uygulaması  
> Proje kökü: `C:\PostITPro`  
> Son güncelleme: 2026-05-28

---

## 1. Teknoloji Yığını

| Katman | Seçim |
|---|---|
| Kabuk | Tauri v2 (Rust) |
| Arayüz | React + TypeScript + Tailwind CSS |
| Yerel kayıt | tauri-plugin-store (JSON) + `.nte` dosyası |
| Yedekleme | Manuel ZIP (Google Drive YOK) |
| Metin editörü | contentEditable + execCommand |

---

## 2. Mimari — Çok Pencereli Model

```
┌─ Yönetici Penceresi ─────────┐     ┌─ Not Penceresi ─┐  ┌─ Not Penceresi ─┐
│  + Yeni Not                  │     │  (çerçevesiz)   │  │  (çerçevesiz)   │
│  Tema seçici                 │     │  şeffaf         │  │  en üstte kal   │
│  Notları Yedekle / Yükle     │     │  resize: native │  │  resize: native │
│  Not listesi / arama         │     └─────────────────┘  └─────────────────┘
└──────────────────────────────┘
```

- Sürükle / boyutlandır / en üstte kal → işletim sistemine yaptırılır, JS ile değil
- Her not kendi Tauri penceresinde çalışır
- Sistem tepsisine küçülebilir, tek tık ile açılır

---

## 3. Veri Modeli

```ts
type NoteType = "text" | "checklist" | "code";
type PaperStyle = "blank" | "lined" | "squared" | "dotted";

interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

interface Note {
  id: string;
  type: NoteType;
  title: string;
  contentHtml: string;
  items?: ChecklistItem[];
  colorIndex: number;       // tema paletindeki indeks (tema değişince uyum sağlar)
  paper: PaperStyle;
  win: { x: number; y: number; w: number; h: number };
  opacity: number;          // 40–100
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;         // soft delete
}

interface Settings {
  theme: "cappuccino" | "matcha" | "lavender" | "espresso";
  defaultPaper: PaperStyle;
  alwaysOnTopDefault: boolean;
  localNtePath: string;     // notların kaydedildiği .nte dosyası
}
```

> **Not:** `googleClientId`, `googleClientSecret`, `googleAccessToken`, `googleRefreshToken`,  
> `googleSyncEnabled`, `googleAutoSync`, `lastSync` alanları **kaldırıldı** — Google Drive entegrasyonu iptal edildi.

---

## 4. Yerel Depolama Sistemi

### İki katmanlı kayıt

1. **tauri-plugin-store** (`postitpro.json`) — birincil hızlı okuma/yazma
2. **`.nte` dosyası** — kullanıcının seçtiği klasörde, JSON formatında, okunabilir

### Nasıl çalışır

- Uygulama açılınca `.nte` dosyasından yükler, bulamazsa store'a düşer
- Her not değişikliğinde hem store'a hem `.nte` dosyasına yazar
- Kullanıcı Ayarlar'dan `.nte` dosyasının yerini değiştirebilir

### Varsayılan `.nte` yolu

```
C:\Users\<kullanıcı>\Documents\PostItPro\notes.nte
```

---

## 5. Yedekleme Sistemi (ZIP)

### Karar özeti

Google Drive entegrasyonu **iptal edildi**. Yedekleme tamamen manuel, kullanıcı kontrolünde.

### Notları Yedekle

- Kullanıcı Ayarlar'daki **"Notları Yedekle"** butonuna basar
- Windows "Klasör Seç" diyalogu açılır
- Kullanıcı istediği klasörü seçer (USB, Dropbox, OneDrive, masaüstü — nereye isterse)
- Seçilen klasöre şu isimde zip oluşturulur:

```
PostItPro_Yedek_2026-05-28_17-30.zip
```

- Zip içeriği: `notes.nte` (tüm notlar JSON)
- Her yedek yeni bir dosya oluşturur, eskinin üzerine yazmaz

### Yedekten Yükle

- Kullanıcı **"Yedekten Yükle"** butonuna basar
- Windows "Dosya Seç" diyalogu açılır (`.zip` filtreli)
- Seçilen zip açılır, içindeki `notes.nte` okunur
- **Onay diyalogu:** "Mevcut notların üzerine yazılacak. Devam edilsin mi?"
- Onay verilirse notlar yüklenir ve kaydedilir

### Teknik gereksinimler (Rust tarafı)

- `tauri-plugin-dialog` → klasör/dosya seçim diyalogları
- `zip` crate (Rust) → zip oluşturma ve açma
- Yeni Tauri komutları: `backup_notes_to_zip`, `restore_notes_from_zip`

---

## 6. Ayarlar Paneli — Final Layout

```
⚙️ Ayarlar                                          [X]
─────────────────────────────────────────────────────
[durum mesajı alanı — işlem sonrası görünür]

LOCAL DOSYA DEPOLAMA (.nte)
  Dosya Yolu: [______________________________]
  [ Dosya Yolunu Kaydet ]

─────────────────────────────────────────────────────

YEDEKLEME
  [ Notları Yedekle ]        [ Yedekten Yükle ]
  Tıkla → klasör seç         Tıkla → .zip seç
  → ZIP kaydedilir            → notlar yüklenir
```

---

## 7. Kaldırılan Özellikler

| Özellik | Neden Kaldırıldı |
|---|---|
| Google Drive OAuth | Son kullanıcı Google Cloud Console ile uğraşamaz; Client ID/Secret akışı çok karmaşık |
| Client ID / Client Secret UI alanları | Drive kaldırıldı |
| `start_oauth_listener` (Rust) | Drive kaldırıldı |
| `open_browser_url` (Rust) | Drive kaldırıldı |
| `syncWithGoogleDrive` fonksiyonu | Drive kaldırıldı |
| `uploadToDrive` fonksiyonu | Drive kaldırıldı |
| `refreshGoogleToken` fonksiyonu | Drive kaldırıldı |
| `downloadFromDrive` fonksiyonu | Drive kaldırıldı |
| `GOOGLE_DRIVE_SETUP_EN.md` | Drive kaldırıldı |
| `GOOGLE_DRIVE_SETUP_TR.md` | Drive kaldırıldı |
| Otomatik her-kayıtta-sync | Drive kaldırıldı |

---

## 8. Mevcut Dosya Yapısı

```
C:\PostITPro\
├─ src\
│  ├─ windows\
│  │  ├─ Manager.tsx          # yönetici penceresi (ayarlar dahil)
│  │  └─ Note.tsx             # tek not penceresi
│  ├─ store\
│  │  ├─ types.ts             # Note, Settings, createNote
│  │  └─ persistence.ts       # loadNotes, saveNotes, loadSettings, saveSettings
│  ├─ themes\
│  │  └─ theme.ts             # 4 tema (cappuccino/matcha/lavender/espresso)
│  ├─ lib\
│  │  └─ windows.ts           # openNoteWindow, closeNoteWindow
│  ├─ App.tsx
│  └─ main.tsx
├─ src-tauri\
│  ├─ src\
│  │  ├─ lib.rs               # Tauri komutları (Rust)
│  │  └─ main.rs
│  ├─ tauri.conf.json
│  └─ Cargo.toml
├─ PostitPro_MVP.md           # bu dosya
└─ README.md
```

---

## 9. Bekleyen Değişiklikler (henüz uygulanmadı)

### Yapılacaklar (onay alındı, kodlanmadı)

- [ ] `types.ts` — google* alanlarını kaldır, Settings'i sadeleştir
- [ ] `persistence.ts` — tüm Drive fonksiyonlarını sil, auto-sync mantığını kaldır
- [ ] `Manager.tsx` — Google Drive UI bölümünü kaldır, ZIP backup/restore butonları ekle
- [ ] `lib.rs` — `start_oauth_listener` ve `open_browser_url` kaldır, `backup_notes_to_zip` ve `restore_notes_from_zip` ekle
- [ ] `Cargo.toml` — `zip` crate ekle, `tauri-plugin-dialog` ekle (yoksa)
- [ ] `GOOGLE_DRIVE_SETUP_EN.md` ve `GOOGLE_DRIVE_SETUP_TR.md` dosyalarını sil

---

## 10. Özellik Durumu

| Özellik | Durum |
|---|---|
| Çok pencereli not sistemi | ✅ Tamamlandı |
| Zengin metin editörü | ✅ Tamamlandı |
| Not rengi (tema paletinden) | ✅ Tamamlandı |
| Kağıt stili (blank/lined/squared/dotted) | ✅ Tamamlandı |
| 4 tema | ✅ Tamamlandı |
| Native sürükle + boyutlandır | ✅ Tamamlandı |
| En üstte kal (pinned) | ✅ Tamamlandı |
| Checklist notu | ✅ Tamamlandı |
| Yerel otomatik kayıt (.nte) | ✅ Tamamlandı |
| Sistem tepsisi (tray) | ✅ Tamamlandı |
| Arama | ✅ Tamamlandı |
| ZIP yedekleme | ⏳ Bekliyor |
| ZIP'ten geri yükleme | ⏳ Bekliyor |
| Google Drive | ❌ İptal |

---

## 11. Sonraki Sürümlere Ertelenenler

- Global hızlı-not klavye kısayolu
- Etiket / klasör sistemi
- Hatırlatıcı
- Resim yapıştırma
- Şifreli not
- Dışa aktarma (.md / .pdf)
- Sürüm geçmişi
