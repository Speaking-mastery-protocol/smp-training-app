const CFG = window.SMP_CONFIG;
const APPS = [['vocab', 'Vocab', 'Vocab Expansion Training'], ['pron', 'Pronunciation', 'Pronunciation Training']];
const S = { token: null, me: null, themes: [], tab: 'hub', sub: 'assign', selMgr: null };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const roleLabel = r => ({ learner: 'Learner', manager: 'Manager', super_admin: 'Super admin' }[r] || r);
const logo = cls => `<img class="${cls || 'logo'}" src="${CFG.LOGO_URL}" alt="Speaking Mastery Protocol">`;

const store = {
  get() { try { return localStorage.getItem('smp_token'); } catch (e) { return null; } },
  set(v) { try { v ? localStorage.setItem('smp_token', v) : localStorage.removeItem('smp_token'); } catch (e) {} }
};

let busyCount = 0;
function busy(d) { busyCount += d; $('#gear').hidden = busyCount <= 0; }

// Every server call is a POST with a plain-text body, which avoids a CORS preflight.
async function call(fn, ...args) {
  busy(1);
  try {
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn, args })
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'Something went wrong.');
    return out.data;
  } catch (e) {
    if (e instanceof TypeError) throw new Error('Could not reach the server. Check your connection and try again.');
    throw e;
  } finally {
    busy(-1);
  }
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3500);
}
function restricted() {
  $('#restricted').hidden = false;
  clearTimeout(restricted.h); restricted.h = setTimeout(() => $('#restricted').hidden = true, 4000);
}
function applyTheme(t) {
  const s = document.documentElement.style;
  s.setProperty('--primary', t.primary);
  s.setProperty('--secondary', t.secondary);
  s.setProperty('--accent', t.accent);
  document.body.style.setProperty('--bg', t.bg ? `url("${CFG.BG_URL}")` : 'none');
}
function formObj(f) {
  const o = {};
  new FormData(f).forEach((v, k) => { if (k !== 'app') o[k] = v; });
  o.apps = [...f.querySelectorAll('input[name=app]:checked')].map(i => i.value);
  return o;
}

// ---------- Boot and login ----------
async function boot() {
  const t = store.get();
  if (!t) return showLogin();
  S.token = t;
  try {
    const r = await call('api_me', t);
    S.me = r.me; S.themes = r.themes;
    await render();
  } catch (e) {
    store.set(null); S.token = null; showLogin(e.message);
  }
}

function showLogin(msg = '') {
  applyTheme({ primary: '#1B2413', secondary: '#3D4B2B', accent: '#D4AF61', bg: true });
  $('#app').innerHTML = `
    <section class="panel narrow">
      ${logo('logo-login')}
      <h1 style="text-align:center">Sign in</h1>
      <form id="loginForm">
        <label>Username<input id="lu" autocomplete="username" required></label>
        <label>5-digit code<input id="lc" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="current-password" required></label>
        <button type="submit">Sign in</button>
        <p class="err">${esc(msg)}</p>
      </form>
    </section>`;
}

// ---------- Render ----------
async function render() {
  const me = S.me;
  const tabs = [['hub', 'Hub'], ['theme', 'My theme']];
  if (me.role === 'manager') tabs.push(['manager', 'Learners']);
  if (me.role === 'super_admin') tabs.push(['admin', 'Admin']);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'hub';
  applyTheme(me.theme);
  $('#app').innerHTML = `
    <header class="top">
      <div>${logo()}<span class="muted">${esc(me.display_name)} · ${esc(roleLabel(me.role))}</span></div>
      <button class="ghost" id="logout">Sign out</button>
    </header>
    <nav class="tabbar">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
    <main class="wrap" id="view"></main>`;
  $('#view').innerHTML = await viewFor(S.tab);
}

async function refresh() {
  const r = await call('api_me', S.token);
  S.me = r.me; S.themes = r.themes;
  await render();
}

async function viewFor(tab) {
  if (tab === 'hub') return hubView();
  if (tab === 'theme') return themeView();
  if (tab === 'manager') return managerView(await call('api_directory', S.token));
  if (tab === 'admin') return adminView(await call('api_directory', S.token));
  return '';
}

function hubView() {
  return `<section class="panel"><h2>Hub</h2><p class="muted">Choose an app to open.</p>
    <div class="gallery">${APPS.map(([k, , n]) => `
      <button class="card" data-act="open" data-app="${k}">
        <b>${esc(n)}</b><span class="muted">${S.me.apps.includes(k) ? 'Available' : 'No access'}</span>
      </button>`).join('')}</div></section>`;
}

