# How to Build, Verify & Install Your Windows `.exe` Safely (v1.1.1)

Everything is configured inside `desktop/` to minimize antivirus false positives.

## Why Antivirus Warnings Happen (Important Honesty Note)
- Your app code itself contains **no malware or scripts** — it only connects to your clinic website and Firebase Firestore.
- Windows Defender and third-party antivirus software (Avast, McAfee, Quick Heal, Norton, etc.) sometimes warn on **brand-new unsigned `.exe` files** because they don't yet have a paid **Code Signing Certificate** or download reputation.
- In **v1.1.1**, we made 3 key fixes to dramatically reduce false positives:
  1. **Removed the `portable` self-extracting `.exe`** (the #1 cause of antivirus false positives).
  2. Switched to a **standard non-elevated Windows installer** (`asInvoker`, `allowElevation: false`, `compression: "normal"`) with full publisher metadata.
  3. Generated **`SHA256SUMS.txt`** on every build so you can verify file integrity, plus built-in support for a real **Code Signing Certificate** (`WIN_CSC_LINK` & `WIN_CSC_KEY_PASSWORD` GitHub Secrets) whenever you purchase one.

## Step 1: Push & Download v1.1.1
1. Click the **GitHub** button in AI Studio and push to `rubanrajofficial2602/Kamatchi-Nalam-Physio-Care`.
2. Open **Actions → Build Windows Desktop Installer (.exe)** on GitHub and wait for the green checkmark ✅.
3. Download **`KamatchiNalam-Windows-EXE`** under **Artifacts** and unzip it.
4. Run **`KamatchiNalam-PhysioCare-Setup-1.1.1.exe`**.

## Step 2: If Windows Defender / SmartScreen Still Prompts
- **SmartScreen ("Windows protected your PC"):** Click **More info → Run anyway** once.
- **If Windows Defender quarantined the file:**
  1. Submit it as a **free false-positive review** to Microsoft Security Intelligence:
     `https://www.microsoft.com/en-us/wdsi/filesubmission`
     (Choose *Software developer*, upload `KamatchiNalam-PhysioCare-Setup-1.1.1.exe` — Microsoft typically clears false positives within 24–48 hours.)
  2. **Temporary trusted option on your own clinic PC:** Open *Windows Security → Virus & threat protection → Protection history*, review the exact file `KamatchiNalam-PhysioCare-Setup-1.1.1.exe`, and click **Restore / Allow** (only if you downloaded it directly from your own GitHub Actions run!).

## Best Zero-Warning Alternative (Free, Instant!)
Open **`https://kamatchinalamphysiocare.com`** in **Chrome or Edge on Windows** and click **Install App** in the address bar.
You get a **Desktop shortcut, taskbar icon, and standalone app window** with **zero antivirus or SmartScreen warnings ever** because it runs inside Microsoft Edge / Google Chrome's signed executable.

## Optional: Permanent Verified Publisher Signing (No Warnings on Any PC)
If you want every patient/staff PC to show your verified clinic name with zero SmartScreen prompts:
1. Purchase an **OV/EV Windows Code Signing Certificate** (e.g. DigiCert, Sectigo, SSL.com, or Azure Trusted Signing).
2. Add two secrets in GitHub → *Settings → Secrets and variables → Actions*:
   - `WIN_CSC_LINK` (base64 `.pfx` certificate)
   - `WIN_CSC_KEY_PASSWORD` (certificate password)
3. Re-run the workflow — GitHub Actions automatically signs the `.exe` installer!
