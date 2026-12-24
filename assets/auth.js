// Member Authentication Module — Split-screen layout:
// Left: clean studio 3D artwork showcase | Right: focused Sign In / Create Account form.
// Uses salted Web Crypto SHA-256 hashing + localStorage registry (swap here for Supabase/Firebase/Clerk later).

import { icon, brandLogo } from './icons.js?v=20261224a';

const USERS_KEY = 'cjh_auth_users_v1';
const SESSION_KEY = 'cjh_auth_session_v1';

function loadUsers() {
  try {
    const arr = JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function generateSalt() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

async function hashPassword(password, salt) {
  const enc = new TextEncoder().encode(`${salt}::${password}`);
  if (crypto.subtle && crypto.subtle.digest) {
    const hash = await crypto.subtle.digest('SHA-256', enc);
    return bytesToHex(hash);
  }
  let h = 5381;
  const s = `${salt}::${password}`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(16, '0');
}

export function getCurrentUser() {
  try {
    const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!s) return null;
    const parsed = JSON.parse(s);
    return parsed && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

function setSession(user, remember) {
  const payload = JSON.stringify({
    name: user.name,
    email: user.email,
    initials: getInitials(user.name),
    signedInAt: Date.now(),
  });
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  if (remember) localStorage.setItem(SESSION_KEY, payload);
  else sessionStorage.setItem(SESSION_KEY, payload);
}

export function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}

function getInitials(name) {
  return (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() || '')
    .join('') || 'U';
}

function evaluateStrength(pw) {
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { pct: 25, label: 'Weak', color: '#DC2626' };
  if (score <= 2) return { pct: 50, label: 'Fair', color: '#D97706' };
  if (score <= 3) return { pct: 75, label: 'Good', color: '#0D9488' };
  return { pct: 100, label: 'Strong', color: '#059669' };
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function showAuthGate(onSuccess) {
  document.getElementById('auth-gate')?.remove();
  document.documentElement.classList.remove('auth-prelock');
  document.body.classList.add('auth-locked');

  let mode = 'signin';
  const curTheme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

  const gate = document.createElement('div');
  gate.id = 'auth-gate';
  gate.className = 'auth-gate';
  gate.setAttribute('role', 'dialog');
  gate.setAttribute('aria-modal', 'true');
  gate.setAttribute('aria-label', 'Member sign in');

  gate.innerHTML = `
    <div class="auth-split">
      <!-- Left: Studio 3D Artwork Showcase -->
      <aside class="auth-visual" aria-hidden="true">
        <div class="auth-visual-brand">
          ${brandLogo(36)}
          <div>
            <strong>JFS 60 Notes</strong>
            <span>Java Full-Stack &amp; AI Portal</span>
          </div>
        </div>

        <div class="auth-visual-art">
          <img src="assets/auth-hero-3d.jpg" alt="3D glass code blocks and database workspace" class="auth-3d-img">
        </div>

        <div class="auth-visual-copy">
          <blockquote class="auth-quote">
            <span class="auth-quote-mark" aria-hidden="true">“</span>
            <p>First, solve the problem. Then, write the code.</p>
            <cite>— John Johnson</cite>
          </blockquote>
          <div class="auth-visual-stats">
            <span><strong>7</strong> Tracks</span>
            <span><strong>731</strong> Topics</span>
            <span><strong>282</strong> Code Apps</span>
            <span><strong>889</strong> Q&amp;As</span>
          </div>
        </div>
      </aside>

      <!-- Right: Clean Sign In / Create Account Panel -->
      <main class="auth-panel">
        <div class="auth-panel-top">
          <div class="auth-mobile-brand">
            ${brandLogo(32)}
            <strong>JFS 60 Notes</strong>
          </div>
          <button type="button" id="auth-theme-btn" class="auth-theme-btn" aria-label="Toggle light or dark theme" title="Toggle theme">
            ${icon(curTheme() === 'dark' ? 'sun' : 'moon', 17)}
          </button>
        </div>

        <div class="auth-form-wrap">
          <div class="auth-head">
            <h1 id="auth-title">Welcome back</h1>
            <p id="auth-subtitle">Sign in to access your study tracks, class notes &amp; code apps.</p>
          </div>

          <div class="auth-tabs" role="tablist">
            <div class="auth-tab-bg" id="auth-tab-bg"></div>
            <button type="button" class="auth-tab active" data-mode="signin" role="tab" aria-selected="true">Sign In</button>
            <button type="button" class="auth-tab" data-mode="signup" role="tab" aria-selected="false">Create Account</button>
          </div>

          <div id="auth-error" class="auth-alert hidden" role="alert"></div>

          <form id="auth-form" class="auth-form" novalidate>
            <div class="auth-field" id="field-name" hidden>
              <label for="auth-name">Full name</label>
              <div class="auth-input-wrap">
                ${icon('user', 16)}
                <input type="text" id="auth-name" placeholder="Your full name" autocomplete="name">
              </div>
            </div>

            <div class="auth-field">
              <label for="auth-email">Email address</label>
              <div class="auth-input-wrap">
                ${icon('mail', 16)}
                <input type="email" id="auth-email" placeholder="you@example.com" autocomplete="email" required>
              </div>
            </div>

            <div class="auth-field">
              <label for="auth-password">Password</label>
              <div class="auth-input-wrap">
                ${icon('lock', 16)}
                <input type="password" id="auth-password" placeholder="Enter your password" autocomplete="current-password" required>
                <button type="button" class="auth-eye-btn" data-toggle-pw="auth-password" aria-label="Show password">${icon('eye', 16)}</button>
              </div>
              <div id="pw-strength" class="pw-strength hidden">
                <div class="pw-strength-track"><div id="pw-strength-fill" class="pw-strength-fill"></div></div>
                <span id="pw-strength-label">Weak</span>
              </div>
            </div>

            <div class="auth-field" id="field-confirm" hidden>
              <label for="auth-confirm">Confirm password</label>
              <div class="auth-input-wrap">
                ${icon('lock', 16)}
                <input type="password" id="auth-confirm" placeholder="Re-enter your password" autocomplete="new-password">
                <button type="button" class="auth-eye-btn" data-toggle-pw="auth-confirm" aria-label="Show password">${icon('eye', 16)}</button>
              </div>
            </div>

            <label class="auth-check">
              <input type="checkbox" id="auth-remember" checked>
              <span>Keep me signed in</span>
            </label>

            <button type="submit" id="auth-submit" class="auth-submit">
              <span id="auth-submit-text">Sign In</span>
              ${icon('arrow-right', 16)}
            </button>
          </form>

          <p class="auth-switch-hint">
            <span id="auth-switch-prompt">New to JFS 60 Notes?</span>
            <button type="button" id="auth-switch-link" class="auth-link-btn">Create an account</button>
          </p>
        </div>

        <div class="auth-panel-foot">Members-only study workspace · Java 21 &amp; MySQL 9.7</div>
      </main>
    </div>
  `;

  document.body.appendChild(gate);

  const authThemeBtn = document.getElementById('auth-theme-btn');
  authThemeBtn.addEventListener('click', () => {
    const next = curTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('cjh_theme', next); } catch {}
    authThemeBtn.innerHTML = icon(next === 'dark' ? 'sun' : 'moon', 17);
    const mainThemeBtn = document.getElementById('theme-toggle');
    if (mainThemeBtn) mainThemeBtn.innerHTML = icon(next === 'dark' ? 'sun' : 'moon', 18);
  });

  const errorEl = document.getElementById('auth-error');
  const pwInput = document.getElementById('auth-password');
  const pwStrengthWrap = document.getElementById('pw-strength');
  const pwStrengthFill = document.getElementById('pw-strength-fill');
  const pwStrengthLabel = document.getElementById('pw-strength-label');

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }
  function clearError() {
    errorEl.classList.add('hidden');
    errorEl.textContent = '';
  }

  function setMode(next) {
    mode = next;
    clearError();
    const isUp = mode === 'signup';
    document.getElementById('auth-tab-bg').style.transform = isUp ? 'translateX(100%)' : 'translateX(0)';
    gate.querySelectorAll('.auth-tab').forEach(b => {
      const active = b.dataset.mode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.getElementById('field-name').hidden = !isUp;
    document.getElementById('field-confirm').hidden = !isUp;
    pwStrengthWrap.classList.toggle('hidden', !isUp || !pwInput.value);
    pwInput.autocomplete = isUp ? 'new-password' : 'current-password';
    pwInput.placeholder = isUp ? 'Create a password (min 6 chars)' : 'Enter your password';
    document.getElementById('auth-title').textContent = isUp ? 'Create your account' : 'Welcome back';
    document.getElementById('auth-subtitle').textContent = isUp
      ? 'Sign up to unlock all 7 tracks, class notes & examples.'
      : 'Sign in to access your study tracks, class notes & code apps.';
    document.getElementById('auth-submit-text').textContent = isUp ? 'Create Account' : 'Sign In';
    document.getElementById('auth-switch-prompt').textContent = isUp ? 'Already have an account?' : 'New to JFS 60 Notes?';
    document.getElementById('auth-switch-link').textContent = isUp ? 'Sign in' : 'Create an account';
  }

  gate.querySelectorAll('.auth-tab').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });
  document.getElementById('auth-switch-link').addEventListener('click', () => {
    setMode(mode === 'signin' ? 'signup' : 'signin');
  });

  gate.querySelectorAll('[data-toggle-pw]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.dataset.togglePw);
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.innerHTML = icon(show ? 'eye-off' : 'eye', 16);
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  pwInput.addEventListener('input', () => {
    if (mode !== 'signup') return;
    if (!pwInput.value) { pwStrengthWrap.classList.add('hidden'); return; }
    const st = evaluateStrength(pwInput.value);
    pwStrengthWrap.classList.remove('hidden');
    pwStrengthFill.style.width = `${st.pct}%`;
    pwStrengthFill.style.background = st.color;
    pwStrengthLabel.textContent = st.label;
    pwStrengthLabel.style.color = st.color;
  });

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();
    const submitBtn = document.getElementById('auth-submit');
    const name = (document.getElementById('auth-name').value || '').trim();
    const email = (document.getElementById('auth-email').value || '').trim().toLowerCase();
    const password = pwInput.value || '';
    const confirm = document.getElementById('auth-confirm').value || '';
    const remember = document.getElementById('auth-remember').checked;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return showError('Please enter a valid email address.');
    }
    if (password.length < 6) {
      return showError('Password must be at least 6 characters.');
    }

    submitBtn.disabled = true;
    const origText = document.getElementById('auth-submit-text').textContent;
    document.getElementById('auth-submit-text').textContent = mode === 'signup' ? 'Creating…' : 'Signing in…';

    try {
      const users = loadUsers();
      if (mode === 'signup') {
        if (name.length < 2) throw new Error('Please enter your full name.');
        if (password !== confirm) throw new Error('Passwords do not match.');
        if (users.some(u => u.email === email)) {
          throw new Error('An account with this email already exists. Please sign in.');
        }
        const salt = generateSalt();
        const passwordHash = await hashPassword(password, salt);
        const newUser = { name, email, salt, passwordHash, createdAt: Date.now() };
        users.push(newUser);
        saveUsers(users);
        setSession(newUser, remember);
        closeGateAndEnter(newUser);
      } else {
        const found = users.find(u => u.email === email);
        if (!found) {
          throw new Error('No account found for this email. Switch to Create Account.');
        }
        const attempt = await hashPassword(password, found.salt);
        if (attempt !== found.passwordHash) {
          throw new Error('Incorrect password. Please try again.');
        }
        setSession(found, remember);
        closeGateAndEnter(found);
      }
    } catch (err) {
      showError(err.message || 'Could not sign in.');
      submitBtn.disabled = false;
      document.getElementById('auth-submit-text').textContent = origText;
    }
  });

  function closeGateAndEnter(user) {
    gate.classList.add('auth-exit');
    setTimeout(() => {
      gate.remove();
      document.body.classList.remove('auth-locked');
      onSuccess(user);
    }, 240);
  }
}

export function renderMemberMenuHTML(user, completedCount, bookmarkCount) {
  return `
    <div class="member-menu-wrap" id="member-menu-wrap">
      <button type="button" class="member-avatar-btn" id="member-avatar-btn" aria-expanded="false" title="${esc(user.name)}">
        <span class="member-avatar">${esc(user.initials || getInitials(user.name))}</span>
      </button>
      <div class="member-dropdown hidden" id="member-dropdown" role="menu">
        <div class="member-dd-head">
          <span class="member-avatar lg">${esc(user.initials || getInitials(user.name))}</span>
          <div class="member-dd-info">
            <strong>${esc(user.name)}</strong>
            <span>${esc(user.email)}</span>
          </div>
        </div>
        <div class="member-dd-stats">
          <div><strong>${completedCount}</strong><span>Completed</span></div>
          <div><strong>${bookmarkCount}</strong><span>Saved</span></div>
        </div>
        <button type="button" class="member-dd-signout" id="member-signout-btn" role="menuitem">
          ${icon('log-out', 15)} <span>Sign Out</span>
        </button>
      </div>
    </div>
  `;
}
