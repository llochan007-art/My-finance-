// upgrade.js: bottom menu for phones, nicer charts, counting numbers

// 1. Bottom menu on phones
const tabs = [
  ['overview', '\u25a6', 'Overview'],
  ['transactions', '\u21c5', 'Activity'],
  ['budgets', '\u25ce', 'Budgets'],
  ['investments', '\u2197', 'Invest']
];
const bar = document.createElement('div');
bar.id = 'bottomNav';
bar.innerHTML = tabs.map(t => `<button data-go='${t[0]}'><span>${t[1]}</span>${t[2]}</button>`).join('');
document.body.appendChild(bar);

function syncBar() {
  const active = document.querySelector('.tab.show');
  bar.querySelectorAll('button').forEach(b => b.classList.toggle('active', !!active && b.dataset.go === active.id));
}
bar.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const top = document.querySelector(`#nav button[data-tab='${b.dataset.go}']`);
  if (top) top.click();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
new MutationObserver(syncBar).observe(document.querySelector('main'), { attributes: true, subtree: true, attributeFilter: ['class'] });
syncBar();

// 2. Nicer charts
try {
  if (typeof Chart !== 'undefined') {
    Chart.defaults.font.family = 'system-ui, -apple-system, sans-serif';
    Chart.defaults.animation.duration = 900;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(11,16,32,.95)';
    Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,.15)';
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.callbacks.label = c => {
      const v = typeof c.parsed === 'number' ? c.parsed : c.parsed.y;
      const name = c.dataset.label || c.label;
      return ' ' + name + ': \u20b9' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    };
    Chart.overrides.doughnut.cutout = '68%';
    Chart.defaults.datasets.doughnut.spacing = 2;
    Chart.defaults.datasets.doughnut.borderRadius = 6;

    // Shows the total in the middle of every doughnut chart
    Chart.register({
      id: 'centerText',
      afterDraw(chart) {
        if (chart.config.type !== 'doughnut') return;
        const total = chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
        if (!total) return;
        const a = chart.chartArea;
        const x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
        const ctx = chart.ctx;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#8b95b0';
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText('Total', x, y - 12);
        ctx.fillStyle = '#e8ecf5';
        ctx.font = '600 18px system-ui, sans-serif';
        ctx.fillText('\u20b9' + total.toLocaleString('en-IN', { maximumFractionDigits: 0 }), x, y + 9);
        ctx.restore();
      }
    });
  }
} catch (e) {}

// 3. Numbers count up when they change
['netWorth', 'income', 'expense', 'invValue', 'invPL'].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  let last = 0, busy = false;
  new MutationObserver(() => {
    if (busy) return;
    const txt = el.textContent;
    if (txt.includes('-')) { last = 0; return; }
    const target = parseFloat(txt.replace(/[^0-9.]/g, '')) || 0;
    const prefix = txt.trim().startsWith('+') ? '+' : '';
    const from = last;
    last = target;
    if (from === target) return;
    busy = true;
    const start = performance.now();
    const step = now => {
      const t = Math.min(1, (now - start) / 700);
      const v = from + (target - from) * (1 - Math.pow(1 - t, 3));
      if (t < 1) {
        el.textContent = prefix + '\u20b9' + Math.round(v).toLocaleString('en-IN');
        requestAnimationFrame(step);
      } else {
        el.textContent = txt;
        busy = false;
      }
    };
    requestAnimationFrame(step);
  }).observe(el, { childList: true, characterData: true, subtree: true });
});
