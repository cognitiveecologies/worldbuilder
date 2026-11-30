import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { WordCountChart } from '../components/WordCountChart.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import {
  useEras,
  useExportToGoogleDoc,
  useGoogleDisconnect,
  useGoogleDocMutations,
  useGoogleDocs,
  useGoogleStatus,
  useLayers,
  useSetWordCountGoal,
  useTags,
  useWcSamples,
  useWordCountGoal,
} from '../lib/hooks.ts';
import type { ExportOrderBy, NodeFilter } from '../../shared/types.ts';

/** Approximate published word counts, for scale — not drawn as chart lines
 * (their scale would flatten a typical in-progress total), just shown as a
 * plain comparison. */
const REFERENCE_WORKS = [
  { title: 'War and Peace', words: 587_287 },
  { title: 'In Search of Lost Time', words: 1_267_069 },
];

export function ProgressPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const googleParam = searchParams.get('google');

  useEffect(() => {
    if (!googleParam) return;
    const t = setTimeout(() => setSearchParams({}, { replace: true }), 5000);
    return () => clearTimeout(t);
  }, [googleParam, setSearchParams]);

  const { data: status } = useGoogleStatus();
  const disconnect = useGoogleDisconnect();
  const { data: docs = [] } = useGoogleDocs();
  const { addDoc, removeDoc, refreshDoc } = useGoogleDocMutations();
  const { data: samples = [] } = useWcSamples();
  const { data: goalData } = useWordCountGoal();
  const setGoal = useSetWordCountGoal();

  const [docUrl, setDocUrl] = useState('');
  const [goalDraft, setGoalDraft] = useState('');

  const totalWords = docs.reduce((sum, d) => sum + (d.words ?? 0), 0);
  const goal = goalData?.goal ?? null;
  const progressPct = goal ? Math.min(100, Math.round((totalWords / goal) * 100)) : null;

  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();
  const [exportFilter, setExportFilter] = useState<NodeFilter>({});
  const [orderBy, setOrderBy] = useState<ExportOrderBy>('timeline');
  const [exportTitle, setExportTitle] = useState('Compiled Notes');
  const exportDoc = useExportToGoogleDoc();

  return (
    <div className="progress-page">
      <h2>Progress</h2>

      {googleParam === 'connected' && <p className="status status--ok">Google connected.</p>}
      {googleParam === 'error' && <p className="status status--error">Google connection failed — try again.</p>}
      {googleParam === 'state_mismatch' && (
        <p className="status status--error">That connection attempt expired — try again.</p>
      )}

      <section className="panel">
        <h3>Google</h3>
        {!status?.configured ? (
          <p className="panel__empty">
            Not set up yet. Create OAuth credentials at{' '}
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
              console.cloud.google.com
            </a>{' '}
            (type "Web application"), add <code>http://localhost:5478/api/google/callback</code> as an authorized
            redirect URI, then add the client ID/secret to <code>.env</code> as <code>GOOGLE_CLIENT_ID</code> /{' '}
            <code>GOOGLE_CLIENT_SECRET</code> and restart the server.
          </p>
        ) : status.connected ? (
          <div className="pinterest-status">
            <span className="status status--ok">Connected as {status.email}</span>
            <button type="button" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
              Disconnect
            </button>
          </div>
        ) : (
          <div className="pinterest-status">
            <p className="panel__empty">Not connected.</p>
            <a className="button-link" href="/api/google/auth">Connect Google</a>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Word count</h3>

        <div className="wc-goal">
          <label>
            Goal
            <input
              type="number"
              min={1}
              placeholder={goal ? String(goal) : 'set a goal…'}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              onBlur={() => {
                const n = Number(goalDraft);
                if (goalDraft.trim() && Number.isFinite(n) && n > 0) setGoal.mutate(n);
                setGoalDraft('');
              }}
            />
          </label>
          <span className="wc-goal__total">
            {totalWords.toLocaleString()} words
            {goal !== null && ` of ${goal.toLocaleString()} (${progressPct}%)`}
          </span>
        </div>

        {goal !== null && (
          <div className="wc-progress-bar">
            <div className="wc-progress-bar__fill" style={{ width: `${progressPct}%` }} />
          </div>
        )}

        <WordCountChart samples={samples} goal={goal} />

        <p className="wc-reference">
          For scale — {REFERENCE_WORKS.map((w) => `${w.title}: ~${w.words.toLocaleString()} words`).join(' · ')}
        </p>
      </section>

      <section className="panel">
        <div className="panel__header">
          <h3>Manuscript docs</h3>
        </div>
        <form
          className="wc-add-doc-form"
          onSubmit={(e) => { e.preventDefault(); if (docUrl.trim()) { addDoc.mutate(docUrl.trim()); setDocUrl(''); } }}
        >
          <input
            value={docUrl}
            onChange={(e) => setDocUrl(e.target.value)}
            placeholder="paste a Google Doc URL…"
            disabled={!status?.connected}
          />
          <button type="submit" disabled={!status?.connected || !docUrl.trim() || addDoc.isPending}>
            {addDoc.isPending ? 'Adding…' : 'Track'}
          </button>
        </form>
        {addDoc.isError && <p className="status status--error">{(addDoc.error as Error).message}</p>}

        {docs.length === 0 ? (
          <p className="panel__empty">Not tracking any docs yet.</p>
        ) : (
          <ul className="wc-doc-list">
            {docs.map((doc) => (
              <li key={doc.id} className="wc-doc-row">
                <a href={`https://docs.google.com/document/d/${doc.id}/edit`} target="_blank" rel="noreferrer">
                  {doc.title}
                </a>
                <span className="wc-doc-row__words">{doc.words !== null ? `${doc.words.toLocaleString()} words` : 'not yet counted'}</span>
                <div className="wc-doc-row__actions">
                  <button type="button" onClick={() => refreshDoc.mutate(doc.id)} disabled={refreshDoc.isPending}>
                    Refresh
                  </button>
                  <button type="button" className="danger" onClick={() => removeDoc.mutate(doc.id)}>
                    Untrack
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h3>Export to a master doc</h3>
        <p className="panel__empty">
          Compiles matching notes into a new Google Doc, one heading per note. Use the filter below to choose
          which notes to include.
        </p>
        <FilterBar filter={exportFilter} onChange={setExportFilter} tags={tags} layers={layers} eras={eras} />
        <div className="wc-export-controls">
          <input
            value={exportTitle}
            onChange={(e) => setExportTitle(e.target.value)}
            placeholder="document title…"
          />
          <select value={orderBy} onChange={(e) => setOrderBy(e.target.value as ExportOrderBy)}>
            <option value="timeline">order by timeline</option>
            <option value="layer">order by layer</option>
            <option value="alphabetical">order alphabetically</option>
          </select>
          <button
            type="button"
            disabled={!status?.connected || !exportTitle.trim() || exportDoc.isPending}
            onClick={() => exportDoc.mutate({ title: exportTitle.trim(), orderBy, filter: exportFilter })}
          >
            {exportDoc.isPending ? 'Exporting…' : 'Export to Google Doc'}
          </button>
        </div>
        {!status?.connected && <p className="panel__empty">Connect Google above to export.</p>}
        {exportDoc.isError && <p className="status status--error">{(exportDoc.error as Error).message}</p>}
        {exportDoc.data && (
          <p className="status status--ok">
            Exported {exportDoc.data.nodeCount} notes — <a href={exportDoc.data.url} target="_blank" rel="noreferrer">open the doc</a>
          </p>
        )}
      </section>
    </div>
  );
}
