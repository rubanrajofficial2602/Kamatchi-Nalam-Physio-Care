import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const PKG_PATH = path.join(__dirname, 'package.json');
const PROFILE_PATH = path.join(__dirname, 'app-profile.json');
const OUTPUT_ROOT = path.join(__dirname, 'dist-portals');

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
const APP_VERSION = pkg.version;
const DRY_RUN = process.argv.includes('--dry-run');

export const PORTAL_PROFILES = [
  {
    key: 'clinic',
    folderName: '1-Clinic-Portal',
    launcherFile: 'KamatchiNalam-Clinic-Launcher.bat',
    appId: 'com.kamatchinalamphysiocare.clinic',
    productName: 'Kamatchi Nalam Clinic Portal',
    shortName: 'Clinic Portal',
    portalPath: '/clinic',
    fileSlug: 'KamatchiNalam-ClinicPortal',
    npmName: 'kamatchi-nalam-clinic-portal',
    userDataFolder: 'KamatchiNalam-ClinicPortal',
    partition: 'persist:kamatchi-clinic',
    exportsFolder: 'KamatchiNalam-Clinic-Exports',
    backupsFolder: 'KamatchiNalam-Clinic-Backups',
    focusShortcut: 'CommandOrControl+Shift+C',
    focusShortcutLabel: 'Ctrl+Shift+C',
    tagline: 'Standalone Clinic Desk Desktop App',
    description: 'Standalone Windows Desktop Application for Kamatchi Nalam Clinic Desk Portal',
    aboutSummary:
      'This standalone Windows application is dedicated exclusively to the Kamatchi Nalam Clinic Desk Portal — patient registration, queue & walk-in slots, initial assessments, clinical notes, billing, and exports with real-time Firebase Firestore sync.',
    commandDesc: 'Return to Clinic Desk queue, walk-ins, assessments & billing',
    blockedPaths: ['/admin', '/super-admin'],
  },
  {
    key: 'admin',
    folderName: '2-Admin-Portal',
    launcherFile: 'KamatchiNalam-Admin-Launcher.bat',
    appId: 'com.kamatchinalamphysiocare.admin',
    productName: 'Kamatchi Nalam Admin Portal',
    shortName: 'Admin Portal',
    portalPath: '/admin',
    fileSlug: 'KamatchiNalam-AdminPortal',
    npmName: 'kamatchi-nalam-admin-portal',
    userDataFolder: 'KamatchiNalam-AdminPortal',
    partition: 'persist:kamatchi-admin',
    exportsFolder: 'KamatchiNalam-Admin-Exports',
    backupsFolder: 'KamatchiNalam-Admin-Backups',
    focusShortcut: 'CommandOrControl+Shift+A',
    focusShortcutLabel: 'Ctrl+Shift+A',
    tagline: 'Standalone Admin Operations Desktop App',
    description: 'Standalone Windows Desktop Application for Kamatchi Nalam Admin Portal',
    aboutSummary:
      'This standalone Windows application is dedicated exclusively to the Kamatchi Nalam Admin Portal — CMS, services, income & expenses, clinic bill dues, payables, and Care+ AI training studio with real-time Firebase Firestore sync.',
    commandDesc: 'Return to Admin CMS, expenses, bill dues & Care+ Studio',
    blockedPaths: ['/clinic', '/super-admin'],
  },
  {
    key: 'super-admin',
    folderName: '3-Super-Admin-Portal',
    launcherFile: 'KamatchiNalam-SuperAdmin-Launcher.bat',
    appId: 'com.kamatchinalamphysiocare.superadmin',
    productName: 'Kamatchi Nalam Super Admin Portal',
    shortName: 'Super Admin Portal',
    portalPath: '/super-admin',
    fileSlug: 'KamatchiNalam-SuperAdminPortal',
    npmName: 'kamatchi-nalam-superadmin-portal',
    userDataFolder: 'KamatchiNalam-SuperAdminPortal',
    partition: 'persist:kamatchi-superadmin',
    exportsFolder: 'KamatchiNalam-SuperAdmin-Exports',
    backupsFolder: 'KamatchiNalam-SuperAdmin-Backups',
    focusShortcut: 'CommandOrControl+Shift+S',
    focusShortcutLabel: 'Ctrl+Shift+S',
    tagline: 'Standalone Super Admin Governance Desktop App',
    description: 'Standalone Windows Desktop Application for Kamatchi Nalam Super Admin Portal',
    aboutSummary:
      'This standalone Windows application is dedicated exclusively to the Kamatchi Nalam Super Admin Portal — platform controls, governance, portal configuration, and oversight with real-time Firebase Firestore sync.',
    commandDesc: 'Return to Super Admin platform controls & governance',
    blockedPaths: ['/clinic', '/admin'],
  },
];

