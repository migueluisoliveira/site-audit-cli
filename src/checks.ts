import { allowed, sitemapIn } from './robots.ts';
import { trackersIn } from './trackers.ts';
import type { Area, Finding, Link, Result, Site, Visit } from './types.ts';

const ok = (text: string, evidence: string[] = []): Result => ({ answer: 'ok', text, evidence });
const problem = (text: string, evidence: string[] = []): Result => ({ answer: 'problem', text, evidence });
const notChecked = (text: string, evidence: string[] = []): Result => ({ answer: 'not checked', text, evidence });

/** Not finding something only means something when the whole page was read. */
const missing = (s: Site, text: string) => s.partial ? notChecked(`${text}, but ${s.partial}`) : problem(text);
const none = (s: Site, text: string) => s.partial ? notChecked(`${text}, but ${s.partial}`) : ok(text);

const PRIVACY = /privacid|privacy|rgpd|gdpr|prote[cç][aã]o de dados|protecci[oó]n de datos|datenschutz|confidentialit/i;
const isPrivacy = (l: Link) => PRIVACY.test(`${l.href} ${l.text}`);

/** The site's own privacy link. Google's, which comes with every reCAPTCHA, isn't one. `page`: it leads to another page. */
export function privacyLink(links: Link[], base: string): (Link & { page: boolean }) | undefined {
  const own = links.filter(l => isPrivacy(l) && !/^https?:\/\/([a-z]+\.)?google\.com\//.test(l.href))
    .map(l => ({ ...l, page: /^https?:/.test(l.href) && l.href.split('#')[0] !== base.split('#')[0] }));
  return own.find(l => l.page) ?? own[0];
}

const links = (s: Site) => [...s.facts.links, ...s.framed.flatMap(f => f.links)];
const text = (s: Site) => [s.facts.text, ...s.framed.map(f => f.text)].join('\n');
const NUMBER = /(?<![\d+])(?:(?:\+|00)\d{1,3}[ .-]?(?:\(?\d{2,4}\)?[ .-]?){2,4}\d{2,4}|[2-9]\d{2}[ .]?\d{3}[ .]?\d{3})(?!\d)/g;
const TAX_ID = /(NIF|NIPC|CIF|VAT|contribuinte|registo|matr[ií]cula)[^\d\n]{0,20}$/i;

function phone(s: Site): Result {
  const calls = links(s).filter(l => /^tel:/i.test(l.href) && (l.href.match(/\d/g)?.length ?? 0) >= 3);
  if (calls.length) return ok('A phone number can be tapped', calls.map(l => l.href));
  const t = text(s), written = [...t.matchAll(NUMBER)].filter(m => !TAX_ID.test(t.slice(Math.max(0, m.index - 40), m.index))).map(m => m[0]);
  return written.length ? problem('What looks like a phone number is written on the page, but it isn\'t a link to call', written) : missing(s, 'No phone number was found');
}

function whatsapp(s: Site): Result {
  const chat = links(s).filter(({ href }) => /^https?:\/\/(wa\.me\/(\+?\d|message\/|qr\/)|wa\.link\/\w|chat\.whatsapp\.com\/\w|(api|web)\.whatsapp\.com\/send\/?\?(.*&)?phone=\+?\d)|^whatsapp:\/\/send\/?\?(.*&)?phone=/i.test(href));
  if (chat.length) return ok('A WhatsApp chat can be opened', chat.map(l => l.href));
  if (/whatsapp/i.test(text(s))) return notChecked('WhatsApp is named, but there\'s no link that opens a chat. A button may do it, and this tool doesn\'t click');
  return none(s, 'WhatsApp isn\'t offered');
}

function email(s: Site): Result {
  const mail = links(s).filter(l => /^mailto:[^?]*@/i.test(l.href));
  if (mail.length) return ok('An email address can be tapped', mail.map(l => l.href));
  const written = text(s).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g);
  if (written) return problem('An email address is written on the page, but it isn\'t a link', written);
  if (allForms(s).some(f => personal(f.fields).length)) return ok('No email address, but there\'s a form');
  return missing(s, 'No email address and no contact form were found');
}

