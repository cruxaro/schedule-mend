import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const mimeTypes = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['styles.css', 'text/css; charset=utf-8'],
  ...['app.js', 'model.js', 'solver.js', 'sample.js', 'worker.js'].map(file => [file, 'text/javascript; charset=utf-8']),
]);
const port = Number(process.env.PORT ?? '8076');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be an integer from 1024 to 65535.');

const files = new Map();
for (const [name, type] of mimeTypes) {
  files.set('/' + name, { type, body: await readFile(new URL('./public/' + name, import.meta.url)) });
}
files.set('/', files.get('/index.html'));
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const server = createServer((request, response) => {
  response.setHeader('Content-Security-Policy', policy);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const file = files.get(request.url.split('?')[0]);
  if (!file) {
    response.writeHead(404).end('File not found');
    return;
  }
  response.writeHead(200, { 'Content-Type': file.type, 'Content-Length': file.body.length });
  response.end(request.method === 'HEAD' ? undefined : file.body);
});
server.listen(port, '127.0.0.1', () => console.log(`Schedule Mend is available at http://127.0.0.1:${port}`));
