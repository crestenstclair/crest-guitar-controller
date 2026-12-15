// Run from a checkout with Node.js. Only the standalone rehearsal needs these files.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const host = '127.0.0.1';
const types = {html:'text/html', css:'text/css', mjs:'text/javascript', svg:'image/svg+xml'};
const server = createServer(async (req, res) => {
  const name = req.url === '/' ? '/piano.html' : req.url;
  if (req.method !== 'GET' || req.headers.host !== host + ':' + server.address().port ||
      !/^\/(piano\.html|mark\.svg|style\.css|[a-z-]+\.mjs)$/.test(name)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = await readFile(new URL('../web' + name, import.meta.url));
    res.writeHead(200, {
      'Content-Type': types[name.split('.').pop()] + '; charset=utf-8',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'",
      'Cache-Control':'no-store'
    }).end(file);
  } catch {
    res.writeHead(404).end();
  }
});

// A free loopback port avoids conflicts with other projects.
server.listen(0, host, () => {
  console.log('Open http://' + host + ':' + server.address().port + '/piano.html');
  console.log('Press Ctrl+C to stop piano rehearsal.');
});
