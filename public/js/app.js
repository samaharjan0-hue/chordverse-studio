import {
  transposeChord,
  simplifyChord,
  getChordMidiNotes,
  midiToFreq,
  freqToNoteInfo,
  synth,
  renderFretboardSVG,
  autoCorrelatePitch,
  TUNING_PRESETS
} from './music-theory.js';

// ─── App State ──────────────────────────────────────────────────────────────
let currentSong = null;
let transposeSteps = 0;
let capoFret = 0;
let simpleChordsMode = false;
let sheetFontSize = 15;
let darkPaper = false;
let autoScrollTimer = null;
let metronomeTimer = null;
let metronomeBeat = 0;

// Mic / Pitch state
let micStream = null;
let micCtx = null;
let micAnalyser = null;
let micRaf = null;
let pitchCoachActive = false;
let vocalMinMidi = Infinity;
let vocalMaxMidi = -Infinity;

// ─── DOM Helpers ────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ─── Tab Navigation ─────────────────────────────────────────────────────────
function switchTab(tabName) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  const target = $(`tab-${tabName}`);
  if (target) target.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openTrainingSub(subName) {
  switchTab('training');
  document.querySelectorAll('.training-sub-btn').forEach(b => {
    b.classList.toggle('btn-amber', b.dataset.sub === subName);
  });
  document.querySelectorAll('.training-sub-panel').forEach(p => {
    p.style.display = p.id === `sub-${subName}` ? 'block' : 'none';
  });
}

document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
$('brandHomeBtn').addEventListener('click', () => switchTab('discover'));

// Discover Hero & Studio Card Shortcuts
$('heroAutoGenBtn').addEventListener('click', () => switchTab('chords'));
$('heroOpenTrainingBtn').addEventListener('click', () => openTrainingSub('vocal'));
$('openAllStudiosBtn').addEventListener('click', () => openTrainingSub('vocal'));

document.querySelectorAll('[data-open-studio]').forEach(card => {
  card.addEventListener('click', () => openTrainingSub(card.dataset.openStudio));
});

$('heroSearchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('heroSearchInput').value.trim();
  if (!q) return;
  switchTab('chords');
  $('globalSongSearchInput').value = q;
  runGlobalSongSearch(q);
});

document.querySelectorAll('[data-hero-lang]').forEach(btn => {
  btn.addEventListener('click', () => {
    switchTab('chords');
    $('trackInput').value = btn.dataset.qt;
    $('artistInput').value = btn.dataset.qa;
    $('urlInput').value = '';
    resolveSong({ track: btn.dataset.qt, artist: btn.dataset.qa });
  });
});

// ─── Global Topbar Metronome ────────────────────────────────────────────────
function toggleGlobalMetronome(bpmInput) {
  const bpm = Math.max(40, Math.min(200, Number(bpmInput) || 96));
  $('topBpmLabel').textContent = `${bpm} BPM`;
  $('topBpmSlider').value = bpm;
  $('metronomeBpm').value = bpm;

  if (metronomeTimer) {
    clearInterval(metronomeTimer);
    metronomeTimer = null;
    $('topMetronomeBtn').textContent = '🔊';
    $('metronomeToggleBtn').textContent = '🥁 Metronome: OFF';
  } else {
    metronomeBeat = 0;
    const ms = Math.round(60000 / bpm);
    synth.playClick(true);
    metronomeTimer = setInterval(() => {
      metronomeBeat = (metronomeBeat + 1) % 4;
      synth.playClick(metronomeBeat === 0);
    }, ms);
    $('topMetronomeBtn').textContent = '⏹';
    $('metronomeToggleBtn').textContent = `🥁 Metronome: ${bpm} BPM`;
  }
}

$('topBpmSlider').addEventListener('input', (e) => {
  const bpm = Number(e.target.value);
  $('topBpmLabel').textContent = `${bpm} BPM`;
  $('metronomeBpm').value = bpm;
  if (metronomeTimer) {
    toggleGlobalMetronome(bpm);
    toggleGlobalMetronome(bpm);
  }
});
$('topMetronomeBtn').addEventListener('click', () => toggleGlobalMetronome($('topBpmSlider').value));
$('metronomeToggleBtn').addEventListener('click', () => toggleGlobalMetronome($('metronomeBpm').value));

// ─── Live Status Log Renderer ───────────────────────────────────────────────
function renderStatusLogs(logs = [], status = 'idle', bannerText = '') {
  const banner = $('verifiedBanner');
  banner.className = `verified-banner ${status}`;
  banner.textContent = bannerText;

  const container = $('statusLogEntries');
  container.innerHTML = logs.map(entry => `
    <div class="log-line">
      <span class="log-time">[${escapeHtml(entry.time || 'NOW')}]</span>
      <span class="log-${escapeHtml(entry.level || 'info')}">${escapeHtml(entry.msg)}</span>
    </div>
  `).join('');
  container.scrollTop = container.scrollHeight;
}

