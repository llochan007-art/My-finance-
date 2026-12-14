// ai.js: assistant tab powered by the Gemini API
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const store = {
  get: (k, d = '') => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
};
const DEFAULT_MODEL = 'gemini-3.8-flash';
const BACKUP_MODEL = 'gemini-3.5-flash-lite';
let history = [];
let busy = false;

// ---------- Page parts ----------
const css = document.createElement('style');
css.textContent = `
  .chat { display: flex; flex-direction: column; gap: 10px; max-height: 55vh; overflow-y: auto; margin-bottom: 12px; }
  .msg { padding: 10px 14px; border-radius: 14px; max-width: 88%; line-height: 1.5; font-size: 14px; }
  .msg.me { align-self: flex-end; background: linear-gradient(135deg, var(--blue), #8a5bff); color: #fff; }
  .msg.ai { align-self: flex-start; background: rgba(255,255,255,.08); border: 1px solid var(--border); }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
  .chips button { font-size: 13px; padding: 7px 12px; border-radius: 99px; background: var(--glass); border: 1px solid var(--border); color: var(--text); cursor: pointer; }
  .askrow { display: flex; gap: 8px; }
  .askrow input { flex: 1; min-width: 0; }
  .note { color: var(--muted); font-size: 12px; margin: 10px 0 0; line-height: 1.5; }
`;
document.head.appendChild(css);

const sec = document.createElement('section');
sec.id = 'assistant';
sec.className = 'tab';
sec.innerHTML = `
  <div class='card' style='margin-bottom:14px'>
    <h2>Ask about your money</h2>
    <div class='chips' id='chips'>
      <button>Where did I overspend this month?</button>
      <button>Summarize my last 3 months</button>
      <button>How can I save more?</button>
      <button>How are my investments doing?</button>
    </div>
    <div class='chat' id='chat'></div>
    <div class='askrow'>
      <input type='text' id='askBox' placeholder='Ask a question...'>
      <button class='primary' id='askBtn' style='padding:0 18px'>Send</button>
    </div>
    <p class='note'>AI answers can be wrong, and this is not professional financial advice.</p>
  </div>
  <div class='card'>
    <h2>Settings</h2>
    <form id='aiForm'>
      <input type='password' id='aiKey' placeholder='Gemini API key' autocomplete='off'>
      <input type='text' id='aiModel' placeholder='Model name'>
      <label style='display:flex;gap:8px;align-items:center;grid-column:1/-1;font-size:14px'>
        <input type='checkbox' id='aiNotes' style='width:auto;min-height:0'> Also share transaction descriptions (more detail, less private)
      </label>
      <button class='primary' type='submit'>Save settings</button>
    </form>
    <p class='note'>Your key is saved only in this browser. When you ask a question, a summary of your finances is sent to Google. On the free tier, Google may use prompts to improve its products, so check their terms and keep the descriptions box off if you are unsure.</p>
  </div>`;
document.querySelector('main').appendChild(sec);

$('nav').insertAdjacentHTML('beforeend', `<button data-tab='assistant'>Assistant</button>`);
const bottom = $('bottomNav');
if (bottom) bottom.insertAdjacentHTML('beforeend', `<button data-go='assistant'><span>\u2726</span>Ask</button>`);

$('aiKey').value = store.get('fdp-gemini-key');
$('aiModel').value = store.get('fdp-gemini-model', DEFAULT_MODEL);
$('aiNotes').checked = store.get('fdp-gemini-notes') === '1';

$('aiForm').addEventListener('submit', e => {
  e.preventDefault();
  store.set('fdp-gemini-key', $('aiKey').value.trim());
  store.set('fdp-gemini-model', $('aiModel').value.trim() || DEFAULT_MODEL);
  store.set('fdp-gemini-notes', $('aiNotes').checked ? '1' : '0');
  addMsg('ai', 'Settings saved. Ask me anything about your money.');
});

