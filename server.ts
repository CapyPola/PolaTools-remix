import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

interface ParsedTweetRef {
  screenName: string;
  statusId: string;
}

export interface ResolvedTwitterMediaItem {
  id: string;
  kind: 'gif' | 'video';
  mp4Url: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  proxyUrl: string;
}

export interface ResolvedTweetGifResponse {
  statusId: string;
  authorName: string;
  authorHandle: string;
  text: string;
  items: ResolvedTwitterMediaItem[];
}

function extractTweetRef(rawInput: string): ParsedTweetRef | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  // Support pasting full share text containing a URL
  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  const candidate = urlMatch ? urlMatch[0] : (trimmed.includes('.') ? `https://${trimmed}` : '');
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

  // Match /<handle>/status/<id> or /i/status/<id> or /i/web/status/<id>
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

function makeProxyUrl(mediaUrl: string): string {
  return `/api/twitter-gif/media?url=${encodeURIComponent(mediaUrl)}`;
}

type FetchJsonResult =
  | { ok: true; data: any }
  | { ok: false; reason: 'http' | 'network'; status?: number };

async function fetchJsonWithTimeout(url: string, timeoutMs = 9000): Promise<FetchJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PolaTools-GifStudio/1.0 (+https://capypola.cn)',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return { ok: false, reason: 'http', status: resp.status };
    const data = await resp.json();
    return { ok: true, data };
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

type ResolveOutcome =
  | { kind: 'found'; data: ResolvedTweetGifResponse }
  | { kind: 'empty' }
  | { kind: 'network_error' };

async function resolveFromFxTwitter(ref: ParsedTweetRef): Promise<ResolveOutcome> {
  const apiUrl = `https://api.fxtwitter.com/${encodeURIComponent(ref.screenName)}/status/${encodeURIComponent(ref.statusId)}`;
  const fetched = await fetchJsonWithTimeout(apiUrl);
  if (!fetched.ok) return fetched.reason === 'network' ? { kind: 'network_error' } : { kind: 'empty' };
  const tweet = fetched.data?.tweet;
  if (!tweet) return { kind: 'empty' };

  const rawMediaList: any[] = Array.isArray(tweet.media?.all)
    ? tweet.media.all
    : Array.isArray(tweet.media?.videos)
      ? tweet.media.videos
      : [];

  const items: ResolvedTwitterMediaItem[] = [];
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
      proxyUrl: makeProxyUrl(validMp4),
    });
  });

  if (items.length === 0) return { kind: 'empty' };

  return {
    kind: 'found',
    data: {
      statusId: ref.statusId,
      authorName: String(tweet.author?.name || ''),
      authorHandle: String(tweet.author?.screen_name || ref.screenName),
      text: String(tweet.text || ''),
      items,
    },
  };
}

async function resolveFromVxTwitter(ref: ParsedTweetRef): Promise<ResolveOutcome> {
  const apiUrl = `https://api.vxtwitter.com/${encodeURIComponent(ref.screenName)}/status/${encodeURIComponent(ref.statusId)}`;
  const fetched = await fetchJsonWithTimeout(apiUrl);
  if (!fetched.ok) return fetched.reason === 'network' ? { kind: 'network_error' } : { kind: 'empty' };
  const data = fetched.data;
  if (!data || !Array.isArray(data.media_extended)) return { kind: 'empty' };

  const items: ResolvedTwitterMediaItem[] = [];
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
      proxyUrl: makeProxyUrl(validMp4),
    });
  });

  if (items.length === 0) return { kind: 'empty' };

  return {
    kind: 'found',
    data: {
      statusId: ref.statusId,
      authorName: String(data.user_name || ''),
      authorHandle: String(data.user_screen_name || ref.screenName),
      text: String(data.text || ''),
      items,
    },
  };
}

