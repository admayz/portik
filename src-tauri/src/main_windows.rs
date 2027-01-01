// Windows entry point, included from main.rs.
use tauri::Manager;
use windows::Win32::System::Console::SetConsoleCtrlHandler;
use windows::Win32::System::Console::{CTRL_BREAK_EVENT, CTRL_C_EVENT, CTRL_CLOSE_EVENT};
use windows::core::BOOL;
use std::sync::atomic::Ordering;

use crate::state::*;
use crate::utils::*;
use crate::services::*;
use crate::commands::*;

unsafe extern "system" fn ctrl_handler(ctrl_type: u32) -> BOOL {
    if ctrl_type == CTRL_C_EVENT || ctrl_type == CTRL_BREAK_EVENT || ctrl_type == CTRL_CLOSE_EVENT {
        crate::record::finish();
        crate::diagnostics::clean_exit(&format!("console control event {ctrl_type}"));
        crate::taskbar_progress::return_tasks();
        crate::on_top::release_all();
        set_taskbar_visibility(true, true);
        NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);

    }
    BOOL(0)
}

fn main() {
    updater::forget_run_as_invoker();
    let args: Vec<String> = std::env::args().collect();
    if let Some(code) = agent_api::run_cli(&args) {
        std::process::exit(code);
    }

    if native_uninstall::requested() {
        native_uninstall::run();
        return;
    }

    // Single-instance enforcement
    unsafe {
        use windows::Win32::System::Threading::{CreateMutexW, CreateEventW, OpenEventW, SetEvent, SYNCHRONIZATION_ACCESS_RIGHTS};
        use windows::Win32::Foundation::{GetLastError, CloseHandle};

        let mutex_name: Vec<u16> = "PortikSingleInstance".encode_utf16().chain(std::iter::once(0)).collect();
        let event_name: Vec<u16> = "PortikOpenSettings".encode_utf16().chain(std::iter::once(0)).collect();

        let h_mutex = CreateMutexW(None, true, windows::core::PCWSTR(mutex_name.as_ptr())).ok();
        let err = GetLastError();

        if err.0 == 183 {
            // Another instance is already running — signal it to open settings
            if let Ok(h_event) = OpenEventW(SYNCHRONIZATION_ACCESS_RIGHTS(0x00100002), false, windows::core::PCWSTR(event_name.as_ptr())) {
                let _ = SetEvent(h_event);
                let _ = CloseHandle(h_event);
            }
            if let Some(h) = h_mutex { let _ = CloseHandle(h); }
            return;
        }

        if let Ok(h_event) = CreateEventW(None, false, false, windows::core::PCWSTR(event_name.as_ptr())) {
            let _ = SINGLE_INSTANCE_EVENT_HANDLE.set(h_event.0 as isize);
        }
        if let Some(h) = h_mutex { let _ = SINGLE_INSTANCE_MUTEX_HANDLE.set(h.0 as isize); }
    }

    // Only the copy that stays: a second launch would take the running one's session file for a crash and overwrite it.
    diagnostics::init();

    memory_saver::init();
    webview_args::drop_inherited();

    unsafe {
        let _ = SetConsoleCtrlHandler(Some(ctrl_handler), true);
    }

    startup::begin();
    setup_brightness_worker();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .invoke_handler(guarded(tauri::generate_handler![
            hide_native_osd,
            setup_shelf_drop,
            shelf_thumbnail,
            shelf_text_preview,
            shelf_open,
            shelf_prune,
            shelf_drag_icon,
            shelf_text_file,
            shelf_convert,
            pointer_over_notch,
            open_settings_window,
            on_demand_windows::on_demand_window_ready,
            on_demand_windows::popup_hide,
            crate::shot::shot_start,
            crate::shot::shot_frame,
            crate::shot::shot_done,
            crate::shot::shot_mode,
            crate::shot::shot_color,
            crate::shot::shot_pin_image,
            crate::shot::shot_unpin,
            crate::long_shot::long_start,
            crate::long_shot::long_status,
            crate::long_shot::long_preview,
            crate::long_shot::long_show,
            crate::long_shot::long_done,
            crate::long_shot::long_close,
            crate::share::share_base,
            crate::share::share_delete,
            crate::share::shot_translate,
            crate::share::share_list,
            crate::share::share_clip,
            crate::share::share_pick,
            crate::clipboard::clip_current,
            crate::clipboard::snippet_paste,
            crate::qr::qr_show,
            crate::phone::phone_start,
            crate::phone::phone_words,
            crate::phone::phone_desk,
            crate::phone::phone_keep,
            crate::phone::phone_forget,
            crate::phone::phone_input,
            crate::phone_deck::deck_load,
            crate::phone_deck::deck_save,
            crate::phone_chat::chat_status,
            crate::phone_chat::chat_connect,
            crate::phone_chat::chat_forget,
            crate::phone::phone_state,
            crate::phone::phone_stop,
            crate::phone::phone_answer,
            crate::phone::phone_send_files,
            crate::phone::phone_send_text,
            crate::phone::phone_take_back,
            crate::record::record_start,
            crate::record::record_stop,
            crate::record::record_sound,
            crate::record::record_status,
            crate::record::record_share,
            crate::record::record_reveal,
            crate::record::record_transcript,
            crate::transcribe::transcript_open,
            crate::transcribe::transcript_state,
            crate::transcribe::transcript_start,
            crate::transcribe::transcript_stop,
            crate::transcribe::transcript_summary,
            crate::transcribe::transcript_save,
            crate::transcribe::transcript_reveal,
            crate::record::record_close,
            crate::timers::timer_add,
            crate::timers::timer_cancel,
            crate::timers::timer_list,
            crate::share::share_image,
            crate::translate::translate_open,
            crate::translate::translate_pending,
            crate::translate::translate_text,
            crate::translate::translate_to,
            crate::translate::notch_fill,
            crate::translate::translate_lines,
            crate::ask::ai_models,
            crate::ask::ai_status,
            crate::ask::ai_connect,
            crate::ask::ai_forget,
            crate::cloudflare::cloudflare_setup,
            crate::translate::notch_ask,
            crate::ask::ask,
            open_calendar_window,
            open_tray_window,
            open_tray_at_cursor,
            open_tray_from_button,
            crate::tray_host::tray_list,
            crate::tray_host::tray_click,
            crate::taskbar_progress::get_app_progress,
            show_desktop,
            open_wifi_settings,
            open_sound_settings,
            open_notification_center,
            set_ignore_cursor_events,
            set_window_height,
            resize_settings_window,
            hide_overlay,
            set_splash_fullscreen,
            sync_overlay_position,
            select_media_session,
            media_play_pause,
            media_next,
            media_previous,
            media_seek,
            get_app_media_sessions,
            app_media_control,
            open_media_source_app,

            init_dock,
            toggle_dock,
            change_dock_mode,
            change_notch_mode,
            sync_appbar,
            open_app,
            launch_new_instance,
            update_dock_rect,
            update_notch_rect,
            focus_agent_window,
            agent_answer,
            pick_agent_sound,
            pick_program,
            reset_agent_sound,
            agent_sound_data,
            agent_sound_custom,
            set_dock_hovered,
            set_notch_hovered,
            get_media_info,
            set_notch_hidden,
            set_dock_dragging,
            get_active_windows,
            startup::get_autostart,
            startup::set_autostart,
            get_app_icon,
            get_installed_apps,
            save_pinned_apps,
            load_pinned_apps,
            taskbar_pin_list,
            clear_icon_cache,
            set_custom_icon,
            remove_custom_icon,
            get_custom_icons,
            set_menu_open,
            set_window_keyboard_focus,
            get_drives,
            open_dock_extra,
            audio_devices::get_audio_devices,
            audio_devices::set_default_audio_device,
            connections::get_lan_status,
            connections::open_ethernet_settings,
            connections::wifi_scan,
            connections::wifi_connect,
            connections::wifi_disconnect,
            connections::wifi_forget,
            connections::wifi_needs_sign_in,
            connections::wifi_open_sign_in,
            connections::bluetooth_add_device,
            connections::bluetooth_devices,
            connections::bluetooth_unpair,
            crate::bluetooth_audio::bluetooth_set_connected,
            crate::night_light::get_night_light,
            crate::night_light::set_night_light,
            focus_window,
            bring_window_forward,
            focus_app_windows,
            close_window,
            end_task,
            quit_portik,
            restart_portik,
            uninstall_portik,
            get_diagnostics,
            open_log_folder,
            set_hitbox_logging,
            get_hitbox_logging,
            get_volume,
            get_volume_state,
            get_brightness,
            set_volume,
            get_audio_sessions,
            set_app_volume,
            set_app_mute,
            set_volume_mixer_rect,
            clear_volume_mixer_rect,
            save_setting,
            load_settings,
            reset_settings,
            capture_window_thumbnail,
            set_live_thumbnails,
            clear_live_thumbnails,
            set_live_thumbnails_opacity,
            is_dwm_composition_enabled,
            get_wifi_status,
            set_wifi_state,
            get_bluetooth_state,
            set_bluetooth_state,
            open_bluetooth_settings,
            open_airplane_mode_settings,
            set_brightness,
            get_battery_saver_state,
            has_battery,
            open_battery_saver_settings,
            get_system_accent_color,
            attention::get_attention_windows,
            wallpaper::get_wallpaper_backdrop,
            sync_windows_accent,
            restore_windows_accent,
            windows_accent_backup_exists,
            wallpaper::is_backdrop_covered,
            get_monitors,
            get_dock_mode_for_window,
            get_notch_mode_for_window,
            set_dock_mode_for_window,
            set_notch_mode_for_window,
            get_system_metrics,
            get_cpu_usage,
            get_ram_usage,
            get_disk_space,
            get_network_speed,
            get_ping_ms,
            crate::keyboard_language::get_keyboard_language,
            get_running_processes,
            kill_process,
            export_settings,
            import_settings,
            reset_settings,
            export_settings_dialog,
            import_settings_dialog,
            crate::transfer::transfer_save,
            crate::transfer::transfer_pick,
            crate::transfer::transfer_unlock,
            crate::transfer::transfer_forget,
            crate::transfer::transfer_apply,
            crate::transfer::transfer_undo,
            crate::transfer::transfer_undo_time,
            updater::check_for_updates,
            updater::install_update,
            updater::get_update_state,
            caldav::caldav_connect,
            caldav::caldav_disconnect,
            caldav::write::caldav_event_create,
            caldav::write::caldav_event_edit,
            caldav::write::caldav_event_delete,
            calendar_sync::caldav_sync_now,
            calendar_sync::caldav_get_cache,
            local_calendar::local_event_save,
            local_calendar::local_event_delete,
            local_calendar::todo_list,
            local_calendar::todo_add,
            local_calendar::todo_set_done,
            local_calendar::todo_delete,
            local_calendar::todo_clear_done,
            reminders::reminders_changed,
            markets::markets_get,
            markets::markets_save,
            markets::markets_search,
            ics::ics_add_link,
            ics::ics_remove_link,
            ics::ics_detect,
            crate::clipboard::get_clipboard_history,
            crate::clipboard::clear_clipboard_history,
            crate::clipboard::copy_to_clipboard,
            crate::clipboard::clip_list,
            crate::clipboard::clip_thumb,
            crate::clipboard::clip_newest_picture,
            crate::clipboard::clip_paste,
            crate::clipboard::clip_paste_text,
            crate::clipboard::clip_text,
            crate::clipboard::clip_file,
            crate::clipboard::clip_pin,
            crate::clipboard::clip_delete,
            crate::clipboard::clip_pause,
            crate::clipboard::clip_open,
            crate::clipboard::clip_hide,
            crate::clipboard::emoji_insert,
            crate::clipboard::emoji_open,
            crate::nvml::get_nvidia_stats,
            crate::dock_extras::recent_downloads,
            crate::jump_list::jump_list,
            crate::jump_list::jump_list_open,
            crate::connections::vpn_connected,
            crate::watchers::open_download,
            crate::file_search::file_search,
            crate::file_search::file_open,
            crate::downloads::downloads_open,
            crate::downloads::downloads_list,
            crate::downloads::downloads_add,
            crate::hotkeys::search_shortcut,
            crate::mic::mic_toggle,
            crate::watchers::privacy_state,
            crate::hotkeys::listen_for_shortcut,
            crate::i18n::system_uses_24h,
            crate::downloads::downloads_action,
            crate::downloads::downloads_browser_on,
            crate::downloads::downloads_browser_set,
            crate::downloads::downloads_pair,
            crate::downloads::downloads_settings,
            crate::downloads::downloads_settings_set,
            crate::downloads::downloads_limit,
            crate::downloads::downloads_details,
            crate::downloads::downloads_ping,
            crate::downloads::downloads_rename,
            crate::downloads::downloads_queue,
            crate::downloads::downloads_queue_set,
            crate::downloads::downloads_queue_run,
            crate::downloads::downloads_after_cancel,
            crate::downloads::downloads_move,
            crate::downloads::downloads_grab,
            crate::downloads::downloads_torrent_info,
            crate::downloads::downloads_prefs,
            crate::downloads::downloads_prefs_set,
            crate::downloads::downloads_stats,
            crate::downloads::downloads_magnet_info,
            crate::downloads::downloads_gallery_install,
            crate::downloads::downloads_gallery,
            crate::downloads::downloads_open_engine,
            crate::engine::engine_state,
            crate::engine::engine_install,
            crate::engine::engine_cancel,
            crate::downloads::downloads_phone_on,
            crate::downloads::downloads_playlist,
            crate::downloads::downloads_hash,
            crate::downloads::downloads_clear,
            crate::downloads::downloads_preview,
            crate::downloads::downloads_start_at,
            crate::downloads::downloads_vt_has_key,
            crate::downloads::downloads_vt_key,
            crate::downloads::downloads_vt,
            crate::downloads::downloads_phone_set,
            crate::downloads::downloads_video_info,
            crate::downloads::downloads_video_start,
            crate::downloads::downloads_video_cancel,
            crate::dock_extras::downloads_dir,
            crate::dock_extras::recycle_paths,
            crate::dock_extras::recycle_bin_count,
            crate::dock_extras::empty_recycle_bin,
            crate::dock_extras::power_action,
            crate::dock_extras::get_virtual_desktops,
            crate::dock_extras::switch_virtual_desktop,
            crate::dock_extras::new_virtual_desktop,
            crate::dock_extras::get_network_totals,
            crate::dock_extras::set_toasts_enabled,
            crate::dock_extras::check_internet,
            crate::widgets::get_widgets,
            crate::claude_usage::claude_usage,
            crate::claude_usage::claude_limits,
            crate::ai_usage::usage_services,
            crate::ai_usage::usage_account,
            crate::ai_usage::usage_stats,
            crate::cpu_info::get_cpu_info,
            crate::fps::get_fps,
            crate::monitor::monitor_history,
            crate::monitor::monitor_events,
            crate::monitor::monitor_top,
            crate::monitor::monitor_game,
            crate::usage::usage_history,
            crate::open_apps::open_apps,
            crate::input_stats::input_stats,
            crate::input_stats::input_stats_enable,
            crate::shazam::recognize_song,
            crate::monitor::trim_memory,
            crate::cleanup::cleanup_scan,
            crate::cleanup::cleanup_run,
            crate::startup_apps::startup_list,
            crate::startup_apps::startup_set,
            crate::installed_apps::programs_list,
            crate::installed_apps::program_present,
            crate::installed_apps::program_uninstall,
            crate::installed_apps::program_icon,
            crate::disk_health::disk_health,
            crate::disk_map::disk_drives,
            crate::disk_map::disk_scan,
            crate::disk_map::disk_state,
            crate::disk_map::disk_cancel,
            crate::disk_map::disk_level,
            crate::disk_map::disk_recycle,
            crate::disk_map::disk_reveal,
            crate::disk_copies::copies_scan,
            crate::disk_copies::copies_state,
            crate::disk_copies::copies_cancel,
            crate::disk_copies::copies_list,
            crate::disk_copies::copies_recycle,
            crate::disk_copies::copies_reveal,
            crate::monitor::open_assistant_window,
            on_demand_windows::open_devtools_window,
            crate::converter::converter_open,
            crate::converter::converter_take,
            crate::converter::converter_look,
            crate::converter::converter_run,
            crate::converter::converter_cancel,
            crate::converter::converter_reveal,
            crate::clipboard::copy_secret,
            crate::toolbox::port_list,
            crate::toolbox::port_kill,
            crate::toolbox::file_holders,
            crate::toolbox::keep_awake,
            crate::window_layouts::layout_list,
            crate::window_layouts::layout_save,
            crate::window_layouts::layout_delete,
            crate::window_layouts::layout_apply,
            crate::window_layouts::layout_auto,
            crate::modes::mode_apply,
            crate::modes::mode_open_apps,
            crate::hotkeys::mode_keys_taken,
            crate::claude_usage::open_claude_usage_window,
            crate::widgets::add_widget,
            crate::widgets::get_widget_page,
            crate::widgets::set_widget_page,
            crate::widgets::set_widget_size,
            crate::widgets::widget_visible,
            crate::monitor_brightness::list_monitor_brightness,
            crate::monitor_brightness::set_monitor_brightness,
            crate::dock_extras::top_processes,
            crate::dock_extras::docker_containers,
            crate::widgets::remove_widget,
            crate::widgets::save_widget_pos,
            toggle_mute
        ]))
        .setup(|app| {
            startup::mark("setup started");
            crate::utils::init_settings_cache(app.handle());
            crate::game_boost::restore(app.handle());
            hotkeys::start(app.handle().clone());
            init_taskbar_marker(app.handle());
            crate::tray_promoted::restore();
            // An earlier run that died may have left Explorer naming its list of tasks.
            crate::taskbar_progress::return_tasks();
            // Crash-recovery: if a previous session was force-killed while the native
            // taskbar was hidden, restore it now. Runs before the frontend re-hides it
            // (init_dock fires after a delay), so the flag must be removed first.
            if std::env::var_os("PORTIK_RESTARTING").is_some() {
                std::env::remove_var("PORTIK_RESTARTING");
                RELAUNCHED.store(true, Ordering::Relaxed);
            } else if taskbar_marker_exists() {
                RELAUNCHED.store(true, Ordering::Relaxed);
                restore_taskbar_after_crash();
                NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
            }

            agent_api::start(app.handle().clone());
            crate::notifications::start(app.handle().clone());
            crate::clipboard::start(app.handle().clone());
            crate::watchers::start(app.handle().clone());
            crate::downloads::start(app.handle().clone());
            crate::timers::start(app.handle());
            crate::widgets::start(&app.handle().clone());
            crate::usage::load(app.path().app_data_dir().ok());
            crate::app_limits::start(app.handle());
            crate::ai_usage::load(app.path().app_data_dir().ok());
            crate::input_stats::start(app.path().app_data_dir().ok());
            crate::monitor::start(app.path().app_data_dir().ok());

            #[cfg(not(debug_assertions))]
            std::thread::spawn(crate::uninstall_registry::heal_uninstall_registration);

            // Update check on startup (non-blocking). Always runs so the UI can
            // show an update badge; auto-install only happens when the user
            // enabled it and the release has aged past the rollout gate.
            {
                let app_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    updater::run_startup_check(app_handle.clone()).await;
                    updater::keep_checking(app_handle).await;
                });
            }

            crate::calendar_sync::start_background_sync(app.handle().clone());
            crate::reminders::start(app.handle());
            crate::markets::start(app.handle());

            let window = app.get_webview_window("main").unwrap();
            let dock_win = app.get_webview_window("dock").unwrap();

            crate::services::wire_window_events(app.handle(), &window, crate::types::WindowKind::Notch, false);
            crate::services::wire_window_events(app.handle(), &dock_win, crate::types::WindowKind::Dock, false);

            for label in ["main", "dock", "overlay"] {
                if let Some(w) = app.get_webview_window(label) {
                    let _ = w.set_ignore_cursor_events(true);
                }
            }

            sync_overlays(app.handle());

            // The splash plays in the overlay window. Without that window nothing would ever mark it finished,
            // and the dock and notch would sit out the full 8 second wait on every launch.
            if app.get_webview_window("overlay").is_none() {
                crate::state::SPLASH_FINISHED.store(true, std::sync::atomic::Ordering::Relaxed);
            }

            {
                let ah = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    crate::monitors::sync_monitor_windows(&ah);
                });
            }

            // Initialize the overlay window — on Windows, set_position doesn't
            // take effect on a window that has never been shown. Show it once
            // to register it with the compositor, then hide immediately.
            if let Some(ov_win) = app.get_webview_window("overlay") {
                let _ = ov_win.show();
                let _ = ov_win.hide();
                let overlay_handle = app.handle().clone();
                ov_win.on_window_event(move |e| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                        api.prevent_close();
                        restore_taskbar_and_exit(&overlay_handle);
                    }
                });
            }

            watch_webview_processes(app.handle());
            setup_mouse_hook(app.handle().clone());
            diagnostics::watch_main_thread(app.handle().clone());
            crate::window_layouts::start(app.handle().clone());
            setup_display_change_monitor(app.handle().clone());
            setup_window_change_hook(app.handle().clone());
            crate::taskbar_progress::init(app.handle().clone());
            attention::start(app.handle().clone());
            taskbar_pins::watch(app.handle().clone());
            devices::watch(app.handle().clone());
            {
                let _ = crate::state::THUMBNAIL_CACHE.set(std::sync::Mutex::new(std::collections::HashMap::new()));
                let _ = crate::state::FOCUS_TIMESTAMPS.set(std::sync::Mutex::new(std::collections::HashMap::new()));
                // Set before the scan so it can store results.
                let _ = crate::state::INSTALLED_APPS_CACHE.set(std::sync::Mutex::new(Vec::new()));
            }
            setup_thumbnail_capture(app.handle().clone());
            trigger_app_scan();
            let tx = setup_system_worker(app.handle().clone());
            let _ = COMMAND_SENDER.set(tx.clone());
            let _hook = services::setup_keyboard_hook(app.handle().clone());
            setup_taskbar_hook();
            start_window_style_guard(app.handle().clone());
            setup_audio_visualization(app.handle().clone());
            setup_settings_watcher(app.handle().clone());
            memory_saver::start_reclaim_worker(app.handle().clone());
            {
                let ah = app.handle().clone();
                std::thread::spawn(move || startup::migrate(&ah));
            }
            startup::mark("setup finished");

            // Listen for second-instance signal to open settings
            if let Some(&h_event) = SINGLE_INSTANCE_EVENT_HANDLE.get() {
                if h_event != 0 {
                    let app_handle = app.handle().clone();
                    std::thread::spawn(move || {
                        use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
                        use windows::Win32::Foundation::{HANDLE, WAIT_OBJECT_0};
                        let h_event = HANDLE(h_event as *mut _);
                        loop {
                            let result = unsafe { WaitForSingleObject(h_event, INFINITE) };
                            if result != WAIT_OBJECT_0 {
                                break;
                            }
                            crate::commands::open_settings_window(app_handle.clone());
                        }
                    });
                }
            }

            {
                use tauri::menu::{Menu, MenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
                std::thread::spawn(|| {
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    crate::tray_icons::warm_up();
                });
                let handle = app.handle();
                let make = |id: &str, key: &'static str| -> tauri::Result<MenuItem<tauri::Wry>> {
                    let item = MenuItem::with_id(app, id, crate::i18n::tr(handle, key), true, None::<&str>)?;
                    crate::i18n::register_tray_item(item.clone(), key);
                    Ok(item)
                };
                let quit_item = make("quit", "general.quit")?;
                let restart_item = make("restart", "general.restart")?;
                let settings_item = make("settings", "dockmenu.openSettings")?;
                let calendar_item = make("calendar", "dockmenu.openCalendar")?;
                let menu = Menu::with_items(app, &[&calendar_item, &settings_item, &restart_item, &quit_item])?;
                let ah = app.handle().clone();
                TrayIconBuilder::new()
                    .icon(app.default_window_icon().unwrap().clone())
                    .tooltip("Portik")
                    .menu(&menu)
                    .on_menu_event(move |_, event| match event.id().as_ref() {
                        "quit" => {
                            crate::commands::restore_taskbar_and_exit(&ah);
                        }
                        "restart" => {
                            crate::state::SHUTTING_DOWN.store(true, std::sync::atomic::Ordering::Relaxed);
                            for (label, w) in ah.webview_windows() {
                                if crate::state::is_notch_label(&label) || crate::state::is_dock_label(&label) {
                                    if let Ok(hwnd) = w.hwnd() { unregister_appbar_native(hwnd); }
                                }
                            }
                            if let Some(w) = ah.get_webview_window("settings") { let _ = w.destroy(); }
                            if let Some(w) = ah.get_webview_window("calendar") { let _ = w.destroy(); }
                            crate::record::finish();
                            std::env::set_var("PORTIK_RESTARTING", "1");
                            close_single_instance_handles();
                            crate::on_top::release_all();

                            ah.restart();
                        }
                        "settings" => {
                            crate::commands::open_settings_window(ah.clone());
                        }
                        "calendar" => {
                            crate::commands::open_calendar_window(ah.clone());
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            crate::commands::open_settings_window(tray.app_handle().clone());
                        }
                    })
                    .build(app)?;
            }
            Ok(())
        })
        .build(context())
        .expect("error while building tauri application");
    app.run(|app, event| {
        if let tauri::RunEvent::Exit = event {
            crate::record::finish();
            crate::diagnostics::clean_exit("event loop ended");
            crate::taskbar_progress::return_tasks();
            crate::on_top::release_all();
            set_taskbar_visibility(true, true);
            NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
            crate::game_boost::restore(app);
        }
    });
}

