// The search index is built with the site, one file per language.
import * as privacyEn from '../../PRIVACY.md';
import { argumentPages, slugs, type ArgumentKey } from './arguments';
import { docs, render, type DocKey } from './docs';
import * as privacyPt from './content/privacy.pt.md';
import { installCommands, landing, thisWebsite, type Lang } from './i18n';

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

type Found = Omit<Entry, 'id'>;

// One entry per h2 or h3 of a rendered Markdown page, plus one for its introduction.
function sections(html: string, url: string): Found[] {
  const page = plain(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)![1]);
  return html.split(/(?=<h[23] )/).map((section) => {
    const heading = section.match(/^<h[23] id="([^"]*)"[^>]*>([\s\S]*?)<\/h[23]>/);
    return {
      url: heading ? `${url}#${heading[1]}` : url,
      title: heading ? plain(heading[2]) : page,
      page,
      text: plain(section.replace(/^<h[1-3][\s\S]*?<\/h[1-3]>/, '')),
    };
  });
}

// The visible texts of the landing page, by the section that shows them.
function landingSections(lang: Lang, url: string): Found[] {
  const t = landing[lang];
  const parts: [anchor: string, title: string, text: string[]][] = [
    ['', 'Identity Firewall', [t.headline, t.lead, t.installCta, t.sourceCta, t.status]],
    ['', t.whyTitle, [...t.why.flat(), t.noAds, t.moreTitle, ...t.more.map(([, label]) => label)]],
    ['what', t.whatTitle, [...t.what]],
    ['how', t.howTitle, [...t.steps.flat(), t.alsoTitle, ...t.also]],
    ['', t.shotsTitle, [t.shotsNote, ...Object.values(t.shots).map(([caption]) => caption)]],
    [
      'install',
      t.installTitle,
      [t.installNeeds, installCommands, t.chromeTitle, t.chrome, t.firefoxTitle, t.firefox, t.installAfter, t.guide],
    ],
    ['limitations', t.limitsTitle, [...t.limits.flat(), t.limitsFull]],
  ];
  return parts.map(([anchor, title, text]) => ({
    url: anchor ? `${url}#${anchor}` : url,
    title,
    page: 'Identity Firewall',
    text: text.join(' '),
  }));
}

export async function entries(lang: Lang): Promise<Entry[]> {
  const home = lang === 'en' ? '/' : '/pt/';
  const found = landingSections(lang, home);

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
    found.push(...sections(await render(name, lang), `${home}${docs[name].slug[lang]}`));
  }

  const privacy = { en: privacyEn, pt: privacyPt }[lang];
  const privacyUrl = `${home}privacy/`;
  const privacySections = sections(await privacy.compiledContent(), privacyUrl);
  const { id, title, text } = thisWebsite[lang];
  found.push(...privacySections, { url: `${privacyUrl}#${id}`, title, page: privacySections[0].page, text });

  return found.map((entry, id) => ({ id, ...entry }));
}
