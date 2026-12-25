'use strict';

const KEY = 'timetrack-v1';
const H = 3600;
const MS = 100 * H; // 100-hour milestone interval
const LONG = 4 * 3600 * 1000; // forgotten-timer prompt threshold (4 hours)

function defaultSem() {
  const now = new Date();
  const term = now.getMonth() < 4 ? 'a' : now.getMonth() < 8 ? 'b' : 'c';
  return now.getFullYear() + term;
}

let S = { sessions: [], subjects: {}, active: null, sem: defaultSem(), all: false, synced: {} };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) S = Object.assign(S, JSON.parse(raw));
} catch {
  /* ignore storage errors */
}

const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* ignore quota errors */
  }
};
const save = () => {
  persist();
  queuePush();
};

const $ = (id) => document.getElementById(id);
const p2 = (n) => String(n).padStart(2, '0');
const fmt = (s) => p2(Math.floor(s / H)) + ':' + p2(Math.floor((s % H) / 60)) + ':' + p2(s % 60);
const ts = (t) => {
  const d = new Date(t);
  return (
    d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
    p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds())
  );
};
const day = (t) => new Date(t).toDateString();
const dstr = (t) => ts(t).slice(0, 10);
const hhmm = (t) => ts(t).slice(11, 16);
const note = (id, msg) => {
  $(id).textContent = msg;
};

const sum = (fn) => S.sessions.filter(fn).reduce((a, x) => a + x.duration, 0);
const subTotal = (sem, sub) => sum((x) => x.semester === sem && x.subject === sub);
const semTotal = (sem) => sum((x) => x.semester === sem);
const life = () => sum(() => true);
const subs = (sem) => {
  const set = new Set(S.subjects[sem] || []);
  S.sessions.forEach((x) => {
    if (x.semester === sem) set.add(x.subject);
  });
  return [...set];
};
const sems = () => {
  const set = new Set(Object.keys(S.subjects));
  S.sessions.forEach((x) => set.add(x.semester));
  set.add(S.sem);
  return [...set].sort().reverse();
};
const find = (sem, name) => subs(sem).find((x) => x.toLowerCase() === name.toLowerCase());

function addSub(sem, name) {
  S.subjects[sem] = S.subjects[sem] || [];
  if (!find(sem, name)) S.subjects[sem].push(name);
}

function mergeSubs(remoteSubjects) {
  Object.keys(remoteSubjects).forEach((k) => {
    S.subjects[k] = S.subjects[k] || [];
    remoteSubjects[k].forEach((n) => {
      if (!S.subjects[k].includes(n)) S.subjects[k].push(n);
    });
  });
}

/* ---------- timer actions ---------- */
function start(name, sem) {
  sem = sem || S.sem;
  if (S.active) {
    note('tmsg', "Error: '" + S.active.subject + "' is already running. Stop it first.");
    return;
  }
  if (!name) return;
  const sub = find(sem, name) || name;
  addSub(sem, sub);
  S.active = { semester: sem, subject: sub, start: Date.now() };
  save();
  $('banner').style.display = 'none';
  render();
}

function stop(endAt) {
  const a = S.active;
  if (!a) return;
  const end = endAt || Date.now();
  const dur = Math.max(0, Math.round((end - a.start) / 1000));
  const prevSub = subTotal(a.semester, a.subject);
  const prevLife = life();

  S.sessions.push({
    id: 's' + end.toString(36),
    semester: a.semester,
    subject: a.subject,
    start: a.start,
    end,
    duration: dur,
    createdAt: end,
  });
  S.active = null;
  save();

  const hits = [];
  if (Math.floor((prevSub + dur) / MS) > Math.floor(prevSub / MS)) {
    hits.push(a.subject + ' passed ' + Math.floor((prevSub + dur) / MS) * 100 + 'h');
  }
  if (Math.floor((prevLife + dur) / MS) > Math.floor(prevLife / MS)) {
    hits.push('lifetime passed ' + Math.floor((prevLife + dur) / MS) * 100 + 'h');
  }
  if (hits.length) {
    const b = $('banner');
    b.textContent = '★ MILESTONE: ' + hits.join(' · ');
    b.style.display = 'block';
  }
  render();
}

/* ---------- dashboard & topics UI ---------- */
const ROWS = new Map();
const FT = {};
let editId = null;
let renKey = null;

function isLive(name, sem) {
  return !!S.active && S.active.semester === sem && S.active.subject === name;
}

function toggleSub(name, sem) {
  if (isLive(name, sem)) {
    stop();
  } else {
    if (S.active) stop();
    start(name, sem);
  }
}

function sure(btn, label, fn, armLabel) {
  let armed = false;
  let timer;
  btn.textContent = label;
  btn.onclick = () => {
    if (!armed) {
      armed = true;
      btn.textContent = armLabel || 'Sure?';
      btn.classList.add('warn');
      timer = setTimeout(() => {
        armed = false;
        btn.textContent = label;
        btn.classList.remove('warn');
      }, 4000);
    } else {
      clearTimeout(timer);
      fn();
    }
  };
}

function gbtn(label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'g';
  b.textContent = label;
  b.onclick = fn;
  return b;
}

function render() {
  $('sToday').textContent = fmt(sum((x) => day(x.start) === day(Date.now())));
  $('sSemL').textContent = S.all ? 'all semesters' : 'semester ' + S.sem;
  $('sSem').textContent = fmt(S.all ? life() : semTotal(S.sem));
  $('sLife').textContent = fmt(life());

  const d = $('dash');
  d.innerHTML = '';
  const t = document.createElement('table');
  sems().forEach((sem) => {
    const h = t.insertRow();
    h.className = 'sem';
    const a = document.createElement('th');
    a.textContent = 'Semester ' + sem + (sem === S.sem ? ' (current)' : '');
    const b = document.createElement('th');
    b.className = 'n';
    b.textContent = fmt(semTotal(sem));
    h.append(a, b);

    const list = subs(sem);
    if (!list.length) {
      const r = t.insertRow();
      const e = r.insertCell();
      e.colSpan = 2;
      e.className = 'hint';
      e.textContent = 'No topics yet.';
    }
    list.forEach((sub) => {
      const live = isLive(sub, sem);
      const r = t.insertRow();
      if (live) r.className = 'live';
      const n = r.insertCell();
      n.textContent = sub;
      const tot = subTotal(sem, sub);
      if (tot >= MS) {
        const g = document.createElement('span');
        g.className = 'tag';
        g.textContent = '★' + Math.floor(tot / MS) * 100 + 'h';
        n.append(g);
      }
      const v = r.insertCell();
      v.className = 'n';
      v.textContent = fmt(tot);
    });
  });
  d.append(t);

  semUI();
  topics();
  sessions();
  trends();
  tick();
}

