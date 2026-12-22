import axe from 'axe-core';
import { devices, type Browser, type BrowserContext, type Page, type Request, type Response } from 'playwright';
import { collect, outline } from './in-page.ts';
import { privacyLink } from './checks.ts';
import { sitemapIn } from './robots.ts';
import { trackersIn } from './trackers.ts';
import type { AxeRule, Opened, Site, Visit } from './types.ts';

export interface Options {
  /** How long a page may take to load, and then again to stop changing. */
  timeout?: number;
  /** How long to watch for trackers before touching anything. */
  watch?: number;
  /** How long nothing may change before the page counts as finished. */
  quiet?: number;
  screenshot?: string;
  /** For tests: answer requests without the internet. */
  prepare?: (context: BrowserContext) => Promise<unknown>;
}

const WAITS_FOR = new Set(['document', 'script', 'xhr', 'fetch']);
const SECURITY = /just a moment|checking your browser|verify (that )?you are (a )?human|are you a robot|attention required|access denied|captcha|unusual traffic|ddos protection/i;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const secs = (ms: number) => `${Math.round(ms / 100) / 10} s`;
const reason = (e: unknown) => (e as Error).message.split('\n')[0]!.replace(/^page\.\w+: /, '');

/** Waits until the page stops changing and has no data on its way. Returns why it didn't, or nothing. */
async function settle(page: Page, pending: Set<Request>, quiet: number, timeout: number): Promise<string> {
  const end = Date.now() + timeout;
  let last = '', since = Date.now();
  while (Date.now() < end) {
    const now = await page.evaluate(outline).catch(() => `navigating ${Date.now()}`);
    if (now !== last) { last = now; since = Date.now(); }
    if (Date.now() - since >= quiet && !pending.size) return '';
    await sleep(50);
  }
  const waiting = [...pending][0];
  return waiting ? `the page was still waiting for ${new URL(waiting.url()).host} after ${secs(timeout)}` : `the page was still changing after ${secs(timeout)}`;
}

function watchPending(page: Page): Set<Request> {
  const pending = new Set<Request>();
  page.on('request', r => { if (WAITS_FOR.has(r.resourceType()) && !trackersIn([r.url()]).length) pending.add(r); });
  page.on('requestfinished', r => pending.delete(r));
  page.on('requestfailed', r => pending.delete(r));
  return pending;
}

async function open(context: BrowserContext, url: string, quiet: number, timeout: number): Promise<Opened> {
  const page = await context.newPage(), pending = watchPending(page);
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    if (!response) return { url, opened: false, why: 'no answer', file: false };
    const html = /html/.test(response.headers()['content-type'] ?? '');
    const changing = html ? await settle(page, pending, quiet, timeout) : '';
    return { url, opened: true, status: response.status(), body: await response.text(), text: await page.evaluate(() => document.body?.innerText ?? ''), html, changing };
  } catch (e) {
    return { url, opened: false, why: reason(e), file: /download is starting/i.test(reason(e)) };
  } finally {
    await page.close();
  }
}

async function runAxe(page: Page): Promise<Site['axe']> {
  try {
    await page.evaluate(axe.source);
    const found = await page.evaluate(() => (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], resultTypes: ['violations', 'incomplete'],
    }));
    const rules = (list: typeof found.violations): AxeRule[] => list.map(r => ({ id: r.id, help: r.help, nodes: r.nodes.map(n => n.html) }));
    return { failed: rules(found.violations), unsure: rules(found.incomplete) };
  } catch (e) {
    return { error: reason(e) };
  }
}

export async function visit(browser: Browser, url: string, { timeout = 15_000, watch = 5000, quiet = 1000, screenshot, prepare }: Options = {}): Promise<Visit> {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', acceptDownloads: false });
  try {
    await prepare?.(context);
    const page = await context.newPage(), pending = watchPending(page), requests: string[] = [];
    let main: Response | undefined;
    context.on('request', r => requests.push(r.url()));
    page.on('response', r => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) main = r; });
    const no = (why: string, badCertificate = false): Visit => ({ read: false, why, badCertificate });

    const started = Date.now();
    try {
      await page.goto(url, { waitUntil: 'load', timeout });
    } catch (e) {
      return no(/Timeout/.test(reason(e)) ? `the page didn't finish loading in ${secs(timeout)}` : reason(e), /ERR_CERT_/.test(reason(e)));
    }
    let partial = await settle(page, pending, quiet, timeout);
    if (!main) return no('no answer');
    const headers = main.headers();
    if (headers['cf-mitigated'] === 'challenge') return no('a security page answered instead of the site');
    if (main.status() >= 400) return no(`the site answered with error ${main.status()}`);
    if (!/html/.test(headers['content-type'] ?? '')) return no(`that's not a web page (${headers['content-type'] ?? 'no type given'})`);

    await sleep(Math.max(0, watch - (Date.now() - started)));
    const watched = Date.now() - started, before = [...requests];
    if (screenshot) await page.screenshot({ path: screenshot });

    // Some pages only draw their lower part when somebody gets there. This comes after the trackers were written down.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    partial = await settle(page, pending, quiet, timeout) || partial;
    await page.evaluate(() => scrollTo(0, 0));

    const facts = await page.evaluate(collect);
    if (facts.text.length < 1500 && SECURITY.test(`${facts.title} ${facts.text}`)) return no('a security page answered instead of the site');
    if (facts.text.trim().length < 100) partial ||= 'the page shows almost no text';

    const framed: Site['framed'] = [];
    for (const frame of page.frames().slice(1)) {
      if (!/^https?:/.test(frame.url())) continue;
      const host = new URL(frame.url()).host;
      const inside = await frame.evaluate(collect).catch(() => null);
      if (inside) framed.push({ host, links: inside.links, forms: inside.forms, text: inside.text });
      else partial ||= `a part of the page that comes from ${host} couldn't be read`;
    }

    const finalUrl = page.url(), privacy = privacyLink(facts.links, finalUrl);
    const [axeResult, robots, privacyPage] = await Promise.all([
      runAxe(page),
      open(context, new URL('/robots.txt', finalUrl).href, quiet, timeout),
      privacy?.page ? open(context, privacy.href, quiet, timeout) : undefined,
    ]);
    const listed = robots.opened && robots.status === 200 ? sitemapIn(robots.body) : undefined;
    const sitemap = await open(context, URL.parse(listed ?? '/sitemap.xml', finalUrl)?.href ?? listed!, quiet, timeout);
    return { read: true, site: { finalUrl, partial, robotsHeader: headers['x-robots-tag'] ?? '', facts, framed, requests: before, watched, axe: axeResult, privacy: privacyPage, robots, sitemap } };
  } finally {
    await context.close();
  }
}
