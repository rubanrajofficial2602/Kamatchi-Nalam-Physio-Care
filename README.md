# Kamatchi Nalam Physio Care

Comprehensive physiotherapy clinic management platform featuring a bilingual public website, **Clinic Desk Portal**, **Admin Portal**, **Super Admin Portal**, **Installable Desktop Web App (PWA)**, and **3 Separate Standalone Windows Desktop Apps in ONE ZIP (v1.4.0)** powered by React, Vite, Express, TypeScript, and Firebase Firestore.

> **Direct Windows Downloads (3-in-1 ZIP):** [Download Latest Release (v1.4.0)](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)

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

## Windows Desktop Applications — 3 Separate Apps in ONE ZIP (v1.4.0)

Located inside `/desktop/` with automated Windows cloud builds via `.github/workflows/build-windows-exe.yml`.

### Download **`KamatchiNalam-All-3-Separate-Apps-1.4.0.zip`**
Contains **3 completely separate, non-linked standalone Windows desktop apps** (each with its own App ID, login session, `userData` folder, Exports/Backups folders, global focus shortcut, tray icon, and blocked cross-portal navigation):

| Folder Inside ZIP | Standalone App | Portal Route | Focus Shortcut | Separate Storage Folders |
| --- | --- | --- | --- | --- |
| **`1-Clinic-Portal/`** | **Kamatchi Nalam Clinic Portal** | `/clinic` | `Ctrl+Shift+C` | `KamatchiNalam-Clinic-Exports` / `-Backups` |
| **`2-Admin-Portal/`** | **Kamatchi Nalam Admin Portal** | `/admin` | `Ctrl+Shift+A` | `KamatchiNalam-Admin-Exports` / `-Backups` |
| **`3-Super-Admin-Portal/`** | **Kamatchi Nalam Super Admin Portal** | `/super-admin` | `Ctrl+Shift+S` | `KamatchiNalam-SuperAdmin-Exports` / `-Backups` |

Each folder includes its **64-bit Setup Installer (`.exe`)**, **Portable No-Install App (`.zip`)**, and **Zero-Installer Launcher (`.bat`)**. All 3 apps can be installed and run **simultaneously side-by-side** with zero conflicts.

### Built-In Features in Each Standalone App
- **True Portal Isolation:** Zero links or switching to the other portals; SPA & window navigation into other portal routes is blocked
- **Dynamic Animated Splash Screen:** Shows only that app's title, aurora motion, orbital logo ring, ECG wave & live startup progress
- **Built-in Print Preview Studio (`Ctrl+P`):** Live PDF preview with printer selector, Paper Size (`A4`/`Letter`/`Legal`/`A5`), Portrait/Landscape, Margins, Scale slider, Copies, **Save as PDF**, and **Print Now**
- **Quick Command Palette (`Ctrl+K`):** Spotlight-style floating launcher scoped exclusively to that standalone app
- **Stylized In-Built About Window:** App ID, runtime info, connection ping check, folder openers, features/shortcuts tabs, and **Copy Diagnostics**
- **Always on Top (`Ctrl+Shift+T`), Eye-Comfort Mode, Snapshot PNG Capture, Zoom Memory & Dual-Monitor Windows**
- **Reception Privacy PIN Lock (`Ctrl+L`):** Live clock, idle auto-lock, shake feedback & scrypt-hashed PIN
- **System Tray, Auto-Start Toggle, Daily Local Auto-Backup (latest 30), Hybrid Offline Reconnect & Safe Update Check**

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

### Windows Desktop Apps (3 Separate Builds)
```bash
cd desktop
npm install
npm start                    # Launch default profile (Clinic) locally
npm run build:win:dry-run    # Validate all 3 isolated portal build configs
npm run build:win:all-portals # Build Clinic, Admin & Super Admin separately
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
