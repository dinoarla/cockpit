/* COCKPIT — Module Quick-Switcher (left overlay nav) */
(function () {
  if (document.getElementById('cmn-root')) return;

  const LS_KEY = 'cockpit_modnav_col';
  const normPath = (p) => (p || '').replace(/\/+$/, '');
  const currentPath = normPath(window.location.pathname);

  /* ── CSS ── */
  const css = `
  #cmn-rail {
    position: fixed; left: 0; top: 50%; transform: translateY(-50%);
    z-index: 9400;
    width: 38px; height: 64px; border: none;
    border-radius: 0 10px 10px 0;
    background: #0D1117; border: 2px solid #111118; border-left: none;
    box-shadow: 2px 2px 0 rgba(0,0,0,.25);
    cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: width .15s, background .15s;
  }
  #cmn-rail:hover { background: #161b22; width: 42px; }
  #cmn-rail svg { width: 16px; height: 16px; }
  #cmn-root.cmn-open #cmn-rail { display: none; }

  #cmn-backdrop {
    position: fixed; inset: 0; z-index: 9490;
    background: rgba(0,0,0,.35);
    opacity: 0; pointer-events: none;
    transition: opacity .2s ease;
  }
  #cmn-root.cmn-open #cmn-backdrop { opacity: 1; pointer-events: all; }

  #cmn-drawer {
    position: fixed; left: 0; top: 0; height: 100vh; width: 280px;
    z-index: 9500;
    background: #0D1117; border-right: 2px solid #111118;
    display: flex; flex-direction: column;
    transform: translateX(-100%);
    transition: transform .22s cubic-bezier(.34,1.1,.64,1);
    font-family: 'DM Sans', sans-serif;
  }
  #cmn-root.cmn-open #cmn-drawer { transform: translateX(0); }

  #cmn-header {
    flex-shrink: 0; display: flex; align-items: center; gap: 8px;
    padding: 14px 12px; border-bottom: 1px solid rgba(255,255,255,.08);
  }
  .cmn-brand-mark {
    width: 26px; height: 26px; border-radius: 7px; flex-shrink: 0;
    background: #FF4D00; border: 2px solid #111118;
    display: flex; align-items: center; justify-content: center;
  }
  .cmn-brand-mark svg { width: 12px; height: 12px; }
  .cmn-brand-name {
    font-weight: 800; font-size: .82rem; color: #E6EDF3; flex: 1;
  }
  #cmn-collapse-btn {
    width: 26px; height: 26px; border-radius: 6px; border: none;
    background: rgba(255,255,255,.06); color: rgba(230,237,243,.6);
    cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: background .15s;
  }
  #cmn-collapse-btn:hover { background: rgba(255,255,255,.14); color: #E6EDF3; }
  #cmn-collapse-btn svg { width: 12px; height: 12px; }

  #cmn-search-wrap { flex-shrink: 0; padding: 10px 12px; }
  #cmn-search {
    width: 100%; box-sizing: border-box;
    background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.1);
    border-radius: 7px; color: #E6EDF3; font-family: 'DM Sans', sans-serif;
    font-size: .78rem; padding: 7px 10px; outline: none;
  }
  #cmn-search::placeholder { color: rgba(230,237,243,.3); }
  #cmn-search:focus { border-color: rgba(255,77,0,.5); }

  #cmn-list { flex: 1; overflow-y: auto; padding: 4px 8px 8px; scrollbar-width: none; }
  #cmn-list::-webkit-scrollbar { display: none; }

  .cmn-domain-hd {
    display: flex; align-items: center; gap: 7px;
    padding: 10px 8px 5px;
    font-size: .58rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
    color: rgba(230,237,243,.3);
  }
  .cmn-domain-dot { width: 6px; height: 6px; border-radius: 50%; background: #FF4D00; flex-shrink: 0; }

  .cmn-item {
    display: flex; align-items: center; gap: 8px;
    padding: 7px 9px; margin: 1px 0; border-radius: 7px;
    text-decoration: none; color: rgba(230,237,243,.75);
    font-size: .78rem; line-height: 1.3;
    border-left: 3px solid transparent;
    cursor: pointer; transition: background .12s;
  }
  .cmn-item:hover { background: rgba(255,255,255,.06); }
  .cmn-item.cmn-current {
    background: rgba(255,77,0,.1); border-left-color: #FF4D00; color: #fff; font-weight: 600;
  }
  .cmn-item.cmn-draft, .cmn-item.cmn-locked {
    opacity: .4; cursor: default; pointer-events: none;
  }
  .cmn-item-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cmn-pill {
    flex-shrink: 0; font-size: .5rem; font-weight: 700; letter-spacing: .04em;
    padding: 1px 5px; border-radius: 4px; color: rgba(230,237,243,.35);
    border: 1px solid rgba(255,255,255,.12);
  }

  #cmn-empty, #cmn-loading {
    padding: 20px 14px; font-size: .72rem; color: rgba(230,237,243,.35); text-align: center;
  }

  #cmn-footer {
    flex-shrink: 0; padding: 10px 14px; border-top: 1px solid rgba(255,255,255,.08);
  }
  #cmn-footer a {
    font-size: .72rem; color: rgba(230,237,243,.45); text-decoration: none;
  }
  #cmn-footer a:hover { color: #FF4D00; }

  @media (max-width: 700px) {
    #cmn-rail, #cmn-drawer, #cmn-backdrop { display: none !important; }
  }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  /* ── DOM ── */
  const root = document.createElement('div');
  root.id = 'cmn-root';
  root.innerHTML = `
    <button id="cmn-rail" title="Modul lain">
      <svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
        <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
        <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
        <rect x="14" y="14" width="7" height="7" rx="1.5"></rect>
      </svg>
    </button>
    <div id="cmn-backdrop"></div>
    <div id="cmn-drawer">
      <div id="cmn-header">
        <div class="cmn-brand-mark">
          <svg viewBox="0 0 24 24" fill="white"><path d="M11 21h-1l1-7H7l9-11h1l-1 7h4l-9 11z"/></svg>
        </div>
        <span class="cmn-brand-name">COCKPIT</span>
        <button id="cmn-collapse-btn" title="Tutup">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
      </div>
      <div id="cmn-search-wrap">
        <input id="cmn-search" type="text" placeholder="Cari modul...">
      </div>
      <div id="cmn-list"><div id="cmn-loading">Memuat modul…</div></div>
      <div id="cmn-footer"><a href="/menu.html">← Kembali ke Menu</a></div>
    </div>
  `;
  document.body.appendChild(root);

  const railBtn  = document.getElementById('cmn-rail');
  const backdrop = document.getElementById('cmn-backdrop');
  const collapseBtn = document.getElementById('cmn-collapse-btn');
  const listEl   = document.getElementById('cmn-list');
  const searchEl = document.getElementById('cmn-search');

  function setOpen(open) {
    root.classList.toggle('cmn-open', open);
    localStorage.setItem(LS_KEY, open ? '0' : '1');
  }
  railBtn.addEventListener('click', () => setOpen(true));
  backdrop.addEventListener('click', () => setOpen(false));
  collapseBtn.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('cmn-open')) setOpen(false);
  });

  // Default collapsed unless user explicitly left it open last time ('0').
  if (localStorage.getItem(LS_KEY) === '0') root.classList.add('cmn-open');

  /* ── Data ── */
  let domainList = [];

  function renderList(filter) {
    const q = (filter || '').trim().toLowerCase();
    listEl.innerHTML = '';

    let anyShown = false;
    for (const domain of domainList) {
      const mods = (domain.modules || []).filter(
        (m) => !q || m.nama.toLowerCase().includes(q)
      );
      if (!mods.length) continue;
      anyShown = true;

      const hd = document.createElement('div');
      hd.className = 'cmn-domain-hd';
      hd.innerHTML = `<span class="cmn-domain-dot"></span><span>${domain.nama}</span>`;
      listEl.appendChild(hd);

      for (const mod of mods) {
        const isAktif  = mod.status === 'aktif';
        const isLocked = mod.accessible === false;
        const isCurrent = isAktif && !isLocked && normPath(mod.routePath) === currentPath;

        const el = document.createElement(isAktif && !isLocked ? 'a' : 'div');
        el.className = 'cmn-item' +
          (isCurrent ? ' cmn-current' : '') +
          (!isAktif ? ' cmn-draft' : '') +
          (isLocked ? ' cmn-locked' : '');
        if (isAktif && !isLocked) el.href = mod.routePath;

        const pill = isLocked ? '🔒' : (isAktif ? '' : 'SEGERA');
        el.innerHTML =
          `<span class="cmn-item-name">${mod.nama}</span>` +
          (pill ? `<span class="cmn-pill">${pill}</span>` : '');
        listEl.appendChild(el);
      }
    }

    if (!anyShown) {
      listEl.innerHTML = '<div id="cmn-empty">Tidak ada modul cocok.</div>';
    }
  }

  searchEl.addEventListener('input', () => renderList(searchEl.value));

  fetch('/api/domains')
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((data) => {
      domainList = Array.isArray(data) ? data : [];
      renderList('');
    })
    .catch(() => {
      listEl.innerHTML = '<div id="cmn-empty">Gagal memuat daftar modul.</div>';
    });
})();