function themeCard(t, targetId, selectedId) {
  return `<button class="card ${selectedId === t.id ? 'sel' : ''}" style="background:${t.primary};border-color:${t.accent}"
      data-act="theme" data-target="${esc(targetId)}" data-id="${esc(t.id)}" ${S.me.canChangeTheme ? '' : 'disabled'}>
      <div class="sw"><i style="background:${t.primary}"></i><i style="background:${t.secondary}"></i><i style="background:${t.accent}"></i></div>
      <b>${esc(t.name)}</b></button>`;
}

function themeView() {
  const me = S.me;
  const note = me.canChangeTheme ? '' : `<p class="err">Theme changes are turned off for your account. You are seeing SMP Theme.</p>`;
  const cur = me.theme;
  return `<section class="panel"><h2>My theme</h2>${note}
    <div class="gallery">${S.themes.map(t => themeCard(t, me.user_id, cur.id)).join('')}</div>
    <h2 style="margin-top:18px">Custom colours</h2>
    <form id="customForm" data-target="${esc(me.user_id)}" class="row" style="align-items:flex-end">
      ${['primary', 'secondary', 'accent'].map(k => `
        <label style="flex:1;min-width:150px">${k[0].toUpperCase() + k.slice(1)} HEX
          <input name="${k}" value="${esc(cur[k])}" pattern="#[0-9A-Fa-f]{6}" required ${me.canChangeTheme ? '' : 'disabled'}></label>`).join('')}
      <button type="submit" ${me.canChangeTheme ? '' : 'disabled'}>Apply custom colours</button>
    </form></section>`;
}

function appBoxes(u) {
  return `<div class="apps" data-appcard="${esc(u.user_id)}">${APPS.map(([k, short]) =>
    `<label><input type="checkbox" data-appbox value="${k}" ${u.apps.includes(k) ? 'checked' : ''}>${short}</label>`).join('')}</div>`;
}

