export type Answer = 'ok' | 'problem' | 'not checked';
export type Area = 'contact' | 'privacy' | 'phone' | 'accessibility' | 'search';

export interface Result { answer: Answer; text: string; evidence: string[] }
export interface Finding extends Result { id: string; area: Area }

export interface Link { href: string; text: string }
export interface Form { fields: string[]; links: Link[] }

/** What a script inside the page reports. It only reports; the checks decide. */
export interface Facts {
  title: string;
  metas: { name: string; content: string }[];
  links: Link[];
  text: string;
  forms: Form[];
  frames: string[];
  addressTag: string;
  postalData: boolean;
  width: { screen: number; page: number; clipped: boolean; widest: string };
}

/** Something else that was opened: the privacy page, robots.txt, the sitemap. */
export type Opened =
  | { url: string; opened: true; status: number; body: string; text: string; html: boolean; changing: string }
  | { url: string; opened: false; why: string; file: boolean };

export interface AxeRule { id: string; help: string; nodes: string[] }

/** The home page, after it was read. `partial` says why something may still be missing from it, or is empty. */
export interface Site {
  finalUrl: string;
  partial: string;
  robotsHeader: string;
  facts: Facts;
  framed: { host: string; links: Link[]; forms: Form[]; text: string }[];
  requests: string[];
  watched: number;
  axe: { failed: AxeRule[]; unsure: AxeRule[] } | { error: string };
  privacy?: Opened;
  robots: Opened;
  sitemap?: Opened;
}

export type Visit = { read: true; site: Site } | { read: false; why: string; badCertificate: boolean };

export interface Audit {
  format: 1;
  url: string;
  finalUrl: string | null;
  at: string;
  read: 'yes' | 'partly' | 'no';
  why: string;
  findings: Finding[];
}
