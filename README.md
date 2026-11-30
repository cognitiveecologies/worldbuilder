# Worldbuilder

A workspace for planning a fictional world. Every note (a character, a place, an
event, a concept, a narrative strand or a loose thought) lives in one store, and the
app shows that store several ways: as freeform canvas boards, a connections graph, a
timeline with eras and nested storytelling layers, a map, and a table. It's for the
kind of planning that otherwise ends up scattered across notebooks, documents and
image boards with no way to see how any of it connects.

It runs locally: an Express server with a SQLite file in `./data`, and a React
client. The sample world in the screenshots (a mountain tramway and the people who keep
it slightly late) is invented and comes from `npm run seed`.

![A canvas board: note cards with typed connections drawn between them](docs/screenshots/board.png)

## Features

- **One note, many views.** The same note can sit on any number of canvas boards, and
  edits show up everywhere at once.
- **Typed connections** (mentions, causes, echoes, part of, located at, precedes,
  contradicts, or your own), drawn on boards and in the graph, with backlinks on each note.
- **Fuzzy dates.** "1847", "spring 1912", "the 1890s", "after the storm" or "late in her
  life" are all valid dates. Each keeps your wording; the ones that resolve to a range
  are placed on the timeline, the rest wait in an "undated" tray.
- **Eras and layers.** Eras are named windows on one main timeline, assigned by overlap
  or set by hand. Layers are nested storytelling depths (a frame story, the story told
  inside it, a document inside that), and the timeline has a lane for each.
- **Map** of places with coordinates; anything located at a place shows up there too,
  with a time scrubber to filter by period.
- **Local semantic search** and suggested connections from on-device embeddings.
- **Ask** a question of your own notes and get an answer that cites them, and
  **Import** a pasted block of notes for an AI model to split into typed items (both need
  an Anthropic API key).
- **Images** by drag and drop, a watched folder (`npm run watch:images`), or optional
  Pinterest sync; attach them to notes as collages.
- **Progress**, optional: track a manuscript's word count from Google Docs and
  export a filtered set of notes as one compiled Google Doc.

| Connections graph | Notes table |
|---|---|
| ![The connections graph: notes as coloured dots by type, linked by their edges; a dashed line is an unconfirmed suggestion](docs/screenshots/graph.png) | ![The notes table with type, date and tag columns and filters](docs/screenshots/notes.png) |

## How it works

- **One store, several projections.** Nodes, edges, boards and placements are separate
  tables (`server/db.ts`), so a board is just a set of positions for existing notes.
  One `NodeFilter` (`src/lib/nodeFilter.ts`) drives the filter bar in every view,
  so "everything touching the Tram Depot" means the same thing on the map as in the graph.
- **Fuzzy dates** (`shared/lib/fuzzyDate.ts`) parse a phrase into a start, an end and a
  precision, and always keep the original label. A phrase with no range ("late in her
  life") is preserved as a label and never silently turned into a guess.
- **Embeddings run on your machine.** `server/lib/embeddings.ts` uses
  [Transformers.js](https://huggingface.co/docs/transformers.js) with
  `Xenova/bge-small-en-v1.5`. The first time a note is saved (or a search runs), the
  model, about 130 MB, downloads once into `data/models/`; after that nothing leaves
  your computer. Every note is re-embedded on save, and `npm run backfill:embeddings`
  embeds notes created another way, such as by the seed. Suggested connections are
  near neighbours by cosine similarity, shown as dashed "ghost" edges until you confirm them.
- **Answers come only from your material.** `server/lib/askWorld.ts` ranks notes by
  semantic similarity, sends the top ones as numbered candidates, and asks for an
  answer with inline citations, saying plainly when the notes don't cover the question.
- **Storage.** SQLite through Node's built-in `node:sqlite` with full-text search;
  `npm run backup` takes a consistent copy (SQLite's own backup, safe while the server
  is running) and keeps the latest 30.

## Run it

Needs Node 24 or newer.

```bash
npm install
cp .env.example .env    # optional; see below
npm run seed            # the invented sample world, into ./data
npm run dev
```

Then open http://localhost:5473 (the API runs on port 5478). `npm start` builds the
client and serves everything from the API port. Delete `./data` to start from an empty world.

The server and the dev client listen on all network interfaces, so you can open the app
from a tablet on the same Wi-Fi. There is no login, so only run it on a network you trust.

| | |
|---|---|
| `npm run backfill:embeddings` | embed notes that don't have an embedding yet (downloads the model the first time) |
| `npm run watch:images` | import anything dropped into `data/inbox/` as an unattached image |
| `npm run backup` | copy `data/world.db` into `data/backups/` |

### Optional integrations

All of these are off until you add your own credentials to `.env`, and the rest of the
app works without them.

- **AI model** (Ask and Import): set `ANTHROPIC_API_KEY`. These two features call the
  Anthropic API directly with that key; they don't use a Claude Code login.
- **Pinterest** (sync your own boards into the image library): register a free app at
  developers.pinterest.com, add `http://localhost:5478/api/pinterest/callback` as its
  redirect URI, and set `PINTEREST_CLIENT_ID` and `PINTEREST_CLIENT_SECRET`.
- **Google** (manuscript word count and export): create a "Web application" OAuth client
  at console.cloud.google.com, add `http://localhost:5478/api/google/callback` as an
  authorized redirect URI, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

OAuth tokens are kept server-side in the local database and never sent to the browser.

## Tests

```bash
npm run typecheck
npm test
```

Vitest covers the database and full-text index, the store, fuzzy dates, eras, the time
scale, row packing, filters, Markdown rendering, map coordinate resolution, the word-count
chart, and reading and building Google Docs.

## License

MIT. See [LICENSE](LICENSE).