function tick() {
  heroTick();
  const b = $('badge');
  if (S.active) {
    const elapsed = fmt(Math.floor((Date.now() - S.active.start) / 1000));
    b.className = 'badge on';
    b.textContent = S.active.subject + '  ' + elapsed;
    document.title = elapsed + ' ' + S.active.subject;
  } else {
    b.className = 'badge';
    b.textContent = 'idle';
    document.title = 'Timetrack';
  }
  guard();
}

function heroTick() {
  const h = $('hero');
  if (!S.active) {
    h.hidden = true;
    return;
  }
  h.hidden = false;
  $('hSub').textContent = S.active.subject + ', ' + S.active.semester;
  $('hTime').textContent = fmt(Math.floor((Date.now() - S.active.start) / 1000));
}

function semUI() {
  const sel = $('semsel');
  sel.innerHTML = '';
  sems().forEach((v) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = 'Semester ' + v;
    sel.append(o);
  });
  const allOpt = document.createElement('option');
  allOpt.value = '__all';
  allOpt.textContent = 'All semesters combined';
  sel.append(allOpt);
  sel.value = S.all ? '__all' : S.sem;
  $('addf').style.display = S.all ? 'none' : '';
  if (S.all) $('addmsg').textContent = 'Pick a single semester to add topics.';
}

function topics() {
  const t = $('topics');
  t.innerHTML = '';
  ROWS.clear();
  const list = S.all
    ? sems().flatMap((sem) => subs(sem).map((n) => ({ sem, n })))
    : subs(S.sem).map((n) => ({ sem: S.sem, n }));

  $('aempty').textContent = S.all
    ? 'No topics yet. Pick a semester to add topics.'
    : 'No topics yet. Add your first topic below, then press Start on it.';
  $('aempty').style.display = list.length ? 'none' : 'block';
  if (!list.length) return;

  const h = t.createTHead().insertRow();
  ['Topic', 'Total', 'Today', ''].forEach((label, i) => {
    const c = document.createElement('th');
    c.textContent = label;
    if (i === 1 || i === 2) c.className = 'n';
    h.append(c);
  });

  const tb = t.createTBody();
  const now = Date.now();
  list.forEach(({ sem, n }) => {
    const ss = S.sessions.filter((x) => x.semester === sem && x.subject === n);
    const bt = ss.reduce((a, x) => a + x.duration, 0);
    const bd = ss.filter((x) => day(x.start) === day(now)).reduce((a, x) => a + x.duration, 0);
    const live = isLive(n, sem);
    const r = tb.insertRow();
    if (live) r.className = 'live';

    const c0 = r.insertCell();
    const nm = document.createElement('div');
    const sm = document.createElement('small');
    nm.textContent = n;
    if (bt >= MS) {
      const g = document.createElement('span');
      g.className = 'tag';
      g.textContent = '★' + Math.floor(bt / MS) * 100 + 'h';
      nm.append(g);
    }
    sm.textContent =
      (S.all ? 'Semester ' + sem + ', ' : '') +
      ss.length +
      (ss.length === 1 ? ' session' : ' sessions') +
      (ss.length ? ', last ' + ts(ss[ss.length - 1].end).slice(5, 16) : '');

    const key = sem + '|' + n;
    if (renKey === key) {
      const ip = document.createElement('input');
      ip.value = n;
      ip.maxLength = 40;
      ip.setAttribute('aria-label', 'New name for ' + n);
      const sv = gbtn('Save', () => renameTopic(sem, n, ip.value));
      const cn = gbtn('Cancel', () => {
        renKey = null;
        render();
      });
      ip.onkeydown = (e) => {
        if (e.key === 'Enter') sv.click();
        if (e.key === 'Escape') cn.click();
      };
      c0.append(ip, sv, cn);
      setTimeout(() => ip.focus(), 0);
    } else {
      c0.append(nm, sm);
      const mg = document.createElement('div');
      mg.append(
        gbtn('Rename', () => {
          renKey = key;
          render();
        })
      );
      if (!live) {
        const db = gbtn('', null);
        sure(
          db,
          'Delete',
          () => deleteTopic(sem, n),
          ss.length ? 'Delete with ' + ss.length + (ss.length === 1 ? ' session?' : ' sessions?') : 'Sure?'
        );
        mg.append(db);
      }
      c0.append(mg);
    }

    const ct = r.insertCell();
    const cd = r.insertCell();
    ct.className = cd.className = 'n';
    const ca = r.insertCell();
    const b = document.createElement('button');
    b.textContent = live ? 'Stop' : 'Start';
    b.setAttribute('aria-label', (live ? 'Stop ' : 'Start ') + n);
    b.onclick = () => toggleSub(n, sem);
    ca.append(b);
    ROWS.set(key, { ct, cd, bt, bd, n, sem });
  });

  const fr = t.createTFoot().insertRow();
  fr.insertCell().textContent = 'Total';
  FT.ct = fr.insertCell();
  FT.cd = fr.insertCell();
  FT.ct.className = FT.cd.className = 'n';
  fr.insertCell();
  liveRow();
}

function liveRow() {
  let totalAll = 0;
  let totalToday = 0;
  ROWS.forEach((r) => {
    const el = isLive(r.n, r.sem) ? Math.floor((Date.now() - S.active.start) / 1000) : 0;
    r.ct.textContent = fmt(r.bt + el);
    r.cd.textContent = fmt(r.bd + el);
    totalAll += r.bt + el;
    totalToday += r.bd + el;
  });
  if (FT.ct && ROWS.size) {
    FT.ct.textContent = fmt(totalAll);
    FT.cd.textContent = fmt(totalToday);
  }
}