/// The app's config with this run's browser flags on every configured window (monitor copies come from it too).
fn context() -> tauri::Context<tauri::Wry> {
    let mut context = tauri::generate_context!();
    for window in &mut context.config_mut().app.windows {
        window.additional_browser_args = Some(webview_args::get().to_string());
    }
    context
}

/// Commands that start programs, end them, delete things or change where keys and texts go. The windows that only show something (screen
/// capture, pins, translation, calendar, usage) never need them, so a script that got into one cannot.
fn refused(window: &str, command: &str) -> bool {
    // The file that moves Portik holds every key: only Settings writes or opens it.
    if command.starts_with("transfer_") {
        return window != "settings";
    }
    // Finding and opening any file is quick search's alone.
    if command.starts_with("file_search") || command == "file_open" {
        return window != "search";
    }
    // A transcript is its own window's; others only open it (without a file).
    if command.starts_with("transcript_") && command != "transcript_open" {
        return window != "transcript";
    }
    // The disk tab's commands read the whole disk and move files to the bin: the system assistant's alone.
    if command.starts_with("disk_") || command.starts_with("copies_") {
        return window != "assistant";
    }
    // What opens with Windows and what is installed changes only from the system assistant.
    if matches!(command, "startup_set" | "program_uninstall") {
        return window != "assistant";
    }
    let shows_only = matches!(window, "shot" | "translate" | "calendar" | "claude-usage" | "rec" | "long") || window.starts_with("pin-");
    shows_only
        && matches!(
            command,
            "phone_start" | "phone_words" | "phone_desk" | "phone_keep" | "phone_forget" | "phone_input" | "deck_save" | "phone_stop" | "phone_answer" | "phone_send_files" | "phone_send_text" | "phone_take_back" |
            "open_app" | "mode_apply" | "launch_new_instance" | "jump_list" | "jump_list_open" | "tray_click" | "shelf_open" | "end_task" | "port_kill" | "cleanup_run" | "power_action" | "recycle_paths" | "empty_recycle_bin" | "reset_settings" | "import_settings"
                | "ai_connect" | "ai_forget" | "chat_connect" | "chat_forget" | "cloudflare_setup"
                | "shelf_convert" | "converter_run" | "converter_reveal" | "converter_open" | "converter_take" | "converter_look" | "converter_cancel" | "engine_install" | "engine_cancel" | "transcript_open"
        )
}

