# Windows Installation Guide — 3 Separate Standalone Apps in ONE ZIP (v1.5.0)

Every release packages **3 completely separate, non-linked Windows desktop applications** inside **one single ZIP file**:
**`KamatchiNalam-All-3-Separate-Apps-1.5.0.zip`**

Each app has its own App ID, desktop shortcut, login session, `userData` folder, Exports folder, Backups folder, tray icon, and global focus shortcut — so you can install and run all 3 side-by-side simultaneously on the same PC with zero conflicts.

## Download & Extract
1. Go to **[GitHub Releases (Latest)](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)**.
2. Download **`KamatchiNalam-All-3-Separate-Apps-1.5.0.zip`**.
3. Right-click the ZIP → **Extract All...** (do **not** run files from inside the ZIP preview).

## Choose the Standalone App You Need

| Folder Inside ZIP | App Name | Dedicated Portal | Focus Shortcut | Separate Local Folders |
| --- | --- | --- | --- | --- |
| **`1-Clinic-Portal/`** | Kamatchi Nalam Clinic Portal | `/clinic` | `Ctrl+Shift+C` | `Documents\KamatchiNalam-Clinic-Exports` & `-Backups` |
| **`2-Admin-Portal/`** | Kamatchi Nalam Admin Portal | `/admin` | `Ctrl+Shift+A` | `Documents\KamatchiNalam-Admin-Exports` & `-Backups` |
| **`3-Super-Admin-Portal/`** | Kamatchi Nalam Super Admin Portal | `/super-admin` | `Ctrl+Shift+S` | `Documents\KamatchiNalam-SuperAdmin-Exports` & `-Backups` |

Inside **each** folder you get 3 ways to run it:
1. **Setup Installer (`.exe`):** Standard Windows installer with Desktop & Start Menu shortcuts. If SmartScreen shows *"Windows protected your PC"*, click **More info → Run anyway** once.
2. **Portable No-Install App (`.zip`):** Extract and run the `.exe` directly without running an installer wizard.
3. **Zero-Installer Launcher (`.bat`):** Opens the portal in Chrome/Edge app mode with zero antivirus warnings and no admin rights required.

## Zero-Antivirus Option (Works on 32-bit & 64-bit Windows)
Open the live web app in **Google Chrome** or **Microsoft Edge** and click **Install App** in the top bar for a standalone desktop window with zero SmartScreen/antivirus warnings.

## Why Antivirus Sometimes Warns on Unsigned `.exe` Files
- Brand-new **unsigned** `.exe` files can trigger Windows SmartScreen prompts until signed with a paid Authenticode **Code Signing Certificate**.
- Add `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets in GitHub Actions to sign all 3 apps automatically.
- Verify every downloaded file against **`SHA256SUMS.txt`**.