const APP_FILES = [
  'main.cjs',
  'preload.cjs',
  'splash-preload.cjs',
  'lock-preload.cjs',
  'print-preview-preload.cjs',
  'about-preload.cjs',
  'palette-preload.cjs',
  'splash.html',
  'lock.html',
  'pin-dialog.html',
  'print-preview.html',
  'about.html',
  'command-palette.html',
  'app-profile.json',
  'assets/**/*',
  'package.json',
];

function buildProfilePayload(profile) {
  return {
    key: profile.key,
    appId: profile.appId,
    productName: profile.productName,
    shortName: profile.shortName,
    portalPath: profile.portalPath,
    fileSlug: profile.fileSlug,
    npmName: profile.npmName,
    userDataFolder: profile.userDataFolder,
    partition: profile.partition,
    exportsFolder: profile.exportsFolder,
    backupsFolder: profile.backupsFolder,
    focusShortcut: profile.focusShortcut,
    focusShortcutLabel: profile.focusShortcutLabel,
    tagline: profile.tagline,
    description: profile.description,
    aboutSummary: profile.aboutSummary,
    commandDesc: profile.commandDesc,
    blockedPaths: profile.blockedPaths,
  };
}

function buildElectronBuilderConfig(profile) {
  return {
    extends: null,
    appId: profile.appId,
    productName: profile.productName,
    copyright: 'Copyright © 2026 Kamatchi Nalam Physio Care',
    compression: 'normal',
    npmRebuild: false,
    directories: {
      output: path.posix.join('dist-portals', profile.key),
    },
    extraMetadata: {
      name: profile.npmName,
      productName: profile.productName,
      description: profile.description,
      version: APP_VERSION,
    },
    files: APP_FILES,
    win: {
      icon: 'assets/icon.ico',
      artifactName: `${profile.fileSlug}-NoInstall-\${version}-\${arch}.\${ext}`,
      requestedExecutionLevel: 'asInvoker',
      verifyUpdateCodeSignature: false,
      target: [
        { target: 'nsis', arch: ['x64'] },
        { target: 'zip', arch: ['x64'] },
      ],
    },
    nsis: {
      artifactName: `${profile.fileSlug}-Setup-\${version}-\${arch}.\${ext}`,
      oneClick: false,
      perMachine: false,
      allowElevation: false,
      allowToChangeInstallationDirectory: true,
      runAfterFinish: true,
      deleteAppDataOnUninstall: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: profile.productName,
      uninstallDisplayName: profile.productName,
      installerIcon: 'assets/icon.ico',
      uninstallerIcon: 'assets/icon.ico',
      installerHeaderIcon: 'assets/icon.ico',
    },
  };
}

function resolveElectronBuilderCli() {
  try {
    const pkgPath = require.resolve('electron-builder/package.json', { paths: [__dirname] });
    const ebPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const binRel =
      typeof ebPkg.bin === 'string'
        ? ebPkg.bin
        : ebPkg.bin && (ebPkg.bin['electron-builder'] || Object.values(ebPkg.bin)[0]);
    if (binRel) {
      return path.resolve(path.dirname(pkgPath), binRel);
    }
  } catch {
    // Fallback below
  }
  const fallback = path.join(__dirname, 'node_modules', 'electron-builder', 'cli.js');
  if (fs.existsSync(fallback)) return fallback;
  throw new Error('Could not locate local electron-builder CLI. Run "npm install" inside desktop/.');
}