function address(s: Site): Result {
  const f = s.facts, maps = [...f.frames, ...f.links.map(l => l.href)].filter(u => /^https?:\/\/((www|maps)\.)?google\.[a-z.]+\/maps|^https?:\/\/(maps\.google\.|maps\.app\.goo\.gl\/|goo\.gl\/maps|maps\.apple\.com|www\.openstreetmap\.org)/i.test(u));
  if (maps.length) return ok('There\'s a map', maps);
  const written = f.text.match(/^.*(\b\d{4}-\d{3}\b|\b(rua|avenida|av\.|pra[cç]a|largo|travessa|calle|plaza|street|road)\s.{0,60}\d).*$/im)?.[0];
  if (written) return ok('An address is written on the page', [written]);
  if (f.addressTag) return ok('The page marks an address', [f.addressTag]);
  return f.postalData ? problem('The address is only in the data for search engines, not on the page') : missing(s, 'No address and no map were found');
}

const https = (s: Site) => s.finalUrl.startsWith('https:') ? ok('The page is encrypted', [s.finalUrl]) : problem('The page isn\'t encrypted (no https)', [s.finalUrl]);

function trackers(s: Site): Result {
  const found = trackersIn(s.requests);
  return found.length ? problem('Known trackers were contacted before the visitor could choose anything', found)
    : none(s, `No known tracker was contacted in the first ${Math.round(s.watched / 1000)} s, before any click`);
}

function privacyPage(s: Site): Result {
  const link = privacyLink(s.facts.links, s.finalUrl), p = s.privacy;
  if (!link) return missing(s, 'No link to a privacy page was found');
  if (!p) return notChecked('There\'s a privacy link, but it doesn\'t lead to another page', [link.text]);
  if (!p.opened) return p.file ? ok('The privacy page is a file. It wasn\'t read', [p.url]) : notChecked(`The privacy page couldn't be opened: ${p.why}`, [p.url]);
  if (p.status === 404 || p.status === 410) return problem('The link to the privacy page is broken', [`${p.url} answered ${p.status}`]);
  if (p.status >= 400) return notChecked(`The privacy page answered ${p.status}`, [p.url]);
  return !p.html || p.text.trim().length > 300 ? ok('There\'s a privacy page, and it opens', [p.url]) : notChecked('The privacy page opens, but almost no text could be read', [p.url]);
}

const allForms = (s: Site) => [...s.facts.forms, ...s.framed.flatMap(f => f.forms)];
const personal = (fields: string[]) => fields.filter(f => /^(email|tel) \||e-?mail|phone|telem[oó]vel|tel[eé]fono|telefone|\bname\b|\bnome\b|\bnombre\b|morada|direcci[oó]n/i.test(f));

function forms(s: Site): Result {
  const asks = (f: { fields: string[] }) => personal(f.fields).length > 0, show = (f: { fields: string[] }) => `asks for: ${personal(f.fields).map(x => x.split(' | ').find((p, i) => i > 0 && p) ?? x.split(' ')[0]).join(', ')}`;
  const bare = s.facts.forms.filter(f => asks(f) && !f.links.some(isPrivacy));
  if (bare.length) return problem('A form asks for personal data, with no privacy link in it or next to it', bare.map(show));
  const elsewhere = s.framed.filter(f => f.forms.some(x => asks(x) && !x.links.some(isPrivacy)));
  if (elsewhere.length) return notChecked('A form from another site asks for personal data. Whether a privacy link belongs to it can\'t be told', elsewhere.map(f => f.host));
  return s.facts.forms.some(asks) ? ok('Forms that ask for personal data have a privacy link') : none(s, 'No form asks for personal data');
}

const metaOf = (s: Site, name: string) => s.facts.metas.filter(m => m.name === name).map(m => m.content);

function viewport(s: Site): Result {
  const [tag] = metaOf(s, 'viewport');
  return tag ? ok('The page is made for phones', [tag]) : missing(s, 'The page has no viewport tag, so phones show the small computer version');
}

function width(s: Site): Result {
  const w = s.facts.width;
  if (!metaOf(s, 'viewport').length) return notChecked('Without a viewport tag, the width on a phone can\'t be judged');
  if (w.page <= w.screen + 1) return none(s, 'The page fits the width of a phone');
  return w.clipped ? notChecked('Something is wider than the screen, but the page hides it. Whether it matters needs a look', [w.widest]) : problem(`The page is wider than a phone's screen (${w.page} instead of ${w.screen})`, [w.widest]);
}

