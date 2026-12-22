import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, describe, it } from 'node:test';
import { report } from '../src/report.ts';
import { browser, example, look } from './help.ts';

const server = createServer((req, res) => {
  const page = req.url === '/' ? example('good') : req.url === '/privacy' ? example('privacy') : '';
  res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
after(async () => { server.close(); await browser.close(); });

const cli = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>(done =>
  execFile(process.execPath, [new URL('../src/cli.ts', import.meta.url).pathname, ...args], (e, out, err) => done({ code: e ? Number(e.code) : 0, out, err })));

describe('the command line', { concurrency: 4 }, () => {
  it('reads a real server, also without http://, and answers in JSON', async () => {
    const { code, out } = await cli(host, '--json');
    const a = JSON.parse(out);
    assert.deepEqual([code, a.format, a.read, a.finalUrl], [1, 1, 'yes', `http://${host}/`]);
    assert.deepEqual(a.findings.filter((f: { answer: string }) => f.answer === 'problem').map((f: { id: string }) => f.id), ['https', 'sitemap']);
  });

  it('exits with 2 when nothing could be read', async () => {
    const { code, out } = await cli('http://127.0.0.1:1/');
    assert.equal(code, 2);
    assert.match(out, /The page wasn't read: net::ERR_\w+[^\n]*\n\n0 problems, 17 not checked, 0 ok\n$/);
  });

  it('exits with 3 when it was called wrongly', async () => {
    for (const args of [[], ['a.example', 'b.example'], ['--nope'], ['ftp://a.example']]) assert.equal((await cli(...args)).code, 3);
  });

  it('prints nothing from the page that could steer the terminal, and nothing endless', () => {
    const nasty = report({ format: 1, url: 'https://a.example/', finalUrl: null, at: '', read: 'no', why: 'x', findings: [{ id: 'title', area: 'search', answer: 'problem', text: 'a\x1b[2Jb\u202Ec', evidence: ['y'.repeat(5000), '1', '2', '3', '4'] }] });
    assert.doesNotMatch(nasty, /[\x1b\u202E]/);
    assert.ok(nasty.length < 500);
    assert.match(nasty, /and 2 more/);
    assert.doesNotMatch(nasty, /^ *4$/m);
  });

  it('the example in the README is what it prints', async () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const shown = readme.match(/```\n\$ site-audit https:\/\/bakery\.example\n([\s\S]*?)\n```/)?.[1];
    assert.equal(shown, report(await look({ '/': example('broken'), '/robots.txt': { status: 404 }, '/sitemap.xml': { status: 404 } })));
  });
});