async function resolveFromSyndication(ref: ParsedTweetRef): Promise<ResolveOutcome> {
  const apiUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(ref.statusId)}&lang=en`;
  const fetched = await fetchJsonWithTimeout(apiUrl);
  if (!fetched.ok) return fetched.reason === 'network' ? { kind: 'network_error' } : { kind: 'empty' };
  const data = fetched.data;
  if (!data || !Array.isArray(data.mediaDetails)) return { kind: 'empty' };

  const items: ResolvedTwitterMediaItem[] = [];
  data.mediaDetails.forEach((m: any, idx: number) => {
    const kind = m?.type === 'animated_gif' ? 'gif' : m?.type === 'video' ? 'video' : null;
    if (!kind) return;
    const variants: any[] = Array.isArray(m?.video_info?.variants) ? m.video_info.variants : [];
    const mp4Variants = variants
      .filter((v) => v?.content_type === 'video/mp4' && typeof v?.url === 'string')
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const validMp4 = validateAllowedMediaUrl(mp4Variants[0]?.url);
    if (!validMp4) return;
    const validThumb = validateAllowedMediaUrl(m?.media_url_https) || undefined;
    items.push({
      id: `${ref.statusId}_syn_${idx}`,
      kind,
      mp4Url: validMp4,
      thumbnailUrl: validThumb,
      width: typeof m?.original_info?.width === 'number' ? m.original_info.width : undefined,
      height: typeof m?.original_info?.height === 'number' ? m.original_info.height : undefined,
      durationMs: typeof m?.video_info?.duration_millis === 'number' ? m.video_info.duration_millis : undefined,
      proxyUrl: makeProxyUrl(validMp4),
    });
  });

  if (items.length === 0) return { kind: 'empty' };

  return {
    kind: 'found',
    data: {
      statusId: ref.statusId,
      authorName: String(data.user?.name || ''),
      authorHandle: String(data.user?.screen_name || ref.screenName),
      text: String(data.text || ''),
      items,
    },
  };
}

function registerApiRoutes(app: express.Express) {
  app.get('/api/twitter-gif/resolve', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const ref = extractTweetRef(rawUrl);
    if (!ref) {
      res.status(400).json({
        error: '请输入有效的 Twitter / X 帖子链接（如 https://x.com/用户名/status/帖子ID）。',
      });
      return;
    }

    const resolvers = [resolveFromFxTwitter, resolveFromVxTwitter, resolveFromSyndication];
    let result: ResolvedTweetGifResponse | null = null;
    let networkFailures = 0;

    for (const resolver of resolvers) {
      const outcome = await resolver(ref);
      if (outcome.kind === 'found') {
        result = outcome.data;
        break;
      }
      if (outcome.kind === 'network_error') {
        networkFailures += 1;
      }
    }

    if (!result) {
      if (networkFailures === resolvers.length) {
        res.status(502).json({
          error: '服务器无法连接 Twitter / X 解析接口（网络超时或受限），如部署在中国大陆地域请切换至海外地域或配置代理。',
        });
        return;
      }
      res.status(404).json({
        error: '未在该帖子中检测到可解析的 GIF 动图或视频，请确认帖子公开且包含动图/视频。',
      });
      return;
    }

    // Prioritize animated GIFs over regular videos
    result.items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'gif' ? -1 : 1));
    res.json(result);
  });

  app.get('/api/twitter-gif/media', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = validateAllowedMediaUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: '无效的媒体源地址' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent': 'PolaTools-GifStudio/1.0 (+https://capypola.cn)',
      };
      if (typeof req.headers.range === 'string' && /^bytes=\d+-\d*$/.test(req.headers.range)) {
        upstreamHeaders.Range = req.headers.range;
      }

      let upstream = await fetch(safeUrl, {
        signal: controller.signal,
        headers: upstreamHeaders,
        redirect: 'manual',
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const redirLocation = upstream.headers.get('location');
        const nextSafeUrl = redirLocation ? validateAllowedMediaUrl(new URL(redirLocation, safeUrl).toString()) : null;
        if (!nextSafeUrl) {
          res.status(502).json({ error: '媒体重定向地址不受信任' });
          return;
        }
        upstream = await fetch(nextSafeUrl, {
          signal: controller.signal,
          headers: upstreamHeaders,
          redirect: 'manual',
        });
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.status(502).json({ error: '无法拉取 Twitter 媒体流' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      if (!contentType.startsWith('video/') && !contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
        res.status(415).json({ error: '媒体类型不受支持' });
        return;
      }

      const contentLengthHeader = upstream.headers.get('content-length');
      const maxBytes = 50 * 1024 * 1024;
      if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
        res.status(413).json({ error: '媒体文件过大（超过 50MB 限制）' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const acceptRanges = upstream.headers.get('accept-ranges');
      const contentRange = upstream.headers.get('content-range');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLengthHeader) res.setHeader('Content-Length', contentLengthHeader);

      const ab = await upstream.arrayBuffer();
      if (ab.byteLength > maxBytes) {
        res.status(413).end();
        return;
      }
      res.send(Buffer.from(ab));
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: '拉取媒体超时或失败，请稍后重试' });
      }
    } finally {
      clearTimeout(timer);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API 接口不存在' });
  });
}

const CYANOTYPE_TARGET_PDFS = new Set([
  'A4-White-Field.pdf',
  'CMYK-A5-5pct.pdf',
  'CMYK-K-A4.pdf',
  'K-A5-1pct.pdf',
  'Stack-K101-A4.pdf',
]);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  registerApiRoutes(app);

  app.get('/assets/cyanotype-targets/:file', (req, res, next) => {
    const file = req.params.file;
    if (!CYANOTYPE_TARGET_PDFS.has(file)) {
      next();
      return;
    }
    const baseDir =
      process.env.NODE_ENV !== 'production'
        ? path.resolve(__dirname, 'public', 'assets', 'cyanotype-targets')
        : path.resolve(__dirname, 'dist', 'assets', 'cyanotype-targets');
    const filePath = path.join(baseDir, file);
    if (!fs.existsSync(filePath)) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(filePath);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PolaTools server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
