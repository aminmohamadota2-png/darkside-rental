'use strict';
(() => {
  const C = window.RENTAL;
  const $ = (s) => document.querySelector(s);
  const S = { cat: 'All', bike: null, date: null, days: 1, time: null, area: 'in', done: false };
  const FIELDS = ['f-name', 'f-phone', 'f-lic', 'f-notes'];
  const hot = window.claude?.hot;

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k);
    return n;
  }
  // Tarikh waktu Malaysia (UTC+8)
  const today = () => Math.floor((Date.now() + 8 * 36e5) / 864e5);
  const fmt = (n, o) => new Date(n * 864e5).toLocaleDateString('en-MY', { timeZone: 'UTC', ...o });
  const long = (n) => fmt(n, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmt12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const lic = (b) => (b.cc <= 250 ? 'B2' : b.cc <= 500 ? 'B1' : 'B');
  const plural = (d) => `${d} day${d > 1 ? 's' : ''}`;
  const wa = (t) => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(t)}`;
  const total = () => S.bike.price * S.days + (S.area === 'out' ? C.outsideKL : 0);
  const show = (id, on) => { $(id).hidden = !on; };
  const go = (id) => $(id).scrollIntoView({ block: 'start' });

  function art(b) {
    if (b.image) return el('img', { src: b.image, alt: b.name, loading: 'lazy' });
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '-18 -8 356 200'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Illustration of ${b.name}`);
    s.innerHTML = bike(b.type, b.color);
    return s;
  }
  const chip = (label, on, fn) => el('button', { type: 'button', class: 'slot', 'aria-pressed': String(on), onclick: fn }, label);

  function renderBikes() {
    const cats = ['All', ...new Set(C.bikes.map((b) => b.type))];
    $('#chips').replaceChildren(...cats.map((c) => chip(c, c === S.cat, () => { S.cat = c; renderBikes(); save(); })));
    $('#services-list').replaceChildren(...C.bikes.filter((b) => S.cat === 'All' || b.type === S.cat).map((b) =>
      el('button', { type: 'button', class: 'service', disabled: !b.ok, 'aria-pressed': String(S.bike === b), onclick: () => { S.bike = b; draw(); go('#step-time'); } },
        el('span', { class: 'svc-photo' }, art(b), b.ok ? null : el('span', { class: 'svc-tag' }, 'In service')),
        el('span', { class: 'svc-head' }, el('span', { class: 'svc-name' }, b.name), el('span', { class: 'svc-desc' }, `${b.type}, ${b.cc}cc`)),
        el('span', { class: 'svc-price' }, el('span', { class: 'svc-amt' }, `RM${b.price}`), el('span', { class: 'svc-from' }, 'per day'), el('span', { class: 'svc-dur' }, `Licence ${lic(b)}`)),
        el('span', { class: 'svc-cta' }, b.ok ? [el('span', { class: 'when-off' }, 'Select'), el('span', { class: 'when-on' }, '✓ Selected')] : 'Unavailable'))));
  }

  function draw() {
    S.done = false;
    renderBikes();
    show('#step-service', true); show('#done', false);
    show('#book-hint', !S.bike); show('#step-time', !!S.bike);
    const ready = !!(S.bike && S.date && S.time);
    show('#step-details', ready);
    if (S.bike) {
      const t0 = today(), pos = $('#dates').scrollLeft;
      $('#dates').replaceChildren(...Array.from({ length: C.maxDaysAhead + 1 }, (_, i) => t0 + i).map((d, i) =>
        el('button', { type: 'button', class: 'date', 'aria-pressed': String(d === S.date), title: long(d), onclick: () => { S.date = d; draw(); } },
          el('span', { class: 'dow' }, i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmt(d, { weekday: 'short' })),
          el('span', { class: 'dnum' }, fmt(d, { day: 'numeric' })), el('span', { class: 'mon' }, fmt(d, { month: 'short' })))));
      $('#dates').scrollLeft = pos;
      $('#days').replaceChildren(...C.days.map((d) => chip(plural(d), d === S.days, () => { S.days = d; draw(); })));
      $('#slots').replaceChildren(...C.times.map((t) => chip(fmt12(t), t === S.time, () => { S.time = t; draw(); })));
      $('#area').replaceChildren(chip('Within KL', S.area === 'in', () => { S.area = 'in'; draw(); }), chip(`Outside KL (+RM${C.outsideKL})`, S.area === 'out', () => { S.area = 'out'; draw(); }));
    }
    if (ready) $('#summary').replaceChildren(...rows().map(([k, v]) => el('div', { class: k === 'Total' ? 'total' : '' }, el('span', { class: 'k' }, k), el('span', {}, v))));
    save();
  }
  const rows = () => [
    ['Bike', `${S.bike.name}, RM${S.bike.price} per day`],
    ['Pickup', `${long(S.date)}, ${fmt12(S.time)}`],
    ['Return', `${long(S.date + S.days)}, ${fmt12(S.time)} (${plural(S.days)})`],
    ['Riding', S.area === 'out' ? `Outside KL, +RM${C.outsideKL}` : 'Within KL'],
    ['Total', `RM${total()}`],
  ];

  function review(ev) {
    ev.preventDefault();
    const [n, p, l, notes] = FIELDS.map((i) => $('#' + i).value.trim());
    const rank = { B2: 1, B1: 2, B: 3 }, [h, m] = S.time.split(':').map(Number);
    const bad = n.length < 2 ? ['f-name', 'Please enter your name.']
      : p.replace(/\D/g, '').length < 9 ? ['f-phone', 'Please enter a valid phone number.']
      : rank[l] < rank[lic(S.bike)] ? ['f-lic', `${S.bike.name} needs a ${lic(S.bike)} licence.`]
      : S.date * 864e5 + (h * 60 + m) * 6e4 - 8 * 36e5 < Date.now() ? [null, 'That pickup time has passed. Please choose a later one.'] : null;
    $('#form-err').textContent = bad ? bad[1] : '';
    if (bad) { if (bad[0]) $('#' + bad[0]).focus(); return; }
    const all = [...rows(), ['Name', n], ['Phone', p], ['Licence', l]];
    if (notes) all.push(['Notes', notes]);
    $('#done-list').replaceChildren(...all.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
    $('#done-wa').href = wa(`Hi ${C.businessName}, I'd like to book a bike.\n\n` + all.map(([k, v]) => `${k}: ${v}`).join('\n'));
    S.done = true;
    ['#step-service', '#step-time', '#step-details'].forEach((i) => show(i, false));
    show('#done', true); go('#done'); save();
  }

  function save() {
    hot?.snapshot?.(() => ({ ...S, bike: S.bike?.id, done: false, f: FIELDS.map((i) => $('#' + i).value) }));
  }
  function start(d) {
    if (d && d.f) {
      const { f, bike: id, ...rest } = d;
      Object.assign(S, rest, { bike: C.bikes.find((b) => b.id === id && b.ok) || null });
      FIELDS.forEach((i, k) => { if (f[k]) $('#' + i).value = f[k]; });
    }
    draw();
  }

  $('#form').addEventListener('submit', review);
  $('#form').addEventListener('input', save);
  $('#edit').addEventListener('click', () => { draw(); go('#step-details'); });
  $('#contact-wa').href = wa(`Hi ${C.businessName}, `);
  $('#contact-phone').textContent = C.whatsapp.replace(/^60/, '0').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2 $3');
  const fb = $('.mobile-book');
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((e) => fb.classList.toggle('away', e.some((x) => x.isIntersecting))); io.observe($('#bikes')); }
  start();
  hot?.ready?.(start);
})();
