const ALLOWED_TWEET_HOSTS = new Set([
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'fxtwitter.com',
  'www.fxtwitter.com',
  'vxtwitter.com',
  'www.vxtwitter.com',
  'fixupx.com',
  'www.fixupx.com',
  'fixvx.com',
  'www.fixvx.com',
]);

const ALLOWED_MEDIA_HOSTS = new Set([
  'video.twimg.com',
  'pbs.twimg.com',
]);

export interface ClientTwitterMediaItem {
  id: string;
  kind: 'gif' | 'video';
  mp4Url: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  proxyUrl: string;
  isDirectSource?: boolean;
}

export interface ClientTwitterResolveData {
  statusId: string;
  authorName: string;
  authorHandle: string;
  text: string;
  items: ClientTwitterMediaItem[];
  resolvedViaBrowser?: boolean;
}

interface ParsedTweetRef {
  screenName: string;
  statusId: string;
}

function extractTweetRef(rawInput: string): ParsedTweetRef | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  const candidate = urlMatch ? urlMatch[0] : trimmed.includes('.') ? `https://${trimmed}` : '';
  if (!candidate) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_TWEET_HOSTS.has(host)) return null;

  const pathMatch = parsed.pathname.match(/^\/(?:([A-Za-z0-9_]{1,30})|i\/web)\/status\/(\d{5,25})(?:\/.*)?$/);
  if (!pathMatch) return null;

  return {
    screenName: pathMatch[1] || 'i',
    statusId: pathMatch[2],
  };
}

function validateAllowedMediaUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || rawUrl.length > 1500) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MEDIA_HOSTS.has(host)) return null;
  return parsed.toString();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 9000): Promise<{ ok: true; data: any } | { ok: false; reason: 'http' | 'network' }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return { ok: false, reason: 'http' };
    const data = await resp.json();
    return { ok: true, data };
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

async function resolveFromFxTwitter(ref: ParsedTweetRef): Promise<ClientTwitterResolveData | 'network_error' | null> {
  const apiUrl = `https://api.fxtwitter.com/${encodeURIComponent(ref.screenName)}/status/${encodeURIComponent(ref.statusId)}`;
  const fetched = await fetchJsonWithTimeout(apiUrl);
  if (!fetched.ok) return fetched.reason === 'network' ? 'network_error' : null;
  const tweet = fetched.data?.tweet;
  if (!tweet) return null;

  const rawMediaList: any[] = Array.isArray(tweet.media?.all)
    ? tweet.media.all
    : Array.isArray(tweet.media?.videos)
      ? tweet.media.videos
      : [];

  const items: ClientTwitterMediaItem[] = [];
  rawMediaList.forEach((m, idx) => {
    const kind = m?.type === 'gif' ? 'gif' : m?.type === 'video' ? 'video' : null;
    if (!kind) return;
    const validMp4 = validateAllowedMediaUrl(m?.url);
    if (!validMp4) return;
    const validThumb = validateAllowedMediaUrl(m?.thumbnail_url) || undefined;
    items.push({
      id: `${ref.statusId}_${idx}`,
      kind,
      mp4Url: validMp4,
      thumbnailUrl: validThumb,
      width: typeof m?.width === 'number' ? m.width : undefined,
      height: typeof m?.height === 'number' ? m.height : undefined,
      durationMs: typeof m?.duration === 'number' ? Math.round(m.duration * 1000) : undefined,
      proxyUrl: validMp4,
      isDirectSource: true,
    });
  });

  if (items.length === 0) return null;
  items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'gif' ? -1 : 1));

  return {
    statusId: ref.statusId,
    authorName: String(tweet.author?.name || ''),
    authorHandle: String(tweet.author?.screen_name || ref.screenName),
    text: String(tweet.text || ''),
    items,
    resolvedViaBrowser: true,
  };
}

async function resolveFromVxTwitter(ref: ParsedTweetRef): Promise<ClientTwitterResolveData | 'network_error' | null> {
  const apiUrl = `https://api.vxtwitter.com/${encodeURIComponent(ref.screenName)}/status/${encodeURIComponent(ref.statusId)}`;
  const fetched = await fetchJsonWithTimeout(apiUrl);
  if (!fetched.ok) return fetched.reason === 'network' ? 'network_error' : null;
  const data = fetched.data;
  if (!data || !Array.isArray(data.media_extended)) return null;

  const items: ClientTwitterMediaItem[] = [];
  data.media_extended.forEach((m: any, idx: number) => {
    const kind = m?.type === 'gif' ? 'gif' : m?.type === 'video' ? 'video' : null;
    if (!kind) return;
    const validMp4 = validateAllowedMediaUrl(m?.url);
    if (!validMp4) return;
    const validThumb = validateAllowedMediaUrl(m?.thumbnail_url) || undefined;
    items.push({
      id: `${ref.statusId}_vx_${idx}`,
      kind,
      mp4Url: validMp4,
      thumbnailUrl: validThumb,
      width: typeof m?.size?.width === 'number' ? m.size.width : undefined,
      height: typeof m?.size?.height === 'number' ? m.size.height : undefined,
      durationMs: typeof m?.duration_millis === 'number' ? m.duration_millis : undefined,
      proxyUrl: validMp4,
      isDirectSource: true,
    });
  });

  if (items.length === 0) return null;
  items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'gif' ? -1 : 1));

  return {
    statusId: ref.statusId,
    authorName: String(data.user_name || ''),
    authorHandle: String(data.user_screen_name || ref.screenName),
    text: String(data.text || ''),
    items,
    resolvedViaBrowser: true,
  };
}

/**
 * Fallback resolver that runs directly in the visitor's browser (using their own VPN/network)
 * when the backend /api/twitter-gif/resolve endpoint is unavailable or blocked.
 */
export async function resolveTweetInBrowser(
  rawInput: string
): Promise<{ ok: true; data: ClientTwitterResolveData } | { ok: false; error: string }> {
  const ref = extractTweetRef(rawInput);
  if (!ref) {
    return {
      ok: false,
      error: '请输入有效的 Twitter / X 帖子链接（如 https://x.com/用户名/status/帖子ID）。',
    };
  }

  let networkFailures = 0;
  for (const resolver of [resolveFromFxTwitter, resolveFromVxTwitter]) {
    const out = await resolver(ref);
    if (out === 'network_error') {
      networkFailures += 1;
    } else if (out) {
      return { ok: true, data: out };
    }
  }

  if (networkFailures === 2) {
    return {
      ok: false,
      error: '浏览器直连 Twitter / X 解析接口失败，请确认当前设备已开启可访问外网的 VPN 或稍后重试。',
    };
  }

  return {
    ok: false,
    error: '未在该帖子中检测到可解析的 GIF 动图或视频，请确认帖子公开且包含动图/视频。',
  };
}
