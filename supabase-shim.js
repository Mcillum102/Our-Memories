/* Supabase adapter.
   app.js was written against two small APIs (db / assets). This file
   provides the same two on top of Supabase, so the app logic stays unchanged:
     use('db')      -> collection(name).add / onSnapshot, doc('col/id').set / update / change / delete / onSnapshot
     use('assets')  -> upload(blob) -> {id}, delete(id)
   It also owns the sign-in screen: nothing loads until a member is signed in. */
(function () {
  'use strict';
  const cfg = window.APP_CONFIG || {};
  const BUCKET = 'photos';
  const DOC_TABLES = new Set(['photos', 'items', 'quiz', 'notes', 'wishes']);

  if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseKey) {
    console.error('Supabase is not configured: check config.js');
    window.claude = { use: () => Promise.reject(new Error('not configured')), blobUrl: () => '' };
    return;
  }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  /* ---------- errors: map to the codes app.js already understands ---------- */
  function wrap(e, fallback) {
    const msg = (e && (e.message || e.error_description)) || 'error';
    const x = new Error(msg);
    const c = e && (e.code || e.statusCode || e.status);
    if (c === '42501' || /row-level security|permission|not authorized/i.test(msg)) x.code = 'invalid_argument';
    else if (c === '413' || /too large|exceeded the maximum/i.test(msg)) x.code = 'too_large';
    else if (/mime|not supported/i.test(msg)) { x.code = 'unsupported_type'; x.message = '这种文件格式不支持'; }
    else x.code = fallback || 'error';
    return x;
  }
  const clean = (o) => JSON.parse(JSON.stringify(o == null ? {} : o));

  /* ---------- sign-in wall ---------- */
  /* signing out is for this device only: we share one account, and the other phone should stay signed in */
  const HERE = { scope: 'local' };
  /* the logo, drawn here so its circle can take the theme's colour */
  const LOGO = '<svg class="authlogo" viewBox="0 0 512 512" width="76" height="76" aria-hidden="true" focusable="false">' +
    '<defs><linearGradient id="authg" x1="0" y1="0" x2="1" y2="1"><stop style="stop-color:var(--mark1,#1f5443)"/><stop offset="1" style="stop-color:var(--mark2,#14392d)"/></linearGradient>' +
    '<clipPath id="authl"><circle cx="193" cy="256" r="118"/></clipPath></defs>' +
    '<circle cx="256" cy="256" r="250" fill="url(#authg)" style="stroke:var(--gold,#ffc94d);stroke-opacity:.5;stroke-width:12"/>' +
    '<circle cx="193" cy="256" r="118" fill="#f0594b"/><circle cx="319" cy="256" r="118" fill="#ffc94d"/><circle cx="319" cy="256" r="118" fill="#fff6e6" clip-path="url(#authl)"/>' +
    '<path d="M256 198l10.6 47.4L314 256l-47.4 10.6L256 314l-10.6-47.4L198 256l47.4-10.6z" fill="#f0594b"/></svg>';
  const wall = (() => {
    const el = document.createElement('div');
    el.className = 'authwall';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'auth-title');
    el.innerHTML =
      '<form class="authbox" autocomplete="on" novalidate>' +
      '<div class="auth-head">' +
      LOGO +
      '<h2 id="auth-title">我们的回忆</h2>' +
      '<p class="authhello" id="auth-hello"></p>' +
      '</div><div class="auth-body">' +
      '<p id="auth-msg" class="authmsg" role="status"></p>' +
      '<label class="field">邮箱<input id="auth-email" type="email" autocomplete="username" required></label>' +
      '<div class="field"><label for="auth-pass">密码</label><span class="pw"><input id="auth-pass" type="password" autocomplete="current-password" required>' +
      '<button class="pw-eye" id="auth-eye" type="button" aria-controls="auth-pass" aria-label="显示密码">显示</button></span></div>' +
      '<button class="btn primary" id="auth-go" type="submit">登录回家</button>' +
      '<button class="btn" id="auth-out" type="button" hidden>换个账号登录</button>' +
      '</div></form>';
    /* once only: moving it later would throw the cursor (and a phone's keyboard) out of its boxes */
    document.addEventListener('DOMContentLoaded', () => { if (!el.isConnected) document.body.append(el); });
    if (document.body) document.body.append(el);
    return el;
  })();
  const $w = (id) => wall.querySelector('#' + id);

  /* 显示 / 隐藏 the password. It goes back to dots before it is sent and when the screen leaves, so the browser's
     password manager still sees a password box. */
  const peek = (on) => {
    $w('auth-pass').type = on ? 'text' : 'password';
    const b = $w('auth-eye');
    b.textContent = on ? '隐藏' : '显示';
    b.setAttribute('aria-label', on ? '隐藏密码' : '显示密码');
  };
  $w('auth-eye').onclick = () => peek($w('auth-pass').type === 'password');
  $w('auth-eye').onmousedown = (e) => e.preventDefault(); /* a tap leaves the cursor, and a phone's keyboard, where they are */

  /* While the sign-in screen is up, the page behind it cannot be tabbed into, tapped or scrolled. Everything goes
     back the way it was when the screen leaves. */
  const held = new Set();
  const hold = (el) => { if (el !== wall && el.nodeType === 1 && el.tagName !== 'SCRIPT' && !el.inert) { el.inert = true; held.add(el); } };
  const later = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(hold)));
  let came = null;
  /* The greeting and the logo's circle follow the theme and the date. The message line (errors, an expired sign-in)
     is a different line, so nothing here can write over it. */
  function greet() {
    const T = window.Themes;
    if (!T) return;
    const key = document.documentElement.dataset.theme, th = T.THEMES[key] || T.THEMES.day;
    const mark = th.mark || T.THEMES.day.mark;
    $w('auth-hello').textContent = T.hello(key, new Date());
    wall.style.setProperty('--mark1', mark[0]);
    wall.style.setProperty('--mark2', mark[1]);
  }
  new MutationObserver(greet).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !wall.hidden) greet(); });
  function show() {
    greet();
    if (!wall.hidden) return;
    came = document.activeElement;
    wall.hidden = false;
    [...document.body.children].forEach(hold);
    later.observe(document.body, { childList: true });
    document.documentElement.classList.add('auth-open');
  }
  function shut() {
    if (wall.hidden) return;
    if (wall.contains(document.activeElement)) document.activeElement.blur();
    peek(false);
    wall.hidden = true;
    later.disconnect();
    held.forEach((el) => { el.inert = false; });
    held.clear();
    document.documentElement.classList.remove('auth-open');
    if (came && came !== document.body && came.isConnected) came.focus({ preventScroll: true });
  }

  /* A phone's keyboard covers the page without making it any shorter. Keep the sign-in screen to the part that can
     still be seen, so the box scrolls up to the button. */
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      const covered = !wall.hidden && vv.scale < 1.01 && vv.height < document.documentElement.clientHeight - 80;
      wall.style.top = covered ? vv.offsetTop + 'px' : '';
      wall.style.height = covered ? vv.height + 'px' : '';
      const at = document.activeElement;
      if (covered && at && wall.contains(at)) { $w('auth-go').scrollIntoView({ block: 'nearest' }); at.scrollIntoView({ block: 'nearest' }); }
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }

  function askLogin(note) {
    return new Promise((resolve) => {
      const form = wall.querySelector('form');
      show();
      $w('auth-out').hidden = true;
      $w('auth-go').hidden = false;
      $w('auth-go').disabled = false;
      $w('auth-go').textContent = '登录回家';
      $w('auth-hello').hidden = false;
      $w('auth-email').closest('.field').hidden = false;
      $w('auth-pass').closest('.field').hidden = false;
      $w('auth-msg').textContent = note || '';
      $w('auth-msg').classList.toggle('bad', !!note);
      setTimeout(() => $w('auth-email').focus(), 50);
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        /* our own words instead of the browser's bubble */
        const mail = $w('auth-email').value.trim();
        const miss = !mail ? ['auth-email', '先填邮箱'] : !/^\S+@\S+\.\S+$/.test(mail) ? ['auth-email', '邮箱好像没写完整'] : !$w('auth-pass').value ? ['auth-pass', '先填密码'] : null;
        if (miss) {
          $w('auth-msg').textContent = miss[1];
          $w('auth-msg').classList.add('bad');
          $w(miss[0]).focus();
          return;
        }
        const btn = $w('auth-go');
        peek(false);
        btn.disabled = true;
        btn.textContent = '正在登录…';
        const { error } = await sb.auth.signInWithPassword({
          email: $w('auth-email').value.trim(),
          password: $w('auth-pass').value,
        });
        btn.disabled = false;
        btn.textContent = '登录回家';
        if (error) {
          $w('auth-msg').textContent = error.name === 'AuthRetryableFetchError' ? '连不上服务器，检查一下网络再试' : /invalid/i.test(error.message) ? '邮箱或密码不对' : '登录失败：' + error.message;
          $w('auth-msg').classList.add('bad');
          return;
        }
        $w('auth-pass').value = '';
        resolve();
      };
    });
  }
  /* The server could not be reached, or answered with an error of its own. That says nothing about who is signed
     in, so the sign-in is kept: try again on the button, or by itself when the network or the screen comes back. */
  function askRetry() {
    return new Promise((resolve) => {
      const go = $w('auth-go');
      show();
      $w('auth-email').closest('.field').hidden = true;
      $w('auth-pass').closest('.field').hidden = true;
      $w('auth-out').hidden = true;
      $w('auth-msg').textContent = '连不上服务器，登录还保留着。检查一下网络，再试一次。';
      $w('auth-msg').classList.add('bad');
      go.hidden = false;
      go.disabled = false;
      go.textContent = '再试一次';
      const back = () => { if (!document.hidden) again(); };
      const again = () => {
        removeEventListener('online', again);
        document.removeEventListener('visibilitychange', back);
        go.disabled = true;
        go.textContent = '连接中…';
        /* the library answers from memory for a minute after a failed renewal; a retry has to reach the server
           (an internal field of the pinned 2.121.0: check it again when the version in index.html moves) */
        sb.auth.lastRefreshFailure = null;
        resolve();
      };
      wall.querySelector('form').onsubmit = (e) => { e.preventDefault(); again(); };
      addEventListener('online', again);
      document.addEventListener('visibilitychange', back);
    });
  }
  function showDenied(email) {
    return new Promise((resolve) => {
      show();
      wall.querySelector('form').onsubmit = (e) => e.preventDefault();
      $w('auth-email').closest('.field').hidden = true;
      $w('auth-pass').closest('.field').hidden = true;
      $w('auth-go').hidden = true;
      $w('auth-hello').hidden = true; /* no "welcome back" for an account that is not one of ours */
      $w('auth-msg').textContent = (email || '这个账号') + ' 不在成员名单里，没有权限。';
      $w('auth-msg').classList.add('bad');
      const out = $w('auth-out');
      out.hidden = false;
      out.onclick = async () => { await sb.auth.signOut(HERE); resolve(); };
    });
  }

  let session = null;
  /* the server saying the token itself is no good (offline, a 5xx or a lost request are not that) */
  const badToken = (e) => /^PGRST30[13]$/.test(e.code || '') || /\bJWT\b|\bJWS/i.test(e.message || '');
  const authReady = (async () => {
    let missed = false;
    for (;;) {
      const { data, error: lost } = await sb.auth.getSession();
      if (data.session) {
        const { data: ok, error } = await sb.rpc('is_member');
        if (!error && ok === true) { session = data.session; shut(); return session; }
        if (!error) await showDenied(data.session.user && data.session.user.email);
        else if (badToken(error)) { await sb.auth.signOut(HERE); await askLogin('登录已过期，请重新登录'); }
        /* one quiet second try before saying anything: a single lost request is common on a phone */
        else if (!missed) { missed = true; await new Promise((r) => setTimeout(r, 1200)); }
        else await askRetry();
      } else if (lost && lost.name === 'AuthRetryableFetchError') {
        await askRetry(); /* the token ran out and could not be renewed just now (the library has already retried) */
      } else {
        await askLogin();
      }
    }
  })();
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && session) location.reload(); });

  /* ---------- db ---------- */
  const keyCol = (t) => (t === 'settings' ? 'key' : 'id');
  const snapDocs = (rows, t) => rows.map((r) => ({ id: r[keyCol(t)], data: () => r.data || {} }));

  async function fetchAll(table) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(table).select(keyCol(table) + ',data')
        .order(table === 'settings' ? 'key' : 'created_at', { ascending: true }).range(from, from + 999);
      if (error) throw wrap(error);
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  }

  const live = new Set();
  function listen(table, onData, onErr, onlyKey) {
    let alive = true, timer = 0, chan = null, busy = false, again = false;
    const load = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        let rows = await fetchAll(table);
        if (onlyKey != null) rows = rows.filter((r) => r[keyCol(table)] === onlyKey);
        if (table === 'photos') await signUrls(rows.flatMap((r) => (r.data && r.data.assetId ? [r.data.assetId, thumbOf(r.data.assetId)] : [])));
        if (table === 'items') await signUrls(rows.map((r) => r.data && r.data.posterId));
        if (alive) onData(rows);
      } catch (e) { if (alive && onErr) onErr(e); }
      busy = false;
      if (again) { again = false; load(); }
    };
    const kick = () => { clearTimeout(timer); timer = setTimeout(load, 120); };
    load();
    chan = sb.channel('rt-' + table + '-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table }, kick).subscribe();
    const handle = { reload: load };
    live.add(handle);
    return () => { alive = false; clearTimeout(timer); live.delete(handle); if (chan) sb.removeChannel(chan); };
  }
  // phones drop websockets in the background: refresh everything when the tab comes back
  document.addEventListener('visibilitychange', () => { if (!document.hidden) live.forEach((h) => h.reload()); });
  window.addEventListener('online', () => live.forEach((h) => h.reload())); // back from a dropped connection

  /* Change a record without writing over what the other phone just saved: read it, let `edit` work out the new data
     from what is there now, and write only if nobody got in between (every write moves updated_at, so an untouched
     row still carries the time it had when it was read). Otherwise read again. `edit` gets null when there is no row
     yet and returns undefined to leave things alone; it may run more than once. Resolves to the data as stored. */
  async function change(table, id, edit) {
    const kc = keyCol(table);
    for (let attempt = 0; attempt < 8; attempt++) {
      const { data: row, error } = await sb.from(table).select('data,updated_at').eq(kc, id).maybeSingle();
      if (error) throw wrap(error);
      const next = edit(row ? row.data || {} : null);
      if (next === undefined) return row ? row.data || {} : null;
      const data = clean(next);
      if (row) {
        const { data: hit, error: e } = await sb.from(table).update({ data }).eq(kc, id).eq('updated_at', row.updated_at).select(kc);
        if (e) throw wrap(e);
        if (hit.length) return data;
      } else {
        const { error: e } = await sb.from(table).insert({ [kc]: id, data });
        if (!e) return data;
        if (e.code !== '23505') throw wrap(e); // 23505: the other phone made the row first
      }
      await new Promise((r) => setTimeout(r, 40 * attempt + Math.random() * 120)); // someone else wrote first
    }
    throw wrap({ message: 'too many writers' }, 'rate_limited');
  }

  const db = {
    /* everything as it stands in the database now, for the backup: if one table cannot be read, the whole call fails */
    async all() {
      const names = [...DOC_TABLES, 'settings'];
      const got = await Promise.all(names.map(fetchAll));
      return Object.fromEntries(names.map((t, i) => [t, t === 'settings'
        ? Object.fromEntries(got[i].map((r) => [r.key, r.data || {}]))
        : got[i].map((r) => ({ id: r.id, ...(r.data || {}) }))]));
    },
    collection(name) {
      if (!DOC_TABLES.has(name)) throw new Error('unknown collection ' + name);
      return {
        /* with an id of the caller's choosing, adding twice still leaves one record: 23505 means the first try got
           through and only its answer was lost */
        async add(data, id) {
          const { data: row, error } = await sb.from(name).insert(id ? { id, data: clean(data) } : { data: clean(data) }).select('id').single();
          if (error && id && error.code === '23505') return { id };
          if (error) throw wrap(error);
          return { id: row.id };
        },
        onSnapshot(cb, err) {
          return listen(name, (rows) => cb({ docs: snapDocs(rows, name), metadata: { fromCache: false } }), err);
        },
      };
    },
    doc(path) {
      const [table, id] = path.split('/');
      if (!DOC_TABLES.has(table) && table !== 'settings') throw new Error('unknown doc ' + path);
      const kc = keyCol(table);
      return {
        async set(data) {
          const { error } = await sb.from(table).upsert({ [kc]: id, data: clean(data) });
          if (error) throw wrap(error);
        },
        async update(patch) {
          await change(table, id, (old) => {
            if (!old) throw wrap({ message: 'not found' }, 'not_found');
            return { ...old, ...clean(patch) };
          });
        },
        change: (edit) => change(table, id, edit),
        async delete() {
          const { error } = await sb.from(table).delete().eq(kc, id);
          if (error) throw wrap(error);
        },
        onSnapshot(cb, err) {
          return listen(table, (rows) => {
            const r = rows[0];
            cb({ exists: !!r, data: () => (r ? r.data || {} : {}), id, metadata: { fromCache: false } });
          }, err, id);
        },
      };
    },
  };

  /* ---------- assets: private bucket + signed URLs ---------- */
  const SIGN_SECS = 7 * 24 * 3600;
  const urls = new Map(); // id -> {u, exp}
  const thumbOf = (id) => 't-' + id; // the small copy sits next to the photo; no such file = not made yet
  // links are kept between visits: a fresh link every time would make the browser download every photo again
  const URLS = 'our-photo-links';
  try {
    const now = Date.now();
    Object.entries(JSON.parse(localStorage.getItem(URLS) || '{}')).forEach(([id, e]) => { if (e && e.exp > now + 3600e3) urls.set(id, e); });
  } catch (e) { /* start empty */ }
  const keepUrls = () => { try { localStorage.setItem(URLS, JSON.stringify(Object.fromEntries(urls))); } catch (e) { /* full or blocked: fine without */ } };
  async function signUrls(ids) {
    const now = Date.now();
    const need = [...new Set(ids.filter((i) => i && !(urls.get(i) && urls.get(i).exp > now + 3600e3)))];
    for (let i = 0; i < need.length; i += 100) {
      const part = need.slice(i, i + 100);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(part, SIGN_SECS);
      if (error) { console.error(error); continue; }
      (data || []).forEach((d, k) => { if (d && d.signedUrl) urls.set(part[k], { u: d.signedUrl, exp: now + SIGN_SECS * 1000 }); });
    }
    if (need.length) keepUrls();
  }
  const YEAR = '31536000'; // a stored photo never changes, so browsers may keep it
  const assets = {
    async upload(blob, own) {
      const id = own || crypto.randomUUID();
      const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: blob.type || 'image/jpeg', upsert: false, cacheControl: YEAR });
      /* the same id again: the file got there the first time */
      if (error && !(own && /already.?exists|duplicate/i.test(error.message || ''))) throw wrap(error);
      await signUrls([id]);
      return { id };
    },
    async addThumb(id, blob) {
      const { error } = await sb.storage.from(BUCKET).upload(thumbOf(id), blob, { contentType: blob.type || 'image/jpeg', upsert: false, cacheControl: YEAR });
      if (error && !/exist|duplicate/i.test(error.message || '')) throw wrap(error); // the other phone was first: fine
      await signUrls([thumbOf(id)]);
    },
    async usage() {
      let bytes = 0;
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await sb.storage.from(BUCKET).list('', { limit: 1000, offset });
        if (error) throw wrap(error);
        data.forEach((f) => { bytes += (f.metadata && f.metadata.size) || 0; });
        if (data.length < 1000) return bytes;
      }
    },
    async delete(id) {
      const { error } = await sb.storage.from(BUCKET).remove([id, thumbOf(id)]);
      if (error) throw wrap(error);
      urls.delete(id); urls.delete(thumbOf(id)); keepUrls();
    },
  };

  /* ---------- public surface (same shape the app expects) ---------- */
  window.claude = {
    use(name) {
      const pick = name === 'db' ? db : name === 'assets' ? assets : null;
      return authReady.then(() => pick);
    },
    blobUrl(id) { const e = urls.get(id); return e ? e.u : ''; },
    thumbUrl(id) { const e = urls.get(thumbOf(id)); return e ? e.u : ''; },
    async sign(ids) { await signUrls((ids || []).filter(Boolean)); }, // files that are not in the photos table (the coupons' photos and videos)
    async signOut() { try { localStorage.removeItem(URLS); } catch (e) { /* nothing kept */ } await sb.auth.signOut(HERE); },
    get userEmail() { return session && session.user ? session.user.email : ''; },
  };
})();
