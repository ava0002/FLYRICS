const {app, BrowserWindow, globalShortcut} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');

app.disableHardwareAcceleration();
app.setPath('userData', fs.mkdtempSync(path.join(require('node:os').tmpdir(),'flyrics-timing-')));
globalShortcut.register = () => true;
let anchor;
const lines = Array.from({length:24}, (_,i) => ({timeMs:600 + 221*i, text:'Cue ' + i}));
require('../src/media').request = async () => {
  const sampled = Date.now();
  const reading = {title:'Timing fixture', artist:'Test', duration:20000, position:0,
    playing:!!anchor, rate:1, updatedAt:anchor || sampled, sampled};
  await delay(15 + (sampled % 23));
  return reading;
};
require('../src/lyrics').lookup = async () => ({kind:'synced',lines});
app.on('browser-window-created', (_,win) => {
  win.showInactive = () => {};
  win.webContents.setBackgroundThrottling(false);
});
setTimeout(() => app.exit(2), 25000);
require('../src/main');

app.whenReady().then(async () => {
  const [window] = BrowserWindow.getAllWindows();
  const run = js => window.webContents.executeJavaScript(js);
  while (window.webContents.isLoading() || !await run("document.querySelector('#nextLine')?.textContent === 'Cue 0'")) await delay(50);
  // Observe the renderer itself, after IPC and layout. No audio or external services.
  await run(`{
    window.samples = [];
    const el = document.getElementById('currentLine');
    new MutationObserver(() => window.samples.push({text:el.textContent, at:Date.now()}))
      .observe(el,{childList:true});
    true;
  }`);
  anchor = Date.now();
  await delay(lines.at(-1).timeMs + 500);
  const samples = await run('window.samples');
  assert.deepEqual(samples.map(row => row.text),lines.map(row => row.text));
  const errors = samples.map((row,i) => row.at - anchor - lines[i].timeMs);
  const absolute = errors.map(Math.abs).sort((a,b)=>a-b);
  console.log('Synthetic playback to DOM, ms',JSON.stringify({
    cues:errors.length,median:absolute[12],p95:absolute[22],min:Math.min(...errors),max:Math.max(...errors)
  }));
  assert(absolute.at(-1)<180, 'Renderer missed the scheduling budget');
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
