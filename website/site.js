// DeskFlow product site interactive demos & motion.
// Everything runs locally in the browser; no network requests except loading themes.json.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const setPressed = (group, active) => group.forEach(b => b.setAttribute('aria-pressed', String(b === active)));

document.documentElement.classList.add('js');

/* Header scroll state, mobile menu, and scroll-spy -------------------------------------------- */
(() => {
  const header = $('#header');
  const toggle = $('#nav-toggle');
  const menu = $('#mobile-menu');
  const navLinks = $$('.nav .nav__link[href^="#"]');

  const onScroll = () => {
    header.classList.toggle('is-scrolled', scrollY > 12);
    if (scrollY <= 12) navLinks.forEach(l => l.classList.remove('is-active'));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const closeMenu = () => {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
    menu.hidden = true;
  };
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.hidden = !open;
  });
  $$('a', menu).forEach(a => a.addEventListener('click', closeMenu));
  addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeMenu(); });

  const sections = navLinks.map(l => $(l.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const id = `#${entry.target.id}`;
        navLinks.forEach(l => l.classList.toggle('is-active', l.getAttribute('href') === id));
      });
    }, { rootMargin: '-38% 0px -54% 0px' });
    sections.forEach(s => io.observe(s));
  }
})();

/* Scroll reveal animations ------------------------------------------------------------------- */
(() => {
  const items = $$('[data-reveal]');
  if (calm.matches || !('IntersectionObserver' in window)) {
    items.forEach(el => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      io.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
  items.forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight * 0.96) el.classList.add('is-visible');
    else io.observe(el);
  });
})();

/* Hero App Screenshot Switcher --------------------------------------------------------------- */
(() => {
  const tabs = $$('.showcase__tab');
  const imgs = $$('.showcase__img');
  const url = $('#sc-url');
  const ROUTES = {
    dashboard: 'office.internal/dashboard',
    'room-map': 'office.internal/rooms/london-main',
    'seat-builder': 'office.internal/admin/rooms/main/seats',
    'admin-reports': 'office.internal/admin/reports',
    'dashboard-dark': 'office.internal/dashboard?mode=dark',
  };

  function show(name) {
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.screen === name)));
    imgs.forEach(img => img.classList.toggle('is-active', img.dataset.screenImg === name));
    if (url) url.textContent = ROUTES[name] || 'office.internal';
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => show(tab.dataset.screen));
    tab.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = tabs[(idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      next.focus();
      show(next.dataset.screen);
    });
  });
})();

/* Shared accessible tab helper --------------------------------------------------------------- */
function bindTabs(tablistSelector) {
  const tabs = $$(`${tablistSelector} [role="tab"]`);
  if (!tabs.length) return;
  const activate = tab => {
    const showIds = new Set(tab.getAttribute('aria-controls').split(/\s+/));
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.setAttribute('tabindex', on ? '0' : '-1');
      t.getAttribute('aria-controls').split(/\s+/).forEach(id => {
        const panel = document.getElementById(id);
        if (panel) panel.hidden = !showIds.has(id);
      });
    });
  };
  tabs.forEach((tab, i) => {
    tab.setAttribute('tabindex', tab.getAttribute('aria-selected') === 'true' ? '0' : '-1');
    tab.addEventListener('click', () => activate(tab));
    tab.addEventListener('keydown', e => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const dir = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
      const next = tabs[(i + dir + tabs.length) % tabs.length];
      next.focus();
      activate(next);
    });
  });
}

