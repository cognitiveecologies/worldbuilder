import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { openDb, getSetting, setSetting, now, IMAGES_DIR } from '../server/db.ts';
import * as store from '../server/store.ts';
import { saveImage } from '../server/lib/imageStorage.ts';
import { parseFuzzyDate } from '../shared/lib/fuzzyDate.ts';

/**
 * Populates data/ with a small invented world (a mountain tramway
 * and the people who keep it slightly late) so every view has something to
 * show: three nested storytelling layers, three eras on the one timeline,
 * nodes of all six types, fuzzy dates of every precision, an era derived
 * purely from overlap, an explicit era override, "located at" place
 * references, a web of typed edges (one AI-suggested and unconfirmed), a
 * canvas board, and a few generated images. Everything here is made up.
 *
 * Idempotent: refuses to run twice against the same database, so `npm run
 * seed` is safe to re-run without piling up duplicates. Delete data/world.db
 * (or its `seeded` setting) to start over.
 */

openDb();

if (getSetting('seeded')) {
  console.log(`Already seeded (${getSetting('seeded')}). Delete data/world.db to reseed.`);
  process.exit(0);
}

function date(phrase: string) {
  const fd = parseFuzzyDate(phrase);
  return { tStart: fd.tStart, tEnd: fd.tEnd, tPrecision: fd.tPrecision, tLabel: fd.tLabel };
}

// --- Layers: nested storytelling depth ------------------------------------
const frame = store.createLayer({ name: 'The radio play (outermost)', color: '#9b93b8' });
const line = store.createLayer({ name: 'The mountain line', parentId: frame.id, color: '#c8973f' });
const notebook = store.createLayer({ name: "Inspector's notebook", parentId: line.id, color: '#5fb3c9' });

// --- Eras: named windows on the ONE main timeline --------------------------
store.createEra({ name: 'Horse Tram Days', tStart: 1871, tEnd: 1889, color: '#8a6a34' });
const cableDays = store.createEra({ name: 'Cable Days', tStart: 1890, tEnd: 1931, color: '#b8532f' });
store.createEra({ name: 'Electric Days', tStart: 1931, tEnd: 1966, color: '#5fb3c9' });

// --- Places ------------------------------------------------------------
const upper = store.createNode({
  type: 'place',
  title: 'Cloudstep',
  body: 'The top station: a kiosk, a weather vane and a bench that faces the wrong way on purpose.',
  lat: 46.52,
  lng: 8.14,
});
const depot = store.createNode({
  type: 'place',
  title: 'The Tram Depot',
  body: 'Smells of grease and oranges. The fruit seller has rented the back third since the cable was laid.',
  lat: 46.505,
  lng: 8.12,
});
const viaduct = store.createNode({
  type: 'place',
  title: 'Nine Arch Viaduct',
  body: 'Has ten arches. The plaque has never been corrected.',
  placeId: upper.id,
  lat: 46.514,
  lng: 8.131,
});

// --- Characters ----------------------------------------------------------
const perpetua = store.createNode({
  type: 'character',
  title: 'Perpetua Lindqvist',
  body: 'Ticket inspector. Times every journey with a kitchen timer and writes the result on the back of unsold tickets.',
  layerId: notebook.id,
  placeId: depot.id,
  tags: ['inspector'],
  ...date('summer 1927'),
});
const osbert = store.createNode({
  type: 'character',
  title: 'Osbert Plum',
  body: 'Sells oranges at the depot and weather at the summit. The weather is usually right.',
  layerId: line.id,
  tags: ['fruit-seller'],
  ...date('the 1920s'),
});
const ines = store.createNode({
  type: 'character',
  title: 'Ines Achterberg',
  body: 'Engineer of the cable. Counted the viaduct arches twice and signed the drawing anyway.',
  layerId: line.id,
  ...date('the 1880s'),
});
const announcer = store.createNode({
  type: 'character',
  title: 'The Announcer',
  body: 'Reads the old timetables on the radio at midnight, with the pauses left in.',
  layerId: frame.id,
  ...date('late in the century'),
});

// --- Concepts ------------------------------------------------------------
const minute = store.createNode({
  type: 'concept',
  title: 'The Spare Minute',
  body: '# A timetable habit\n\nEvery tram leaves **sixty seconds late**, so that anyone running for it arrives on time.\n\n- Never printed\n- Always observed',
  layerId: notebook.id,
  placeId: depot.id,
  ...date('after the cable'),
});
const fog = store.createNode({
  type: 'concept',
  title: 'Fog Fares',
  body: 'If the view cannot be seen from the summit, the return journey is free.',
  layerId: line.id,
  ...date('a custom with no start date'),
});

