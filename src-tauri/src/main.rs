#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

struct ServerProcess(Mutex<Child>);

fn first_existing(paths: Vec<PathBuf>) -> Option<PathBuf> {
    paths.into_iter().find(|path| path.exists())
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let resource_dir = app.path().resource_dir()?;
            let data_dir = app.path().app_data_dir()?.join("data");
            std::fs::create_dir_all(&data_dir)?;

            let node_exe = if cfg!(debug_assertions) {
                PathBuf::from("node")
            } else {
                first_existing(vec![
                    resource_dir.join("binaries").join("node.exe"),
                    resource_dir.join("node.exe"),
                ])
                .expect("bundled node.exe was not found")
            };

            let core = if cfg!(debug_assertions) {
                PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
            } else {
                first_existing(vec![
                    resource_dir.join("app-core"),
                    resource_dir.join("resources").join("app-core"),
                ])
                .expect("bundled application core was not found")
            };

            let script = core.join("server").join("index.js");
            let child = Command::new(node_exe)
                .arg(&script)
                .current_dir(&core)
                .env("NODE_ENV", "production")
                .env("NODEMAP_DATA_DIR", &data_dir)
                .env("PORT", "43111")
                .stdin(Stdio::null())
                .spawn()
                .expect("could not start the local NodeMap server");
            app.manage(ServerProcess(Mutex::new(child)));

            for _ in 0..100 {
                if TcpStream::connect("127.0.0.1:43111").is_ok() {
                    break;
                }
                thread::sleep(Duration::from_millis(100));
            }

            WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::External("http://127.0.0.1:43111/".parse().unwrap()),
            )
            .title("NodeMap")
            .inner_size(1440.0, 900.0)
            .min_inner_size(1000.0, 640.0)
            .build()?;

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build the NodeMap app");

    app.run(|app_handle: &tauri::AppHandle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(process) = app_handle.try_state::<ServerProcess>() {
                if let Ok(mut child) = process.0.lock() {
                    let _ = child.kill();
                }
            }
        }
    });
}
