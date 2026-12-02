'use strict';

/* ============================ Datos base ============================ */

const KEY = 'fitracker.v1';
const MEALS = ['Desayuno', 'Comida', 'Merienda', 'Cena', 'Snacks'];

// Objetivos del informe BCM (28/08/2026): superávit pequeño para ganar masa magra.
const DEFAULT_SETTINGS = {
  goals: { kcal: [2550, 2650], p: [110, 125], c: [380, 400], f: [60, 70] },
  weight: 64,
  stepFactor: 0.0005,   // kcal por paso y por kg de peso corporal
  addSteps: false,      // sumar las kcal de los pasos al objetivo del día
};

// Valores por 100 g / 100 ml, o por 1 unidad si unit === 'ud'.
const DEFAULT_FOODS = [
  { name: 'Yogur griego', unit: 'g', p: 5.8, c: 4.2, f: 2 },
  { name: 'Miel', unit: 'g', p: 0, c: 83, f: 0 },
  { name: 'Copos de avena', unit: 'g', p: 14, c: 59, f: 7 },
  { name: 'Leche entera', unit: 'ml', p: 3.12, c: 4.8, f: 3.6, portion: { label: 'vaso 250 ml', amount: 250 } },
  { name: 'Corn flakes', unit: 'g', p: 6, c: 84, f: 1.1, fiber: 3.4 },
  { name: 'Queso fresco batido Hacendado', unit: 'g', p: 8, c: 3.5, f: 0.5 },
  { name: 'Queso cottage', unit: 'g', p: 11.5, c: 2.8, f: 4.5 },
  { name: 'Atún', unit: 'ud', unitLabel: 'lata', p: 11, c: 0.4, f: 0.3 },
  { name: 'Pasta vegetal Hacendado', unit: 'g', p: 12.5, c: 71, f: 1.5, fiber: 3.5 },
  { name: 'Yogur proteico Hacendado', unit: 'g', p: 10, c: 3.1, f: 0.5 },
  { name: 'Pan de centeno Hacendado', unit: 'g', p: 11.333, c: 36.667, f: 4.667, portion: { label: 'rebanada', amount: 30 } },
  { name: 'Lomo de cerdo (filetes) Mercadona', unit: 'g', p: 19, c: 0, f: 4.3 },
  { name: 'Queso gouda', unit: 'g', p: 23.4, c: 0, f: 28, portion: { label: 'loncha', amount: 25 } },
  { name: 'Helado JOP almendra', unit: 'g', p: 3.9, c: 23, f: 9.3 },
];

/* ============================ Utilidades ============================ */

const $ = (s, r = document) => r.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('es-ES', { maximumFractionDigits: d });
const inVal = n => (n === null || n === undefined || n === '') ? '' : String(Math.round(n * 1e6) / 1e6).replace('.', ',');
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const today = () => keyOf(new Date());
const monday = k => { const d = parseKey(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return keyOf(d); };
const shortDate = k => parseKey(k).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

function dateLabel(k) {
  if (k === today()) return 'Hoy';
  if (k === addDays(today(), -1)) return 'Ayer';
  if (k === addDays(today(), 1)) return 'Mañana';
  return parseKey(k).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
}

/* ============================ Estado ============================ */

function seed() {
  return { version: 1, foods: DEFAULT_FOODS.map(f => ({ id: uid(), ...f })), recipes: [], days: {}, settings: clone(DEFAULT_SETTINGS) };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.foods)) {
      s.settings = { ...clone(DEFAULT_SETTINGS), ...s.settings, goals: { ...clone(DEFAULT_SETTINGS.goals), ...(s.settings || {}).goals } };
      s.recipes = s.recipes || [];
      s.days = s.days || {};
      return s;
    }
  } catch (e) { /* datos corruptos: empezamos de cero */ }
  return seed();
}

let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
save();

let cur = today();
let tab = 'hoy';
let foodQ = '';

const peek = k => S.days[k] || { entries: [], steps: 0, weight: null };
const day = k => (S.days[k] = S.days[k] || { entries: [], steps: 0, weight: null });

/* ============================ Cálculos ============================ */

const base = f => f.unit === 'ud' ? 1 : 100;
const kcalBase = f => (f.kcal !== undefined && f.kcal !== null && f.kcal !== '') ? num(f.kcal)
  : 4 * num(f.p) + 4 * num(f.c) + 9 * num(f.f) + 2 * num(f.fiber);

function calc(f, amount) {
  const k = amount / base(f);
  return { p: num(f.p) * k, c: num(f.c) * k, f: num(f.f) * k, fiber: num(f.fiber) * k, kcal: kcalBase(f) * k };
}

