import { icon, brandLogo } from './icons.js?v=20261224a';
import { highlightCode, formatLangLabel } from './highlighter.js?v=20261224a';
import { getCurrentUser, showAuthGate, signOut, renderMemberMenuHTML } from './auth.js?v=20261224a';

// ============================================================================
// State & Persistence
// ============================================================================
const STORAGE_KEY = 'cjh_progress_v1';

const state = {
  manifest: null,
  guideCache: new Map(),
  searchIndex: null,
  guideTrackFilter: 'all',
  currentGuideId: null,
  currentTopicSlug: null,
  activeHighlightObserver: null,
  diagramZoom: 1,
  searchFilter: 'all',
  searchTrackFilter: 'all',
  searchSelectedIdx: 0,
  searchMatches: [],
  progress: loadProgress(),
};

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      completed: new Set(raw.completed || []),
      bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
      lastRead: raw.lastRead || null,
    };
  } catch {
    return { completed: new Set(), bookmarks: [], lastRead: null };
  }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      completed: Array.from(state.progress.completed),
      bookmarks: state.progress.bookmarks,
      lastRead: state.progress.lastRead,
    }));
  } catch {}
  updateBookmarkBadge();
}

function topicKey(guideId, slug) {
  return `${guideId}::${slug}`;
}

function isCompleted(guideId, slug) {
  return state.progress.completed.has(topicKey(guideId, slug));
}

function isBookmarked(guideId, slug) {
  return state.progress.bookmarks.some(b => b.guideId === guideId && b.slug === slug);
}

function getGuideCompletedCount(guideId) {
  const prefix = `${guideId}::`;
  let count = 0;
  for (const k of state.progress.completed) if (k.startsWith(prefix)) count++;
  return count;
}

function getTrackCompletedCount(trackId) {
  if (!state.manifest) return 0;
  return state.manifest.guides
    .filter(g => g.trackId === trackId)
    .reduce((sum, g) => sum + getGuideCompletedCount(g.id), 0);
}

function updateBookmarkBadge() {
  const el = document.getElementById('nav-bm-count');
  if (!el) return;
  const n = state.progress.bookmarks.length;
  el.textContent = String(n);
  el.classList.toggle('hidden', n === 0);
}

// ============================================================================
// Toast & Helpers
// ============================================================================
let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function setGuideAccent(color) {
  document.documentElement.style.setProperty('--guide-accent', color || '#D97706');
}

function setActiveTopNav(name) {
  document.querySelectorAll('.topbar-nav .nav-link').forEach(a => {
    a.classList.toggle('active', a.dataset.nav === name);
  });
}

// ============================================================================
// Data Fetching (Lazy + Cached)
// ============================================================================
async function fetchManifest() {
  if (state.manifest) return state.manifest;
  const res = await fetch('data/manifest.json');
  if (!res.ok) throw new Error('Failed to load manifest.json');
  state.manifest = await res.json();
  return state.manifest;
}

async function fetchGuide(guideId) {
  if (state.guideCache.has(guideId)) return state.guideCache.get(guideId);
  const res = await fetch(`data/guides/${guideId}.json`);
  if (!res.ok) throw new Error(`Failed to load guide: ${guideId}`);
  const data = await res.json();
  state.guideCache.set(guideId, data);
  return data;
}

async function fetchSearchIndex() {
  if (state.searchIndex) return state.searchIndex;
  const res = await fetch('data/search-index.json');
  if (!res.ok) throw new Error('Failed to load search index');
  state.searchIndex = await res.json();
  return state.searchIndex;
}

// ============================================================================
// Mermaid Rendering (Offline v11 + Light/Dark Theme Sync + Zoom Modal)
// ============================================================================
function getCurrentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function initMermaid() {
  if (!window.mermaid) return false;
  const dark = getCurrentTheme() === 'dark';
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'base',
    themeVariables: dark ? {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '13px',
      primaryColor: '#1E293B',
      primaryTextColor: '#F1F5F9',
      primaryBorderColor: '#475569',
      lineColor: '#94A3B8',
      secondaryColor: '#0F172A',
      tertiaryColor: '#172033',
    } : {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '13px',
      primaryColor: '#FEF3C7',
      primaryTextColor: '#1E293B',
      primaryBorderColor: '#D97706',
      lineColor: '#64748B',
      secondaryColor: '#ECFDF5',
      tertiaryColor: '#F8FAFC',
    },
    flowchart: { curve: 'basis', padding: 14 },
  });
  return true;
}

let mermaidSeq = 0;
async function renderMermaidBlocks(container = document, forceRerender = false) {
  if (!initMermaid()) return;
  const blocks = Array.from(container.querySelectorAll('.mermaid-block'));
  for (const block of blocks) {
    if (block.offsetParent === null && !forceRerender) continue;
    if (block.dataset.rendered === 'true' && !forceRerender) continue;
    const raw = block.getAttribute('data-mermaid');
    if (!raw) continue;
    const canvas = block.querySelector('.mermaid-canvas');
    if (!canvas) continue;
    try {
      const id = `mmd-${++mermaidSeq}`;
      const { svg } = await window.mermaid.render(id, raw);
      canvas.innerHTML = svg;
      block.dataset.rendered = 'true';
    } catch (err) {
      console.warn('Mermaid render error:', err);
      canvas.innerHTML = `<pre class="code-fallback"><code>${escapeHtml(raw)}</code></pre>`;
    }
  }
}

