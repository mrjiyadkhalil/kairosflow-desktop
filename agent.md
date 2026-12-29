# Agent Rules — KairosFlow Desktop

This file defines mandatory rules for AI agents working in this repository (`kairosflow-desktop`).

## 1. Build Policy (Strict)

- **Do NOT build locally on your own.** Never run local build commands (such as `npm run build`, `npm run build:win`, `npm run build:mac`, `npm run build:linux`, `npm run build:fast`, `npm run build:portable-fast`, `vite build`, `electron-builder`, etc.) on the user's computer automatically.
- **Always build for all 3 platforms on GitHub (Windows, macOS, and Linux).** Whenever this project is built or released via GitHub Actions, it MUST build for **Windows**, **macOS**, and **Linux** together using [`.github/workflows/build-release.yml`](.github/workflows/build-release.yml) (via `workflow_dispatch` or pushing a `v*` tag). Never ship a single-OS-only build unless the user explicitly asks to build only specific OS targets.
- **Explicit user permission required for local builds.** Only run a build on the local machine if the user explicitly instructs or approves it.

## 2. Release & Git Hygiene

- Do not push version tags (`v*`), create releases, or force-push without explicit user confirmation.
- Never commit generated build artifacts (`dist/`, `release/`) or local environment files (`.env`).

## 3. Secrets & Environment Variables

- Never hardcode or commit API keys or secrets (Clerk, Firebase, etc.).
- Local development uses `.env` (see `.env.example`), while CI builds read secrets from GitHub Actions repository secrets.

## 4. Code & Project Conventions

- Keep changes minimal, focused, and consistent with the existing React + TypeScript + Vite + Electron (`electron/main.cjs`) structure.
- Always inform the user clearly before running long-running commands, installing new dependencies, or making breaking changes.
