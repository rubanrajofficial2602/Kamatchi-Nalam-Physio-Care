# Kamatchi Nalam Physio Care

Comprehensive physiotherapy clinic management platform featuring a bilingual public website, **Clinic Desk Portal**, **Admin Portal**, **Super Admin Portal**, **Installable Desktop Web App (PWA)**, and **All Windows Support Packages (v1.3.0)** powered by React, Vite, Express, TypeScript, and Firebase Firestore.

> **Direct Windows Downloads (All Options):** [Download Latest Release (v1.3.0)](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)

---

## Portals & Routes

| Portal | Route | Purpose |
| --- | --- | --- |
| **User Website** | `/` | Clinic overview, services, booking, Google directions & reviews |
| **Clinic Portal** | `/clinic` | Patient registration, queue & custom walk-in slots, initial assessments, clinical notes, billing & reports |
| **Admin Portal** | `/admin` | CMS, services, expenses & income, clinic bill dues & payables, **Care+ AI Bot** training studio |
| **Super Admin Portal** | `/super-admin` | Platform controls, governance, portal settings & oversight |
| **Patient Reviews** | `/review` | Direct patient feedback & Google review link |
| **Nalam Courses** | `/courses` | Patient & staff physiotherapy course portal |

---

## Key Clinical & Operations Features

- **Initial Assessments:** Full intake workflow (default submitted-records ledger with **Create New** button), interactive **Pain Diagram & Visual Analog Scale (VAS)**, **Posture Analysis Sheet** (all 18 posture checks with L/R/B/L tags and plumb-line marking), aligned **A4 Print Sheet**, and **PDF / Word / Excel / CSV / HTML / TXT / JSON** exports.
- **Clinical Notes:** SOAP notes, Joint Goniometer ROM, Home Exercise Program, **Functional Status** patient-rated pain scales with score calculators & interpretations, and **Patient Education** with general exercise guidelines.
- **Queue, Shift & Walk-Ins:** Live queue tracking with custom walk-in time slot creation.
- **Finance & Bill Dues:** Income/expense tracking with integrated clinic-side bill dues and payables management.
- **Care+ AI Bot Studio (Admin):** Chunked multi-file upload, manual notes/Q&A training, and grounded closed-domain answering strictly from uploaded training sources.
- **Persistent Data Sync:** Backed by **Firebase Firestore** with offline-resilient service worker caching for zero-data-loss publishing.

---

## Windows Desktop Application & Support Files (v1.3.0)

Located inside `/desktop/` with automated Windows cloud builds via `.github/workflows/build-windows-exe.yml`.

### Available Windows Support Options (Pick What Works Best on Your PC)
1. **Installable Web App (PWA — Recommended):** Open the live app in **Chrome or Edge** and click **Install App**. Zero antivirus warnings, works on 32-bit & 64-bit Windows with offline startup.
2. **Zero-Installer Launchers (`.bat` & `.url`):** `KamatchiNalam-NoInstall-Launchers-1.3.0.zip` — no installer, no admin rights, creates Desktop shortcuts in one click.
3. **Unpacked Desktop App (`.zip`):** `KamatchiNalam-PhysioCare-NoInstall-1.3.0-x64.zip` (64-bit) & `ia32.zip` (32-bit) — extract and run directly.
4. **Standard Installer (`.exe`):** `KamatchiNalam-PhysioCare-Setup-1.3.0-x64.exe` (64-bit) & `ia32.exe` (32-bit).

### Included Desktop App Features (v1.3.0)
- **Dynamic Animated Splash Screen:** Aurora motion, orbital logo ring, ECG movement wave, live greeting & real-time startup progress stages
- **Built-in Print Preview Studio (`Ctrl+P`):** Live PDF preview with printer selector, Paper Size (`A4`/`Letter`/`Legal`/`A5`), Portrait/Landscape, Margins, Scale slider, Copies, **Save as PDF**, and **Print Now**
- **Quick Command Palette (`Ctrl+K`):** Spotlight-style floating launcher for instant portal switching, tools, folders & settings
- **Stylized In-Built About Window:** Live system/runtime info, connection ping health check, one-click folder openers, full features & shortcuts tabs, and **Copy Diagnostics**
- **Always on Top (`Ctrl+Shift+T`) & Eye-Comfort Reading Mode:** Pin window above other apps or soften brightness for evening shifts
- **Capture Snapshot (PNG):** One-click screenshot saved directly into `Documents\KamatchiNalam-Exports\YYYY-MM-DD\`
- **Zoom Memory:** Remembers preferred zoom level per clinic workstation
- **System Tray** with quick portal shortcuts (`Portals → Quit Completely` to exit)
- **Auto-Start with Windows** toggle (`Actions → Start Automatically with Windows`)
- **Dual-Monitor / Multi-Window Mode** (`Portals → Open in New Window`)
- **Global Shortcuts:** `Ctrl+Shift+C` (Clinic), `Ctrl+Shift+A` (Admin), `Ctrl+Shift+S` (Super Admin), `Ctrl+Shift+P` (Print Preview), `Ctrl+Shift+T` (Pin Window)
- **Smart Printer Settings:** Choose installed A4/thermal printers + optional silent print
- **Auto-Organized Exports:** Saves files into `Documents\KamatchiNalam-Exports\YYYY-MM-DD\`
- **Daily Local Auto-Backup:** Saves snapshots in `Documents\KamatchiNalam-Backups\` (keeps latest 30)
- **Reception Privacy PIN Lock:** `Ctrl+L` lock with live clock, idle auto-lock, shake feedback & scrypt-hashed PIN without losing unsaved work
- **Hybrid Offline Reconnect:** Persistent cache, backup/export access, HTTP 404/5xx auto-fallback, and live server URL switcher
- **Auto-Updater** via GitHub Releases (`electron-updater`)
- **Native Windows Notifications** for exports, snapshots, backups, offline state, and updates

> On first launch of an unsigned `.exe` in Windows, if SmartScreen appears, click **More info → Run anyway** once.  
> See [`WINDOWS_EXE_GUIDE.md`](WINDOWS_EXE_GUIDE.md) for the full beginner walkthrough.

---

## Local Development

### Web Application
```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and fill in your environment variables (never commit real secrets).

```bash
npm run build   # Production frontend build
npm run lint    # TypeScript check
```

### Windows Desktop App
```bash
cd desktop
npm install
npm start       # Launch Electron locally
npm run build:win
```

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, jsPDF
- **Backend:** Node.js, Express (`server.ts`), Firebase Firestore & Authentication
- **Desktop:** Electron 35, electron-builder, electron-updater
- **CI/CD:** GitHub Actions (`windows-latest`)

---

## Security Notes

- Never commit API keys, `.env` files, or `.data/` runtime files.
- Keep **Firebase Authentication** and `firestore.rules` enabled for all Admin, Clinic, and Care+ collections.
- When using a custom domain (e.g. `https://kamatchinalamphysiocare.com`), ensure it is added under **Firebase Console → Authentication → Settings → Authorized domains**.
