/* ===== JAVASCRIPT: logica del tracker finanze ===== */
/* ---------- 1. Dati e salvataggio ---------- */
const STORAGE_KEY = 'finanze-v1';

// Stato dell'app: movimenti e obiettivi
let state = load();
// Stato della vista: periodo attivo e data di riferimento
let view = { period: 'month', anchor: new Date() };

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (raw && Array.isArray(raw.tx) && Array.isArray(raw.goals)) return raw;
  } catch (e) { /* dati assenti o corrotti: si riparte da zero */ }
  return { tx: [], goals: [] };
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

/* ---------- 2. Utilità ---------- */
const $ = (id) => document.getElementById(id);
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Evita che testo inserito dall'utente venga interpretato come HTML
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CATEGORIES = {
  expense: ['Casa', 'Cibo', 'Trasporti', 'Bollette', 'Svago', 'Salute', 'Shopping', 'Altro'],
  income:  ['Stipendio', 'Extra', 'Regali', 'Altro'],
  saving:  ['Risparmio', 'Fondo emergenza', 'Investimenti', 'Altro']
};

/* ---------- 3. Calcolo del periodo (settimana / mese / anno) ---------- */
// Restituisce [inizio, fine) del periodo scelto. La settimana parte dal lunedì.
function getRange(period, anchor) {
  const y = anchor.getFullYear(), m = anchor.getMonth(), d = anchor.getDate();
  if (period === 'week') {
    const offset = (anchor.getDay() + 6) % 7;
    const start = new Date(y, m, d - offset);
    return [start, new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)];
  }
  if (period === 'month') return [new Date(y, m, 1), new Date(y, m + 1, 1)];
  return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
}

function shiftAnchor(dir) {
  const a = view.anchor;
  if (view.period === 'week')  view.anchor = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * dir);
  if (view.period === 'month') view.anchor = new Date(a.getFullYear(), a.getMonth() + dir, 1);
  if (view.period === 'year')  view.anchor = new Date(a.getFullYear() + dir, 0, 1);
}

function periodLabel() {
  const [start, end] = getRange(view.period, view.anchor);
  if (view.period === 'year') return String(start.getFullYear());
  if (view.period === 'month') return start.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
  const f = (d) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  return `${f(start)} – ${f(last)} ${last.getFullYear()}`;
}

// Movimenti che cadono nel periodo attivo
function txInRange() {
  const [start, end] = getRange(view.period, view.anchor);
  return state.tx.filter((t) => { const d = fromISO(t.date); return d >= start && d < end; });
}

