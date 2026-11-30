// Thin fetch wrapper. Every server call routes through here so error
// handling and JSON parsing live in one place.

import type {
  AskResult,
  Board,
  BoardDetail,
  BulkImportResult,
  CreateBoardInput,
  CreateEdgeInput,
  CreateEraInput,
  CreateImageInput,
  CreateLayerInput,
  CreateNodeInput,
  CreatePlacementInput,
  CreateTagInput,
  Edge,
  Era,
  ExportDocResult,
  ExportOrderBy,
  GoogleStatus,
  Image,
  Layer,
  NodeAppearances,
  NodeBacklink,
  NodeFilter,
  Placement,
  PinterestBoard,
  PinterestStatus,
  PinterestSyncResult,
  SemanticSearchHit,
  SuggestEdgesResult,
  Tag,
  TrackedDocWithCount,
  UpdateBoardInput,
  UpdateEdgeInput,
  UpdateEraInput,
  UpdateLayerInput,
  UpdateNodeInput,
  UpdatePlacementInput,
  UpdateTagInput,
  WordCountSample,
  WorldNode,
} from '../../shared/types.ts';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error((detail as { error?: string }).error ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

const del = (path: string) => request<void>(path, { method: 'DELETE' });

/** Accepts any plain object of query params — NodeFilter and the narrower per-route filters all fit. */
function query(params: object): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const api = {
  health: () => request<{ ok: boolean; hasApiKey: boolean }>('/health'),

  // Nodes
  listNodes: (filter: NodeFilter = {}) => request<WorldNode[]>(`/nodes${query(filter)}`),
  getNode: (id: string) => request<WorldNode>(`/nodes/${id}`),
  nodeAppearances: (id: string) => request<NodeAppearances>(`/nodes/${id}/appearances`),
  nodeBacklinks: (id: string) => request<NodeBacklink[]>(`/nodes/${id}/backlinks`),
  createNode: (input: CreateNodeInput) => post<WorldNode>('/nodes', input),
  updateNode: (id: string, input: UpdateNodeInput) => patch<WorldNode>(`/nodes/${id}`, input),
  deleteNode: (id: string) => del(`/nodes/${id}`),
  attachImage: (nodeId: string, imageId: string, sort?: number) =>
    post<void>(`/nodes/${nodeId}/images`, { imageId, sort }),
  detachImage: (nodeId: string, imageId: string) => del(`/nodes/${nodeId}/images/${imageId}`),
  reorderNodeImages: (nodeId: string, imageIds: string[]) =>
    request<void>(`/nodes/${nodeId}/images/order`, { method: 'PUT', body: JSON.stringify({ imageIds }) }),

  // Edges
  listEdges: (filter: { confirmed?: boolean } = {}) => request<Edge[]>(`/edges${query(filter)}`),
  createEdge: (input: CreateEdgeInput) => post<Edge>('/edges', input),
  updateEdge: (id: string, input: UpdateEdgeInput) => patch<Edge>(`/edges/${id}`, input),
  deleteEdge: (id: string) => del(`/edges/${id}`),

  // Boards
  listBoards: () => request<Board[]>('/boards'),
  boardDetail: (id: string) => request<BoardDetail>(`/boards/${id}`),
  createBoard: (input: CreateBoardInput) => post<Board>('/boards', input),
  updateBoard: (id: string, input: UpdateBoardInput) => patch<Board>(`/boards/${id}`, input),
  deleteBoard: (id: string) => del(`/boards/${id}`),

  // Placements
  createPlacement: (input: CreatePlacementInput) => post<Placement>('/placements', input),
  updatePlacement: (id: string, input: UpdatePlacementInput) => patch<Placement>(`/placements/${id}`, input),
  deletePlacement: (id: string) => del(`/placements/${id}`),

  // Tags
  listTags: () => request<Tag[]>('/tags'),
  createTag: (input: CreateTagInput) => post<Tag>('/tags', input),
  updateTag: (id: string, input: UpdateTagInput) => patch<Tag>(`/tags/${id}`, input),
  deleteTag: (id: string) => del(`/tags/${id}`),

  // Layers
  listLayers: () => request<Layer[]>('/layers'),
  createLayer: (input: CreateLayerInput) => post<Layer>('/layers', input),
  updateLayer: (id: string, input: UpdateLayerInput) => patch<Layer>(`/layers/${id}`, input),
  deleteLayer: (id: string) => del(`/layers/${id}`),

  // Eras
  listEras: () => request<Era[]>('/eras'),
  createEra: (input: CreateEraInput) => post<Era>('/eras', input),
  updateEra: (id: string, input: UpdateEraInput) => patch<Era>(`/eras/${id}`, input),
  deleteEra: (id: string) => del(`/eras/${id}`),

  // Images
  listImages: (filter: { source?: Image['source'] } = {}) => request<Image[]>(`/images${query(filter)}`),
  getImage: (id: string) => request<Image>(`/images/${id}`),
  createImage: (input: CreateImageInput) => post<Image>('/images', input),
  deleteImage: (id: string) => del(`/images/${id}`),
  /** Bypasses the JSON request() wrapper — the browser sets the multipart
   * boundary itself, which a hardcoded 'content-type: application/json'
   * header would stomp on. */
  uploadImage: async (file: File, nodeId?: string): Promise<Image> => {
    const form = new FormData();
    form.append('file', file);
    if (nodeId) form.append('nodeId', nodeId);
    const response = await fetch('/api/images/upload', { method: 'POST', body: form });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error((detail as { error?: string }).error ?? `Upload failed (${response.status})`);
    }
    return response.json() as Promise<Image>;
  },

  // Pinterest
  pinterestStatus: () => request<PinterestStatus>('/pinterest/status'),
  pinterestBoards: () => request<PinterestBoard[]>('/pinterest/boards'),
  pinterestSync: (boardId: string, boardName: string) =>
    post<PinterestSyncResult>(`/pinterest/sync/${boardId}`, { boardName }),
  pinterestDisconnect: () => post<void>('/pinterest/disconnect'),

  // AI search and recombination
  semanticSearch: (q: string, limit?: number) =>
    request<SemanticSearchHit[]>(`/search/semantic${query({ q, limit })}`),
  askWorld: (question: string) => post<AskResult>('/ai/ask', { question }),
  suggestEdges: () => post<SuggestEdgesResult>('/ai/suggest-edges'),
  bulkClassify: (text: string) => post<BulkImportResult>('/ai/bulk-classify', { text }),

  // Google Docs — progress and export
  googleStatus: () => request<GoogleStatus>('/google/status'),
  googleDisconnect: () => post<void>('/google/disconnect'),
  googleDocs: () => request<TrackedDocWithCount[]>('/google/docs'),
  addGoogleDoc: (url: string) => post<{ id: string; title: string; words: number }>('/google/docs', { url }),
  removeGoogleDoc: (id: string) => del(`/google/docs/${id}`),
  refreshGoogleDoc: (id: string) => post<WordCountSample>(`/google/docs/${id}/refresh`),
  wcSamples: (docId?: string) => request<WordCountSample[]>(`/google/wc-samples${query({ docId })}`),
  getWordCountGoal: () => request<{ goal: number | null }>('/google/goal'),
  setWordCountGoal: (goal: number) => request<void>('/google/goal', { method: 'PUT', body: JSON.stringify({ goal }) }),
  exportToGoogleDoc: (title: string, orderBy: ExportOrderBy, filter: NodeFilter) =>
    post<ExportDocResult>('/google/export', { title, orderBy, filter }),
};
