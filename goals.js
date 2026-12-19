// goals.js: savings goals and recurring bills
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBah1BRqBSiFps1qTI6aiSifflnvfN7UMc',
  authDomain: 'my-finance-a73ea.firebaseapp.com',
  projectId: 'my-finance-a73ea',
  storageBucket: 'my-finance-a73ea.firebasestorage.app',
  messagingSenderId: '2538412107',
  appId: '1:2538412107:web:061f0d8817888cb191d5ce'
};
const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
const fs = getFirestore(fbApp);

const CATS = ['Food', 'Transport', 'Rent', 'Shopping', 'Bills', 'Education', 'Health', 'Entertainment', 'Other'];
const $ = id => document.getElementById(id);
const money = n => '\u20b9' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const ym = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const newId = () => Date.now() + Math.floor(Math.random() * 1000);

let extras = { goals: [], bills: [] };
let ref = null, loaded = false;

let saveQueue = Promise.resolve();

function saveExtras() {
  if (!ref || !loaded) return;
  const target = ref;
  const snapshot = JSON.parse(JSON.stringify(extras));
  saveQueue = saveQueue.catch(() => {}).then(() =>
    setDoc(target, snapshot)
  ).catch(() => {
    alert('Could not save. Check your internet connection.');
  });
}

// ---------- Page parts ----------
const css = document.createElement('style');
css.textContent = `
  .goal { margin-bottom: 20px; }
  .goal .top { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .goal .meta { color: var(--muted); font-size: 13px; margin: 6px 0 0; }
  .goal .add { display: flex; gap: 8px; margin-top: 10px; }
  .goal .add input { flex: 1; min-width: 0; }
  .bill { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid var(--border); }
  .bill small { color: var(--muted); }
  .chip { font-size: 11px; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--border); color: var(--gold); }
  .chip.done { color: var(--green); }
`;
document.head.appendChild(css);

const sec = document.createElement('section');
sec.id = 'goals';
sec.className = 'tab';
sec.innerHTML = `
  <div class='two'>
    <div>
      <div class='card' style='margin-bottom:14px'>
        <h2>New savings goal</h2>
        <form id='goalForm'>
          <input type='text' id='gName' placeholder='Goal (e.g. New laptop)' required>
          <input type='number' id='gTarget' placeholder='Target amount' min='1' step='any' required>
          <input type='number' id='gSaved' placeholder='Saved so far (optional)' min='0' step='any'>
          <input type='date' id='gDate'>
          <button class='primary' type='submit'>Add goal</button>
        </form>
      </div>
      <div class='card'><h2>Savings goals</h2><div id='goalList'></div></div>
    </div>
    <div>
      <div class='card' style='margin-bottom:14px'>
        <h2>New recurring bill</h2>
        <form id='billForm'>
          <input type='text' id='bName' placeholder='Bill (e.g. Rent)' required>
          <input type='number' id='bAmount' placeholder='Amount' min='1' step='any' required>
          <input type='number' id='bDay' placeholder='Day of month (1-28)' min='1' max='28' required>
          <select id='bCategory'>${CATS.map(c => `<option>${c}</option>`).join('')}</select>
          <button class='primary' type='submit'>Add bill</button>
        </form>
      </div>
      <div class='card'>
        <h2>Recurring bills</h2>
        <p style='color:var(--muted);margin:0 0 6px'>Total each month: <strong id='billTotal' style='color:var(--text)'>0</strong></p>
        <div id='billList'></div>
      </div>
    </div>
  </div>`;
document.querySelector('main').appendChild(sec);

$('nav').insertAdjacentHTML('beforeend', `<button data-tab='goals'>Goals</button>`);
const bottom = $('bottomNav');
if (bottom) bottom.insertAdjacentHTML('beforeend', `<button data-go='goals'><span>\u25d4</span>Goals</button>`);

