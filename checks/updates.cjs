const {app, Menu} = require('electron');
const {NsisUpdater} = require('electron-updater');
const {createUpdates} = require('../src/updates');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'flyrics-updates-'));
app.setPath('userData', root);
app.setVersion('1.0.0');
app.disableHardwareAcceleration();
setTimeout(() => app.exit(2), 45000);
app.whenReady().then(async () => {
  const data = Buffer.alloc(65536, 42);
  const checksum = createHash('sha512').update(data).digest('base64');
  let valid = false, downloads = 0;
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/latest.yml')) {
      res.end(JSON.stringify({version:'2.0.0', releaseDate:new Date().toISOString(),
        files:[{url:'FLYRICS-Setup-x64.exe', sha512:checksum, size:data.length}]}));
    } else if (req.url.startsWith('/FLYRICS-Setup-x64.exe')) {
      downloads++;
      res.writeHead(200, {'Content-Length':data.length});
      res.end(valid ? data : Buffer.alloc(data.length));
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const config = path.join(root,'config.yml');
  const updater = new NsisUpdater();
  updater.forceDevUpdateConfig = true;
  updater.logger = null;
  // Keep test downloads separate from any installed version's update cache.
  Object.defineProperty(updater.app, 'baseCachePath', {value:root});
  fs.writeFileSync(config, JSON.stringify({provider:'generic',url:'http://127.0.0.1:' + server.address().port,updaterCacheDirName:'cache'}));
  updater.updateConfigPath = config;
  const ui = createUpdates({updater,version:'1.0.0',notify:()=>{},openNotes:()=>{},
    refresh:() => Menu.buildFromTemplate(ui.menu())});
  const find = label => ui.menu().find(item => item.label === label);
  await ui.start();
  assert(find('Download Update'), JSON.stringify(ui.menu()));
  assert.equal(downloads,0);
  await find('Download Update').click();
  assert(find('Update failed'));
  assert(!find('Install && Restart'));
  valid = true;
  await find('Check for Updates').click();
  await find('Download Update').click();
  assert(find('Install && Restart'), JSON.stringify(ui.menu()));
  assert.equal(downloads,2);
  ui.stop();
  server.close();
  console.log('NSIS updater accepted a matching download and rejected a corrupt one');
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
