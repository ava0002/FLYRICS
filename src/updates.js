const SIX_HOURS = 6 * 60 * 60 * 1000;

function createUpdates({ updater, version, refresh, notify, openNotes, timers = globalThis }) {
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  // The public download link uses the same installer name for every version.
  updater.disableDifferentialDownload = true;

  let phase = 'idle', latest, progress = 0, interval, reminder;
  let lastCheck = 0;
  function set(next) {
    phase = next;
    refresh();
  }
  function announce() {
    const ready = phase === 'ready';
    notify(ready ? 'FLYRICS ' + latest + ' is ready' : 'FLYRICS ' + latest + ' is available',
      ready ? 'Choose Install & Restart in the tray menu.' : 'Right-click the tray icon to download the update.');
  }
  function later() {
    timers.clearTimeout(reminder);
    reminder = timers.setTimeout(() => {
      reminder = null;
      if (phase === 'available' || phase === 'ready') announce();
    }, SIX_HOURS);
    notify('Reminder set', 'FLYRICS will remind you in six hours while running.');
  }
  async function check(manual = false) {
    if (['checking', 'downloading', 'installing', 'ready'].includes(phase)) return;
    lastCheck = Date.now();
    const previous = latest;
    set('checking');
    try {
      const result = await updater.checkForUpdates();
      if (!result) throw Error('Updater unavailable');
      if (!result.isUpdateAvailable) {
        latest = null;
        set('current');
        if (manual) notify('FLYRICS is up to date', 'Installed version ' + version);
        return;
      }
      const info = result.updateInfo;
      if (!info.files?.some(file => file.url === 'FLYRICS-Setup-x64.exe' && file.sha512)) {
        throw Error('Missing Windows installer or checksum');
      }
      latest = info.version;
      set('available');
      if (latest !== previous || manual) announce();
    } catch {
      set('offline');
      if (manual) notify('Could not check for updates', 'Check your connection and try again.');
    }
  }
  async function download() {
    if (phase !== 'available') return;
    timers.clearTimeout(reminder);
    progress = 0;
    set('downloading');
    try {
      const paths = await updater.downloadUpdate();
      if (!paths?.length) throw Error('No verified installer');
      set('ready');
      announce();
    } catch {
      set('failed');
      notify('Update download failed', 'Check for updates to retry. Nothing was installed.');
    }
  }
  function installFailed() {
    if (phase !== 'installing') return;
    set('failed');
    notify('Could not start the installer', 'Check for updates to retry.');
  }
  function install() {
    if (phase !== 'ready') return;
    timers.clearTimeout(reminder);
    set('installing');
    try { updater.quitAndInstall(false, true); } catch { installFailed(); }
  }
  function onProgress({percent}) {
    if (phase !== 'downloading' || !Number.isFinite(percent)) return;
    const next = Math.min(99, Math.max(0, Math.floor(percent)));
    if (next !== progress) {
      progress = next;
      refresh();
    }
  }
  // Check and download errors also reject their promises. Installation reports via events.
  updater.on('error', installFailed);
  updater.on('download-progress', onProgress);
  function menu() {
    const labels = {
      current: 'Up to date', checking: 'Checking for updates…', offline: 'Update check unavailable',
      available: 'Update available — v' + latest, downloading: 'Downloading update… ' + progress + '%',
      ready: 'Update ready — v' + latest, installing: 'Starting installer…', failed: 'Update failed'
    };
    const items = [{label: 'FLYRICS v' + version, enabled: false}];
    if (labels[phase]) items.push({label: labels[phase], enabled: false});
    if (phase === 'available') items.push({label: 'Download Update', click: download});
    if (phase === 'ready') items.push({label: 'Install && Restart', click: install});
    if (phase === 'available' || phase === 'ready') {
      items.push({label: "What's New", click: () => openNotes(latest)}, {label: 'Remind Me Later', click: later});
    }
    if (!['checking','ready','downloading','installing'].includes(phase)) {
      items.push({label: 'Check for Updates', click: () => check(true)});
    }
    return items;
  }
  // One contextual action. Never let a stale download click become an install.
  function settingsButton() {
    switch (phase) {
      case 'available': return {label: 'Download Update', action: 'download'};
      case 'downloading': return {label: 'Downloading… ' + progress + '%'};
      case 'ready': return {label: 'Install & Restart', action: 'install'};
      case 'installing': return {label: 'Starting installer…'};
      case 'failed': return {label: 'Retry Update', action: 'retry'};
      default: return null;
    }
  }
  return {
    menu, settingsButton,
    onSettingsOpen() {
      if (['idle','current','offline'].includes(phase) && Date.now() - lastCheck >= 60000) {
        return check();
      }
    },
    async settingsAction(action) {
      if (!action || settingsButton()?.action !== action) return;
      if (action === 'install') return install();
      if (action === 'retry') await check();
      if (phase === 'available') return download();
    },
    start() {
      if (interval) return;
      interval = timers.setInterval(() => check(), SIX_HOURS);
      return check();
    },
    stop() {
      timers.clearInterval(interval);
      timers.clearTimeout(reminder);
      updater.off('download-progress', onProgress);
    }
  };
}
module.exports = { createUpdates };
