// The search index is built with the site, one file per language.
import { argumentPages, slugs, type ArgumentKey } from './arguments';
import { docs, render, type DocKey } from './docs';
import { landing, type Lang } from './i18n';

export interface Entry {
  id: number;
  url: string;
  title: string;
  page: string;
  text: string;
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x26': '&', '#x3C': '<' };
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (all, name) => entities[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim();

export async function entries(lang: Lang): Promise<Entry[]> {
  const home = lang === 'en' ? '/' : '/pt/';
  const found: Omit<Entry, 'id'>[] = [
    { url: home, title: 'Identity Firewall', page: 'Identity Firewall', text: landing[lang].lead },
  ];

  for (const [name, { en, pt, variant }] of Object.entries(slugs)) {
    if (variant) continue;
    const t = argumentPages[lang][name as ArgumentKey];
    const parts = [t.lead, t.note, ...t.blocks.flat(), ...(t.list ? [t.list[0], ...t.list[1].flat()] : [])];
    found.push({
      url: `${home}${lang === 'en' ? en : pt}`,
      title: t.headline,
      page: t.headline,
      text: [...parts, t.limitsTitle, t.limits].join(' '),
    });
  }

  for (const name of Object.keys(docs) as DocKey[]) {
    const html = await render(name, lang);
    const url = `${home}${docs[name].slug[lang]}`;
    const page = plain(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)![1]);
    for (const section of html.split(/(?=<h[23] )/)) {
      const heading = section.match(/^<h[23] id="([^"]*)"[^>]*>([\s\S]*?)<\/h[23]>/);
      found.push({
        url: heading ? `${url}#${heading[1]}` : url,
        title: heading ? plain(heading[2]) : page,
        page,
        text: plain(section.replace(/^<h[1-3][\s\S]*?<\/h[1-3]>/, '')),
      });
    }
  }

  return found.map((entry, id) => ({ id, ...entry }));
}
