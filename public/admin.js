'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let cfg = null;
  let customers = [];

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k);
    return n;
  }

  async function api(path, opts = {}) {
    const r = await fetch(path, {
      ...opts,
      headers: opts.body !== undefined || (opts.method && opts.method !== 'GET') ? { 'Content-Type': 'application/json' } : {},
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !/(login|setup|password)$/.test(path)) { showLogin(); throw new Error(j.error || 'Sila log masuk.'); }
    if (!r.ok) throw new Error(j.error || 'Ralat. Cuba lagi.');
    return j;
  }

  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const numDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
  const addDays = (s, n) => numDay(dayNum(s) + n);
  const fmtDate = (s) => new Date(dayNum(s) * 86400000).toLocaleDateString('ms-MY', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  const shortDate = (s) => new Date(dayNum(s) * 86400000).toLocaleDateString('ms-MY', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const prettyPhone = (p) => '+' + p.replace(/^(60)(\d{2})(\d{3,4})(\d{4})$/, '$1 $2-$3 $4');

  const STATUS = {
    pending: ['Belum sah', 'st-pending'], confirmed: ['Disahkan', 'st-confirmed'], completed: ['Dah pulang', 'st-completed'],
    no_show: ['Tak datang', 'st-noshow'], cancelled: ['Dibatalkan', 'st-cancelled'],
  };

  // ── Paparan ──
  function showOnly(id) { for (const v of ['#setup-view', '#login-view', '#app-view']) $(v).hidden = v !== id; $('#logout').hidden = id !== '#app-view'; if (id !== '#app-view') $('#who').textContent = ''; }
  const showLogin = () => showOnly('#login-view');
  const showApp = () => showOnly('#app-view');

  function switchTab(name) {
    $$('.tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    $$('.tab').forEach((t) => { t.hidden = t.id !== `tab-${name}`; });
    ({ schedule: loadSchedule, pending: loadPending, blocks: loadBlocks, customers: loadCustomers, bikes: renderBikes, settings: loadSettings, account: loadStaff, add: () => {} })[name]();
  }

  // ── Kad tempahan ──
  function bookingCard(b, { showDate = false } = {}) {
    const [label, cls] = STATUS[b.status];
    const confirmMsg = `Salam ${b.name}, tempahan anda di ${cfg.businessName} telah DISAHKAN.\n\nRef: ${b.ref}\nMotor: ${b.bike}\nAmbil: ${fmtDate(b.date)}, ${b.time}\nPulang: ${fmtDate(b.endDate)}, ${b.time} (${b.days} hari)\nJumlah: RM${b.total}\n\nBawa lesen dan IC masa ambil motor. Jumpa nanti!`;
    const actions = [];
    const act = (status, text, kind = 'ghost') => actions.push(el('button', {
      class: `btn ${kind} sm`, type: 'button',
      onclick: async (ev) => {
        if (status === 'cancelled' && !confirm(`Batalkan tempahan ${b.ref} (${b.name})?`)) return;
        ev.target.disabled = true;
        try { await api(`api/admin/bookings/${b.id}`, { method: 'PATCH', body: { status } }); refreshCurrent(); }
        catch (e) { alert(e.message); ev.target.disabled = false; }
      },
    }, text));

    if (b.status === 'pending') { act('confirmed', 'Sahkan', 'primary'); act('cancelled', 'Batal'); }
    if (b.status === 'confirmed') { act('completed', 'Dah pulang', 'primary'); act('no_show', 'Tak datang'); act('cancelled', 'Batal'); }
    if (['completed', 'no_show', 'cancelled'].includes(b.status)) act('confirmed', 'Buka semula');

    const noteBtn = el('button', {
      class: 'btn ghost sm', type: 'button',
      onclick: async () => {
        const v = prompt('Nota dalaman (tidak dilihat pelanggan):', b.adminNote || '');
        if (v === null) return;
        try { await api(`api/admin/bookings/${b.id}`, { method: 'PATCH', body: { adminNote: v } }); refreshCurrent(); }
        catch (e) { alert(e.message); }
      },
    }, 'Nota');

    return el('article', { class: `bcard ${cls}` },
      el('div', { class: 'bcard-time' },
        el('span', { class: 'bdate' }, shortDate(b.date)),
        el('strong', {}, b.time),
        el('span', {}, `→ ${shortDate(b.endDate)}`)),
      el('div', { class: 'bcard-main' },
        el('div', { class: 'bcard-head' },
          el('span', { class: 'bname' }, b.name),
          el('span', { class: `pill ${cls}` }, label),
          b.late ? el('span', { class: 'pill st-cancelled' }, 'Lewat pulang') : null,
          b.source === 'admin' ? el('span', { class: 'pill' }, 'manual') : null),
        el('div', {}, `${b.bike} · ${b.days} hari · RM${b.total}${b.outside ? ' · luar KL' : ''}`),
        el('div', { class: 'muted' },
          el('a', { href: `tel:+${b.phone}` }, prettyPhone(b.phone)),
          ` · lesen ${b.licence} · ${b.ref}`),
        b.notes ? el('p', { class: 'bnote' }, '💬 ', b.notes) : null,
        b.adminNote ? el('p', { class: 'bnote admin-note' }, '📝 ', b.adminNote) : null,
        el('div', { class: 'bactions' },
          ...actions,
          el('a', { class: 'btn wa sm', target: '_blank', rel: 'noopener', href: `https://wa.me/${b.phone}?text=${encodeURIComponent(confirmMsg)}` }, 'WhatsApp'),
          noteBtn)));
  }

  // ── Jadual ──
  async function loadSchedule() {
    const from = $('#sched-date').value || cfg.today;
    const days = Number($('#range').value);
    const to = addDays(from, days - 1);
    const list = $('#sched-list');
    list.replaceChildren(el('p', { class: 'muted' }, 'Memuatkan…'));
    try {
      const { bookings, late } = await api(`api/admin/bookings?from=${from}&to=${to}`);
      const visible = bookings.filter((b) => b.status !== 'cancelled');
      const cancelled = bookings.length - visible.length;
      const nodes = late.length ? [el('h3', { class: 'day-head' }, 'Belum dipulangkan', el('span', { class: 'count' }, `${late.length} motor`)), ...late.map((b) => bookingCard(b))] : [];
      for (let i = 0; i < days; i++) {
        const d = addDays(from, i);
        const items = visible.filter((b) => !b.late && b.date <= d && b.endDate >= d);
        const blocked = cfg.blockedDates.includes(d);
        nodes.push(el('h3', { class: 'day-head' }, fmtDate(d), d === cfg.today ? el('span', { class: 'pill' }, 'Hari ini') : null,
          blocked ? el('span', { class: 'pill st-cancelled' }, 'Ditutup') : null,
          el('span', { class: 'count' }, `${items.length} sewa`)));
        nodes.push(items.length ? el('div', {}, items.map((b) => bookingCard(b))) : el('p', { class: 'muted empty' }, 'Tiada tempahan.'));
      }
      if (cancelled) nodes.push(el('p', { class: 'muted' }, `${cancelled} tempahan dibatalkan tidak dipaparkan.`));
      list.replaceChildren(...nodes);
    } catch (e) { list.replaceChildren(el('p', { class: 'err' }, e.message)); }
  }

  async function loadPending() {
    const list = $('#pending-list');
    try {
      const { bookings } = await api('api/admin/pending');
      updatePendingBadge(bookings.length);
      list.replaceChildren(...(bookings.length ? bookings.map((b) => bookingCard(b, { showDate: true })) : [el('p', { class: 'muted empty' }, 'Semua tempahan sudah disahkan. 👍')]));
    } catch (e) { list.replaceChildren(el('p', { class: 'err' }, e.message)); }
  }

  function updatePendingBadge(n) { const b = $('#pending-count'); b.textContent = n; b.hidden = !n; }
  async function refreshPendingBadge() { try { updatePendingBadge((await api('api/admin/pending')).bookings.length); } catch {} }

  function refreshCurrent() {
    const active = $('.tabs [aria-selected=true]').dataset.tab;
    switchTab(active);
    if (active !== 'pending') refreshPendingBadge();
  }

  // ── Tambah tempahan ──
  async function submitAdd(ev) {
    ev.preventDefault();
    const err = $('#add-err'); const ok = $('#add-ok'); err.textContent = ''; ok.textContent = '';
    const data = Object.fromEntries(new FormData(ev.target));
    try {
      const b = await api('api/admin/bookings', { method: 'POST', body: { ...data, days: Number(data.days) } });
      ok.textContent = `Disimpan: ${b.ref} · ${b.name} · ${b.bike} · ${fmtDate(b.date)} ${b.time} · RM${b.total}`;
      ['name', 'phone', 'notes'].forEach((k) => { ev.target[k].value = ''; });
    } catch (e) { err.textContent = e.message; }
  }

  // ── Motor ──
  let editing = null;
  function bikePic(b) {
    if (b.image) return el('img', { src: b.image, alt: '' });
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '-18 -8 356 200'); s.innerHTML = bike(b.type === 'Scooter' ? 'Skuter' : ['Sport', 'Kapcai'].includes(b.type) ? b.type : 'Naked', '#d8d2cd');
    return s;
  }
  function setBikes(r) { cfg.bikes = r.bikes; renderBikes(); }
  function renderBikes() {
    $('#add-bike').replaceChildren(el('option', { value: '' }, 'Pilih motor'), ...cfg.bikes.map((b) => el('option', { value: b.id }, `${b.name} (RM${b.price} sehari)`)));
    const run = (fn) => async () => { try { setBikes(await fn()); } catch (e) { alert(e.message); } };
    $('#bike-list').replaceChildren(...(cfg.bikes.length ? cfg.bikes.map((b) => el('article', { class: 'kcard' },
      el('div', { class: 'kpic' }, bikePic(b)),
      el('div', {},
        el('div', { class: 'bcard-head' }, el('span', { class: 'bname' }, b.name), b.ok ? null : el('span', { class: 'pill st-pending' }, 'Sedang diservis')),
        el('div', { class: 'muted' }, `${b.type}, ${b.cc}cc · RM${b.price} sehari · lesen ${b.licence}`),
        el('div', { class: 'bactions' },
          el('button', { class: 'btn ghost sm', type: 'button', onclick: () => openBike(b) }, 'Ubah'),
          el('button', { class: 'btn ghost sm', type: 'button', onclick: run(() => api(`api/admin/bikes/${b.id}`, { method: 'PATCH', body: { ok: !b.ok } })) }, b.ok ? 'Tanda servis' : 'Buka semula'),
          el('button', { class: 'btn ghost sm', type: 'button', onclick: () => { if (confirm(`Buang ${b.name} dari website?`)) run(() => api(`api/admin/bikes/${b.id}`, { method: 'DELETE' }))(); } }, 'Buang'))))) : [el('p', { class: 'muted' }, 'Belum ada motor. Tekan Tambah motor.')]));
  }
  function openBike(b) {
    editing = b; const f = $('#bike-form'); f.reset(); f.hidden = false; $('#bike-err').textContent = '';
    $('#bike-title').textContent = b ? `Ubah ${b.name}` : 'Tambah motor';
    $('#photo-hint').textContent = b?.image ? '(biar kosong untuk kekal gambar sekarang)' : '(melintang paling elok)';
    if (b) for (const k of ['name', 'type', 'cc', 'price']) f.elements[k].value = b[k];
    f.scrollIntoView({ block: 'center' });
  }
  // Kecilkan gambar telefon sebelum dihantar (had Nginx biasa ialah 1 MB).
  async function shrink(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Gambar ini tak dapat dibaca. Cuba JPG atau screenshot.'); });
    for (const [max, q] of [[1280, 0.82], [1000, 0.75], [800, 0.65]]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', q);
      if (url.length < 900000) return url;
    }
    throw new Error('Gambar terlalu besar.');
  }
  async function submitBike(ev) {
    ev.preventDefault();
    const f = ev.target, d = Object.fromEntries(new FormData(f)), file = $('#bike-photo').files[0], btn = f.querySelector('[type=submit]');
    $('#bike-err').textContent = ''; btn.disabled = true;
    try {
      const body = { name: d.name, type: d.type, cc: Number(d.cc), price: Number(d.price) };
      if (file) body.photo = await shrink(file);
      const r = await api(editing ? `api/admin/bikes/${editing.id}` : 'api/admin/bikes', { method: editing ? 'PATCH' : 'POST', body });
      f.hidden = true; setBikes(r);
    } catch (e) { $('#bike-err').textContent = e.message; } finally { btn.disabled = false; }
  }

  // ── Tetapan ──
  function loadSettings() {
    const f = $('#set-form').elements;
    f.whatsapp.value = cfg.whatsapp; f.outsideFee.value = cfg.outsideFee; f.times.value = cfg.times.join(', ');
    $('#set-form').querySelectorAll('input, button').forEach((n) => { n.disabled = cfg.user.role !== 'owner'; });
    $('#set-ok').textContent = $('#set-err').textContent = '';
  }
  async function submitSettings(ev) {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(ev.target));
    $('#set-ok').textContent = $('#set-err').textContent = '';
    try { Object.assign(cfg, await api('api/admin/settings', { method: 'POST', body: d })); loadSettings(); $('#set-ok').textContent = 'Tetapan disimpan.'; }
    catch (e) { $('#set-err').textContent = e.message; }
  }

  // ── Tutup hari ──
  async function loadBlocks() {
    try {
      const { blocks } = await api('api/admin/blocks');
      cfg.blockedDates = blocks.map((b) => b.date);
      $('#block-list').replaceChildren(...(blocks.length ? blocks.map((b) => el('li', {},
        el('span', {}, el('strong', {}, fmtDate(b.date)), b.reason ? ` — ${b.reason}` : ''),
        el('button', {
          class: 'btn ghost sm', type: 'button',
          onclick: async () => { await api(`api/admin/blocks/${b.date}`, { method: 'DELETE' }); loadBlocks(); },
        }, 'Buka semula'))) : [el('li', { class: 'muted' }, 'Tiada hari ditutup.')]));
    } catch (e) { alert(e.message); }
  }

  async function submitBlock(ev) {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(ev.target));
    try { await api('api/admin/blocks', { method: 'POST', body: data }); ev.target.reset(); loadBlocks(); }
    catch (e) { alert(e.message); }
  }

  // ── Pelanggan ──
  async function loadCustomers() {
    try { customers = (await api('api/admin/customers')).customers; renderCustomers(); }
    catch (e) { $('#cust-body').replaceChildren(el('tr', {}, el('td', { colspan: 5, class: 'err' }, e.message))); }
  }
  function renderCustomers() {
    const q = $('#cust-search').value.trim().toLowerCase();
    const rows = customers.filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));
    $('#cust-body').replaceChildren(...(rows.length ? rows.map((c) => el('tr', {},
      el('td', {}, c.name),
      el('td', {}, el('a', { href: `https://wa.me/${c.phone}`, target: '_blank', rel: 'noopener' }, prettyPhone(c.phone))),
      el('td', {}, el('span', { class: 'stamps' }, String(c.rentals || 0))),
      el('td', {}, String(c.total)),
      el('td', {}, `RM${c.spent || 0}`))) : [el('tr', {}, el('td', { colspan: 5, class: 'muted' }, 'Tiada pelanggan.'))]));
  }

  function tempBox(target, who, password, waPhone) {
    const msg = `Salam ${who}, kata laluan sementara akaun ${cfg.businessName} anda: ${password}\nSila log masuk dan tukar kata laluan.`;
    $(target).replaceChildren(el('div', { class: 'temp-pass' },
      el('div', {}, `Kata laluan sementara untuk ${who}: `, el('code', {}, password)),
      el('div', { class: 'muted small' }, 'Salin sekarang — ia tidak akan dipaparkan lagi.'),
      waPhone ? el('a', { class: 'btn wa sm', target: '_blank', rel: 'noopener', href: `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}` }, 'Hantar di WhatsApp') : null));
  }

  // ── Akaun & staff ──
  async function loadStaff() {
    const isOwner = cfg.user.role === 'owner';
    $('#staff-form').hidden = !isOwner;
    try {
      const { staff } = await api('api/admin/staff');
      $('#staff-list').replaceChildren(...staff.map((s) => el('li', {},
        el('span', {}, el('strong', {}, s.name), ` · ${s.username} `, el('span', { class: 'pill' }, s.role === 'owner' ? 'Owner' : 'Staff'),
          s.id === cfg.user.id ? el('span', { class: 'muted small' }, ' (anda)') : null),
        isOwner && s.id !== cfg.user.id ? el('span', { class: 'acct-cell' },
          el('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
            if (!confirm(`Reset kata laluan ${s.username}?`)) return;
            try { const r = await api(`api/admin/staff/${s.id}/reset`, { method: 'POST', body: {} }); tempBox('#staff-temp', r.username, r.password); } catch (e) { alert(e.message); }
          } }, 'Reset'),
          el('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
            if (!confirm(`Buang akaun ${s.username}?`)) return;
            try { await api(`api/admin/staff/${s.id}`, { method: 'DELETE' }); loadStaff(); } catch (e) { alert(e.message); }
          } }, 'Buang')) : null)));
    } catch (e) { $('#staff-err').textContent = e.message; }
  }

  // ── Mula ──
  async function boot() {
    try {
      const st = await api('api/admin/status');
      if (st.setupNeeded) return showOnly('#setup-view');
    } catch {}
    try {
      cfg = await api('api/admin/me');
      showApp();
      $('#who').textContent = `${cfg.user.name} (${cfg.user.role === 'owner' ? 'owner' : 'staff'})`;
      $('#sched-date').value = cfg.today;
      $('#add-date').min = cfg.today;
      $('#bike-type').replaceChildren(...cfg.types.map((t) => el('option', { value: t }, t)));
      renderBikes();
      switchTab('schedule');
      refreshPendingBadge();
    } catch { showLogin(); }
  }

  $('#login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#login-err').textContent = '';
    try { await api('api/admin/login', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) }); ev.target.reset(); boot(); }
    catch (e) { $('#login-err').textContent = e.message; }
  });
  $('#setup-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#setup-err').textContent = '';
    try { await api('api/admin/setup', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) }); ev.target.reset(); boot(); }
    catch (e) { $('#setup-err').textContent = e.message; }
  });
  $('#pw-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#pw-err').textContent = ''; $('#pw-ok').textContent = '';
    try { await api('api/admin/password', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) }); ev.target.reset(); $('#pw-ok').textContent = 'Kata laluan ditukar.'; }
    catch (e) { $('#pw-err').textContent = e.message; }
  });
  $('#staff-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#staff-err').textContent = '';
    try {
      const r = await api('api/admin/staff', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
      ev.target.reset(); tempBox('#staff-temp', r.username, r.password); loadStaff();
    } catch (e) { $('#staff-err').textContent = e.message; }
  });
  $('#logout').addEventListener('click', async () => { await api('api/admin/logout', { method: 'POST', body: {} }).catch(() => {}); showLogin(); });
  $$('.tabs [role=tab]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('#prev').addEventListener('click', () => { $('#sched-date').value = addDays($('#sched-date').value || cfg.today, -Number($('#range').value)); loadSchedule(); });
  $('#next').addEventListener('click', () => { $('#sched-date').value = addDays($('#sched-date').value || cfg.today, Number($('#range').value)); loadSchedule(); });
  $('#today').addEventListener('click', () => { $('#sched-date').value = cfg.today; loadSchedule(); });
  $('#sched-date').addEventListener('change', loadSchedule);
  $('#range').addEventListener('change', loadSchedule);
  $('#bike-new').addEventListener('click', () => openBike(null));
  $('#bike-cancel').addEventListener('click', () => { $('#bike-form').hidden = true; });
  $('#bike-form').addEventListener('submit', submitBike);
  $('#set-form').addEventListener('submit', submitSettings);
  $('#add-form').addEventListener('submit', submitAdd);
  $('#block-form').addEventListener('submit', submitBlock);
  $('#cust-search').addEventListener('input', renderCustomers);
  boot();
})();
