const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
app.disableHardwareAcceleration();
setTimeout(() => app.exit(2), 30000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, frame: false, width: 560, height: 220,
    webPreferences: { backgroundThrottling: false, preload: path.resolve('src/preload.js') }
  });
  const wc = win.webContents;
  await wc.loadFile(path.resolve('src/renderer/index.html'));
  const long = 'A sample sentence for checking how the display handles several wrapped rows';
  const medium = 'Another example of text that needs extra room';
  async function check(prev, line, next, mode = 'context', send = true, scroll = false) {
    if (send) wc.send('state:update', {mode, current:{prev, line, next}});
    const result = await wc.executeJavaScript(`(async () => {
      await document.fonts.ready;
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const box = document.querySelector('.glass').getBoundingClientRect();
      const header = document.querySelector('header').getBoundingClientRect();
      return [...document.querySelectorAll('.line')].filter(el => el.offsetHeight).map(el => {
        const rect = el.getBoundingClientRect();
        return { id:el.id, text:el.textContent, size:parseFloat(getComputedStyle(el).fontSize),
          fits:rect.top >= header.bottom && rect.bottom <= box.bottom && rect.left >= box.left &&
            rect.right <= box.right && el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight - el.clientHeight + rect.bottom <= box.bottom };
      });
    })()`);
    assert.deepEqual(result.map(r => r.text), scroll || mode === 'focus' ? [line] : [prev,line,next]);
    if (!scroll) assert(result.every(r => r.fits), JSON.stringify(result));
    return result.find(r => r.id === (mode === 'focus' ? 'focusLine' : 'currentLine')).size;
  }
  const normal = await check('A', 'B', 'C');
  assert(await check('A', long, medium) < normal);
  await check(long, medium, 'Next sample');
  await check(long, long, long);
  await check('', long.repeat(3), '', 'focus');
  await check('A', 'x'.repeat(100), 'C');
  assert.equal(await check('A', 'B', 'C'), normal);
  win.setSize(380, 190);
  await check('A', long, medium);
  win.setSize(560, 220);
  await check('A', long, medium, 'context', false);
  await check('A', 'sample '.repeat(40), 'C', 'context', true, true);
  assert(await wc.executeJavaScript("document.querySelector('#lyricsArea').scrollHeight > document.querySelector('#lyricsArea').clientHeight"));
  assert.equal(await check('A','B','C'), normal);
  console.log('Wrapped lyrics, focus, long words, size recovery and resizing passed');
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
