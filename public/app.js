'use strict';
(() => {
  let C = null;
  let busy = [];
  const $ = (s) => document.querySelector(s);
  const S = { cat: 'All', bike: null, date: null, days: 1, time: null, area: 'in' };
  async function api(path, opts) {
    const r = await fetch(path, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
    return j;
  }

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k);
    return n;
  }
  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const numDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  const fmt = (n, o) => new Date(n * 864e5).toLocaleDateString('en-MY', { timeZone: 'UTC', ...o });
  const long = (n) => fmt(n, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmt12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const lic = (b) => b.licence;
  const plural = (d) => `${d} day${d > 1 ? 's' : ''}`;
  const wa = (t) => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(t)}`;
  const total = () => S.bike.price * S.days + (S.area === 'out' ? C.outsideFee : 0);
  const show = (id, on) => { $(id).hidden = !on; };
  const go = (id) => $(id).scrollIntoView({ block: 'start' });

  function art(b) {
    if (b.image) return el('img', { src: b.image, alt: b.name, loading: 'lazy' });
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '-18 -8 356 200'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Illustration of ${b.name}`);
    s.innerHTML = bike(b.type === 'Sport' || b.type === 'Kapcai' ? b.type : b.type === 'Scooter' ? 'Skuter' : 'Naked', '#d8d2cd');
    return s;
  }
  const chip = (label, on, fn, off) => el('button', { type: 'button', class: 'slot', 'aria-pressed': String(on), disabled: off, onclick: fn }, label);

  // Kekosongan: tempoh sewa tak boleh bertindih tempahan lain, dan ambil/pulang bukan pada hari tutup.
  const closed = (d) => C.blockedDates.includes(numDay(d));
  function free(d, n, t) {
    const [h, m] = t.split(':').map(Number), s = d * 1440 + h * 60 + m, e = s + n * 1440;
    return s >= C.nowAbs + C.minLead && !closed(d) && !closed(d + n) && !busy.some(([a, b]) => s < b && e > a);
  }
  const anyTime = (d, n) => C.times.some((t) => free(d, n, t));
  const loadBusy = async () => { busy = (await api(`api/busy?bike=${S.bike.id}`)).busy; };
  async function pick(b) {
    S.bike = b; S.date = null; S.time = null; S.days = 1;
    try { await loadBusy(); } catch { busy = []; }
    if (S.bike !== b) return;
    draw(); go('#step-time');
  }

  function renderBikes() {
    const cats = ['All', ...new Set(C.bikes.map((b) => b.type))];
    $('#chips').replaceChildren(...cats.map((c) => chip(c, c === S.cat, () => { S.cat = c; renderBikes(); })));
    $('#chips').hidden = cats.length < 3;
    $('#services-list').replaceChildren(...C.bikes.filter((b) => S.cat === 'All' || b.type === S.cat).map((b) =>
      el('button', { type: 'button', class: 'service', disabled: !b.ok, 'aria-pressed': String(S.bike === b), onclick: () => pick(b) },
        el('span', { class: 'svc-photo' }, art(b), b.ok ? null : el('span', { class: 'svc-tag' }, 'In service')),
        el('span', { class: 'svc-head' }, el('span', { class: 'svc-name' }, b.name), el('span', { class: 'svc-desc' }, `${b.type}, ${b.cc}cc`)),
        el('span', { class: 'svc-price' }, el('span', { class: 'svc-amt' }, `RM${b.price}`), el('span', { class: 'svc-from' }, 'per day'), el('span', { class: 'svc-dur' }, `Licence ${lic(b)}`)),
        el('span', { class: 'svc-cta' }, b.ok ? [el('span', { class: 'when-off' }, 'Select'), el('span', { class: 'when-on' }, '✓ Selected')] : 'Unavailable'))));
  }

  function draw() {
    if (S.date && !anyTime(S.date, S.days)) S.days = C.days.find((n) => anyTime(S.date, n)) || S.days;
    if (S.time && !(S.date && free(S.date, S.days, S.time))) S.time = null;
    renderBikes();
    show('#step-service', true); show('#done', false);
    show('#book-hint', !S.bike); show('#step-time', !!S.bike);
    const ready = !!(S.bike && S.date && S.time);
    show('#step-details', ready);
    if (S.bike) {
      const t0 = dayNum(C.today), pos = $('#dates').scrollLeft;
      $('#dates').replaceChildren(...Array.from({ length: C.maxDaysAhead + 1 }, (_, i) => t0 + i).map((d, i) =>
        el('button', { type: 'button', class: 'date', disabled: !C.days.some((n) => anyTime(d, n)), 'aria-pressed': String(d === S.date), title: long(d), onclick: () => { S.date = d; draw(); } },
          el('span', { class: 'dow' }, i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmt(d, { weekday: 'short' })),
          el('span', { class: 'dnum' }, fmt(d, { day: 'numeric' })), el('span', { class: 'mon' }, fmt(d, { month: 'short' })))));
      $('#dates').scrollLeft = pos;
      $('#days').replaceChildren(...C.days.map((d) => chip(plural(d), d === S.days, () => { S.days = d; draw(); }, S.date && !anyTime(S.date, d))));
      $('#slots').replaceChildren(...C.times.map((t) => chip(fmt12(t), t === S.time, () => { S.time = t; draw(); }, !S.date || !free(S.date, S.days, t))));
      $('#slot-msg').textContent = !S.date ? 'Choose a pickup date first.' : '';
      $('#area').replaceChildren(chip('Within KL', S.area === 'in', () => { S.area = 'in'; draw(); }), chip(`Outside KL (+RM${C.outsideFee})`, S.area === 'out', () => { S.area = 'out'; draw(); }));
    }
    if (ready) $('#summary').replaceChildren(...rows().map(([k, v]) => el('div', { class: k === 'Total' ? 'total' : '' }, el('span', { class: 'k' }, k), el('span', {}, v))));
  }
  const rows = () => [
    ['Bike', `${S.bike.name}, RM${S.bike.price} per day`],
    ['Pickup', `${long(S.date)}, ${fmt12(S.time)}`],
    ['Return', `${long(S.date + S.days)}, ${fmt12(S.time)} (${plural(S.days)})`],
    ['Riding', S.area === 'out' ? `Outside KL, +RM${C.outsideFee}` : 'Within KL'],
    ['Total', `RM${total()}`],
  ];

  async function submit(ev) {
    ev.preventDefault();
    const v = (i) => $('#' + i).value.trim(), err = $('#form-err'), btn = $('#submit');
    const rank = { B2: 1, B1: 2, B: 3 };
    const bad = v('f-name').length < 2 ? ['f-name', 'Please enter your name.']
      : v('f-phone').replace(/\D/g, '').length < 9 ? ['f-phone', 'Please enter a valid phone number.']
      : rank[v('f-lic')] < rank[lic(S.bike)] ? ['f-lic', `${S.bike.name} needs a ${lic(S.bike)} licence.`] : null;
    err.textContent = bad ? bad[1] : '';
    if (bad) { $('#' + bad[0]).focus(); return; }
    btn.disabled = true; btn.textContent = 'Booking…';
    try {
      const b = await api('api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        bike: S.bike.id, date: numDay(S.date), days: S.days, time: S.time, outside: S.area === 'out',
        name: v('f-name'), phone: v('f-phone'), licence: v('f-lic'), notes: v('f-notes'), company: v('f-company') }) });
      done(b);
    } catch (e) {
      err.textContent = e.message;
      if (/just booked/.test(e.message)) { await loadBusy().catch(() => {}); draw(); if (!S.time) { $('#slot-msg').textContent = e.message; go('#step-time'); } }
    } finally { btn.disabled = false; btn.textContent = 'Confirm booking'; }
  }

  function done(b) {
    const all = [['Bike', b.bike], ['Pickup', `${long(dayNum(b.date))}, ${fmt12(b.time)}`], ['Return', `${long(dayNum(b.endDate))}, ${fmt12(b.time)} (${plural(b.days)})`],
      ['Riding', b.outside ? 'Outside KL' : 'Within KL'], ['Total', `RM${b.total}`], ['Name', b.name], ['Licence', b.licence]];
    $('#done-ref').textContent = b.ref;
    $('#done-list').replaceChildren(...all.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
    $('#done-wa').href = wa(`Hi ${C.businessName}, I've booked online.\n\nRef: ${b.ref}\n` + all.map(([k, v]) => `${k}: ${v}`).join('\n'));
    ['#step-service', '#step-time', '#step-details'].forEach((i) => show(i, false));
    show('#done', true); go('#done');
  }

  async function init() {
    try {
      C = await api('api/config');
      $('#contact-wa').href = wa(`Hi ${C.businessName}, `);
      $('#contact-phone').textContent = C.whatsapp.replace(/^60/, '0').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2 $3');
      draw();
    } catch {
      $('#load-err').textContent = 'Could not load the bikes. Please refresh the page.'; show('#load-err', true);
    }
  }

  $('#form').addEventListener('submit', submit);
  $('#again').addEventListener('click', async () => { Object.assign(S, { bike: null, date: null, time: null, days: 1, area: 'in' }); $('#form').reset(); await init(); go('#bikes'); });
  const fb = $('.mobile-book');
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((e) => fb.classList.toggle('away', e.some((x) => x.isIntersecting))); io.observe($('#bikes')); }
  init();
})();
