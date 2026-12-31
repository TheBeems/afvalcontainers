const http = require('http'),
  fs = require('fs'),
  path = require('path');
if (process.env.OBJECTION_ENV_FILE) process.loadEnvFile(process.env.OBJECTION_ENV_FILE);
const worker = process.argv.includes('--worker');
const handle = worker ? require('./local-worker.cjs') : require('./objection-api.mjs').createHandler();
const root = path.resolve('dist');
http
  .createServer((req, res) => {
    if (req.url === '/api/bezwaar') return handle(req, res);
    try {
      let file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
      if (!file.startsWith(root + path.sep) && file !== root) throw Error();
      if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Type',
        {
          js: 'text/javascript',
          css: 'text/css',
          html: 'text/html',
          json: 'application/json',
          png: 'image/png',
          jpg: 'image/jpeg',
          ttf: 'font/ttf',
          woff: 'font/woff',
          pdf: 'application/pdf',
        }[file.split('.').pop()] || 'application/octet-stream',
      );
      fs.createReadStream(file)
        .on('error', () => res.end())
        .pipe(res);
    } catch {
      res.writeHead(404);
      res.end();
    }
  })
  .listen(worker ? 8028 : 8027, '127.0.0.1');

