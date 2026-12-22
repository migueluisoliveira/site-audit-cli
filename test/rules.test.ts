import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { exitCode } from '../src/audit.ts';
import { judge } from '../src/checks.ts';
import type { Answer } from '../src/types.ts';
import type { BrowserContext } from 'playwright';
import { answers, browser, but, good, look, one, robots, serve, type Files } from './help.ts';

after(() => browser.close());

const CALL = '<a href="tel:+351000000000">Call us</a>', CHAT = '<a href="https://wa.me/351000000000">write on WhatsApp</a>';
const MAIL = '<a href="mailto:hello@bakery.example">hello@bakery.example</a>', ADDRESS = '<address>Rua Inventada 12, 0000-000 Nowhere</address>';
const FORM = /<form[\s\S]*<\/form>/, LINK = '<a href="/privacy">Privacy</a>';
const wide = (css: string) => but('<h1>', `<div style="width: 900px">wide</div><style>${css}</style><h1>`);
const page = (body: string) => ({ body: `<!doctype html><html lang="en"><title>x</title><body>${body}</body></html>` });
/** Both privacy links replaced, or taken out. */
const privacy = (href: string): Files => ({ '/': but(LINK, '')['/']!.toString().replace('<a href="/privacy">How we handle your data</a>', href && `<a href="${href}">Privacy</a>`) });

