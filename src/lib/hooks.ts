import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import type {
  CreateBoardInput,
  CreateEdgeInput,
  CreateLayerInput,
  CreateNodeInput,
  CreatePlacementInput,
  ExportOrderBy,
  Image,
  NodeFilter,
  UpdateEdgeInput,
  UpdateNodeInput,
  UpdatePlacementInput,
} from '../../shared/types.ts';

export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: () => api.listTags() });
}

export function useLayers() {
  return useQuery({ queryKey: ['layers'], queryFn: () => api.listLayers() });
}

export function useEras() {
  return useQuery({ queryKey: ['eras'], queryFn: () => api.listEras() });
}

export function useImages(filter: { source?: Image['source'] } = {}) {
  return useQuery({ queryKey: ['images', filter], queryFn: () => api.listImages(filter) });
}

/** Unattached upload, for the library's bulk drop zone — same endpoint as a
 * node's own collage upload (useNodeMutations' uploadImage), just without a
 * nodeId, so the image lands in the library only rather than a node's page. */
export function useUploadImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.uploadImage(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['images'] }),
  });
}

export function usePinterestStatus() {
  return useQuery({ queryKey: ['pinterest', 'status'], queryFn: () => api.pinterestStatus() });
}

export function usePinterestBoards(enabled: boolean) {
  return useQuery({ queryKey: ['pinterest', 'boards'], queryFn: () => api.pinterestBoards(), enabled });
}

export function usePinterestSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, boardName }: { boardId: string; boardName: string }) =>
      api.pinterestSync(boardId, boardName),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['images'] }),
  });
}

export function useDeleteImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteImage(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['images'] });
      // A deleted image may have been attached to any number of nodes —
      // broad invalidation rather than tracking which ones.
      qc.invalidateQueries({ queryKey: ['node'] });
      qc.invalidateQueries({ queryKey: ['nodes'] });
    },
  });
}

export function usePinterestDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.pinterestDisconnect(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pinterest'] }),
  });
}

export function useNodes(filter: NodeFilter, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['nodes', filter],
    queryFn: () => api.listNodes(filter),
    enabled: options.enabled,
  });
}

export function useNode(id: string | undefined) {
  return useQuery({
    queryKey: ['node', id],
    queryFn: () => api.getNode(id!),
    enabled: Boolean(id),
  });
}

export function useNodeBacklinks(id: string | undefined) {
  return useQuery({
    queryKey: ['node', id, 'backlinks'],
    queryFn: () => api.nodeBacklinks(id!),
    enabled: Boolean(id),
  });
}

/**
 * The mutations a node page needs, keyed by the ONE node it's editing.
 * Every mutation invalidates that node, its backlinks, and the shared
 * `nodes` list (filters/search results elsewhere may now be stale) — the
 * data set is small enough that broad invalidation is simpler than tracking
 * exactly which cached queries a given edit could affect.
 */
export function useNodeMutations(nodeId: string | undefined) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['node', nodeId] });
    qc.invalidateQueries({ queryKey: ['nodes'] });
    qc.invalidateQueries({ queryKey: ['tags'] });
    qc.invalidateQueries({ queryKey: ['images'] });
  };

  const updateNode = useMutation({
    mutationFn: (input: UpdateNodeInput) => api.updateNode(nodeId!, input),
    onSuccess: invalidate,
  });

  const deleteNode = useMutation({
    mutationFn: () => api.deleteNode(nodeId!),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['nodes'] }),
  });

  const createEdge = useMutation({
    mutationFn: (input: CreateEdgeInput) => api.createEdge(input),
    onSuccess: invalidate,
  });

  const updateEdge = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateEdgeInput }) => api.updateEdge(id, input),
    onSuccess: invalidate,
  });

  const deleteEdge = useMutation({
    mutationFn: (id: string) => api.deleteEdge(id),
    onSuccess: invalidate,
  });

  const uploadImage = useMutation({
    mutationFn: (file: File) => api.uploadImage(file, nodeId),
    onSuccess: invalidate,
  });

  const attachImage = useMutation({
    mutationFn: (imageId: string) => api.attachImage(nodeId!, imageId),
    onSuccess: invalidate,
  });

  const detachImage = useMutation({
    mutationFn: (imageId: string) => api.detachImage(nodeId!, imageId),
    onSuccess: invalidate,
  });

  const reorderImages = useMutation({
    mutationFn: (imageIds: string[]) => api.reorderNodeImages(nodeId!, imageIds),
    onSuccess: invalidate,
  });

  return { updateNode, deleteNode, createEdge, updateEdge, deleteEdge, uploadImage, attachImage, detachImage, reorderImages };
}

/** Creating a node isn't scoped to an existing id — used by capture and the table view's "new" action. */
export function useCreateNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNodeInput) => api.createNode(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['nodes'] });
      qc.invalidateQueries({ queryKey: ['tags'] });
    },
  });
}

export function useCreateLayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLayerInput) => api.createLayer(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['layers'] }),
  });
}

/** Every edge in the world — the graph view's data source (see api.listEdges). */
export function useEdges(filter: { confirmed?: boolean } = {}) {
  return useQuery({ queryKey: ['edges', filter], queryFn: () => api.listEdges(filter) });
}

export function useBoards() {
  return useQuery({ queryKey: ['boards'], queryFn: () => api.listBoards() });
}

export function useCreateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBoardInput) => api.createBoard(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['boards'] }),
  });
}

export function useBoardDetail(boardId: string | undefined) {
  return useQuery({
    queryKey: ['board', boardId],
    queryFn: () => api.boardDetail(boardId!),
    enabled: Boolean(boardId),
  });
}