// ---------- Drawing ----------
function renderGoals() {
  $('goalList').innerHTML = extras.goals.length ? extras.goals.map(g => {
    const pct = Math.min(100, g.saved / g.target * 100);
    const left = Math.max(0, g.target - g.saved);
    let note = left === 0 ? 'Goal reached' : money(left) + ' to go';
    if (g.date && left > 0) {
      const end = new Date(g.date);
      if (end < new Date()) note += ' - deadline passed';
      else {
        const months = Math.max(1, Math.ceil((end - new Date()) / (30.44 * 86400000)));
        note += ' - about ' + money(left / months) + ' a month until ' + g.date;
      }
    }
    return `<div class='goal'>` +
      `<div class='top'><strong>${esc(g.name)}</strong><span>${money(g.saved)} of ${money(g.target)}</span></div>` +
      `<div class='bar'><div style='width:${pct}%'></div></div>` +
      `<div class='meta'>${Math.round(pct)}% - ${note}</div>` +
      `<div class='add'><input type='number' min='0' step='any' placeholder='Add money' data-gadd='${g.id}'>` +
      `<button class='ghost' data-gbtn='${g.id}'>Add</button><button class='x' data-gdel='${g.id}'>&times;</button></div></div>`;
  }).join('') : `<p style='color:var(--muted)'>No goals yet. Add your first one.</p>`;
}

function renderBills() {
  const month = ym(new Date());
  $('billTotal').textContent = money(extras.bills.reduce((s, b) => s + b.amount, 0));
  $('billList').innerHTML = extras.bills.length ? extras.bills.map(b =>
    `<div class='bill'><div><strong>${esc(b.name)}</strong><br><small>${esc(b.category)} - day ${b.day} each month</small></div>` +
    `<div style='text-align:right'>${money(b.amount)}<br>` +
    `<span class='chip ${b.last === month ? 'done' : ''}'>${b.last === month ? 'Done this month' : 'Coming up'}</span> ` +
    `<button class='x' data-billdel='${b.id}'>&times;</button></div></div>`
  ).join('') : `<p style='color:var(--muted)'>No recurring bills yet.</p>`;
}

function render() { renderGoals(); renderBills(); }
$('nav').addEventListener('click', () => setTimeout(render, 0));

// ---------- Actions ----------
$('goalForm').addEventListener('submit', e => {
  e.preventDefault();
  extras.goals.push({
    id: newId(), name: $('gName').value, target: parseFloat($('gTarget').value),
    saved: parseFloat($('gSaved').value) || 0, date: $('gDate').value
  });
  saveExtras();
  e.target.reset();
  render();
});

$('goalList').addEventListener('click', e => {
  const add = e.target.dataset.gbtn, del = e.target.dataset.gdel;
  if (add) {
    const input = document.querySelector(`[data-gadd='${add}']`);
    const amount = parseFloat(input.value);
    const goal = extras.goals.find(g => String(g.id) === add);
    if (goal && amount > 0) { goal.saved += amount; saveExtras(); render(); }
  }
  if (del && confirm('Delete this goal?')) {
    extras.goals = extras.goals.filter(g => String(g.id) !== del);
    saveExtras(); render();
  }
});

$('billForm').addEventListener('submit', e => {
  e.preventDefault();
  const now = new Date();
  const day = parseInt($('bDay').value, 10);
  extras.bills.push({
    id: newId(), name: $('bName').value, amount: parseFloat($('bAmount').value), day,
    category: $('bCategory').value,
    last: now.getDate() >= day ? ym(now) : ''   // a bill whose day has passed starts next month
  });
  saveExtras();
  e.target.reset();
  render();
});

$('billList').addEventListener('click', e => {
  const del = e.target.dataset.billdel;
  if (del && confirm('Delete this recurring bill?')) {
    extras.bills = extras.bills.filter(b => String(b.id) !== del);
    saveExtras(); render();
  }
});

// Adds this month's bills to the transactions once their day has come
function applyBills() {
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    if (window.fdp && window.fdp.ready()) {
      clearInterval(timer);
      const now = new Date(), month = ym(now);
      let changed = false;
      extras.bills.forEach(b => {
        if (b.last !== month && now.getDate() >= b.day) {
          const date = month + '-' + String(b.day).padStart(2, '0');
          if (window.fdp.addTx({ date, desc: b.name + ' (recurring)', amount: b.amount, type: 'expense', category: b.category })) {
            b.last = month;
            changed = true;
          }
        }
      });
      if (changed) { saveExtras(); render(); }
    } else if (tries > 40) {
      clearInterval(timer);
    }
  }, 500);
}

onAuthStateChanged(auth, async user => {
  loaded = false;
  if (!user) {
    ref = null;
    extras = { goals: [], bills: [] };
    render();
    return;
  }
  ref = doc(fs, 'extras', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      extras = { goals: d.goals || [], bills: d.bills || [] };
    }
    loaded = true;
    render();
    applyBills();
  } catch (e) {
    alert('Could not load goals and bills. Check that the Firebase rules from Step 1 are published.');
  }
});

render();