// ─── Exact Picture-1 Tight Chord-Over-Lyric Sheet Renderer ──────────────────
function renderSongSheet(song) {
  if (!song) return;
  currentSong = song;

  $('songTitleDisplay').textContent = song.title || 'Untitled';
  $('songArtistDisplay').textContent = `${song.artist || 'Unknown Artist'}${song.album ? ` · ${song.album}` : ''}`;

  const artWrap = $('songArtworkWrap');
  if (song.artwork) {
    artWrap.innerHTML = `<img src="${escapeHtml(song.artwork)}" alt="" class="song-artwork" />`;
  } else {
    artWrap.textContent = '🎸';
  }

  const badges = [
    song.key ? `Key: ${song.key}` : null,
    capoFret > 0 ? `Capo: Fret ${capoFret}` : (song.capo ? `Suggested Capo: Fret ${song.capo}` : 'Capo: None'),
    simpleChordsMode ? 'Mode: Simple Chords' : null,
    song.bpm ? `${song.bpm} BPM` : null,
    song.strumming ? `Strum: ${song.strumming}` : null,
    song.language ? `Lang: ${song.language}` : null,
    song.sourcePlatform ? `Source: ${song.sourcePlatform}` : null
  ].filter(Boolean);
  $('songMetaBadges').innerHTML = badges.map(b => `<span class="meta-badge">${escapeHtml(b)}</span>`).join('');
  $('engineBadge').textContent = `Engine: ${song.engine || 'ChordCraft Harmonic Engine'}`;

  const audioWrap = $('audioPreviewWrap');
  const audioEl = $('songPreviewAudio');
  if (song.previewUrl) {
    audioEl.src = song.previewUrl;
    audioWrap.style.display = 'block';
  } else {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioWrap.style.display = 'none';
  }

  const paper = $('chordPaper');
  paper.style.fontSize = `${sheetFontSize}px`;
  paper.classList.toggle('dark-paper', darkPaper);

  const effectiveShift = transposeSteps - capoFret;
  const formatChord = (raw) => {
    const shifted = transposeChord(raw, effectiveShift);
    return simpleChordsMode ? simplifyChord(shifted) : shifted;
  };

  const html = (song.sections || []).map(sec => {
    const linesHtml = (sec.lines || []).map(line => {
      const chords = (line.chords || []).map(c => ({
        chord: formatChord(c.chord),
        pos: Number(c.pos || 0)
      }));

      if (line.chordsOnly || !line.lyric) {
        const pills = chords.map(c => `<span class="chord-pill" data-chord="${escapeHtml(c.chord)}">${escapeHtml(c.chord)}</span>`).join('');
        return `<div class="chord-inline-row">${pills}</div>`;
      }

      const pills = chords.map(c =>
        `<span class="chord-pill" style="left:${c.pos}ch;" data-chord="${escapeHtml(c.chord)}">${escapeHtml(c.chord)}</span>`
      ).join('');

      return `<div class="lyric-block"><div class="chord-row">${pills}</div><div class="lyric-row">${escapeHtml(line.lyric)}</div></div>`;
    }).join('');

    return `<div class="sheet-section"><div class="sheet-section-title">[${escapeHtml(sec.name)}]</div>${linesHtml}</div>`;
  }).join('');

  paper.innerHTML = html;

  paper.querySelectorAll('.chord-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      openChordModal(pill.dataset.chord, $('sheetInstrumentSelect').value);
    });
  });
}

// ─── Song Resolution API Call ───────────────────────────────────────────────
async function resolveSong({ track = '', artist = '', url = '', query = '' }) {
  const btn = $('resolveBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Verifying...';

  renderStatusLogs([
    { time: new Date().toTimeString().slice(0, 8), level: 'info', msg: `[LOOKUP] Querying global catalogs & running Strict Track + Artist Verification...` }
  ], 'idle', 'Verifying Track & Artist...');

  try {
    const geminiApiKey = localStorage.getItem('cc_gemini_key') || '';
    const geminiModel = localStorage.getItem('cc_gemini_model') || 'gemini-2.5-flash';
    const strictMode = $('strictToggle').checked;

    const res = await fetch('/api/song/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track, artist, url, query, strictMode, geminiApiKey, geminiModel })
    });
    const data = await res.json();

    if (data.verified && data.song) {
      transposeSteps = 0;
      capoFret = 0;
      $('transposeVal').textContent = '0 st';
      $('capoVal').textContent = 'Capo 0';
      renderStatusLogs(
        data.logs || [],
        'ok',
        `✓ VERIFIED: "${data.matchedTrack}" — ${data.matchedArtist}`
      );
      renderSongSheet(data.song);
    } else {
      renderStatusLogs(
        data.logs || [{ time: 'ERR', level: 'error', msg: data.rejectionReason || 'Verification rejected.' }],
        'rejected',
        `✕ REJECTED: Mismatched Song Blocked`
      );
    }
  } catch (err) {
    renderStatusLogs([
      { time: 'ERR', level: 'error', msg: `[NETWORK] Could not reach server: ${err.message}` }
    ], 'rejected', 'Connection Error');
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ Generate Chords';
  }
}

// ─── Global Song Search Bar & Results Display ───────────────────────────────
let searchDebounceTimer = null;