const unitName = f => f.unit === 'ud' ? (f.unitLabel || 'ud') : f.unit;
const amountTxt = (f, a) => f.unit === 'ud' ? `${fmt(a, 2)} ${unitName(f)}` : `${fmt(a, 1)} ${f.unit}`;
const perTxt = f => `${fmt(kcalBase(f))} kcal · P ${fmt(f.p, 1)} · C ${fmt(f.c, 1)} · G ${fmt(f.f, 1)} / ${f.unit === 'ud' ? '1 ' + unitName(f) : '100 ' + f.unit}`;

function totals(entries) {
  return entries.reduce((t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f, fiber: t.fiber + (e.fiber || 0) }),
    { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 });
}

function weightOn(k) {
  let best = null, bk = '';
  for (const [dk, d] of Object.entries(S.days)) if (d.weight && dk <= k && dk > bk) { bk = dk; best = d.weight; }
  return best || S.settings.weight;
}

const stepsKcal = k => (peek(k).steps || 0) * weightOn(k) * S.settings.stepFactor;

// Un alimento borrado se puede seguir editando a partir de lo guardado en la entrada.
function foodFor(e) {
  const f = S.foods.find(x => x.id === e.foodId);
  if (f) return f;
  const b = e.unit === 'ud' ? 1 : 100, k = e.amount ? b / e.amount : 0;
  return { id: e.foodId, name: e.name, unit: e.unit, unitLabel: e.unitLabel, p: e.p * k, c: e.c * k, f: e.f * k, fiber: (e.fiber || 0) * k, kcal: e.kcal * k, _ghost: true };
}

function makeEntry(f, amount, meal, id) {
  return { id: id || uid(), meal, foodId: f.id, name: f.name, amount, unit: f.unit, unitLabel: f.unitLabel, amountTxt: amountTxt(f, amount), ...calc(f, amount) };
}

function touchFood(f, amount) {
  if (f._ghost) return;
  f.lastAmount = amount;
  f.lastUsed = Date.now();
  f.uses = (f.uses || 0) + 1;
}

const sortedFoods = () => [...S.foods].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0) || a.name.localeCompare(b.name, 'es'));

/* ============================ Vistas ============================ */

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  left: svg('<path d="M15 18l-6-6 6-6"/>'),
  right: svg('<path d="M9 18l6-6-6-6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  more: svg('<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  paste: svg('<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>'),
};

function ring(val, min, max) {
  const r = 56, C = 2 * Math.PI * r, mid = (min + max) / 2;
  const frac = Math.min(val / mid, 1);
  return `<div class="ring"><svg viewBox="0 0 132 132"><circle class="track" cx="66" cy="66" r="${r}"/>
    <circle class="prog ${val > max ? 'over' : ''}" cx="66" cy="66" r="${r}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg>
    <div class="center"><span class="num">${fmt(val)}</span><small class="muted">de ${fmt(mid)} kcal</small></div></div>`;
}

function meter(key, val, min, max) {
  const scale = Math.max(max * 1.2, val);
  const state = val < min ? 'under' : val > max ? 'over' : 'ok';
  return `<div class="meter"><div class="band" style="left:${min / scale * 100}%;width:${(max - min) / scale * 100}%"></div>
    <div class="fill ${key} ${state}" style="width:${Math.min(val / scale * 100, 100)}%"></div></div>`;
}

function statusTxt(val, min, max, u) {
  if (val < min) return `faltan ${fmt(min - val)} ${u}`;
  if (val > max) return `+${fmt(val - max)} ${u} de más`;
  return 'en objetivo ✓';
}

function macroCol(label, key, val, [min, max]) {
  return `<div class="mc" title="${statusTxt(val, min, max, 'g')}">
    <div class="mrow"><span>${label}</span><span><b>${fmt(val)}</b><small>/${fmt(min)}–${fmt(max)}</small></span></div>
    ${meter(key, val, min, max)}</div>`;
}

