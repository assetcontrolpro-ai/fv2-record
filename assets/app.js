/* FV2 public record · renders the published data files. No data is computed here that is not in data/*.csv or data/stats.json,
   except display rebasing (the "since the freeze" chart) and table formatting. */
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const pct = (x, d = 1, sign = true) => { if (x == null || isNaN(x)) return '–'; const v = +(x * 100).toFixed(d); return (sign && v > 0 ? '+' : '') + (v === 0 ? 0 : v).toFixed(d) + '%'; };
const num = (x, d = 2) => x == null || isNaN(x) ? '–' : x.toFixed(d);
const fdate = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '–';
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); e.innerHTML = html; return e; };
const $ = id => document.getElementById(id);

async function csv(path) {
  const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) return [];
  const lines = (await r.text()).trim().split(/\r?\n/); const head = splitLine(lines.shift());
  return lines.map(l => { const v = splitLine(l); const o = {}; head.forEach((h, i) => { const x = v[i]; o[h] = x === '' || x === undefined ? null : (isNaN(+x) ? x : +x); }); return o; });
}
function splitLine(l) { const out = []; let cur = '', q = false; for (const c of l) { if (c === '"') q = !q; else if (c === ',' && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
async function json(path) { const r = await fetch(path, { cache: 'no-cache' }); return r.ok ? r.json() : null; }

function card(k, v, s = '') { return `<div class="card"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`; }

function baseOpts(yTitle, log = false) {
  const grid = css('--line'), tick = css('--muted');
  return {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'top', align: 'start', labels: { color: tick, boxWidth: 12, boxHeight: 2 } },
               tooltip: { callbacks: {} } },
    scales: { x: { type: 'category', ticks: { color: tick, maxTicksLimit: 8, maxRotation: 0, callback: function (v) { const l = this.getLabelForValue(v); return l ? l.slice(0, 7) : l; } }, grid: { display: false } },
              y: { type: log ? 'logarithmic' : 'linear', title: { display: !!yTitle, text: yTitle, color: tick }, ticks: { color: tick }, grid: { color: grid } } }
  };
}

const freezeLine = (label) => ({
  id: 'freeze', afterDatasetsDraw(chart) {
    const i = chart.data.labels.indexOf(label); if (i < 0) return;
    const x = chart.scales.x.getPixelForValue(i), { top, bottom } = chart.chartArea, c = chart.ctx;
    c.save(); c.strokeStyle = css('--muted'); c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
    c.setLineDash([]); c.fillStyle = css('--muted'); c.font = '12px sans-serif'; c.textAlign = 'right'; c.fillText('rules frozen 13/11/2026', x - 6, top + 12); c.restore();
  }
});

async function pageOverview() {
  const [st, nav, ex, mon, jr] = await Promise.all([json('data/stats.json'), csv('data/nav.csv'), csv('data/exposure.csv'), csv('data/monthly.csv'), csv('data/journal.csv')]);
  if (!st) { $('status').textContent = 'Data not available.'; return; }
  const w = st.windows, b = w.backtest, sf = w.since_freeze, lv = w.live;
  const lastRun = jr.length ? jr[jr.length - 1] : null;
  $('status').innerHTML = `<span>Data as of ${fdate(st.as_of)}</span><span>Rules frozen ${fdate(st.freeze)}</span><span>First live session ${fdate(st.first_live_session)}</span>` +
    (lastRun ? `<span>Last run: ${lastRun.status.toLowerCase()}, published ${lastRun.published_utc} UTC</span>` : '');
  $('live').innerHTML = card('Since the freeze', pct(sf && sf.cumulative, 2), `${sf ? sf.sessions : 0} sessions · €STR ${pct(sf && sf.cash_cumulative, 2)}`) +
    card('Since the first live session', lv ? pct(lv.cumulative, 2) : '–', lv ? `${lv.sessions} sessions from ${fdate(st.first_live_session)}` : 'no live session yet') +
    card('Drawdown since the freeze', pct(sf && sf.max_drawdown, 2, false), `current ${pct(sf && sf.current_drawdown, 2, false)}`) +
    card('Equities / JAAA / cash', st.exposure_latest ? `${Math.round(st.exposure_latest.equities * 100)} / ${Math.round(st.exposure_latest.jaaa * 100)} / ${Math.round(st.exposure_latest.cash * 100)}` : '–', `% of NAV on ${fdate(st.exposure_latest && st.exposure_latest.date)}`);
  $('bt').innerHTML = card('Annualised return', pct(b.annualised, 1), `${fdate(b.start)} to ${fdate(b.end)}`) + card('Volatility', pct(b.volatility, 1, false), 'monthly returns') +
    card('Sharpe over €STR', num(b.sharpe), 'monthly') + card('Maximum drawdown', pct(b.max_drawdown, 2, false), '') + card('Positive months', Math.round(b.positive_months * 100) + '%', `worst month ${pct(b.worst_month, 2)}`);
  // NAV chart
  const labels = nav.map(r => r.date), cols = Object.keys(nav[0]).filter(k => !['date', 'phase', 'fv2_calm_short_variant'].includes(k));
  const color = { fv2: css('--accent'), estr: css('--grey2') }, names = { fv2: 'FV2', estr: '€STR' };
  const ds = cols.map(k => ({ label: names[k] || k, data: nav.map(r => r[k]), borderColor: color[k] || css('--grey'), borderWidth: k === 'fv2' ? 2 : 1.2,
    borderDash: k === 'estr' ? [4, 3] : [], pointRadius: 0, spanGaps: false, order: k === 'fv2' ? 0 : 1 }));
  const o1 = baseOpts('Index, 100 = 29/11/2019 (log scale)', true);
  o1.plugins.tooltip.callbacks.label = c => `${c.dataset.label}: ${c.parsed.y == null ? '–' : c.parsed.y.toFixed(1)}`;
  new Chart($('navChart'), { type: 'line', data: { labels, datasets: ds }, options: o1, plugins: [freezeLine(st.freeze)] });
  // since the freeze
  const i0 = labels.indexOf(st.freeze);
  if (i0 >= 0) {
    const sub = nav.slice(i0), f0 = sub[0].fv2, e0 = sub[0].estr;
    const o2 = baseOpts('Index, 100 = 13/11/2026');
    o2.scales.x.ticks.callback = function (v) { const l = this.getLabelForValue(v); return l ? l.slice(8, 10) + '/' + l.slice(5, 7) : l; };
    o2.plugins.tooltip.callbacks.afterLabel = c => c.datasetIndex === 0 ? (sub[c.dataIndex].phase === 'LIVE' ? 'published before the next session' : sub[c.dataIndex].phase === 'RECONSTRUCTED' ? 'booked after the session' : '') : '';
    new Chart($('liveChart'), { type: 'line', data: { labels: sub.map(r => r.date), datasets: [
      { label: 'FV2 (filled dot = published live)', data: sub.map(r => r.fv2 / f0 * 100), borderColor: css('--accent'), borderWidth: 2,
        pointRadius: 3.5, pointBackgroundColor: sub.map(r => r.phase === 'LIVE' ? css('--accent') : css('--bg')), pointBorderColor: css('--accent') },
      { label: '€STR', data: sub.map(r => r.estr / e0 * 100), borderColor: css('--grey2'), borderDash: [4, 3], borderWidth: 1.2, pointRadius: 0 }] }, options: o2 });
  }
  // exposure
  if (ex.length) {
    const o3 = baseOpts('% of NAV'); o3.scales.y.stacked = true; o3.scales.y.max = 100; o3.scales.y.min = 0;
    o3.plugins.tooltip.callbacks.label = c => `${c.dataset.label}: ${c.parsed.y.toFixed(0)}%`;
    const mk = (k, lab, col) => ({ label: lab, data: ex.map(r => r[k] * 100), backgroundColor: col, borderColor: col, borderWidth: 0, pointRadius: 0, fill: true });
    new Chart($('expChart'), { type: 'line', data: { labels: ex.map(r => r.date), datasets: [mk('equities', 'Equities, gold and sector ETFs', css('--accent')), mk('jaaa', 'JAAA (USD AAA CLOs)', css('--aqua')), mk('cash', 'Cash at €STR', css('--grey2'))] }, options: o3 });
    $('expNote').textContent = `Average over the record: ${pct(st.exposure_average.equities, 0, false)} invested, ${pct(st.exposure_average.jaaa, 0, false)} JAAA, ${pct(st.exposure_average.cash, 0, false)} cash.`;
  }
  // allocation (published one month after the session)
  const al = await json('data/allocation.json');
  if (al) renderAllocation(al); else { $('snap').style.display = 'none'; $('allocChart').parentElement.style.display = 'none'; }
  // behaviour
  const beh = st.behaviour || {};
  const rows = Object.keys(beh).filter(k => beh[k]).map(k => { const y = beh[k]; return `<tr><td class="l">${k}</td><td>${num(y.beta)}</td><td>${num(y.correlation)}</td><td>${num(y.information_ratio)}</td><td>${pct(y.up_capture, 0, false)}</td><td>${pct(y.down_capture, 0, false)}</td><td>${pct(y.fv2_avg_in_down_months, 2)}</td><td>${pct(y.fv2_positive_in_down_months, 0, false)}</td><td>${y.months}</td><td class="l">${y.start} to ${y.end}</td></tr>`; });
  $('behTable').innerHTML = `<tr><th class="l">Index, in EUR</th><th>FV2 beta</th><th>Correlation</th><th>Information ratio</th><th>Up capture</th><th>Down capture</th><th>FV2 in index down months</th><th>FV2 positive in those months</th><th>Months</th><th class="l">Window</th></tr>` + rows.join('');
  const sp = beh['S&P 500'];
  if (sp) $('behNote').textContent = `In the ${sp.down_months} months when the S&P 500 fell in EUR, FV2 averaged ${pct(sp.fv2_avg_in_down_months, 2)} and was positive in ${pct(sp.fv2_positive_in_down_months, 0, false)} of them. Monthly returns, dividends reinvested, over each index's own window.`;
  // annual
  const bk = [];
  $('annTable').innerHTML = `<tr><th class="l">Year</th><th>FV2</th><th>Volatility</th><th>Sharpe</th><th>Max drawdown</th>${bk.map(k => `<th>${k}</th>`).join('')}<th class="l">Record</th></tr>` +
    st.annual.map(r => `<tr><td class="l">${r.year}${r.year === +st.as_of.slice(0, 4) ? ' to ' + fdate(r.end).slice(0, 5) : ''}</td><td class="${r.fv2 < 0 ? 'neg' : ''}"><b>${pct(r.fv2)}</b></td><td>${pct(r.volatility, 1, false)}</td><td>${num(r.sharpe_daily)}</td><td>${pct(r.max_drawdown, 1, false)}</td>${bk.map(k => `<td class="${r[k] < 0 ? 'neg' : ''}">${pct(r[k])}</td>`).join('')}<td class="l">${r.phases.map(p => `<span class="tag ${p === 'LIVE' ? 'live' : ''}">${p.toLowerCase()}</span>`).join(' ')}</td></tr>`).join('');
  // monthly grid
  const by = {}; mon.forEach(r => { const [y, m] = r.month.split('-'); (by[y] = by[y] || {})[+m] = r; });
  const mn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  $('monTable').innerHTML = `<tr><th class="l">Year</th>${mn.map(m => `<th>${m}</th>`).join('')}</tr>` + Object.keys(by).sort().map(y => `<tr><td class="l">${y}</td>${mn.map((_, i) => { const r = by[y][i + 1]; return r ? `<td class="${r.return < 0 ? 'neg' : ''}" title="${r.phase.toLowerCase()}">${(r.return * 100).toFixed(1)}${r.phase === 'LIVE' ? '*' : ''}</td>` : '<td></td>'; }).join('')}</tr>`).join('');
}

const valueLabels = (fmt) => ({
  id: 'valueLabels', afterDatasetsDraw(chart) {
    const c = chart.ctx; c.save(); c.font = '12px sans-serif'; c.fillStyle = css('--text'); c.textBaseline = 'middle';
    chart.data.datasets.forEach((d, di) => chart.getDatasetMeta(di).data.forEach((bar, i) => {
      const v = d.data[i]; if (v == null) return;
      const neg = v < 0; c.textAlign = neg ? 'right' : 'left'; c.fillText(fmt(v), bar.x + (neg ? -6 : 6), bar.y);
    })); c.restore();
  }
});

function hbar(canvas, labels, values, colors, fmt) {
  const tick = css('--muted'), grid = css('--line');
  const raw = Math.max(...values.map(v => Math.abs(v)), 0.01) * 1.2, e = Math.pow(10, Math.floor(Math.log10(raw)));
  const lim = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * e).find(m => m >= raw), hasNeg = values.some(v => v < 0);
  new Chart(canvas, { type: 'bar', data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 4, borderSkipped: false, barPercentage: 0.72, categoryPercentage: 0.9 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => fmt(c.parsed.x) } } },
      layout: { padding: { right: 8 } },
      scales: { x: { min: hasNeg ? -lim : 0, max: lim, ticks: { color: tick, maxTicksLimit: 6, callback: v => +v.toFixed(2) + '%' }, grid: { color: grid } },
                y: { ticks: { color: css('--text') }, grid: { display: false } } } },
    plugins: [valueLabels(fmt)] });
}