async function runGlobalSongSearch(query) {
  const q = String(query || '').trim();
  const wrap = $('searchResultsWrap');
  const grid = $('searchResultsGrid');
  const heading = $('searchResultsHeading');
  const clearBtn = $('clearSongSearchBtn');

  if (!q) {
    wrap.style.display = 'none';
    clearBtn.style.display = 'none';
    return;
  }

  clearBtn.style.display = 'inline-flex';
  wrap.style.display = 'block';
  heading.textContent = `Searching worldwide for "${q}"...`;
  grid.innerHTML = '<div style="color:var(--muted);font-size:13px;">Fetching songs from Apple Music, Deezer & Verified Library...</div>';

  try {
    const res = await fetch(`/api/songs/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    const results = data.results || [];

    if (!results.length) {
      heading.textContent = `No songs found for "${q}"`;
      grid.innerHTML = '<div style="color:var(--muted);font-size:13px;">Try another spelling, artist name, or paste a Spotify/YouTube link below.</div>';
      return;
    }

    heading.textContent = `Found ${results.length} song(s) for "${q}"`;
    grid.innerHTML = results.map(item => `
      <div class="search-result-card" data-title="${escapeHtml(item.title)}" data-artist="${escapeHtml(item.artist)}">
        ${item.artwork
          ? `<img src="${escapeHtml(item.artwork)}" alt="" loading="lazy" />`
          : `<div class="search-result-art-fallback">🎵</div>`}
        <div class="search-result-meta">
          <div class="search-result-title">${escapeHtml(item.title)}</div>
          <div class="search-result-artist">${escapeHtml(item.artist)}</div>
          <div class="search-result-sub">${escapeHtml(item.album || item.genre || '')}${item.sourcePlatform ? ` · ${escapeHtml(item.sourcePlatform)}` : ''}</div>
        </div>
      </div>
    `).join('');

    grid.querySelectorAll('.search-result-card').forEach(card => {
      card.addEventListener('click', () => {
        const title = card.dataset.title;
        const artist = card.dataset.artist;
        $('trackInput').value = title;
        $('artistInput').value = artist;
        $('urlInput').value = '';
        resolveSong({ track: title, artist });
        $('songSheetCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  } catch (err) {
    heading.textContent = 'Search error';
    grid.innerHTML = `<div style="color:#f87171;font-size:13px;">Could not search right now (${escapeHtml(err.message)}).</div>`;
  }
}

$('globalQuickSearchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(searchDebounceTimer);
  runGlobalSongSearch($('globalSongSearchInput').value);
});

$('globalSongSearchInput').addEventListener('input', (e) => {
  clearTimeout(searchDebounceTimer);
  const val = e.target.value.trim();
  if (!val) {
    $('searchResultsWrap').style.display = 'none';
    $('clearSongSearchBtn').style.display = 'none';
    return;
  }
  if (val.length >= 2) {
    searchDebounceTimer = setTimeout(() => runGlobalSongSearch(val), 380);
  }
});

$('clearSongSearchBtn').addEventListener('click', () => {
  $('globalSongSearchInput').value = '';
  $('searchResultsWrap').style.display = 'none';
  $('clearSongSearchBtn').style.display = 'none';
});

$('songSearchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  resolveSong({
    track: $('trackInput').value.trim(),
    artist: $('artistInput').value.trim(),
    url: $('urlInput').value.trim()
  });
});

document.querySelectorAll('[data-quick-track]').forEach(btn => {
  btn.addEventListener('click', () => {
    $('trackInput').value = btn.dataset.quickTrack;
    $('artistInput').value = btn.dataset.quickArtist;
    $('urlInput').value = '';
    resolveSong({ track: btn.dataset.quickTrack, artist: btn.dataset.quickArtist });
  });
});

// Sheet Controls
$('practiceSingingThisSongBtn').addEventListener('click', () => {
  $('vocalSongSelect').value = 'current';
  loadVocalCoachSong('current');
  openTrainingSub('vocal');
});
$('transposeUpBtn').addEventListener('click', () => {
  transposeSteps = Math.min(11, transposeSteps + 1);
  $('transposeVal').textContent = `${transposeSteps > 0 ? '+' : ''}${transposeSteps} st`;
  renderSongSheet(currentSong);
});
$('transposeDownBtn').addEventListener('click', () => {
  transposeSteps = Math.max(-11, transposeSteps - 1);
  $('transposeVal').textContent = `${transposeSteps > 0 ? '+' : ''}${transposeSteps} st`;
  renderSongSheet(currentSong);
});
$('capoUpBtn').addEventListener('click', () => {
  capoFret = Math.min(11, capoFret + 1);
  $('capoVal').textContent = `Capo ${capoFret}`;
  renderSongSheet(currentSong);
});
$('capoDownBtn').addEventListener('click', () => {
  capoFret = Math.max(0, capoFret - 1);
  $('capoVal').textContent = `Capo ${capoFret}`;
  renderSongSheet(currentSong);
});
$('simplifyChordsBtn').addEventListener('click', () => {
  simpleChordsMode = !simpleChordsMode;
  const btn = $('simplifyChordsBtn');
  btn.textContent = simpleChordsMode ? '✨ Simple Chords: ON' : '✨ Simple Chords: OFF';
  btn.classList.toggle('btn-amber', simpleChordsMode);
  renderSongSheet(currentSong);
});
$('fontUpBtn').addEventListener('click', () => {
  sheetFontSize = Math.min(22, sheetFontSize + 1);
  $('chordPaper').style.fontSize = `${sheetFontSize}px`;
});
$('fontDownBtn').addEventListener('click', () => {
  sheetFontSize = Math.max(11, sheetFontSize - 1);
  $('chordPaper').style.fontSize = `${sheetFontSize}px`;
});
$('togglePaperThemeBtn').addEventListener('click', () => {
  darkPaper = !darkPaper;
  $('chordPaper').classList.toggle('dark-paper', darkPaper);
});
let autoScrollRaf = null;
let autoScrollLastTs = 0;
let autoScrollRemainder = 0;

function stopAutoScroll() {
  if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
  autoScrollRaf = null;
  autoScrollLastTs = 0;
  autoScrollRemainder = 0;
  $('autoScrollBtn').textContent = '▶ Scroll';
  $('autoScrollBtn').classList.remove('btn-amber');
}

function startAutoScroll() {
  if (autoScrollRaf) return;
  $('autoScrollBtn').textContent = '⏸ Scrolling';
  $('autoScrollBtn').classList.add('btn-amber');
  autoScrollLastTs = performance.now();
  autoScrollRemainder = 0;

  function step(now) {
    const dt = Math.min(0.1, (now - autoScrollLastTs) / 1000);
    autoScrollLastTs = now;
    const speedLevel = Number($('scrollSpeedSlider')?.value || 3); // 1..10
    const pxPerSec = speedLevel * 12; // 12 px/s (very slow) to 120 px/s (fast)
    autoScrollRemainder += pxPerSec * dt;
    const dy = Math.floor(autoScrollRemainder);
    if (dy >= 1) {
      window.scrollBy(0, dy);
      autoScrollRemainder -= dy;
    }
    // Auto-stop gracefully at bottom of page
    if ((window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 2)) {
      stopAutoScroll();
      return;
    }
    autoScrollRaf = requestAnimationFrame(step);
  }
  autoScrollRaf = requestAnimationFrame(step);
}

$('autoScrollBtn').addEventListener('click', () => {
  if (autoScrollRaf) {
    stopAutoScroll();
  } else {
    startAutoScroll();
  }
});

$('scrollSpeedSlider').addEventListener('input', (e) => {
  $('scrollSpeedVal').textContent = e.target.value;
});

// ─── Trending Worldwide Releases ────────────────────────────────────────────
async function loadTrending(region = 'global') {
  const grid = $('trendingGrid');
  grid.innerHTML = '<div style="color:var(--muted);font-size:13px;">Fetching live worldwide releases...</div>';
  try {
    const res = await fetch(`/api/songs/trending?region=${encodeURIComponent(region)}`);
    const data = await res.json();
    grid.innerHTML = (data.items || []).map(item => `
      <div class="trend-item" data-t="${escapeHtml(item.title)}" data-a="${escapeHtml(item.artist)}">
        ${item.artwork ? `<img src="${escapeHtml(item.artwork)}" alt="" loading="lazy"/>` : '<div style="width:42px;height:42px;border-radius:7px;background:#1e293b;display:grid;place-items:center;">🎵</div>'}
        <div style="min-width:0;">
          <div class="trend-title">${escapeHtml(item.title)}</div>
          <div class="trend-artist">${escapeHtml(item.artist)}</div>
        </div>
      </div>
    `).join('');

    grid.querySelectorAll('.trend-item').forEach(card => {
      card.addEventListener('click', () => {
        switchTab('chords');
        $('trackInput').value = card.dataset.t;
        $('artistInput').value = card.dataset.a;
        $('urlInput').value = '';
        resolveSong({ track: card.dataset.t, artist: card.dataset.a });
      });
    });
  } catch {
    grid.innerHTML = '<div style="color:var(--muted);font-size:13px;">Could not load trending feed right now.</div>';
  }
}

document.querySelectorAll('.region-btn').forEach(btn => {
  btn.addEventListener('click', () => loadTrending(btn.dataset.region));
});

// ─── BEGINNER SING-ALONG PITCH MATCHING COACH ───────────────────────────────
const COACH_SONGS = {
  hijo: [
    { lyric: 'Hijo aaja timro mero kurakani hudai', targetMidi: 64, chord: 'Em7' },
    { lyric: 'Voli parsi maaya priti basne ho ki katai', targetMidi: 60, chord: 'Cadd9' },
    { lyric: 'Aile lai ta rakhirahechu samhalera mutu', targetMidi: 67, chord: 'G' },
    { lyric: 'Tara voli katai tmle chori lane ho ki ?', targetMidi: 62, chord: 'D' }
  ],
  perfect: [
    { lyric: 'I found a love for me', targetMidi: 67, chord: 'G' },
    { lyric: 'Darling just dive right in and follow my lead', targetMidi: 64, chord: 'Em7' },
    { lyric: 'Well I found a girl beautiful and sweet', targetMidi: 60, chord: 'Cadd9' },
    { lyric: 'I never knew you were the someone waiting for me', targetMidi: 62, chord: 'D' }
  ],
  tumhiho: [
    { lyric: 'Hum tere bin ab reh nahi sakte', targetMidi: 64, chord: 'Em' },
    { lyric: 'Tere bina kya wajood mera', targetMidi: 62, chord: 'D' },
    { lyric: 'Kyunki tum hi ho, ab tum hi ho', targetMidi: 64, chord: 'Em' },
    { lyric: 'Zindagi ab tum hi ho', targetMidi: 67, chord: 'G' }
  ],
  happy: [
    { lyric: 'Do (C) — Hold a steady gentle breath', targetMidi: 60, chord: 'C' },
    { lyric: 'Re (D) — Lift your voice smoothly one step', targetMidi: 62, chord: 'Dm' },
    { lyric: 'Mi (E) — Keep your throat relaxed and open', targetMidi: 64, chord: 'Em' },
    { lyric: 'So (G) — Bright, clear tone in the green zone', targetMidi: 67, chord: 'G' }
  ]
};

let coachPhrases = COACH_SONGS.hijo.map(p => ({ ...p, matched: false }));
let coachIdx = 0;
let coachHoldFrames = 0;
let coachStreak = 0;

function loadVocalCoachSong(key) {
  if (key === 'current' && currentSong?.sections?.length) {
    const extracted = [];
    for (const sec of currentSong.sections) {
      for (const line of sec.lines || []) {
        if (line.lyric && line.lyric.trim()) {
          const firstChord = line.chords?.[0]?.chord || 'G';
          const midi = (getChordMidiNotes(firstChord, 60)[0]) || 64;
          extracted.push({ lyric: line.lyric.trim(), targetMidi: midi, chord: firstChord, matched: false });
        }
        if (extracted.length >= 8) break;
      }
      if (extracted.length >= 8) break;
    }
    coachPhrases = extracted.length ? extracted : COACH_SONGS.hijo.map(p => ({ ...p, matched: false }));
  } else {
    const src = COACH_SONGS[key] || COACH_SONGS.hijo;
    coachPhrases = src.map(p => ({ ...p, matched: false }));
  }
  coachIdx = 0;
  coachHoldFrames = 0;
  renderVocalCoachUI();
}

function renderVocalCoachUI() {
  const active = coachPhrases[coachIdx] || coachPhrases[0];
  const targetFreq = midiToFreq(active.targetMidi);
  const targetInfo = freqToNoteInfo(targetFreq);

  $('coachTargetNote').textContent = `${targetInfo.full} (${targetFreq.toFixed(0)} Hz)`;
  $('coachActiveLyric').textContent = `"${active.lyric}"`;

  const matchedCount = coachPhrases.filter(p => p.matched).length;
  const pct = Math.round((matchedCount / coachPhrases.length) * 100);
  $('vocalScoreBadge').textContent = `Match Score: ${pct}% · Streak: ${coachStreak}`;

  const list = $('singPhraseList');
  list.innerHTML = coachPhrases.map((p, i) => {
    const info = freqToNoteInfo(midiToFreq(p.targetMidi));
    return `
      <div class="sing-phrase-item ${i === coachIdx ? 'active' : ''} ${p.matched ? 'matched' : ''}" data-pidx="${i}">
        <div style="font-size:13px;font-weight:600;">${p.matched ? '✅ ' : `${i + 1}. `}${escapeHtml(p.lyric)}</div>
        <span class="target-note-badge">${info.full} (${escapeHtml(p.chord)})</span>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.sing-phrase-item').forEach(el => {
    el.addEventListener('click', () => {
      coachIdx = Number(el.dataset.pidx);
      coachHoldFrames = 0;
      renderVocalCoachUI();
      playCoachTargetNote();
    });
  });
}

