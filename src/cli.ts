#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { audit, exitCode } from './audit.ts';
import { report } from './report.ts';

const USAGE = `site-audit <address> [--json] [--screenshot <file.png>]

Exit code: 0 nothing wrong, 1 problems found, 2 nothing wrong but not everything could be checked, 3 the tool itself failed.`;

async function main(): Promise<void> {
  const { values: v, positionals: [address, ...rest] } = parseArgs({
    allowPositionals: true,
    options: { json: { type: 'boolean' }, screenshot: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (v.help) return console.log(USAGE);
  if (!address || rest.length) throw new Error(USAGE);
  const result = await audit(address, { screenshot: v.screenshot });
  console.log(v.json ? JSON.stringify(result, null, 2) : report(result));
  process.exitCode = exitCode(result);
}

main().catch(e => { console.error((e as Error).message); process.exitCode = 3; });
