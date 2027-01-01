// Crate entry point. Windows logic lives in main_windows.rs, Linux in linux/.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![cfg_attr(not(windows), allow(dead_code))]

// Shared between platforms
mod types;
#[cfg(windows)]
mod game_mode;
#[cfg(windows)] mod game_boost;
mod caldav;
mod calendar_sync;
mod local_calendar;
mod markets;
mod breaks;
mod reminders;
mod ics;
mod i18n;

// Windows only
#[cfg(windows)] mod startup;
#[cfg(windows)] mod state;
#[cfg(windows)] mod utils;
#[cfg(windows)] mod capture;
#[cfg(windows)] mod windows_accent;
#[cfg(windows)] mod services;
#[cfg(windows)] mod own_windows;
#[cfg(windows)] mod commands;
#[cfg(windows)] mod monitors;
#[cfg(windows)] mod updater;
#[cfg(windows)] mod uninstall_registry;
#[cfg(windows)] mod native_uninstall;
#[cfg(windows)] mod diagnostics;
#[cfg(windows)] mod taskbar_pins;
#[cfg(windows)] mod devices;
#[cfg(windows)] mod tray_icons;
#[cfg(windows)] mod tray_promoted;
#[cfg(windows)] mod tray_host;
#[cfg(windows)] mod taskbar_progress;
#[cfg(windows)] mod tray_missing;
#[cfg(windows)] mod jump_list;
#[cfg(windows)] mod active_look;
#[cfg(windows)] mod attention;
#[cfg(windows)] mod launchers;
#[cfg(windows)] mod hotkeys;
#[cfg(windows)] mod mic;
#[cfg(windows)] mod on_top;
#[cfg(windows)] mod privacy;
#[cfg(windows)] mod file_search;
#[cfg(windows)] mod connections;
#[cfg(windows)] mod audio_devices;
#[cfg(windows)] mod bluetooth_audio;
#[cfg(windows)] mod bluetooth_battery;
#[cfg(windows)] mod keyboard_language;
#[cfg(windows)] mod shelf;
#[cfg(windows)] mod shelf_convert;
#[cfg(windows)] mod converter;
#[cfg(windows)] mod agent_api;
#[cfg(windows)] mod notifications;
#[cfg(windows)] mod gpu;
#[cfg(windows)] mod night_light;
#[cfg(windows)] mod nvml;
#[cfg(windows)] mod clipboard;
#[cfg(windows)] mod clip_store;
#[cfg(windows)] mod shot;
#[cfg(windows)] mod long_shot;
#[cfg(windows)] mod share;
#[cfg(windows)] mod translate;
#[cfg(windows)] mod ai;
#[cfg(windows)] mod deepl;
#[cfg(windows)] mod ask;
#[cfg(windows)] mod cloudflare;
#[cfg(windows)] mod timers;
#[cfg(windows)] mod qr;
#[cfg(windows)] mod phone;
#[cfg(windows)] mod phone_chat;
#[cfg(windows)] mod phone_deck;
#[cfg(windows)] mod phone_desk;
#[cfg(windows)] mod phone_server;
#[cfg(windows)] mod discord;
#[cfg(windows)] mod slack;
#[cfg(windows)] mod record;
#[cfg(windows)] mod transcribe;
#[cfg(windows)] mod watchers;
#[cfg(windows)] mod downloads;
#[cfg(windows)] mod engine;
#[cfg(windows)] mod dock_extras;
#[cfg(windows)] mod widgets;
#[cfg(windows)] mod lite;
#[cfg(windows)] mod monitor_brightness;
#[cfg(windows)] mod ai_usage;
#[cfg(windows)] mod claude_usage;
#[cfg(windows)] mod cpu_info;
#[cfg(windows)] mod fps;
#[cfg(windows)] mod monitor;
#[cfg(windows)] mod cleanup;
#[cfg(windows)] mod registry;
#[cfg(windows)] mod run_program;
#[cfg(windows)] mod startup_apps;
#[cfg(windows)] mod installed_apps;
#[cfg(windows)] mod disk_health;
#[cfg(windows)] mod disk_map;
#[cfg(windows)] mod disk_copies;
#[cfg(windows)] mod recycle;
#[cfg(windows)] mod toolbox;
#[cfg(windows)] mod window_layouts;
#[cfg(windows)] mod modes;
#[cfg(windows)] mod shazam;
#[cfg(windows)] mod usage;
#[cfg(windows)] mod app_limits;
#[cfg(windows)] mod open_apps;
#[cfg(windows)] mod input_stats;
#[cfg(windows)] mod memory_saver;
#[cfg(windows)] mod webview_args;
#[cfg(windows)] mod on_demand_windows;
#[cfg(windows)] mod wallpaper;
#[cfg(windows)] mod live_preview;
#[cfg(windows)] mod transfer;
#[cfg(windows)] mod transfer_file;

// Linux backend
#[cfg(target_os = "linux")] #[path = "linux/state.rs"] mod state;
#[cfg(target_os = "linux")] #[path = "linux/utils.rs"] mod utils;
#[cfg(target_os = "linux")] #[path = "linux/diagnostics.rs"] mod diagnostics;
#[cfg(target_os = "linux")] #[path = "linux/x11.rs"] mod x11;
#[cfg(target_os = "linux")] #[path = "linux/desktop.rs"] mod desktop;
#[cfg(target_os = "linux")] #[path = "linux/system.rs"] mod system;
#[cfg(target_os = "linux")] #[path = "linux/media.rs"] mod media;
#[cfg(target_os = "linux")] #[path = "linux/panel.rs"] mod panel;
#[cfg(target_os = "linux")] #[path = "linux/services.rs"] mod services;
#[cfg(target_os = "linux")] #[path = "linux/commands.rs"] mod commands;
#[cfg(target_os = "linux")] #[path = "linux/app.rs"] mod app;

#[cfg(windows)]
include!("main_windows.rs");

#[cfg(target_os = "linux")]
fn main() {
    app::run();
}
