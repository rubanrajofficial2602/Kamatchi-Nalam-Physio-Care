# How to Download Your Windows `.exe` Installer (Beginner Guide)

Everything technical is **already built and ready** inside the `desktop/` folder and `.github/workflows/build-windows-exe.yml`. You do **not** need to write any code or install Node.js on your PC!

## Step 1: Publish Your Live Web App First
Click the **Publish** button so your latest Clinic, Admin, and Super Admin portals are live online. Your Windows app connects to your live cloud server & Firebase Firestore so **no data is ever lost**.

## Step 2: Sync This Project to GitHub
1. Click the **GitHub** button in AI Studio.
2. Connect your free GitHub account and create/select a repository (e.g., `kamatchi-nalam-physio`).
3. Click **Push / Sync**.

## Step 3: Download Your Windows `.exe` File (Automatic Cloud Build)
1. Open your repository on **github.com**.
2. Click the **Actions** tab at the top.
3. On the left, click **Build Windows Desktop Installer (.exe)**.
4. If it is not already running, click **Run workflow → Run workflow** (takes about 2–4 minutes).
5. When the green checkmark ✅ appears, click the completed run.
6. Under **Artifacts**, click **KamatchiNalam-Windows-EXE** to download a `.zip` containing:
   - **`KamatchiNalam-PhysioCare-Setup-1.0.0.exe`** — Full Windows installer (creates Desktop + Start Menu shortcuts).
   - **`KamatchiNalam-PhysioCare-Portable-1.0.0.exe`** — Single-file portable app (runs immediately with no installation).

> **Note for first launch on Windows:** Because this installer does not have a paid code-signing certificate yet, Windows may show *"Windows protected your PC"*. Click **More info → Run anyway** once to open it safely.

## Inside the Windows App
- Top menu **Portals**: switch instantly between **Clinic Portal**, **Admin Portal**, **Super Admin Portal**, and **User Website**, or choose your default startup portal.
- Top menu **Actions**: **Print Current Sheet (`Ctrl+P`)**, **Reload**, or **Switch Live Server URL** (between `https://kamatchinalamphysiocare.com` and your AI Studio published backup URL).
- Every update you publish from AI Studio appears automatically inside the Windows app — **no need to reinstall the `.exe` for normal web updates!**