// --- Events ----------------------------------------------------------------
const cable = store.createNode({
  type: 'event',
  title: 'The Cable Is Laid',
  body: 'Two winters and eleven kilometres of rope. The horses are given a field with a view of the line.',
  layerId: line.id,
  ...date('1890'),
});
const stall = store.createNode({
  type: 'event',
  title: 'The Four Hour Stall',
  body: 'The tram stops on the viaduct at noon. The passengers run out of oranges before they run out of songs.',
  placeId: viaduct.id,
  ...date('1927'),
});
const electric = store.createNode({
  type: 'event',
  title: 'First Electric Car',
  body: 'It is silent, so for a month nobody hears it arrive.',
  placeId: depot.id,
  ...date('1931'),
});
const recount = store.createNode({
  type: 'event',
  title: 'The Arch Recount',
  body: 'Schoolchildren count ten. The railway thanks them and files the result.',
  placeId: viaduct.id,
  ...date('May 1949'),
});

// --- Strands: narrative threads with a spine of events --------------------
const timing = store.createNode({
  type: 'strand',
  title: 'Perpetua times the line',
  body: 'She sets out to prove that the trams run late, and finds out why.',
  layerId: notebook.id,
  ...date('throughout Cable Days'),
});
const counting = store.createNode({
  type: 'strand',
  title: 'Counting the arches',
  body: 'Three people count, forty years apart. Only one of them minds the answer.',
  layerId: line.id,
  eraId: cableDays.id, // explicit override: this strand is undated but belongs here regardless
});

// --- Loose thoughts: the brainstorming layer -----------------------------
store.createNode({
  type: 'thought',
  title: 'What does the kitchen timer sound like on the radio?',
  body: 'Try a real one before writing the scene.',
  tags: ['to-decide'],
});
store.createNode({
  type: 'thought',
  title: 'Does Osbert ever ride the tram?',
  body: 'Perhaps only downhill.',
  tags: ['to-decide', 'fruit-seller'],
});
store.createNode({
  type: 'thought',
  title: 'Colours for each era',
  body: 'Straw and brown; then oil green; then enamel blue.',
});

// --- Edges: a small web of typed connections -------------------------------
store.createEdge({ fromNode: perpetua.id, toNode: minute.id, rel: 'mentions' });
store.createEdge({ fromNode: perpetua.id, toNode: timing.id, rel: 'part_of' });
store.createEdge({ fromNode: osbert.id, toNode: fog.id, rel: 'contradicts' });
store.createEdge({ fromNode: ines.id, toNode: cable.id, rel: 'causes' });
store.createEdge({ fromNode: cable.id, toNode: electric.id, rel: 'precedes' });
store.createEdge({ fromNode: minute.id, toNode: depot.id, rel: 'located_at' });
store.createEdge({ fromNode: stall.id, toNode: timing.id, rel: 'part_of' });
store.createEdge({ fromNode: recount.id, toNode: counting.id, rel: 'part_of' });
store.createEdge({ fromNode: announcer.id, toNode: stall.id, rel: 'mentions' });
// An AI-suggested edge, unconfirmed: exercises the ghost-connection path end to end.
store.createEdge({ fromNode: fog.id, toNode: stall.id, rel: 'echoes', origin: 'suggested', confirmed: false });

// --- A canvas board ----------------------------------------------------------
const board = store.createBoard({ name: 'Why is the tram always late?' });
const layout: Array<[string, number, number]> = [
  [minute.id, 80, 80], [depot.id, 420, 60], [perpetua.id, 80, 360], [osbert.id, 760, 300],
  [fog.id, 420, 340], [stall.id, 760, 60], [timing.id, 420, 600],
];
for (const [nodeId, x, y] of layout) store.createPlacement({ boardId: board.id, nodeId, x, y });
const board2 = store.createBoard({ name: 'The line, bottom to top' });
for (const [i, nodeId] of [depot.id, viaduct.id, upper.id, recount.id].entries()) {
  store.createPlacement({ boardId: board2.id, nodeId, x: 80 + i * 320, y: 120 });
}

// --- Images: generated swatches, so the image views aren't empty ------------
mkdirSync(IMAGES_DIR, { recursive: true });
const swatch = (from: string, to: string, horizon: number) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
    <rect width="600" height="400" fill="url(#g)"/>
    <rect y="${horizon}" width="600" height="${400 - horizon}" fill="${to}" opacity="0.55"/>
  </svg>`,
);
const pictures: Array<[string, string, number, string]> = [
  ['#2c3e57', '#9fb7c9', 250, depot.id],
  ['#5b4a3a', '#d9c4a0', 280, viaduct.id],
  ['#1b2433', '#4e6a7f', 210, stall.id],
  ['#7a8a8f', '#e4ddd0', 300, upper.id],
];
for (const [i, [from, to, horizon, nodeId]] of pictures.entries()) {
  const png = await sharp(swatch(from, to, horizon)).png().toBuffer();
  const image = await saveImage({ buffer: png, source: 'upload' });
  store.attachImageToNode(nodeId, image.id, i);
}

setSetting('seeded', now());

console.log(`Seeded: 3 layers, 3 eras, ${store.listNodes().length} nodes, ${store.listEdges().length} edges, 2 boards, ${pictures.length} images.`);