/* Live Room Booking Demo --------------------------------------------------------------------- */
(() => {
  const app = $('#booker');
  const btn = $('#book-btn');
  const say = $('#book-say');
  const feedMsg = $('#feed-msg');
  const liveToggle = $('#live-toggle');
  const liveLabel = $('#live-label');
  const pickBadge = $('#pick-badge');
  if (!app) return;

  const KIND = { desk: 'Desk', standing: 'Standing desk', room: 'Meeting room' };
  const PEOPLE = ['Ilse', 'Tomasz', 'Adaeze', 'Joost', 'Mirela', 'Oskar', 'Nadia', 'Bram'];
  const seats = $$('.seat', app);
  const labels = seats.map(s => s.dataset.seat);
  const initialTaken = Object.fromEntries(
    seats.filter(s => s.dataset.state === 'taken').map(s => [s.dataset.seat, $(`[data-row="${s.dataset.seat}"] em`, app).textContent])
  );
  const days = [
    initialTaken,
    ...[3, 5, 2, 7].map(n =>
      Object.fromEntries(labels.filter((_, i) => (i * n + n) % 4 === 1).map((l, i) => [l, PEOPLE[(i + n) % PEOPLE.length]]))
    ),
  ];
  const mine = [null, null, null, null, null];
  let day = 0;
  let slot = 'Full day';
  let picked = 'B1-07';

  // Populate next 5 weekdays dynamically from today
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const cursor = new Date();
  const dates = [];
  while (dates.length < 5) {
    cursor.setDate(cursor.getDate() + 1);
    if (cursor.getDay() % 6) dates.push(new Date(cursor));
  }
  const dayBtns = $$('.day', app);
  dayBtns.forEach((b, i) => {
    $('span', b).textContent = dayNames[dates[i].getDay()];
    $('b', b).textContent = dates[i].getDate();
  });

  const stateOf = l => (mine[day]?.seat === l ? 'mine' : days[day][l] ? 'taken' : 'free');

  function draw(fresh) {
    const counts = { free: 0, taken: 0, mine: 0 };
    seats.forEach(s => {
      const l = s.dataset.seat;
      const st = stateOf(l);
      counts[st]++;
      s.classList.toggle('is-new', l === fresh);
      s.classList.toggle('is-picked', l === picked && st !== 'mine');
      s.dataset.state = st;
      s.setAttribute('aria-label', `${l}, ${KIND[s.dataset.kind].toLowerCase()}, ${st === 'taken' ? `taken by ${days[day][l]}` : st === 'mine' ? 'yours' : 'free'}`);
      s.title = st === 'taken' ? `${l} — ${days[day][l]}` : `${l} — ${st === 'mine' ? 'Booked by you' : 'Free'}`;

      const row = $(`[data-row="${l}"]`, app);
      row.dataset.state = st;
      row.classList.toggle('is-picked', l === picked);
      $('em', row).textContent = st === 'taken' ? days[day][l] : st === 'mine' ? 'You' : 'Free';
    });

    for (const k in counts) $(`#n-${k}`).textContent = counts[k];

    const seat = seats.find(s => s.dataset.seat === picked);
    const st = stateOf(picked);
    const kind = seat.dataset.kind;
    $('#pick-name').textContent = picked;
    $('#pick-kind').textContent = st === 'taken' ? `${KIND[kind]} · ${days[day][picked]}` : st === 'mine' ? `${KIND[kind]} · ${mine[day].slot}` : KIND[kind];
    pickBadge.dataset.state = st;
    pickBadge.textContent = st === 'mine' ? 'Yours' : st === 'taken' ? 'Taken' : 'Free';
    btn.disabled = st === 'taken';
    btn.textContent = st === 'mine' ? 'Cancel booking' : st === 'taken' ? `${picked} is taken` : mine[day] ? `Move to ${picked}` : `Book ${picked}`;
  }

  const pick = l => { picked = l; draw(); };
  seats.forEach(s => s.addEventListener('click', () => pick(s.dataset.seat)));
  $$('.srow', app).forEach(r => r.addEventListener('click', () => pick(r.dataset.row)));

  dayBtns.forEach((b, i) => b.addEventListener('click', () => {
    day = i;
    setPressed(dayBtns, b);
    if (mine[day]) picked = mine[day].seat;
    draw();
  }));

  const slotBtns = $$('[data-slot]', app);
  slotBtns.forEach(b => b.addEventListener('click', () => {
    slot = b.dataset.slot;
    setPressed(slotBtns, b);
    if (mine[day] && mine[day].seat === picked) {
      mine[day].slot = slot;
      say.textContent = `Updated ${picked} to ${slot.toLowerCase()}.`;
      draw();
    }
  }));

  btn.addEventListener('click', () => {
    const when = `${$('span', dayBtns[day]).textContent} ${dates[day].getDate()}`;
    if (mine[day]?.seat === picked) {
      mine[day] = null;
      say.textContent = `Cancelled ${picked} for ${when}.`;
      feedMsg.textContent = `You released ${picked}`;
      draw();
      return;
    }
    const moved = Boolean(mine[day]);
    mine[day] = { seat: picked, slot };
    say.textContent = moved ? `Moved booking to ${picked} (${when}).` : `Booked ${picked} for ${when} · ${slot.toLowerCase()}.`;
    feedMsg.textContent = moved ? `You moved to ${picked}` : `You booked ${picked}`;
    draw(picked);
  });

  const viewBtns = $$('[data-v]', app);
  const setView = v => { app.dataset.view = v; setPressed(viewBtns, viewBtns.find(b => b.dataset.v === v)); };
  viewBtns.forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));
  if (innerWidth < 640) setView('list');
  draw();

  // Simulated realtime colleague activity
  let tickCount = 0;
  let timer = 0;
  let liveEnabled = !calm.matches;

  const tick = () => {
    tickCount++;
    const map = days[day];
    const open = labels.filter(l => !map[l] && mine[day]?.seat !== l && l !== picked);
    const held = Object.keys(map);
    const leave = held.length > 8 || (tickCount % 3 === 0 && held.length > 4);
    const seatId = leave ? held[(tickCount * 5) % held.length] : open[(tickCount * 7) % open.length];
    if (!seatId) return;
    const who = leave ? map[seatId] : PEOPLE.find(p => !Object.values(map).includes(p)) || PEOPLE[tickCount % PEOPLE.length];
    if (leave) delete map[seatId];
    else map[seatId] = who;
    feedMsg.textContent = leave ? `${who} cancelled ${seatId}` : `${who} booked ${seatId}`;
    draw(seatId);
  };

  const syncLive = () => {
    clearInterval(timer);
    liveToggle.setAttribute('aria-pressed', String(liveEnabled));
    liveLabel.textContent = liveEnabled ? 'Live demo' : 'Paused';
    if (liveEnabled) timer = setInterval(tick, 3200);
  };

  liveToggle.addEventListener('click', () => {
    liveEnabled = !liveEnabled;
    syncLive();
  });

  // Pause simulation when scrolled off-screen
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      if (!liveEnabled) return;
      clearInterval(timer);
      if (entries[0].isIntersecting) timer = setInterval(tick, 3200);
    }).observe(app);
  }
  syncLive();
})();

