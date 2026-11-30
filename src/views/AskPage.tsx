import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  useAskWorld,
  useEdgeReview,
  useEdges,
  useNodes,
  useSemanticSearch,
  useSuggestEdges,
} from '../lib/hooks.ts';
import { NODE_TYPE_META, type SuggestEdgesResult, type WorldNode } from '../../shared/types.ts';

/**
 * Renders an AI answer's inline `[N]` citation markers as clickable chips
 * resolved against `consideredNodes` (the exact numbered candidate list the
 * model saw) — an index the server already validated, so every chip here
 * points at a real node, never one the model made up.
 */
function AnswerWithCitations({ answer, consideredNodes }: { answer: string; consideredNodes: WorldNode[] }) {
  const navigate = useNavigate();
  const parts = answer.split(/(\[\d+\])/g);
  return (
    <p className="ask-answer__text">
      {parts.map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part);
        const node = m ? consideredNodes[Number(m[1])] : undefined;
        if (!node) return <span key={i}>{part}</span>;
        return (
          <button
            key={i}
            type="button"
            className="citation-chip"
            title={node.title}
            onClick={() => navigate(`/nodes/${node.id}`)}
          >
            {node.title}
          </button>
        );
      })}
    </p>
  );
}

export function AskPage() {
  const navigate = useNavigate();
  const { data: allNodes = [] } = useNodes({ limit: 1000 });
  const nodesById = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const [searchDraft, setSearchDraft] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const { data: searchHits, isFetching: searching } = useSemanticSearch(activeSearch, activeSearch.trim().length > 0);

  const [question, setQuestion] = useState('');
  const askWorld = useAskWorld();

  const { data: allEdges = [] } = useEdges();
  const suggestedEdges = allEdges.filter((e) => e.origin === 'suggested' && !e.confirmed);
  const { acceptEdge, dismissEdge } = useEdgeReview();
  const suggestEdges = useSuggestEdges();
  const [suggestResult, setSuggestResult] = useState<SuggestEdgesResult | null>(null);

  return (
    <div className="ask-page">
      <h2>Ask</h2>

      <section className="panel">
        <h3>Semantic search</h3>
        <form
          className="ask-search-form"
          onSubmit={(e) => { e.preventDefault(); setActiveSearch(searchDraft.trim()); }}
        >
          <input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="search by meaning, not just the words used…"
          />
          <button type="submit" disabled={!searchDraft.trim()}>Search</button>
        </form>
        {activeSearch && (
          searching ? (
            <p className="status">searching…</p>
          ) : (searchHits?.length ?? 0) === 0 ? (
            <p className="panel__empty">Nothing scored high enough to be worth showing.</p>
          ) : (
            <ul className="search-hits">
              {searchHits!.map((hit) => (
                <li key={hit.node.id}>
                  <button type="button" onClick={() => navigate(`/nodes/${hit.node.id}`)}>
                    <span className="badge">{NODE_TYPE_META[hit.node.type].label}</span>
                    <span className="search-hits__title">{hit.node.title}</span>
                    <span className="search-hits__score">{Math.round(hit.score * 100)}%</span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      <section className="panel">
        <h3>Ask the world</h3>
        <form
          className="ask-question-form"
          onSubmit={(e) => { e.preventDefault(); if (question.trim()) askWorld.mutate(question.trim()); }}
        >
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="ask a question about the world — what connects these two characters, what have I written about the flood…"
            rows={2}
          />
          <button type="submit" disabled={!question.trim() || askWorld.isPending}>
            {askWorld.isPending ? 'Thinking…' : 'Ask'}
          </button>
        </form>
        {askWorld.isError && <p className="status status--error">{(askWorld.error as Error).message}</p>}
        {askWorld.data && (
          <div className="ask-answer">
            <AnswerWithCitations answer={askWorld.data.answer} consideredNodes={askWorld.data.consideredNodes} />
            {askWorld.data.citedNodes.length > 0 && (
              <div className="ask-answer__citations">
                <span className="ask-answer__citations-label">sources:</span>
                {askWorld.data.citedNodes.map((n) => (
                  <button key={n.id} type="button" className="citation-chip" onClick={() => navigate(`/nodes/${n.id}`)}>
                    {n.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel__header">
          <h3>Suggested connections</h3>
          <button
            type="button"
            onClick={() => suggestEdges.mutate(undefined, { onSuccess: setSuggestResult })}
            disabled={suggestEdges.isPending}
          >
            {suggestEdges.isPending ? 'Looking…' : 'Find new connections'}
          </button>
        </div>
        {suggestResult && (
          <p className="status status--ok">
            {suggestResult.suggested} new connection{suggestResult.suggested === 1 ? '' : 's'} found
            ({suggestResult.consideredPairs} pairs considered).
          </p>
        )}
        {suggestedEdges.length === 0 ? (
          <p className="panel__empty">
            No pending suggestions. This is purely local — no API key needed — so it's free to run again.
          </p>
        ) : (
          <ul className="suggestion-list">
            {suggestedEdges.map((edge) => {
              const from = nodesById.get(edge.fromNode);
              const to = nodesById.get(edge.toNode);
              if (!from || !to) return null;
              return (
                <li key={edge.id} className="suggestion-row">
                  <Link to={`/nodes/${from.id}`}>{from.title}</Link>
                  <span className="suggestion-row__rel">{edge.rel}</span>
                  <Link to={`/nodes/${to.id}`}>{to.title}</Link>
                  <span className="suggestion-row__score">{Math.round(edge.weight * 100)}%</span>
                  <div className="suggestion-row__actions">
                    <button type="button" onClick={() => acceptEdge.mutate(edge.id)}>Accept</button>
                    <button type="button" className="danger" onClick={() => dismissEdge.mutate(edge.id)}>Dismiss</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