function playCoachTargetNote() {
  const active = coachPhrases[coachIdx];
  if (!active) return;
  const freq = midiToFreq(active.targetMidi);
  synth.playChord(active.chord, 'piano');
  synth.playTone(freq, { instrument: 'piano', duration: 1.8, delay: 0.12, gainPeak: 0.3 });
}

function updatePitchCoachFrame(userFreq) {
  const active = coachPhrases[coachIdx];
  if (!active) return;

  const userInfo = freqToNoteInfo(userFreq);
  if (!userInfo) return;

  $('coachUserNote').textContent = `${userInfo.full} (${userFreq.toFixed(0)} Hz)`;

  // Beginner-friendly octave-tolerant pitch distance (in semitones, -6..+6)
  let diffSemitones = ((userInfo.midi - active.targetMidi) + (userInfo.cents / 100));
  while (diffSemitones > 6) diffSemitones -= 12;
  while (diffSemitones < -6) diffSemitones += 12;
  const diffCents = Math.round(diffSemitones * 100);

  // Move visual ball on Pitch Highway (50% = dead center target, 10% = sharp top, 90% = flat bottom)
  const ball = $('pitchVoiceBall');
  const clampedTop = Math.max(10, Math.min(90, 50 - diffSemitones * 14));
  ball.style.top = `${clampedTop}%`;

  const cue = $('coachGuidanceText');
  const targetInfo = freqToNoteInfo(midiToFreq(active.targetMidi));

  if (Math.abs(diffCents) <= 30) {
    ball.classList.add('locked');
    ball.textContent = '✓';
    cue.className = 'pitch-cue-box good';
    coachHoldFrames++;
    cue.textContent = `✨ GREAT PITCH! Holding ${targetInfo.name} steady (${Math.min(100, Math.round((coachHoldFrames / 18) * 100))}%)`;

    if (coachHoldFrames >= 18 && !active.matched) {
      active.matched = true;
      coachStreak++;
      cue.textContent = `🎉 LINE MATCHED! Tap "Next Line →" or keep singing!`;
      renderVocalCoachUI();
    }
  } else {
    ball.classList.remove('locked');
    ball.textContent = diffCents < 0 ? '⬆' : '⬇';
    cue.className = 'pitch-cue-box';
    coachHoldFrames = Math.max(0, coachHoldFrames - 1);
    if (diffCents < 0) {
      cue.textContent = `⬆ Sing a little HIGHER — aim for ${targetInfo.name} (${diffCents}¢ flat)`;
    } else {
      cue.textContent = `⬇ Relax & sing slightly LOWER — aim for ${targetInfo.name} (+${diffCents}¢ sharp)`;
    }
  }
}