/** The zoom rule is axe-core's too, but gets its own line: owners understand it, and it's quickly fixed. */
function zoom(s: Site): Result {
  if ('error' in s.axe) return notChecked(`axe-core didn't run: ${s.axe.error}`);
  const rule = s.axe.failed.find(r => r.id === 'meta-viewport');
  return rule ? problem('Zoom is switched off, or stops below 200%', rule.nodes) : none(s, 'Visitors can zoom in');
}

function accessibility(s: Site): Result[] {
  if ('error' in s.axe) return [notChecked(`axe-core didn't run: ${s.axe.error}`)];
  const failed = s.axe.failed.filter(r => r.id !== 'meta-viewport');
  const unsure = s.axe.unsure.map(r => notChecked(`${r.help} (${r.id}): a person has to look`, r.nodes));
  return [...(failed.length ? failed.map(r => problem(`${r.help} (${r.id})`, r.nodes)) : [none(s, 'axe-core found no accessibility mistakes')]), ...unsure];
}

const title = (s: Site) => s.facts.title ? ok('The page has a title', [s.facts.title]) : missing(s, 'The page has no title');
function description(s: Site): Result {
  const d = metaOf(s, 'description').find(Boolean);
  return d ? ok('The page has a description', [d]) : missing(s, 'The page has no description for search engines');
}

function noindex(s: Site): Result {
  const hides = (v: string) => /\b(noindex|none)\b/i.test(v);
  const found = [...['robots', 'googlebot'].flatMap(n => metaOf(s, n).filter(hides).map(c => `<meta name="${n}" content="${c}">`)), ...(hides(s.robotsHeader) ? [`X-Robots-Tag: ${s.robotsHeader}`] : [])];
  return found.length ? problem('The page asks search engines to leave it out', found) : none(s, 'The page doesn\'t ask search engines to leave it out');
}

function robots(s: Site): Result {
  const r = s.robots, { pathname, search } = new URL(s.finalUrl);
  if (!r.opened) return notChecked(`robots.txt couldn't be opened: ${r.why}`);
  if (r.status === 404 || r.status === 410) return ok('There\'s no robots.txt, so nobody is shut out');
  if (r.status !== 200) return notChecked(`robots.txt answered ${r.status}`);
  const out = ['Googlebot', 'Bingbot'].filter(c => !allowed(r.body, c, pathname + search));
  return out.length ? problem('robots.txt shuts search engines out of this page', out) : ok('robots.txt lets search engines in');
}

function sitemap(s: Site): Result {
  const r = s.sitemap, listed = s.robots.opened && s.robots.status === 200 && sitemapIn(s.robots.body);
  if (!r) return notChecked('The sitemap wasn\'t opened');
  if (!r.opened) return r.file ? ok('There\'s a sitemap', [r.url]) : notChecked(`The sitemap couldn't be opened: ${r.why}`, [r.url]);
  if (r.status === 200 && !r.html) return ok('There\'s a sitemap', [r.url]);
  if (r.status !== 200 && r.status !== 404 && r.status !== 410) return notChecked(`The sitemap answered ${r.status}`, [r.url]);
  if (listed) return problem('robots.txt names a sitemap that isn\'t there', [r.url]);
  return s.robots.opened && [200, 404, 410].includes(s.robots.status) ? problem('No sitemap in robots.txt or at /sitemap.xml') : notChecked('No sitemap at /sitemap.xml, and robots.txt couldn\'t be read');
}

const CHECKS: [id: string, area: Area, look: (s: Site) => Result | Result[]][] = [
  ['phone', 'contact', phone], ['whatsapp', 'contact', whatsapp], ['email', 'contact', email], ['address', 'contact', address],
  ['https', 'privacy', https], ['trackers', 'privacy', trackers], ['privacy-page', 'privacy', privacyPage], ['forms', 'privacy', forms],
  ['viewport', 'phone', viewport], ['width', 'phone', width], ['zoom', 'phone', zoom],
  ['axe', 'accessibility', accessibility],
  ['title', 'search', title], ['description', 'search', description], ['noindex', 'search', noindex], ['robots', 'search', robots], ['sitemap', 'search', sitemap],
];

export function judge(v: Visit): Finding[] {
  return CHECKS.flatMap(([id, area, look]) => {
    const results = v.read ? look(v.site)
      : id === 'https' && v.badCertificate ? problem('The browser doesn\'t accept the site\'s certificate, so visitors get a warning', [v.why])
      : notChecked(v.why);
    return [results].flat().map(r => ({ id, area, ...r }));
  });
}
