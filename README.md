# Kamatchi Nalam Physio Care

Comprehensive physiotherapy clinic management platform featuring a bilingual public website, **Clinic Desk Portal**, **Admin Portal**, **Super Admin Portal**, and an **Advanced Windows Desktop App (v1.1.2)** powered by React, Vite, Express, TypeScript, and Firebase Firestore.

> **Direct Windows App Download (no ZIP extraction):** [Download Latest Installer (.exe)](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)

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
- **Persistent Data Sync:** Backed by **Firebase Firestore** with local backup support for zero-data-loss publishing.

---

## Windows Desktop Application (v1.1.0)

Located inside `/desktop/` with automated Windows cloud builds via `.github/workflows/build-windows-exe.yml`.

### Included Desktop Features
- **System Tray** with quick portal shortcuts (`Portals → Quit Completely` to exit)
- **Auto-Start with Windows** toggle (`Actions → Start Automatically with Windows`)
- **Dual-Monitor / Multi-Window Mode** (`Portals → Open in New Window`)
- **Global Shortcuts:** `Ctrl+Shift+C` (Clinic), `Ctrl+Shift+A` (Admin), `Ctrl+Shift+S` (Super Admin), `Ctrl+Shift+P` (Quick Print)
- **Smart Printer Settings:** Choose installed A4/thermal printers + optional silent print
- **Auto-Organized Exports:** Saves files into `Documents\KamatchiNalam-Exports\YYYY-MM-DD\`
- **Daily Local Auto-Backup:** Saves snapshots in `Documents\KamatchiNalam-Backups\` (keeps latest 30)
- **Reception Privacy PIN Lock:** `Ctrl+L` lock, idle auto-lock, and secure SHA/scrypt-hashed PIN without losing unsaved work
- **Hybrid Offline Reconnect:** Persistent cache, backup/export access, and live server URL switcher
- **Auto-Updater** via GitHub Releases (`electron-updater`)
- **Native Windows Notifications** for exports, backups, offline state, and updates
- **Branded Splash Screen & Connection Check Diagnostics**

### How to Download the Windows `.exe`
1. Open **Actions → Build Windows Desktop Installer (.exe)** on GitHub.
2. Wait for the green checkmark ✅ (or click **Run workflow**).
3. Download **`KamatchiNalam-Windows-EXE`** under **Artifacts**:
   - `KamatchiNalam-PhysioCare-Setup-1.1.0.exe` (Installer)
   - `KamatchiNalam-PhysioCare-Portable-1.1.0.exe` (Portable)

> On first launch in Windows, if SmartScreen appears, click **More info → Run anyway** once.  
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
