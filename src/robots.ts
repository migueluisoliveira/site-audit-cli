interface Rule { allow: boolean; path: string }

/** May this crawler open this path? Groups, longest match and "allow wins a tie", as in RFC 9309. */
export function allowed(robots: string, crawler: string, path: string): boolean {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open = false;
  for (const line of robots.split(/\r\n|\r|\n/)) {
    const [, key = '', value = ''] = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    const k = key.toLowerCase();
    if (k === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (k === 'allow' || k === 'disallow') {
      open = false;
      if (value) groups.at(-1)?.rules.push({ allow: k === 'allow', path: value });
    }
  }
  const named = groups.filter(g => g.agents.includes(crawler.toLowerCase()));
  const rules = (named.length ? named : groups.filter(g => g.agents.includes('*'))).flatMap(g => g.rules);
  const best = rules.filter(r => matches(r.path, path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return best?.allow ?? true;
}

function matches(rule: string, path: string): boolean {
  const end = rule.endsWith('$'), parts = (end ? rule.slice(0, -1) : rule).split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('.*')}${end ? '$' : ''}`).test(path);
}

export const sitemapIn = (robots: string): string | undefined => robots.match(/^\s*sitemap\s*:\s*(\S+)/im)?.[1];