function renderHoy() {
  const d = peek(cur), t = totals(d.entries), g = S.settings.goals, sk = stepsKcal(cur);
  const extra = S.settings.addSteps ? sk : 0;
  const kmin = g.kcal[0] + extra, kmax = g.kcal[1] + extra;
  return `
  <header class="top">
    <div><span class="cap muted">${shortDate(cur)}</span><h1>${esc(dateLabel(cur))}</h1></div>
    <div class="arrows">
      ${cur !== today() ? '<button class="pill" data-a="today">Hoy</button>' : ''}
      <button class="icon" data-a="prev" aria-label="Día anterior">${I.left}</button>
      <button class="icon" data-a="next" aria-label="Día siguiente">${I.right}</button>
    </div>
  </header>

  <section class="hero">
    ${ring(t.kcal, kmin, kmax)}
    <div class="macros">
      ${macroCol('Proteína', 'p', t.p, g.p)}
      ${macroCol('Carbos', 'c', t.c, g.c)}
      ${macroCol('Grasa', 'f', t.f, g.f)}
    </div>
    <div class="hero-foot"><span class="muted">Objetivo ${fmt(kmin)}–${fmt(kmax)}${extra ? ' · incl. pasos' : ''}</span><b>${statusTxt(t.kcal, kmin, kmax, 'kcal')}</b></div>
  </section>

  <section class="stats">
    <div class="stat">
      <span class="lbl">Pasos</span>
      <div class="inline"><input id="steps" class="bare" inputmode="numeric" value="${d.steps || ''}" placeholder="0" aria-label="Pasos">
        <button class="icon sm" data-a="paste" aria-label="Pegar pasos del portapapeles">${I.paste}</button></div>
      <small>≈ ${fmt(sk)} kcal</small>
    </div>
    <div class="stat">
      <span class="lbl">Peso</span>
      <div class="inline"><input id="weight" class="bare" inputmode="decimal" value="${inVal(d.weight)}" placeholder="${inVal(weightOn(cur))}" aria-label="Peso en kg"><span class="unit">kg</span></div>
      <small>en ayunas</small>
    </div>
  </section>

  ${MEALS.map(m => mealBlock(m, d.entries.filter(e => e.meal === m))).join('')}`;
}

function mealBlock(m, es) {
  const t = totals(es);
  return `<section class="meal">
    <div class="mealhead">
      <div><h3>${m}</h3>${es.length ? `<small class="muted">${fmt(t.kcal)} kcal · P ${fmt(t.p)} · C ${fmt(t.c)} · G ${fmt(t.f)}</small>` : ''}</div>
      <div class="acts">
        <button class="icon sm" data-a="more" data-meal="${m}" aria-label="Opciones de ${m}">${I.more}</button>
        <button class="icon sm add" data-a="add" data-meal="${m}" aria-label="Añadir a ${m}">${I.plus}</button>
      </div>
    </div>
    <div class="entries">${es.map(e => `<button class="entry" data-a="edit" data-id="${e.id}">
        <span class="en">${esc(e.name)}<small>${esc(e.amountTxt)} · P ${fmt(e.p, 1)} · C ${fmt(e.c, 1)} · G ${fmt(e.f, 1)}</small></span>
        <span class="em">${fmt(e.kcal)}<small>kcal</small></span>
      </button>`).join('')}</div>
  </section>`;
}

function renderFoods() {
  return `
  <header class="pagehead"><h1>Alimentos</h1><button class="primary sm" data-a="newfood">+ Nuevo</button></header>
  <input id="foodq" placeholder="Buscar…" value="${esc(foodQ)}" autocomplete="off">
  <div id="foodlist" class="list"></div>

  <header class="pagehead"><h2>Platos guardados</h2></header>
  ${S.recipes.length ? S.recipes.map(r => {
    const t = recipeTotals(r);
    return `<div class="card recipe"><div class="mealhead"><h3>${esc(r.name)}</h3><button class="link danger" data-a="delrecipe" data-id="${r.id}">Eliminar</button></div>
      <small class="muted">${fmt(t.kcal)} kcal · P ${fmt(t.p)} · C ${fmt(t.c)} · G ${fmt(t.f)}</small>
      <ul>${r.items.map(i => `<li>${esc(i.name)} — ${esc(i.amountTxt)}</li>`).join('')}</ul></div>`;
  }).join('') : '<p class="muted">Aún no tienes platos. En la pantalla Hoy, pulsa ··· en una comida y elige «Guardar como plato».</p>'}`;
}

function drawFoodList() {
  const q = norm(foodQ);
  const fs = [...S.foods].sort((a, b) => a.name.localeCompare(b.name, 'es')).filter(f => norm(f.name).includes(q));
  $('#foodlist').innerHTML = fs.map(f => `<button class="item" data-a="editfood" data-id="${f.id}"><span>${esc(f.name)}</span><small>${perTxt(f)}${f.portion ? ` · ${esc(f.portion.label)} = ${fmt(f.portion.amount)} ${f.unit}` : ''}</small></button>`).join('')
    || '<p class="muted">Sin resultados.</p>';
}

function recipeTotals(r) {
  return totals(r.items.map(i => { const f = S.foods.find(x => x.id === i.foodId); return f ? calc(f, i.amount) : { kcal: 0, p: 0, c: 0, f: 0 }; }));
}