function renameTopic(sem, oldName, newName) {
  newName = newName.trim().replace(/\s+/g, ' ');
  if (!newName || newName === oldName) {
    renKey = null;
    render();
    return;
  }
  const ex = find(sem, newName);
  if (ex && ex.toLowerCase() !== oldName.toLowerCase()) {
    note('tmsg', "'" + ex + "' already exists in semester " + sem + '.');
    return;
  }
  S.sessions.forEach((x) => {
    if (x.semester === sem && x.subject === oldName) x.subject = newName;
  });
  S.subjects[sem] = (S.subjects[sem] || []).map((x) => (x === oldName ? newName : x));
  if (S.active && S.active.semester === sem && S.active.subject === oldName) S.active.subject = newName;
  renKey = null;
  save();
  render();
  note('tmsg', "Renamed '" + oldName + "' to '" + newName + "'.");
}

function deleteTopic(sem, name) {
  if (isLive(name, sem)) {
    note('tmsg', 'Stop the session first.');
    return;
  }
  const count = S.sessions.filter((x) => x.semester === sem && x.subject === name).length;
  S.sessions = S.sessions.filter((x) => !(x.semester === sem && x.subject === name));
  S.subjects[sem] = (S.subjects[sem] || []).filter((x) => x !== name);
  save();
  render();
  note('tmsg', "Deleted '" + name + "'" + (count ? ' and its ' + count + (count === 1 ? ' session' : ' sessions') : '') + '.');
}

/* ---------- session history & inline editor ---------- */
function mk(ds, tm) {
  const [Y, M, D] = ds.split('-').map(Number);
  const [h, m] = tm.split(':').map(Number);
  return new Date(Y, M - 1, D, h, m, 0, 0).getTime();
}

function when(t) {
  const n = Date.now();
  if (day(t) === day(n)) return 'today ' + hhmm(t);
  if (day(t) === day(n - 864e5)) return 'yesterday ' + hhmm(t);
  return ts(t).slice(5, 16);
}

function editor(x) {
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const w = el('div', 'ed2');
  const now = Date.now();
  let ds = dstr(x.start);

  const tl = el('label', 'f', 'Topic');
  const sel = el('select');
  subs(x.semester).forEach((n) => {
    const o = el('option', null, n);
    o.value = n;
    sel.append(o);
  });
  sel.value = x.subject;
  tl.append(sel);

  const dayF = el('fieldset');
  const chips = el('div', 'chips');
  const dIn = el('input');
  dayF.append(el('legend', null, 'Which day?'));
  dIn.type = 'date';
  dIn.max = dstr(now);
  dIn.value = ds;
  dIn.hidden = true;
  dIn.setAttribute('aria-label', 'Pick a date');

  const chip = (label, sm, checked, onChange) => {
    const l = el('label', 'chip');
    const i = el('input');
    i.type = 'radio';
    i.name = 'eday';
    i.checked = !!checked;
    if (checked) l.classList.add('on');
    i.onchange = () => {
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === l));
      onChange();
    };
    l.append(i, el('b', null, label), el('small', null, sm));
    return l;
  };

  const cand = [];
  [dstr(x.start), dstr(now), dstr(now - 864e5)].forEach((d) => {
    if (!cand.includes(d)) cand.push(d);
  });
  cand.forEach((d) =>
    chips.append(
      chip(
        d === dstr(now) ? 'Today' : d === dstr(now - 864e5) ? 'Yesterday' : 'Original day',
        d.slice(5),
        d === ds,
        () => {
          ds = d;
          dIn.hidden = true;
          upd();
        }
      )
    )
  );
  chips.append(
    chip('Pick a date', 'calendar', false, () => {
      dIn.hidden = false;
      dIn.value = ds;
      dIn.focus();
    })
  );
  dIn.oninput = () => {
    if (dIn.value) {
      ds = dIn.value;
      upd();
    }
  };
  dayF.append(chips, dIn);

  const tm = el('div', 'times');
  const si = el('input');
  const ei = el('input');
  const sl = el('label', 'f', 'Started');
  const en = el('label', 'f', 'Ended');
  si.type = ei.type = 'time';
  si.value = hhmm(x.start);
  ei.value = hhmm(x.end);
  si.oninput = ei.oninput = () => upd();
  sl.append(si);
  en.append(ei);
  tm.append(sl, en);

  const mv = el('fieldset');
  const mc = el('div', 'chips');
  mv.append(el('legend', null, 'Forgot to stop? Move the end earlier'));
  [15, 30, 60, 120].forEach((m) => {
    const b = el('button', 'chipb', m < 60 ? m + ' min' : m / 60 + (m === 60 ? ' hour' : ' hours'));
    b.type = 'button';
    b.onclick = () => {
      const c = calc();
      if (!c) return;
      const ne = c.end - m * 60000;
      if (ne <= c.start + 59000) {
        pv.textContent = 'That would end before the session started.';
        return;
      }
      ei.value = hhmm(ne);
      upd();
    };
    mc.append(b);
  });
  mv.append(mc);

  const pv = el('p', 'pv');
  const acts = el('div', 'acts');
  const sv = el('button', 'save', 'Save changes');
  const cn = el('button', null, 'Cancel');
  pv.setAttribute('aria-live', 'polite');
  sv.type = cn.type = 'button';
  acts.append(sv, cn);

  function calc() {
    if (!si.value || !ei.value) return null;
    let a = mk(ds, si.value);
    let b = mk(ds, ei.value);
    if (b <= a) b += 864e5;
    if (Math.abs(a - x.start) < 60000) a = x.start;
    if (Math.abs(b - x.end) < 60000) b = x.end;
    return { start: a, end: b };
  }

  function upd() {
    const c = calc();
    sv.disabled = true;
    if (!c) {
      pv.textContent = 'Set both times.';
      return;
    }
    if (c.end > Date.now() + 1000) {
      pv.textContent = 'The end is in the future. Pick an earlier time or day.';
      return;
    }
    const len = Math.round((c.end - c.start) / 1000);
    pv.textContent =
      'From ' +
      when(c.start) +
      ' to ' +
      (day(c.start) === day(c.end) ? hhmm(c.end) : when(c.end)) +
      '. Session length ' +
      fmt(len) +
      '.' +
      (len > 57600 ? ' That is very long, so check the end time.' : '');
    sv.disabled = false;
  }

  sv.onclick = () => {
    const c = calc();
    if (!c || c.end > Date.now() + 1000) return;
    x.start = c.start;
    x.end = c.end;
    x.duration = Math.round((c.end - c.start) / 1000);
    x.subject = sel.value;
    editId = null;
    save();
    render();
    note('smsg', 'Session updated.');
  };
  cn.onclick = () => {
    editId = null;
    render();
  };

  w.append(tl, dayF, tm, mv, pv, acts);
  upd();
  return w;
}