$('vocalSongSelect').addEventListener('change', (e) => loadVocalCoachSong(e.target.value));
$('playTargetNoteBtn').addEventListener('click', playCoachTargetNote);
$('prevPhraseBtn').addEventListener('click', () => {
  coachIdx = (coachIdx - 1 + coachPhrases.length) % coachPhrases.length;
  coachHoldFrames = 0;
  renderVocalCoachUI();
});
$('nextPhraseBtn').addEventListener('click', () => {
  coachIdx = (coachIdx + 1) % coachPhrases.length;
  coachHoldFrames = 0;
  renderVocalCoachUI();
});

// ─── Chord Diagram Popup Modal ──────────────────────────────────────────────
let modalChord = 'Em7';
let modalInstrument = 'acoustic';

function openChordModal(chordName, instrument = 'acoustic') {
  modalChord = chordName;
  modalInstrument = instrument;
  $('chordModalTitle').textContent = `${chordName} — ${instrument.toUpperCase()}`;
  const wrap = $('chordModalDiagram');

  if (instrument === 'piano') {
    const notes = getChordMidiNotes(chordName, 48).map(m => freqToNoteInfo(midiToFreq(m))?.full || '').join(' - ');
    wrap.innerHTML = `<div style="color:#111827;padding:12px 18px;font-family:var(--mono);font-weight:700;">Piano Notes:<br/><span style="font-size:20px;color:#d97706;">${notes}</span></div>`;
  } else {
    wrap.innerHTML = renderFretboardSVG(chordName, instrument === 'ukulele' ? 'ukulele' : 'guitar');
  }

  $('chordModal').classList.add('open');
  synth.playChord(chordName, instrument);
}

