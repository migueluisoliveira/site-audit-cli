import type { Answer, Area, Audit } from './types.ts';

const AREAS: Record<Area, string> = { contact: 'Contact', privacy: 'Privacy', phone: 'On a phone', accessibility: 'Accessibility', search: 'Search engines' };
const MARK: Record<Answer, string> = { problem: 'PROBLEM      ', 'not checked': 'not checked  ', ok: 'ok           ' };
const SHOWN = 3;

/** Evidence is text from a stranger's page: no control characters reach the terminal, and nothing is endless. */
const safe = (s: string) => s.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(.{140}).+$/u, '$1…');

export function report(a: Audit): string {
  const lines = [safe(a.finalUrl ?? a.url)];
  if (a.read !== 'yes') lines.push(`${a.read === 'no' ? 'The page wasn\'t read' : 'The page was only partly read'}: ${safe(a.why)}`);
  for (const [area, name] of Object.entries(AREAS)) {
    // When nothing was read, every line would give the same reason again.
    const findings = a.findings.filter(f => f.area === area && (a.read !== 'no' || f.answer !== 'not checked'));
    if (findings.length) lines.push('', name);
    for (const f of findings) {
      lines.push(`  ${MARK[f.answer]}${safe(f.text)}`);
      if (f.answer === 'ok') continue;
      for (const e of f.evidence.slice(0, SHOWN)) lines.push(`                 ${safe(e)}`);
      if (f.evidence.length > SHOWN) lines.push(`                 and ${f.evidence.length - SHOWN} more`);
    }
  }
  const count = (x: Answer) => a.findings.filter(f => f.answer === x).length;
  lines.push('', `${count('problem')} problems, ${count('not checked')} not checked, ${count('ok')} ok`);
  return lines.join('\n');
}