fn guarded(
    handler: impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    move |invoke| {
        if refused(invoke.message.webview_ref().label(), invoke.message.command()) {
            invoke.resolver.reject("not allowed from this window");
            return true;
        }
        handler(invoke)
    }
}

#[cfg(test)]
mod guard_tests {
    #[test]
    fn viewers_cannot_start_programs_but_the_dock_can() {
        assert!(super::refused("pin-3", "open_app"));
        assert!(super::refused("shot", "end_task"));
        assert!(super::refused("shot", "mode_apply"));
        assert!(!super::refused("dock", "mode_apply"));
        assert!(super::refused("shot", "jump_list_open"));
        assert!(super::refused("shot", "tray_click"));
        assert!(super::refused("translate", "ai_connect"));
        assert!(super::refused("dock", "transfer_save"));
        assert!(!super::refused("settings", "transfer_save"));
        assert!(super::refused("dock", "startup_set"));
        assert!(super::refused("widget-1", "program_uninstall"));
        assert!(!super::refused("assistant", "program_uninstall"));
        assert!(super::refused("shot", "converter_run"));
        assert!(super::refused("pin-3", "engine_install"));
        assert!(!super::refused("dock", "open_app"));
        assert!(!super::refused("translate", "clip_paste_text"));
        assert!(super::refused("dock", "transcript_start"));
        assert!(!super::refused("transcript", "transcript_start"));
        assert!(super::refused("rec", "transcript_open"));
        assert!(!super::refused("search", "transcript_open"));
        assert!(!super::refused("rec", "record_transcript"));
        assert!(super::refused("dock", "disk_recycle"));
        assert!(super::refused("search", "copies_scan"));
        assert!(!super::refused("assistant", "disk_scan"));
        assert!(!super::refused("assistant", "copies_recycle"));
    }
}
