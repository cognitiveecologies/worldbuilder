import { getSetting, setSetting } from '../db.ts';
import * as store from '../store.ts';
import { downloadImage, saveImage } from './imageStorage.ts';
import type { PinterestBoard, PinterestSyncResult } from '../../shared/types.ts';

/**
 * Pinterest API v5 OAuth (authorization-code) + the handful of read
 * endpoints Phase 4 needs (boards, pins, account). Endpoint shapes verified
 * against Pinterest's published OpenAPI spec
 * (github.com/pinterest/api-description) rather than assumed from memory —
 * the token endpoint in particular (Basic-auth'd client credentials, form
 * body grant) is easy to get wrong by pattern-matching a generic OAuth flow.
 *
 * Tokens live server-side only, in the `settings` table via getSetting/
 * setSetting — never sent to the browser. The client only ever sees
 * PinterestStatus (connected: boolean).
 */

const AUTHORIZE_URL = 'https://www.pinterest.com/oauth/';
const TOKEN_URL = 'https://api.pinterest.com/v5/oauth/token';
const API_BASE = 'https://api.pinterest.com/v5';
const SCOPES = 'boards:read,pins:read,user_accounts:read';

const SETTING_ACCESS_TOKEN = 'pinterest_access_token';
const SETTING_REFRESH_TOKEN = 'pinterest_refresh_token';
const SETTING_EXPIRES_AT = 'pinterest_expires_at';
const SETTING_USERNAME = 'pinterest_username';
const SETTING_OAUTH_STATE = 'pinterest_oauth_state';

export function isConfigured(): boolean {
  return Boolean(process.env.PINTEREST_CLIENT_ID && process.env.PINTEREST_CLIENT_SECRET);
}

function credentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.PINTEREST_CLIENT_ID;
  const clientSecret = process.env.PINTEREST_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('PINTEREST_CLIENT_ID / PINTEREST_CLIENT_SECRET are not set — see .env.example.');
  }
  return { clientId, clientSecret };
}

/**
 * The redirect URI Pinterest sends the browser back to — it must be
 * registered on the Pinterest app exactly. Always the *server's* origin,
 * not the Vite dev origin, since only the server holds the client secret
 * needed to exchange the code.
 */
export function redirectUri(): string {
  const port = process.env.API_PORT ?? 5478;
  return `http://localhost:${port}/api/pinterest/callback`;
}