/* ---------- 4. Disegno dell'interfaccia ---------- */
function render() {
  const list = txInRange();
  const sum = (type) => list.filter((t) => t.type === type).reduce((a, t) => a + t.amount, 0);
  const income = sum('income'), expense = sum('expense'), saving = sum('saving');

  $('periodLabel').textContent = periodLabel();
  $('sumIncome').textContent = eur.format(income);
  $('sumExpense').textContent = eur.format(expense);
  $('sumSaving').textContent = eur.format(saving);
  $('bigNumber').textContent = eur.format(income - expense - saving); // disponibile
  document.querySelectorAll('#tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.period === view.period));

  renderChart(list);
  renderCategories(list, expense);
  renderList(list);
  renderGoals();
  renderCash();
}

// Grafico a barre: entrate e spese per giorno (settimana/mese) o per mese (anno)
function renderChart(list) {
  const [start] = getRange(view.period, view.anchor);
  let n, labelOf, indexOf;
  if (view.period === 'week') {
    n = 7; labelOf = (i) => ['L', 'M', 'M', 'G', 'V', 'S', 'D'][i];
    indexOf = (d) => Math.round((d - start) / 86400000);
  } else if (view.period === 'month') {
    n = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    labelOf = (i) => ((i + 1) % 5 === 0 || i === 0) ? i + 1 : '';
    indexOf = (d) => d.getDate() - 1;
  } else {
    n = 12; labelOf = (i) => ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'][i];
    indexOf = (d) => d.getMonth();
  }
  const inc = Array(n).fill(0), exp = Array(n).fill(0);
  list.forEach((t) => {
    const i = indexOf(fromISO(t.date));
    if (t.type === 'income') inc[i] += t.amount;
    if (t.type === 'expense') exp[i] += t.amount;
  });
  const max = Math.max(1, ...inc, ...exp);
  $('chart').innerHTML = inc.map((_, i) => `
    <div class="col" title="${eur.format(inc[i])} entrate · ${eur.format(exp[i])} spese">
      <div class="pair">
        <div class="bar income"  style="height:${(inc[i] / max) * 100}%"></div>
        <div class="bar expense" style="height:${(exp[i] / max) * 100}%"></div>
      </div>
      <small>${labelOf(i)}</small>
    </div>`).join('');
}

// Spese raggruppate per categoria, dalla più alta
function renderCategories(list, totalExpense) {
  const byCat = {};
  list.filter((t) => t.type === 'expense').forEach((t) => { byCat[t.cat] = (byCat[t.cat] || 0) + t.amount; });
  const rows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  $('categories').innerHTML = rows.length
    ? rows.map(([cat, val]) => `
        <div class="cat-row">
          <div class="cat-head"><span>${esc(cat)}</span><span>${eur.format(val)} · ${Math.round(val / totalExpense * 100)}%</span></div>
          <div class="track"><div class="fill" style="width:${val / totalExpense * 100}%"></div></div>
        </div>`).join('')
    : '<div class="empty">Nessuna spesa in questo periodo.</div>';
}

function renderList(list) {
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date));
  const sign = { income: '+', expense: '−', saving: '', withdraw: '' };
  $('txList').innerHTML = sorted.length
    ? sorted.map((t) => `
        <div class="tx">
          <div class="info">
            <div class="title">${esc(t.note || t.cat)}</div>
            <div class="meta">${esc(t.cat)}${t.method === 'cash' ? ' · contanti' : ''} ·${fromISO(t.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</div>
          </div>
          <div style="display:flex;align-items:center">
            <span class="amount ${t.type}">${sign[t.type]}${eur.format(t.amount)}</span>
            <button class="del" data-id="${t.id}" aria-label="Elimina">✕</button>
          </div>
        </div>`).join('')
    : '<div class="empty">Nessun movimento in questo periodo.</div>';
}

function renderGoals() {
  $('goals').innerHTML = state.goals.length
    ? state.goals.map((g) => {
        const pct = Math.min(100, (g.saved / g.target) * 100);
        return `
          <div class="card">
            <div class="goal-top">
              <strong>${esc(g.name)}</strong>
              <span class="muted">${eur.format(g.saved)} / ${eur.format(g.target)}</span>
            </div>
            <div class="track"><div class="fill" style="width:${pct}%"></div></div>
            <div class="goal-actions">
              <button class="btn" data-deposit="${g.id}">+ Aggiungi</button>
              <button class="btn ghost" data-delgoal="${g.id}">Elimina</button>
            </div>
          </div>`;
      }).join('')
    : '<div class="card empty">Nessun obiettivo ancora. Creane uno qui sotto.</div>';
}

/* ---------- 5. Form movimenti ---------- */
function fillCategories() {
  const type = document.querySelector('input[name="type"]:checked').value;
  $('cat').innerHTML = CATEGORIES[type].map((c) => `<option>${c}</option>`).join('');
}
document.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener('change', fillCategories));

$('txForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = parseFloat($('amount').value);
  if (!(amount > 0)) return;
  state.tx.push({
    id: uid(),
    type: document.querySelector('input[name="type"]:checked').value,
    amount: Math.round(amount * 100) / 100,
    cat: $('cat').value,
    date: $('date').value,
    note: $('note').value.trim(),
    method: $('method').value
  });
  save();
  $('amount').value = ''; $('note').value = '';
  // Se il movimento cade fuori dal periodo visibile, vai a quel periodo
  view.anchor = fromISO($('date').value);
  render();
});

// Eliminazione di un movimento (event delegation sulla lista)
$('txList').addEventListener('click', (e) => {
  const id = e.target.dataset.id;
  if (!id) return;
  state.tx = state.tx.filter((t) => t.id !== id);
  save(); render();
});

/* ---------- 6. Obiettivi ---------- */
$('goalForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.goals.push({ id: uid(), name: $('goalName').value.trim(), target: parseFloat($('goalTarget').value), saved: 0 });
  $('goalName').value = ''; $('goalTarget').value = '';
  save(); render();
});

