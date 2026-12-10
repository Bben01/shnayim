// Build the smart-marks dataset (data/marks-v1/) from a pinned MAM-basics
// checkout. Offline only: applies the official SDS implementation to
// MAM-parsed-plus + the v2 shewa/dagesh sidecar, then transfers marks onto
// the MAM-for-Sefaria CSV text (the same strip format Sefaria serves at
// runtime) by chapter-level atom alignment. Never guesses: atoms whose
// letters differ between MAM and the CSV text contribute no marks.
//
// Usage:
//   node tools/build-marks.mjs [--mam-dir <MAM-basics checkout>] \
//     [--out data/marks-v1] [--allow-revision-mismatch]
//
// --mam-dir defaults to $MAM_BASICS_DIR or /tmp/mam-basics. The MAM-basics
// revision must match PINNED_MAM_COMMIT unless --allow-revision-mismatch is
// given. js/sds.mjs (GPL-3.0) is imported from that checkout only; no MAM
// code is copied into this repository or the deployed app. Output data is a
// derivative of MAM (CC-BY-SA 4.0); see ATTRIBUTION.md.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';

const PINNED_MAM_COMMIT = '053cd9b6f5e83e39902bfe280f0887d824499680';
const SIDECAR_SCHEMA = 'mam-sheva-dagesh-sidecar-v2';
const BOOKS = [
  { sefaria: 'Genesis', sds: 'Genesis', file: 'A1-Genesis' },
  { sefaria: 'Exodus', sds: 'Exodus', file: 'A2-Exodus' },
  { sefaria: 'Leviticus', sds: 'Levit', file: 'A3-Levit' },
  { sefaria: 'Numbers', sds: 'Numbers', file: 'A4-Numbers' },
  { sefaria: 'Deuteronomy', sds: 'Deuter', file: 'A5-Deuter' },
];

// The atomizer below must stay in sync with applySmartMarks() in index.html.
const SEP_RE = /([\s\u05BE\u05C0]+|&thinsp;|&nbsp;|\{[פס]\})/;
const HEBREW_LETTER = /[\u05D0-\u05EA]/;

function isAtomToken(tok) {
  return HEBREW_LETTER.test(tok) && !tok.includes('{פ}') && !tok.includes('{ס}');
}

function atomize(text) {
  return text.split(SEP_RE).filter((p) => p !== '' && isAtomToken(p));
}

// Scripture extraction from an SDS-annotated MAM-parsed-plus row, following
// the documented SDS template policy (qere branch; qamats variant selectable
// between the theoretical dalet and Sephardic samekh parameters; dual
// cantillation uses the first strand).
const TEXT_FIELDS = new Map([
  ['מ:אות-ג', '1'], ['מ:אות-ק', '1'], ['מ:אות תלויה', '1'], ['מודגש', '1'],
  ['מ:סיום בטוב', '1'], ['נוסח', '1'], ['מ:סילוק לפני געיה', '1'],
  ['מ:הערה-2', '1'], ['כו״ק', '2'], ['קו״כ', '2'], ['מ:כו״ק מיוחד', '2'],
]);
const BOUNDARY_TEMPLATES = new Set([
  'מ:אין פרשה בתחילת פרק', 'מ:אין פרשה בתחילת פרק בספרי אמ״ת',
  'מ:אין רווח של פרשה בתחילת פרשת השבוע', 'מ:ששש',
  'ר0', 'ר1', 'ר2', 'ר3', 'ר4', 'מ:פסק', 'מ:מקף אפור',
  'סס', 'ססס', 'פפ', 'פפפ', 'כתיב ולא קרי',
]);
const COPY_TEMPLATES = new Set([
  'מ:לגרמיה-2', 'ש', 'מ:נו״ן הפוכה', 'מ:ספר חדש',
  'מ:רווח בתרי עשר בפסוק הראשון', 'מ:רווח לספר בתהלים בפסוק הראשון',
  'מ:קישור בהערה', 'מ:קישור פנימי בהערה', 'מ:פסוק', 'מ:עלייה',
]);

