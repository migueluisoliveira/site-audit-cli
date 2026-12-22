import type { Facts, Form, Link } from './types.ts';

/** Runs inside the page, so it can't use anything from outside this function. */
export function collect(): Facts {
  const all: Element[] = [], shadows: ShadowRoot[] = [];
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll('*')) {
      all.push(el);
      if (el.shadowRoot) { shadows.push(el.shadowRoot); walk(el.shadowRoot); }
    }
  };
  walk(document);
  const only = <T extends Element>(selector: string) => all.filter(el => el.matches(selector)) as T[];
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const visible = (el: Element) => (el as HTMLElement).innerText ?? '';
  const link = (a: HTMLAnchorElement): Link => ({ href: a.href, text: clean(`${a.textContent} ${a.getAttribute('aria-label') ?? ''}`).slice(0, 200) });

  const home = (el: Element): Element => {
    const form = el.closest('form');
    if (form) return form.parentElement ?? form;
    let up = el;
    while (up.parentElement && up !== document.body && !up.querySelector('button, [type=submit]')) up = up.parentElement;
    return up;
  };
  const forms = new Map<Element, Form>();
  for (const el of only<HTMLInputElement>('input:not([type=hidden]), textarea')) {
    const key = el.closest('form') ?? home(el);
    const form = forms.get(key) ?? { fields: [], links: [...home(el).querySelectorAll<HTMLAnchorElement>('a[href]')].map(link) };
    form.fields.push([el.type, el.name, el.id, el.autocomplete, el.placeholder].map(clean).join(' | '));
    forms.set(key, form);
  }

  const screenWidth = screen.width;
  let widest = '', right = screenWidth + 1;
  for (const el of document.body?.querySelectorAll('*') ?? []) {
    const edge = el.getBoundingClientRect().right + scrollX;
    if (edge > right) { right = edge; widest = (el.cloneNode(false) as Element).outerHTML.slice(0, 160); }
  }
  const clips = (el: Element | null) => !!el && /hidden|clip/.test(getComputedStyle(el).overflowX);

  return {
    title: clean(document.title),
    metas: only<HTMLMetaElement>('meta[name]').map(m => ({ name: m.name.toLowerCase(), content: clean(m.content) })),
    links: only<HTMLAnchorElement>('a[href]').map(link),
    text: [document.body ? visible(document.body) : '', ...shadows.flatMap(s => [...s.children].filter(c => !c.matches('style, script')).map(visible))].join('\n'),
    forms: [...forms.values()],
    frames: only<HTMLIFrameElement>('iframe[src]').map(f => f.src),
    addressTag: clean(only('address, [itemprop=streetAddress]')[0]?.textContent).slice(0, 160),
    postalData: only('script[type="application/ld+json"]').some(s => /"streetAddress"\s*:\s*"[^"]/.test(s.textContent ?? '')),
    width: { screen: screenWidth, page: document.documentElement.scrollWidth, clipped: clips(document.documentElement) || clips(document.body), widest },
  };
}

/** Changes when the page gains or loses something. Moving slides and ticking clocks don't change it. */
export const outline = (): string => `${document.querySelectorAll('*').length} ${document.documentElement.textContent?.length}`;