/* Everyday Booking Bento Demos --------------------------------------------------------------- */
(() => {
  // Recurring weekly series
  const rBtns = $$('#repeat [data-w]');
  const cells = $$('#cal i');
  cells.forEach(c => c.style.setProperty('--k', c.dataset.r));
  const drawRepeat = () => {
    const active = rBtns.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.w);
    cells.forEach(c => c.toggleAttribute('data-on', active.includes(c.dataset.c)));
    const lit = cells.filter(c => c.hasAttribute('data-on'));
    const clashes = lit.filter(c => c.hasAttribute('data-clash')).length;
    $('#rep-say').textContent = lit.length
      ? `${lit.length - clashes} days booked${clashes ? `, ${clashes} skipped (B0-12 taken)` : ''}`
      : 'Select at least one weekday';
  };
  rBtns.forEach(b => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    drawRepeat();
  }));

  // Atomic move desk crop
  const moveSeats = $$('#mover .seat:not(:disabled)');
  const moveSay = $('#mover-say');
  moveSeats.forEach(s => s.addEventListener('click', () => {
    moveSeats.forEach(o => {
      o.dataset.state = o === s ? 'mine' : 'free';
      o.classList.toggle('is-new', o === s);
    });
    moveSay.innerHTML = `Moved to <strong>${s.dataset.seat}</strong> &middot; previous seat released`;
  }));

  // Next 7 days strip
  const weekBtns = $$('#strip button');
  weekBtns.forEach(b => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    $('em', b).textContent = on ? (b.dataset.seat || 'B0-02') : '+ Book';
    const n = weekBtns.filter(x => x.getAttribute('aria-pressed') === 'true').length;
    $('#strip-say').textContent = `${n} ${n === 1 ? 'day' : 'days'} booked this week`;
  }));

  // Favorite seats toggle
  $$('.starb').forEach(b => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  }));
})();