$('strumModalChordBtn').addEventListener('click', () => synth.playChord(modalChord, modalInstrument));
$('closeChordModalBtn').addEventListener('click', () => $('chordModal').classList.remove('open'));
$('chordModal').addEventListener('click', (e) => { if (e.target === $('chordModal')) $('chordModal').classList.remove('open'); });

// ─── Settings & Gemini 429 Shield Modal ─────────────────────────────────────
$('openSettingsBtn').addEventListener('click', () => {
  $('geminiKeyInput').value = localStorage.getItem('cc_gemini_key') || '';
  $('geminiModelSelect').value = localStorage.getItem('cc_gemini_model') || 'gemini-2.5-flash';
  $('settingsModal').classList.add('open');
});
$('closeSettingsBtn').addEventListener('click', () => $('settingsModal').classList.remove('open'));
$('saveSettingsBtn').addEventListener('click', () => {
  localStorage.setItem('cc_gemini_key', $('geminiKeyInput').value.trim());
  localStorage.setItem('cc_gemini_model', $('geminiModelSelect').value);
  $('settingsModal').classList.remove('open');
});

// ─── Custom Lyrics Auto-Align Modal ─────────────────────────────────────────
$('openCustomLyricsBtn').addEventListener('click', () => $('customLyricsModal').classList.add('open'));
$('closeCustomLyricsBtn').addEventListener('click', () => $('customLyricsModal').classList.remove('open'));
$('submitCustomLyricsBtn').addEventListener('click', async () => {
  const title = $('customTitleInput').value.trim() || 'Custom Song';
  const artist = $('customArtistInput').value.trim() || 'Independent Artist';
  const lyrics = $('customLyricsInput').value.trim();
  if (!lyrics) return;

  const res = await fetch('/api/song/align-custom', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, artist, lyrics })
  });
  const data = await res.json();
  if (data.song) {
    renderStatusLogs([
      { time: new Date().toTimeString().slice(0, 8), level: 'success', msg: `[CUSTOM] Auto-aligned chords above lyrics for "${title}" — ${artist}` }
    ], 'ok', `✓ CUSTOM ALIGNED: "${title}" — ${artist}`);
    renderSongSheet(data.song);
    $('customLyricsModal').classList.remove('open');
  }
});

// ─── Chromatic & Multi-Instrument Tuner + Shared Mic Engine ─────────────────
function initTuner() {
  const select = $('tunerPresetSelect');
  select.innerHTML = Object.entries(TUNING_PRESETS)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
    .join('');

  function renderPresetStrings() {
    const preset = TUNING_PRESETS[select.value] || TUNING_PRESETS.guitar_std;
    const row = $('tunerStringsRow');
    const strings = preset.strings.length ? preset.strings : TUNING_PRESETS.guitar_std.strings;
    row.innerHTML = strings.map(s => `
      <button class="string-btn" data-freq="${s.freq}">${s.name}<br/><small style="font-weight:400;color:var(--muted);">${s.freq.toFixed(0)}Hz</small></button>
    `).join('');
    row.querySelectorAll('.string-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        synth.playTone(Number(btn.dataset.freq), { instrument: 'acoustic', duration: 2.0, gainPeak: 0.25 });
        $('tunerStatusText').textContent = `Playing reference pitch ${btn.textContent.trim()}`;
      });
    });
  }

  select.addEventListener('change', renderPresetStrings);
  select.value = 'guitar_std';
  renderPresetStrings();
}

