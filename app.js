/* ─────────────────────────────────────────────────────────────
   Control Room — application
   Single-file vanilla JS. Data lives in localStorage.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const STORAGE_KEY = 'controlroom.v1';
  const REMIND_OPTIONS = [
    [null, 'No reminder'],
    [0, 'At the time'],
    [5, '5 min before'],
    [10, '10 min before'],
    [15, '15 min before'],
    [30, '30 min before'],
    [60, '1 hour before'],
  ];
  const COLORS = ['#2f5f5c', '#5b6b9e', '#8a5a83', '#b4552f', '#c08a2e', '#5e8a4f', '#4f7f9e', '#7a6a58'];

  /* ── Utilities ─────────────────────────────────────────── */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = () => isoDate(new Date());
  const parseISO = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoDate(d); };
  const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const dayDiff = (iso) => Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000);

  function fmtTime(t) {
    if (!t) return '';
    const d = new Date(); const [h, m] = t.split(':').map(Number); d.setHours(h, m, 0, 0);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function fmtTimeRange(start, end) {
    if (!start) return '';
    return end ? `${fmtTime(start)} – ${fmtTime(end)}` : fmtTime(start);
  }
  function fmtDuration(start, end) {
    if (!start || !end) return '';
    const diff = toMin(end) - toMin(start);
    if (diff <= 0) return '';
    const h = Math.floor(diff / 60), m = diff % 60;
    if (!h) return `${m} min`;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  function fmtDateLong(iso) {
    return parseISO(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function fmtDateShort(iso) {
    const d = parseISO(iso);
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(undefined, opts);
  }
  function relDay(iso) {
    const diff = dayDiff(iso);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff > 1 && diff < 7) return parseISO(iso).toLocaleDateString(undefined, { weekday: 'long' });
    if (diff < 0) return `${-diff} days ago`;
    return `In ${diff} days`;
  }
  function timeAgo(ts) {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.floor(h / 24); if (d < 7) return `${d} d ago`;
    return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  function parseTimePart(hStr, mStr, apStr, fallbackAp) {
    let h = Number(hStr);
    const min = mStr ? Number(mStr) : 0;
    const ap = apStr ? apStr[0].toLowerCase() : (fallbackAp || null);
    if (!ap && !mStr && !fallbackAp) return null;
    if (ap === 'p' && h < 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    return `${pad(h)}:${pad(min)}`;
  }

  // "Call Sam 3pm" / "Study 2pm-2:50pm" / "Study 2-2:50pm" / "Gym 18:00 to 19:00"
  function parseInlineTime(text) {
    const rangeRe = /(?:\s+(?:from|at|@)\s*|\s+)(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*$/i;
    const rm = text.match(rangeRe);
    if (rm && (rm[2] || rm[3] || rm[5] || rm[6])) {
      const endAp = rm[6] ? rm[6][0].toLowerCase() : null;
      const startAp = rm[3] ? rm[3][0].toLowerCase() : endAp;
      const t1 = parseTimePart(rm[1], rm[2], rm[3], startAp);
      const t2 = parseTimePart(rm[4], rm[5], rm[6], startAp);
      if (t1 && t2) return { title: text.slice(0, rm.index).trim(), time: t1, endTime: t2 };
    }
    const re = /(?:\s+(?:at|@)\s*|\s+)(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*$/i;
    const m = text.match(re);
    if (!m) return { title: text.trim(), time: null, endTime: null };
    const t1 = parseTimePart(m[1], m[2], m[3], null);
    if (!t1) return { title: text.trim(), time: null, endTime: null };
    return { title: text.slice(0, m.index).trim(), time: t1, endTime: null };
  }

  /* ── Icons ─────────────────────────────────────────────── */
  const I = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 003.4 0"/></svg>',
    grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    chevL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M8 3h8l-1 7 3 3H6l3-3z"/></svg>',
    nav: {
      today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15.5" r="1.4" fill="currentColor" stroke="none"/></svg>',
      upcoming: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
      goals: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h12l-2 4 2 4H5"/></svg>',
      ideas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1115.5 14.5c-.7.6-1.5 1.7-1.5 2.5h-4c0-.8-.8-1.9-1.5-2.5z"/></svg>',
      areas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
    },
  };

  /* ── State ─────────────────────────────────────────────── */
  const defaults = () => ({
    tasks: [], events: [], goals: [], ideas: [], categories: [],
    fired: {},
    settings: { theme: 'system', notify: false },
  });
  let state = load();
  const ui = { view: 'today', day: todayISO(), areaId: null, showPastEvents: false, showDoneGoals: false, showDoneToday: true };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      const d = Object.assign(defaults(), JSON.parse(raw));
      d.settings = Object.assign(defaults().settings, d.settings || {});
      return d;
    } catch (e) { console.warn('Could not load state', e); return defaults(); }
  }
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      catch (e) { toast('Could not save — storage may be full.'); }
    }, 60);
  }
  function commit() { save(); render(); }

  const catById = (id) => state.categories.find((c) => c.id === id) || null;
  const taskById = (id) => state.tasks.find((t) => t.id === id);
  const eventById = (id) => state.events.find((e) => e.id === id);
  const goalById = (id) => state.goals.find((g) => g.id === id);
  const ideaById = (id) => state.ideas.find((i) => i.id === id);

  /* ── Theme ─────────────────────────────────────────────── */
  function applyTheme() {
    const t = state.settings.theme;
    const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#16171a' : '#f4f2ed';
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  /* ── Toast ─────────────────────────────────────────────── */
  function toast(msg, action) {
    const wrap = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${msg}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    if (action) $('button', el).addEventListener('click', () => { action.fn(); el.remove(); });
    wrap.appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, action ? 6000 : 3200);
  }

  /* ── Task ordering helpers ─────────────────────────────── */
  function nextOrder(date) {
    const same = state.tasks.filter((t) => t.date === date);
    return same.length ? Math.max(...same.map((t) => t.order || 0)) + 1 : 1;
  }
  function tasksForDay(date) {
    const list = state.tasks.filter((t) => t.date === date);
    const timed = list.filter((t) => t.time).sort((a, b) => toMin(a.time) - toMin(b.time) || a.order - b.order);
    const anytime = list.filter((t) => !t.time).sort((a, b) => a.order - b.order);
    return { timed, anytime, all: list };
  }
  function overdueTasks() {
    const today = todayISO();
    return state.tasks.filter((t) => !t.done && t.date < today).sort((a, b) => a.date.localeCompare(b.date) || (toMin(a.time) || 0) - (toMin(b.time) || 0));
  }

  // Determine the "now" task and the "next" task for today.
  function focusForToday() {
    const { timed, anytime } = tasksForDay(todayISO());
    const nm = nowMin();
    const openTimed = timed.filter((t) => !t.done);
    let current = null, next = null;
    for (let i = 0; i < openTimed.length; i++) {
      const t = openTimed[i];
      const start = toMin(t.time);
      const after = openTimed[i + 1];
      const end = (t.endTime && toMin(t.endTime) > start)
        ? toMin(t.endTime)
        : (after ? toMin(after.time) : start + 60);
      if (start <= nm && nm < end) { current = t; next = after || null; break; }
      if (start > nm) { next = t; break; }
    }
    const firstAnytime = anytime.find((t) => !t.done) || null;
    if (!current && !next) { current = firstAnytime; }
    else if (!current && next) {
      // gap before the next timed task → suggest an anytime task if there's room
      if (firstAnytime && toMin(next.time) - nm > 10) current = firstAnytime;
    }
    if (!next && current && current !== firstAnytime) next = firstAnytime && !firstAnytime.done ? firstAnytime : null;
    if (next === current) next = null;
    return { current, next };
  }

  /* ── Rendering ─────────────────────────────────────────── */
  function render() {
    applyTheme();
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === ui.view));
    const main = $('#main');
    const scroll = window.scrollY;
    switch (ui.view) {
      case 'today': main.innerHTML = renderToday(); break;
      case 'upcoming': main.innerHTML = renderUpcoming(); break;
      case 'goals': main.innerHTML = renderGoals(); break;
      case 'ideas': main.innerHTML = renderIdeas(); break;
      case 'areas': main.innerHTML = ui.areaId ? renderAreaDetail() : renderAreas(); break;
    }
    $('#quickadd').style.display = ui.view === 'today' ? '' : 'none';
    window.scrollTo(0, scroll);
  }

  function catTag(id) {
    const c = catById(id);
    return c ? `<span class="tag"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>` : '';
  }

  function taskRow(t, opts) {
    opts = opts || {};
    const isToday = t.date === todayISO();
    const endM = (t.time && t.endTime && toMin(t.endTime) > toMin(t.time)) ? toMin(t.endTime) : toMin(t.time);
    const late = !t.done && ((t.date < todayISO()) || (isToday && t.time && endM < nowMin() - 1 && !opts.isCurrent));
    const cls = ['task', t.time ? 'timed' : '', t.done ? 'done' : '', late ? 'late' : '', opts.isCurrent ? 'now' : ''].filter(Boolean).join(' ');
    const meta = [];
    if (opts.showDate) meta.push(`<span>${esc(relDay(t.date))}${t.time ? ' · ' + fmtTimeRange(t.time, t.endTime) : ''}</span>`);
    if (opts.isCurrent) meta.push('<span class="now-tag">Now</span>');
    else if (late && !opts.showDate) meta.push('<span class="late-tag">Overdue</span>');
    const dur = fmtDuration(t.time, t.endTime);
    if (dur) meta.push(`<span>${esc(dur)}</span>`);
    if (t.remind != null && t.time) meta.push(`<span class="tag">${I.bell}${t.remind ? esc(t.remind + ' min') : ''}</span>`);
    if (t.categoryId) meta.push(catTag(t.categoryId));
    if (t.goalId && goalById(t.goalId)) meta.push(`<span>◆ ${esc(goalById(t.goalId).title)}</span>`);
    if (t.notes) meta.push(`<span>${esc(t.notes.length > 60 ? t.notes.slice(0, 60) + '…' : t.notes)}</span>`);
    const right = opts.overdue
      ? `<div class="row-actions"><button class="mini-btn" data-action="task-to-today" data-id="${t.id}">Today</button><button class="mini-btn plain" data-action="task-pick-date" data-id="${t.id}">Pick date</button></div>`
      : opts.sortable ? `<span class="grip" data-grip aria-label="Drag to reorder">${I.grip}</span>` : `<span style="width:10px"></span>`;
    return `<li class="${cls}" data-id="${t.id}" ${opts.sortable ? 'data-sortable-item' : ''}>
      ${t.time ? `<div class="task-time"><span>${fmtTime(t.time)}</span>${t.endTime ? `<span class="task-time-end">${fmtTime(t.endTime)}</span>` : ''}</div>` : ''}
      <button class="check" data-action="toggle-task" data-id="${t.id}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}"><span class="check-ring">${I.check}</span></button>
      <button class="task-main" data-action="edit-task" data-id="${t.id}">
        <div class="task-title">${esc(t.title)}</div>
        ${meta.length ? `<div class="task-meta">${meta.join('')}</div>` : ''}
      </button>
      ${right}
    </li>`;
  }

  /* ── Today view ────────────────────────────────────────── */
  function renderToday() {
    const day = ui.day;
    const isToday = day === todayISO();
    const { timed, anytime, all } = tasksForDay(day);
    const done = all.filter((t) => t.done).length;
    const overdue = isToday ? overdueTasks() : [];
    const events = state.events.filter((e) => e.date === day).sort((a, b) => (toMin(a.time) || 0) - (toMin(b.time) || 0));
    const focus = isToday ? focusForToday() : { current: null, next: null };
    const diff = dayDiff(day);

    let html = `<header class="page-head">
      <div class="day-nav">
        <div>
          <div class="eyebrow">${esc(isToday ? fmtDateLong(day) : relDay(day))}</div>
          <h1 class="page-title">${isToday ? 'Today' : esc(fmtDateLong(day))}</h1>
        </div>
        <div class="day-nav-btns">
          <button class="icon-btn" data-action="day-prev" aria-label="Previous day">${I.chevL}</button>
          ${!isToday ? `<button class="pill accent" data-action="day-today">Today</button>` : ''}
          <button class="icon-btn" data-action="day-next" aria-label="Next day">${I.chevR}</button>
        </div>
      </div>
    </header>`;

    // Progress line
    if (all.length) {
      const pct = Math.round((done / all.length) * 100);
      html += `<div class="progress"><div class="progress-bar"><span style="width:${pct}%"></span></div><span class="progress-num">${done === all.length ? 'All done' : `${done} of ${all.length} done`}</span></div>`;
    }

    // Focus strip
    if (isToday && all.length) {
      const { current, next } = focus;
      if (current) {
        const curTime = fmtTimeRange(current.time, current.endTime);
        const curDur = fmtDuration(current.time, current.endTime);
        const curBits = [curTime, curDur, current.notes ? current.notes.slice(0, 80) : ''].filter(Boolean);
        html += `<section class="focus" aria-label="Now">
          <div>
            <div class="focus-label">${current.time && toMin(current.time) <= nowMin() ? 'Now' : 'Next up'}</div>
            <div class="focus-title">${esc(current.title)}</div>
            ${curBits.length ? `<div class="focus-sub">${esc(curBits.join(' · '))}</div>` : ''}
          </div>
          <button class="focus-check" data-action="toggle-task" data-id="${current.id}" aria-label="Mark done">${I.check}</button>
          ${next ? `<div class="focus-next">Then: ${esc(next.title)}${next.time ? ' · ' + esc(fmtTimeRange(next.time, next.endTime)) : ''}</div>` : ''}
        </section>`;
      } else if (done === all.length) {
        html += `<section class="focus quiet"><div><div class="focus-label">Complete</div><div class="focus-title">Everything on today's plan is done.</div><div class="focus-sub">Rest, or look at what's coming up.</div></div></section>`;
      } else if (next) {
        html += `<section class="focus quiet"><div><div class="focus-label">Next up</div><div class="focus-title">${esc(next.title)}</div><div class="focus-sub">${esc(fmtTimeRange(next.time, next.endTime))} · ${esc(relTime(next.time))}</div></div><button class="focus-check" data-action="toggle-task" data-id="${next.id}" aria-label="Mark done">${I.check}</button></section>`;
      }
    }

    // Overdue from earlier days
    if (overdue.length) {
      html += `<section class="section warn">
        <div class="section-head"><h2 class="section-title">Still open from earlier</h2><span class="small-muted">Decide: do it, move it, or let it go</span></div>
        <ul class="list">${overdue.map((t) => taskRow(t, { overdue: true, showDate: true })).join('')}</ul>
      </section>`;
    }

    // Events today
    if (events.length) {
      html += `<section class="section">
        <div class="section-head"><h2 class="section-title">${isToday ? 'Also today' : 'On this day'}</h2></div>
        <ul class="list">${events.map((e) => `<li class="row with-time"><div class="row-time">${e.time ? fmtTime(e.time) : '—'}</div><button class="row-main" data-action="edit-event" data-id="${e.id}"><div class="row-title">${esc(e.title)}</div><div class="row-meta"><span class="type-tag event">Event</span>${catTag(e.categoryId)}${e.notes ? `<span>${esc(e.notes.slice(0, 60))}</span>` : ''}</div></button><span></span></li>`).join('')}</ul>
      </section>`;
    }

    if (!all.length) {
      const msg = isToday ? 'Nothing planned yet' : diff > 0 ? 'Nothing planned for this day' : 'Nothing was planned';
      const sub = isToday ? 'Write down everything you need to do today. Add a time if it matters when.' : diff > 0 ? 'Add tasks below and they will wait here until the day arrives.' : 'You can still add something here if you want a record of it.';
      html += `<div class="empty" style="margin-top:22px"><strong>${msg}</strong>${sub}</div>`;
    } else {
      if (timed.length) {
        html += `<section class="section">
          <div class="section-head"><h2 class="section-title">Schedule</h2></div>
          <ul class="list">${timed.map((t) => taskRow(t, { isCurrent: focus.current && focus.current.id === t.id })).join('')}</ul>
        </section>`;
      }
      if (anytime.length) {
        html += `<section class="section">
          <div class="section-head"><h2 class="section-title">${timed.length ? 'Anytime today' : 'Plan'}</h2><span class="small-muted">Drag to set your order</span></div>
          <ul class="list" data-sortable="tasks">${anytime.map((t) => taskRow(t, { sortable: true, isCurrent: focus.current && focus.current.id === t.id })).join('')}</ul>
        </section>`;
      }
    }
    return html;
  }
  function relTime(t) {
    const d = toMin(t) - nowMin();
    if (d <= 0) return 'now';
    if (d < 60) return `in ${d} min`;
    const h = Math.floor(d / 60), m = d % 60;
    return `in ${h} h${m ? ' ' + m + ' min' : ''}`;
  }

  /* ── Upcoming view ─────────────────────────────────────── */
  function renderUpcoming() {
    const today = todayISO();
    const items = [];
    state.events.forEach((e) => { if (e.date >= today) items.push({ kind: 'event', date: e.date, time: e.time, obj: e }); });
    state.tasks.forEach((t) => { if (t.date > today) items.push({ kind: 'task', date: t.date, time: t.time, obj: t }); });
    items.sort((a, b) => a.date.localeCompare(b.date) || (toMin(a.time) ?? 1e9) - (toMin(b.time) ?? 1e9));
    const groups = [];
    items.forEach((it) => { const g = groups[groups.length - 1]; if (g && g.date === it.date) g.items.push(it); else groups.push({ date: it.date, items: [it] }); });
    const past = state.events.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));

    let html = `<header class="page-head">
      <div class="day-nav">
        <div><div class="eyebrow">Later</div><h1 class="page-title">Upcoming</h1>
        <p class="page-sub">Events, appointments, deadlines and tasks planned for other days.</p></div>
      </div>
      <div class="chips" style="margin-top:14px">
        <button class="pill accent" data-action="new-event">${I.plus} Event</button>
        <button class="pill" data-action="new-future-task">${I.plus} Task for another day</button>
      </div>
    </header>`;

    if (!groups.length) {
      html += `<div class="empty"><strong>Nothing on the horizon</strong>Add appointments, deadlines and plans here so they are not forgotten.</div>`;
    }
    groups.forEach((g) => {
      html += `<section class="date-group ${g.date === today ? 'today-group' : ''}">
        <div class="date-group-head"><span class="d1">${esc(relDay(g.date))}</span><span class="d2">${esc(fmtDateShort(g.date))}</span></div>
        <ul class="list">${g.items.map((it) => it.kind === 'event' ? eventRow(it.obj) : futureTaskRow(it.obj)).join('')}</ul>
      </section>`;
    });

    if (past.length) {
      html += `<section class="section">
        <button class="collapsed-toggle" data-action="toggle-past">${ui.showPastEvents ? '▾' : '▸'} Past events (${past.length})</button>
        ${ui.showPastEvents ? `<ul class="list">${past.map((e) => eventRow(e, true)).join('')}</ul><div style="margin-top:8px"><button class="btn ghost small" data-action="clear-past-events">Clear all past events</button></div>` : ''}
      </section>`;
    }
    return html;
  }
  function eventRow(e, isPast) {
    return `<li class="row with-time ${isPast ? 'past' : ''}">
      <div class="row-time">${e.time ? fmtTime(e.time) : '—'}</div>
      <button class="row-main" data-action="edit-event" data-id="${e.id}">
        <div class="row-title">${esc(e.title)}</div>
        <div class="row-meta"><span class="type-tag event">Event</span>${isPast ? `<span>${esc(fmtDateShort(e.date))}</span>` : ''}${e.remind != null && e.time ? `<span class="tag">${I.bell}</span>` : ''}${catTag(e.categoryId)}${e.notes ? `<span>${esc(e.notes.length > 70 ? e.notes.slice(0, 70) + '…' : e.notes)}</span>` : ''}</div>
      </button>
      <button class="icon-btn" data-action="event-menu" data-id="${e.id}" aria-label="More">${I.more}</button>
    </li>`;
  }
  function futureTaskRow(t) {
    const dur = fmtDuration(t.time, t.endTime);
    return `<li class="row with-time ${t.done ? 'past' : ''}">
      <div class="row-time">${t.time ? `<span>${fmtTime(t.time)}</span>${t.endTime ? `<span class="row-time-end">${fmtTime(t.endTime)}</span>` : ''}` : '—'}</div>
      <button class="row-main" data-action="edit-task" data-id="${t.id}">
        <div class="row-title" ${t.done ? 'style="text-decoration:line-through"' : ''}>${esc(t.title)}</div>
        <div class="row-meta"><span class="type-tag">Task</span>${dur ? `<span>${esc(dur)}</span>` : ''}${t.remind != null && t.time ? `<span class="tag">${I.bell}</span>` : ''}${catTag(t.categoryId)}</div>
      </button>
      <button class="icon-btn" data-action="task-menu" data-id="${t.id}" aria-label="More">${I.more}</button>
    </li>`;
  }

  /* ── Goals view ────────────────────────────────────────── */
  function renderGoals() {
    const active = state.goals.filter((g) => g.status !== 'done').sort((a, b) => (a.order || 0) - (b.order || 0));
    const done = state.goals.filter((g) => g.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    let html = `<header class="page-head">
      <div class="day-nav">
        <div><div class="eyebrow">Direction</div><h1 class="page-title">Goals</h1>
        <p class="page-sub">What you are working toward. Break each one into concrete next steps, then plan them into your days.</p></div>
      </div>
      <div class="chips" style="margin-top:14px"><button class="pill accent" data-action="new-goal">${I.plus} Goal</button></div>
    </header>`;
    if (!active.length && !done.length) {
      html += `<div class="empty"><strong>No goals yet</strong>A goal is something meaningful you want to move toward over weeks or months.</div>`;
    }
    active.forEach((g) => { html += goalCard(g); });
    if (done.length) {
      html += `<section class="section">
        <button class="collapsed-toggle" data-action="toggle-done-goals">${ui.showDoneGoals ? '▾' : '▸'} Achieved (${done.length})</button>
        ${ui.showDoneGoals ? done.map((g) => goalCard(g)).join('') : ''}
      </section>`;
    }
    return html;
  }
  function goalCard(g) {
    const steps = g.steps || [];
    const doneSteps = steps.filter((s) => s.done).length;
    const linkedOpen = state.tasks.filter((t) => t.goalId === g.id && !t.done).length;
    const metaBits = [];
    if (g.targetDate) metaBits.push(`${dayDiff(g.targetDate) < 0 ? 'Was due' : 'By'} ${fmtDateShort(g.targetDate)}`);
    if (g.categoryId && catById(g.categoryId)) metaBits.push(catTag(g.categoryId));
    if (linkedOpen) metaBits.push(`${linkedOpen} task${linkedOpen > 1 ? 's' : ''} planned`);
    return `<article class="card ${g.status === 'done' ? 'done' : ''}">
      <div class="card-head">
        <div style="min-width:0">
          <button class="card-title" data-action="edit-goal" data-id="${g.id}">${esc(g.title)}</button>
          ${metaBits.length ? `<div class="card-sub" style="display:flex;gap:10px;flex-wrap:wrap">${metaBits.map((b) => `<span>${b}</span>`).join('')}</div>` : ''}
        </div>
        <button class="icon-btn" data-action="goal-menu" data-id="${g.id}" aria-label="More">${I.more}</button>
      </div>
      ${g.why ? `<div class="card-body">${esc(g.why)}</div>` : ''}
      ${steps.length ? `<div class="goal-progress"><div class="progress-bar"><span style="width:${Math.round((doneSteps / steps.length) * 100)}%"></span></div><span class="progress-num">${doneSteps} of ${steps.length} steps</span></div>` : ''}
      <div class="steps">
        ${steps.map((s) => `<div class="step ${s.done ? 'done' : ''}">
          <button class="check" data-action="toggle-step" data-goal="${g.id}" data-id="${s.id}" aria-label="Toggle step"><span class="check-ring">${I.check}</span></button>
          <button class="step-text" data-action="edit-step" data-goal="${g.id}" data-id="${s.id}">${esc(s.text)}</button>
          <button class="icon-btn" data-action="step-menu" data-goal="${g.id}" data-id="${s.id}" aria-label="Step options">${I.more}</button>
        </div>`).join('')}
        ${g.status !== 'done' ? `<form class="step-add" data-action="add-step" data-goal="${g.id}"><input type="text" name="text" placeholder="Add a next step…" autocomplete="off"><button class="mini-btn" type="submit">Add</button></form>` : ''}
      </div>
    </article>`;
  }

  /* ── Ideas view ────────────────────────────────────────── */
  function renderIdeas() {
    const ideas = state.ideas.slice().sort((a, b) => (b.pinned - a.pinned) || b.createdAt - a.createdAt);
    let html = `<header class="page-head">
      <div><div class="eyebrow">Capture</div><h1 class="page-title">Ideas &amp; thoughts</h1>
      <p class="page-sub">Get it out of your head. Turn it into a task, event or goal later — or never.</p></div>
    </header>
    <form class="capture" data-action="add-idea">
      <textarea name="text" rows="1" placeholder="What's on your mind?" aria-label="New idea"></textarea>
      <button class="submit icon-btn" type="submit" aria-label="Save" style="background:var(--accent);color:var(--accent-ink);border-radius:12px">${I.plus}</button>
    </form>`;
    if (!ideas.length) html += `<div class="empty"><strong>Nothing captured yet</strong>Fleeting thoughts, half-formed plans, things to look into. Write them down as they come.</div>`;
    ideas.forEach((i) => {
      html += `<article class="card idea ${i.pinned ? 'pinned' : ''}">
        <div class="idea-text" data-action="edit-idea" data-id="${i.id}" role="button" tabindex="0">${esc(i.text)}</div>
        <div class="idea-foot">
          <div class="idea-meta">${i.pinned ? `<span class="tag" style="color:var(--accent)">${I.pin.replace('<svg', '<svg style="width:12px;height:12px"')} Pinned</span>` : ''}<span>${esc(timeAgo(i.createdAt))}</span>${catTag(i.categoryId)}</div>
          <button class="icon-btn" data-action="idea-menu" data-id="${i.id}" aria-label="More">${I.more}</button>
        </div>
      </article>`;
    });
    return html;
  }

  /* ── Areas view ────────────────────────────────────────── */
  function countsFor(catId) {
    return {
      tasks: state.tasks.filter((t) => t.categoryId === catId && !t.done).length,
      events: state.events.filter((e) => e.categoryId === catId && e.date >= todayISO()).length,
      goals: state.goals.filter((g) => g.categoryId === catId && g.status !== 'done').length,
      ideas: state.ideas.filter((i) => i.categoryId === catId).length,
    };
  }
  function renderAreas() {
    const cats = state.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    let html = `<header class="page-head">
      <div><div class="eyebrow">Optional</div><h1 class="page-title">Areas</h1>
      <p class="page-sub">Your own way of grouping things — work, health, home, a project. Nothing has to belong to an area.</p></div>
      <div class="chips" style="margin-top:14px"><button class="pill accent" data-action="new-area">${I.plus} Area</button></div>
    </header>`;
    if (!cats.length) {
      html += `<div class="empty"><strong>No areas yet</strong>Create one when grouping would genuinely help you see things more clearly.</div>`;
      return html;
    }
    html += `<ul class="list" data-sortable="areas">${cats.map((c) => {
      const n = countsFor(c.id);
      const bits = [];
      if (n.tasks) bits.push(`${n.tasks} open task${n.tasks > 1 ? 's' : ''}`);
      if (n.events) bits.push(`${n.events} upcoming`);
      if (n.goals) bits.push(`${n.goals} goal${n.goals > 1 ? 's' : ''}`);
      if (n.ideas) bits.push(`${n.ideas} idea${n.ideas > 1 ? 's' : ''}`);
      return `<li class="row area-row" data-id="${c.id}" data-sortable-item>
        <span class="area-swatch" style="background:${c.color};margin-left:4px"></span>
        <button class="row-main" data-action="open-area" data-id="${c.id}"><div class="row-title">${esc(c.name)}</div><div class="area-counts">${bits.length ? bits.join(' · ') : 'Empty'}</div></button>
        <span class="grip" data-grip>${I.grip}</span>
      </li>`;
    }).join('')}</ul>`;
    return html;
  }
  function renderAreaDetail() {
    const c = catById(ui.areaId);
    if (!c) { ui.areaId = null; return renderAreas(); }
    const today = todayISO();
    const tasks = state.tasks.filter((t) => t.categoryId === c.id && !t.done).sort((a, b) => a.date.localeCompare(b.date) || (toMin(a.time) ?? 1e9) - (toMin(b.time) ?? 1e9));
    const events = state.events.filter((e) => e.categoryId === c.id && e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const goals = state.goals.filter((g) => g.categoryId === c.id && g.status !== 'done');
    const ideas = state.ideas.filter((i) => i.categoryId === c.id).sort((a, b) => b.createdAt - a.createdAt);
    let html = `<header class="page-head">
      <button class="pill" data-action="close-area" style="margin-bottom:14px">${I.chevL} Areas</button>
      <div class="day-nav">
        <div><div class="eyebrow" style="display:flex;align-items:center;gap:8px"><span class="dot" style="background:${c.color};width:10px;height:10px"></span>Area</div><h1 class="page-title">${esc(c.name)}</h1></div>
        <button class="pill" data-action="edit-area" data-id="${c.id}">Edit</button>
      </div>
      <div class="chips" style="margin-top:14px">
        <button class="pill" data-action="area-new-task" data-id="${c.id}">${I.plus} Task</button>
        <button class="pill" data-action="area-new-event" data-id="${c.id}">${I.plus} Event</button>
        <button class="pill" data-action="area-new-goal" data-id="${c.id}">${I.plus} Goal</button>
        <button class="pill" data-action="area-new-idea" data-id="${c.id}">${I.plus} Idea</button>
      </div>
    </header>`;
    if (!tasks.length && !events.length && !goals.length && !ideas.length) {
      html += `<div class="empty"><strong>Nothing here yet</strong>Assign tasks, events, goals or ideas to “${esc(c.name)}” from their edit screens.</div>`;
    }
    if (tasks.length) html += `<section class="section"><div class="section-head"><h2 class="section-title">Open tasks</h2></div><ul class="list">${tasks.map((t) => taskRow(t, { showDate: true })).join('')}</ul></section>`;
    if (events.length) html += `<section class="section"><div class="section-head"><h2 class="section-title">Upcoming events</h2></div><ul class="list">${events.map((e) => `<li class="row"><button class="row-main" data-action="edit-event" data-id="${e.id}"><div class="row-title">${esc(e.title)}</div><div class="row-meta"><span>${esc(relDay(e.date))} · ${esc(fmtDateShort(e.date))}${e.time ? ' · ' + fmtTime(e.time) : ''}</span></div></button><span></span></li>`).join('')}</ul></section>`;
    if (goals.length) html += `<section class="section"><div class="section-head"><h2 class="section-title">Goals</h2></div><ul class="list">${goals.map((g) => `<li class="row"><button class="row-main" data-action="edit-goal" data-id="${g.id}"><div class="row-title">${esc(g.title)}</div>${g.targetDate ? `<div class="row-meta"><span>By ${esc(fmtDateShort(g.targetDate))}</span></div>` : ''}</button><span></span></li>`).join('')}</ul></section>`;
    if (ideas.length) html += `<section class="section"><div class="section-head"><h2 class="section-title">Ideas</h2></div><ul class="list">${ideas.map((i) => `<li class="row"><button class="row-main" data-action="edit-idea" data-id="${i.id}"><div class="row-title" style="white-space:pre-wrap">${esc(i.text)}</div><div class="row-meta"><span>${esc(timeAgo(i.createdAt))}</span></div></button><span></span></li>`).join('')}</ul></section>`;
    return html;
  }

  /* ── Sheet (modal) ─────────────────────────────────────── */
  let sheetEl = null;
  function openSheet(title, bodyHtml, opts) {
    closeSheet();
    opts = opts || {};
    sheetEl = document.createElement('div');
    sheetEl.className = 'sheet-backdrop';
    sheetEl.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head"><h2 class="sheet-title">${esc(title)}</h2><button class="icon-btn" data-sheet-close aria-label="Close">${I.close}</button></div>
      <form data-sheet-form novalidate>${bodyHtml}</form>
    </div>`;
    document.body.appendChild(sheetEl);
    document.body.style.overflow = 'hidden';
    sheetEl.addEventListener('mousedown', (e) => { if (e.target === sheetEl) closeSheet(); });
    $('[data-sheet-close]', sheetEl).addEventListener('click', closeSheet);
    const form = $('form', sheetEl);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (opts.onSubmit) opts.onSubmit(form); });
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sheet-action]');
      if (b && opts.onAction) { e.preventDefault(); opts.onAction(b.dataset.sheetAction, form, b); }
    });
    // Chip pickers
    form.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip-group]');
      if (!chip) return;
      e.preventDefault();
      const group = chip.dataset.chipGroup;
      $$(`[data-chip-group="${group}"]`, form).forEach((c) => c.classList.toggle('selected', c === chip));
      const hidden = $(`input[name="${group}"]`, form);
      if (hidden) hidden.value = chip.dataset.value;
    });
    const first = $(opts.focus || 'input[type="text"], textarea', form);
    if (first) setTimeout(() => { first.focus(); if (opts.selectAll && first.select) first.select(); }, 30);
    return form;
  }
  function closeSheet() {
    if (sheetEl) { sheetEl.remove(); sheetEl = null; document.body.style.overflow = ''; }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); closeMenu(); } });

  function categoryField(selected) {
    return `<div class="field"><label>Area <span style="font-weight:400">(optional)</span></label>
      <input type="hidden" name="categoryId" value="${esc(selected || '')}">
      <div class="chips">
        <button type="button" class="chip ${!selected ? 'selected' : ''}" data-chip-group="categoryId" data-value="">None</button>
        ${state.categories.map((c) => `<button type="button" class="chip ${selected === c.id ? 'selected' : ''}" data-chip-group="categoryId" data-value="${c.id}"><span class="dot" style="background:${c.color};margin-right:6px"></span>${esc(c.name)}</button>`).join('')}
      </div></div>`;
  }
  function remindField(value) {
    return `<div class="field"><label>Reminder</label>
      <select name="remind">${REMIND_OPTIONS.map(([v, l]) => `<option value="${v === null ? '' : v}" ${value === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="hint">${state.settings.notify ? 'Reminders show while Control Room is open.' : 'Turn on notifications in Settings to receive reminders.'}</div></div>`;
  }
  const readRemind = (form) => { const v = form.elements.remind.value; return v === '' ? null : Number(v); };

  /* ── Task editor ───────────────────────────────────────── */
  function openTaskEditor(task, preset) {
    const isNew = !task;
    const t = task || Object.assign({ id: uid(), title: '', date: ui.view === 'today' ? ui.day : todayISO(), time: null, endTime: null, done: false, remind: null, categoryId: null, notes: '' }, preset || {});
    const body = `
      <div class="field"><input class="title-input" type="text" name="title" value="${esc(t.title)}" placeholder="What needs to be done?" autocomplete="off" required></div>
      <div class="field"><label>Day</label><input type="date" name="date" value="${t.date}" required></div>
      <div class="field-row">
        <div class="field"><label>Start time <span style="font-weight:400">(optional)</span></label><input type="time" name="time" value="${t.time || ''}"></div>
        <div class="field"><label>End time <span style="font-weight:400">(optional)</span></label><input type="time" name="endTime" value="${t.endTime || ''}"></div>
      </div>
      <div class="sheet-secondary">
        <button type="button" class="btn small" data-sheet-action="set-today">Today</button>
        <button type="button" class="btn small" data-sheet-action="set-tomorrow">Tomorrow</button>
        <button type="button" class="btn small" data-sheet-action="set-nextweek">Next week</button>
        <button type="button" class="btn small" data-sheet-action="clear-time">No time</button>
      </div>
      ${remindField(t.remind)}
      ${categoryField(t.categoryId)}
      <div class="field"><label>Notes</label><textarea name="notes" placeholder="Details, links, context…">${esc(t.notes || '')}</textarea></div>
      <div class="sheet-actions">
        <button class="btn primary" type="submit">${isNew ? 'Add task' : 'Save'}</button>
        ${!isNew ? `<button type="button" class="btn" data-sheet-action="toggle-done">${t.done ? 'Mark not done' : 'Mark done'}</button>` : ''}
        <span class="spacer"></span>
        ${!isNew ? `<button type="button" class="btn danger" data-sheet-action="delete">Delete</button>` : ''}
      </div>`;
    openSheet(isNew ? 'New task' : 'Edit task', body, {
      selectAll: !isNew,
      onSubmit(form) {
        const title = form.elements.title.value.trim();
        if (!title) { form.elements.title.focus(); return; }
        const date = form.elements.date.value || todayISO();
        const time = form.elements.time.value || null;
        const endTime = form.elements.endTime.value || null;
        if (endTime && !time) {
          toast('Add a start time to set an end time.');
          form.elements.time.focus();
          return;
        }
        const dateChanged = date !== t.date;
        Object.assign(t, { title, date, time, endTime, remind: readRemind(form), categoryId: form.elements.categoryId.value || null, notes: form.elements.notes.value.trim() });
        if (isNew) { t.order = nextOrder(date); t.createdAt = Date.now(); state.tasks.push(t); }
        else if (dateChanged) { t.order = nextOrder(date); delete t.fired; }
        closeSheet(); commit();
        if (isNew && ui.view === 'today' && date !== ui.day) toast(`Planned for ${relDay(date)}.`);
      },
      onAction(action, form) {
        if (action === 'set-today') form.elements.date.value = todayISO();
        if (action === 'set-tomorrow') form.elements.date.value = addDays(todayISO(), 1);
        if (action === 'set-nextweek') form.elements.date.value = addDays(todayISO(), 7);
        if (action === 'clear-time') { form.elements.time.value = ''; form.elements.endTime.value = ''; }
        if (action === 'toggle-done') { toggleTask(t.id); closeSheet(); }
        if (action === 'delete') { deleteTask(t.id); closeSheet(); }
      },
    });
  }
  function toggleTask(id) {
    const t = taskById(id); if (!t) return;
    t.done = !t.done; t.doneAt = t.done ? Date.now() : null;
    commit();
  }
  function deleteTask(id) {
    const idx = state.tasks.findIndex((t) => t.id === id); if (idx < 0) return;
    const [removed] = state.tasks.splice(idx, 1);
    commit();
    toast('Task deleted.', { label: 'Undo', fn: () => { state.tasks.push(removed); commit(); } });
  }
  function moveTask(id, date, keepTime) {
    const t = taskById(id); if (!t) return;
    t.date = date; t.order = nextOrder(date);
    if (!keepTime) { /* keep time by default; times are useful */ }
    commit();
  }
  function pickDateFor(label, current, onPick) {
    openSheet(label, `
      <div class="field"><label>Move to</label><input type="date" name="date" value="${current}" required></div>
      <div class="sheet-secondary">
        <button type="button" class="btn small" data-sheet-action="today">Today</button>
        <button type="button" class="btn small" data-sheet-action="tomorrow">Tomorrow</button>
        <button type="button" class="btn small" data-sheet-action="nextweek">Next week</button>
      </div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Move</button></div>`, {
      focus: 'input[type="date"]',
      onSubmit(form) { const d = form.elements.date.value; if (!d) return; closeSheet(); onPick(d); },
      onAction(a, form) {
        const map = { today: todayISO(), tomorrow: addDays(todayISO(), 1), nextweek: addDays(todayISO(), 7) };
        form.elements.date.value = map[a];
      },
    });
  }

  /* ── Event editor ──────────────────────────────────────── */
  function openEventEditor(ev, preset) {
    const isNew = !ev;
    const e = ev || Object.assign({ id: uid(), title: '', date: addDays(todayISO(), 1), time: null, remind: null, categoryId: null, notes: '' }, preset || {});
    const body = `
      <div class="field"><input class="title-input" type="text" name="title" value="${esc(e.title)}" placeholder="Appointment, deadline, plan…" autocomplete="off" required></div>
      <div class="field-row">
        <div class="field"><label>Date</label><input type="date" name="date" value="${e.date}" required></div>
        <div class="field"><label>Time <span style="font-weight:400">(optional)</span></label><input type="time" name="time" value="${e.time || ''}"></div>
      </div>
      ${remindField(e.remind)}
      ${categoryField(e.categoryId)}
      <div class="field"><label>Notes</label><textarea name="notes" placeholder="Where, who, what to bring…">${esc(e.notes || '')}</textarea></div>
      <div class="sheet-actions">
        <button class="btn primary" type="submit">${isNew ? 'Add event' : 'Save'}</button>
        ${!isNew ? `<button type="button" class="btn" data-sheet-action="to-task">Make it a task</button>` : ''}
        <span class="spacer"></span>
        ${!isNew ? `<button type="button" class="btn danger" data-sheet-action="delete">Delete</button>` : ''}
      </div>`;
    openSheet(isNew ? 'New event' : 'Edit event', body, {
      selectAll: !isNew,
      onSubmit(form) {
        const title = form.elements.title.value.trim();
        if (!title) { form.elements.title.focus(); return; }
        Object.assign(e, { title, date: form.elements.date.value || e.date, time: form.elements.time.value || null, remind: readRemind(form), categoryId: form.elements.categoryId.value || null, notes: form.elements.notes.value.trim() });
        if (isNew) { e.createdAt = Date.now(); state.events.push(e); }
        closeSheet(); commit();
      },
      onAction(action) {
        if (action === 'delete') { deleteEvent(e.id); closeSheet(); }
        if (action === 'to-task') {
          state.tasks.push({ id: uid(), title: e.title, date: e.date, time: e.time, endTime: null, remind: e.remind, categoryId: e.categoryId, notes: e.notes, done: false, order: nextOrder(e.date), createdAt: Date.now() });
          state.events = state.events.filter((x) => x.id !== e.id);
          closeSheet(); commit(); toast(`Now a task for ${relDay(e.date)}.`);
        }
      },
    });
  }
  function deleteEvent(id) {
    const idx = state.events.findIndex((e) => e.id === id); if (idx < 0) return;
    const [removed] = state.events.splice(idx, 1);
    commit();
    toast('Event deleted.', { label: 'Undo', fn: () => { state.events.push(removed); commit(); } });
  }

  /* ── Goal editor ───────────────────────────────────────── */
  function openGoalEditor(goal, preset) {
    const isNew = !goal;
    const g = goal || Object.assign({ id: uid(), title: '', why: '', targetDate: '', categoryId: null, steps: [], status: 'active' }, preset || {});
    const body = `
      <div class="field"><input class="title-input" type="text" name="title" value="${esc(g.title)}" placeholder="What do you want to achieve?" autocomplete="off" required></div>
      <div class="field"><label>Why it matters <span style="font-weight:400">(optional)</span></label><textarea name="why" placeholder="A sentence to remind you when motivation dips.">${esc(g.why || '')}</textarea></div>
      <div class="field"><label>Target date <span style="font-weight:400">(optional)</span></label><input type="date" name="targetDate" value="${g.targetDate || ''}"></div>
      ${categoryField(g.categoryId)}
      <div class="sheet-actions">
        <button class="btn primary" type="submit">${isNew ? 'Add goal' : 'Save'}</button>
        ${!isNew ? `<button type="button" class="btn" data-sheet-action="toggle-status">${g.status === 'done' ? 'Reopen' : 'Mark achieved'}</button>` : ''}
        <span class="spacer"></span>
        ${!isNew ? `<button type="button" class="btn danger" data-sheet-action="delete">Delete</button>` : ''}
      </div>`;
    openSheet(isNew ? 'New goal' : 'Edit goal', body, {
      selectAll: !isNew,
      onSubmit(form) {
        const title = form.elements.title.value.trim();
        if (!title) { form.elements.title.focus(); return; }
        Object.assign(g, { title, why: form.elements.why.value.trim(), targetDate: form.elements.targetDate.value || '', categoryId: form.elements.categoryId.value || null });
        if (isNew) { g.createdAt = Date.now(); g.order = state.goals.length + 1; state.goals.push(g); }
        closeSheet(); commit();
      },
      onAction(action) {
        if (action === 'toggle-status') { g.status = g.status === 'done' ? 'active' : 'done'; g.doneAt = g.status === 'done' ? Date.now() : null; closeSheet(); commit(); }
        if (action === 'delete') {
          const idx = state.goals.indexOf(g); if (idx >= 0) state.goals.splice(idx, 1);
          closeSheet(); commit();
          toast('Goal deleted.', { label: 'Undo', fn: () => { state.goals.push(g); commit(); } });
        }
      },
    });
  }
  function openStepEditor(goal, step) {
    openSheet('Edit step', `
      <div class="field"><input type="text" name="text" value="${esc(step.text)}" required autocomplete="off"></div>
      <div class="sheet-actions">
        <button class="btn primary" type="submit">Save</button>
        <button type="button" class="btn" data-sheet-action="plan">Plan for today</button>
        <span class="spacer"></span>
        <button type="button" class="btn danger" data-sheet-action="delete">Delete</button>
      </div>`, {
      selectAll: true,
      onSubmit(form) { const v = form.elements.text.value.trim(); if (!v) return; step.text = v; closeSheet(); commit(); },
      onAction(a) {
        if (a === 'delete') { goal.steps = goal.steps.filter((s) => s !== step); closeSheet(); commit(); }
        if (a === 'plan') { planStep(goal, step); closeSheet(); }
      },
    });
  }
  function planStep(goal, step, date) {
    date = date || todayISO();
    state.tasks.push({ id: uid(), title: step.text, date, time: null, endTime: null, remind: null, categoryId: goal.categoryId || null, notes: '', done: false, order: nextOrder(date), goalId: goal.id, stepId: step.id, createdAt: Date.now() });
    commit();
    toast(`Added to ${relDay(date)}’s plan.`, { label: 'View', fn: () => { ui.view = 'today'; ui.day = date; render(); } });
  }

  /* ── Idea editor ───────────────────────────────────────── */
  function openIdeaEditor(idea) {
    openSheet('Edit idea', `
      <div class="field"><textarea name="text" style="min-height:120px" required>${esc(idea.text)}</textarea></div>
      ${categoryField(idea.categoryId)}
      <div class="sheet-actions">
        <button class="btn primary" type="submit">Save</button>
        <span class="spacer"></span>
        <button type="button" class="btn danger" data-sheet-action="delete">Delete</button>
      </div>`, {
      onSubmit(form) {
        const v = form.elements.text.value.trim(); if (!v) return;
        idea.text = v; idea.categoryId = form.elements.categoryId.value || null;
        closeSheet(); commit();
      },
      onAction(a) { if (a === 'delete') { deleteIdea(idea.id); closeSheet(); } },
    });
  }
  function deleteIdea(id) {
    const idx = state.ideas.findIndex((i) => i.id === id); if (idx < 0) return;
    const [removed] = state.ideas.splice(idx, 1);
    commit();
    toast('Idea deleted.', { label: 'Undo', fn: () => { state.ideas.push(removed); commit(); } });
  }

  /* ── Area editor ───────────────────────────────────────── */
  function openAreaEditor(cat) {
    const isNew = !cat;
    const c = cat || { id: uid(), name: '', color: COLORS[state.categories.length % COLORS.length] };
    openSheet(isNew ? 'New area' : 'Edit area', `
      <div class="field"><input class="title-input" type="text" name="name" value="${esc(c.name)}" placeholder="e.g. Health, Work, Home, Thesis" autocomplete="off" required></div>
      <div class="field"><label>Colour</label>
        <input type="hidden" name="color" value="${c.color}">
        <div class="swatches">${COLORS.map((col) => `<button type="button" class="swatch ${col === c.color ? 'selected' : ''}" data-chip-group="color" data-value="${col}" style="background:${col}" aria-label="Colour"></button>`).join('')}</div>
      </div>
      <div class="sheet-actions">
        <button class="btn primary" type="submit">${isNew ? 'Create' : 'Save'}</button>
        <span class="spacer"></span>
        ${!isNew ? `<button type="button" class="btn danger" data-sheet-action="delete">Delete area</button>` : ''}
      </div>
      ${!isNew ? `<div class="hint small-muted" style="margin-top:8px">Deleting an area keeps its items; they simply become unassigned.</div>` : ''}`, {
      selectAll: !isNew,
      onSubmit(form) {
        const name = form.elements.name.value.trim(); if (!name) return;
        c.name = name; c.color = form.elements.color.value;
        if (isNew) { c.order = state.categories.length + 1; state.categories.push(c); }
        closeSheet(); commit();
      },
      onAction(a) {
        if (a === 'delete') {
          state.categories = state.categories.filter((x) => x.id !== c.id);
          [state.tasks, state.events, state.goals, state.ideas].forEach((arr) => arr.forEach((it) => { if (it.categoryId === c.id) it.categoryId = null; }));
          if (ui.areaId === c.id) ui.areaId = null;
          closeSheet(); commit();
        }
      },
    });
  }
  // The swatch picker reuses chip-group but with .selected on .swatch – handled by same listener.

  /* ── Settings ──────────────────────────────────────────── */
  function openSettings() {
    const perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    const body = `
      <div class="setting"><div><div class="setting-title">Appearance</div></div>
        <div class="seg">${['system', 'light', 'dark'].map((t) => `<button type="button" class="${state.settings.theme === t ? 'on' : ''}" data-sheet-action="theme-${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
      <div class="setting"><div><div class="setting-title">Reminders</div><div class="setting-sub">${perm === 'unsupported' ? 'Notifications are not supported in this browser.' : perm === 'denied' ? 'Blocked by the browser. Allow notifications for this site to enable.' : state.settings.notify ? 'On — you will be reminded while the app is open.' : 'Get notified when a timed task or event is approaching.'}</div></div>
        ${perm === 'unsupported' || perm === 'denied' ? '' : `<button type="button" class="btn small ${state.settings.notify ? '' : 'primary'}" data-sheet-action="toggle-notify">${state.settings.notify ? 'Turn off' : 'Turn on'}</button>`}</div>
      ${state.settings.notify && perm === 'granted' ? `<div class="setting"><div><div class="setting-title">Test reminder</div></div><button type="button" class="btn small" data-sheet-action="test-notify">Send</button></div>` : ''}
      <div class="setting"><div><div class="setting-title">Tidy up</div><div class="setting-sub">Remove completed tasks from days before today.</div></div><button type="button" class="btn small" data-sheet-action="clear-old">Clear</button></div>
      <div class="setting"><div><div class="setting-title">Back up</div><div class="setting-sub">Your data lives only on this device. Export a copy now and then.</div></div>
        <div style="display:flex;gap:6px"><button type="button" class="btn small" data-sheet-action="export">Export</button><button type="button" class="btn small" data-sheet-action="import">Import</button></div></div>
      <input type="file" accept="application/json" name="importFile" hidden>
      ${installPrompt ? `<div class="setting"><div><div class="setting-title">Install Control Room</div><div class="setting-sub">Add it to your home screen for quick access.</div></div><button type="button" class="btn small primary" data-sheet-action="install">Install</button></div>` : ''}
      <div class="small-muted" style="margin-top:16px;text-align:center">Control Room · works offline</div>`;
    openSheet('Settings', body, {
      focus: '[data-sheet-close]',
      onAction(a, form) {
        if (a.startsWith('theme-')) { state.settings.theme = a.slice(6); save(); applyTheme(); openSettings(); }
        if (a === 'toggle-notify') {
          if (state.settings.notify) { state.settings.notify = false; save(); openSettings(); }
          else Notification.requestPermission().then((p) => { if (p === 'granted') { state.settings.notify = true; save(); toast('Reminders are on.'); } else toast('Notifications were not allowed.'); openSettings(); });
        }
        if (a === 'test-notify') notify('Control Room', 'This is what a reminder looks like.', 'test');
        if (a === 'clear-old') {
          const before = state.tasks.length; const today = todayISO();
          state.tasks = state.tasks.filter((t) => !(t.done && t.date < today));
          const n = before - state.tasks.length; commit(); toast(n ? `Removed ${n} completed task${n > 1 ? 's' : ''}.` : 'Nothing to clear.');
        }
        if (a === 'export') {
          const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
          const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = `control-room-${todayISO()}.json`; a2.click();
          setTimeout(() => URL.revokeObjectURL(a2.href), 2000);
        }
        if (a === 'import') {
          const input = form.elements.importFile;
          input.onchange = () => {
            const f = input.files[0]; if (!f) return;
            const r = new FileReader();
            r.onload = () => {
              try {
                const data = JSON.parse(r.result);
                if (!data || !Array.isArray(data.tasks)) throw new Error('bad');
                state = Object.assign(defaults(), data); state.settings = Object.assign(defaults().settings, data.settings || {});
                localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
                closeSheet(); render(); toast('Data imported.');
              } catch (e) { toast('That file could not be read.'); }
            };
            r.readAsText(f);
          };
          input.click();
        }
        if (a === 'install' && installPrompt) { installPrompt.prompt(); installPrompt = null; closeSheet(); }
      },
    });
  }

  /* ── Context menus ─────────────────────────────────────── */
  let menuEl = null;
  function openMenu(anchor, items) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'menu';
    menuEl.innerHTML = items.map((it) => it === '-' ? '<hr>' : `<button type="button" class="${it.danger ? 'danger' : ''}">${esc(it.label)}</button>`).join('');
    document.body.appendChild(menuEl);
    const btns = $$('button', menuEl); let k = 0;
    items.forEach((it) => { if (it === '-') return; const b = btns[k++]; b.addEventListener('click', () => { closeMenu(); it.fn(); }); });
    const r = anchor.getBoundingClientRect(); const mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
    let left = Math.min(r.right - mw, window.innerWidth - mw - 8); left = Math.max(8, left);
    let top = r.bottom + 6; if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    menuEl.style.left = left + 'px'; menuEl.style.top = top + 'px';
    setTimeout(() => document.addEventListener('pointerdown', onDocDown, { once: true }), 0);
  }
  function onDocDown(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }

  function taskMenu(anchor, t) {
    openMenu(anchor, [
      { label: t.done ? 'Mark not done' : 'Mark done', fn: () => toggleTask(t.id) },
      { label: 'Edit…', fn: () => openTaskEditor(t) },
      '-',
      { label: 'Move to today', fn: () => moveTask(t.id, todayISO()) },
      { label: 'Move to tomorrow', fn: () => moveTask(t.id, addDays(todayISO(), 1)) },
      { label: 'Pick a day…', fn: () => pickDateFor('Reschedule', t.date, (d) => moveTask(t.id, d)) },
      '-',
      { label: 'Delete', danger: true, fn: () => deleteTask(t.id) },
    ]);
  }

  /* ── Drag to reorder (pointer-based; works with touch) ─── */
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('[data-grip]'); if (!grip) return;
    const item = grip.closest('[data-sortable-item]'); const list = item && item.closest('[data-sortable]'); if (!list) return;
    e.preventDefault();
    drag = { item, list, over: null, pos: null };
    item.classList.add('dragging');
    grip.setPointerCapture && grip.setPointerCapture(e.pointerId);
    document.body.style.userSelect = 'none';
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const over = el && el.closest('[data-sortable-item]');
    $$('.drag-over-top, .drag-over-bottom', drag.list).forEach((x) => x.classList.remove('drag-over-top', 'drag-over-bottom'));
    if (!over || over === drag.item || over.closest('[data-sortable]') !== drag.list) { drag.over = null; return; }
    const r = over.getBoundingClientRect();
    drag.pos = e.clientY < r.top + r.height / 2 ? 'top' : 'bottom';
    drag.over = over;
    over.classList.add(drag.pos === 'top' ? 'drag-over-top' : 'drag-over-bottom');
    // auto-scroll near edges
    if (e.clientY < 80) window.scrollBy(0, -8); else if (e.clientY > window.innerHeight - 80) window.scrollBy(0, 8);
  });
  function endDrag() {
    if (!drag) return;
    const { item, list, over, pos } = drag;
    item.classList.remove('dragging');
    $$('.drag-over-top, .drag-over-bottom', list).forEach((x) => x.classList.remove('drag-over-top', 'drag-over-bottom'));
    document.body.style.userSelect = '';
    if (over) {
      if (pos === 'top') list.insertBefore(item, over); else list.insertBefore(item, over.nextSibling);
      const ids = $$('[data-sortable-item]', list).map((x) => x.dataset.id);
      if (list.dataset.sortable === 'tasks') ids.forEach((id, i) => { const t = taskById(id); if (t) t.order = i + 1; });
      if (list.dataset.sortable === 'areas') ids.forEach((id, i) => { const c = catById(id); if (c) c.order = i + 1; });
      commit();
    }
    drag = null;
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  /* ── Reminders ─────────────────────────────────────────── */
  function notify(title, body, tag) {
    toast(`<strong>${esc(title)}</strong> ${esc(body)}`);
    if (navigator.vibrate) { try { navigator.vibrate([80, 40, 80]); } catch (e) { /* ignore */ } }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = { body, tag, icon: './icon-192.png', badge: './icon-192.png', renotify: true };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts)).catch(() => { try { new Notification(title, opts); } catch (e) { /* ignore */ } });
    } else { try { new Notification(title, opts); } catch (e) { /* ignore */ } }
  }
  function checkReminders() {
    if (!state.settings.notify) return;
    const today = todayISO(); const nm = nowMin(); let changed = false;
    const check = (item, kind) => {
      if (item.date !== today || !item.time || item.remind == null || item.done) return;
      const tm = toMin(item.time);
      const base = `${kind}:${item.id}:${item.date}:${item.time}`;
      if (item.remind > 0 && nm >= tm - item.remind && nm < tm && !state.fired[base + ':pre']) {
        state.fired[base + ':pre'] = Date.now(); changed = true;
        notify(item.title, `In ${tm - nm} min · ${fmtTime(item.time)}`, base);
      }
      if (nm >= tm && nm < tm + 3 && !state.fired[base + ':at']) {
        state.fired[base + ':at'] = Date.now(); changed = true;
        notify(item.title, kind === 'event' ? `Now · ${fmtTime(item.time)}` : `It's time · ${fmtTime(item.time)}`, base);
      }
    };
    state.tasks.forEach((t) => check(t, 'task'));
    state.events.forEach((e) => check(e, 'event'));
    // prune old entries
    const cutoff = Date.now() - 2 * 86400000;
    Object.keys(state.fired).forEach((k) => { if (state.fired[k] < cutoff) { delete state.fired[k]; changed = true; } });
    if (changed) save();
  }
  setInterval(checkReminders, 20000);

  // Re-render every minute so "Now" / overdue states stay honest; roll the day over at midnight.
  let lastDay = todayISO();
  setInterval(() => {
    const t = todayISO();
    if (t !== lastDay) { if (ui.day === lastDay) ui.day = t; lastDay = t; }
    if (ui.view === 'today' && !sheetEl && !drag) render();
  }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkReminders(); if (!sheetEl) render(); } });

  /* ── Install prompt ────────────────────────────────────── */
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

  /* ── Global event delegation ───────────────────────────── */
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('.nav-btn');
    if (navBtn) { ui.view = navBtn.dataset.view; if (ui.view !== 'areas') ui.areaId = null; render(); window.scrollTo(0, 0); return; }
    const el = e.target.closest('[data-action]');
    if (!el || el.tagName === 'FORM') return;
    const a = el.dataset.action, id = el.dataset.id;
    switch (a) {
      case 'settings': openSettings(); break;
      case 'day-prev': ui.day = addDays(ui.day, -1); render(); break;
      case 'day-next': ui.day = addDays(ui.day, 1); render(); break;
      case 'day-today': ui.day = todayISO(); render(); break;
      case 'toggle-task': toggleTask(id); break;
      case 'edit-task': { const t = taskById(id); if (t) openTaskEditor(t); break; }
      case 'task-menu': { const t = taskById(id); if (t) taskMenu(el, t); break; }
      case 'task-to-today': moveTask(id, todayISO()); toast('Moved to today.'); break;
      case 'task-pick-date': { const t = taskById(id); if (t) pickDateFor('Reschedule', todayISO(), (d) => { moveTask(id, d); toast(`Moved to ${relDay(d)}.`); }); break; }
      case 'new-event': openEventEditor(null); break;
      case 'new-future-task': openTaskEditor(null, { date: addDays(todayISO(), 1) }); break;
      case 'edit-event': { const ev = eventById(id); if (ev) openEventEditor(ev); break; }
      case 'event-menu': { const ev = eventById(id); if (ev) openMenu(el, [
        { label: 'Edit…', fn: () => openEventEditor(ev) },
        { label: 'Move to tomorrow', fn: () => { ev.date = addDays(todayISO(), 1); commit(); } },
        { label: 'Pick a day…', fn: () => pickDateFor('Reschedule', ev.date, (d) => { ev.date = d; commit(); }) },
        '-',
        { label: 'Delete', danger: true, fn: () => deleteEvent(ev.id) },
      ]); break; }
      case 'toggle-past': ui.showPastEvents = !ui.showPastEvents; render(); break;
      case 'clear-past-events': { const today = todayISO(); state.events = state.events.filter((ev) => ev.date >= today); commit(); break; }
      case 'new-goal': openGoalEditor(null); break;
      case 'edit-goal': { const g = goalById(id); if (g) openGoalEditor(g); break; }
      case 'goal-menu': { const g = goalById(id); if (g) openMenu(el, [
        { label: 'Edit…', fn: () => openGoalEditor(g) },
        { label: g.status === 'done' ? 'Reopen' : 'Mark achieved', fn: () => { g.status = g.status === 'done' ? 'active' : 'done'; g.doneAt = g.status === 'done' ? Date.now() : null; commit(); } },
        '-',
        { label: 'Delete', danger: true, fn: () => { state.goals = state.goals.filter((x) => x !== g); commit(); toast('Goal deleted.', { label: 'Undo', fn: () => { state.goals.push(g); commit(); } }); } },
      ]); break; }
      case 'toggle-done-goals': ui.showDoneGoals = !ui.showDoneGoals; render(); break;
      case 'toggle-step': { const g = goalById(el.dataset.goal); const s = g && g.steps.find((x) => x.id === id); if (s) { s.done = !s.done; commit(); } break; }
      case 'edit-step': { const g = goalById(el.dataset.goal); const s = g && g.steps.find((x) => x.id === id); if (s) openStepEditor(g, s); break; }
      case 'step-menu': { const g = goalById(el.dataset.goal); const s = g && g.steps.find((x) => x.id === id); if (s) openMenu(el, [
        { label: 'Plan for today', fn: () => planStep(g, s) },
        { label: 'Plan for tomorrow', fn: () => planStep(g, s, addDays(todayISO(), 1)) },
        { label: 'Edit…', fn: () => openStepEditor(g, s) },
        '-',
        { label: 'Move up', fn: () => { const i = g.steps.indexOf(s); if (i > 0) { g.steps.splice(i, 1); g.steps.splice(i - 1, 0, s); commit(); } } },
        { label: 'Move down', fn: () => { const i = g.steps.indexOf(s); if (i < g.steps.length - 1) { g.steps.splice(i, 1); g.steps.splice(i + 1, 0, s); commit(); } } },
        '-',
        { label: 'Delete', danger: true, fn: () => { g.steps = g.steps.filter((x) => x !== s); commit(); } },
      ]); break; }
      case 'edit-idea': { const i = ideaById(id); if (i) openIdeaEditor(i); break; }
      case 'idea-menu': { const i = ideaById(id); if (i) openMenu(el, [
        { label: i.pinned ? 'Unpin' : 'Pin to top', fn: () => { i.pinned = !i.pinned; commit(); } },
        { label: 'Edit…', fn: () => openIdeaEditor(i) },
        '-',
        { label: 'Turn into a task', fn: () => openTaskEditor(null, { title: firstLine(i.text), notes: rest(i.text), categoryId: i.categoryId }) },
        { label: 'Turn into an event', fn: () => openEventEditor(null, { title: firstLine(i.text), notes: rest(i.text), categoryId: i.categoryId }) },
        { label: 'Turn into a goal', fn: () => openGoalEditor(null, { title: firstLine(i.text), why: rest(i.text), categoryId: i.categoryId }) },
        '-',
        { label: 'Delete', danger: true, fn: () => deleteIdea(i.id) },
      ]); break; }
      case 'new-area': openAreaEditor(null); break;
      case 'open-area': ui.areaId = id; render(); window.scrollTo(0, 0); break;
      case 'close-area': ui.areaId = null; render(); break;
      case 'edit-area': { const c = catById(id); if (c) openAreaEditor(c); break; }
      case 'area-new-task': openTaskEditor(null, { categoryId: id, date: todayISO() }); break;
      case 'area-new-event': openEventEditor(null, { categoryId: id }); break;
      case 'area-new-goal': openGoalEditor(null, { categoryId: id }); break;
      case 'area-new-idea': openSheet('New idea', `<div class="field"><textarea name="text" style="min-height:120px" placeholder="What's on your mind?"></textarea></div><div class="sheet-actions"><button class="btn primary" type="submit">Save</button></div>`, {
        onSubmit(form) { const v = form.elements.text.value.trim(); if (!v) return; state.ideas.push({ id: uid(), text: v, createdAt: Date.now(), categoryId: id, pinned: false }); closeSheet(); commit(); },
      }); break;
    }
  });
  const firstLine = (s) => s.split('\n')[0].trim().slice(0, 140);
  const rest = (s) => s.split('\n').slice(1).join('\n').trim();

  // Idea "edit" via keyboard on the text div
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.idea-text')) { e.preventDefault(); e.target.click(); }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target;
    const a = form.dataset.action;
    if (a === 'add-step') {
      e.preventDefault();
      const g = goalById(form.dataset.goal); const v = form.elements.text.value.trim();
      if (!g || !v) return;
      g.steps = g.steps || []; g.steps.push({ id: uid(), text: v, done: false });
      commit();
      const again = $(`form[data-goal="${g.id}"] input`); if (again) again.focus();
    }
    if (a === 'add-idea') {
      e.preventDefault();
      const v = form.elements.text.value.trim(); if (!v) return;
      state.ideas.push({ id: uid(), text: v, createdAt: Date.now(), categoryId: null, pinned: false });
      commit();
      const ta = $('.capture textarea'); if (ta) ta.focus();
    }
  });
  // Enter saves an idea; Shift+Enter makes a new line. Auto-grow the textarea.
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('.capture textarea') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.matches('.capture textarea')) { e.target.style.height = 'auto'; e.target.style.height = Math.min(200, e.target.scrollHeight) + 'px'; }
  });

  /* ── Quick add (today) ─────────────────────────────────── */
  $('#quickadd form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#qa-title'); const timeInput = $('#qa-time'); const endInput = $('#qa-end');
    let title = input.value.trim(); if (!title) return;
    let time = timeInput.value || null;
    let endTime = endInput.value || null;
    if (!time && endTime) {
      toast('Add a start time to set an end time.');
      timeInput.focus();
      return;
    }
    if (!time) {
      const p = parseInlineTime(title);
      if (p.time) { title = p.title || title; time = p.time; endTime = p.endTime || null; }
    }
    const date = ui.day;
    state.tasks.push({ id: uid(), title, date, time, endTime, remind: time ? 0 : null, categoryId: null, notes: '', done: false, order: nextOrder(date), createdAt: Date.now() });
    input.value = ''; timeInput.value = ''; endInput.value = '';
    commit();
    input.focus();
  });

  /* ── Service worker ────────────────────────────────────── */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed', err));
    });
  }

  /* ── Boot ──────────────────────────────────────────────── */
  $('#nav').innerHTML = `<div class="nav-brand brand"><span class="brand-mark"></span>Control Room</div><div class="nav-inner">${[
    ['today', 'Today'], ['upcoming', 'Upcoming'], ['goals', 'Goals'], ['ideas', 'Ideas'], ['areas', 'Areas'],
  ].map(([v, l]) => `<button class="nav-btn" data-view="${v}" type="button">${I.nav[v]}<span class="nav-label">${l}</span></button>`).join('')}</div>`;
  $('#settings-btn').innerHTML = I.gear;
  $('#qa-submit').innerHTML = I.plus;
  render();
  checkReminders();
})();
