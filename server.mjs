import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURATED_SONGS,
  normalizeText,
  verifyCandidate,
  extractFromMusicUrl,
  searchGlobalCatalog,
  fetchVerifiedLyrics,
  tryGeminiChordArrangement,
  buildHarmonicChordChart,
  fetchWithTimeout,
  ts
} from './lib/music-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const CACHE_FILE = path.join(DATA_DIR, 'song-cache.json');
const PORT = Number(process.env.PORT || 3080);

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Load persistent song cache
let songCache = {};
try {
  if (fs.existsSync(CACHE_FILE)) {
    songCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  }
} catch {
  songCache = {};
}

function saveCache() {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(songCache, null, 2), 'utf8');
  } catch { /* ignore disk error */ }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 1024) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

// ─── Resolve Song with Strict Track + Artist Verification ───────────────────
async function handleResolveSong(body) {
  const logs = [];
  const strictMode = body.strictMode !== false;
  let expectedTrack = String(body.track || '').trim();
  let expectedArtist = String(body.artist || '').trim();
  const rawQuery = String(body.query || '').trim();
  const musicUrl = String(body.url || '').trim();
  const geminiApiKey = String(body.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  const preferredModel = String(body.geminiModel || 'gemini-2.5-flash').trim();

  logs.push({ time: ts(), level: 'info', msg: `[START] Initiating global lookup (Strict Verification: ${strictMode ? 'ON' : 'RELAXED'})` });

  // 1. Parse music platform URL if provided
  let urlPlatform = '';
  let urlThumb = '';
  const urlCandidate = musicUrl || (/^https?:\/\//i.test(rawQuery) ? rawQuery : '');
  if (urlCandidate) {
    const extracted = await extractFromMusicUrl(urlCandidate, logs);
    if (extracted) {
      if (!expectedTrack && extracted.track) expectedTrack = extracted.track;
      if (!expectedArtist && extracted.artist) expectedArtist = extracted.artist;
      urlPlatform = extracted.platform;
      urlThumb = extracted.thumbnail || '';
    }
  }

  // Parse "Song - Artist" or "Song by Artist" from single query if separate fields empty
  if (!expectedTrack && !expectedArtist && rawQuery && !urlCandidate) {
    if (rawQuery.includes(' - ')) {
      const [a, b] = rawQuery.split(' - ');
      expectedTrack = a.trim();
      expectedArtist = b.trim();
      logs.push({ time: ts(), level: 'info', msg: `[PARSE] Split query -> Track: "${expectedTrack}" | Artist: "${expectedArtist}"` });
    } else if (/\s+by\s+/i.test(rawQuery)) {
      const parts = rawQuery.split(/\s+by\s+/i);
      expectedTrack = parts[0].trim();
      expectedArtist = parts.slice(1).join(' ').trim();
      logs.push({ time: ts(), level: 'info', msg: `[PARSE] Split query -> Track: "${expectedTrack}" | Artist: "${expectedArtist}"` });
    }
  }

  if (!expectedTrack && !expectedArtist && !rawQuery) {
    return {
      verified: false,
      rejected: true,
      rejectionReason: 'Please enter a Song Title, Artist Name, or paste a Spotify/YouTube/Apple Music link.',
      logs
    };
  }

  // 2. Search Global Catalogs
  const candidates = await searchGlobalCatalog({
    track: expectedTrack,
    artist: expectedArtist,
    rawQuery,
    logs
  });

  // 3. Strict Track + Artist Verification across all candidates
  let bestVerified = null;
  let bestScore = -1;
  let rejectedCount = 0;
  let topRejectedExample = null;

  for (const cand of candidates) {
    if (!cand.trackName) continue;
    const verdict = verifyCandidate({
      expectedTrack,
      expectedArtist,
      rawQuery,
      candidateTrack: cand.trackName,
      candidateArtist: cand.artistName,
      strictMode
    });

    if (verdict.passed) {
      // Slightly prefer curated exact matches if scores tie
      const bonus = cand.curatedSong ? 0.05 : 0;
      const finalScore = verdict.combinedScore + bonus;
      if (finalScore > bestScore) {
        bestScore = finalScore;
        bestVerified = { ...cand, verdict };
      }
    } else {
      rejectedCount++;
      if (!topRejectedExample && cand.sourcePlatform !== 'ChordCraft Verified Library') {
        topRejectedExample = { cand, verdict };
      }
    }
  }

  if (rejectedCount > 0 && topRejectedExample) {
    logs.push({
      time: ts(),
      level: 'warn',
      msg: `[VERIFY] Rejected ${rejectedCount} mismatched candidate(s) (e.g. "${topRejectedExample.cand.trackName}" — ${topRejectedExample.cand.artistName}: ${topRejectedExample.verdict.reason})`
    });
  }

  if (!bestVerified) {
    const targetDesc = expectedTrack && expectedArtist
      ? `"${expectedTrack}" by "${expectedArtist}"`
      : `"${expectedTrack || rawQuery}"`;
    const rejectionReason = `Strict Verification REJECTED all candidates for ${targetDesc}. No exact track + artist match found on global catalogs (prevented wrong-song hallucination).`;
    logs.push({ time: ts(), level: 'error', msg: `[REJECTED] ${rejectionReason}` });
    return {
      verified: false,
      rejected: true,
      rejectionReason,
      expectedTrack: expectedTrack || rawQuery,
      expectedArtist,
      logs
    };
  }

  const matchedTrack = bestVerified.trackName;
  const matchedArtist = bestVerified.artistName;
  logs.push({
    time: ts(),
    level: 'success',
    msg: `[VERIFIED] EXACT MATCH CONFIRMED -> Title: "${matchedTrack}" | Artist: "${matchedArtist}" (${bestVerified.verdict.reason})`
  });

  // 4. Return instantly if it's a curated verified song
  if (bestVerified.curatedSong) {
    logs.push({ time: ts(), level: 'success', msg: `[CACHE] Loaded hand-verified chord sheet for "${matchedTrack}" — ${matchedArtist}` });
    return {
      verified: true,
      rejected: false,
      matchedTrack,
      matchedArtist,
      album: bestVerified.albumName,
      artwork: bestVerified.artwork || urlThumb,
      previewUrl: bestVerified.previewUrl || '',
      sourcePlatform: urlPlatform || bestVerified.sourcePlatform,
      song: {
        ...bestVerified.curatedSong,
        title: matchedTrack,
        artist: matchedArtist,
        engine: 'ChordCraft Verified Library'
      },
      logs
    };
  }

  // 5. Check persistent disk cache for this exact verified Track + Artist
  const cacheKey = `${normalizeText(matchedTrack)}::${normalizeText(matchedArtist)}`;
  if (songCache[cacheKey] && !body.forceRefresh) {
    logs.push({ time: ts(), level: 'success', msg: `[CACHE] Instant load from verified cache (0 API quota used) for "${matchedTrack}" — ${matchedArtist}` });
    return {
      verified: true,
      rejected: false,
      matchedTrack,
      matchedArtist,
      album: bestVerified.albumName,
      artwork: bestVerified.artwork || urlThumb || songCache[cacheKey].artwork || '',
      previewUrl: bestVerified.previewUrl || songCache[cacheKey].previewUrl || '',
      sourcePlatform: urlPlatform || bestVerified.sourcePlatform,
      song: songCache[cacheKey],
      logs
    };
  }

  // 6. Fetch verified multilingual lyrics
  const { lyrics, source: lyricsSource } = await fetchVerifiedLyrics({
    matchedTrack,
    matchedArtist,
    logs
  });

  // 7. Try optional Gemini AI (with full 429 & 404 shield), else Built-in Harmonic Engine
  let arranged = null;
  if (geminiApiKey) {
    arranged = await tryGeminiChordArrangement({
      matchedTrack,
      matchedArtist,
      rawLyrics: lyrics,
      apiKey: geminiApiKey,
      preferredModel,
      logs
    });
  } else {
    logs.push({ time: ts(), level: 'info', msg: `[ENGINE] Using Built-in Zero-Quota Harmonic Chord Engine (works worldwide with zero API limits)` });
  }

  if (!arranged) {
    arranged = buildHarmonicChordChart({
      matchedTrack,
      matchedArtist,
      rawLyrics: lyrics,
      genre: bestVerified.genre || ''
    });
    logs.push({
      time: ts(),
      level: 'success',
      msg: `[CHORDS] Generated ${arranged.sections.length} aligned chord-over-lyric section(s) in ${arranged.key} (${arranged.language})`
    });
  }

  const finalSong = {
    id: `song-${Date.now()}`,
    title: matchedTrack,
    artist: matchedArtist,
    album: bestVerified.albumName || '',
    releaseDate: bestVerified.releaseDate || '',
    artwork: bestVerified.artwork || urlThumb || '',
    previewUrl: bestVerified.previewUrl || '',
    sourcePlatform: urlPlatform || bestVerified.sourcePlatform,
    lyricsSource,
    ...arranged,
    updatedAt: new Date().toISOString()
  };

  songCache[cacheKey] = finalSong;
  saveCache();

  return {
    verified: true,
    rejected: false,
    matchedTrack,
    matchedArtist,
    album: finalSong.album,
    artwork: finalSong.artwork,
    previewUrl: finalSong.previewUrl,
    sourcePlatform: finalSong.sourcePlatform,
    song: finalSong,
    logs
  };
}

// ─── Trending Worldwide Releases (Auto-Syncs with New Songs) ────────────────
const REGION_FEEDS = {
  global: 'https://itunes.apple.com/us/rss/topsongs/limit=12/json',
  in: 'https://itunes.apple.com/in/rss/topsongs/limit=12/json',
  kr: 'https://itunes.apple.com/kr/rss/topsongs/limit=12/json',
  jp: 'https://itunes.apple.com/jp/rss/topsongs/limit=12/json',
  es: 'https://itunes.apple.com/es/rss/topsongs/limit=12/json',
  uk: 'https://itunes.apple.com/gb/rss/topsongs/limit=12/json'
};

async function handleTrending(region = 'global') {
  const feedUrl = REGION_FEEDS[region] || REGION_FEEDS.global;
  try {
    const res = await fetchWithTimeout(feedUrl, {}, 7000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const entries = data.feed?.entry || [];
    return entries.map(e => ({
      title: e['im:name']?.label || '',
      artist: e['im:artist']?.label || '',
      artwork: e['im:image']?.[2]?.label || e['im:image']?.[0]?.label || '',
      genre: e.category?.attributes?.label || '',
      releaseDate: e['im:releaseDate']?.attributes?.label || ''
    })).filter(x => x.title && x.artist);
  } catch {
    return CURATED_SONGS.map(s => ({
      title: s.title,
      artist: s.artist,
      artwork: '',
      genre: s.language,
      releaseDate: ''
    }));
  }
}

// ─── HTTP Server ────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    return res.end();
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        status: 'ok',
        app: 'ChordCraft Studio',
        cachedSongs: Object.keys(songCache).length,
        curatedSongs: CURATED_SONGS.length,
        quotaShield: 'active (429/404 auto-fallback)',
        uptimeSeconds: Math.round(process.uptime())
      });
    }

    if (pathname === '/api/songs/library' && req.method === 'GET') {
      const cached = Object.values(songCache).slice(0, 30);
      return sendJson(res, 200, {
        curated: CURATED_SONGS,
        recent: cached
      });
    }

    if (pathname === '/api/songs/trending' && req.method === 'GET') {
      const region = urlObj.searchParams.get('region') || 'global';
      const items = await handleTrending(region);
      return sendJson(res, 200, { region, items });
    }

    if (pathname === '/api/songs/search' && req.method === 'GET') {
      const q = String(urlObj.searchParams.get('q') || '').trim();
      if (!q) return sendJson(res, 200, { query: '', results: [] });

      const dummyLogs = [];
      const candidates = await searchGlobalCatalog({ track: '', artist: '', rawQuery: q, logs: dummyLogs });
      const nq = normalizeText(q);
      const seen = new Set();
      const results = [];

      for (const c of candidates) {
        if (!c.trackName) continue;
        // For curated songs, only include if they actually match the search query
        if (c.curatedSong) {
          const hay = normalizeText(`${c.trackName} ${c.artistName} ${c.language || ''}`);
          if (!nq.split(' ').some(tok => tok.length >= 2 && hay.includes(tok))) continue;
        }
        const key = `${normalizeText(c.trackName)}::${normalizeText(c.artistName)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          title: c.trackName,
          artist: c.artistName,
          album: c.albumName || '',
          artwork: c.artwork || '',
          genre: c.genre || c.language || '',
          releaseDate: c.releaseDate || '',
          sourcePlatform: c.sourcePlatform || 'Global Catalog',
          previewUrl: c.previewUrl || ''
        });
        if (results.length >= 16) break;
      }

      return sendJson(res, 200, { query: q, results });
    }

    if (pathname === '/api/song/resolve' && req.method === 'POST') {
      const body = await readBody(req);
      const result = await handleResolveSong(body);
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/song/align-custom' && req.method === 'POST') {
      const body = await readBody(req);
      const title = String(body.title || 'Custom Song').trim();
      const artist = String(body.artist || 'Custom Artist').trim();
      const rawLyrics = String(body.lyrics || '').trim();
      const chart = buildHarmonicChordChart({ matchedTrack: title, matchedArtist: artist, rawLyrics });
      return sendJson(res, 200, {
        verified: true,
        matchedTrack: title,
        matchedArtist: artist,
        song: { id: `custom-${Date.now()}`, title, artist, ...chart }
      });
    }

    // Serve static files from public/
    let safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(PUBLIC_DIR, safePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(filePath);
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    };
    if (safePath.endsWith('sw.js')) {
      headers['Service-Worker-Allowed'] = '/';
    }
    res.writeHead(200, headers);
    res.end(content);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ChordCraft Studio listening on http://localhost:${PORT}`);
});