function randomState(): string {
  return Array.from({ length: 16 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
}

export function buildAuthorizeUrl(): string {
  const { clientId } = credentials();
  const state = randomState();
  setSetting(SETTING_OAUTH_STATE, state);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export function verifyState(state: string | undefined): boolean {
  const expected = getSetting(SETTING_OAUTH_STATE);
  return Boolean(expected) && state === expected;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  refresh_token_expires_in: number;
  scope: string;
}

function basicAuthHeader(): string {
  const { clientId, clientSecret } = credentials();
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
}

async function requestToken(body: URLSearchParams): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Pinterest token request failed (${res.status}): ${detail}`);
  }
  return res.json() as Promise<TokenResponse>;
}

function persistToken(token: TokenResponse): void {
  setSetting(SETTING_ACCESS_TOKEN, token.access_token);
  setSetting(SETTING_REFRESH_TOKEN, token.refresh_token);
  // Refresh a little early so a request never races an about-to-expire token.
  const expiresAt = Date.now() + (token.expires_in - 60) * 1000;
  setSetting(SETTING_EXPIRES_AT, String(expiresAt));
}

export async function exchangeCodeForToken(code: string): Promise<void> {
  const token = await requestToken(
    new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() }),
  );
  persistToken(token);
  const account = await fetchAccount(token.access_token);
  setSetting(SETTING_USERNAME, account.username);
}

async function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  const token = await requestToken(
    new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  );
  persistToken(token);
  return token;
}

/** Returns a usable access token, refreshing first if it's expired (or
 * about to be) — or null if Pinterest was never connected. */
export async function getValidAccessToken(): Promise<string | null> {
  const accessToken = getSetting(SETTING_ACCESS_TOKEN);
  const refreshToken = getSetting(SETTING_REFRESH_TOKEN);
  if (!accessToken || !refreshToken) return null;

  const expiresAt = Number(getSetting(SETTING_EXPIRES_AT) ?? 0);
  if (Date.now() < expiresAt) return accessToken;

  const refreshed = await refreshAccessToken(refreshToken);
  return refreshed.access_token;
}

export function disconnect(): void {
  setSetting(SETTING_ACCESS_TOKEN, '');
  setSetting(SETTING_REFRESH_TOKEN, '');
  setSetting(SETTING_EXPIRES_AT, '');
  setSetting(SETTING_USERNAME, '');
}

export function storedUsername(): string | null {
  return getSetting(SETTING_USERNAME) || null;
}

async function api<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Pinterest API request failed (${res.status}) ${path}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

interface AccountResponse {
  username: string;
}

async function fetchAccount(accessToken: string): Promise<AccountResponse> {
  return api<AccountResponse>('/user_account', accessToken);
}

interface ImageDetails {
  width: number;
  height: number;
  url: string;
}

interface RawBoard {
  id: string;
  name: string;
  pin_count: number;
  media?: { image_cover_url?: string | null };
}

interface RawPin {
  id: string;
  media?: {
    media_type: string;
    images?: Record<string, ImageDetails>;
  };
}

interface PageResponse<T> {
  items: T[];
  bookmark: string | null;
}

/** A hard cap on pagination passes — generous for a personal Pinterest
 * account (250/page × 40 = 10,000), and a safety net against ever looping
 * forever on an API that keeps returning a bookmark. */
const MAX_PAGES = 40;

async function paginate<T>(path: string, accessToken: string): Promise<T[]> {
  const all: T[] = [];
  let bookmark: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({ page_size: '250' });
    if (bookmark) qs.set('bookmark', bookmark);
    const res = await api<PageResponse<T>>(`${path}?${qs.toString()}`, accessToken);
    all.push(...res.items);
    bookmark = res.bookmark;
    if (!bookmark) break;
  }
  return all;
}

export async function listBoards(accessToken: string): Promise<PinterestBoard[]> {
  const boards = await paginate<RawBoard>('/boards', accessToken);
  return boards.map((b) => ({
    id: b.id,
    name: b.name,
    pinCount: b.pin_count,
    imageUrl: b.media?.image_cover_url ?? null,
  }));
}

/** Largest available rendition — Pinterest returns several fixed sizes, no
 * "original". */
function bestImageUrl(images: Record<string, ImageDetails> | undefined): string | null {
  if (!images) return null;
  let best: ImageDetails | null = null;
  for (const details of Object.values(images)) {
    if (!best || details.width > best.width) best = details;
  }
  return best?.url ?? null;
}

/**
 * Downloads every pin on a board not already recorded (by pinterest_pin_id
 * — checked *before* downloading, so a re-sync doesn't even fetch bytes for
 * pins it already has). Non-image pins (video) are skipped, same as a pin
 * whose image URL 404s — sync keeps going rather than aborting the batch.
 */
export async function syncBoard(accessToken: string, boardId: string, boardName: string): Promise<PinterestSyncResult> {
  const pins = await paginate<RawPin>(`/boards/${boardId}/pins`, accessToken);
  let added = 0;
  let skipped = 0;

  for (const pin of pins) {
    if (store.getImageByPinterestPinId(pin.id)) { skipped += 1; continue; }
    const imageUrl = pin.media?.media_type === 'image' ? bestImageUrl(pin.media.images) : null;
    if (!imageUrl) { skipped += 1; continue; }

    try {
      const buffer = await downloadImage(imageUrl);
      await saveImage({ buffer, source: 'pinterest', sourceUrl: imageUrl, pinterestPinId: pin.id, boardName });
      added += 1;
    } catch {
      skipped += 1;
    }
  }

  return { boardName, pinCount: pins.length, added, skipped };
}