// ---------- Chat ----------
function fmt(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^[*-] /gm, '\u2022 ').replace(/\n/g, '<br>');
}
function addMsg(who, text) {
  const div = document.createElement('div');
  div.className = 'msg ' + who;
  div.innerHTML = who === 'ai' ? fmt(text) : esc(text);
  $('chat').appendChild(div);
  $('chat').scrollTop = $('chat').scrollHeight;
  return div;
}
addMsg('ai', 'Hi! Add your Gemini key in Settings below, then ask me about your spending, budgets or investments.');

// A short summary of your data, sent with each question
function buildSummary(includeNotes) {
  const d = window.fdp.data();
  const now = new Date();
  const ymOf = dt => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  const months = [];
  for (let i = 2; i >= 0; i--) months.push(ymOf(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const perMonth = {};
  months.forEach(m => {
    const list = d.tx.filter(t => t.date.startsWith(m));
    const byCat = {};
    list.filter(t => t.type === 'expense').forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
    perMonth[m] = {
      income: list.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      expenses: list.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      expensesByCategory: byCat
    };
  });
  const holdings = d.inv.map(i => ({
    name: i.name, type: i.type, quantity: i.qty, buyPrice: i.buy, currentPrice: i.now,
    profitLoss: Math.round((i.now - i.buy) * i.qty)
  }));
  const recent = d.tx.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25)
    .map(t => Object.assign({ date: t.date, type: t.type, category: t.category, amount: t.amount }, includeNotes ? { note: t.desc } : {}));
  return JSON.stringify({
    today: ymOf(now) + '-' + String(now.getDate()).padStart(2, '0'),
    currency: 'INR (Indian rupees)',
    currentMonth: ymOf(now),
    months: perMonth,
    monthlyBudgets: d.budgets,
    investments: holdings,
    recentTransactions: recent
  });
}

async function askGemini(question) {
  const key = store.get('fdp-gemini-key');
  if (!key) throw new Error('Add your Gemini API key in Settings below first.');
  if (!window.fdp || !window.fdp.ready()) throw new Error('Your data is still loading. Try again in a moment.');

  const system = 'You are a friendly personal finance assistant inside a budgeting website. ' +
    'Use only the JSON data below. If the data does not answer the question, say so. ' +
    'Amounts are in Indian rupees. Keep answers short, specific and in simple language, with numbers from the data. ' +
    'You are not a licensed financial advisor, so keep investment comments general.\n\nDATA:\n' +
    buildSummary(store.get('fdp-gemini-notes') === '1');

  history.push({ role: 'user', parts: [{ text: question }] });
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: history.slice(-8) };

  const first = store.get('fdp-gemini-model', DEFAULT_MODEL);
  const models = [first, BACKUP_MODEL].filter((m, i, a) => m && a.indexOf(m) === i);
  let lastError = '';
  for (const m of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || []).map(p => p.text || '').join('');
      const answer = text || 'I could not write an answer. Try asking in a different way.';
      history.push({ role: 'model', parts: [{ text: answer }] });
      return answer;
    }
    lastError = (data.error && data.error.message) || ('Error ' + res.status);
    if (res.status === 429) { history.pop(); throw new Error('You have used the free limit for now. Wait a minute, or try again tomorrow.'); }
    if (res.status === 401 || (res.status === 400 && /api key/i.test(lastError))) { history.pop(); throw new Error('Google did not accept your API key. Check it in Settings.'); }
  }
  history.pop();
  throw new Error('Could not reach the model. ' + lastError + ' You can type a different model name in Settings.');
}

async function send(text) {
  const q = (text || '').trim();
  if (!q || busy) return;
  busy = true;
  $('askBtn').disabled = true;
  addMsg('me', q);
  $('askBox').value = '';
  const wait = addMsg('ai', 'Thinking...');
  try {
    wait.innerHTML = fmt(await askGemini(q));
  } catch (err) {
    wait.innerHTML = esc(err.message);
  }
  busy = false;
  $('askBtn').disabled = false;
  $('chat').scrollTop = $('chat').scrollHeight;
}

$('askBtn').addEventListener('click', () => send($('askBox').value));
$('askBox').addEventListener('keydown', e => { if (e.key === 'Enter') send($('askBox').value); });
$('chips').addEventListener('click', e => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); });