async function startMicAnalysis(mode = 'tuner') {
  try {
    if (!micStream) {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC();
      const src = micCtx.createMediaStreamSource(micStream);
      micAnalyser = micCtx.createAnalyser();
      micAnalyser.fftSize = 2048;
      src.connect(micAnalyser);
    }

    if (mode === 'coach') {
      pitchCoachActive = true;
      $('startPitchCoachBtn').style.display = 'none';
      $('stopPitchCoachBtn').style.display = 'inline-flex';
      $('coachGuidanceText').textContent = '🎙 Listening! Sing or hum the target note now...';
    } else {
      $('startTunerMicBtn').style.display = 'none';
      $('stopTunerMicBtn').style.display = 'inline-flex';
      $('tunerStatusText').textContent = 'Listening... play a string or sing a note';
    }

    if (micRaf) cancelAnimationFrame(micRaf);
    const buf = new Float32Array(micAnalyser.fftSize);
    function tick() {
      micAnalyser.getFloatTimeDomainData(buf);
      const freq = autoCorrelatePitch(buf, micCtx.sampleRate);
      if (freq > 0) {
        const info = freqToNoteInfo(freq);
        if (info) {
          // Update Tuner UI
          const noteEl = $('tunerNoteDisplay');
          noteEl.textContent = info.full;
          const inTune = Math.abs(info.cents) <= 5;
          noteEl.classList.toggle('in-tune', inTune);
          $('tunerFreqDisplay').textContent = `${info.freq.toFixed(1)} Hz · ${info.cents > 0 ? '+' : ''}${info.cents} cents`;
          const pct = Math.max(5, Math.min(95, 50 + info.cents));
          $('tunerNeedle').style.left = `${pct}%`;
          $('tunerStatusText').textContent = inTune ? '✓ IN TUNE!' : (info.cents < 0 ? 'Tune UP (Flat ♭)' : 'Tune DOWN (Sharp ♯)');

          // Update Beginner Vocal Pitch Coach + Range
          if (pitchCoachActive) {
            updatePitchCoachFrame(freq);
            if (info.midi < vocalMinMidi) vocalMinMidi = info.midi;
            if (info.midi > vocalMaxMidi) vocalMaxMidi = info.midi;
            const lo = freqToNoteInfo(midiToFreq(vocalMinMidi))?.full || '--';
            const hi = freqToNoteInfo(midiToFreq(vocalMaxMidi))?.full || '--';
            const voiceType = vocalMinMidi <= 45 ? 'Bass / Baritone' : vocalMinMidi <= 52 ? 'Tenor / Alto' : 'Mezzo / Soprano';
            $('vocalRangeText').textContent = `Your Range: Lowest ${lo} | Highest ${hi} | Est. Voice: ${voiceType}`;
          }
        }
      }
      micRaf = requestAnimationFrame(tick);
    }
    tick();
  } catch (err) {
    const msg = `Mic permission needed (${err.message}). Make sure you open via HTTPS & allow Microphone!`;
    $('tunerStatusText').textContent = msg;
    $('coachGuidanceText').textContent = msg;
  }
}

function stopMicAnalysis() {
  if (micRaf) cancelAnimationFrame(micRaf);
  if (micStream) micStream.getTracks().forEach(t => t.stop());
  if (micCtx) micCtx.close();
  micStream = null;
  micCtx = null;
  pitchCoachActive = false;
  $('startTunerMicBtn').style.display = 'inline-flex';
  $('stopTunerMicBtn').style.display = 'none';
  $('startPitchCoachBtn').style.display = 'inline-flex';
  $('stopPitchCoachBtn').style.display = 'none';
}

$('startTunerMicBtn').addEventListener('click', () => startMicAnalysis('tuner'));
$('stopTunerMicBtn').addEventListener('click', stopMicAnalysis);
$('startPitchCoachBtn').addEventListener('click', () => startMicAnalysis('coach'));
$('stopPitchCoachBtn').addEventListener('click', stopMicAnalysis);

// ─── Training Sub-Tabs & Scales ─────────────────────────────────────────────
document.querySelectorAll('.training-sub-btn').forEach(btn => {
  btn.addEventListener('click', () => openTrainingSub(btn.dataset.sub));
});

const VOCAL_SCALES = {
  major:      [60, 62, 64, 65, 67, 65, 64, 62, 60],
  arpeggio:   [60, 64, 67, 72, 67, 64, 60],
  pentatonic: [57, 60, 62, 64, 67, 69, 67, 64, 62, 60, 57],
  octave:     [60, 72, 60]
};
document.querySelectorAll('.vocal-scale-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const seq = VOCAL_SCALES[btn.dataset.scale] || VOCAL_SCALES.major;
    seq.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const info = freqToNoteInfo(freq);
      synth.playTone(freq, { instrument: 'piano', delay: idx * 0.48, duration: 0.55, gainPeak: 0.25 });
      setTimeout(() => {
        $('vocalScaleNow').textContent = `Sing Now: ${info.full} (${freq.toFixed(0)} Hz)`;
      }, idx * 480);
    });
  });
});