/* Concurrency Race Simulation ---------------------------------------------------------------- */
(() => {
  const arena = $('#arena');
  const target = $('.target', arena);
  const targetSub = $('#target-sub');
  const btn = $('#race-btn');
  const say = $('#race-say');
  const dots = $$('.crowd i', arena);
  const rcRounds = $('#rc-rounds');
  const rcBlocked = $('#rc-blocked');
  if (!arena) return;

  let rounds = 0;
  let blocked = 0;

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    rounds++;
    dots.forEach(d => { d.getAnimations().forEach(a => a.cancel()); d.className = ''; });
    target.classList.remove('is-won');
    targetSub.textContent = 'Locking…';
    say.textContent = '20 requests entering transaction simultaneously…';

    const goal = target.getBoundingClientRect();
    const winner = Math.floor(Math.random() * dots.length);

    if (!calm.matches) {
      await Promise.all(dots.map((dot, i) => {
        const r = dot.getBoundingClientRect();
        const dx = goal.left - r.left - r.width / 2 + 10;
        const dy = goal.top + goal.height / 2 - r.top - r.height / 2 + ((i % 5) - 2) * 14;
        const forward = dot.animate(
          [{ transform: 'translate(0, 0)' }, { transform: `translate(${dx}px, ${dy}px)` }],
          { duration: i === winner ? 460 : 500 + Math.random() * 200, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }
        );
        return forward.finished.then(() => {
          if (i === winner) {
            dot.className = 'win';
            target.classList.add('is-won');
            targetSub.textContent = 'Booked (1/20)';
            return null;
          }
          dot.className = 'lost';
          return dot.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: 520, delay: 90, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
          ).finished;
        });
      }));
      dots.forEach((dot, i) => { if (i !== winner) dot.getAnimations().forEach(a => a.cancel()); });
    } else {
      dots.forEach((dot, i) => { dot.className = i === winner ? 'win' : 'lost'; });
      target.classList.add('is-won');
      targetSub.textContent = 'Booked (1/20)';
    }

    blocked += 19;
    rcRounds.textContent = String(rounds);
    rcBlocked.textContent = String(blocked);
    say.textContent = `Round ${rounds}: 1 committed, 19 rejected by constraint`;
    btn.disabled = false;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>Run round ${rounds + 1}`;
  });
})();

/* Visual Seat Builder ------------------------------------------------------------------------ */
(() => {
  const root = $('#builder-app');
  const canvas = $('#canvas');
  const plan = $('#bplan');
  const savedPill = $('#b-saved');
  if (!root) return;

  const act = n => $(`[data-act="${n}"]`, root);
  const KIND = { desk: 'Desk', standing: 'Standing desk', room: 'Meeting room' };
  let seats = $$('.bseat', plan).map(el => ({
    label: el.dataset.label,
    kind: el.dataset.kind,
    on: el.dataset.active === 'true',
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    w: parseFloat(el.style.width),
    h: parseFloat(el.style.height),
    r: 0,
  }));
  let sel = 'B0-12';
  let past = [];
  let next = [];
  const els = new Map($$('.bseat', plan).map(el => [el.dataset.label, el]));

  const clone = () => seats.map(s => ({ ...s }));
  const pushHistory = () => { past.push(clone()); if (past.length > 100) past.shift(); next = []; };
  const current = () => seats.find(s => s.label === sel);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const snap = Math.round;

  function render() {
    for (const [label, el] of els) {
      if (!seats.some(s => s.label === label)) { el.remove(); els.delete(label); }
    }
    for (const s of seats) {
      let el = els.get(s.label);
      if (!el) {
        el = document.createElement('div');
        el.className = 'bseat';
        el.dataset.label = s.label;
        el.dataset.kind = s.kind;
        const span = document.createElement('span');
        span.textContent = s.kind === 'room' ? s.label : s.label.split('-').pop();
        el.append(span);
        plan.append(el);
        els.set(s.label, el);
      }
      el.dataset.active = String(s.on);
      Object.assign(el.style, {
        left: `${s.x}%`,
        top: `${s.y}%`,
        width: `${s.w}%`,
        height: `${s.h}%`,
        rotate: `${s.r}deg`,
      });
      el.classList.toggle('is-sel', s.label === sel);
    }

    const s = current();
    $('#i-name').textContent = s ? s.label : 'None';
    $('#i-kind').textContent = s ? KIND[s.kind] : '—';
    $('#i-x').textContent = s ? `${snap(s.x)}%` : '—';
    $('#i-y').textContent = s ? `${snap(s.y)}%` : '—';
    $('#i-r').textContent = s ? `${s.r}°` : '—';
    $('#i-status').textContent = s ? (s.on ? 'Active' : 'Inactive') : '—';
    $('#i-say').textContent = `${seats.length} seats in this room`;
    if (savedPill) savedPill.textContent = past.length ? `${past.length} step${past.length === 1 ? '' : 's'} in history` : '1% grid snap';

    act('undo').disabled = !past.length;
    act('redo').disabled = !next.length;
    act('rotate').disabled = !s;
    act('delete').disabled = !s;
  }

  const nextLabel = () => `B0-${String(Math.max(0, ...seats.map(s => +s.label.split('-').pop())) + 1).padStart(2, '0')}`;
  const spots = [[60, 76], [60, 84], [12, 62], [54, 76], [66, 84], [20, 62]];

  const add = (kind, x, y) => {
    const [w, h] = kind === 'room' ? [13, 12] : [6, 4.4];
    const label = nextLabel();
    if (x == null) {
      const openSpot = spots.find(([a, b]) => !seats.some(s => Math.abs(s.x - a) < 5 && Math.abs(s.y - b) < 4)) || [56, 70];
      [x, y] = kind === 'room' ? [9, 40] : openSpot;
    }
    seats.push({ label, kind, on: true, x, y, w, h, r: 0 });
    sel = label;
  };

  $$('[data-add]', root).forEach(b => b.addEventListener('click', () => { pushHistory(); add(b.dataset.add); render(); }));
  act('row').addEventListener('click', () => { pushHistory(); [0, 1, 2, 3].forEach(i => add('desk', 30 + i * 8, 91)); render(); });

  const travel = (from, to) => {
    if (!from.length) return;
    to.push(clone());
    seats = from.pop();
    if (!current()) sel = null;
    render();
  };
  const undo = () => travel(past, next);
  const redo = () => travel(next, past);
  const rotate = () => { if (!current()) return; pushHistory(); current().r = (current().r + 45) % 360; render(); };
  const remove = () => { if (!current()) return; pushHistory(); seats = seats.filter(s => s.label !== sel); sel = null; render(); };

  act('undo').addEventListener('click', undo);
  act('redo').addEventListener('click', redo);
  act('rotate').addEventListener('click', rotate);
  act('delete').addEventListener('click', remove);

  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    const el = e.target.closest('.bseat');
    if (!el) { sel = null; render(); return; }
    sel = el.dataset.label;
    render();
    const s = current();
    drag = { el, s, px: e.clientX, py: e.clientY, x: s.x, y: s.y, before: clone(), moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const rect = plan.getBoundingClientRect();
    const s = drag.s;
    const nx = clamp(snap(drag.x + ((e.clientX - drag.px) / rect.width) * 100), 0, 100 - s.w);
    const ny = clamp(snap(drag.y + ((e.clientY - drag.py) / rect.height) * 100), 0, 100 - s.h);
    if (!drag.moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 4) return;
    drag.moved = true;
    drag.el.classList.add('is-drag');
    s.x = nx;
    s.y = ny;
    render();
  });
  const endDrag = () => {
    if (!drag) return;
    drag.el.classList.remove('is-drag');
    if (drag.moved) {
      past.push(drag.before);
      if (past.length > 100) past.shift();
      next = [];
      render();
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('keydown', e => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' && seats.length) {
      e.preventDefault();
      sel = seats[(seats.findIndex(s => s.label === sel) + 1) % seats.length].label;
      render();
    } else if (move && current()) {
      e.preventDefault();
      pushHistory();
      const s = current();
      s.x = clamp(snap(s.x) + move[0], 0, 100 - s.w);
      s.y = clamp(snap(s.y) + move[1], 0, 100 - s.h);
      render();
    } else if (e.key.toLowerCase() === 'r') rotate();
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  });

  render();
})();

/* Admin Control Suite ------------------------------------------------------------------------ */
(() => {
  bindTabs('.admin-tabs');

  // Booking rules preview
  const daysInput = $('#r-days');
  const openBtns = $$('#as-1 [data-d]');
  const cells = $$('#r-grid i');
  const drawRules = () => {
    const max = Math.min(365, Math.max(1, +daysInput.value || 1));
    const openDays = openBtns.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => +b.dataset.d);
    const start = new Date();
    let count = 0;
    cells.forEach((c, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const ok = i <= max && openDays.includes(d.getDay());
      c.toggleAttribute('data-on', ok);
      if (ok) count++;
    });
    $('#r-say').textContent = openDays.length ? `${count} of the next 28 days are bookable` : 'Keep at least one weekday open';
  };
  daysInput.addEventListener('input', drawRules);
  openBtns.forEach(b => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    drawRules();
  }));
  drawRules();

  // Domain whitelist tester
  const mailInput = $('#dom');
  const verdict = $('#dom-say');
  const allowed = ['acme.test', 'acme-labs.test'];
  mailInput.addEventListener('input', () => {
    const v = mailInput.value.trim();
    const at = v.lastIndexOf('@');
    const ok = at > 0 && allowed.includes(v.slice(at + 1).toLowerCase());
    verdict.dataset.ok = String(ok);
    $('span', verdict).textContent = ok
      ? `${v} can join and sign in`
      : at > 0
        ? `${v} is blocked on password, Google & Microsoft`
        : 'Enter a complete work email address';
  });

  // Invite code + last-admin guard
  $('#inv-new').addEventListener('click', () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const suffix = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    $('#inv').textContent = `ACME-${suffix}`;
  });
  const roleBtns = $$('[data-role]');
  const memSay = $('#mem-say');
  roleBtns.forEach(b => b.addEventListener('click', () => {
    const isAdmin = b.classList.contains('is-admin');
    const adminCount = roleBtns.filter(x => x.classList.contains('is-admin')).length;
    if (isAdmin && adminCount <= 1) {
      memSay.textContent = 'Blocked: a company must keep at least one admin.';
      return;
    }
    b.classList.toggle('is-admin', !isAdmin);
    b.textContent = isAdmin ? 'Member' : 'Admin';
    memSay.textContent = `${adminCount + (isAdmin ? -1 : 1)} admin${adminCount + (isAdmin ? -1 : 1) === 1 ? '' : 's'} active in this sample list.`;
  }));

  // Utilization bar chart + CSV export
  const roomData = { main: [52, 81, 94, 73, 34], project: [41, 66, 59, 88, 47] };
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const roomBtns = $$('#as-4 [data-room]');
  let activeRoom = 'main';
  roomBtns.forEach(b => b.addEventListener('click', () => {
    activeRoom = b.dataset.room;
    setPressed(roomBtns, b);
    $$('#bars > div').forEach((col, i) => {
      col.style.setProperty('--v', roomData[activeRoom][i] / 100);
      $('b', col).textContent = `${roomData[activeRoom][i]}%`;
    });
  }));
  $('#csv').addEventListener('click', () => {
    const csv = `weekday,occupancy_percent\n${weekdays.map((d, i) => `${d},${roomData[activeRoom][i]}`).join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `occupancy-${activeRoom}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();

/* Company Themes Studio ---------------------------------------------------------------------- */
(async () => {
  const select = $('#theme');
  const presetsWrap = $('#theme-presets');
  const shuffleBtn = $('#theme-shuffle');
  const meta = $('#theme-meta');
  const views = { light: $('#tw-light'), dark: $('#tw-dark') };
  if (!select) return;

  const list = await fetch(new URL('themes.json', import.meta.url)).then(r => r.json()).catch(() => []);
  if (!list.length) return;

  const featuredNames = ['Violet Bloom', 'Kodama Grove', 'Supabase', 'Tangerine', 'Clean Slate'];
  select.replaceChildren(...list.map(t => new Option(t.name, t.name)));

  const chips = featuredNames
    .map(name => list.find(t => t.name === name))
    .filter(Boolean)
    .map(t => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip';
      btn.dataset.theme = t.name;
      const swatch = document.createElement('i');
      swatch.style.background = t.light.primary;
      btn.append(swatch, document.createTextNode(t.name));
      btn.addEventListener('click', () => apply(t.name));
      return btn;
    });
  presetsWrap.replaceChildren(...chips);

  function apply(name) {
    const theme = list.find(t => t.name === name) || list[0];
    select.value = theme.name;
    for (const mode of ['light', 'dark']) {
      for (const [token, value] of Object.entries(theme[mode])) {
        views[mode].style.setProperty(`--${token}`, value);
      }
      views[mode].style.setProperty('--rad', `${Math.round(theme.radius * 16)}px`);
    }
    chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.theme === theme.name)));
    meta.innerHTML = `Showing <strong>${theme.name}</strong> &middot; corner radius <strong>${theme.radius}rem</strong> &middot; isolated to one company`;
  }

  select.addEventListener('change', () => apply(select.value));
  shuffleBtn.addEventListener('click', () => {
    const pool = list.filter(t => t.name !== select.value);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) apply(pick.name);
  });

  apply('Violet Bloom');
})();

/* Deployment OS Tabs & Copy Buttons ---------------------------------------------------------- */
(() => {
  bindTabs('.os-tabs');

  $$('[data-copy]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const src = document.getElementById(btn.dataset.copy);
      const label = $('span', btn);
      if (!src) return;
      const raw = btn.dataset.raw === 'true';
      const text = raw
        ? src.textContent.trim()
        : src.textContent
            .split('\n')
            .filter(line => line.trim() && !line.trim().startsWith('#'))
            .join('\n');
      try {
        await navigator.clipboard.writeText(text);
        btn.classList.add('is-ok');
        label.textContent = 'Copied';
      } catch {
        label.textContent = 'Select text';
      }
      setTimeout(() => {
        btn.classList.remove('is-ok');
        label.textContent = 'Copy';
      }, 1700);
    });
  });
})();