function sessions() {
  const t = $('sess');
  t.innerHTML = '';
  const list = S.sessions
    .filter((x) => S.all || x.semester === S.sem)
    .sort((a, b) => b.start - a.start)
    .slice(0, 30);

  if (!list.length) {
    const c = t.createTBody().insertRow().insertCell();
    c.className = 'hint';
    c.textContent = 'No sessions yet. Locked sessions appear here.';
    return;
  }

  const h = t.createTHead().insertRow();
  ['Topic', 'When', 'Time', ''].forEach((label, i) => {
    const c = document.createElement('th');
    c.textContent = label;
    if (i === 2) c.className = 'n';
    h.append(c);
  });

  const tb = t.createTBody();
  list.forEach((x) => {
    const r = tb.insertRow();
    if (editId === x.id) {
      const c = r.insertCell();
      c.colSpan = 4;
      c.append(editor(x));
      return;
    }
    const c0 = r.insertCell();
    const nm = document.createElement('div');
    nm.textContent = x.subject;
    c0.append(nm);
    if (S.all) {
      const sm = document.createElement('small');
      sm.textContent = 'Semester ' + x.semester;
      c0.append(sm);
    }
    r.insertCell().textContent =
      ts(x.start).slice(5, 16) +
      ' to ' +
      (day(x.start) === day(x.end) ? ts(x.end).slice(11, 16) : ts(x.end).slice(5, 16));
    const d = r.insertCell();
    d.className = 'n';
    d.textContent = fmt(x.duration);

    const ca = r.insertCell();
    ca.append(
      gbtn('Edit', () => {
        editId = x.id;
        note('smsg', '');
        render();
      })
    );
    const db = gbtn('', null);
    sure(db, 'Delete', () => {
      S.sessions = S.sessions.filter((y) => y.id !== x.id);
      save();
      render();
      note('smsg', 'Session deleted.');
    });
    ca.append(db);
  });
}

/* ---------- forgotten-timer guard ---------- */
let gSel = null;

function gEndTime() {
  if (!gSel) return null;
  return gSel.pick ? gSel.t : Date.now() - gSel.off * 60000;
}

function gPrevUpdate() {
  const a = S.active;
  const t = gEndTime();
  const pv = $('gPrev');
  const bt = $('gAtB');
  bt.disabled = true;
  bt.textContent = 'Stop at that time';
  if (!a || !gSel) {
    pv.textContent = 'Choose when it ended.';
    return;
  }
  if (!t) {
    pv.textContent = 'Set the time you stopped.';
    return;
  }
  if (!(t > a.start)) {
    pv.textContent = 'That time is before the session started.';
    return;
  }
  pv.textContent = 'Ended ' + when(t) + '. Session length ' + fmt(Math.round((t - a.start) / 1000)) + '.';
  bt.disabled = false;
  bt.textContent = 'Stop at ' + hhmm(t);
}

function gBuild() {
  const a = S.active;
  const box = $('gChips');
  const now = Date.now();
  box.innerHTML = '';
  gSel = null;
  $('gTimeL').hidden = true;

  const opts = [15, 30, 60, 120, 180]
    .filter((m) => now - m * 60000 > a.start + 60000)
    .map((m) => ({ off: m, label: m < 60 ? m + ' min ago' : m / 60 + (m === 60 ? ' hour ago' : ' hours ago') }));
  opts.push({ pick: true, label: 'Pick a time' });

  opts.forEach((o) => {
    const l = document.createElement('label');
    const i = document.createElement('input');
    const b = document.createElement('b');
    const sm = document.createElement('small');
    l.className = 'chip';
    i.type = 'radio';
    i.name = 'gEnd';
    b.textContent = o.label;
    sm.textContent = o.pick ? 'exact time' : hhmm(now - o.off * 60000);
    l.dataset.off = o.off || '';
    i.onchange = () => {
      box.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      l.classList.add('on');
      gSel = o.pick ? { pick: true, t: null } : { off: o.off };
      $('gTimeL').hidden = !o.pick;
      if (o.pick) {
        $('gTime').value = '';
        $('gTime').focus();
      }
      gPrevUpdate();
    };
    l.append(i, b, sm);
    box.append(l);
  });
  gPrevUpdate();
}

function guard() {
  const g = $('guard');
  if (!S.active) {
    g.hidden = true;
    return;
  }
  const now = Date.now();
  const since = Math.max(S.active.start, S.active.ack || 0);
  if (now - since <= LONG) {
    g.hidden = true;
    return;
  }
  $('gt').textContent =
    "'" +
    S.active.subject +
    "' has been running for " +
    fmt(Math.floor((now - S.active.start) / 1000)) +
    '. Still going, or did you stop earlier?';
  if (g.hidden) {
    gBuild();
    $('gerr').textContent = '';
    g.hidden = false;
  } else {
    $('gChips')
      .querySelectorAll('.chip')
      .forEach((l) => {
        if (l.dataset.off) l.querySelector('small').textContent = hhmm(now - l.dataset.off * 60000);
      });
    gPrevUpdate();
  }
}

$('gTime').oninput = () => {
  if (!gSel || !gSel.pick) return;
  const v = $('gTime').value;
  if (!v) {
    gSel.t = null;
  } else {
    const [h, m] = v.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    let t = d.getTime();
    if (t > Date.now()) t -= 864e5;
    gSel.t = t;
  }
  gPrevUpdate();
};

$('gKeep').onclick = () => {
  if (S.active) {
    S.active.ack = Date.now();
    save();
    guard();
  }
};
$('gStop').onclick = () => stop();
$('gAtB').onclick = () => {
  const a = S.active;
  const t = gEndTime();
  if (!a || !t) return;
  if (!(t > a.start)) {
    note('gerr', 'That time is before the session started.');
    return;
  }
  stop(t);
};

/* ---------- validation & backup import/export ---------- */
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const okSem = (v) => typeof v === 'string' && /^\w{1,12}$/.test(v) && !BAD.has(v);
const okName = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 40;
const clean = (v) => v.trim().replace(/\s+/g, ' ');

let pend = null;
const payload = () => ({
  app: 'timetrack',
  version: 1,
  exportedAt: Date.now(),
  sem: S.sem,
  subjects: S.subjects,
  sessions: S.sessions,
});

