// One or more for each mistake of the original, named after what went wrong there.
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { exitCode } from '../src/audit.ts';
import { answers, browser, but, look, notOk, one, robots, type Files } from './help.ts';

after(() => browser.close());

describe('the mistakes', { concurrency: 6 }, () => {
  it('a good page gives no findings', async () => {
    const a = await look({});
    assert.deepEqual(notOk(a), []);
    assert.equal(exitCode(a), 0);
  });

  const shell = (script: string) => `<!doctype html><html lang="en"><head><title>Bakery</title><meta name="viewport" content="width=device-width"></head><body><div id="root"></div><script>${script}</script></body></html>`;
  const draw = (html: string) => `document.getElementById('root').innerHTML = ${JSON.stringify(`${html}<p>${'Bread and cakes every day. '.repeat(10)}</p>`)}`;

  it('1. a site drawn by JavaScript is read after it was drawn', async () => {
    const a = await look({ '/': shell(`fetch('/data').then(() => { ${draw('<a href="tel:+351000000000">Call</a>')} })`), '/data': { body: '{}', after: 700 } });
    assert.equal(one(a, 'phone').answer, 'ok');
  });

  it('1. a site that is still waiting for its data has nothing "missing"', async () => {
    const a = await look({ '/': shell(`${draw('')}; fetch('/data')`), '/data': { after: 9000 } }, undefined, { timeout: 3000 });
    assert.equal(a.read, 'partly');
    assert.match(a.why, /waiting for bakery\.example/);
    for (const id of ['phone', 'email', 'address', 'privacy-page', 'trackers']) assert.deepEqual(answers(a, id), ['not checked'], id);
  });

  it('1. a page that shows almost nothing has nothing "missing"', async () => {
    const a = await look({ '/': shell('') });
    assert.equal(one(a, 'phone').answer, 'not checked');
    assert.notEqual(exitCode(a), 0);
  });

  it('2. a phone link after 400,000 characters is seen', async () => {
    const a = await look(but('<p><a href="tel', `<img alt="" src="data:image/png;base64,${'A'.repeat(420_000)}"><p><a href="tel`));
    assert.equal(one(a, 'phone').answer, 'ok');
  });

  const unread: [string, Files, RegExp][] = [
    ['an error', { '/': { status: 503 } }, /error 503/],
    ['a refusal', { '/': { status: 403 } }, /error 403/],
    ['a timeout', { '/': { after: 9000 } }, /didn't finish loading/],
    ['a security page', { '/': '<title>Just a moment...</title><p>Checking your browser before you go on.</p>' }, /security page/],
    ['a security header', { '/': { headers: { 'cf-mitigated': 'challenge' } } }, /security page/],
    ['a file', { '/': { body: 'hello', type: 'text/plain' } }, /not a web page/],
  ];
  for (const [what, files, why] of unread) {
    it(`3. ${what}: everything is "not checked", nothing is "missing"`, async () => {
      const a = await look(files, undefined, what === 'a timeout' ? { timeout: 1000 } : {});
      assert.equal(a.read, 'no');
      assert.match(a.why, why);
      assert.deepEqual([...new Set(a.findings.map(f => f.answer))], ['not checked']);
      assert.equal(exitCode(a), 2);
    });
  }

  it('3. an address nobody answers at is "not checked"', async () => {
    const a = await look({}, 'https://nobody.example/');
    assert.equal(a.read, 'no');
    assert.deepEqual([...new Set(a.findings.map(f => f.answer))], ['not checked']);
  });

  it('4. a photo name and an id in the text are never a tracker', async () => {
    const a = await look(but('We bake at five', 'G-ABCDEF1234 GTM-ABCD12 gtag( fbq( We bake at five'));
    assert.equal(one(a, 'trackers').answer, 'ok');
  });

  const tag = '<script async src="https://www.google-analytics.com/analytics.js?id=visitor-7"></script>';
  it('5. the words "accept all" don\'t hide a tracker', async () => {
    const t = one(await look(but('Cakes are made', `${tag}Accept all our cakes! Cakes are made`)), 'trackers');
    assert.equal(t.answer, 'problem');
    assert.deepEqual(t.evidence, ['Google Analytics: www.google-analytics.com/analytics.js']);
  });

  const banner = (wait: boolean) => `<div>We use cookies. <button onclick="load()">Accept all</button></div><script>function load() { const s = document.createElement('script'); s.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.append(s) } ${wait ? '' : 'load()'}</script></body>`;
  it('5. a tracker that waits for the banner isn\'t reported, one that doesn\'t is', async () => {
    const [waits, rushes] = await Promise.all([look(but('</body>', banner(true))), look(but('</body>', banner(false)))]);
    assert.equal(one(waits, 'trackers').answer, 'ok');
    assert.equal(one(rushes, 'trackers').answer, 'problem');
  });

  it('6. a phone link inside a comment doesn\'t count', async () => {
    const a = await look(but('<a href="tel:+351000000000">Call us</a>', '<!-- <a href="tel:+351000000000">Call us</a> -->'));
    assert.equal(one(a, 'phone').answer, 'problem');
  });

  it('7. https is where the browser ended up, whatever the canonical tag says', async () => {
    const a = await look(but('</head>', '<link rel="canonical" href="https://bakery.example/"></head>'), 'http://bakery.example/');
    assert.deepEqual([one(a, 'https').answer, one(a, 'https').evidence], ['problem', ['http://bakery.example/']]);
  });

  it('8. an input without a label is a mistake (inside its label it isn\'t, as in the good page)', async () => {
    const a = await look(but('<label>Name <input name="name" autocomplete="name"></label>', '<input name="name">'));
    assert.match(one(a, 'axe').text, /\(label\)/);
  });

  it('9. data-alt is no alt text', async () => {
    const a = await look(but('alt="Loaves on a wooden shelf"', 'data-alt="Loaves"'));
    assert.match(one(a, 'axe').text, /\(image-alt\)/);
  });

  it('10. a viewport tag without quotes counts, and no tag is a problem', async () => {
    const tagRe = /<meta name="viewport"[^>]*>/;
    const [bare, gone] = await Promise.all([look(but(tagRe, '<meta name=viewport content=width=device-width>')), look(but(tagRe, ''))]);
    assert.equal(one(bare, 'viewport').answer, 'ok');
    assert.equal(one(gone, 'viewport').answer, 'problem');
    assert.equal(one(gone, 'width').answer, 'not checked');
  });

  it('11. zoom: user-scalable=0 is off, 1.5 is too little, 5 is fine', async () => {
    const zoom = async (v: string) => one(await look(but('initial-scale=1"', `${v}"`)), 'zoom').answer;
    assert.deepEqual(await Promise.all(['user-scalable=0', 'user-scalable=no', 'maximum-scale=1.5', 'maximum-scale=5'].map(zoom)), ['problem', 'problem', 'problem', 'ok']);
  });

  it('12. a robots.txt that shuts search engines out is a problem', async () => {
    const a = await look(robots('User-agent: *\nDisallow: /'));
    assert.deepEqual(one(a, 'robots').evidence, ['Googlebot', 'Bingbot']);
  });
});