function openDiagramModal(svgHtml) {
  const modal = document.getElementById('diagram-modal');
  const stage = document.getElementById('diagram-modal-stage');
  const title = document.querySelector('.diagram-dialog-title');
  if (title) title.textContent = 'Diagram Viewer';
  if (!modal || !stage) return;
  state.diagramZoom = 1;
  stage.innerHTML = svgHtml;
  const svg = stage.querySelector('svg');
  if (svg) {
    svg.style.maxWidth = 'none';
    svg.style.width = 'auto';
    svg.style.minWidth = 'min(760px, 80vw)';
    svg.style.height = 'auto';
  }
  applyDiagramZoom();
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function applyDiagramZoom() {
  const stage = document.getElementById('diagram-modal-stage');
  const lbl = document.getElementById('diagram-zoom-level');
  if (stage) stage.style.transform = `scale(${state.diagramZoom})`;
  if (lbl) lbl.textContent = `${Math.round(state.diagramZoom * 100)}%`;
}

function closeDiagramModal() {
  document.getElementById('diagram-modal')?.classList.add('hidden');
  document.body.style.overflow = '';
}

// ============================================================================
// Enhance Code Blocks & Mermaid Diagrams
// ============================================================================
function enhanceCodeBlocks(container) {
  container.querySelectorAll('pre[data-lang]').forEach(pre => {
    if (pre.classList.contains('mermaid-source') || pre.parentElement?.classList.contains('code-card')) return;
    const codeEl = pre.querySelector('code');
    if (!codeEl) return;
    const lang = pre.getAttribute('data-lang') || 'plaintext';
    const rawText = codeEl.textContent || '';

    const card = document.createElement('div');
    card.className = 'code-card';
    card.innerHTML = `
      <div class="code-header">
        <div class="code-lang-group">
          <span class="code-dots"><i></i><i></i><i></i></span>
          <span class="code-lang">${escapeHtml(formatLangLabel(lang))}</span>
        </div>
        <button type="button" class="copy-btn" aria-label="Copy code">${icon('copy', 13)} <span>Copy</span></button>
      </div>
    `;

    codeEl.innerHTML = highlightCode(rawText, lang);
    pre.parentNode.insertBefore(card, pre);
    card.appendChild(pre);

    const copyBtn = card.querySelector('.copy-btn');
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(rawText);
        copyBtn.classList.add('copied');
        copyBtn.innerHTML = `${icon('check', 13)} <span>Copied</span>`;
        setTimeout(() => {
          copyBtn.classList.remove('copied');
          copyBtn.innerHTML = `${icon('copy', 13)} <span>Copy</span>`;
        }, 1600);
      } catch {
        showToast('Press Ctrl+C to copy');
      }
    });
  });

  container.querySelectorAll('details.solution-box').forEach(det => {
    det.addEventListener('toggle', () => {
      if (det.open) renderMermaidBlocks(det);
    });
  });

  container.querySelectorAll('.mermaid-block').forEach(block => {
    const zoomBtn = block.querySelector('[data-action="zoom-diagram"]');
    const srcBtn = block.querySelector('[data-action="toggle-mermaid-src"]');
    const canvas = block.querySelector('.mermaid-canvas');
    const srcPre = block.querySelector('.mermaid-source');

    zoomBtn?.addEventListener('click', () => {
      const svg = canvas?.innerHTML;
      if (svg) openDiagramModal(svg);
    });
    srcBtn?.addEventListener('click', () => {
      const showSrc = srcPre.classList.contains('hidden');
      srcPre.classList.toggle('hidden', !showSrc);
      canvas.classList.toggle('hidden', showSrc);
      srcBtn.textContent = showSrc ? 'Diagram' : 'Source';
      if (showSrc && !srcPre.dataset.hl) {
        const c = srcPre.querySelector('code');
        if (c) c.innerHTML = highlightCode(c.textContent || '', 'plaintext');
        srcPre.dataset.hl = 'true';
      }
    });
  });

  renderMermaidBlocks(container);

  // Wire classroom diagram image zoom modal
  container.querySelectorAll('[data-action="zoom-image"]').forEach(el => {
    el.addEventListener('click', () => {
      const src = el.getAttribute('data-img-src');
      const cap = el.getAttribute('data-img-cap') || 'Class Diagram';
      if (!src) return;
      const modal = document.getElementById('diagram-modal');
      const stage = document.getElementById('diagram-modal-stage');
      const title = document.querySelector('.diagram-dialog-title');
      if (title) title.textContent = cap;
      state.diagramZoom = 1;
      stage.innerHTML = `<img src="${escapeHtml(src)}" alt="${escapeHtml(cap)}" style="max-width:86vw;max-height:74vh;border-radius:8px;background:#fff;padding:10px;box-shadow:var(--shadow-md)">`;
      applyDiagramZoom();
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    });
  });
}

function setupScrollSpy() {
  if (state.activeHighlightObserver) {
    state.activeHighlightObserver.disconnect();
    state.activeHighlightObserver = null;
  }
  const tocLinks = Array.from(document.querySelectorAll('.toc-link'));
  if (!tocLinks.length) return;
  const targets = tocLinks.map(l => document.getElementById(l.getAttribute('data-target'))).filter(Boolean);
  if (!targets.length) return;

  state.activeHighlightObserver = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible.length) {
      const id = visible[0].target.id;
      tocLinks.forEach(l => l.classList.toggle('active', l.getAttribute('data-target') === id));
    }
  }, { rootMargin: '-76px 0px -70% 0px', threshold: 0.05 });

  targets.forEach(t => state.activeHighlightObserver.observe(t));
}

// ============================================================================
// Shared Card Builders
// ============================================================================
function renderGuideCard(g) {
  const doneCount = getGuideCompletedCount(g.id);
  const pct = g.topicCount ? Math.round((doneCount / g.topicCount) * 100) : 0;
  return `
    <a href="#/guide/${g.id}/${g.firstSlug}" class="guide-card" style="--guide-accent:${g.accent};--guide-soft:${g.accent}1A;--guide-border:${g.accent}45">
      <div class="guide-card-top">
        <div class="guide-icon-box">${icon(g.icon, 22)}</div>
        <div class="guide-badges">
          <span class="badge">${escapeHtml(g.trackShort)}</span>
          <span class="badge badge-accent">${escapeHtml(g.level)}</span>
        </div>
      </div>
      <h3>${escapeHtml(g.title)}</h3>
      <p>${escapeHtml(g.description)}</p>
      <div class="guide-card-stats">
        <span>${icon('book', 13)} ${g.topicCount} topics</span>
        ${g.codeCount ? `<span>${icon('code', 13)} ${g.codeCount} code</span>` : ''}
        ${g.mermaidCount ? `<span>${icon('share-2', 13)} ${g.mermaidCount} diagrams</span>` : ''}
        ${g.questionCount ? `<span>${icon('help-circle', 13)} ${g.questionCount} Q&amp;As</span>` : ''}
        <span>${icon('clock', 13)} ${g.readMinutes}m</span>
      </div>
      <div class="guide-progress">
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <span class="progress-label">${doneCount}/${g.topicCount}</span>
      </div>
    </a>
  `;
}

