// The guide pages are the Markdown files in docs/, so they cannot drift. The Portuguese
// translations are checked against them by the site test.
import * as backupEn from '../../docs/backup-and-recovery.md';
import * as limitationsEn from '../../docs/limitations.md';
import * as guideEn from '../../docs/user-guide.md';
import * as backupPt from './content/backup-and-recovery.pt.md';
import * as limitationsPt from './content/limitations.pt.md';
import * as guidePt from './content/user-guide.pt.md';
import { REPO, type Lang } from './i18n';

export const docs = {
  guide: {
    file: 'docs/user-guide.md',
    slug: { en: 'guide/', pt: 'guia/' },
    source: { en: guideEn, pt: guidePt },
    description: {
      en: 'How to use Identity Firewall: the vault, per-field answers, rules, Safe Mode and logins.',
      pt: 'Como usar o Identity Firewall: o cofre, respostas por campo, regras, Safe Mode e logins.',
    },
  },
  limitations: {
    file: 'docs/limitations.md',
    slug: { en: 'limitations/', pt: 'limitacoes/' },
    source: { en: limitationsEn, pt: limitationsPt },
    description: {
      en: 'What Identity Firewall cannot do. Read it before trusting it with your data.',
      pt: 'O que o Identity Firewall não faz. Leia antes de confiar seus dados a ele.',
    },
  },
  backup: {
    file: 'docs/backup-and-recovery.md',
    slug: { en: 'backup/', pt: 'backup/' },
    source: { en: backupEn, pt: backupPt },
    description: {
      en: 'How to back up, restore and merge your Identity Firewall vault.',
      pt: 'Como fazer backup, restaurar e juntar o seu cofre do Identity Firewall.',
    },
  },
};

export type DocKey = keyof typeof docs;

const prefix = { en: '/', pt: '/pt/' };
const blob = `${REPO}/blob/main/`;

// Translated headings get different ids; they keep the order of the English ones.
async function anchor(key: DocKey, lang: Lang, id: string) {
  const en = await docs[key].source.en.getHeadings();
  const own = await docs[key].source[lang].getHeadings();
  const index = en.findIndex((heading) => heading.slug === id);
  return index < 0 ? id : own[index].slug;
}

async function link(from: DocKey, lang: Lang, href: string) {
  if (/^https?:/.test(href)) return href;
  if (href.startsWith('#')) return `#${await anchor(from, lang, href.slice(1))}`;
  const url = new URL(href, `${blob}docs/`);
  const file = url.href.slice(blob.length).split('#')[0];
  const id = url.hash.slice(1);
  if (file === 'PRIVACY.md') return `${prefix[lang]}privacy/`;
  const key = (Object.keys(docs) as DocKey[]).find((name) => docs[name].file === file);
  if (!key) return url.href;
  return `${prefix[lang]}${docs[key].slug[lang]}${id && `#${await anchor(key, lang, id)}`}`;
}

export async function render(key: DocKey, lang: Lang) {
  let html: string = await docs[key].source[lang].compiledContent();
  for (const [attribute, href] of html.matchAll(/href="([^"]*)"/g)) {
    html = html.replace(attribute, `href="${await link(key, lang, href)}"`);
  }
  return html;
}