/**
 * The mutations a board (canvas) view needs, keyed by the ONE board it's
 * showing. Position drags are frequent and already rendered optimistically
 * by the canvas locally (see NodeCard) — movePlacement skips the refetch
 * storm and only reconciles the board on error, mirroring how a fast-moving
 * drag is handled everywhere else in this app family.
 */
export function useBoardMutations(boardId: string | undefined) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['board', boardId] });
    qc.invalidateQueries({ queryKey: ['nodes'] });
    qc.invalidateQueries({ queryKey: ['edges'] });
  };

  const addExistingNode = useMutation({
    mutationFn: (input: Omit<CreatePlacementInput, 'boardId'>) => api.createPlacement({ ...input, boardId: boardId! }),
    onSuccess: invalidate,
  });

  const createAndPlaceNode = useMutation({
    mutationFn: (input: Omit<CreateNodeInput, 'placement'> & { x: number; y: number }) => {
      const { x, y, ...rest } = input;
      return api.createNode({ ...rest, placement: { boardId: boardId!, x, y } });
    },
    onSuccess: invalidate,
  });

  const movePlacement = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePlacementInput }) => api.updatePlacement(id, input),
    // Unlike a live multi-user canvas, this only mutates once per completed
    // drag (on pointerup, not per pointermove) — invalidating on success is
    // one refetch, not a storm. It matters here because NodeCard renders its
    // OWN optimistic position locally during a drag, but EdgeLayer draws
    // from the shared board query — without this, a confirmed drag leaves
    // every edge touching that node pointing at its stale pre-drag spot
    // until some unrelated mutation happens to refetch the board.
    onSuccess: invalidate,
    onError: invalidate,
  });

  const removeFromBoard = useMutation({
    mutationFn: (placementId: string) => api.deletePlacement(placementId),
    onSuccess: invalidate,
  });

  const createEdge = useMutation({
    mutationFn: (input: CreateEdgeInput) => api.createEdge(input),
    onSuccess: invalidate,
  });

  const updateEdge = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateEdgeInput }) => api.updateEdge(id, input),
    onSuccess: invalidate,
  });

  const deleteEdge = useMutation({
    mutationFn: (id: string) => api.deleteEdge(id),
    onSuccess: invalidate,
  });

  const renameBoard = useMutation({
    mutationFn: (name: string) => api.updateBoard(boardId!, { name }),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['boards'] });
    },
  });

  return { addExistingNode, createAndPlaceNode, movePlacement, removeFromBoard, createEdge, updateEdge, deleteEdge, renameBoard };
}

/**
 * Accept/dismiss for a suggested edge, not scoped to any one node's page —
 * the Ask page's suggestions panel reviews ghost edges across the whole
 * world. Reuses the same PATCH/DELETE endpoints a node page's
 * ConnectionsPanel does; no dedicated "confirm" or "reject" route exists
 * because there's nothing a plain confirmed:true update / delete doesn't
 * already cover.
 */
export function useEdgeReview() {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['edges'] });
    qc.invalidateQueries({ queryKey: ['nodes'] });
  };

  const acceptEdge = useMutation({
    mutationFn: (id: string) => api.updateEdge(id, { confirmed: true }),
    onSuccess: invalidate,
  });

  const dismissEdge = useMutation({
    mutationFn: (id: string) => api.deleteEdge(id),
    onSuccess: invalidate,
  });

  return { acceptEdge, dismissEdge };
}

export function useSemanticSearch(query: string, enabled: boolean) {
  return useQuery({
    queryKey: ['search', 'semantic', query],
    queryFn: () => api.semanticSearch(query),
    enabled,
  });
}

export function useAskWorld() {
  return useMutation({ mutationFn: (question: string) => api.askWorld(question) });
}

export function useBulkClassify() {
  return useMutation({ mutationFn: (text: string) => api.bulkClassify(text) });
}

export function useSuggestEdges() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.suggestEdges(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['edges'] }),
  });
}

export function useGoogleStatus() {
  return useQuery({ queryKey: ['google', 'status'], queryFn: () => api.googleStatus() });
}

export function useGoogleDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.googleDisconnect(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['google'] }),
  });
}

export function useGoogleDocs() {
  return useQuery({ queryKey: ['google', 'docs'], queryFn: () => api.googleDocs() });
}

/** Every mutation that changes a tracked doc's set or its counts invalidates
 * both the tracked-doc list and the sample history the chart reads from. */
export function useGoogleDocMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['google', 'docs'] });
    qc.invalidateQueries({ queryKey: ['google', 'wc-samples'] });
  };

  const addDoc = useMutation({
    mutationFn: (url: string) => api.addGoogleDoc(url),
    onSuccess: invalidate,
  });

  const removeDoc = useMutation({
    mutationFn: (id: string) => api.removeGoogleDoc(id),
    onSuccess: invalidate,
  });

  const refreshDoc = useMutation({
    mutationFn: (id: string) => api.refreshGoogleDoc(id),
    onSuccess: invalidate,
  });

  return { addDoc, removeDoc, refreshDoc };
}

export function useWcSamples() {
  return useQuery({ queryKey: ['google', 'wc-samples'], queryFn: () => api.wcSamples() });
}

export function useWordCountGoal() {
  return useQuery({ queryKey: ['google', 'goal'], queryFn: () => api.getWordCountGoal() });
}

export function useSetWordCountGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (goal: number) => api.setWordCountGoal(goal),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['google', 'goal'] }),
  });
}

export function useExportToGoogleDoc() {
  return useMutation({
    mutationFn: ({ title, orderBy, filter }: { title: string; orderBy: ExportOrderBy; filter: NodeFilter }) =>
      api.exportToGoogleDoc(title, orderBy, filter),
  });
}