$('goals').addEventListener('click', (e) => {
  const dep = e.target.dataset.deposit, del = e.target.dataset.delgoal;
  if (dep) {
    const goal = state.goals.find((g) => g.id === dep);
    const v = parseFloat((prompt(`Quanto vuoi aggiungere a "${goal.name}"? (€)`) || '').replace(',', '.'));
    if (v > 0) {
      goal.saved += v;
      // Registra anche un movimento di tipo "risparmio", così compare nei totali
      state.tx.push({ id: uid(), type: 'saving', amount: v, cat: 'Risparmio', date: toISO(new Date()), note: goal.name });
      save(); render();
    }
  }
  if (del && confirm('Eliminare questo obiettivo?')) {
    state.goals = state.goals.filter((g) => g.id !== del);
    save(); render();
  }
});

/* ---------- 7. Navigazione periodo, export, reset ---------- */
$('tabs').addEventListener('click', (e) => {
  if (!e.target.dataset.period) return;
  view.period = e.target.dataset.period;
  view.anchor = new Date();
  render();
});
$('prev').addEventListener('click', () => { shiftAnchor(-1); render(); });
$('next').addEventListener('click', () => { shiftAnchor(1); render(); });

$('exportCsv').addEventListener('click', () => {
  const rows = [['data', 'tipo', 'categoria', 'importo', 'nota']]
    .concat(state.tx.map((t) => [t.date, t.type, t.cat, t.amount, `"${t.note.replace(/"/g, '""')}"`]));
  const blob = new Blob([rows.map((r) => r.join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'movimenti.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('resetAll').addEventListener('click', () => {
  if (confirm('Cancellare TUTTI i movimenti e gli obiettivi? L\'operazione non si può annullare.')) {
    state = { tx: [], goals: [] };
    save(); render();
  }
});

/* ---------- 7b. Diario dei contanti ---------- */
const CASH_LABELS = { expense: 'Speso', income: 'Ricevuto', saving: 'Messo da parte', withdraw: 'Prelievo' };

function fillCashCats() {
  const t = $('cashType').value;
  const cats = t === 'withdraw' ? ['Prelievo'] : CATEGORIES[t];
  $('cashCat').innerHTML = cats.map((c) => `<option>${c}</option>`).join('');
}
$('cashType').addEventListener('change', fillCashCats);

$('cashForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = parseFloat($('cashAmount').value);
  if (!(amount > 0)) return;
  state.tx.push({
    id: uid(),
    type: $('cashType').value,
    amount: Math.round(amount * 100) / 100,
    cat: $('cashCat').value,
    date: $('cashDate').value,
    note: $('cashNote').value.trim(),
    method: 'cash'
  });
  save();
  $('cashAmount').value = ''; $('cashNote').value = '';
  render();
});

// Il saldo contanti = entrate e prelievi − spese e risparmi pagati in contanti.
// I prelievi NON contano come spesa: sono solo soldi che passano dalla carta al portafoglio.
function renderCash() {
  const cash = state.tx.filter((t) => t.method === 'cash');
  const balance = cash.reduce((a, t) => a + ((t.type === 'income' || t.type === 'withdraw') ? t.amount : -t.amount), 0);
  $('cashBalance').textContent = eur.format(balance);

  const sorted = [...cash].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  if (!sorted.length) {
    $('cashList').innerHTML = '<div class="empty">Il diario è ancora vuoto.</div>';
    return;
  }
  let html = '', lastDate = '';
  sorted.forEach((t) => {
    if (t.date !== lastDate) {
      lastDate = t.date;
      html += `<div class="day-head">${fromISO(t.date).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</div>`;
    }
    const plus = t.type === 'income' || t.type === 'withdraw';
    html += `
      <div class="tx">
        <div class="info">
          <div class="title">${esc(t.note || t.cat)}</div>
          <div class="meta">${CASH_LABELS[t.type] || ''} · ${esc(t.cat)}</div>
        </div>
        <div style="display:flex;align-items:center">
          <span class="amount ${plus ? 'income' : ''}">${plus ? '+' : '−'}${eur.format(t.amount)}</span>
          <button class="del" data-id="${t.id}" aria-label="Elimina">✕</button>
        </div>
      </div>`;
  });
  $('cashList').innerHTML = html;
}

$('cashList').addEventListener('click', (e) => {
  const id = e.target.dataset.id;
  if (!id) return;
  state.tx = state.tx.filter((t) => t.id !== id);
  save(); render();
});

/* ---------- 7c. Carta di credito: link salvato + import CSV ---------- */
const CARD_LINK_KEY = 'finanze-cardlink';

function showCardLink() {
  let url = '';
  try { url = localStorage.getItem(CARD_LINK_KEY) || ''; } catch (e) {}
  $('cardLink').value = url;
  $('openCard').hidden = !url;
  if (url) $('openCard').href = url;
}

$('saveCardLink').addEventListener('click', () => {
  const v = $('cardLink').value.trim();
  try {
    if (v) {
      // Accetta solo indirizzi https, per evitare link pericolosi
      if (new URL(v).protocol !== 'https:') throw new Error('protocollo');
      localStorage.setItem(CARD_LINK_KEY, v);
    } else {
      localStorage.removeItem(CARD_LINK_KEY);
    }
  } catch (e) {
    alert('Inserisci un indirizzo valido che inizi con https://');
    return;
  }
  showCardLink();
});

// Divide una riga CSV rispettando le virgolette
function splitLine(line, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === d && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// Accetta "1.234,56", "-12,5", "12.50 €"
function parseAmount(s) {
  s = String(s || '').replace(/[€\s]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  return parseFloat(s);
}

// Accetta "25/12/2026", "25-12-26" oppure "2026-12-25"
function parseBankDate(s) {
  s = s.replace(/"/g, '').trim();
  let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
}

// Cerca da sola la riga di intestazione e le colonne data / importo / descrizione
function parseBankCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const delim = lines.slice(0, 8).join('\n').includes(';') ? ';' : ',';
  let cols = null;
  const rows = [];
  for (const line of lines) {
    const cells = splitLine(line, delim);
    if (!cols) {
      const h = cells.map((c) => c.toLowerCase());
      const date = h.findIndex((x) => /^data|date/.test(x));
      const amount = h.findIndex((x) => /importo|amount|valore/.test(x));
      const out = h.findIndex((x) => /uscite|dare|debit/.test(x));
      const inn = h.findIndex((x) => /entrate|avere|credit/.test(x));
      if (date >= 0 && (amount >= 0 || out >= 0 || inn >= 0)) {
        cols = { date, amount, out, inn, desc: h.findIndex((x) => /descr|causale|dettagli|memo|payee|nota/.test(x)) };
      }
      continue;
    }
    const date = parseBankDate(cells[cols.date] || '');
    const amt = cols.amount >= 0
      ? parseAmount(cells[cols.amount])
      : (parseAmount(cells[cols.inn]) || 0) - Math.abs(parseAmount(cells[cols.out]) || 0);
    if (!date || !isFinite(amt) || amt === 0) continue;
    rows.push({ date, amt, note: (cells[cols.desc] || '').slice(0, 60) });
  }
  return rows;
}

$('csvFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rows = parseBankCsv(String(reader.result));
    const key = (t) => `${t.date}|${t.amount}|${t.note}`;
    const seen = new Set(state.tx.map(key));
    const fresh = rows.map((r) => ({
      id: uid(), type: r.amt < 0 ? 'expense' : 'income',
      amount: Math.round(Math.abs(r.amt) * 100) / 100,
      cat: 'Altro', date: r.date, note: r.note, method: 'card'
    })).filter((t) => !seen.has(key(t)));

    if (!rows.length) alert('Non ho trovato movimenti in questo file. Servono almeno le colonne data e importo.');
    else if (!fresh.length) alert('Tutti i movimenti di questo file erano già presenti.');
    else if (confirm(`Importare ${fresh.length} movimenti nuovi?`)) { state.tx.push(...fresh); save(); render(); }
    e.target.value = '';
  };
  reader.readAsText(file);
});

/* ---------- 8. Avvio ---------- */
$('date').value = toISO(new Date());
$('cashDate').value = toISO(new Date());
fillCategories();
fillCashCats();
showCardLink();
render();