// ============================================================================
// View 1: HOME HUB (5 Separate Tracks Portal + All 18 Guides)
// ============================================================================
function renderHome() {
  setGuideAccent('#D97706');
  setActiveTopNav('home');
  state.currentGuideId = null;
  state.currentTopicSlug = null;
  document.title = 'JFS 60 Notes — 7 Complete Study Tracks';

  const { totals, tracks, guides } = state.manifest;

  let continueHtml = '';
  if (state.progress.lastRead) {
    const lr = state.progress.lastRead;
    const g = guides.find(x => x.id === lr.guideId);
    if (g) {
      continueHtml = `
        <a href="#/guide/${g.id}/${lr.slug}" class="continue-banner" style="--guide-accent:${g.accent};--guide-soft:${g.accent}1A">
          <div class="continue-meta">
            <span class="continue-eyebrow">Continue Reading · ${escapeHtml(g.trackShort)} › ${escapeHtml(g.shortTitle)}</span>
            <span class="continue-title">${escapeHtml(lr.title)}</span>
            <span class="continue-sub">${getGuideCompletedCount(g.id)} of ${g.topicCount} topics completed in this guide</span>
          </div>
          <span class="continue-cta">Resume ${icon('arrow-right', 15)}</span>
        </a>
      `;
    }
  }

  const refTracks = tracks.filter(t => t.id !== 'classroom-notes' && t.id !== 'classroom-examples');
  const classTracks = tracks.filter(t => t.id === 'classroom-notes' || t.id === 'classroom-examples');

  function buildTrackCard(tr, showQuickLinks = false) {
    const done = getTrackCompletedCount(tr.id);
    const pct = tr.topicCount ? Math.round((done / tr.topicCount) * 100) : 0;
    const tGuides = guides.filter(g => g.trackId === tr.id);
    const quickLinksHtml = showQuickLinks ? `
      <div class="quick-sublinks">
        ${tGuides.map(g => `<a href="#/guide/${g.id}/${g.firstSlug}" class="quick-sublink">${escapeHtml(g.shortTitle)}</a>`).join('')}
      </div>
    ` : '';
    return `
      <div class="track-card" style="--guide-accent:${tr.accent};--guide-soft:${tr.accent}1A;--guide-border:${tr.accent}48">
        <a href="#/track/${tr.id}" style="display:flex;flex-direction:column;flex:1">
          <div class="track-card-head">
            <div class="track-icon-box">${icon(tr.icon, 24)}</div>
            <span class="badge badge-accent">${escapeHtml(tr.badge)}</span>
          </div>
          <h3>${escapeHtml(tr.title)}</h3>
          <p>${escapeHtml(tr.description)}</p>
        </a>
        ${quickLinksHtml}
        <div class="guide-card-stats" style="padding-top:12px">
          <span>${icon('book', 13)} ${tr.guideCount} ${tr.guideCount === 1 ? 'guide' : 'guides'}</span>
          <span>${icon('layers', 13)} ${tr.topicCount} topics</span>
          ${tr.mermaidCount ? `<span>${icon('share-2', 13)} ${tr.mermaidCount} diagrams</span>` : ''}
          ${tr.questionCount ? `<span>${icon('help-circle', 13)} ${tr.questionCount} Q&amp;As</span>` : ''}
        </div>
        <div class="guide-progress">
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <span class="progress-label">${done}/${tr.topicCount}</span>
        </div>
        <a href="#/track/${tr.id}" class="track-card-cta">
          <span>Open ${escapeHtml(tr.shortTitle)} Separately</span>
          ${icon('arrow-right', 16)}
        </a>
      </div>
    `;
  }

  const refCardsHtml = refTracks.map(tr => buildTrackCard(tr, tr.guideCount > 1)).join('');
  const classCardsHtml = classTracks.map(tr => buildTrackCard(tr, true)).join('');

  const mobileStrip = tracks.map(tr =>
    `<a href="#/track/${tr.id}" class="mobile-track-pill" style="--guide-accent:${tr.accent}">${escapeHtml(tr.title)}</a>`
  ).join('');

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="home-shell view-enter">
      <div class="home-hero-bg"></div>
      <div class="home-container">
        <div class="mobile-track-strip mobile-only">${mobileStrip}</div>

        <section class="hero">
          <div class="hero-badge">${icon('sparkles', 14)} 7 Complete Study Tracks · Separated Cleanly</div>
          <h1>Master Java, SQL, Hibernate, Enterprise &amp; <span class="hero-gradient">Generative AI.</span></h1>
          <p>Choose any track below to open only its notes, diagrams, interview Q&amp;As, or classroom code separately.</p>
          <div class="hero-actions">
            <a href="#/track/core-java" class="btn-primary">Core Java ${icon('arrow-right', 16)}</a>
            <a href="#/track/classroom-notes" class="btn-secondary">${icon('book', 16)} Class Notes</a>
            <a href="#/track/classroom-examples" class="btn-secondary">${icon('terminal', 16)} Examples</a>
          </div>
        </section>

        <section class="stats-strip" aria-label="Content overview">
          <div class="stat-card"><div class="stat-value">${totals.tracks}</div><div class="stat-label">Separate Tracks</div></div>
          <div class="stat-card"><div class="stat-value">${totals.guides}</div><div class="stat-label">Complete Guides</div></div>
          <div class="stat-card"><div class="stat-value">${totals.topics}</div><div class="stat-label">Study Topics</div></div>
          <div class="stat-card"><div class="stat-value">${totals.codeExamples.toLocaleString()}</div><div class="stat-label">Code Examples</div></div>
          <div class="stat-card"><div class="stat-value">${totals.questions}</div><div class="stat-label">Interview Q&amp;As</div></div>
        </section>

        ${continueHtml}

        <div class="section-bar">
          <h2 class="section-heading">Classroom Notes &amp; Examples</h2>
          <span style="font-size:13px;color:var(--text-muted)">Shared during classes — kept completely separate</span>
        </div>
        <section class="classroom-grid">${classCardsHtml}</section>

        <div class="section-bar" style="margin-top:42px">
          <h2 class="section-heading">Reference Tracks</h2>
          <span style="font-size:13px;color:var(--text-muted)">Open any subject for its own dedicated workspace</span>
        </div>
        <section class="tracks-grid">${refCardsHtml}</section>

        <footer class="home-footer">
          <span>Credits to <strong>Aravind Sir</strong> · <a href="https://github.com/arvind-codegnan" target="_blank" rel="noopener noreferrer">GitHub (@arvind-codegnan)</a></span>
          <span>Tip: Press <kbd class="kbd">Ctrl K</kbd> anywhere for instant search across all 7 tracks</span>
        </footer>
      </div>
    </div>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================================
// View 2: DEDICATED SEPARATE TRACK PAGE (#/track/:trackId)
// ============================================================================
function renderTrackPage(trackId) {
  const { tracks, guides } = state.manifest;
  const track = tracks.find(t => t.id === trackId);
  if (!track) {
    renderHome();
    return;
  }

  state.currentGuideId = null;
  state.currentTopicSlug = null;
  setGuideAccent(track.accent);
  setActiveTopNav(track.id);
  document.title = `${track.title} Notes — Java & AI Reference Hub`;

  const trackGuides = guides.filter(g => g.trackId === track.id);
  const done = getTrackCompletedCount(track.id);
  const pct = track.topicCount ? Math.round((done / track.topicCount) * 100) : 0;

  const otherTracksHtml = tracks
    .filter(t => t.id !== track.id)
    .map(t => `
      <a href="#/track/${t.id}" class="other-track-chip" style="--guide-accent:${t.accent};--guide-soft:${t.accent}1A">
        <span class="dot-icon">${icon(t.icon, 16)}</span>
        <div>
          <strong>${escapeHtml(t.title)}</strong>
          <span>${t.guideCount} ${t.guideCount === 1 ? 'guide' : 'guides'} · ${t.topicCount} topics</span>
        </div>
      </a>
    `).join('');

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="subpage-container view-enter" style="--guide-accent:${track.accent};--guide-soft:${track.accent}1A;--guide-border:${track.accent}48">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="#/">Home</a>
        ${icon('chevron-right', 13)}
        <span class="breadcrumb-current">${escapeHtml(track.title)}</span>
      </nav>

      <section class="track-hero">
        <div class="track-hero-top">
          <div class="track-hero-main">
            <span class="badge badge-accent">${escapeHtml(track.badge)} Track</span>
            <h1>${escapeHtml(track.title)}</h1>
            <p>${escapeHtml(track.description)}</p>
            <div class="track-hero-actions">
              <a href="#/guide/${track.firstGuideId}/${track.firstSlug}" class="track-btn-accent">
                Start Reading ${icon('arrow-right', 16)}
              </a>
            </div>
          </div>
          <div class="track-icon-box" style="width:62px;height:62px;border-radius:16px">${icon(track.icon, 30)}</div>
        </div>

        <div class="track-mini-stats">
          <div class="track-mini-stat"><strong>${track.guideCount}</strong><span>${track.guideCount === 1 ? 'Guide' : 'Guides'}</span></div>
          <div class="track-mini-stat"><strong>${track.topicCount}</strong><span>Topics</span></div>
          <div class="track-mini-stat"><strong>${track.codeCount.toLocaleString()}</strong><span>Code Examples</span></div>
          <div class="track-mini-stat"><strong>${track.mermaidCount}</strong><span>Diagrams</span></div>
          <div class="track-mini-stat"><strong>${track.questionCount}</strong><span>Interview Q&amp;As</span></div>
          <div class="track-mini-stat"><strong>${pct}%</strong><span>Completed (${done}/${track.topicCount})</span></div>
        </div>
      </section>

      <div class="section-bar">
        <h2 class="section-heading">Guides in ${escapeHtml(track.title)}</h2>
      </div>
      <section class="guides-grid">${trackGuides.map(renderGuideCard).join('')}</section>

      <section class="other-tracks-bar">
        <h3 style="margin:0;font-family:var(--font-display);font-size:17px">Switch to Another Track</h3>
        <div class="other-tracks-grid">${otherTracksHtml}</div>
      </section>
    </div>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================================
// View 3: GUIDE TOPIC READER (3-Column Workspace)
// ============================================================================
async function renderGuideTopic(guideId, slug, focusQId = null) {
  const app = document.getElementById('app');
  if (!state.guideCache.has(guideId)) {
    app.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Loading guide…</p></div>`;
  }

  let guide;
  try {
    guide = await fetchGuide(guideId);
  } catch (e) {
    app.innerHTML = `<div class="subpage-container"><div class="empty-state"><h3>Guide not found</h3><p>${escapeHtml(e.message)}</p><a href="#/" class="btn-primary" style="margin-top:14px">Back to Home</a></div></div>`;
    return;
  }

  const idx = Math.max(0, slug ? guide.topics.findIndex(t => t.slug === slug) : 0);
  const topic = guide.topics[idx];
  const prevTopic = idx > 0 ? guide.topics[idx - 1] : null;
  const nextTopic = idx < guide.topics.length - 1 ? guide.topics[idx + 1] : null;

  state.currentGuideId = guide.id;
  state.currentTopicSlug = topic.slug;
  setGuideAccent(guide.accent);
  setActiveTopNav(guide.trackId);
  document.title = `${topic.title} — ${guide.shortTitle} | Java & AI Hub`;

  state.progress.lastRead = { guideId: guide.id, slug: topic.slug, title: topic.title };
  saveProgress();

  const doneCount = getGuideCompletedCount(guide.id);
  const donePct = guide.topicCount ? Math.round((doneCount / guide.topicCount) * 100) : 0;
  const topicDone = isCompleted(guide.id, topic.slug);
  const topicStar = isBookmarked(guide.id, topic.slug);

  // Grouped guide switcher across all 5 tracks!
  const switcherOptions = state.manifest.tracks.map(tr => {
    const opts = state.manifest.guides
      .filter(g => g.trackId === tr.id)
      .map(g => `<option value="${g.id}" ${g.id === guide.id ? 'selected' : ''}>${escapeHtml(g.shortTitle)} (${g.topicCount})</option>`)
      .join('');
    return `<optgroup label="${escapeHtml(tr.title)}">${opts}</optgroup>`;
  }).join('');

  const modulesHtml = guide.modules.map(mod => {
    const items = mod.topics.map(t => {
      const act = t.slug === topic.slug ? 'active' : '';
      const dn = isCompleted(guide.id, t.slug) ? 'done' : '';
      const bm = isBookmarked(guide.id, t.slug);
      return `
        <a href="#/guide/${guide.id}/${t.slug}" class="topic-link ${act} ${dn}" data-slug="${t.slug}" data-search="${escapeHtml((t.label + ' ' + t.title).toLowerCase())}">
          <span class="topic-num">${dn ? icon('check', 11) : escapeHtml(t.label)}</span>
          <span class="topic-link-title" title="${escapeHtml(t.title)}">${escapeHtml(t.title)}</span>
          ${bm ? `<span class="topic-star">${icon('bookmark-filled', 12)}</span>` : ''}
        </a>
      `;
    }).join('');
    return `
      <div class="sidebar-module">
        <button type="button" class="module-toggle">
          <span>${escapeHtml(mod.title)}</span>
          <span class="chev">${icon('chevron-down', 13)}</span>
        </button>
        <div class="module-items">${items}</div>
      </div>
    `;
  }).join('');

  let bodyContentHtml = '';
  if (topic.isInterview && topic.interviewCategories) {
    const catPills = topic.interviewCategories.map(c =>
      `<button type="button" class="filter-chip" data-qcat="${c.id}">${escapeHtml(c.title)} (${c.questions.length})</button>`
    ).join('');

    const catsHtml = topic.interviewCategories.map(c => `
      <section class="qa-category-block" data-qcat-block="${c.id}">
        <h2 class="qa-category-title" id="${c.id}">
          <span>${escapeHtml(c.title)}</span>
          <span class="badge">${c.questions.length}</span>
        </h2>
        <div class="qa-list">
          ${c.questions.map(q => `
            <div class="qa-item" id="${q.id}" data-qsearch="${escapeHtml((q.question + ' ' + q.searchText).toLowerCase())}">
              <button type="button" class="qa-trigger" aria-expanded="false">
                <span class="qa-qnum">Q${q.num}</span>
                <span class="qa-qtext">${q.questionHtml}</span>
                <span class="qa-chev">${icon('chevron-down', 16)}</span>
              </button>
              <div class="qa-answer prose">${q.answerHtml}</div>
            </div>
          `).join('')}
        </div>
      </section>
    `).join('');

    bodyContentHtml = `
      ${topic.interviewIntroHtml ? `<div class="prose" style="margin-bottom:20px">${topic.interviewIntroHtml}</div>` : ''}
      <div class="qa-controls">
        <div class="qa-search-row">
          <div class="qa-search-input-wrap">
            ${icon('search', 15)}
            <input type="search" id="qa-filter-input" class="qa-search-input" placeholder="Filter ${topic.questionCount} interview questions…">
          </div>
          <button type="button" id="qa-expand-all" class="action-btn">Expand All</button>
          <button type="button" id="qa-collapse-all" class="action-btn">Collapse All</button>
        </div>
        <div class="qa-cat-pills">
          <button type="button" class="filter-chip active" data-qcat="all">All (${topic.questionCount})</button>
          ${catPills}
        </div>
      </div>
      <div id="qa-container">${catsHtml}</div>
    `;
  } else {
    bodyContentHtml = `<div class="prose">${topic.html}</div>`;
  }

  const tocItemsHtml = topic.subheadings?.length
    ? topic.subheadings.map((s, i) =>
        `<a href="javascript:void(0)" class="toc-link ${i === 0 ? 'active' : ''}" data-target="${s.id}">${escapeHtml(s.title)}</a>`
      ).join('')
    : '';

  const pagerHtml = `
    <nav class="topic-pager" aria-label="Topic navigation">
      ${prevTopic ? `
        <a href="#/guide/${guide.id}/${prevTopic.slug}" class="pager-card prev">
          <span class="pager-dir">${icon('arrow-left', 13)} Previous</span>
          <span class="pager-title">${escapeHtml(prevTopic.label)}. ${escapeHtml(prevTopic.title)}</span>
        </a>
      ` : '<div></div>'}
      ${nextTopic ? `
        <a href="#/guide/${guide.id}/${nextTopic.slug}" class="pager-card next">
          <span class="pager-dir">Next ${icon('arrow-right', 13)}</span>
          <span class="pager-title">${escapeHtml(nextTopic.label)}. ${escapeHtml(nextTopic.title)}</span>
        </a>
      ` : `
        <a href="#/track/${guide.trackId}" class="pager-card next">
          <span class="pager-dir">Finished Guide ${icon('check-circle', 13)}</span>
          <span class="pager-title">Back to ${escapeHtml(guide.track)} Track</span>
        </a>
      `}
    </nav>
  `;

  app.innerHTML = `
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <div class="workspace">
      <aside class="sidebar" id="sidebar" aria-label="Guide topics">
        <div class="sidebar-head">
          <a href="#/track/${guide.trackId}" class="sidebar-back">${icon('chevron-left', 14)} ${escapeHtml(guide.track)} Track</a>
          <select id="guide-switcher" class="guide-switcher" aria-label="Switch guide">${switcherOptions}</select>
          <div class="sidebar-search-wrap">
            ${icon('search', 14)}
            <input type="search" id="sidebar-search" class="sidebar-search" placeholder="Filter topics…">
          </div>
          <div class="sidebar-progress-bar">
            <div class="progress-track"><div class="progress-fill" id="sb-progress-fill" style="width:${donePct}%"></div></div>
            <span id="sb-progress-text">${donePct}% done</span>
          </div>
        </div>
        <div class="sidebar-scroll" id="sidebar-scroll">${modulesHtml}</div>
      </aside>

      <article class="reader-main view-enter">
        <div class="reader-article">
          <nav class="breadcrumbs" aria-label="Breadcrumb">
            <a href="#/">Home</a>
            ${icon('chevron-right', 13)}
            <a href="#/track/${guide.trackId}">${escapeHtml(guide.trackShort)}</a>
            ${icon('chevron-right', 13)}
            <a href="#/guide/${guide.id}/${guide.firstSlug}">${escapeHtml(guide.shortTitle)}</a>
            ${icon('chevron-right', 13)}
            <span class="breadcrumb-current">${escapeHtml(topic.label)}. ${escapeHtml(topic.title)}</span>
          </nav>

          <header class="topic-header">
            <div class="topic-eyebrow">
              <span class="topic-pill">Topic ${escapeHtml(topic.label)} of ${guide.topicCount}</span>
              <span class="topic-meta-item">${icon('clock', 13)} ${topic.readMinutes} min read</span>
              ${topic.codeCount ? `<span class="topic-meta-item">${icon('code', 13)} ${topic.codeCount} code blocks</span>` : ''}
              ${topic.mermaidCount ? `<span class="topic-meta-item">${icon('share-2', 13)} ${topic.mermaidCount} diagrams</span>` : ''}
              ${topic.questionCount ? `<span class="topic-meta-item">${icon('help-circle', 13)} ${topic.questionCount} questions</span>` : ''}
            </div>
            <h1>${topic.titleHtml || escapeHtml(topic.title)}</h1>
            <div class="topic-actions">
              <button type="button" id="toggle-complete-btn" class="action-btn ${topicDone ? 'is-done' : ''}">
                ${icon(topicDone ? 'check-circle' : 'check', 15)}
                <span>${topicDone ? 'Completed' : 'Mark Complete'}</span>
              </button>
              <button type="button" id="toggle-bookmark-btn" class="action-btn ${topicStar ? 'is-bookmarked' : ''}">
                ${icon(topicStar ? 'bookmark-filled' : 'bookmark', 15)}
                <span>${topicStar ? 'Bookmarked' : 'Bookmark'}</span>
              </button>
            </div>
          </header>

          ${bodyContentHtml}
          ${pagerHtml}
        </div>
      </article>

      <aside class="toc-panel" aria-label="On this page">
        ${tocItemsHtml ? `<div class="toc-title">On this page</div><nav class="toc-list">${tocItemsHtml}</nav>` : ''}
      </aside>
    </div>
  `;

  document.getElementById('guide-switcher')?.addEventListener('change', (e) => {
    const targetGuide = state.manifest.guides.find(g => g.id === e.target.value);
    if (targetGuide) location.hash = `#/guide/${targetGuide.id}/${targetGuide.firstSlug}`;
  });

  document.querySelectorAll('.module-toggle').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('.sidebar-module').classList.toggle('collapsed'));
  });

  const sbSearch = document.getElementById('sidebar-search');
  sbSearch?.addEventListener('input', () => {
    const q = sbSearch.value.trim().toLowerCase();
    document.querySelectorAll('.sidebar-module').forEach(mod => {
      let visibleCount = 0;
      mod.querySelectorAll('.topic-link').forEach(a => {
        const match = !q || a.dataset.search.includes(q);
        a.classList.toggle('hidden', !match);
        if (match) visibleCount++;
      });
      mod.classList.toggle('hidden', visibleCount === 0);
      if (q && visibleCount > 0) mod.classList.remove('collapsed');
    });
  });

  document.querySelector('#sidebar-scroll .topic-link.active')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);

  document.getElementById('toggle-complete-btn')?.addEventListener('click', (e) => {
    const key = topicKey(guide.id, topic.slug);
    const nowDone = !state.progress.completed.has(key);
    if (nowDone) state.progress.completed.add(key);
    else state.progress.completed.delete(key);
    saveProgress();

    const btn = e.currentTarget;
    btn.classList.toggle('is-done', nowDone);
    btn.innerHTML = `${icon(nowDone ? 'check-circle' : 'check', 15)} <span>${nowDone ? 'Completed' : 'Mark Complete'}</span>`;

    const sbLink = document.querySelector(`.topic-link[data-slug="${topic.slug}"]`);
    if (sbLink) {
      sbLink.classList.toggle('done', nowDone);
      const numEl = sbLink.querySelector('.topic-num');
      if (numEl) numEl.innerHTML = nowDone ? icon('check', 11) : escapeHtml(topic.label);
    }

    const dc = getGuideCompletedCount(guide.id);
    const dp = Math.round((dc / guide.topicCount) * 100);
    document.getElementById('sb-progress-fill').style.width = `${dp}%`;
    document.getElementById('sb-progress-text').textContent = `${dp}% done`;
    showToast(nowDone ? 'Topic marked complete!' : 'Marked as unread');
  });

  document.getElementById('toggle-bookmark-btn')?.addEventListener('click', (e) => {
    const exists = isBookmarked(guide.id, topic.slug);
    if (exists) {
      state.progress.bookmarks = state.progress.bookmarks.filter(b => !(b.guideId === guide.id && b.slug === topic.slug));
    } else {
      state.progress.bookmarks.unshift({
        guideId: guide.id,
        guideTitle: `${guide.trackShort} · ${guide.shortTitle}`,
        accent: guide.accent,
        slug: topic.slug,
        label: topic.label,
        title: topic.title,
        addedAt: Date.now(),
      });
    }
    saveProgress();
    const btn = e.currentTarget;
    btn.classList.toggle('is-bookmarked', !exists);
    btn.innerHTML = `${icon(!exists ? 'bookmark-filled' : 'bookmark', 15)} <span>${!exists ? 'Bookmarked' : 'Bookmark'}</span>`;
    showToast(!exists ? 'Added to Bookmarks' : 'Removed from Bookmarks');
  });

  document.querySelectorAll('.toc-link').forEach(link => {
    link.addEventListener('click', () => {
      document.getElementById(link.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  document.querySelectorAll('.reader-article a[data-local-anchor]').forEach(a => {
    a.addEventListener('click', (ev) => {
      const target = document.getElementById(a.getAttribute('data-local-anchor'));
      if (target) {
        ev.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  if (topic.isInterview) setupInterviewControls();
  setupExampleFileTabs(document.querySelector('.reader-article'));
  enhanceCodeBlocks(document.querySelector('.reader-article'));
  setupScrollSpy();
  closeMobileSidebar();

  if (focusQId) {
    setTimeout(() => {
      const el = document.getElementById(focusQId);
      if (el) {
        el.classList.add('open', 'highlight-flash');
        el.querySelector('.qa-trigger')?.setAttribute('aria-expanded', 'true');
        renderMermaidBlocks(el);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => el.classList.remove('highlight-flash'), 1800);
      }
    }, 80);
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

function setupExampleFileTabs(container) {
  if (!container) return;
  const blocks = Array.from(container.querySelectorAll('.example-file-block'));
  if (blocks.length < 2) return;

  const tabsBar = document.createElement('div');
  tabsBar.className = 'example-file-tabs';
  tabsBar.setAttribute('role', 'tablist');

  const btnAll = document.createElement('button');
  btnAll.type = 'button';
  btnAll.className = 'example-file-tab';
  btnAll.textContent = `All Files (${blocks.length})`;
  tabsBar.appendChild(btnAll);

  const fileBtns = blocks.map((b, i) => {
    const codeName = b.querySelector('.example-file-heading code')?.textContent?.split('/').pop() || `File ${i + 1}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `example-file-tab ${i === 0 ? 'active' : ''}`;
    btn.textContent = codeName;
    tabsBar.appendChild(btn);
    return btn;
  });

  function showIdx(idx) {
    btnAll.classList.toggle('active', idx === -1);
    fileBtns.forEach((fb, i) => fb.classList.toggle('active', i === idx));
    blocks.forEach((b, i) => b.classList.toggle('hidden', idx !== -1 && i !== idx));
  }

  btnAll.addEventListener('click', () => showIdx(-1));
  fileBtns.forEach((fb, i) => fb.addEventListener('click', () => showIdx(i)));

  // Default: show ONLY the first file cleanly instead of dumping all 10+ files down the page!
  blocks[0].parentNode.insertBefore(tabsBar, blocks[0]);
  showIdx(0);

  // Clicking a file in the right-hand TOC switches straight to that file tab
  document.querySelectorAll('.toc-link').forEach((link, i) => {
    link.addEventListener('click', () => {
      if (i < blocks.length) showIdx(i);
    });
  });
}

function setupInterviewControls() {
  document.querySelectorAll('.qa-trigger').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.qa-item');
      const willOpen = !item.classList.contains('open');
      item.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) renderMermaidBlocks(item);
    });
  });

  document.getElementById('qa-expand-all')?.addEventListener('click', () => {
    document.querySelectorAll('.qa-item:not(.hidden)').forEach(item => {
      item.classList.add('open');
      item.querySelector('.qa-trigger')?.setAttribute('aria-expanded', 'true');
    });
    renderMermaidBlocks(document.getElementById('qa-container'));
  });

  document.getElementById('qa-collapse-all')?.addEventListener('click', () => {
    document.querySelectorAll('.qa-item').forEach(item => {
      item.classList.remove('open');
      item.querySelector('.qa-trigger')?.setAttribute('aria-expanded', 'false');
    });
  });

  let activeCat = 'all';
  const filterInput = document.getElementById('qa-filter-input');
  function applyQaFilter() {
    const q = (filterInput?.value || '').trim().toLowerCase();
    document.querySelectorAll('.qa-category-block').forEach(block => {
      const catMatch = activeCat === 'all' || block.dataset.qcatBlock === activeCat;
      let visibleInCat = 0;
      block.querySelectorAll('.qa-item').forEach(item => {
        const textMatch = !q || item.dataset.qsearch.includes(q);
        const show = catMatch && textMatch;
        item.classList.toggle('hidden', !show);
        if (show) visibleInCat++;
      });
      block.classList.toggle('hidden', visibleInCat === 0);
    });
  }

  document.querySelectorAll('[data-qcat]').forEach(chip => {
    chip.addEventListener('click', () => {
      activeCat = chip.dataset.qcat;
      document.querySelectorAll('[data-qcat]').forEach(c => c.classList.toggle('active', c === chip));
      applyQaFilter();
    });
  });
  filterInput?.addEventListener('input', applyQaFilter);
}

// ============================================================================
// View 4: INTERVIEW Q&A HUB (Grouped by All 5 Tracks!)
// ============================================================================
function renderInterviewHub() {
  setGuideAccent('#7C3AED');
  setActiveTopNav('interview');
  document.title = `Interview Q&A Hub — ${state.manifest.totals.questions} Questions | Java & AI Hub`;

  const { tracks, guides, totals } = state.manifest;
  const sectionsHtml = tracks.map(tr => {
    const iqGuides = guides.filter(g => g.trackId === tr.id && g.questionCount > 0);
    if (!iqGuides.length) return '';
    const cards = iqGuides.map(g => {
      const iqTopic = g.modules.flatMap(m => m.topics).find(t => t.isInterview);
      const slug = iqTopic ? iqTopic.slug : g.firstSlug;
      return `
        <a href="#/guide/${g.id}/${slug}" class="hub-card" style="--guide-accent:${g.accent};--guide-soft:${g.accent}1A;--guide-border:${g.accent}45">
          <div class="guide-card-top" style="margin-bottom:4px">
            <div class="guide-icon-box">${icon(g.icon, 20)}</div>
            <span class="badge badge-accent">${g.questionCount} Q&amp;As</span>
          </div>
          <h3 style="margin:0;font-family:var(--font-display);font-size:17px">${escapeHtml(g.shortTitle)}</h3>
          <p style="margin:0;font-size:13.3px;color:var(--text-secondary);flex:1">Grouped accordions with search, code examples, and quick revision notes.</p>
          <span style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:var(--guide-accent)">Open Q&amp;As ${icon('arrow-right', 14)}</span>
        </a>
      `;
    }).join('');
    return `
      <section class="iq-track-section">
        <h2 class="iq-track-heading">
          <span class="iq-track-dot" style="background:${tr.accent}"></span>
          <span>${escapeHtml(tr.title)}</span>
          <span class="badge">${tr.questionCount} Q&amp;As</span>
        </h2>
        <div class="hub-grid">${cards}</div>
      </section>
    `;
  }).join('');

  document.getElementById('app').innerHTML = `
    <div class="subpage-container view-enter">
      <div class="subpage-head">
        <div class="hero-badge">${icon('help-circle', 14)} ${totals.questions} Curated Questions Across 7 Tracks</div>
        <h1>Interview Preparation Hub</h1>
        <p>Practice every frequently asked interview question across Core Java, SQL, Hibernate, Advanced Java, and Generative AI.</p>
      </div>
      ${sectionsHtml}
    </div>
  `;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================================
// View 5: BOOKMARKS
// ============================================================================
function renderBookmarks() {
  setGuideAccent('#D97706');
  setActiveTopNav('bookmarks');
  document.title = 'Saved Bookmarks | Java & AI Hub';

  const bms = state.progress.bookmarks;
  const content = bms.length
    ? `<div class="hub-grid">${bms.map(b => `
        <div class="hub-card" style="--guide-accent:${b.accent};--guide-border:${b.accent}45">
          <div class="guide-card-top" style="margin-bottom:0">
            <span class="badge" style="color:${b.accent};background:${b.accent}1A;border-color:${b.accent}35">${escapeHtml(b.guideTitle)} · #${escapeHtml(b.label)}</span>
            <button type="button" class="icon-btn" style="width:30px;height:30px" data-remove-bm="${b.guideId}::${b.slug}" title="Remove bookmark">${icon('x', 15)}</button>
          </div>
          <a href="#/guide/${b.guideId}/${b.slug}" style="font-family:var(--font-display);font-weight:700;font-size:16.5px;color:var(--text)">${escapeHtml(b.title)}</a>
          <a href="#/guide/${b.guideId}/${b.slug}" style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:${b.accent}">Open topic ${icon('arrow-right', 14)}</a>
        </div>
      `).join('')}</div>`
    : `<div class="empty-state">
        ${icon('bookmark', 34)}
        <h3>No bookmarks yet</h3>
        <p>Click <strong>Bookmark</strong> on any topic while reading to save it here for quick revision before interviews.</p>
        <a href="#/" class="btn-primary" style="margin-top:14px">Explore All 7 Tracks</a>
      </div>`;

  document.getElementById('app').innerHTML = `
    <div class="subpage-container view-enter">
      <div class="subpage-head">
        <h1>Saved Bookmarks</h1>
        <p>Your pinned topics across all 7 study tracks stored locally in this browser.</p>
      </div>
      ${content}
    </div>
  `;

  document.querySelectorAll('[data-remove-bm]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [gid, sl] = btn.dataset.removeBm.split('::');
      state.progress.bookmarks = state.progress.bookmarks.filter(b => !(b.guideId === gid && b.slug === sl));
      saveProgress();
      renderBookmarks();
      showToast('Bookmark removed');
    });
  });

  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================================
// Global Search Command Palette (Ctrl+K across all 1,515 entries)
// ============================================================================
async function openSearchModal() {
  const modal = document.getElementById('search-modal');
  const input = document.getElementById('global-search-input');
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  input.focus();
  await fetchSearchIndex();
  runGlobalSearch();
}

function closeSearchModal() {
  document.getElementById('search-modal').classList.add('hidden');
  document.body.style.overflow = '';
}

function runGlobalSearch() {
  const input = document.getElementById('global-search-input');
  const container = document.getElementById('search-results');
  const countEl = document.getElementById('search-count');
  if (!state.searchIndex) return;

  const rawQ = (input.value || '').trim().toLowerCase();
  const terms = rawQ.split(/\s+/).filter(Boolean);

  let results = state.searchIndex.filter(item => {
    if (state.searchFilter === 'topic' && item.k === 'question') return false;
    if (state.searchFilter === 'question' && item.k !== 'question') return false;
    if (!terms.length) return item.k === 'topic';
    const hay = `${item.t} ${item.gt} ${item.tr || ''} ${item.p || ''} ${item.sub || ''}`.toLowerCase();
    return terms.every(tm => hay.includes(tm));
  });

  if (terms.length) {
    results.sort((a, b) => {
      const at = a.t.toLowerCase();
      const bt = b.t.toLowerCase();
      const aScore = (at.includes(rawQ) ? 10 : 0) + (at.startsWith(rawQ) ? 5 : 0) + (a.k === 'topic' ? 2 : 0);
      const bScore = (bt.includes(rawQ) ? 10 : 0) + (bt.startsWith(rawQ) ? 5 : 0) + (b.k === 'topic' ? 2 : 0);
      return bScore - aScore;
    });
  }

  countEl.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;
  const shown = results.slice(0, 45);
  state.searchMatches = shown;
  state.searchSelectedIdx = 0;

  if (!shown.length) {
    container.innerHTML = `<div style="padding:36px 20px;text-align:center;color:var(--text-muted);font-size:14px">No matches found for "<strong>${escapeHtml(input.value)}</strong>"</div>`;
    return;
  }

  container.innerHTML = shown.map((r, i) => `
    <button type="button" class="search-result-item ${i === 0 ? 'selected' : ''}" data-sr-idx="${i}">
      <span class="sr-badge" style="background:${r.ac}">${escapeHtml(r.l)}</span>
      <span class="sr-body">
        <div class="sr-meta">
          <strong style="color:${r.ac}">${escapeHtml(r.tr || '')}</strong>
          <span>›</span>
          <span>${escapeHtml(r.gt)}</span>
          <span>·</span>
          <span>${r.k === 'question' ? 'Interview Q&amp;A' : r.k === 'interview' ? 'Interview Set' : 'Topic'}</span>
        </div>
        <div class="sr-title">${escapeHtml(r.t)}</div>
        ${r.p ? `<div class="sr-snippet">${escapeHtml(r.p)}</div>` : ''}
      </span>
    </button>
  `).join('');

  container.querySelectorAll('.search-result-item').forEach(btn => {
    btn.addEventListener('click', () => openSearchResult(parseInt(btn.dataset.srIdx, 10)));
  });
}

function openSearchResult(idx) {
  const item = state.searchMatches[idx];
  if (!item) return;
  closeSearchModal();
  const qSuffix = item.qid ? `?q=${encodeURIComponent(item.qid)}` : '';
  location.hash = `#/guide/${item.g}/${item.s}${qSuffix}`;
}

// ============================================================================
// Mobile Sidebar Helpers & Hash Router
// ============================================================================
function toggleMobileSidebar() {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  if (!sb) return;
  const open = sb.classList.toggle('open');
  bd?.classList.toggle('open', open);
  document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', String(open));
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('open');
  document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');
}

function handleRoute() {
  if (!getCurrentUser()) {
    closeSearchModal();
    closeDiagramModal();
    closeMobileSidebar();
    showAuthGate(onAuthenticated);
    return;
  }
  const rawHash = location.hash || '#/';
  const [pathPart, queryPart] = rawHash.slice(1).split('?');
  const params = new URLSearchParams(queryPart || '');
  const segs = pathPart.split('/').filter(Boolean);

  const mmb = document.getElementById('mobile-menu-btn');
  if (mmb) mmb.style.visibility = segs[0] === 'guide' ? 'visible' : 'hidden';

  if (segs[0] === 'guide' && segs[1]) {
    renderGuideTopic(segs[1], segs[2] || '', params.get('q'));
  } else if (segs[0] === 'track' && segs[1]) {
    renderTrackPage(segs[1]);
  } else if (segs[0] === 'interview-hub') {
    renderInterviewHub();
  } else if (segs[0] === 'bookmarks') {
    renderBookmarks();
  } else {
    renderHome();
  }
}

// ============================================================================
// App Initialization
// ============================================================================
async function init() {
  document.getElementById('brand-mark').innerHTML = brandLogo(34);
  document.getElementById('search-trigger-icon').innerHTML = icon('search', 15);
  document.getElementById('search-modal-icon').innerHTML = icon('search', 18);
  document.getElementById('mobile-menu-btn').innerHTML = icon('menu', 20);
  document.getElementById('diagram-close-btn').innerHTML = icon('x', 19);
  document.getElementById('scroll-top-btn').innerHTML = icon('arrow-up', 18);

  const themeBtn = document.getElementById('theme-toggle');
  const syncThemeIcon = () => {
    themeBtn.innerHTML = icon(getCurrentTheme() === 'dark' ? 'sun' : 'moon', 18);
  };
  syncThemeIcon();

  themeBtn.addEventListener('click', () => {
    const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('cjh_theme', next); } catch {}
    syncThemeIcon();
    renderMermaidBlocks(document, true);
  });

  const curFont = document.documentElement.getAttribute('data-fontsize') || 'md';
  document.querySelectorAll('.font-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.font === curFont);
    btn.addEventListener('click', () => {
      const f = btn.dataset.font;
      document.documentElement.setAttribute('data-fontsize', f);
      try { localStorage.setItem('cjh_fontsize', f); } catch {}
      document.querySelectorAll('.font-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.getElementById('mobile-menu-btn').addEventListener('click', toggleMobileSidebar);
  document.getElementById('global-search-trigger').addEventListener('click', openSearchModal);
  document.getElementById('search-modal').addEventListener('click', (e) => {
    if (e.target.id === 'search-modal') closeSearchModal();
  });
  document.getElementById('global-search-input').addEventListener('input', runGlobalSearch);
  document.querySelectorAll('[data-sfilter]').forEach(chip => {
    chip.addEventListener('click', () => {
      state.searchFilter = chip.dataset.sfilter;
      document.querySelectorAll('[data-sfilter]').forEach(c => c.classList.toggle('active', c === chip));
      runGlobalSearch();
    });
  });

  document.getElementById('diagram-close-btn').addEventListener('click', closeDiagramModal);
  document.getElementById('diagram-modal').addEventListener('click', (e) => {
    if (e.target.id === 'diagram-modal') closeDiagramModal();
  });
  document.getElementById('diagram-zoom-in').addEventListener('click', () => {
    state.diagramZoom = Math.min(2.6, +(state.diagramZoom + 0.25).toFixed(2));
    applyDiagramZoom();
  });
  document.getElementById('diagram-zoom-out').addEventListener('click', () => {
    state.diagramZoom = Math.max(0.5, +(state.diagramZoom - 0.25).toFixed(2));
    applyDiagramZoom();
  });
  document.getElementById('diagram-zoom-reset').addEventListener('click', () => {
    state.diagramZoom = 1;
    applyDiagramZoom();
  });

  document.addEventListener('keydown', (e) => {
    if (!getCurrentUser()) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearchModal();
      return;
    }
    if (e.key === 'Escape') {
      closeSearchModal();
      closeDiagramModal();
      closeMobileSidebar();
      return;
    }
    const searchOpen = !document.getElementById('search-modal').classList.contains('hidden');
    if (searchOpen && state.searchMatches.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.searchSelectedIdx = Math.min(state.searchMatches.length - 1, state.searchSelectedIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.searchSelectedIdx = Math.max(0, state.searchSelectedIdx - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        openSearchResult(state.searchSelectedIdx);
        return;
      } else return;
      document.querySelectorAll('.search-result-item').forEach((el, i) => {
        const sel = i === state.searchSelectedIdx;
        el.classList.toggle('selected', sel);
        if (sel) el.scrollIntoView({ block: 'nearest' });
      });
    }
  });

  const progressBar = document.getElementById('reading-progress');
  const scrollTopBtn = document.getElementById('scroll-top-btn');
  scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  window.addEventListener('scroll', () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    const pct = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;
    progressBar.style.width = `${pct}%`;
    scrollTopBtn.classList.toggle('visible', window.scrollY > 420);
  }, { passive: true });

  try {
    await fetchManifest();
    updateBookmarkBadge();
    window.addEventListener('hashchange', handleRoute);
    const user = getCurrentUser();
    if (user) {
      onAuthenticated(user);
    } else {
      showAuthGate(onAuthenticated);
    }
  } catch (err) {
    document.documentElement.classList.remove('auth-prelock');
    document.body.classList.remove('auth-locked');
    document.getElementById('app').innerHTML = `
      <div class="subpage-container">
        <div class="empty-state">
          <h3>Could not load study data</h3>
          <p>Please open this website via a local HTTP server (for example: <code>python -m http.server</code>) so browser fetch requests can load <code>data/manifest.json</code>.</p>
          <p style="font-size:12px;margin-top:8px">${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
  }
}

let memberOutsideBound = false;
function mountMemberMenu(user) {
  const slot = document.getElementById('member-slot');
  if (!slot || !user) return;
  slot.innerHTML = renderMemberMenuHTML(user, state.progress.completed.size, state.progress.bookmarks.length);
  const btn = document.getElementById('member-avatar-btn');
  const dd = document.getElementById('member-dropdown');
  const signOutBtn = document.getElementById('member-signout-btn');

  btn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dd.classList.contains('hidden');
    if (isHidden) {
      const nums = dd.querySelectorAll('.member-dd-stats strong');
      if (nums[0]) nums[0].textContent = String(state.progress.completed.size);
      if (nums[1]) nums[1].textContent = String(state.progress.bookmarks.length);
    }
    dd.classList.toggle('hidden', !isHidden);
    btn.setAttribute('aria-expanded', String(isHidden));
  });

  if (!memberOutsideBound) {
    memberOutsideBound = true;
    document.addEventListener('click', (e) => {
      const s = document.getElementById('member-slot');
      if (s && !s.contains(e.target)) {
        document.getElementById('member-dropdown')?.classList.add('hidden');
        document.getElementById('member-avatar-btn')?.setAttribute('aria-expanded', 'false');
      }
    });
  }

  signOutBtn?.addEventListener('click', () => {
    signOut();
    slot.innerHTML = '';
    showToast('Signed out securely');
    showAuthGate(onAuthenticated);
  });
}

function onAuthenticated(user) {
  document.documentElement.classList.remove('auth-prelock');
  mountMemberMenu(user);
  handleRoute();
}

init();
