// One isolated Kestrel instance per check. Let Windows choose an available
// loopback port, including on runners that reserve ranges of high ports.
const {spawn} = require('node:child_process');
const {resolve} = require('node:path');
const {createInterface} = require('node:readline');

module.exports = async function withTestHost(check) {
  const dll = process.env.CREST_DLL || resolve(__dirname, '../out/CrestGuitarController.dll');
  const host = spawn('dotnet', [dll, '--test-host', '--no-browser', '--dynamic-port'],
    {stdio:['ignore', 'pipe', 'inherit']});
  const closed = new Promise(done => host.once('close', done));
  const lines = createInterface({input:host.stdout});
  let url, timer;
  try {
    url = await new Promise((ready, fail) => {
      timer = setTimeout(() => fail(Error('Test host startup timed out')), 30000);
      host.once('error', fail);
      host.once('exit', code => fail(Error('Test host exited during startup (' + code + ')')));
      lines.on('line', line => {
        const match = /^Crest Guitar Controller  \|  (http:\/\/127\.0\.0\.1:\d+)$/.exec(line);
        if (match) ready(match[1]);
      });
    });
    clearTimeout(timer);
    await check(url);
  } finally {
    clearTimeout(timer);
    lines.close();
    if (host.pid && host.exitCode === null) {
      // A graceful shutdown also removes the test calibration directory.
      const fallback = setTimeout(() => host.kill(), 4000);
      try {
        if (!url) host.kill();
        else {
          const {token} = await (await fetch(url + '/config')).json();
          const reply = await fetch(url + '/quit', {
            method:'POST', headers:{Origin:url, 'X-Crest':token}
          });
          if (!reply.ok) host.kill();
        }
      } catch { host.kill(); }
      await closed;
      clearTimeout(fallback);
    }
  }
};
