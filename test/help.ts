import { readFileSync } from 'node:fs';
import { chromium, type BrowserContext } from 'playwright';
import { audit } from '../src/audit.ts';
import type { Audit } from '../src/types.ts';
import type { Options } from '../src/visit.ts';

export interface Reply { body?: string | Buffer; status?: number; type?: string; headers?: Record<string, string>; after?: number }
export type Files = Record<string, Reply | string>;

export const browser = await chromium.launch();
export const example = (name: string) => readFileSync(new URL(`../examples/${name}.html`, import.meta.url), 'utf8');
const text = (body: string): Reply => ({ body, type: 'text/plain' });
export const xml: Reply = { body: '<urlset/>', type: 'application/xml' };
const OUTSIDE = /google-analytics|googletagmanager|facebook|clarity\.ms/;

/** The bakery's site. Every other address is answered here or refused, so no test reaches the internet. */
export const serve = (files: Files) => (context: BrowserContext) => context.route('**/*', async route => {
  const u = new URL(route.request().url()), own = u.host === 'bakery.example';
  const file = files[own ? u.pathname : `${u.host}${u.pathname}`];
  if (file === undefined) return own ? route.fulfill({ status: 404, body: 'not here' }) : OUTSIDE.test(u.host) ? route.fulfill({ contentType: 'text/javascript', body: '' }) : route.abort();
  const { body = '', status = 200, type = 'text/html; charset=utf-8', headers = {}, after = 0 } = typeof file === 'string' ? { body: file } : file;
  if (after) await new Promise(r => setTimeout(r, after));
  await route.fulfill({ status, body, headers: { 'content-type': type, ...headers } }).catch(() => {});
});

export const good: Files = { '/': example('good'), '/privacy': example('privacy'), '/robots.txt': text('User-agent: *\nDisallow: /admin\nSitemap: https://bakery.example/sitemap.xml'), '/sitemap.xml': xml };
export const robots = (body: string): Files => ({ '/robots.txt': text(body) });

export const look = (files: Files, address = 'https://bakery.example/', more: Options & { deadline?: number } = {}): Promise<Audit> =>
  audit(address, { browser, timeout: 10_000, watch: 300, quiet: 200, prepare: serve({ ...good, ...files }), ...more });

/** The good page with one thing changed. */
export const but = (from: string | RegExp, to: string): Files => {
  const page = example('good'), changed = page.replace(from, to);
  if (changed === page) throw new Error(`nothing to change: ${from}`);
  return { '/': changed };
};

export const answers = (a: Audit, id: string) => a.findings.filter(f => f.id === id).map(f => f.answer);
export const one = (a: Audit, id: string) => { const f = a.findings.find(x => x.id === id); if (!f) throw new Error(`no finding ${id}`); return f; };
export const notOk = (a: Audit) => a.findings.filter(f => f.answer !== 'ok').map(f => `${f.id}: ${f.answer}: ${f.text} ${f.evidence}`);