function validateConfig(config) {
  if (config.extends !== null) {
    throw new Error('Config must set extends: null to avoid merging desktop/package.json build settings');
  }
  const iconPath = path.join(__dirname, config.win.icon);
  if (!fs.existsSync(iconPath)) {
    throw new Error(`Missing icon file: ${iconPath}`);
  }
  if (!config.win.icon.endsWith('.ico')) {
    throw new Error(`win.icon must be .ico (got ${config.win.icon})`);
  }
  if (config.win.legalTrademarks) {
    throw new Error('Forbidden electron-builder v26 property: win.legalTrademarks');
  }
  if (config.win.publisherName) {
    throw new Error('Omit win.publisherName on unsigned builds');
  }
  if (config.win.artifactName.includes('${target}')) {
    throw new Error('win.artifactName must not contain ${target}');
  }
  for (const entry of config.files) {
    if (entry.includes('*')) continue;
    const p = path.join(__dirname, entry);
    if (!fs.existsSync(p)) {
      throw new Error(`Missing file listed in build.files: ${entry}`);
    }
  }
}

function run() {
  const originalProfile = fs.existsSync(PROFILE_PATH)
    ? fs.readFileSync(PROFILE_PATH, 'utf8')
    : null;
  const tempConfigs = [];

  try {
    if (!DRY_RUN) {
      fs.rmSync(OUTPUT_ROOT, { recursive: true, force: true });
      fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
    }

    const uniqueAppIds = new Set();
    const uniquePartitions = new Set();
    const uniqueUserData = new Set();

    for (const profile of PORTAL_PROFILES) {
      if (uniqueAppIds.has(profile.appId)) throw new Error(`Duplicate appId: ${profile.appId}`);
      if (uniquePartitions.has(profile.partition))
        throw new Error(`Duplicate partition: ${profile.partition}`);
      if (uniqueUserData.has(profile.userDataFolder))
        throw new Error(`Duplicate userDataFolder: ${profile.userDataFolder}`);
      uniqueAppIds.add(profile.appId);
      uniquePartitions.add(profile.partition);
      uniqueUserData.add(profile.userDataFolder);

      const ebConfig = buildElectronBuilderConfig(profile);
      validateConfig(ebConfig);

      const configFileName = `electron-builder.${profile.key}.json`;
      const configPath = path.join(__dirname, configFileName);
      tempConfigs.push(configPath);

      console.log(
        `\n=== [${profile.folderName}] ${profile.productName} (${profile.appId}) v${APP_VERSION} ===`
      );

      if (DRY_RUN) {
        console.log(
          `DRY RUN OK -> config: ${configFileName} | output: ${ebConfig.directories.output} | setup: ${ebConfig.nsis.artifactName} | zip: ${ebConfig.win.artifactName} | partition: ${profile.partition} | shortcut: ${profile.focusShortcutLabel}`
        );
        continue;
      }

      const cliPath = resolveElectronBuilderCli();
      fs.writeFileSync(PROFILE_PATH, JSON.stringify(buildProfilePayload(profile), null, 2), 'utf8');
      fs.writeFileSync(configPath, JSON.stringify(ebConfig, null, 2), 'utf8');

      const result = spawnSync(
        process.execPath,
        [cliPath, '--config', configPath, '--win', '--x64', '--publish', 'never'],
        {
          cwd: __dirname,
          stdio: 'inherit',
          shell: false,
          env: process.env,
        }
      );

      if (result.error) {
        throw result.error;
      }
      if (result.status !== 0) {
        throw new Error(
          `electron-builder failed for ${profile.productName} with exit code ${result.status}`
        );
      }

      const outDir = path.join(__dirname, ebConfig.directories.output);
      const builtFiles = fs.existsSync(outDir) ? fs.readdirSync(outDir) : [];
      console.log(`Built ${profile.shortName} files:`, builtFiles);
    }

    console.log(
      DRY_RUN
        ? '\nAll 3 isolated portal build configurations validated successfully.'
        : '\nAll 3 separate Windows desktop applications built successfully!'
    );
  } finally {
    for (const tempFile of tempConfigs) {
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // Ignore cleanup errors
      }
    }
    if (originalProfile !== null) {
      try {
        fs.writeFileSync(PROFILE_PATH, originalProfile, 'utf8');
      } catch {
        // Ignore restore errors
      }
    }
  }
}

run();