const cases: [what: string, id: string, answer: Answer, files: Files, evidence?: RegExp, text?: RegExp][] = [
  ['a written number is a problem of its own', 'phone', 'problem', but(CALL, 'Call 212 345 678'), /^212 345 678$/],
  ['a phone link without a number doesn\'t count', 'phone', 'problem', but(CALL, '<a href="tel:">Call us</a>')],
  ['a tax number isn\'t a phone number', 'phone', 'problem', but(CALL, 'NIF 212 345 678'), /^$/],
  ['a number inside a longer one isn\'t a phone number', 'phone', 'problem', but(CALL, 'Account 0212345678901'), /^$/],
  ['nor is the start of one', 'phone', 'problem', but(CALL, 'Account 21234567890'), /^$/],
  ['a phone link in a shadow root counts', 'phone', 'ok', but(CALL, `<div><template shadowrootmode="open">${CALL}</template></div>`)],
  ['a number written in a shadow root is seen', 'phone', 'problem', but(CALL, '<div><template shadowrootmode="open"><p>Call 212 345 678</p></template></div>'), /^212 345 678$/],
  ['a phone link in a frame counts', 'phone', 'ok', { ...but(CALL, '<iframe title="Contact" src="https://widget.example/"></iframe>'), 'widget.example/': page(CALL) }],
  ['a phone link that is drawn when somebody scrolls down counts', 'phone', 'ok', but(CALL, `<div style="height: 3000px"></div><p id="late"></p><script>addEventListener('scroll', () => { late.innerHTML = '${CALL}' })</script>`)],

  ['a button that shares on WhatsApp is no contact', 'whatsapp', 'not checked', but(CHAT, '<a href="https://api.whatsapp.com/send?text=bread">Share on WhatsApp</a>')],
  ['a WhatsApp address with a phone number is', 'whatsapp', 'ok', but(CHAT, '<a href="https://api.whatsapp.com/send?text=hi&phone=351000000000">Chat</a>'), /phone=/],
  ['no WhatsApp at all is no mistake', 'whatsapp', 'ok', but(CHAT, 'come by'), /^$/],

  ['a written email address is a problem', 'email', 'problem', but(MAIL, 'hello@bakery.example'), /^hello@bakery\.example$/],
  ['a form is enough without an email address', 'email', 'ok', but(MAIL, 'us')],
  ['no email address and no form is a problem', 'email', 'problem', { '/': but(MAIL, 'us')['/']!.toString().replace(FORM, '') }, /^$/],

  ['a map counts as an address', 'address', 'ok', but(ADDRESS, '<a href="https://www.google.com/maps/place/x">Find us</a>'), /maps/],
  ['a marked address without a street name counts', 'address', 'ok', but(ADDRESS, '<address>The old mill, Nowhere</address>'), /old mill/],
  ['an address marked for search engines in the visible text counts', 'address', 'ok', but(ADDRESS, '<p itemprop="streetAddress">The old mill</p>'), /^The old mill$/],
  ['an address only in the data for search engines is a problem', 'address', 'problem', but(ADDRESS, '<script type="application/ld+json">{"address":{"streetAddress":"Rua Inventada 12"}}</script>'), /^$/, /only in the data/],
  ['a street name in the text counts', 'address', 'ok', but(ADDRESS, '<p>Rua Inventada 12</p>'), /^Rua Inventada 12$/, /written/],
  ['no address is a problem', 'address', 'problem', but(ADDRESS, '')],

  ['Tag Manager alone isn\'t a tracker', 'trackers', 'ok', but('</head>', '<script src="https://www.googletagmanager.com/gtm.js?id=GTM-X"></script></head>')],
  ['Facebook\'s other scripts aren\'t the pixel', 'trackers', 'ok', but('</head>', '<script src="https://connect.facebook.net/en_US/sdk.js"></script></head>')],
  ['the pixel without its script counts', 'trackers', 'problem', but('</main>', '<img alt="" src="https://www.facebook.com/tr?id=1&ev=PageView"></main>'), /^Meta Pixel: www\.facebook\.com\/tr$/],
  ['a host that only ends like a tracker isn\'t one', 'trackers', 'ok', but('</head>', '<script src="https://notclarity.ms/x.js"></script></head>')],
  ['a tracker in a frame counts', 'trackers', 'problem', { ...but(ADDRESS, `${ADDRESS}<iframe title="Offers" src="https://widget.example/"></iframe>`), 'widget.example/': page('<script src="https://www.clarity.ms/tag/x"></script>') }, /^Microsoft Clarity: www\.clarity\.ms\/tag\/x$/],

  ['Google\'s privacy link isn\'t the site\'s', 'privacy-page', 'problem', privacy('https://policies.google.com/privacy'), /^$/],
  ['a link that opens a page goes before one that doesn\'t', 'privacy-page', 'ok', but('<header>', '<a href="#x">Privacy settings</a><header>'), /\/privacy$/],
  ['a privacy link that is only an icon counts', 'privacy-page', 'ok', { '/': privacy('/legal" aria-label="Privacy')['/']!.toString().replace('>Privacy</a>', '>§</a>'), '/legal': page('Your data. '.repeat(40)) }, /\/legal$/],
  ['a broken privacy link is a problem', 'privacy-page', 'problem', { '/privacy': { status: 404 } }, /answered 404/],
  ['a privacy page that refuses us isn\'t checked', 'privacy-page', 'not checked', { '/privacy': { ...page('You may not see this page. '.repeat(30)), status: 403 } }],
  ['a privacy link that opens nothing isn\'t checked', 'privacy-page', 'not checked', privacy('#privacy')],
  ['a privacy page without text isn\'t checked', 'privacy-page', 'not checked', { '/privacy': page('Privacy') }],
  ['a privacy page that is a file counts', 'privacy-page', 'ok', { '/privacy': { body: 'PK', type: 'application/zip' } }],
  ['a privacy page drawn by JavaScript is read after it was drawn', 'privacy-page', 'ok', { '/privacy': page(`<p id="p"></p><script>fetch('/data').then(() => { p.textContent = 'Your data. '.repeat(40) })</script>`), '/data': { body: '{}', after: 500 } }],

  ['a form without a privacy link is a problem', 'forms', 'problem', but('<a href="/privacy">How we handle your data</a>', ''), /^asks for: name, email$/],
  ['a link right after the form is enough', 'forms', 'ok', { '/': but('<a href="/privacy">How we handle your data</a>', '')['/']!.toString().replace('</form>', `</form>${LINK}`) }],
  ['fields without a form count too', 'forms', 'problem', but(FORM, '<div><label>Phone <input type="tel"></label><button>Call me</button></div>'), /^asks for: tel$/],
  ['a search box isn\'t personal data', 'forms', 'ok', but(FORM, '<form><label>Search <input name="s" type="search"></label></form>')],
  ['a hidden field isn\'t a question', 'forms', 'ok', but(FORM, '<form><input type="hidden" name="email"><label>Search <input name="s"></label></form>')],
  ['a form from another site isn\'t checked', 'forms', 'not checked', { ...but(FORM, '<iframe title="Order" src="https://widget.example/"></iframe>'), 'widget.example/': page('<form><input type="email"></form>') }, /^widget\.example$/],

  ['a page wider than the phone is a problem, and names the part', 'width', 'problem', wide(''), /width: 900px/],
  ['wider, but hidden by the page, isn\'t checked', 'width', 'not checked', wide('html { overflow-x: hidden }')],
  ['the same when the body hides it', 'width', 'not checked', wide('body { overflow-x: hidden }')],

  ['what axe-core can\'t decide isn\'t checked', 'axe', 'not checked', but('<h1>', '<h1 style="background: linear-gradient(#fff, #222)">')],

  ['no title is a problem', 'title', 'problem', but(/<title>.*<\/title>/, '')],
  ['an empty description is a problem', 'description', 'problem', but(/content="An invented[^"]*"/, 'content=""')],
  ['noindex in a tag is a problem', 'noindex', 'problem', but('</head>', '<meta name="googlebot" content="noindex, follow"></head>'), /googlebot/],
  ['noindex in a header is a problem', 'noindex', 'problem', { '/': { body: but('x', 'x ')['/'] as string, headers: { 'x-robots-tag': 'noindex' } } }, /X-Robots-Tag/],

  ['no robots.txt shuts nobody out', 'robots', 'ok', { '/robots.txt': { status: 404 } }],
  ['a robots.txt that fails isn\'t checked', 'robots', 'not checked', { '/robots.txt': { status: 500 } }],
  ['shutting out one search engine is a problem', 'robots', 'problem', robots('User-agent: Bingbot\nDisallow: /'), /^Bingbot$/],

  ['a named sitemap that isn\'t there is a problem', 'sitemap', 'problem', { '/sitemap.xml': { status: 404 } }, /sitemap\.xml/],
  ['a sitemap at the usual place counts', 'sitemap', 'ok', robots('')],
  ['a web page instead of a sitemap doesn\'t count', 'sitemap', 'problem', { ...robots(''), '/sitemap.xml': page('Not found, sorry') }, /^$/],
  ['no sitemap, and a robots.txt that refuses us, isn\'t checked', 'sitemap', 'not checked', { '/robots.txt': { status: 403 }, '/sitemap.xml': { status: 404 } }],
  ['a sitemap that refuses us isn\'t checked', 'sitemap', 'not checked', { '/sitemap.xml': { status: 403 } }],
];

describe('the rules', { concurrency: 6 }, () => {
  for (const [what, id, answer, files, evidence, text] of cases) {
    it(`${id}: ${what}`, async () => {
      const a = await look(files);
      assert.ok(answers(a, id).includes(answer), JSON.stringify(a.findings.filter(f => f.id === id)));
      const found = a.findings.find(f => f.id === id && f.answer === answer)!;
      if (evidence) assert.match(found.evidence.join(', '), evidence);
      if (text) assert.match(found.text, text);
    });
  }

  it('a problem that was seen stays a problem when the rest wasn\'t read', async () => {
    const a = await look({ ...but('</body>', '<script src="https://www.clarity.ms/tag/x"></script><script>fetch("/slow")</script></body>'), '/slow': { after: 9000 } }, undefined, { timeout: 3000 });
    assert.equal(a.read, 'partly');
    assert.equal(one(a, 'trackers').answer, 'problem');
    assert.equal(one(a, 'phone').answer, 'ok');
    assert.equal(one(a, 'noindex').answer, 'not checked');
  });

  it('a page that never stops changing is only partly read', async () => {
    const a = await look(but('</body>', '<script>setInterval(() => document.body.append("more "), 50)</script></body>'), undefined, { timeout: 3000 });
    assert.match(a.why, /still changing/);
  });

  it('a frame that can\'t be read makes the page partly read', async () => {
    const a = await look({ ...but(CALL, '<iframe title="Contact" src="https://widget.example/"></iframe>'), 'widget.example/': page('<script>document.querySelectorAll = null</script>') });
    assert.match(a.why, /comes from widget\.example couldn't be read/);
    assert.equal(one(a, 'phone').answer, 'not checked');
  });

  it('data that only starts to load after scrolling, and doesn\'t arrive, makes the page partly read', async () => {
    const a = await look({ ...but('</body>', '<div style="height: 3000px"></div><script>addEventListener("scroll", () => fetch("/slow"), { once: true })</script></body>'), '/slow': { after: 9000 } }, undefined, { timeout: 3000 });
    assert.match(a.why, /waiting for/);
  });

  it('a tracker that never gets its answer doesn\'t make the page partly read', async () => {
    const a = await look({ ...but('</body>', '<script>fetch("https://www.google-analytics.com/g/collect")</script></body>'), 'www.google-analytics.com/g/collect': { after: 9000 } }, undefined, { timeout: 3000 });
    assert.equal(a.read, 'yes');
    assert.equal(one(a, 'trackers').answer, 'problem');
  });

  it('a tracker that starts late is seen, one that starts when somebody scrolls isn\'t counted', async () => {
    const add = 'const s = document.createElement("script"); s.src = "https://www.clarity.ms/tag/x"; document.head.append(s)';
    const [late, scroll] = await Promise.all([
      look(but('</body>', `<script>setTimeout(() => { ${add} }, 1500)</script></body>`), undefined, { watch: 2500 }),
      look(but('</body>', `<div style="height: 3000px"></div><script>addEventListener("scroll", () => { ${add} }, { once: true })</script></body>`))]);
    assert.deepEqual([one(late, 'trackers').answer, one(scroll, 'trackers').answer], ['problem', 'ok']);
  });

  it('a long page that talks about captchas isn\'t a security page', async () => {
    assert.equal((await look(but('We bake at five', `No captcha here. ${'Bread. '.repeat(250)}We bake at five`))).read, 'yes');
  });

  it('a page that sends the visitor on to an error is not read', async () => {
    const a = await look({ '/old': '<script>location.replace("/gone")</script>', '/gone': { status: 503 } }, 'https://bakery.example/old');
    assert.match(a.why, /error 503/);
  });

  it('no service worker is started, because its requests would stay hidden', async () => {
    let started = 0;
    const prepare = async (c: BrowserContext) => { c.on('serviceworker', () => started++); await serve({ ...good, ...but('</body>', '<script>navigator.serviceWorker.register("/sw.js")</script></body>'), '/sw.js': { body: 'self.x = 1', type: 'text/javascript' } })(c); };
    await look({}, undefined, { prepare });
    assert.equal(started, 0);
  });

  it('a mistake while reading gives "not checked", with what happened', async () => {
    const a = await look({}, undefined, { prepare: async () => { throw new Error('boom'); } });
    assert.deepEqual([a.read, a.why], ['no', 'reading the page failed: boom']);
  });

  it('a frame that hangs doesn\'t hang the tool', async () => {
    const files = { ...but(CALL, '<iframe title="Contact" src="https://widget.example/"></iframe>'), 'widget.example/': page('<script>setTimeout(() => { for (;;); }, 200)</script>') };
    const a = await look(files, undefined, { timeout: 3000, deadline: 8000 });
    assert.notEqual(a.read, 'yes');
    assert.equal(one(a, 'phone').answer, 'not checked');
  });

  it('a page that hangs the browser can\'t hang the tool', async () => {
    const a = await look(but('</body>', '<script>setTimeout(() => { for (;;); }, 100)</script></body>'), undefined, { deadline: 2000 });
    assert.equal(a.read, 'no');
    assert.match(a.why, /more than 2 s/);
  });

  it('a page that sends the visitor on is judged where they end up', async () => {
    const a = await look({ '/old': '<script>location.replace("/")</script>' }, 'https://bakery.example/old');
    assert.equal(a.finalUrl, 'https://bakery.example/');
    assert.equal(a.read, 'yes');
  });

  it('a certificate the browser refuses is the one thing that was seen', () => {
    const found = judge({ read: false, why: 'net::ERR_CERT_DATE_INVALID', badCertificate: true });
    assert.deepEqual(found.filter(f => f.answer !== 'not checked').map(f => [f.id, f.answer]), [['https', 'problem']]);
  });

  it('the picture shows the page', async () => {
    const file = join(tmpdir(), `site-audit-${process.pid}.png`);
    await look({}, undefined, { screenshot: file });
    assert.ok(existsSync(file));
    rmSync(file);
  });

  it('problems weigh more than gaps in the exit code', async () => {
    const a = await look({ '/privacy': { status: 403 }, ...but(CALL, '') });
    assert.equal(exitCode(a), 1);
  });

  it('what isn\'t a web address is refused', async () => {
    await assert.rejects(look({}, 'ftp://bakery.example'), /not a web address/);
    await assert.rejects(look({}, 'http://'), /not a web address/);
  });
});