function parseBackup(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return { err: 'That is not valid JSON.' };
  }
  if (!d || d.app !== 'timetrack' || !Array.isArray(d.sessions)) {
    return { err: 'That does not look like a Timetrack backup.' };
  }
  const seen = new Set();
  const parsedSessions = [];
  const parsedSubjects = {};
  let skipped = 0;

  d.sessions.forEach((x) => {
    const ok =
      x &&
      typeof x.id === 'string' &&
      /^[\w.~:@+-]{1,40}$/.test(x.id) &&
      !seen.has(x.id) &&
      okSem(x.semester) &&
      okName(x.subject) &&
      Number.isFinite(x.start) &&
      Number.isFinite(x.end) &&
      x.end >= x.start;
    if (!ok) {
      skipped++;
      return;
    }
    seen.add(x.id);
    parsedSessions.push({
      id: x.id,
      semester: x.semester,
      subject: clean(x.subject),
      start: x.start,
      end: x.end,
      duration: Math.round((x.end - x.start) / 1000),
      createdAt: Number.isFinite(x.createdAt) ? x.createdAt : x.end,
    });
  });

  if (d.subjects && typeof d.subjects === 'object') {
    Object.keys(d.subjects).forEach((k) => {
      if (okSem(k) && Array.isArray(d.subjects[k])) {
        parsedSubjects[k] = d.subjects[k].filter(okName).map(clean);
      }
    });
  }

  return {
    sessions: parsedSessions,
    subjects: parsedSubjects,
    skipped,
    sem: okSem(d.sem) ? d.sem : null,
    at: Number.isFinite(d.exportedAt) ? d.exportedAt : null,
  };
}

function showImport(p) {
  const have = new Set(S.sessions.map((x) => x.id));
  const fresh = p.sessions.filter((x) => !have.has(x.id)).length;
  const n = new Set(p.sessions.map((x) => x.semester)).size;
  pend = p;
  $('bkSum').textContent =
    'Backup' +
    (p.at ? ' from ' + ts(p.at).slice(0, 16) : '') +
    ': ' +
    p.sessions.length +
    (p.sessions.length === 1 ? ' session' : ' sessions') +
    ' in ' +
    n +
    (n === 1 ? ' semester' : ' semesters') +
    '. ' +
    fresh +
    ' new to this device.' +
    (p.skipped ? ' ' + p.skipped + ' invalid entries skipped.' : '');
  $('bkImp').hidden = false;
}

function loadText(t) {
  const p = parseBackup(t);
  if (p.err) {
    note('bkMsg', p.err);
    $('bkImp').hidden = true;
    pend = null;
    return;
  }
  note('bkMsg', '');
  showImport(p);
}

function importDone(msg) {
  pend = null;
  $('bkImp').hidden = true;
  $('bkFile').value = '';
  save();
  render();
  note('bkMsg', msg);
}

$('bkExp').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload(), null, 2)], { type: 'application/json' }));
  a.download = 'timetrack-backup-' + dstr(Date.now()) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  note('bkMsg', 'Backup downloaded.');
};

$('bkFile').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 5e6) {
    note('bkMsg', 'That file is too large to be a Timetrack backup.');
    return;
  }
  try {
    loadText(await f.text());
  } catch {
    note('bkMsg', 'Could not read that file.');
  }
};

$('bkShow').onclick = () => {
  const t = $('bkTxt');
  t.value = JSON.stringify(payload(), null, 2);
  t.focus();
  t.select();
};
$('bkLoad').onclick = () => loadText($('bkTxt').value);

$('bkMerge').onclick = () => {
  if (!pend) return;
  const have = new Set(S.sessions.map((x) => x.id));
  let added = 0;
  pend.sessions.forEach((x) => {
    if (!have.has(x.id)) {
      S.sessions.push(x);
      added++;
    }
  });
  Object.keys(pend.subjects).forEach((k) => pend.subjects[k].forEach((nm) => addSub(k, nm)));
  importDone('Merged: added ' + added + (added === 1 ? ' session.' : ' sessions.'));
};

sure(
  $('bkRep'),
  'Replace everything',
  () => {
    if (!pend) return;
    const n = pend.sessions.length;
    S.sessions = pend.sessions;
    S.subjects = pend.subjects;
    S.all = false;
    if (pend.sem) S.sem = pend.sem;
    if (S.active) addSub(S.active.semester, S.active.subject);
    importDone('Replaced your data with the backup (' + n + (n === 1 ? ' session).' : ' sessions).'));
  },
  'Sure? Deletes current data on all your devices'
);

/* ---------- offline-first incremental sync ---------- */
const SY = { ready: false, busy: false, again: false, timer: null };
const ssig = (x) => [x.semester, x.subject, x.start, x.end].join('|');
const asig = (a) => (a ? a.semester + '|' + a.subject + '|' + a.start : '');
const msig = (sj, a) => JSON.stringify([Object.keys(sj).sort().map((k) => [k, [...sj[k]].sort()]), asig(a)]);

function setSync(text, cls) {
  const b = $('syncB');
  b.textContent = text;
  b.className = 'badge' + (cls ? ' ' + cls : '');
}

async function call(method, url, body) {
  const headers = { 'X-TT': '1' };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try {
    data = await r.json();
  } catch {
    /* non-JSON body */
  }
  return { status: r.status, data };
}

async function api(method, url, body) {
  const r = await call(method, url, body);
  if (r.status === 401) {
    const e = new Error('auth');
    e.code = 'auth';
    throw e;
  }
  if (r.status < 200 || r.status >= 300) {
    const e = new Error('http ' + r.status);
    e.code = 'http';
    throw e;
  }
  return r.data;
}

function queuePush() {
  if (!SY.ready) return;
  clearTimeout(SY.timer);
  setSync('syncing...');
  SY.timer = setTimeout(sync, 700);
}

const okRemote = (d) =>
  d && okSem(d.semester) && okName(d.subject) && Number.isFinite(d.start) && Number.isFinite(d.end) && d.end >= d.start;

