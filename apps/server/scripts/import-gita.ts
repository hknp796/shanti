/**
 * Imports the whole Bhagavad Gītā from the public vedicscriptures API
 * (https://vedicscriptures.github.io) into packages/shared/src/gita.generated.ts.
 *
 * Run it by hand, review the diff, then commit the generated file. The app never calls the API at
 * runtime: the generated verses are seeded into the database like the rest of the content.
 *
 *   npm run content:import-gita                         # English by Swami Sivananda (default)
 *   npm run content:import-gita -- --translator=purohit # another translator, see TRANSLATORS
 *
 * Where the chosen translator has no English for a verse, FALLBACK's is used and the note says so.
 * Verses neither has are skipped and listed at the end of the run.
 * Hand-written verses in content.ts with the same id (e.g. g2_47) take precedence over these.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Verse } from '@shanti/shared';

const API = 'https://vedicscriptures.github.io';
const OUT = fileURLToPath(new URL('../../../packages/shared/src/gita.generated.ts', import.meta.url));
const CONCURRENCY = 6;

/** API keys of translators whose English translation (`et`) the API carries. Check the licence before switching. */
const TRANSLATORS: Record<string, string> = {
  siva: 'Swami Sivananda',
  purohit: 'Shri Purohit Swami',
  gambir: 'Swami Gambirananda',
  adi: 'Swami Adidevananda',
  san: 'Dr. S. Sankaranarayan',
};

interface ApiChapter { chapter_number: number; verses_count: number }
interface ApiSlok { chapter: number; verse: number; slok: string; iast: string; [translator: string]: unknown }

const arg = process.argv.find((a) => a.startsWith('--translator='));
const translator = arg ? arg.split('=')[1]! : 'siva';
if (!TRANSLATORS[translator]) {
  console.error(`Unknown translator "${translator}". Choose one of: ${Object.keys(TRANSLATORS).join(', ')}`);
  process.exit(1);
}

async function getJson<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${API}${path}`);
      if (!response.ok) throw new Error(`Request failed: ${response.status}`);
      return (await response.json()) as T;
    } catch (err) {
      if (attempt >= 3) throw new Error(`${path}: ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

/** Drops a leading "X उवाच |" / "x uvāca |" speaker line: the app's verse cards show the verse alone. */
const dropSpeaker = (s: string) => s.replace(/^[^\n]*(उवाच|uvāca)\s*\|\s*\n/, '');

/** "…कदाचन |\n…ऽस्त्वकर्मणि ||२-४७||" → "…कदाचन ।\n…ऽस्त्वकर्मणि ॥" (the style used in content.ts). */
function cleanSanskrit(s: string) {
  return dropSpeaker(s.trim())
    .replace(/\s*\|\|[^|]*\|\|\s*$/, ' ॥')
    .replace(/ ?\|/g, ' ।')
    .trim();
}

/** "…kadācana |\n…saṅgo'stvakarmaṇi ||2-47||" → "…kadācana,\n…saṅgo’stvakarmaṇi". */
function cleanTranslit(s: string) {
  return dropSpeaker(s.trim())
    .replace(/\s*\|\|[^|]*\|\|\s*$/, '')
    .replace(/ ?\|/g, ',')
    .replace(/'/g, '’')
    .replace(/ṃ/g, 'ṁ') // content.ts writes anusvāra as ṁ
    .trim();
}

/** "2.47 Thy right is…" → "Thy right is…"; "Arjuna said  It is meet…" → "Arjuna said: It is meet…" */
const cleanEnglish = (s: string) =>
  s.replace(/^\s*\d+\.\d+\.?\s*/, '').replace(/^([A-Z][A-Za-z ]{0,30} said)\s{2,}/, '$1: ').replace(/\s+/g, ' ').trim();

/** Used where the chosen translator has no English for a verse (the API then says "… did not comment on this sloka"). */
const FALLBACK = 'purohit';

function englishFor(s: ApiSlok): { english: string; by: string } | null {
  for (const key of [translator, FALLBACK]) {
    const et = (s[key] as { et?: string } | undefined)?.et;
    if (et && !/did not comment/i.test(et)) return { english: cleanEnglish(et), by: TRANSLATORS[key]! };
  }
  return null;
}

/** Verses left out because no translator we may use has English for them. Add them by hand in content.ts. */
const skipped: string[] = [];

function toVerse(s: ApiSlok): Verse | null {
  const found = englishFor(s);
  if (!found) { skipped.push(`${s.chapter}.${s.verse}`); return null; }
  const { english, by } = found;
  if (by !== TRANSLATORS[translator]) console.log(`[import-gita] ${s.chapter}.${s.verse}: no English by ${TRANSLATORS[translator]}, using ${by}`);
  return {
    id: `g${s.chapter}_${s.verse}`,
    category: 'gita',
    sanskrit: cleanSanskrit(s.slok),
    translit: cleanTranslit(s.iast),
    english,
    source: `Bhagavad Gītā ${s.chapter}.${s.verse}`,
    moods: [],
    note: `English translation by ${by}.`,
    words: null,
    isName: false,
  };
}

const chapters = await getJson<ApiChapter[]>('/chapters/');
const refs = chapters.flatMap((c) => Array.from({ length: c.verses_count }, (_, i) => [c.chapter_number, i + 1] as const));
console.log(`[import-gita] fetching ${refs.length} verses from ${API} (English: ${TRANSLATORS[translator]})`);

const fetched: (Verse | null)[] = new Array(refs.length);
let next = 0;
let done = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < refs.length) {
    const i = next++;
    const [ch, v] = refs[i]!;
    fetched[i] = toVerse(await getJson<ApiSlok>(`/slok/${ch}/${v}/`));
    if (++done % 100 === 0) console.log(`[import-gita] ${done}/${refs.length}`);
  }
}));
const verses = fetched.filter((v): v is Verse => v !== null);

const header = `// Generated by apps/server/scripts/import-gita.ts from ${API}. Do not edit by hand:
// change the script and run \`npm run content:import-gita\` again.
// English translation by ${TRANSLATORS[translator]}. Hand-written verses in content.ts with the same id take precedence.
import type { Verse } from './types.js';

export const GITA_IMPORTED: Verse[] = [
`;
writeFileSync(OUT, header + verses.map((v) => `  ${JSON.stringify(v)},`).join('\n') + '\n];\n');
console.log(`[import-gita] wrote ${verses.length} verses to ${OUT}`);
if (skipped.length) console.log(`[import-gita] skipped ${skipped.length} with no usable English (add them by hand in content.ts): ${skipped.join(', ')}`);
