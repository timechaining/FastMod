<div align="center">

# FastMod

**轻量级 Windows 游戏 Mod 管理器与启动器**

由 **Antigravity** 与 **Gemini 4 Neon** 开发

简体中文 | [English](./README_EN.md)

[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Rust](https://img.shields.io/badge/Rust-2021-DEA584?logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?logo=windows&logoColor=white)](#)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](./LICENSE)

</div>

---

## 简介

**FastMod** 是一款基于 Tauri v2 与 React 构建的 Windows 游戏 Mod 管理与启动工具，专注于解决传统 Mod 目录无封面预览、同角色皮肤冲突难管理以及社区下载流程繁琐的问题。

内置 **《绝区零》（XXMI / 3DMigoto）** 与 **《白银之城》（UE `~mods`）** 开箱即用预设，同时支持在界面中添加自定义游戏。

## 界面预览

![绝区零](./docs/screenshots/zzz.jpg)

![白银之城](./docs/screenshots/silver-palace.jpg)

## 核心功能

- **多游戏托管与进程监控**：支持游戏独立页面管理、启动程序关联与真实游戏进程状态监控，一键拉起游戏并追踪运行状态。
- **隔离库与目录联接部署**：Mod 统一存放在中央库中，启用/禁用时通过 Windows **NTFS Directory Junction（目录联接）** 零拷贝挂载；非 NTFS 分区自动安全回退为受控复制部署。
- **便捷导入与封面管理**：支持拖入 `.zip` / `.7z` / `.rar` / `.pak` 或文件夹自动拆包并提取预览图；详情页支持 `Ctrl+V` 粘贴剪贴板图片作为封面；支持一键扫描收编已有 Mod 目录。
- **角色分组与冲突防护**：按角色、UI/玩法等分类整理 Mod，支持单角色防冲突互斥开关与一键保存/切换搭配预设（Presets）。
- **内置 GameBanana 浏览器与下载器**：支持浏览 `Mods / Tools / Sounds`、切换 `All / SFW / NSFW` 过滤、同步角色分类及头像、粘贴链接直达下载；支持实时速率显示、断点暂停/继续与取消清理。
- **混合三引擎自动翻译**：中文界面下自动翻译 GameBanana Mod 标题与详情，支持多路在线回退（`Edge → MyMemory → Google` + SQLite 缓存）、纯本地离线 ONNX 模型（`Xenova/opus-mt-en-zh`）以及本地 AI / OpenAI 兼容接口（如 Ollama）。
- **双语界面与运行日志**：支持简体中文 / English 即时切换；内置运行日志查看器，支持级别筛选与一键脱敏复制（自动隐藏本地用户名路径）。

## 技术栈

- **桌面壳子与后端**：Tauri v2、Rust（`rusqlite`、`junction`、`reqwest`、`tokio`、`zip`、`sevenz-rust`、`sysinfo`）
- **前端界面**：React 19、TypeScript、Vite 6、Tailwind CSS v4、Framer Motion、Zustand
- **本地离线翻译**：`@huggingface/transformers`（Web Worker + ONNX Runtime WASM）

## 本地开发与构建

### 环境要求

- Windows 10 / 11（需 WebView2 Runtime）
- Node.js 20+ 与 pnpm 9+
- Rust Stable（MSVC 工具链）

### 常用命令

```bash
# 安装依赖
pnpm install

# 启动开发模式
pnpm tauri dev

# 构建安装包（.msi / .exe）
pnpm tauri build

# 运行 Rust 后端测试
cd src-tauri
cargo test
```

### 说明

- `.rar` 解压会自动调用本机已安装的 WinRAR（`UnRAR.exe`）、7-Zip 或系统内置 `tar`。
- 配置文件、SQLite 数据库、默认 Mod 库与日志保存在 `%APPDATA%\com.fastmod.app\`（可在设置中修改 Mod 库存储位置）。

## 贡献者

- **xinghedu**
- **Antigravity (Gemini 4 Neon)**

## 免责声明与开源协议

- 本项目仅执行本地文件整理、目录联接挂载及常规程序启动，不包含内存注入、文件篡改或反作弊绕过功能。请遵守各游戏服务条款，使用第三方 Mod 的风险由用户自行承担。
- FastMod 为独立开源项目，与相关游戏官方、XXMI 及 GameBanana 无从属关系；内置图标与美术素材版权归原版权方所有。
- 基于 [GNU General Public License v3.0 (GPL-3.0)](./LICENSE) 协议开源。