function applyChanges(ch) {
  let sessChanged = false;
  let metaChanged = false;
  const local = new Map(S.sessions.map((x) => [x.id, x]));

  (ch.sessions || []).forEach((d) => {
    const id = d.id;
    const x = local.get(id);
    const have = S.synced[id];
    if (d.deleted) {
      if (x && ssig(x) === have) {
        S.sessions = S.sessions.filter((y) => y.id !== id);
        local.delete(id);
        sessChanged = true;
      }
      if ((!x || ssig(x) === have) && have !== null) S.synced[id] = null;
    } else if (okRemote(d)) {
      const rs = ssig(d);
      if (!x) {
        if (typeof have === 'string') return;
        const n = {
          id,
          semester: d.semester,
          subject: clean(d.subject),
          start: d.start,
          end: d.end,
          duration: Math.round((d.end - d.start) / 1000),
          createdAt: Number.isFinite(d.createdAt) ? d.createdAt : d.end,
        };
        S.sessions.push(n);
        local.set(id, n);
        S.synced[id] = ssig(n);
        sessChanged = true;
      } else if (ssig(x) === rs) {
        if (have !== rs) S.synced[id] = rs;
      } else if (ssig(x) === have) {
        Object.assign(x, {
          semester: d.semester,
          subject: clean(d.subject),
          start: d.start,
          end: d.end,
          duration: Math.round((d.end - d.start) / 1000),
        });
        S.synced[id] = ssig(x);
        sessChanged = true;
      }
    }
  });

  const d = ch.meta;
  if (d && d.subjects && typeof d.subjects === 'object') {
    const rs = {};
    Object.keys(d.subjects).forEach((k) => {
      if (okSem(k) && Array.isArray(d.subjects[k])) rs[k] = d.subjects[k].filter(okName).map(clean);
    });
    const a = d.active;
    const ra =
      a && okSem(a.semester) && okName(a.subject) && Number.isFinite(a.start)
        ? { semester: a.semester, subject: clean(a.subject), start: a.start }
        : null;
    const rsig = msig(rs, ra);
    if (S.mSig === undefined) {
      mergeSubs(rs);
      if (ra && !S.active) S.active = ra;
      S.mSig = rsig;
      metaChanged = true;
    } else if (msig(S.subjects, S.active) === S.mSig && rsig !== S.mSig) {
      S.subjects = rs;
      S.active = ra ? (S.active && asig(S.active) === asig(ra) ? S.active : ra) : null;
      S.mSig = rsig;
      metaChanged = true;
    }
  }

  S.cursor = ch.cursor;
  persist();
  if (sessChanged || metaChanged) render();
}

function nextBatch(limit) {
  const local = new Map(S.sessions.map((x) => [x.id, x]));
  const batch = [];
  const marks = [];

  for (const id of new Set([...local.keys(), ...Object.keys(S.synced)])) {
    const x = local.get(id);
    const want = x ? ssig(x) : null;
    const have = S.synced[id];
    if (x ? have === want : have === null || have === undefined) continue;
    batch.push(
      x
        ? { id, semester: x.semester, subject: x.subject, start: x.start, end: x.end, duration: x.duration, createdAt: x.createdAt }
        : { id, deleted: true }
    );
    marks.push([id, want]);
    if (batch.length >= limit) break;
  }

  const ms = msig(S.subjects, S.active);
  const meta =
    batch.length < limit && ms !== S.mSig
      ? {
          subjects: S.subjects,
          active: S.active ? { semester: S.active.semester, subject: S.active.subject, start: S.active.start } : null,
        }
      : null;

  return batch.length || meta ? { body: { sessions: batch, meta }, marks, ms: meta ? ms : null } : null;
}

async function sync() {
  if (SY.busy) {
    SY.again = true;
    return;
  }
  SY.busy = true;
  setSync('syncing...');
  try {
    do {
      SY.again = false;
      applyChanges(await api('GET', '/api/changes?since=' + (S.cursor || 0)));
      for (let b; (b = nextBatch(450)); ) {
        await api('PUT', '/api/sync', b.body);
        b.marks.forEach(([id, w]) => {
          S.synced[id] = w;
        });
        if (b.ms !== null) S.mSig = b.ms;
        persist();
      }
    } while (SY.again);
    setSync('synced');
  } catch (e) {
    if (e && e.code === 'auth') {
      showAuth();
    } else {
      setSync('offline, retrying', 'err');
      clearTimeout(SY.timer);
      SY.timer = setTimeout(sync, 15000);
    }
  } finally {
    SY.busy = false;
  }
}

/* ---------- authentication & account management ---------- */
function wipeLocal() {
  Object.keys(S).forEach((k) => delete S[k]);
  Object.assign(S, { sessions: [], subjects: {}, active: null, sem: defaultSem(), all: false, synced: {} });
  persist();
  render();
}

let CODES = [];
let CODE_DONE = null;
const authErr = (m) => {
  $('authErr').textContent = m || '';
};

function showAuth() {
  SY.ready = false;
  document.body.classList.add('locked');
  $('auth').hidden = false;
  $('vForms').hidden = false;
  $('vCodes').hidden = true;
  setSync('signed out');
}

function hideAuth() {
  document.body.classList.remove('locked');
  $('auth').hidden = true;
  authErr('');
}

function tab(w) {
  ['In', 'Up', 'Rec'].forEach((x) => {
    $('f' + x).hidden = x !== w;
  });
  $('tIn').setAttribute('aria-selected', String(w === 'In'));
  $('tUp').setAttribute('aria-selected', String(w === 'Up'));
  authErr('');
}

$('tIn').onclick = () => tab('In');
$('tUp').onclick = () => tab('Up');
$('toRec').onclick = () => tab('Rec');
$('toIn').onclick = () => tab('In');

async function authCall(url, body, form) {
  const btn = form.querySelector('.go');
  authErr('');
  btn.disabled = true;
  try {
    const r = await call('POST', url, body);
    if (r.status >= 200 && r.status < 300) return r.data;
    authErr((r.data && r.data.error) || 'Something went wrong. Try again.');
  } catch {
    authErr('Cannot reach the server. Check your connection.');
  } finally {
    btn.disabled = false;
  }
  return null;
}

function showCodes(codes, done) {
  CODES = codes;
  CODE_DONE = done;
  const ol = $('codeList');
  ol.innerHTML = '';
  codes.forEach((c) => {
    const li = document.createElement('li');
    li.textContent = c;
    ol.append(li);
  });
  $('vForms').hidden = true;
  $('vCodes').hidden = false;
  $('codeOk').checked = false;
  $('codeGo').disabled = true;
}

