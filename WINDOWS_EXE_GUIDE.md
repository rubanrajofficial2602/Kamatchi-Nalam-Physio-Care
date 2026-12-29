# Windows Installation Guide — All Support Files (v1.3.0)

If a `.exe` installer does not install or gets blocked on your Windows PC, you now have **4 working Windows options** — from **zero-antivirus browser install** to **32-bit & 64-bit desktop packages**.

## Option 1: Install App Directly in Chrome / Edge (Recommended — Zero Antivirus Warnings)
Works on **every Windows PC (32-bit & 64-bit, Windows 7/8/10/11)** with **no installer, no admin rights, and zero antivirus/SmartScreen warnings**.
1. Open the published app URL in **Google Chrome** or **Microsoft Edge**.
2. Click the **Install App** button in the top bar (or bottom-left inside Clinic / Admin / Super Admin portals), **or** click the Install icon in the browser address bar.
3. You get a **Desktop shortcut, taskbar icon, standalone window, and offline cache** with live Firebase sync.

## Option 2: Zero-Installer Windows Launchers (`.bat` & `.url`)
Best for strict clinic/office PCs where `.exe` installers are blocked.
1. Go to **[GitHub Releases (Latest)](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)**.
2. Download **`KamatchiNalam-NoInstall-Launchers-1.3.0.zip`** (or any individual `.bat`/`.url` file).
3. Double-click:
   - `KamatchiNalam-Clinic-Launcher.bat` (Clinic Desk window)
   - `KamatchiNalam-Admin-Launcher.bat` (Admin window)
   - `KamatchiNalam-SuperAdmin-Launcher.bat` (Super Admin window)
   - `KamatchiNalam-Create-Desktop-Shortcuts.bat` (adds all 4 shortcuts to your Desktop!)

## Option 3: Unpacked Desktop App (`.zip` — No Installer)
Best if the installer wizard won't open on your PC.
1. Download from **[GitHub Releases](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)**:
   - **64-bit Windows 10/11:** `KamatchiNalam-PhysioCare-NoInstall-1.3.0-x64.zip`
   - **32-bit Windows 7/8/10:** `KamatchiNalam-PhysioCare-NoInstall-1.3.0-ia32.zip`
2. Right-click the `.zip` → **Extract All...** (do **not** run inside the zip preview).
3. Open the extracted folder and run **`Kamatchi Nalam Physio Care.exe`**.

## Option 4: Standard Windows Setup Installer (`.exe`)
1. Download from **[GitHub Releases](https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest)**:
   - **64-bit Windows 10/11:** `KamatchiNalam-PhysioCare-Setup-1.3.0-x64.exe`
   - **32-bit Windows 7/8/10:** `KamatchiNalam-PhysioCare-Setup-1.3.0-ia32.exe`
2. Run the file. If SmartScreen shows *"Windows protected your PC"*, click **More info → Run anyway** once.

## Why Antivirus Sometimes Warns on Unsigned `.exe` Files
- Your application contains no malware — it connects only to your clinic web app and Firebase.
- Brand-new **unsigned** `.exe` files can trigger Windows SmartScreen or third-party antivirus prompts until signed with a paid **Code Signing Certificate**.
- **Permanent solutions:** Use **Option 1 (Install App / PWA)** or **Option 2 (`.bat` launchers)** for zero warnings, or add `WIN_CSC_LINK` & `WIN_CSC_KEY_PASSWORD` secrets in GitHub Actions once you purchase an Authenticode certificate.
- Every release includes **`SHA256SUMS.txt`** so you can verify file integrity.
