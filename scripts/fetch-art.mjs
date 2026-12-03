// Downloads the engravings used behind the title, the story cards, each region's arrival and the
// death screen, from Wikimedia Commons, and writes them to public/art with a credits file.
// Every one is a faithful reproduction of a work whose author died before 1900, so it is in the
// public domain everywhere. Needs ImageMagick (`convert`) to crop, grey and shrink them.
//
//   node scripts/fetch-art.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const headers = { 'user-agent': 'asset-fetch/1.0' };

/**
 * name: file written to public/art. file: the title on Commons. crop: ImageMagick geometry, in
 * percent of the original, that removes the paper border and any printed caption.
 */
const ART = [
  {
    name: 'cathedral',
    file: 'Milan Cathedral by S Prout.jpg',
    work: 'Milan Cathedral, interior',
    by: 'Samuel Prout (1783–1852), engraved by William Wallis',
    crop: '84x80+8+4',
  },
  {
    name: 'catacombs',
    file: 'Giovanni Battista Piranesi - Carceri Series, Plate XIV - Google Art Project.jpg',
    work: 'Carceri d’invenzione, plate XIV',
    by: 'Giovanni Battista Piranesi (1720–1778)',
    crop: '92x92+4+4',
  },
  {
    name: 'caves',
    file: 'Gustave Doré - Dante Alighieri - Inferno - Plate 8 (Canto III - Abandon all hope ye who enter here).jpg',
    work: 'Inferno, plate 8: the gate of Hell',
    by: 'Gustave Doré (1832–1883)',
    crop: '90x88+5+6',
  },
  {
    name: 'hell',
    file: 'Dore Lucifer.jpg',
    work: 'Inferno, canto 34: Lucifer',
    by: 'Gustave Doré (1832–1883)',
    crop: '88x84+6+5',
  },
  {
    name: 'death',
    file: 'Gustave Doré - Death on the Pale Horse (1865).jpg',
    work: 'Death on the Pale Horse',
    by: 'Gustave Doré (1832–1883)',
    crop: '94x94+3+3',
  },
];

const out = join(import.meta.dirname, '..', 'public', 'art');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'art-'));
const pageUrl = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`;

for (const art of ART) {
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(art.file)}?width=1400`;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${art.file}: ${response.status}`);
  const raw = join(work, `${art.name}.src`);
  writeFileSync(raw, Buffer.from(await response.arrayBuffer()));
  const [size, offset] = [art.crop.split('+')[0], art.crop.slice(art.crop.indexOf('+'))];
  const [w, h] = execFileSync('identify', ['-format', '%w %h', raw]).toString().split(' ').map(Number);
  const [cw, ch] = size.split('x').map(Number);
  const [ox, oy] = offset.slice(1).split('+').map(Number);
  const geometry = `${Math.round((w * cw) / 100)}x${Math.round((h * ch) / 100)}+${Math.round((w * ox) / 100)}+${Math.round((h * oy) / 100)}`;
  execFileSync('convert', [
    raw, '-crop', geometry, '+repage', '-colorspace', 'Gray', '-resize', '800x800>',
    // Deepen the blacks: these sit behind text, under a dark wash.
    '-level', '8%,96%,0.9', '-strip', '-interlace', 'Plane', '-quality', '62', join(out, `${art.name}.jpg`),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

writeFileSync(
  join(out, 'CREDITS.md'),
  [
    '# Engraving credits',
    '',
    'The pictures in this folder are reproductions of engravings and etchings whose makers died before 1900.',
    'They are in the public domain. Each was taken from Wikimedia Commons, then cropped, converted to grey',
    'and reduced for the game.',
    '',
    '| File | Work | By | Source |',
    '| --- | --- | --- | --- |',
    ...ART.map((art) => `| \`${art.name}.jpg\` | ${art.work} | ${art.by} | [Wikimedia Commons](${pageUrl(art.file)}) |`),
    '',
  ].join('\n'),
);
console.log(`${ART.length} engravings written to public/art/`);