$('codeOk').onchange = () => {
  $('codeGo').disabled = !$('codeOk').checked;
};
$('codeGo').onclick = () => {
  const f = CODE_DONE;
  CODES = [];
  CODE_DONE = null;
  $('codeList').innerHTML = '';
  if (f) f();
};
$('codeDl').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(
      ['Timetrack recovery codes for ' + (S.user || 'your account') + '\n(each code works once)\n\n' + CODES.join('\n') + '\n'],
      { type: 'text/plain' }
    )
  );
  a.download = 'timetrack-recovery-codes.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('codeCp').onclick = async () => {
  try {
    await navigator.clipboard.writeText(CODES.join('\n'));
    $('codeCp').textContent = 'Copied';
  } catch {
    $('codeCp').textContent = 'Select and copy by hand';
  }
};

function onLogin(username) {
  const lc = username.toLowerCase();
  if (S.owner && S.owner !== lc) wipeLocal(); // clear previous user's local cache
  S.owner = lc;
  S.user = username;
  persist();
  $('acctName').textContent = username;
  hideAuth();
  SY.ready = true;
  sync();
  render();
}

$('fIn').onsubmit = async (e) => {
  e.preventDefault();
  const d = await authCall('/api/login', { username: $('inU').value.trim(), password: $('inP').value }, e.target);
  if (d) {
    $('inP').value = '';
    onLogin(d.username);
  }
};
$('fUp').onsubmit = async (e) => {
  e.preventDefault();
  const d = await authCall('/api/register', { username: $('upU').value.trim(), password: $('upP').value }, e.target);
  if (d) {
    $('upP').value = '';
    S.user = d.username;
    showCodes(d.recoveryCodes, () => onLogin(d.username));
  }
};
$('fRec').onsubmit = async (e) => {
  e.preventDefault();
  const d = await authCall(
    '/api/recover',
    { username: $('rcU').value.trim(), code: $('rcC').value.trim(), newPassword: $('rcP').value },
    e.target
  );
  if (d) {
    $('rcP').value = $('rcC').value = '';
    onLogin(d.username);
  }
};

const acMsg = (m) => {
  $('acMsg').textContent = m;
};

async function acCall(url, body) {
  try {
    const r = await call('POST', url, body);
    if (r.status >= 200 && r.status < 300) return r.data;
    acMsg((r.data && r.data.error) || 'Something went wrong.');
  } catch {
    acMsg('Cannot reach the server.');
  }
  return null;
}

async function doLogout() {
  try {
    await call('POST', '/api/logout');
  } catch {
    acMsg('Cannot reach the server, so you are still signed in.');
    return;
  }
  wipeLocal();
  $('acLogout').textContent = 'Log out';
  delete $('acLogout').dataset.arm;
  acMsg('');
  showAuth();
  tab('In');
}

$('acLogout').onclick = async () => {
  const b = $('acLogout');
  if (!b.dataset.arm) {
    try {
      await sync();
    } catch {
      /* ignore sync failure before logout warning */
    }
    if (nextBatch(1)) {
      b.dataset.arm = '1';
      b.textContent = 'Unsynced changes will be lost. Tap again';
      return;
    }
  }
  doLogout();
};

$('acPw').onclick = async () => {
  const d = await acCall('/api/password', { current: $('pwCur').value, next: $('pwNew').value });
  if (d) {
    $('pwCur').value = $('pwNew').value = '';
    acMsg('Password changed. Your other devices were signed out.');
  }
};

$('acCodes').onclick = async () => {
  const d = await acCall('/api/recovery-codes', { password: $('rgPw').value });
  if (d) {
    $('rgPw').value = '';
    acMsg('');
    document.body.classList.add('locked');
    $('auth').hidden = false;
    showCodes(d.recoveryCodes, hideAuth);
  }
};

sure(
  $('acDel'),
  'Delete my account',
  async () => {
    const d = await acCall('/api/account/delete', { password: $('dlPw').value });
    if (d) {
      $('dlPw').value = '';
      wipeLocal();
      acMsg('');
      showAuth();
      tab('In');
    }
  },
  'Sure? This cannot be undone'
);

setInterval(() => {
  if (SY.ready && !document.hidden) sync();
}, 20000);
document.addEventListener('visibilitychange', () => {
  if (SY.ready && !document.hidden) sync();
});

/* ---------- history & trends ---------- */
let tMode = 'days';
const FD = (() => {
  try {
    const l = new Intl.Locale(navigator.language);
    const w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo;
    return ((w && w.firstDay) || 1) % 7;
  } catch {
    return 1;
  }
})();

const dur = (sec) => {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h ? h + 'h ' + p2(m % 60) + 'm' : m + 'm';
};
const addD = (d, n) => {
  const e = new Date(d);
  e.setDate(e.getDate() + n);
  return e;
};
const wkStart = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return addD(d, -((d.getDay() - FD + 7) % 7));
};

(() => {
  const box = $('tChips');
  [
    ['days', 'Last 14 days', 'daily'],
    ['weeks', 'Last 12 weeks', 'weekly'],
  ].forEach(([k, label, sm], i) => {
    const lb = document.createElement('label');
    const ip = document.createElement('input');
    const b = document.createElement('b');
    const s2 = document.createElement('small');
    lb.className = 'chip' + (i === 0 ? ' on' : '');
    ip.type = 'radio';
    ip.name = 'tmode';
    ip.checked = i === 0;
    b.textContent = label;
    s2.textContent = sm;
    ip.onchange = () => {
      tMode = k;
      box.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === lb));
      trends();
    };
    lb.append(ip, b, s2);
    box.append(lb);
  });
})();

function bars(ol, rows, cls) {
  ol.innerHTML = '';
  const mx = Math.max(1, ...rows.map((r) => r.v));
  rows.forEach((r) => {
    const li = document.createElement('li');
    const l = document.createElement('span');
    const t = document.createElement('span');
    const i = document.createElement('i');
    const v = document.createElement('span');
    li.className = 'br' + (cls ? ' ' + cls : '') + (r.cur ? ' cur' : '');
    l.className = 'bl';
    l.textContent = r.l;
    t.className = 'bt';
    t.setAttribute('aria-hidden', 'true');
    i.style.width = (r.v ? Math.max(2, (r.v / mx) * 100) : 0) + '%';
    t.append(i);
    v.className = 'bv';
    v.textContent = r.vt || dur(r.v);
    li.append(l, t, v);
    ol.append(li);
  });
}

