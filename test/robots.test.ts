import assert from 'node:assert/strict';
import { it } from 'node:test';
import { allowed, sitemapIn } from '../src/robots.ts';

const cases: [what: string, robots: string, path: string, open: boolean][] = [
  ['an empty file lets everybody in', '', '/', true],
  ['"Disallow:" without a path lets everybody in', 'User-agent: *\nDisallow:', '/', true],
  ['a group for the crawler replaces the one for everybody', 'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /admin', '/', true],
  ['two names can share a group', 'User-agent: googlebot\nUser-agent: Other\nDisallow: /', '/', false],
  ['a new group starts after rules', 'User-agent: Googlebot\nDisallow: /a\nUser-agent: Other\nDisallow: /', '/', true],
  ['the longest rule wins', 'User-agent: *\nDisallow: /\nAllow: /shop', '/shop/1', true],
  ['the longest rule wins, also against "allow"', 'User-agent: *\nDisallow: /shop\nAllow: /', '/shop/1', false],
  ['"allow" wins a tie', 'User-agent: *\nDisallow: /a\nAllow: /a', '/a', true],
  ['* stands for anything', 'User-agent: *\nDisallow: /*.php', '/x/index.php', false],
  ['$ is the end', 'User-agent: *\nDisallow: /$', '/shop', true],
  ['a point is only a point', 'User-agent: *\nDisallow: /a.b', '/axb', true],
  ['comments don\'t count', 'User-agent: * # all\n# Disallow: /\nDisallow: /x # no', '/', true],
  ['a comment after a rule isn\'t part of it', 'User-agent: *\nDisallow: / # everybody', '/', false],
  ['a web page instead of the file lets everybody in', '<html><body>Not found</body></html>', '/', true],
];
for (const [what, robots, path, open] of cases) it(`robots.txt: ${what}`, () => assert.equal(allowed(robots, 'Googlebot', path), open));

it('robots.txt: the sitemap line is found in any spelling', () => assert.equal(sitemapIn('User-agent: *\n  SITEMAP : https://a.example/s.xml'), 'https://a.example/s.xml'));