function extractScripture(row, qamatsChoice) {
  const CHOICE_FIELDS = new Map([
    ['מ:קו״כ-אם-2', '3'], ['מ:דחי', '1'], ['מ:צינור', '1'],
    ['מ:קמץ', qamatsChoice], ['מ:כפול', 'א'],
  ]);
  let out = '';
  const walk = (node) => {
    if (typeof node === 'string') { out += node; return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const name = String(node.tmpl_name).replaceAll('"', '״');
    const params = node.tmpl_params ?? {};
    if (TEXT_FIELDS.has(name)) { walk(params[TEXT_FIELDS.get(name)]); return; }
    if (CHOICE_FIELDS.has(name)) { walk(params[CHOICE_FIELDS.get(name)]); return; }
    if (BOUNDARY_TEMPLATES.has(name)) { out += ' '; return; }
    if (COPY_TEMPLATES.has(name)) return;
    if (name === 'קרי ולא כתיב') { walk(params['2']); return; }
    if (name === 'מ:אות-מיוחדת-במילה') { walk(params['2']); return; }
    throw new Error(`Unknown MAM template in Scripture: ${name}`);
  };
  walk(row[2]);
  return out;
}

// Minimal RFC 4180 CSV parser (the MAM-for-Sefaria CSVs are two-column).
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const foldStrip = (s) => s.replace(/<[^>]*>/g, '').replace(/[\u05C8\u05C9]/g, (c) => (c === '\u05C8' ? '\u05B0' : '\u05BC'));
const stripPunct = (s) => s.replace(/<[^>]*>/g, '').replace(/^[\s(\[]+|[\s)\]]+$/g, '');
const lettersOf = (s) => [...s].filter((c) => HEBREW_LETTER.test(c)).join('');

function letterClusters(atom) {
  const out = [];
  for (const ch of atom) {
    if (HEBREW_LETTER.test(ch)) out.push({ letter: ch, marks: '' });
    else if (out.length) out[out.length - 1].marks += ch;
  }
  return out;
}

// Align one chapter's MAM atom stream to the CSV target atom stream
// (sequential, with parenthesized-ketiv skipping and resync), returning
// per-target-verse transfers. `samekhAtoms` parallels `mamAtoms`.
function alignChapter(mamAtoms, samekhAtoms, targets, stats) {
  // targets: [{verse, atomIdxInVerse, atom}]
  const sheva = new Map(), demote = new Map();
  const push = (map, verse, pos) => {
    if (!map.has(verse)) map.set(verse, []);
    map.get(verse).push(pos);
  };
  let i = 0, j = 0;
  const matches = (ma, ta) => foldStrip(ma) === stripPunct(ta) || lettersOf(ma) === lettersOf(ta);
  while (i < mamAtoms.length && j < targets.length) {
    const ma = mamAtoms[i], sa = samekhAtoms[i], tgt = targets[j];
    const taStripped = stripPunct(tgt.atom);
    if (matches(ma, tgt.atom) || lettersOf(ma) === lettersOf(taStripped)) {
      if (lettersOf(ma) === lettersOf(taStripped)) {
        const mc = letterClusters(ma), sc = letterClusters(sa), tc = letterClusters(taStripped);
        mc.forEach((cl, li) => {
          if (!cl.marks.includes('\u05C8')) return;
          stats.shevaCandidate++;
          if (tc[li]?.marks.includes('\u05B0')) {
            push(sheva, tgt.verse, `${tgt.atomIdxInVerse}.${li}`);
            stats.shevaTransferred++;
          } else stats.shevaSkipped++;
        });
        mc.forEach((cl, li) => {
          if (!cl.marks.includes('\u05C7') || !sc[li]?.marks.includes('\u05B8')) return;
          stats.demoteCandidate++;
          if (tc[li]?.marks.includes('\u05C7')) {
            push(demote, tgt.verse, `${tgt.atomIdxInVerse}.${li}`);
            stats.demoteTransferred++;
          } else stats.demoteSkipped++;
        });
      } else stats.letterDiffAtoms++;
      i++; j++;
    } else if (taStripped.startsWith('(') && taStripped.endsWith(')')) {
      stats.parenKetivSkipped++; j++;
    } else if (j + 1 < targets.length && matches(ma, targets[j + 1].atom)) {
      stats.desyncSkipTarget++; j++;
    } else if (i + 1 < mamAtoms.length && matches(mamAtoms[i + 1], tgt.atom)) {
      stats.desyncSkipMam++; i++;
    } else {
      stats.desyncGiveup++; i++; j++;
    }
  }
  stats.mamUnconsumed += mamAtoms.length - i;
  stats.targetUnconsumed += targets.length - j;
  return { sheva, demote };
}

async function main() {
  const args = process.argv.slice(2);
  const opts = { mamDir: process.env.MAM_BASICS_DIR ?? '/tmp/mam-basics', out: 'data/marks-v1', allowMismatch: false };
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '--mam-dir') opts.mamDir = resolve(args[++k]);
    else if (args[k] === '--out') opts.out = resolve(args[++k]);
    else if (args[k] === '--allow-revision-mismatch') opts.allowMismatch = true;
    else if (args[k] === '--help' || args[k] === '-h') {
      console.log('Usage: node tools/build-marks.mjs [--mam-dir <path>] [--out <dir>] [--allow-revision-mismatch]');
      return;
    } else throw new Error(`Unknown argument: ${args[k]}`);
  }

  let revision = 'unknown';
  try {
    revision = execFileSync('git', ['-C', opts.mamDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch { /* handled below */ }
  if (!opts.allowMismatch && revision !== PINNED_MAM_COMMIT) {
    throw new Error(`MAM-basics revision ${revision} does not match pinned ${PINNED_MAM_COMMIT}. Clone it or pass --allow-revision-mismatch.`);
  }

  const { applySds } = await import(pathToFileURL(join(opts.mamDir, 'js/sds.mjs')).href);
  mkdirSync(opts.out, { recursive: true });
  const stats = {
    shevaCandidate: 0, shevaTransferred: 0, shevaSkipped: 0,
    demoteCandidate: 0, demoteTransferred: 0, demoteSkipped: 0,
    letterDiffAtoms: 0, parenKetivSkipped: 0, desyncSkipTarget: 0,
    desyncSkipMam: 0, desyncGiveup: 0, mamUnconsumed: 0, targetUnconsumed: 0,
  };
  let mamCommit = revision;

  for (const book of BOOKS) {
    const parsed = JSON.parse(readFileSync(join(opts.mamDir, 'MAM-parsed/plus', `${book.file}.json`), 'utf8'));
    const sidecar = JSON.parse(readFileSync(join(opts.mamDir, 'Sheva-dagesh-sidecar', `${book.file}.json`), 'utf8'));
    const csvRows = parseCsv(readFileSync(join(opts.mamDir, 'MAM-for-Sefaria/csv', `${book.sefaria}.csv`), 'utf8'));
    const csvVerses = new Map();
    for (const r of csvRows) {
      const m = r[0]?.match(/^(.+) (\d+):(\d+)$/);
      if (m && m[1] === book.sefaria) csvVerses.set(`${+m[2]}:${+m[3]}`, r[1] ?? '');
    }

    const sheva = {}, demote = {};
    const chapters = parsed.book39s[0].chapters;
    const csvChapters = new Set([...csvVerses.keys()].map((k) => +k.split(':')[0]));
    for (const chNum of [...csvChapters].sort((a, b) => a - b)) {
      const mamAtoms = [], samekhAtoms = [], targets = [];
      const mamCh = chapters[String(chNum)] ?? {};
      for (const vNum of Object.keys(mamCh).map(Number).sort((a, b) => a - b)) {
        const row = mamCh[String(vNum)];
        const entries = sidecar.entries
          .filter((e) => e.chapter === chNum && e.verse === vNum)
          .map(({ path, offset, form }) => ({ path, offset, form }));
        const marked = applySds(
          { book: book.sds, chapter: chNum, verse: vNum, row },
          { schema: SIDECAR_SCHEMA, book: book.sds, chapter: chNum, verse: vNum, entries },
        );
        mamAtoms.push(...atomize(extractScripture(marked.row, 'ד')));
        samekhAtoms.push(...atomize(extractScripture(marked.row, 'ס')));
      }
      // Decalogue chapters: MAM verse numbering merges the first commandment
      // (Ex 20 / Deut 5), so alignment is by chapter atom stream, not verse.
      for (const key of [...csvVerses.keys()].filter((k) => +k.split(':')[0] === chNum).sort((a, b) => {
        const [ac, av] = a.split(':').map(Number), [bc, bv] = b.split(':').map(Number);
        return ac - bc || av - bv;
      })) {
        atomize(csvVerses.get(key)).forEach((atom, atomIdxInVerse) => {
          targets.push({ verse: key, atomIdxInVerse, atom });
        });
      }
      const aligned = alignChapter(mamAtoms, samekhAtoms, targets, stats);
      for (const [verse, positions] of aligned.sheva) sheva[verse] = positions.join(',');
      for (const [verse, positions] of aligned.demote) demote[verse] = positions.join(',');
    }

    const outObj = { v: 1, book: book.sefaria, mam: mamCommit, sheva, kamatzDemote: demote };
    const outPath = join(opts.out, `${book.sefaria.toLowerCase()}.json`);
    writeFileSync(outPath, `${JSON.stringify(outObj)}\n`);
    console.log(`${book.sefaria}: sheva verses=${Object.keys(sheva).length} demote verses=${Object.keys(demote).length} -> ${outPath}`);
  }
  console.log('Stats:', JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
