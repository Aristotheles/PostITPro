use tauri::{
    tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState},
    menu::{Menu, MenuItem},
    Manager,
};
use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;

#[tauri::command]
async fn save_nte_file(path: String, content: String) -> Result<(), String> {
    std::fs::create_dir_all(Path::new(&path).parent().ok_or("Gecersiz yol")?)
        .map_err(|e| e.to_string())?;
    std::fs::write(path, content).map_err(|e| e.to_string())
}

#[tauri::command]
async fn read_nte_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_default_nte_path(app: tauri::AppHandle) -> Result<String, String> {
    let mut path = app.path().document_dir().map_err(|e| e.to_string())?;
    path.push("PostItPro");
    path.push("notes.nte");
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn backup_notes_to_zip(nte_path: String, zip_path: String) -> Result<(), String> {
    let nte_file_path = Path::new(&nte_path);
    if !nte_file_path.exists() {
        return Err("Yedeklenecek .nte dosyasi bulunamadi".to_string());
    }

    // Zip dosyasini hazirla
    let zip_file = File::create(&zip_path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(zip_file);

    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o755);

    zip.start_file("notes.nte", options).map_err(|e| e.to_string())?;

    let mut nte_file = File::open(nte_file_path).map_err(|e| e.to_string())?;
    let mut buffer = Vec::new();
    nte_file.read_to_end(&mut buffer).map_err(|e| e.to_string())?;

    zip.write_all(&buffer).map_err(|e| e.to_string())?;
    zip.finish().map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
async fn restore_notes_from_zip(zip_path: String, nte_path: String) -> Result<String, String> {
    let zip_file = File::open(&zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;

    let mut notes_file = archive.by_name("notes.nte")
        .map_err(|_| "Secilen ZIP dosyasi PostItPro yedegi degil (notes.nte bulunamadi)".to_string())?;

    let mut content = String::new();
    notes_file.read_to_string(&mut content).map_err(|e| e.to_string())?;

    // Hedef klasorun varligindan emin ol
    if let Some(parent) = Path::new(&nte_path).parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    // Gecici/Dogrulama olarak parse etmeyi dene
    let _: serde_json::Value = serde_json::from_str(&content)
        .map_err(|e| format!("ZIP icindeki veri bozuk veya gecersiz JSON: {}", e))?;

    // notes.nte dosyasina yaz
    std::fs::write(&nte_path, &content).map_err(|e| e.to_string())?;

    Ok(content)
}

#[tauri::command]
async fn is_autostart_enabled() -> bool {
    let output = std::process::Command::new("reg")
        .args(&["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "PostItPro"])
        .output();
    
    match output {
        Ok(out) => out.status.success(),
        Err(_) => false,
    }
}

#[tauri::command]
async fn set_autostart(enable: bool) -> Result<(), String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Executable yolu bulunamadi: {}", e))?;
    let exe_str = exe_path.to_string_lossy();

    if enable {
        let status = std::process::Command::new("reg")
            .args(&[
                "add",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "PostItPro",
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\"", exe_str),
                "/f",
            ])
            .status()
            .map_err(|e| e.to_string())?;
        
        if status.success() {
            Ok(())
        } else {
            Err("Registry anahtari eklenemedi".to_string())
        }
    } else {
        let status = std::process::Command::new("reg")
            .args(&[
                "delete",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "PostItPro",
                "/f",
            ])
            .status()
            .map_err(|e| e.to_string())?;
            
        if status.success() || status.code() == Some(1) {
            Ok(())
        } else {
            Err("Registry anahtari silinemedi".to_string())
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            save_nte_file,
            read_nte_file,
            get_default_nte_path,
            backup_notes_to_zip,
            restore_notes_from_zip,
            is_autostart_enabled,
            set_autostart
        ])
        .setup(|app| {
            // Native sistem tepsisi menusu olustur
            let show_i = MenuItem::with_id(app, "show", "Ana Menü", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &quit_i])?;

            // Sistem tepsisi olustur
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("PostItPro")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    match event.id.as_ref() {
                        "quit" => {
                            app.exit(0);
                        }
                        "show" => {
                            if let Some(window) = app.get_webview_window("manager") {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    match event {
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } => {
                            // Sol tikta manager penceresini goster/gizle toggle et
                            if let Some(window) = tray.app_handle().get_webview_window("manager") {
                                if window.is_visible().unwrap_or(false) {
                                    let _ = window.hide();
                                } else {
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                }
                            }
                        }
                        _ => {}
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Manager penceresi kapatilmak istendiginde tamamen kapatma, arka planda gizle
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "manager" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("PostItPro baslatilamadi");
}