function renderHist() {
  const keys = Object.keys(S.days).filter(k => { const d = S.days[k]; return d.entries.length || d.steps || d.weight; }).sort().reverse();
  if (!keys.length) return `<header class="pagehead"><h1>Historial</h1></header><p class="muted">Cuando registres días aparecerán aquí.</p>`;

  const g = S.settings.goals;
  const last = [...Array(14)].map((_, i) => addDays(today(), i - 13));
  const vals = last.map(k => totals(peek(k).entries).kcal);
  const top = Math.max(g.kcal[1] * 1.1, ...vals);

  // Resumen semanal
  const weeks = {};
  for (const k of keys) {
    const w = weeks[monday(k)] = weeks[monday(k)] || { kc: [], p: [], w: [], s: [] };
    const d = S.days[k], t = totals(d.entries);
    if (d.entries.length) { w.kc.push(t.kcal); w.p.push(t.p); }
    if (d.weight) w.w.push(d.weight);
    if (d.steps) w.s.push(d.steps);
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const wkeys = Object.keys(weeks).sort().reverse();
  const wrows = wkeys.map((wk, i) => {
    const w = weeks[wk], aw = avg(w.w);
    const prev = wkeys[i + 1] ? avg(weeks[wkeys[i + 1]].w) : null;
    const delta = aw && prev ? aw - prev : null;
    const cls = delta === null ? '' : delta > 0.35 ? 'warn' : delta < 0.15 ? 'warn' : 'good';
    return `<tr><td>${shortDate(wk)}</td><td>${w.kc.length ? fmt(avg(w.kc)) : '–'}</td><td>${w.p.length ? fmt(avg(w.p)) : '–'}</td>
      <td>${aw ? fmt(aw, 1) : '–'}</td><td class="${cls}">${delta === null ? '–' : (delta > 0 ? '+' : '') + fmt(delta, 2)}</td><td>${w.s.length ? fmt(avg(w.s)) : '–'}</td></tr>`;
  }).join('');

  return `
  <header class="pagehead"><h1>Historial</h1></header>
  <section class="card">
    <h3>Kcal últimos 14 días</h3>
    <div class="chart">
      <div class="plot"><div class="cband" style="bottom:${g.kcal[0] / top * 100}%;height:${(g.kcal[1] - g.kcal[0]) / top * 100}%"></div></div>
      ${last.map((k, i) => `<button class="col" data-a="goto" data-k="${k}" title="${shortDate(k)}: ${fmt(vals[i])} kcal">
        <div class="bar ${vals[i] < g.kcal[0] ? 'under' : vals[i] > g.kcal[1] ? 'over' : 'ok'}" style="height:${vals[i] / top * 100}%"></div>
        <small>${parseKey(k).getDate()}</small></button>`).join('')}
    </div>
    <small class="muted">La franja marca tu objetivo (${fmt(g.kcal[0])}–${fmt(g.kcal[1])} kcal). Toca una barra para abrir ese día.</small>
  </section>

  <section class="card">
    <h3>Por semanas</h3>
    <div class="tablewrap"><table>
      <thead><tr><th>Semana</th><th>kcal</th><th>Prot.</th><th>Peso</th><th>Δ peso</th><th>Pasos</th></tr></thead>
      <tbody>${wrows}</tbody></table></div>
    <small class="muted">Medias de los días registrados. Ritmo objetivo: +0,2 a +0,3 kg/semana. Si subes más rápido, baja 150 kcal; si en dos semanas no se mueve, sube.</small>
  </section>

  <section class="card">
    <h3>Días</h3>
    <div class="tablewrap"><table>
      <thead><tr><th>Día</th><th>kcal</th><th>P</th><th>C</th><th>G</th><th>Pasos</th><th>Peso</th></tr></thead>
      <tbody>${keys.map(k => { const d = S.days[k], t = totals(d.entries); return `<tr data-a="goto" data-k="${k}" class="click">
        <td>${shortDate(k)}</td><td>${fmt(t.kcal)}</td><td>${fmt(t.p)}</td><td>${fmt(t.c)}</td><td>${fmt(t.f)}</td><td>${d.steps ? fmt(d.steps) : '–'}</td><td>${d.weight ? fmt(d.weight, 1) : '–'}</td></tr>`; }).join('')}</tbody>
    </table></div>
  </section>`;
}

function renderSettings() {
  const s = S.settings, g = s.goals;
  const mid = k => (g[k][0] + g[k][1]) / 2;
  const fromMacros = 4 * mid('p') + 4 * mid('c') + 9 * mid('f');
  const goalRow = (k, label, u) => `<div class="goal"><span>${label}</span>
    <input data-goal="${k}" data-i="0" inputmode="numeric" value="${g[k][0]}"> – <input data-goal="${k}" data-i="1" inputmode="numeric" value="${g[k][1]}"> <small>${u}</small></div>`;
  return `
  <header class="pagehead"><h1>Ajustes</h1></header>
  <section class="card">
    <h3>Objetivos diarios</h3>
    ${goalRow('kcal', 'Calorías', 'kcal')}${goalRow('p', 'Proteína', 'g')}${goalRow('c', 'Carbohidratos', 'g')}${goalRow('f', 'Grasa', 'g')}
    <small class="muted">Los puntos medios de las macros suman ${fmt(fromMacros)} kcal. Valores de tu informe BCM: 2.550–2.650 kcal · P 110–125 · C 380–400 · G 60–70.</small>
    <button class="link" data-a="resetgoals">Restaurar los del informe</button>
  </section>

  <section class="card">
    <h3>Pasos</h3>
    <label for="sw">Peso de referencia (kg)</label>
    <input id="sw" data-set="weight" inputmode="decimal" value="${inVal(s.weight)}">
    <small class="muted">Se usa si no has anotado tu peso en ningún día.</small>
    <label for="sf">kcal por paso y kg</label>
    <input id="sf" data-set="stepFactor" inputmode="decimal" value="${inVal(s.stepFactor)}">
    <small class="muted">Con ${fmt(weightOn(today()), 1)} kg, 10.000 pasos ≈ ${fmt(10000 * weightOn(today()) * s.stepFactor)} kcal.</small>
    <label class="check"><input type="checkbox" data-set="addSteps" ${s.addSteps ? 'checked' : ''}> Sumar las kcal de los pasos al objetivo del día</label>
    <small class="muted">Recomendado desactivado: tu mantenimiento de ≈2.300 kcal ya incluye tu actividad normal. Actívalo si un día caminas mucho más de lo habitual.</small>
  </section>

  <section class="card">
    <h3>Copia de seguridad</h3>
    <p class="muted">Los datos se guardan en este dispositivo. Exporta para tener copia o para pasarlos entre el móvil y el PC.</p>
    <div class="btns"><button data-a="export">Exportar</button><button data-a="import">Importar</button></div>
    <input type="file" id="importfile" accept="application/json,.json" hidden>
  </section>

  <section class="card">
    <h3>Conectar los pasos del Mi Watch</h3>
    <ol class="muted">
      <li>En la app <b>Mi Fitness</b>: Perfil → Agregar cuentas → <b>Salud de Apple</b>, y permite «Pasos».</li>
      <li>En <b>Atajos</b> crea un atajo: «Buscar muestras de salud» (Pasos, fecha hoy) → «Calcular estadísticas» (Suma) → «Copiar al portapapeles».</li>
      <li>Ejecuta el atajo y en Hoy pulsa 📋 junto a Pasos.</li>
    </ol>
    <small class="muted">Si usas la app en Safari también puedes abrir la URL <code>?pasos=1234</code> desde el atajo.</small>
  </section>

  <section class="card">
    <button class="danger" data-a="wipe">Borrar todos los datos</button>
  </section>`;
}

/* ============================ Modales ============================ */

function modal(html) { $('#sheet').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#sheet').innerHTML = ''; }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
}

function openAdd(meal) {
  modal(`<div class="sheethead"><h2>Añadir a ${meal}</h2><button class="icon" data-a="close" aria-label="Cerrar">${I.close}</button></div>
    <input id="q" placeholder="Buscar alimento…" autocomplete="off">
    <div id="addlist" class="list"></div>
    <button class="link" data-a="newfood" data-meal="${meal}">+ Crear alimento nuevo</button>`);
  const draw = () => {
    const q = norm($('#q').value);
    $('#addlist').innerHTML = sortedFoods().filter(f => norm(f.name).includes(q)).map(f =>
      `<button class="item" data-a="pick" data-id="${f.id}" data-meal="${meal}"><span>${esc(f.name)}</span><small>${perTxt(f)}</small></button>`).join('')
      || '<p class="muted">Sin resultados.</p>';
  };
  $('#q').addEventListener('input', draw);
  draw();
}

function openAmount(f, meal, entry) {
  const amt = entry ? entry.amount : (f.lastAmount || (f.portion ? f.portion.amount : base(f)));
  const mults = [0.5, 1, 2, 3];
  modal(`<div class="sheethead"><h2>${esc(f.name)}</h2><button class="icon" data-a="close" aria-label="Cerrar">${I.close}</button></div>
    <small class="muted">${perTxt(f)}</small>
    <label for="amt">Cantidad (${f.unit === 'ud' ? esc(unitName(f)) : f.unit})</label>
    <input id="amt" inputmode="decimal" value="${inVal(amt)}">
    ${f.portion ? `<div class="chips">${mults.map(n => `<button class="chip" data-a="setamt" data-v="${f.portion.amount * n}">${fmt(n, 1)} ${esc(f.portion.label)}</button>`).join('')}</div>` : ''}
    ${f.unit === 'ud' ? `<div class="chips">${[0.5, 1, 2].map(n => `<button class="chip" data-a="setamt" data-v="${n}">${fmt(n, 1)} ${esc(unitName(f))}</button>`).join('')}</div>` : ''}
    <label for="meal">Comida</label>
    <select id="meal">${MEALS.map(m => `<option ${m === (entry ? entry.meal : meal) ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <div id="prev" class="preview"></div>
    <div class="btns">
      ${entry ? `<button class="danger" data-a="delentry" data-id="${entry.id}">Eliminar</button>` : ''}
      <button class="primary" data-a="saveentry">${entry ? 'Guardar' : 'Añadir'}</button>
    </div>`);
  openAmount.ctx = { f, entry };
  const upd = () => { const m = calc(f, num($('#amt').value)); $('#prev').innerHTML = `<b>${fmt(m.kcal)} kcal</b><span>P ${fmt(m.p, 1)} g · C ${fmt(m.c, 1)} g · G ${fmt(m.f, 1)} g</span>`; };
  $('#amt').addEventListener('input', upd);
  upd();
  if (!entry) $('#amt').focus();
}

function openFoodForm(id, meal) {
  const f = id ? S.foods.find(x => x.id === id) : { unit: 'g' };
  modal(`<div class="sheethead"><h2>${id ? 'Editar' : 'Nuevo'} alimento</h2><button class="icon" data-a="close" aria-label="Cerrar">${I.close}</button></div>
    <label for="fn">Nombre</label><input id="fn" value="${esc(f.name || '')}" autocomplete="off">
    <label for="fu">Valores por</label>
    <select id="fu"><option value="g">100 g</option><option value="ml">100 ml</option><option value="ud">1 unidad</option></select>
    <div id="udrow"><label for="ful">Nombre de la unidad</label><input id="ful" placeholder="lata, huevo, barrita…" value="${esc(f.unitLabel || '')}"></div>
    <div class="grid4">
      <div><label for="fp">Proteína</label><input id="fp" inputmode="decimal" value="${inVal(f.p)}"></div>
      <div><label for="fc">Carbos</label><input id="fc" inputmode="decimal" value="${inVal(f.c)}"></div>
      <div><label for="ff">Grasa</label><input id="ff" inputmode="decimal" value="${inVal(f.f)}"></div>
      <div><label for="ffi">Fibra</label><input id="ffi" inputmode="decimal" value="${inVal(f.fiber)}"></div>
    </div>
    <label for="fk">Kcal (opcional)</label><input id="fk" inputmode="decimal" value="${inVal(f.kcal)}" placeholder="se calcula de las macros">
    <label>Porción habitual (opcional)</label>
    <div class="inline"><input id="fpl" placeholder="rebanada, loncha…" value="${esc(f.portion?.label || '')}"><input id="fpa" inputmode="decimal" placeholder="cantidad" value="${inVal(f.portion?.amount)}"></div>
    <small class="muted">Consejo: si la etiqueta da los valores por ración, por ejemplo por rebanada de 30 g, divídelos entre 30 y multiplica por 100, o elige «1 unidad».</small>
    <div class="btns">
      ${id ? `<button class="danger" data-a="delfood" data-id="${id}">Eliminar</button>` : ''}
      <button class="primary" data-a="savefood" data-id="${id || ''}" data-meal="${meal || ''}">Guardar</button>
    </div>`);
  $('#fu').value = f.unit;
  const tog = () => { $('#udrow').hidden = $('#fu').value !== 'ud'; };
  $('#fu').addEventListener('change', tog);
  tog();
  if (!id) $('#fn').focus();
}

function openRecipes(meal) {
  modal(`<div class="sheethead"><h2>Platos → ${meal}</h2><button class="icon" data-a="close" aria-label="Cerrar">${I.close}</button></div>
    ${S.recipes.length ? `<div class="list">${S.recipes.map(r => { const t = recipeTotals(r); return `<button class="item" data-a="userecipe" data-id="${r.id}" data-meal="${meal}">
      <span>${esc(r.name)}</span><small>${fmt(t.kcal)} kcal · P ${fmt(t.p)} · C ${fmt(t.c)} · G ${fmt(t.f)} — ${r.items.map(i => esc(i.name)).join(', ')}</small></button>`; }).join('')}</div>`
      : '<p class="muted">Aún no tienes platos. Añade los alimentos a una comida, pulsa ··· y elige «Guardar como plato».</p>'}`);
}

function openMore(meal) {
  modal(`<div class="sheethead"><h2>${meal}</h2><button class="icon" data-a="close" aria-label="Cerrar">${I.close}</button></div>
    <div class="list">
      <button class="item" data-a="recipes" data-meal="${meal}"><span>Añadir un plato guardado</span><small>${S.recipes.length ? S.recipes.length + ' platos' : 'Aún no tienes ninguno'}</small></button>
      <button class="item" data-a="copyprev" data-meal="${meal}"><span>Repetir lo del día anterior</span><small>Copia el ${meal.toLowerCase()} de ${esc(dateLabel(addDays(cur, -1)).toLowerCase())}</small></button>
      <button class="item" data-a="saverecipe" data-meal="${meal}"><span>Guardar como plato</span><small>Para añadirlo con un toque otro día</small></button>
      <button class="item danger" data-a="clearmeal" data-meal="${meal}"><span>Vaciar ${meal.toLowerCase()}</span></button>
    </div>`);
}

/* ============================ Acciones ============================ */

const actions = {
  close: closeModal,
  prev: () => { cur = addDays(cur, -1); render(); },
  next: () => { cur = addDays(cur, 1); render(); },
  today: () => { cur = today(); render(); },
  goto: b => { cur = b.dataset.k; setTab('hoy'); },

  add: b => openAdd(b.dataset.meal),
  pick: b => openAmount(S.foods.find(f => f.id === b.dataset.id), b.dataset.meal),
  edit: b => { const e = peek(cur).entries.find(x => x.id === b.dataset.id); if (e) openAmount(foodFor(e), e.meal, e); },
  setamt: b => { $('#amt').value = inVal(num(b.dataset.v)); $('#amt').dispatchEvent(new Event('input')); },

  saveentry: () => {
    const { f, entry } = openAmount.ctx;
    const amount = num($('#amt').value);
    if (amount <= 0) return toast('Pon una cantidad');
    const meal = $('#meal').value, d = day(cur);
    const e = makeEntry(f, amount, meal, entry && entry.id);
    if (entry) d.entries[d.entries.findIndex(x => x.id === entry.id)] = e;
    else d.entries.push(e);
    touchFood(f, amount);
    save(); closeModal(); render();
    toast(entry ? 'Guardado' : `Añadido: ${f.name}`);
  },
  delentry: b => { const d = day(cur); d.entries = d.entries.filter(e => e.id !== b.dataset.id); save(); closeModal(); render(); },

  recipes: b => openRecipes(b.dataset.meal),
  more: b => openMore(b.dataset.meal),
  userecipe: b => {
    const r = S.recipes.find(x => x.id === b.dataset.id), d = day(cur);
    let n = 0;
    for (const i of r.items) { const f = S.foods.find(x => x.id === i.foodId); if (f) { d.entries.push(makeEntry(f, i.amount, b.dataset.meal)); touchFood(f, i.amount); n++; } }
    save(); closeModal(); render(); toast(`${r.name}: ${n} alimentos añadidos`);
  },
  saverecipe: b => {
    const es = peek(cur).entries.filter(e => e.meal === b.dataset.meal);
    if (!es.length) return toast('Esta comida está vacía');
    const name = prompt('Nombre del plato', `${b.dataset.meal} habitual`);
    if (!name) return;
    S.recipes.push({ id: uid(), name: name.trim(), items: es.map(e => ({ foodId: e.foodId, name: e.name, amount: e.amount, amountTxt: e.amountTxt })) });
    save(); closeModal(); toast('Plato guardado');
  },
  delrecipe: b => { if (confirm('¿Eliminar este plato?')) { S.recipes = S.recipes.filter(r => r.id !== b.dataset.id); save(); render(); } },
  copyprev: b => {
    const src = peek(addDays(cur, -1)).entries.filter(e => e.meal === b.dataset.meal);
    if (!src.length) return toast('No hay nada que copiar');
    day(cur).entries.push(...src.map(e => ({ ...e, id: uid() })));
    save(); closeModal(); render(); toast(`${src.length} alimentos copiados`);
  },
  clearmeal: b => {
    if (!confirm(`¿Vaciar ${b.dataset.meal.toLowerCase()}?`)) return;
    const d = day(cur); d.entries = d.entries.filter(e => e.meal !== b.dataset.meal); save(); closeModal(); render();
  },

  newfood: b => openFoodForm(null, b.dataset.meal),
  editfood: b => openFoodForm(b.dataset.id),
  savefood: b => {
    const name = $('#fn').value.trim();
    if (!name) return toast('Ponle un nombre');
    const unit = $('#fu').value;
    const pl = $('#fpl').value.trim(), pa = num($('#fpa').value);
    const data = {
      name, unit, unitLabel: unit === 'ud' ? ($('#ful').value.trim() || 'ud') : undefined,
      p: num($('#fp').value), c: num($('#fc').value), f: num($('#ff').value), fiber: num($('#ffi').value) || undefined,
      kcal: $('#fk').value.trim() ? num($('#fk').value) : undefined,
      portion: pl && pa > 0 ? { label: pl, amount: pa } : undefined,
    };
    let f;
    if (b.dataset.id) { f = S.foods.find(x => x.id === b.dataset.id); Object.assign(f, data); }
    else { f = { id: uid(), ...data }; S.foods.push(f); }
    save();
    if (b.dataset.meal) openAmount(f, b.dataset.meal);
    else { closeModal(); render(); }
    toast('Alimento guardado');
  },
  delfood: b => {
    if (!confirm('¿Eliminar este alimento? Lo ya registrado se mantiene.')) return;
    S.foods = S.foods.filter(f => f.id !== b.dataset.id); save(); closeModal(); render();
  },

  paste: async () => {
    try {
      const txt = await navigator.clipboard.readText();
      const n = parseInt(txt.replace(/[^\d]/g, ''), 10);
      if (!n) return toast('El portapapeles no tiene un número');
      day(cur).steps = n; save(); render(); toast(`${fmt(n)} pasos`);
    } catch (e) { toast('No se pudo leer el portapapeles'); }
  },

  resetgoals: () => { S.settings.goals = clone(DEFAULT_SETTINGS.goals); save(); render(); toast('Objetivos restaurados'); },
  export: () => {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `fitracker-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  import: () => $('#importfile').click(),
  wipe: () => {
    if (!confirm('Se borrarán todos tus registros, alimentos y platos de este dispositivo. ¿Seguro?')) return;
    S = seed(); save(); render(); toast('Datos borrados');
  },
};

/* ============================ Eventos ============================ */

document.addEventListener('click', e => {
  if (e.target.id === 'modal') return closeModal();
  const nb = e.target.closest('[data-tab]');
  if (nb) return setTab(nb.dataset.tab);
  const b = e.target.closest('[data-a]');
  if (b && actions[b.dataset.a]) actions[b.dataset.a](b, e);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
  if (e.key === 'Enter' && e.target.id === 'amt') actions.saveentry();
  if (e.key === 'Enter' && (e.target.id === 'steps' || e.target.id === 'weight')) e.target.blur();
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'steps') { day(cur).steps = Math.max(0, Math.round(num(t.value))); save(); render(); }
  else if (t.id === 'weight') { const w = num(t.value); day(cur).weight = w > 0 ? w : null; save(); render(); }
  else if (t.dataset.goal) { S.settings.goals[t.dataset.goal][+t.dataset.i] = num(t.value); save(); render(); }
  else if (t.dataset.set) {
    S.settings[t.dataset.set] = t.type === 'checkbox' ? t.checked : num(t.value);
    save(); render();
  }
  else if (t.id === 'importfile' && t.files[0]) {
    t.files[0].text().then(txt => {
      const d = JSON.parse(txt);
      if (!d || !Array.isArray(d.foods) || typeof d.days !== 'object') throw new Error('formato');
      if (!confirm('Esto sustituirá los datos de este dispositivo por los del archivo. ¿Continuar?')) return;
      localStorage.setItem(KEY, JSON.stringify(d)); S = load(); save(); render(); toast('Datos importados');
    }).catch(() => toast('Archivo no válido'));
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'foodq') { foodQ = e.target.value; drawFoodList(); }
});

function setTab(t) {
  tab = t;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  render();
  window.scrollTo(0, 0);
}

function render() {
  const y = window.scrollY;
  $('#view').innerHTML = { hoy: renderHoy, alimentos: renderFoods, historial: renderHist, ajustes: renderSettings }[tab]();
  if (tab === 'alimentos') drawFoodList();
  window.scrollTo(0, y);
}

/* ============================ Arranque ============================ */

// ?pasos=1234[&fecha=AAAA-MM-DD] — para un Atajo de iOS que abra la URL.
(function readParams() {
  const p = new URLSearchParams(location.search);
  if (p.has('pasos')) {
    const n = parseInt(p.get('pasos'), 10), k = /^\d{4}-\d{2}-\d{2}$/.test(p.get('fecha') || '') ? p.get('fecha') : today();
    if (n >= 0) { day(k).steps = n; save(); cur = k; setTimeout(() => toast(`${fmt(n)} pasos guardados`), 300); }
    history.replaceState(null, '', location.pathname);
  }
})();

// Al volver a la app otro día, que se abra en el día actual.
let lastToday = today();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && today() !== lastToday) { if (cur === lastToday) cur = today(); lastToday = today(); render(); }
});

render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
