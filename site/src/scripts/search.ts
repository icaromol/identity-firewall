import MiniSearch from 'minisearch';
import type { Entry } from '../search';

const input = document.querySelector<HTMLInputElement>('#search')!;
const status = document.querySelector('#search-status')!;
const results = document.querySelector('#search-results')!;

// "limitacoes" must find "limitações".
const fold = (term: string) => term.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

async function load() {
  const response = await fetch(input.dataset.index!);
  if (!response.ok) throw new Error(`search index: ${response.status}`);
  const entries: Entry[] = await response.json();
  const index = new MiniSearch<Entry>({
    fields: ['title', 'page', 'text'],
    storeFields: ['url', 'title', 'page', 'text'],
    processTerm: fold,
    searchOptions: { boost: { title: 3, page: 2 }, prefix: true, fuzzy: (term) => (term.length > 3 ? 0.2 : false) },
  });
  index.addAll(entries);
  return index;
}

let loading: ReturnType<typeof load> | undefined;

function item({ url, title, page, text }: Record<string, string>) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.href = url;
  link.textContent = title === page ? title : `${page}: ${title}`;
  const excerpt = document.createElement('p');
  excerpt.textContent = text.length > 160 ? `${text.slice(0, 160)}…` : text;
  li.append(link, excerpt);
  return li;
}

async function search() {
  const query = input.value.trim();
  if (query.length < 2) {
    results.replaceChildren();
    status.textContent = '';
    return;
  }
  try {
    const index = await (loading ??= load());
    if (query !== input.value.trim()) return;
    let hits = index.search(query, { combineWith: 'AND' });
    if (hits.length === 0) hits = index.search(query);
    results.replaceChildren(...hits.slice(0, 10).map((hit) => item(hit as unknown as Record<string, string>)));
    status.textContent = hits.length ? `${Math.min(hits.length, 10)} ${input.dataset.found}` : input.dataset.none!;
  } catch {
    loading = undefined;
    status.textContent = input.dataset.failed!;
  }
}

input.addEventListener('input', search);
input.value = new URLSearchParams(location.search).get('q') ?? '';
if (input.value) search();
