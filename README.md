# KairosFlow Desktop

A cross-platform desktop application (Windows, macOS, Linux) built with **Tauri v2 + Rust + React + Vite + TypeScript** that delivers an Ultra-Minimal Zen Studio Pomodoro experience, works 100% offline-first, and syncs seamlessly with your **Clerk** authentication and **Firebase Firestore** database (`users/{clerkUserId}`).

## Prerequisites

- **Node.js** 20+
- **Rust** (stable toolchain via [rustup](https://rustup.rs/))
- Platform-specific Tauri v2 prerequisites (WebView2 on Windows, Xcode Command Line Tools on macOS, WebKitGTK on Linux)

## Setup

1. Install dependencies:
   ```powershell
   npm install
   ```

2. Configure Cloud Sync (optional — works offline in Guest Mode without `.env`):
   - Copy `.env.example` to `.env`
   - Fill in `VITE_CLERK_PUBLISHABLE_KEY` and your `VITE_FIREBASE_*` credentials.

## Scripts

- **Development (Vite + Tauri v2)**:
  ```powershell
  npm run dev
  ```
- **Type-check**:
  ```powershell
  npm run typecheck
  ```
- **Type-check & Frontend Build**:
  ```powershell
  npm run build
  ```
- **Build Native Tauri v2 Installer/Bundle**:
  ```powershell
  npm run tauri:build
  ```
  Bundles are output to `src-tauri/target/release/bundle/`.

## Global Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + P` | Play / Pause Timer |
| `Ctrl + Shift + M` | Toggle Always-on-Top Mini Floating Timer |
| `Ctrl + Shift + K` | Show / Hide KairosFlow Window |