function trends() {
  const list = S.sessions.filter((x) => S.all || x.semester === S.sem);
  $('tEmpty').hidden = list.length > 0;
  $('tBody').hidden = !list.length;
  if (!list.length) return;

  const now = Date.now();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const byDay = new Map();
  list.forEach((x) => {
    const k = dstr(x.start);
    byDay.set(k, (byDay.get(k) || 0) + x.duration);
  });
  const dayTot = (d) => byDay.get(dstr(d.getTime())) || 0;
  const sumR = (a, b) => {
    let t = 0;
    for (let d = new Date(a); d < b; d = addD(d, 1)) t += dayTot(d);
    return t;
  };

  const ws = wkStart(now);
  const tw = sumR(ws, addD(today, 1));
  const lw = sumR(addD(ws, -7), ws);
  const avg = sumR(addD(today, -13), addD(today, 1)) / 14;

  let d = today;
  if (!dayTot(d)) d = addD(d, -1);
  let streak = 0;
  while (dayTot(d) > 0 && streak < 3650) {
    streak++;
    d = addD(d, -1);
  }

  let bestDay = ['', 0];
  byDay.forEach((v, k) => {
    if (v > bestDay[1]) bestDay = [k, v];
  });
  const longest = list.reduce((a, x) => (x.duration > a.duration ? x : a), list[0]);

  const stats = [
    ['This week', dur(tw), 'last week ' + dur(lw)],
    ['Daily average', dur(avg), 'last 14 days'],
    ['Streak', streak + (streak === 1 ? ' day' : ' days'), 'in a row with time tracked'],
    ['Best day', dur(bestDay[1]), bestDay[0]],
    ['Longest session', dur(longest.duration), longest.subject],
  ];

  const st = $('tStats');
  st.innerHTML = '';
  stats.forEach(([a, b, c]) => {
    const dv = document.createElement('div');
    const sm = document.createElement('small');
    const bb = document.createElement('b');
    const em = document.createElement('em');
    sm.textContent = a;
    bb.textContent = b;
    em.textContent = c;
    dv.append(sm, bb, em);
    st.append(dv);
  });

  const rows = [];
  let from;
  if (tMode === 'days') {
    for (let i = 13; i >= 0; i--) {
      const x = addD(today, -i);
      rows.push({
        l: x.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' + dstr(x.getTime()).slice(5),
        v: dayTot(x),
        cur: i === 0,
      });
    }
    from = addD(today, -13);
  } else {
    for (let i = 11; i >= 0; i--) {
      const a = addD(ws, -7 * i);
      rows.push({ l: 'Week of ' + dstr(a.getTime()).slice(5), v: sumR(a, addD(a, 7)), cur: i === 0 });
    }
    from = addD(ws, -77);
  }
  bars($('tBars'), rows);

  const per = new Map();
  list
    .filter((x) => x.start >= from.getTime())
    .forEach((x) => {
      const k = (S.all ? x.semester + ' ' : '') + x.subject;
      per.set(k, (per.get(k) || 0) + x.duration);
    });
  const tot = [...per.values()].reduce((a, b) => a + b, 0);
  const topicRows = [...per.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ l: k, v, vt: dur(v) + ', ' + Math.round((v / tot) * 100) + '%' }));

  if (topicRows.length) {
    bars($('tTopics'), topicRows, 'tp');
  } else {
    $('tTopics').innerHTML = '';
    const li = document.createElement('li');
    li.className = 'hint p0';
    li.textContent = 'No sessions in this period.';
    $('tTopics').append(li);
  }
}

/* ---------- PWA install & service worker ---------- */
let deferredInstall = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('inst').hidden = false;
});
$('instB').onclick = async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  try {
    await deferredInstall.userChoice;
  } catch {
    /* ignore prompt cancel */
  }
  deferredInstall = null;
  $('inst').hidden = true;
};
addEventListener('appinstalled', () => {
  $('inst').hidden = true;
  note('bkMsg', 'Timetrack is installed.');
});
if (/iphone|ipad/i.test(navigator.userAgent) && !navigator.standalone) $('iosHint').hidden = false;
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

/* ---------- form handlers & bootstrap ---------- */
$('hStop').onclick = () => stop();

$('semsel').onchange = (e) => {
  const v = e.target.value;
  S.all = v === '__all';
  if (!S.all) S.sem = v;
  $('addmsg').textContent = '';
  $('tmsg').textContent = '';
  editId = null;
  renKey = null;
  save();
  render();
};

$('semadd').onclick = () => {
  const f = $('semf');
  f.hidden = !f.hidden;
  if (!f.hidden) $('newsem').focus();
};

$('semf').onsubmit = (e) => {
  e.preventDefault();
  const i = $('newsem');
  const v = i.value.trim();
  const m = $('semmsg');
  if (!/^\w+$/.test(v)) {
    m.hidden = false;
    m.textContent = 'Use letters and numbers only, for example 2026b.';
    return;
  }
  S.subjects[v] = S.subjects[v] || [];
  S.sem = v;
  S.all = false;
  save();
  i.value = '';
  e.target.hidden = true;
  m.hidden = true;
  render();
  $('addmsg').textContent = 'Semester ' + v + ' is ready. Add its first topic.';
};

$('addf').onsubmit = (e) => {
  e.preventDefault();
  const i = $('newt');
  const n = i.value.trim().replace(/\s+/g, ' ');
  const m = $('addmsg');
  if (!n) {
    m.textContent = 'Type a topic name first.';
    return;
  }
  if (find(S.sem, n)) {
    m.textContent = "'" + find(S.sem, n) + "' already exists.";
    return;
  }
  addSub(S.sem, n);
  save();
  render();
  m.textContent = "Added '" + n + "'. Press Start to begin tracking.";
  i.value = '';
  i.blur();
};

(async () => {
  let r = null;
  try {
    r = await call('GET', '/api/me');
  } catch {
    /* offline */
  }
  if (r && r.status === 200) {
    onLogin(r.data.username);
    return;
  }
  if (r && r.status === 401) {
    showAuth();
    return;
  }
  if (S.owner) {
    $('acctName').textContent = S.user || S.owner;
    SY.ready = true;
    setSync('offline, retrying', 'err');
    sync();
  } else {
    showAuth();
    authErr('Cannot reach the server right now.');
  }
})();

setInterval(() => {
  tick();
  liveRow();
}, 500);

render();
