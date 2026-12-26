const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdates } = require('../src/updates');

function fixture() {
  const updater = new EventEmitter();
  const notes = [], notices = [], installs = [];
  const timers = {
    setInterval(fn, delay) { this.check = fn; this.interval = delay; return 1; },
    setTimeout(fn, delay) { this.remind = fn; this.delay = delay; return 2; },
    clearInterval() { this.check = null; },
    clearTimeout() { this.remind = null; }
  };
  updater.checkForUpdates = async () => ({isUpdateAvailable:true,updateInfo:{
    version:'3.0.0',files:[{url:'FLYRICS-Setup-x64.exe',sha512:'fixture'}]}});
  updater.downloadUpdate = async () => ['verified'];
  updater.quitAndInstall = (...args) => installs.push(args);
  const ui = createUpdates({updater,timers,version:'2.1.2',refresh:()=>{},
    notify: title => notices.push(title),openNotes: v => notes.push(v)});
  const find = label => ui.menu().find(item => item.label === label);
  return {updater,ui,find,notices,notes,installs,timers};
}

test('Automatic checks and reminder use six hours and never install on quit', async () => {
  const {ui,updater,timers,find,notes,notices,installs} = fixture();
  await ui.start();
  assert.equal(updater.autoDownload,false);
  assert.equal(updater.autoInstallOnAppQuit,false);
  assert.equal(timers.interval,21600000);
  find("What's New").click();
  assert.deepEqual(notes,['3.0.0']);
  find('Remind Me Later').click();
  assert.equal(timers.delay,21600000);
  await timers.check();
  timers.remind();
  assert.equal(notices.length,3);
  assert.deepEqual(installs,[]);
  ui.stop();
  assert.equal(timers.check,null);
});

test('Offline startup is quiet and manual retries show status', async () => {
  const {ui,updater,find,notices} = fixture();
  updater.checkForUpdates = async () => {throw Error('offline');};
  await ui.start();
  assert.deepEqual(notices,[]);
  await find('Check for Updates').click();
  assert.equal(notices.length,1);
  updater.checkForUpdates = async () => ({isUpdateAvailable:false});
  await find('Check for Updates').click();
  assert(find('Up to date'));
  assert(!find('Download Update'));
});

test('No update without a checksum', async () => {
  const {ui,updater,find} = fixture();
  updater.checkForUpdates = async () => ({isUpdateAvailable:true,updateInfo:{files:[]}});
  await ui.start();
  assert(!find('Download Update'));
});

test('Progress, duplicate clicks, explicit restart and installation errors', async () => {
  const {ui,updater,find,installs} = fixture();
  await ui.start();
  const download = find('Download Update').click;
  const task = download();
  updater.emit('download-progress',{percent:42.3});
  assert(find('Downloading update… 42%'));
  assert(!find('Install && Restart'));
  await task;
  await download();
  const install = find('Install && Restart').click;
  assert.deepEqual(installs,[]);
  install();
  install();
  assert.deepEqual(installs,[[false,true]]);
  updater.emit('error',Error('blocked'));
  assert(find('Check for Updates'));
});

test('Gear offers one action for each phase and ignores stale clicks', async () => {
  const {ui,updater,installs,find} = fixture();
  assert.equal(ui.settingsButton(),null);
  await ui.start();
  assert.deepEqual(ui.settingsButton(),{label:'Download Update',action:'download'});
  await ui.settingsAction('install');
  assert.deepEqual(installs,[]);
  const task = ui.settingsAction('download');
  updater.emit('download-progress',{percent:63});
  assert.deepEqual(ui.settingsButton(),{label:'Downloading… 63%'});
  await task;
  assert(find('Install && Restart'));
  assert.deepEqual(ui.settingsButton(),{label:'Install & Restart',action:'install'});
  await ui.settingsAction('download');
  assert.deepEqual(installs,[]);
  await ui.settingsAction('install');
  await ui.settingsAction('install');
  assert.deepEqual(installs,[[false,true]]);
});

test('Gear stays unchanged when current or offline and avoids repeated checks', async () => {
  const {ui,updater} = fixture();
  let checks = 0;
  updater.checkForUpdates = async () => { checks++; return {isUpdateAvailable:false}; };
  await ui.onSettingsOpen();
  await ui.onSettingsOpen();
  assert.equal(checks,1);
  assert.equal(ui.settingsButton(),null);
  updater.checkForUpdates = async () => {throw Error('offline');};
  await ui.start();
  assert.equal(ui.settingsButton(),null);
});

test('A failed download can be retried from settings without triggering installation', async () => {
  const {ui,updater,installs} = fixture();
  await ui.start();
  updater.downloadUpdate = async () => {throw Error('network');};
  await ui.settingsAction('download');
  assert.equal(ui.settingsButton().action,'retry');
  updater.downloadUpdate = async () => ['verified'];
  await ui.settingsAction('retry');
  assert.equal(ui.settingsButton().action,'install');
  assert.deepEqual(installs,[]);
});