// Breath Trainer
let breathTimer = null;
$('startBreathBtn').addEventListener('click', () => {
  if (breathTimer) clearInterval(breathTimer);
  const phases = [
    { label: 'Inhale', scale: 1.16, sec: 4 },
    { label: 'Hold', scale: 1.16, sec: 4 },
    { label: 'Exhale', scale: 0.86, sec: 6 }
  ];
  let pIdx = 0;
  let remain = phases[0].sec;
  const ring = $('breathRing');
  const step = () => {
    const p = phases[pIdx];
    ring.textContent = `${p.label}\n${remain}s`;
    ring.style.transform = `scale(${p.scale})`;
    remain--;
    if (remain < 0) {
      pIdx = (pIdx + 1) % phases.length;
      remain = phases[pIdx].sec;
    }
  };
  step();
  breathTimer = setInterval(step, 1000);
});
$('stopBreathBtn').addEventListener('click', () => {
  clearInterval(breathTimer);
  $('breathRing').textContent = 'Ready';
  $('breathRing').style.transform = 'scale(1)';
});

// Guitar & Ukulele Chord Grids
const FEATURED_CHORDS = ['Em7', 'Cadd9', 'G', 'D', 'C', 'Am', 'Am7', 'F', 'Fmaj7', 'E', 'Em', 'A', 'Bm', 'Dm'];

function renderTrainingGrids() {
  const gType = $('guitarTypeSelect').value;
  $('guitarChordGrid').innerHTML = FEATURED_CHORDS.map(c => `
    <div class="chord-diagram-card" data-chord="${c}">
      ${renderFretboardSVG(c, 'guitar')}
      <div style="font-size:11px;color:#d97706;font-weight:700;">🔊 Tap to Strum (${gType})</div>
    </div>
  `).join('');
  $('guitarChordGrid').querySelectorAll('.chord-diagram-card').forEach(el => {
    el.addEventListener('click', () => synth.playChord(el.dataset.chord, $('guitarTypeSelect').value));
  });

  $('ukuleleChordGrid').innerHTML = FEATURED_CHORDS.map(c => `
    <div class="chord-diagram-card" data-chord="${c}">
      ${renderFretboardSVG(c, 'ukulele')}
      <div style="font-size:11px;color:#059669;font-weight:700;">🔊 Tap to Strum Uke</div>
    </div>
  `).join('');
  $('ukuleleChordGrid').querySelectorAll('.chord-diagram-card').forEach(el => {
    el.addEventListener('click', () => synth.playChord(el.dataset.chord, 'ukulele'));
  });
}
$('guitarTypeSelect').addEventListener('change', renderTrainingGrids);

// Interactive 2-Octave Piano Keyboard
function initPiano() {
  const kb = $('pianoKeyboard');
  const whiteNotes = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71];
  const blackNotes = [
    { midi: 49, afterIdx: 0 }, { midi: 51, afterIdx: 1 },
    { midi: 54, afterIdx: 3 }, { midi: 56, afterIdx: 4 }, { midi: 58, afterIdx: 5 },
    { midi: 61, afterIdx: 7 }, { midi: 63, afterIdx: 8 },
    { midi: 66, afterIdx: 10 }, { midi: 68, afterIdx: 11 }, { midi: 70, afterIdx: 12 }
  ];

  kb.innerHTML = '';
  whiteNotes.forEach(midi => {
    const info = freqToNoteInfo(midiToFreq(midi));
    const el = document.createElement('div');
    el.className = 'white-key';
    el.dataset.midi = midi;
    el.textContent = info.full;
    el.addEventListener('mousedown', () => playPianoKey(el, midi));
    kb.appendChild(el);
  });

  const whitePct = 100 / whiteNotes.length;
  blackNotes.forEach(bn => {
    const info = freqToNoteInfo(midiToFreq(bn.midi));
    const el = document.createElement('div');
    el.className = 'black-key';
    el.dataset.midi = bn.midi;
    el.style.left = `calc(${(bn.afterIdx + 1) * whitePct}% - 14px)`;
    el.textContent = info.name;
    el.addEventListener('mousedown', (e) => { e.stopPropagation(); playPianoKey(el, bn.midi); });
    kb.appendChild(el);
  });

  function playPianoKey(el, midi) {
    el.classList.add('pressed');
    synth.playTone(midiToFreq(midi), { instrument: 'piano', duration: 1.5, gainPeak: 0.25 });
    setTimeout(() => el.classList.remove('pressed'), 220);
  }

  function highlightPianoChord() {
    const chord = $('pianoChordSelect').value;
    const notes = getChordMidiNotes(chord, 48);
    kb.querySelectorAll('.white-key, .black-key').forEach(k => {
      k.classList.toggle('highlight', notes.includes(Number(k.dataset.midi)));
    });
  }

  $('pianoChordSelect').addEventListener('change', () => {
    highlightPianoChord();
    synth.playChord($('pianoChordSelect').value, 'piano');
  });
  $('playPianoChordBtn').addEventListener('click', () => {
    highlightPianoChord();
    synth.playChord($('pianoChordSelect').value, 'piano');
  });
  highlightPianoChord();
}

// ─── PWA Install & Service Worker ───────────────────────────────────────────
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $('installPwaBtn').style.display = 'inline-flex';
});
$('installPwaBtn').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('installPwaBtn').style.display = 'none';
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// ─── Bootstrap App ──────────────────────────────────────────────────────────
$('currentOriginDisplay').textContent = window.location.origin;
initTuner();
renderTrainingGrids();
initPiano();
loadVocalCoachSong('hijo');
loadTrending('global');
resolveSong({ track: 'Hijo Aaja (Kurakani)', artist: 'Nepali Acoustic Sessions' });