function renderAllocation(al) {
  const S = i => css('--s' + i), p1 = v => (v * 100).toFixed(1) + '%';
  const col = { us_eu_equities: S(1), japan_equities: S(2), apac_equities: S(3), sector_etfs: S(4), gold: S(5), clo: S(6), cash: css('--grey2'), futures_short: S(8) };
  // history: stacked areas, futures short on its own stack below zero
  const h = al.history;
  if (h && h.dates && h.dates.length) {
    const o = baseOpts('% of NAV'); o.scales.y.stacked = true; o.scales.y.min = -10; o.scales.y.max = 100;
    o.plugins.legend.labels.boxHeight = 10;
    o.plugins.tooltip.callbacks.label = c => `${c.dataset.label}: ${c.parsed.y.toFixed(1)}%`;
    o.elements = { line: { tension: 0 } };
    const ds = al.groups.map(g => ({ label: g.label, data: h[g.key].map(v => v * 100), backgroundColor: col[g.key], borderColor: css('--bg'), borderWidth: 0.6,
      pointRadius: 0, fill: g.key === 'futures_short' ? 'origin' : true, stack: g.key === 'futures_short' ? 'short' : 'long' }));
    new Chart($('allocChart'), { type: 'line', data: { labels: h.dates, datasets: ds }, options: o });
    const last = h.dates.length - 1, eqs = ['us_eu_equities', 'japan_equities', 'apac_equities', 'sector_etfs'];
    const avg = k => h[k].reduce((a, b) => a + b, 0) / h[k].length;
    $('allocNote').textContent = `Weekly, last session of each week, ${fdate(h.dates[0])} to ${fdate(h.dates[last])}. Average over the record: equities ${p1(eqs.reduce((a, k) => a + avg(k), 0))}, gold ${p1(avg('gold'))}, AAA CLO ${p1(avg('clo'))}, cash ${p1(avg('cash'))}.`;
  }
  const sn = al.snapshot;
  if (!sn) { $('snap').style.display = 'none'; $('snapWait').textContent = 'The detailed snapshot (regions, currencies, concentration, largest positions) starts one month after the first live session.'; return; }
  $('snapTitle').textContent = `Snapshot of the holdings on ${fdate(sn.date)}`;
  $('snapCards').innerHTML = card('Long positions', sn.long_lines, 'distinct lines, equities and ETFs') + card('Short positions', sn.short_lines, 'single stocks') +
    card('Gross long equity', p1(sn.gross_long_equity), 'of NAV') + card('Gross short', p1(sn.gross_short), 'stocks and index futures') +
    card('Net equity', p1(sn.net_equity), 'of NAV') +
    card('Ten largest', p1(sn.top10_share_of_long_book), `of the long book · ${sn.effective_positions == null ? '–' : sn.effective_positions.toFixed(0)} effective positions`);
  // asset-class strip: one 100% bar, long side only
  const bcol = { 'US equities': S(1), 'European equities': S(7), 'Japanese equities': S(2), 'Asia-Pacific equities ex-Japan': S(3), 'US sector ETFs': S(4),
    'Volatility ETP': css('--grey'), 'Gold': S(5), 'AAA CLO': S(6), 'Cash (€STR)': css('--grey2'), 'Single-stock shorts': S(8), 'Index futures short': S(8) };
  const pos = sn.buckets.filter(b => b.weight > 1e-6);
  new Chart($('bucketBar'), { type: 'bar', data: { labels: [''], datasets: pos.map(b => ({ label: b.label, data: [b.weight * 100], backgroundColor: bcol[b.label], borderColor: css('--bg'), borderWidth: { left: 0, right: 2, top: 0, bottom: 0 }, borderSkipped: false, barPercentage: 1, categoryPercentage: 1 })) },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { position: 'bottom', align: 'start', labels: { color: css('--muted'), boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.x.toFixed(1)}%` } } },
      scales: { x: { stacked: true, max: pos.reduce((a, b) => a + b.weight * 100, 0), display: false }, y: { stacked: true, display: false } } } });
  // equity book by region and vehicle
  const eqb = ['US equities', 'Japanese equities', 'European equities', 'Asia-Pacific equities ex-Japan', 'US sector ETFs', 'Volatility ETP', 'Single-stock shorts', 'Index futures short'];
  const rb = eqb.map(k => (sn.buckets.find(b => b.label === k) || { weight: 0 }).weight).map((v, i) => ({ k: eqb[i], v })).filter(x => Math.abs(x.v) > 1e-6 || x.k.includes('short'));
  hbar($('regionChart'), rb.map(x => x.k), rb.map(x => x.v * 100), rb.map(x => bcol[x.k]), v => v.toFixed(1) + '%');
  hbar($('ccyChart'), sn.currencies.map(c => c.code), sn.currencies.map(c => c.weight * 100), sn.currencies.map(c => c.weight < 0 ? S(8) : S(1)), v => v.toFixed(1) + '%');
  const CN = { US: 'United States', JP: 'Japan', IT: 'Italy', DE: 'Germany', NL: 'Netherlands', GR: 'Greece', ES: 'Spain', TW: 'Taiwan', AT: 'Austria', GB: 'United Kingdom',
    NO: 'Norway', DK: 'Denmark', SE: 'Sweden', FI: 'Finland', FR: 'France', CH: 'Switzerland', BE: 'Belgium', PT: 'Portugal', IE: 'Ireland', KR: 'South Korea', AU: 'Australia', HK: 'Hong Kong' };
  const ct = sn.countries.slice(0, 12);
  hbar($('ctryChart'), ct.map(c => CN[c.code] || c.code), ct.map(c => c.weight * 100), ct.map(() => S(1)), v => v.toFixed(Math.abs(v) >= 1 ? 1 : 2) + '%');
  $('topTable').innerHTML = '<tr><th class="l">Position</th><th class="l">Type</th><th>% of NAV</th></tr>' + sn.top10.map(t => `<tr><td class="l">${t.name}</td><td class="l muted">${t.bucket}</td><td>${(t.weight * 100).toFixed(2)}</td></tr>`).join('');
}

async function pageRecord() {
  const [jr, hi, en, stamps] = await Promise.all([csv('data/journal.csv'), csv('holdings/INDEX.csv'), json('engines/FROZEN_ENGINES_SHA256.json'), csv('STAMPS.csv')]);
  const sp = {}; stamps.forEach(s => { const d = (s.path || '').split('/')[1]; if (d) sp[d] = s; });
  $('journal').innerHTML = '<tr><th class="l">As of</th><th class="l">Run</th><th class="l">Published (UTC)</th><th class="l">Bitcoin proof</th><th class="l">Files</th></tr>' +
    jr.slice().reverse().map(r => { const s = sp[r.as_of]; const proof = s ? (s.status === 'BITCOIN' ? `block ${s.block}` : s.status === 'EN_ATTENTE' ? 'pending' : 'none') + (String(s.late).toLowerCase() === 'true' ? ' (late)' : '') : 'none';
      return `<tr><td class="l">${fdate(r.as_of)}</td><td class="l">${r.status.toLowerCase()}</td><td class="l">${r.published_utc || 'before public record'}</td><td class="l">${proof}</td><td class="l">${r.published_utc ? `<a href="reports/${r.as_of}/MANIFEST.json">manifest</a>` : ''}</td></tr>`; }).join('');
  const pub = hi.filter(r => r.positions > 0);
  $('holdings').innerHTML = pub.length ? '<tr><th class="l">Session</th><th>Positions</th><th class="l">Published (UTC)</th></tr>' + pub.slice().reverse().map(r => `<tr><td class="l"><a href="holdings/${r.date}.csv">${fdate(r.date)}</a></td><td>${r.positions}</td><td class="l">${r.published_utc}</td></tr>`).join('')
    : '<tr><td class="l muted">The first composition is published one month after the first live session of the flagship model.</td></tr>';
  if (en) {
    $('enginesNote').textContent = `Engine code frozen ${fdate(en.code_frozen)}; portfolio state checkpoint ${fdate(en.state_checkpoint)}.`;
    $('engines').innerHTML = '<tr><th class="l">Engine</th><th class="l">SHA-256 of the source file</th><th>Bytes</th></tr>' + en.engines.map(e => `<tr><td class="l">${e.engine}</td><td class="l mono">${e.sha256}</td><td>${e.bytes}</td></tr>`).join('');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const p = document.body.dataset.page;
  document.querySelectorAll('nav a').forEach(a => { if (a.getAttribute('href') === location.pathname.split('/').pop() || (p === 'overview' && a.getAttribute('href') === 'index.html')) a.classList.add('on'); });
  if (p === 'overview') pageOverview().catch(e => { $('status').textContent = 'Could not load the data: ' + e; });
  if (p === 'record') pageRecord().catch(e => console.error(e));
});
