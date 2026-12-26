const { app, BrowserWindow, globalShortcut } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

app.disableHardwareAcceleration();
const profile = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'flyrics-check-'));
app.setPath('userData', profile);
fs.writeFileSync(path.join(profile, 'flyrics-data.json'), JSON.stringify({lyricOffsetMs:1850}));
globalShortcut.register = () => true;
const commands = [];
let sample = { title: 'Fixture', artist: 'Test', duration: 90000, position: 0, playing: true };
require('../src/media').request = async (_, action) => {
  if (action === 'read') return sample;
  commands.push(action);
  return { ok: true };
};
require('../src/lyrics').lookup = async () => ({
  kind: 'synced', lines: [{ timeMs: 0, text: 'A' }, { timeMs: 4000, text: 'B' },
    { timeMs: 15000, text: '🎵' }, { timeMs: 16000, text: 'C' },
    { timeMs: 20000, text: '[Instrumental]' }, { timeMs: 23000, text: 'D' }]
});

// Keep both windows off the user's desktop while exercising their real renderers.
const visible = new Set();
const errors = [];
app.on('browser-window-created', (_, win) => {
  win.show = win.showInactive = () => visible.add(win);
  win.isVisible = () => visible.has(win);
  win.hide = () => visible.delete(win);
  win.webContents.on('console-message', details => {
    if (details.level === 'error') errors.push(details.message);
  });
});
async function until(check, label) {
  for (let n = 0; n < 80; n++) {
    if (await check()) return;
    await delay(50);
  }
  throw Error(label + ' timed out. ' + errors.join(' '));
}
// Exercise the packaged tray and settings IPC without any network or real installer.
const updater = new (require('node:events').EventEmitter)();
let completeDownload, installs = 0;
updater.checkForUpdates = async () => ({isUpdateAvailable:true, updateInfo:{
  version:'9.0.0',files:[{url:'FLYRICS-Setup-x64.exe',sha512:'fixture'}]}});
updater.downloadUpdate = () => new Promise(resolve => { completeDownload = resolve; });
updater.quitAndInstall = () => { installs++; };
const updateModule = require('../src/updates');
const makeUpdates = updateModule.createUpdates;
updateModule.createUpdates = options => makeUpdates({...options,updater,notify:()=>{}});
Object.defineProperty(app, 'isPackaged', {value:true});
require('../src/main');
async function test() {
  await app.whenReady();
  const [overlay] = BrowserWindow.getAllWindows();
  const run = js => overlay.webContents.executeJavaScript(js);
  await until(() => !overlay.webContents.isLoading() && run("document.querySelector('#currentLine')?.textContent === 'A'"), 'Initial line');
  assert.equal(await run('document.title'), 'FLYRICS');
  assert(fs.existsSync(path.join(profile, 'flyrics-data.json')));
  sample.playing = false;
  sample.position = 3000;
  await until(() => run("document.querySelector('[data-action=toggle]').title === 'Play'"), 'Paused at 3s');
  assert.equal(await run("document.querySelector('#currentLine').textContent"), 'A', 'Ignore global advance from earlier versions');
  sample.position = 4000;
  await until(() => run("document.querySelector('#currentLine').textContent === 'B'"), 'Seek');
  sample.playing = false;
  for (const [position, expected] of [[3999,'A'], [4000,'B'], [15500,'B'], [16000,'C'], [19999,'C'], [20000,'🎵'], [22999,'🎵'], [23000,'D']]) {
    sample.position = position;
    await delay(320);
    assert.equal(await run("document.querySelector('#currentLine').textContent"), expected);
    assert.equal(await run("document.querySelector('#prevLine').textContent + document.querySelector('#nextLine').textContent").then(s => /🎵|Instrumental/.test(s)), false);
  }
  sample.playing = true;
  await run("overlayApi.setMode('focus')");
  await until(() => run("document.querySelector('#overlay').classList.contains('mode-focus')"), 'Mode');
  await run("document.querySelectorAll('[data-action]').forEach(b => b.click())");
  await until(() => commands.length === 3, 'Controls');
  assert.deepEqual(commands, ['previous', 'toggle', 'next']);
  await run("document.querySelector('#settings').click()");
  const panel = () => BrowserWindow.getAllWindows().find(w => w !== overlay);
  await until(() => panel() && visible.has(panel()), 'Settings');
  const menu = js => panel().webContents.executeJavaScript(js);
  async function choose(label) {
    await until(() => menu("!!Array.from(document.querySelectorAll('button')).find(b => b.textContent === " + JSON.stringify(label) + " && (b.click(), true))"), label);
  }
  await until(() => menu("document.querySelector('main > button:first-child')?.textContent === 'Download Update'"), 'Gear update action');
  assert.equal(await menu("document.querySelectorAll('#update').length"),1);
  assert.equal(await menu("document.body.innerText.includes('Check for Updates')"),false);
  await choose('Download Update');
  await until(() => !!completeDownload, 'Download requested');
  updater.emit('download-progress',{percent:42});
  await until(() => menu("document.querySelector('#update:disabled')?.textContent === 'Downloading… 42%'"), 'Gear progress');
  completeDownload(['fixture']);
  await choose('Install & Restart');
  await until(() => installs === 1, 'Install requested');
  await choose('Timing · Automatic');
  await choose('Delay Lyrics 100 ms');
  await menu("document.querySelector('.back').click()");
  sample.title = 'New fixture';
  sample.playing = false;
  sample.position = 4000;
  await until(() => run("document.querySelector('#status').textContent.includes('New fixture')"), 'Track changed');
  assert.equal(await run("document.querySelector('#currentLine').textContent"), 'B', 'Tuning resets with a new recording');
  await choose('Theme');
  await choose('Neon Pulse');
  await menu("document.querySelector('.back').click()");
  await choose('Auto-Hide on Pause');
  sample.playing = false;
  await until(() => !visible.has(overlay), 'Hide paused overlay');
  await choose('Auto-Hide on Pause');
  await until(() => visible.has(overlay), 'Restore paused overlay when auto-hide disabled');
  await until(() => run("document.querySelector('#overlay').dataset.theme === 'neon'"), 'Theme');
  await choose('Auto-Hide on Pause');
  await until(() => !visible.has(overlay), 'Hide again');
  sample.playing = true;
  await until(() => visible.has(overlay), 'Resume');
  await run('overlayApi.hideOverlay()');
  sample.playing = false;
  await delay(600);
  sample.playing = true;
  await delay(600);
  assert.equal(visible.has(overlay), false, 'Respect manual hide on resume');
  sample = {};
  await until(() => run("document.querySelector('#focusLine').textContent === ''"), 'Clear disconnected track');
  assert.deepEqual(errors, []);
  console.log('Overlay, seek, mode, controls, settings, auto-hide and disconnect passed');
}
setTimeout(() => app.exit(2), 20000);
test().then(() => app.exit(0), err => { console.error(err); app.exit(1); });
