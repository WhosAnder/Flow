/* ==========================================================
   Flow — lógica de la app (sin dependencias)
   Los datos viven en localStorage del navegador.
   ========================================================== */
(() => {
  'use strict';

  const STORE_KEY = 'flow:data:v1';
  const THEME_KEY = 'flow:theme';
  const RING_C = 2 * Math.PI * 88;      // circunferencia del anillo grande
  const MINI_C = 2 * Math.PI * 15;      // circunferencia del anillo pequeño

  // ---------- Estado ----------
  /** @type {{tasks: Task[], log: Record<string, number>, activeId: string|null, filter: string, doneOpen: boolean}} */
  let state = load();
  let draft = { estimate: 25, prio: 'med' };
  let lastDeleted = null;
  let toastTimer = null;
  let editingId = null;
  let editPrio = 'med';

  /**
   * @typedef {{id:string,title:string,tag:string,prio:'low'|'med'|'high',estimate:number,
   *   spent:number,runningSince:number|null,done:boolean,createdAt:number,doneAt:number|null,notified:boolean}} Task
   */

  function load() {
    const base = { tasks: [], log: {}, activeId: null, filter: 'all', doneOpen: true };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return { ...base, ...JSON.parse(raw) };
    } catch (e) { /* almacenamiento no disponible */ }
    return base;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignorar */ }
  }

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const dayKey = (d = new Date()) => {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };
  const spentOf = (t, now = Date.now()) => t.spent + (t.runningSince ? now - t.runningSince : 0);
  const running = () => state.tasks.find(t => t.runningSince);

  function clock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
             : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  function shortClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
  }
  function human(min) {
    min = Math.round(min);
    if (min < 60) return `${min}m`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  function estLabel(min) {
    return min >= 60 ? human(min) : `${min}m`;
  }

  /** Agrega tiempo al registro diario, repartiéndolo si cruza medianoche. */
  function addToLog(from, to) {
    let start = from;
    while (start < to) {
      const d = new Date(start);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      const end = Math.min(to, next);
      const k = dayKey(d);
      state.log[k] = (state.log[k] || 0) + (end - start);
      start = end;
    }
  }
  function focusToday(now = Date.now()) {
    let ms = state.log[dayKey()] || 0;
    const r = running();
    if (r) {
      const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
      ms += now - Math.max(r.runningSince, midnight.getTime());
    }
    return ms;
  }

  /** Detecta "45m", "1h", "1h30", "1.5h" y "#etiqueta" dentro del título. */
  function parseTitle(raw) {
    let title = raw, estimate = null, tag = null;
    const tagM = title.match(/(?:^|\s)#([\p{L}\p{N}_-]{1,24})/u);
    if (tagM) { tag = tagM[1]; title = title.replace(tagM[0], ' '); }
    const timeM = title.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*h(?:\s*(\d{1,2})\s*m?)?(?=\s|$)|(?:^|\s)(\d{1,3})\s*(?:m|min)(?=\s|$)/i);
    if (timeM) {
      if (timeM[1]) estimate = Math.round(parseFloat(timeM[1].replace(',', '.')) * 60 + (timeM[2] ? +timeM[2] : 0));
      else estimate = +timeM[3];
      title = title.replace(timeM[0], ' ');
    }
    return { title: title.replace(/\s+/g, ' ').trim(), estimate, tag };
  }

  // ---------- Acciones ----------
  function addTask(raw) {
    const p = parseTitle(raw);
    if (!p.title) return false;
    const tagVal = (p.tag || $('#newTag').value || '').replace(/^#/, '').trim();
    const t = {
      id: uid(),
      title: p.title,
      tag: tagVal,
      prio: draft.prio,
      estimate: clampEst(p.estimate || draft.estimate),
      spent: 0, runningSince: null, done: false,
      createdAt: Date.now(), doneAt: null, notified: false,
    };
    // Inserta antes de las de menor prioridad para mantener un orden natural
    state.tasks.push(t);
    save(); render();
    const li = document.querySelector(`[data-id="${t.id}"]`);
    li && li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  }
  const clampEst = n => Math.min(600, Math.max(1, Math.round(+n || 25)));

  function pause(t, now = Date.now()) {
    if (!t || !t.runningSince) return;
    addToLog(t.runningSince, now);
    t.spent += now - t.runningSince;
    t.runningSince = null;
  }
  function start(t) {
    const now = Date.now();
    const r = running();
    if (r && r !== t) pause(r, now);
    t.runningSince = now;
    state.activeId = t.id;
    askNotify();
    unlockAudio();
  }
  function toggleTimer(id) {
    const t = byId(id); if (!t || t.done) return;
    t.runningSince ? pause(t) : start(t);
    save(); render();
  }
  function toggleDone(id) {
    const t = byId(id); if (!t) return;
    if (!t.done) {
      pause(t);
      t.done = true; t.doneAt = Date.now();
      if (state.activeId === t.id) state.activeId = null;
      const el = document.querySelector(`[data-id="${id}"]`);
      if (el) {
        el.classList.add('is-done');
        save();
        setTimeout(render, 420);   // deja ver la animación antes de moverla
        chime(true);
        updateSummary();
        return;
      }
    } else {
      t.done = false; t.doneAt = null;
    }
    save(); render();
  }
  function removeTask(id) {
    const i = state.tasks.findIndex(t => t.id === id);
    if (i < 0) return;
    const [t] = state.tasks.splice(i, 1);
    pause(t);
    if (state.activeId === id) state.activeId = null;
    lastDeleted = { task: t, index: i };
    save(); render();
    toast(`“${t.title.length > 28 ? t.title.slice(0, 28) + '…' : t.title}” eliminada`, () => {
      if (!lastDeleted) return;
      state.tasks.splice(lastDeleted.index, 0, lastDeleted.task);
      lastDeleted = null; save(); render();
    });
  }
  const byId = id => state.tasks.find(t => t.id === id);

  // ---------- Render ----------
  const tpl = $('#taskTpl');
  const pendingList = $('#pendingList');
  const doneList = $('#doneList');

  function visible(t) {
    return state.filter === 'all' || (state.filter === '__none' ? !t.tag : t.tag === state.filter);
  }

  function render() {
    const tags = [...new Set(state.tasks.map(t => t.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (state.filter !== 'all' && state.filter !== '__none' && !tags.includes(state.filter)) state.filter = 'all';

    renderFilters(tags);
    $('#tagList').innerHTML = tags.map(t => `<option value="${esc(t)}">`).join('');

    const pending = state.tasks.filter(t => !t.done && visible(t));
    const done = state.tasks.filter(t => t.done && visible(t)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

    pendingList.replaceChildren(...pending.map(taskEl));
    doneList.replaceChildren(...done.map(taskEl));

    $('#pendingCount').textContent = pending.length;
    $('#doneCount').textContent = done.length;
    $('#emptyState').hidden = pending.length > 0;
    $('#doneSection').hidden = done.length === 0;
    $('#doneToggle').setAttribute('aria-expanded', String(state.doneOpen));
    doneList.hidden = !state.doneOpen;

    const totalEst = pending.reduce((s, t) => s + t.estimate, 0);
    $('#pendingMeta').textContent = pending.length ? `${human(totalEst)} planeado` : '';

    renderWeek();
    tick();
  }

  function renderFilters(tags) {
    const nav = $('#filters');
    if (!tags.length) { nav.innerHTML = ''; return; }
    const count = f => state.tasks.filter(t => !t.done && (f === 'all' || t.tag === f)).length;
    const items = [['all', 'Todas'], ...tags.map(t => [t, '#' + t])];
    nav.innerHTML = items.map(([v, label]) =>
      `<button type="button" class="filter${state.filter === v ? ' is-on' : ''}" data-filter="${esc(v)}">${esc(label)}<span class="n">${count(v)}</span></button>`
    ).join('');
  }

  function taskEl(t) {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.dataset.id = t.id;
    li.dataset.prio = t.prio;
    li.classList.toggle('is-done', t.done);
    li.classList.toggle('is-running', !!t.runningSince);
    if (t.done) li.draggable = false;
    $('.task-title', li).textContent = t.title;
    $('.task-tag', li).textContent = t.tag ? '#' + t.tag : '';
    $('.t-est', li).textContent = estLabel(t.estimate);
    $('.check', li).setAttribute('aria-label', t.done ? 'Marcar como pendiente' : 'Marcar como completada');
    $('.play', li).setAttribute('aria-label', t.runningSince ? 'Pausar' : 'Iniciar temporizador');
    return li;
  }

  /** Actualiza solo lo que cambia cada segundo (sin rehacer la lista). */
  function tick() {
    const now = Date.now();
    for (const li of document.querySelectorAll('.task')) {
      const t = byId(li.dataset.id); if (!t) continue;
      const ms = spentOf(t, now);
      const ratio = ms / (t.estimate * 60000);
      $('.t-spent', li).textContent = shortClock(ms);
      $('.bar-fill', li).style.width = Math.min(100, ratio * 100) + '%';
      li.classList.toggle('is-over', !t.done && ratio >= 1);
    }

    // Alerta al llegar al tiempo estimado
    const r = running();
    if (r && !r.notified && spentOf(r, now) >= r.estimate * 60000) {
      r.notified = true; save();
      chime();
      notify('Tiempo cumplido', `“${r.title}” llegó a su estimado de ${estLabel(r.estimate)}.`);
      toast(`⏱ Tiempo cumplido en “${r.title}”`);
    }

    renderFocus(now);
    updateSummary(now);
  }

  function renderFocus(now = Date.now()) {
    const panel = $('#focus');
    let t = running() || byId(state.activeId);
    if (t && t.done) t = null;
    $('#focusEmpty').hidden = !!t;
    $('#focusActive').hidden = !t;
    panel.classList.toggle('is-running', !!(t && t.runningSince));
    panel.classList.toggle('is-paused', !!(t && !t.runningSince));
    panel.classList.toggle('is-idle', !t);

    if (!t) {
      panel.classList.remove('is-over');
      document.title = 'Flow — tareas con tiempo';
      return;
    }
    const ms = spentOf(t, now);
    const est = t.estimate * 60000;
    const over = ms >= est;
    panel.classList.toggle('is-over', over);
    $('#focusTitle').textContent = t.title;
    $('#focusTime').textContent = over ? '+' + clock(ms - est) : clock(est - ms);
    $('#focusSub').textContent = over ? 'tiempo extra' : `restan de ${estLabel(t.estimate)}`;
    $('#focusState').textContent = t.runningSince ? 'En curso' : 'En pausa';
    const ring = $('#ringBar');
    ring.style.strokeDashoffset = String(RING_C * (1 - Math.min(1, ms / est)));
    ring.style.opacity = ms >= 1000 ? '1' : '0';
    $('#focusToggle').setAttribute('aria-label', t.runningSince ? 'Pausar' : 'Reanudar');
    document.title = t.runningSince
      ? `${over ? '+' + clock(ms - est) : clock(est - ms)} · ${t.title}`
      : `⏸ ${t.title} — Flow`;
  }

  function updateSummary(now = Date.now()) {
    const all = state.tasks;
    const done = all.filter(t => t.done).length;
    $('#statDone').textContent = `${done}/${all.length}`;
    const mini = $('#doneRing');
    mini.style.strokeDashoffset = String(MINI_C * (1 - (all.length ? done / all.length : 0)));
    mini.style.opacity = done ? '1' : '0';
    $('#statFocus').textContent = human(focusToday(now) / 60000);
    const left = all.filter(t => !t.done).reduce((s, t) => s + Math.max(0, t.estimate * 60000 - spentOf(t, now)), 0);
    $('#statLeft').textContent = human(left / 60000);

    const pending = all.length - done;
    $('#subline').textContent = !all.length
      ? 'Empieza escribiendo tu primera tarea. Dale un tiempo y deja que el reloj haga el resto.'
      : pending === 0
        ? '¡Terminaste todo! Tómate un respiro, te lo ganaste.'
        : `Tienes ${pending} ${pending === 1 ? 'tarea pendiente' : 'tareas pendientes'} · unos ${human(left / 60000)} de trabajo por delante.`;
  }

  function renderWeek() {
    const days = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const k = dayKey(d);
      let ms = state.log[k] || 0;
      if (i === 0) ms = focusToday();
      days.push({ d, ms, today: i === 0 });
    }
    const max = Math.max(30 * 60000, ...days.map(x => x.ms));
    const names = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
    $('#weekBars').innerHTML = days.map(x =>
      `<div class="wb${x.today ? ' is-today' : ''}">
        <span class="wb-tip">${human(x.ms / 60000)}</span>
        <div class="wb-col"><div class="wb-fill" style="height:${(x.ms / max) * 100}%"></div></div>
        <span class="wb-label">${names[x.d.getDay()]}</span>
      </div>`).join('');
    $('#weekTotal').textContent = human(days.reduce((s, x) => s + x.ms, 0) / 60000);
  }

  function renderHero() {
    const d = new Date();
    const label = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
    $('#todayLabel').textContent = label;
    const h = d.getHours();
    const g = h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    $('#greeting').innerHTML = `${g}<em>.</em>`;
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Sonido y notificaciones ----------
  let audioCtx = null;
  function unlockAudio() {
    try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch (e) {}
  }
  function chime(soft = false) {
    if (!audioCtx) return;
    const notes = soft ? [880, 1320] : [660, 880, 1100];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      const t0 = audioCtx.currentTime + i * 0.14;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(soft ? 0.06 : 0.12, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + 0.65);
    });
  }
  function askNotify() {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }
  function notify(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
    try { new Notification(title, { body, icon: 'icon.svg', tag: 'flow-timer' }); } catch (e) {}
  }

  // ---------- Toast ----------
  function toast(text, undo) {
    const el = $('#toast');
    $('#toastText').textContent = text;
    const btn = $('#toastAction');
    btn.hidden = !undo;
    btn.onclick = () => { undo && undo(); hideToast(); };
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, undo ? 5000 : 3500);
  }
  function hideToast() { $('#toast').hidden = true; lastDeleted = null; }

  // ---------- Composer ----------
  const composer = $('#composer');
  const newTitle = $('#newTitle');
  const estCustom = $('#estCustom');

  composer.addEventListener('submit', e => {
    e.preventDefault();
    if (addTask(newTitle.value)) {
      newTitle.value = '';
      newTitle.focus();
    } else {
      newTitle.focus();
      composer.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 240 });
    }
  });

  $('#estChips').addEventListener('click', e => {
    const b = e.target.closest('[data-est]'); if (!b) return;
    draft.estimate = +b.dataset.est;
    estCustom.value = '';
    setEstUI();
  });
  estCustom.addEventListener('input', () => {
    const v = parseInt(estCustom.value, 10);
    if (v > 0) draft.estimate = clampEst(v);
    else draft.estimate = 25;
    setEstUI(v > 0);
  });
  function setEstUI(custom = false) {
    for (const b of document.querySelectorAll('#estChips [data-est]')) b.classList.toggle('is-on', !custom && +b.dataset.est === draft.estimate);
    estCustom.parentElement.classList.toggle('is-on', custom);
  }
  $('#prioSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-prio]'); if (!b) return;
    draft.prio = b.dataset.prio;
    for (const x of document.querySelectorAll('#prioSeg [data-prio]')) x.classList.toggle('is-on', x === b);
  });

  // ---------- Listas: clicks ----------
  function onListClick(e) {
    const li = e.target.closest('.task'); if (!li) return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'toggle') toggleDone(li.dataset.id);
    else if (act === 'play') toggleTimer(li.dataset.id);
    else if (act === 'edit' || e.target.closest('.task-title')) openEdit(li.dataset.id);
  }
  pendingList.addEventListener('click', onListClick);
  doneList.addEventListener('click', onListClick);

  $('#filters').addEventListener('click', e => {
    const b = e.target.closest('[data-filter]'); if (!b) return;
    state.filter = b.dataset.filter; save(); render();
  });
  $('#doneToggle').addEventListener('click', () => {
    state.doneOpen = !state.doneOpen; save(); render();
  });

  // ---------- Arrastrar para reordenar ----------
  let dragId = null;
  pendingList.addEventListener('dragstart', e => {
    const li = e.target.closest('.task'); if (!li) return;
    dragId = li.dataset.id;
    li.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragId); } catch (_) {}
  });
  pendingList.addEventListener('dragend', () => {
    dragId = null;
    pendingList.querySelectorAll('.is-dragging,.drop-before,.drop-after').forEach(el => el.classList.remove('is-dragging', 'drop-before', 'drop-after'));
  });
  pendingList.addEventListener('dragover', e => {
    if (!dragId) return;
    e.preventDefault();
    const li = e.target.closest('.task');
    pendingList.querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
    if (!li || li.dataset.id === dragId) return;
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  });
  pendingList.addEventListener('drop', e => {
    if (!dragId) return;
    e.preventDefault();
    const li = e.target.closest('.task');
    if (!li || li.dataset.id === dragId) return;
    const before = li.classList.contains('drop-before');
    const from = state.tasks.findIndex(t => t.id === dragId);
    const [moved] = state.tasks.splice(from, 1);
    let to = state.tasks.findIndex(t => t.id === li.dataset.id);
    if (!before) to += 1;
    state.tasks.splice(to, 0, moved);
    save(); render();
  });

  // ---------- Panel de enfoque ----------
  const focusTask = () => { const t = running() || byId(state.activeId); return t && !t.done ? t : null; };
  $('#focusToggle').addEventListener('click', () => { const t = focusTask(); t && toggleTimer(t.id); });
  $('#focusDone').addEventListener('click', () => { const t = focusTask(); t && toggleDone(t.id); });
  $('#focusAdd').addEventListener('click', () => {
    const t = focusTask(); if (!t) return;
    t.estimate = clampEst(t.estimate + 5);
    if (spentOf(t) < t.estimate * 60000) t.notified = false;
    save(); render();
  });

  // ---------- Diálogo de edición ----------
  const dlg = $('#editDialog');
  const form = $('#editForm');
  function openEdit(id) {
    const t = byId(id); if (!t) return;
    editingId = id;
    form.title.value = t.title;
    form.estimate.value = t.estimate;
    form.tag.value = t.tag;
    setEditPrio(t.prio);
    $('#editSpent').textContent = human(spentOf(t) / 60000);
    dlg.showModal();
    setTimeout(() => form.title.select(), 30);
  }
  function setEditPrio(p) {
    editPrio = p;
    for (const b of document.querySelectorAll('#editPrio [data-prio]')) b.classList.toggle('is-on', b.dataset.prio === p);
  }
  $('#editPrio').addEventListener('click', e => { const b = e.target.closest('[data-prio]'); b && setEditPrio(b.dataset.prio); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const t = byId(editingId); if (!t) return dlg.close();
    const title = form.title.value.trim(); if (!title) return;
    t.title = title;
    const est = clampEst(form.estimate.value);
    if (est !== t.estimate && spentOf(t) < est * 60000) t.notified = false;
    t.estimate = est;
    t.tag = form.tag.value.replace(/^#/, '').trim();
    t.prio = editPrio;
    save(); dlg.close(); render();
  });
  $('#editCancel').addEventListener('click', () => dlg.close());
  $('#editDelete').addEventListener('click', () => { const id = editingId; dlg.close(); removeTask(id); });
  $('#editReset').addEventListener('click', () => {
    const t = byId(editingId); if (!t) return;
    if (t.runningSince) { pause(t); }
    t.spent = 0; t.notified = false;
    $('#editSpent').textContent = '0m';
    save(); render();
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // ---------- Menú ----------
  const menu = $('.menu');
  document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  menu.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]'); if (!b) return;
    menu.open = false;
    if (b.dataset.menu === 'export') exportData();
    if (b.dataset.menu === 'import') $('#importFile').click();
    if (b.dataset.menu === 'clear-done') {
      const n = state.tasks.filter(t => t.done).length;
      if (!n) return toast('No hay tareas completadas');
      const before = state.tasks.slice();
      state.tasks = state.tasks.filter(t => !t.done);
      save(); render();
      toast(`${n} ${n === 1 ? 'tarea borrada' : 'tareas borradas'}`, () => { state.tasks = before; save(); render(); });
    }
  });
  function exportData() {
    const r = running(); if (r) { pause(r); r.runningSince = Date.now(); }
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `flow-respaldo-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.tasks)) throw new Error('formato');
      state = { ...load(), ...data };
      save(); render();
      toast(`Respaldo importado · ${data.tasks.length} tareas`);
    } catch (err) {
      toast('No se pudo leer el archivo');
    }
    e.target.value = '';
  });

  // ---------- Tema ----------
  $('#themeBtn').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  });

  // ---------- Atajos ----------
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || dlg.open;
    if (e.key === 'Escape') {
      if (document.activeElement === newTitle) newTitle.blur();
      menu.open = false;
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newTitle.focus(); }
    if (e.key === ' ' && !e.target.closest('button')) {
      const t = focusTask(); if (t) { e.preventDefault(); toggleTimer(t.id); }
    }
  });

  // ---------- Sincronizar entre pestañas ----------
  window.addEventListener('storage', e => {
    if (e.key === STORE_KEY) { state = load(); render(); }
  });

  // ---------- Arranque ----------
  renderHero();
  render();
  setInterval(() => {
    tick();
    if (new Date().getSeconds() === 0) { renderHero(); renderWeek(); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderHero(); render(); } });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
