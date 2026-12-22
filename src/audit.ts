import { chromium, type Browser } from 'playwright';
import { judge } from './checks.ts';
import type { Audit, Visit } from './types.ts';
import { visit, type Options } from './visit.ts';

/** Everything together may take this long. A page that hangs the browser can't hang the tool. */
const DEADLINE = 120_000;

export async function audit(address: string, options: Options & { browser?: Browser; deadline?: number } = {}): Promise<Audit> {
  const url = URL.parse(/^[a-z]+:\/\//i.test(address) ? address : `http://${address}`);
  if (!url || !/^https?:$/.test(url.protocol)) throw new Error(`not a web address: ${address}`);
  const browser = options.browser ?? await chromium.launch(), deadline = options.deadline ?? DEADLINE;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<Visit>(r => { timer = setTimeout(r, deadline, { read: false, why: `the page kept the browser busy for more than ${deadline / 1000} s`, badCertificate: false }); });
  try {
    const failed = (e: Error): Visit => ({ read: false, why: `reading the page failed: ${e.message.split('\n')[0]}`, badCertificate: false });
    const v = await Promise.race([visit(browser, url.href, options).catch(failed), late]);
    return {
      format: 1, url: url.href, finalUrl: v.read ? v.site.finalUrl : null, at: new Date().toISOString(),
      read: !v.read ? 'no' : v.site.partial ? 'partly' : 'yes', why: v.read ? v.site.partial : v.why, findings: judge(v),
    };
  } finally {
    clearTimeout(timer);
    if (!options.browser) await browser.close();
  }
}

/** Problems weigh more than gaps: 1 when something is wrong, 2 when nothing is but not everything could be checked. */
export const exitCode = (a: Audit): 0 | 1 | 2 =>
  a.findings.some(f => f.answer === 'problem') ? 1 : a.findings.some(f => f.answer === 'not checked') ? 2 : 0;
