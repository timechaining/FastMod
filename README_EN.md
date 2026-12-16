<div align="center">

# FastMod

**A Lightweight Visual Mod Manager & Launcher for Windows**

Developed by **Antigravity** and **Gemini 4 Neon**

[简体中文](./README.md) | English

[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Rust](https://img.shields.io/badge/Rust-2021-DEA584?logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?logo=windows&logoColor=white)](#)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](./LICENSE)

</div>

---

## Overview

**FastMod** is a desktop Mod Manager and Launcher for Windows built with Tauri v2 and React. It addresses the lack of visual previews, character skin conflicts, and fragmented GameBanana workflows in traditional raw mod directories.

Built-in presets are included for **Zenless Zone Zero (XXMI / 3DMigoto)** and **Silver Palace (UE `~mods`)**, and custom games can also be added from the UI.

## Screenshots

![Zenless Zone Zero](./docs/screenshots/zzz.jpg)

![Silver Palace](./docs/screenshots/silver-palace.jpg)

## Core Features

- **Multi-Game Management & Process Tracking**: Separate game pages, executable association, and real game process monitoring.
- **Isolated Library & Junction Deployment**: Stores mods in a central library and mounts/unmounts them via zero-copy Windows **NTFS Directory Junctions** (with automatic tracked copy fallback on non-NTFS drives).
- **Easy Import & Cover Management**: Drag and drop `.zip` / `.7z` / `.rar` / `.pak` or folders with automatic preview image extraction; paste covers via `Ctrl+V` in the detail drawer; one-click adoption of existing mod directories.
- **Character Grouping & Conflict Prevention**: Group mods by character/category, toggle per-character mutual exclusion to prevent conflicting skins, and save/switch **Mod Presets**.
- **Built-in GameBanana Browser & Downloader**: Browse `Mods / Tools / Sounds`, filter `All / SFW / NSFW`, sync character categories and icons, paste direct URLs, and manage downloads with live speed, pause/resume (HTTP `Range`), and cancel cleanup.
- **Hybrid 3-Engine Translation**: Automatically translates GameBanana mod titles and descriptions when UI language is Chinese, supporting online multi-provider fallback (`Edge → MyMemory → Google` + SQLite cache), offline ONNX (`Xenova/opus-mt-en-zh`), or local Ollama / OpenAI-compatible APIs.
- **Bilingual UI & Runtime Logs**: Switch between `简体中文` and `English`; inspect runtime logs in-app with severity filters and one-click user-path redaction.

## Tech Stack

- **Shell & Backend**: Tauri v2, Rust (`rusqlite`, `junction`, `reqwest`, `tokio`, `zip`, `sevenz-rust`, `sysinfo`)
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Zustand
- **Offline Translation**: `@huggingface/transformers` (Web Worker + ONNX Runtime WASM)

## Development & Building

### Prerequisites

- Windows 10 / 11 (with WebView2 Runtime)
- Node.js 20+ and pnpm 9+
- Rust Stable (MSVC toolchain)

### Commands

```bash
# Install dependencies
pnpm install

# Run development mode
pnpm tauri dev

# Build installers (.msi / .exe)
pnpm tauri build

# Run Rust tests
cd src-tauri
cargo test
```

### Notes

- `.rar` extraction automatically uses locally installed WinRAR (`UnRAR.exe`), 7-Zip, or Windows `tar` when available.
- Configs, SQLite database, default mod library, and logs are stored under `%APPDATA%\com.fastmod.app\` (library root can be moved in Settings).

## Contributors

- **xinghedu**
- **Antigravity (Gemini 4 Neon)**

## Disclaimer & License

- FastMod only performs local file management, directory junction mapping, and standard process launching. It does not inject into memory, modify game binaries, or bypass anti-cheat systems. Users are responsible for complying with each game's Terms of Service.
- FastMod is an independent open-source project unaffiliated with game publishers, XXMI, or GameBanana. All bundled icons and artwork belong to their respective owners.
- Licensed under [GNU General Public License v3.0 (GPL-3.0)](./LICENSE).
