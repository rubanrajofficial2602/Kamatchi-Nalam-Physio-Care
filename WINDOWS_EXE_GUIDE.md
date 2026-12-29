# How to Build & Use Your Windows `.exe` Desktop App (v1.1.0)

Everything is built and verified inside `desktop/` with zero errors.

## Step 1: Push to GitHub
Click the **GitHub** button in AI Studio and push/sync to `rubanrajofficial2602/Kamatchi-Nalam-Physio-Care`.

## Step 2: Download Your Windows `.exe`
1. Open your repository on **github.com → Actions**.
2. Open **Build Windows Desktop Installer (.exe)** (it starts automatically when pushed, or click **Run workflow**).
3. Wait 2–4 minutes until the green checkmark ✅ appears.
4. Click the run → **Artifacts → KamatchiNalam-Windows-EXE** to download:
   - **`KamatchiNalam-PhysioCare-Setup-1.1.0.exe`** — Full Windows installer (Desktop + Start Menu shortcuts).
   - **`KamatchiNalam-PhysioCare-Portable-1.1.0.exe`** — Single-file portable app (no install needed).

> On first launch in Windows, if SmartScreen appears, click **More info → Run anyway** once.

## Included Advanced Desktop Features (v1.1.0)
- **System Tray** — Runs quietly near the Windows clock with 1-click portal shortcuts (use **Portals → Quit Completely** to exit).
- **Auto-Start with Windows** — Toggle under **Actions → Start Automatically with Windows**.
- **Dual-Monitor / Multi-Window** — **Portals → Open in New Window (Dual Monitor)**.
- **Global Shortcuts** — `Ctrl+Shift+C` (Clinic), `Ctrl+Shift+A` (Admin), `Ctrl+Shift+S` (Super Admin), `Ctrl+Shift+P` (Quick Print).
- **Smart Printer Settings** — Choose any installed A4/thermal printer + optional silent print under **Actions → Printer Settings**.
- **Auto-Organized Exports** — Saves PDF/Word/Excel/CSV into `Documents\KamatchiNalam-Exports\YYYY-MM-DD\`.
- **Daily Local Auto-Backup** — Saves timestamped snapshots to `Documents\KamatchiNalam-Backups\` (keeps latest 30) plus manual **Backup Local Data Now**.
- **Reception Privacy PIN Lock** — **Security → Set Lock PIN...**, **Lock Screen Now (`Ctrl+L`)**, and **Auto-Lock After Idle** (preserves unsaved form edits behind the lock!).
- **Hybrid Offline Reconnect** — Persistent cache, offline reconnect assistant, backup/export folder buttons & live server URL switcher.
- **Auto-Updater** — Checks GitHub Releases automatically and prompts **Restart to Update** when a newer `.exe` is released.
- **Native Windows Notifications** — Alerts for exports, backups, offline state, tray minimize, and updates.
- **Branded Splash Screen & Diagnostics** — Purple startup screen plus **Help → Connection Check & Diagnostics** (ping speed, cache clear, user data folder).