function learnerCard(u) {
  const active = u.active;
  return `<div class="card">
    <b>${esc(u.display_name)}</b>
    <span class="muted">@${esc(u.username)} · ${active ? 'Active' : 'Inactive'}</span>
    <label>Theme<select data-learner-theme="${esc(u.user_id)}">${S.themes.map(t =>
      `<option value="${esc(t.id)}" ${u.theme_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    ${S.me.role === 'super_admin' ? appBoxes(u) : ''}
    <div class="row">
      <button class="ghost" data-act="toggleLearner" data-id="${esc(u.user_id)}" data-active="${active ? '1' : '0'}">${active ? 'Deactivate' : 'Reactivate'}</button>
      <button class="ghost" data-act="resetCode" data-id="${esc(u.user_id)}">Reset code</button>
      <button class="danger" data-act="delLearner" data-id="${esc(u.user_id)}">Delete</button>
    </div></div>`;
}

function managerView(d) {
  const apps = S.me.apps.map(a => a === 'vocab' ? 'Vocab' : 'Pronunciation').join(', ') || 'none';
  return `<section class="panel"><h2>New learner</h2>
      <p class="muted">Learners get the same app access as you: ${esc(apps)}.</p>
      <form id="learnerForm" class="row" style="align-items:flex-end">
        <label style="flex:1;min-width:160px">Username<input name="username" required></label>
        <label style="flex:1;min-width:160px">Display name<input name="display_name"></label>
        <label style="flex:1;min-width:120px">5-digit code<input name="code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></label>
        <button type="submit">Create learner</button>
      </form></section>
    <section class="panel"><h2>My learners (${d.learners.length})</h2>
      ${d.learners.length ? `<div class="gallery">${d.learners.map(learnerCard).join('')}</div>` : '<p class="muted">No learners yet.</p>'}
    </section>`;
}

function adminView(d) {
  const subs = [['assign', 'Assign'], ['managers', 'Managers']];
  const body = S.sub === 'assign' ? assignView(d) : managersView(d);
  return `<nav class="tabbar">${subs.map(([k, l]) => `<button data-sub="${k}" class="${S.sub === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
    <div style="margin-top:16px">${body}</div>`;
}

function assignView(d) {
  const count = id => d.learners.filter(l => String(l.manager_id) === String(id)).length;
  const opts = d.managers.filter(m => m.active).map(m => `<option value="${esc(m.user_id)}">${esc(m.display_name)}</option>`).join('');
  return `<div class="kanban">
    <section class="panel" data-drop="">
      <h2>Unassigned Learners (${d.unassigned.length})</h2>
      <p class="muted">Drag a learner onto a manager, or use the dropdown.</p>
      <div class="gallery" style="grid-template-columns:1fr">${d.unassigned.map(u => `
        <div class="card" draggable="true" data-drag="${esc(u.user_id)}">
          <b>${esc(u.display_name)}</b><span class="muted">@${esc(u.username)}</span>
          ${appBoxes(u)}
          <select data-assign="${esc(u.user_id)}"><option value="">Assign to…</option>${opts}</select>
        </div>`).join('') || '<p class="muted">Nobody is waiting for a manager.</p>'}</div>
    </section>
    <section class="panel">
      <h2>Managers</h2>
      <p class="muted">Drop a learner here to assign.</p>
      <div class="gallery" style="grid-template-columns:1fr">${d.managers.map(m => `
        <div class="card" data-drop="${esc(m.user_id)}">
          <b>${esc(m.display_name)}</b>
          <span class="muted">${count(m.user_id)} learner${count(m.user_id) === 1 ? '' : 's'} · ${m.active ? 'Active' : 'Inactive'}</span>
        </div>`).join('') || '<p class="muted">No managers yet.</p>'}</div>
    </section></div>`;
}

function managerCard(m, learners) {
  const n = learners.filter(l => String(l.manager_id) === String(m.user_id)).length;
  return `<div class="card">
    <b>${esc(m.display_name)}</b>
    <span class="muted">@${esc(m.username)} · ${n} learner${n === 1 ? '' : 's'} · ${m.active ? 'Active' : 'Inactive'}</span>
    ${appBoxes(m)}
    <label>Theme permission<select data-perm="${esc(m.user_id)}">
      <option value="Yes" ${m.theme_permission === 'Yes' ? 'selected' : ''}>Yes</option>
      <option value="No" ${m.theme_permission === 'Yes' ? '' : 'selected'}>No</option></select></label>
    <div class="row">
      <button class="ghost" data-act="selMgr" data-id="${esc(m.user_id)}">Learners</button>
      <button class="ghost" data-act="toggleMgr" data-id="${esc(m.user_id)}" data-active="${m.active ? '1' : '0'}" data-all="0">${m.active ? 'Deactivate' : 'Reactivate'}</button>
      ${m.active ? `<button class="ghost" data-act="toggleMgr" data-id="${esc(m.user_id)}" data-active="1" data-all="1">Deactivate + learners</button>` : ''}
      <button class="danger" data-act="delMgr" data-id="${esc(m.user_id)}" data-all="0">Delete</button>
      <button class="danger" data-act="delMgr" data-id="${esc(m.user_id)}" data-all="1">Delete + learners</button>
    </div></div>`;
}

function managersView(d) {
  const sel = S.selMgr ? d.managers.find(m => m.user_id === S.selMgr) : null;
  const list = sel ? d.learners.filter(l => String(l.manager_id) === String(sel.user_id)) : [];
  return `
    <section class="panel"><h2>Create manager</h2>
      <form id="managerForm" class="row" style="align-items:flex-end">
        <label style="flex:1;min-width:150px">Username<input name="username" required></label>
        <label style="flex:1;min-width:150px">Display name<input name="display_name"></label>
        <label style="flex:1;min-width:120px">5-digit code<input name="code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></label>
        <div class="apps" style="flex:1;min-width:220px">${APPS.map(([k, short]) => `<label><input type="checkbox" name="app" value="${k}" checked>${short}</label>`).join('')}</div>
        <button type="submit">Create manager</button>
      </form></section>
    <section class="panel"><h2>Unassigned learners</h2>
      <label>Unassigned learners may change their own theme
        <select data-perm="${esc(d.super_id)}">
          <option value="Yes" ${d.unassignedCanChange ? 'selected' : ''}>Yes</option>
          <option value="No" ${d.unassignedCanChange ? '' : 'selected'}>No</option>
        </select></label></section>
    <section class="panel"><h2>Managers</h2>
      ${d.managers.length ? `<div class="gallery">${d.managers.map(m => managerCard(m, d.learners)).join('')}</div>` : '<p class="muted">No managers yet.</p>'}
    </section>
    ${sel ? `<section class="panel"><h2>${esc(sel.display_name)}'s learners</h2>
      ${list.length ? `<div class="gallery">${list.map(learnerCard).join('')}</div>` : '<p class="muted">No learners.</p>'}</section>` : ''}`;
}

// ---------- Events ----------
document.addEventListener('click', async e => {
  if (e.target.closest('#logout')) {
    await call('api_logout', S.token).catch(() => {});
    store.set(null); S.token = null; return showLogin();
  }
  const tab = e.target.closest('[data-tab]');
  if (tab) { S.tab = tab.dataset.tab; return render(); }
  const sub = e.target.closest('[data-sub]');
  if (sub) { S.sub = sub.dataset.sub; return render(); }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const d = b.dataset;
  try {
    switch (d.act) {
      case 'open':
        if (!S.me.apps.includes(d.app)) return restricted();
        return toast('App screens come in the next build.');
      case 'theme':
        await call('api_setTheme', S.token, d.target, { id: d.id }); break;
      case 'toggleLearner':
        await call('api_setActive', S.token, d.id, d.active !== '1', false); break;
      case 'delLearner':
        if (!confirm('Delete this learner? Their decks, words, sessions, and attempts will be permanently removed.')) return;
        await call('api_deleteLearner', S.token, d.id); break;
      case 'resetCode': {
        const c = prompt('New 5-digit code for this learner');
        if (c === null) return;
        await call('api_resetCode', S.token, d.id, c);
        toast('Code reset. Their sessions have been signed out.'); break;
      }
      case 'toggleMgr':
        await call('api_setActive', S.token, d.id, d.active !== '1', d.all === '1'); break;
      case 'delMgr':
        if (!confirm(d.all === '1'
            ? 'Delete this manager AND all their learners? This cannot be undone.'
            : 'Delete this manager? Their learners return to Unassigned.')) return;
        await call('api_deleteManager', S.token, d.id, d.all === '1' ? 'all' : 'alone'); break;
      case 'selMgr':
        S.selMgr = d.id; return render();
    }
    await refresh();
  } catch (err) { toast(err.message); }
});

document.addEventListener('change', async e => {
  const t = e.target;
  try {
    if (t.matches('[data-learner-theme]')) {
      await call('api_setTheme', S.token, t.dataset.learnerTheme, { id: t.value });
    } else if (t.matches('[data-appbox]')) {
      const card = t.closest('[data-appcard]');
      const apps = [...card.querySelectorAll('[data-appbox]:checked')].map(i => i.value);
      await call('api_setApps', S.token, card.dataset.appcard, apps);
    } else if (t.matches('[data-assign]')) {
      await call('api_assign', S.token, t.dataset.assign, t.value);
    } else if (t.matches('[data-perm]')) {
      await call('api_setThemePermission', S.token, t.dataset.perm, t.value === 'Yes');
    } else return;
    await refresh();
  } catch (err) { toast(err.message); }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  try {
    if (f.id === 'loginForm') {
      const r = await call('api_login', $('#lu').value, $('#lc').value);
      store.set(r.token);
      return boot();
    }
    if (f.id === 'learnerForm') { await call('api_createLearner', S.token, formObj(f)); toast('Learner created.'); }
    if (f.id === 'managerForm') { await call('api_createManager', S.token, formObj(f)); toast('Manager created.'); }
    if (f.id === 'customForm') {
      const fd = new FormData(f);
      await call('api_setTheme', S.token, f.dataset.target,
        { id: 'custom', primary: fd.get('primary'), secondary: fd.get('secondary'), accent: fd.get('accent') });
    }
    await refresh();
  } catch (err) {
    if (f.id === 'loginForm') f.querySelector('.err').textContent = err.message;
    else toast(err.message);
  }
});

// Drag a learner onto a manager, or onto the Unassigned panel to clear it.
document.addEventListener('dragstart', e => {
  const c = e.target.closest('[data-drag]');
  if (c) e.dataTransfer.setData('text/plain', c.dataset.drag);
});
document.addEventListener('dragover', e => { if (e.target.closest('[data-drop]')) e.preventDefault(); });
document.addEventListener('drop', async e => {
  const z = e.target.closest('[data-drop]');
  if (!z) return;
  e.preventDefault();
  try {
    await call('api_assign', S.token, e.dataTransfer.getData('text/plain'), z.dataset.drop || '');
    await refresh();
  } catch (err) { toast(err.message); }
});

boot();
