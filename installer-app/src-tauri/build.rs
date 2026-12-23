use std::path::Path;

fn main() {
    let payload = Path::new("payload.zip");
    if !payload.exists() {
        println!("cargo:warning=payload.zip is a placeholder — run scripts/build-payload step before shipping this installer");
        std::fs::write(payload, []).expect("failed to write placeholder payload.zip");
    }

    // Run from Downloads and then elevated: load system DLLs from System32 only, never from beside the exe.
    if std::env::var("CARGO_CFG_TARGET_ENV").is_ok_and(|e| e == "msvc") {
        println!("cargo:rustc-link-arg-bins=/DEPENDENTLOADFLAG:0x800");
    }

    tauri_build::build()
}
