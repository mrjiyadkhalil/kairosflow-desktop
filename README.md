# KairosFlow Desktop

A standalone Windows desktop application built with **Electron + React + Vite + TypeScript** that delivers an Ultra-Minimal Zen Studio Pomodoro experience, works 100% offline-first, and syncs seamlessly with your **Clerk** authentication and **Firebase Firestore** database (`users/{clerkUserId}`).

## Setup

1. Install dependencies:
   ```powershell
   npm install
   ```
   *(If npm 12+ skips postinstall scripts for Electron or esbuild, run `node node_modules/esbuild/install.js; node node_modules/electron/install.js`.)*

2. Configure Cloud Sync (optional — works offline in Guest Mode without `.env`):
   - Copy `.env.example` to `.env`
   - Fill in `VITE_CLERK_PUBLISHABLE_KEY` and your `VITE_FIREBASE_*` credentials.

## Scripts

- **Development (Vite + Electron concurrently)**:
  ```powershell
  npm run dev
  ```
- **Type-check & Frontend Build**:
  ```powershell
  npm run build
  ```
- **Build Windows NSIS Installer & Portable `.exe`**:
  ```powershell
  npm run build:win
  ```
  Installers are output to the `release/` folder.

## Global Windows Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + P` | Play / Pause Timer |
| `Ctrl + Shift + M` | Toggle Always-on-Top Mini Floating Timer |
| `Ctrl + Shift + K` | Show / Hide KairosFlow Window |
