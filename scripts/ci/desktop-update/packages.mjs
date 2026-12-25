/**
 * What the update test knows about each kind of package: how it is installed, which version the
 * system reports, and which processes of the app are running. All of it is read outside the app,
 * so that a restarted app cannot vouch for itself.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const text = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
export const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const DEB = 'world-script-studio';
const APPIMAGE = path.join(os.homedir(), 'Applications', 'WorldScript.AppImage');

/** pid -> what tells one build of the app from another. */
function linuxProcesses() {
  const found = new Map();
  for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      const exe = path.basename(readlinkSync(`/proc/${pid}/exe`).replace(' (deleted)', ''));
      if (exe === 'worldscript-studio') found.set(Number(pid), digest(`/proc/${pid}/exe`));
    } catch {
      // The process ended, or belongs to somebody else.
    }
  }
  return found;
}

const powershell = (script) => text('powershell', '-NoProfile', '-Command', script);
const UNINSTALL = `Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like 'WorldScript Studio*' } | Select-Object -First 1`;
const windowsExe = () =>
  path.join(
    powershell(`(${UNINSTALL}).InstallLocation`).replaceAll('"', ''),
    'worldscript-studio.exe',
  );

function windowsProcesses() {
  const list = powershell(
    'Get-Process worldscript-studio -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.MainModule.FileVersionInfo.ProductVersion)" }; exit 0',
  );
  return new Map(
    list
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.split(' '))
      .map(([pid, version]) => [Number(pid), version]),
  );
}

const linux = {
  data: path.join(os.homedir(), '.local/share/com.worldscript.studio'),
  processes: linuxProcesses,
  start: () => {},
  capabilities: (exe) => ({ 'tauri:options': { application: exe } }),
  attachesToRunningApp: false,
};

export const PACKAGES = {
  deb: {
    ...linux,
    target: 'linux-x86_64-deb',
    install: (file) => text('sudo', 'dpkg', '-i', file),
    exe: () => '/usr/bin/worldscript-studio',
    version: () => /^Version: (.*)$/m.exec(text('dpkg', '-s', DEB))?.[1],
  },
  appimage: {
    ...linux,
    target: 'linux-x86_64',
    install: (file) => {
      mkdirSync(path.dirname(APPIMAGE), { recursive: true });
      copyFileSync(file, APPIMAGE);
      chmodSync(APPIMAGE, 0o755);
    },
    exe: () => APPIMAGE,
    // An AppImage carries no version for the system: it is one of the two files, or neither.
    version: (known) => known.get(digest(APPIMAGE)) ?? 'unknown',
  },
  nsis: {
    target: 'windows-x86_64',
    data: path.join(os.homedir(), 'AppData/Roaming/com.worldscript.studio'),
    processes: windowsProcesses,
    install: (file) => text(file, '/S'),
    exe: windowsExe,
    version: () => powershell(`(${UNINSTALL}).DisplayVersion`),
    start: (exe) => spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(),
    // The debugging port comes from a policy the workflow sets; wry ignores the other ways (#1217).
    capabilities: () => ({
      browserName: 'webview2',
      'ms:edgeOptions': { debuggerAddress: '127.0.0.1:9222' },
    }),
    attachesToRunningApp: true,
  },
};
