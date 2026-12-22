// Tag Manager isn't here on purpose: it's a container, and cookie banners are loaded through it too.
const TRACKERS: [name: string, test: (u: URL) => boolean][] = [
  ['Google Analytics', u => on(u, 'google-analytics.com') || on(u, 'analytics.google.com')],
  ['Google advertising', u => on(u, 'doubleclick.net') || on(u, 'googleadservices.com')],
  ['Meta Pixel', u => (on(u, 'connect.facebook.net') && u.pathname.endsWith('/fbevents.js')) || (on(u, 'facebook.com') && /^\/tr\/?$/.test(u.pathname))],
  ['Hotjar', u => on(u, 'hotjar.com') || on(u, 'hotjar.io')],
  ['Microsoft Clarity', u => on(u, 'clarity.ms')],
  ['TikTok Pixel', u => on(u, 'analytics.tiktok.com')],
  ['LinkedIn Insight', u => on(u, 'snap.licdn.com') || on(u, 'px.ads.linkedin.com')],
];

const on = (u: URL, host: string) => u.hostname === host || u.hostname.endsWith(`.${host}`);

/** Name, host and path. Never the rest of the address, which can hold identifiers. */
export function trackersIn(requests: string[]): string[] {
  const found = new Set<string>();
  for (const r of requests) {
    if (!/^https?:/.test(r)) continue;
    const u = new URL(r), name = TRACKERS.find(([, test]) => test(u))?.[0];
    if (name) found.add(`${name}: ${u.hostname}${u.pathname}`);
  }
  return [...found];
}
