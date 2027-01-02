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
  const [st, nav, ex, mon, jr, ro, vj, nv] = await Promise.all([json('data/stats.json'), csv('data/nav.csv'), csv('data/exposure.csv'), csv('data/monthly.csv'),
    csv('data/journal.csv'), csv('data/rolling.csv'), json('data/versions.json').catch(() => null), csv('data/nav_versions.csv').catch(() => [])]);
  if (!st) { $('status').textContent = 'Data not available.'; return; }
  const lastRun = jr.length ? jr[jr.length - 1] : null;
  $('status').innerHTML = `<span>Data as of ${fdate(st.as_of)}</span><span>Rules frozen ${fdate(st.freeze)}</span><span>First live session ${fdate(st.first_live_session)}</span>` +
    (lastRun ? `<span>Last run: ${lastRun.status.toLowerCase()}, published ${lastRun.published_utc} UTC</span>` : '');
  // versions (25/12/2026) : le modèle tel qu'il tourne par défaut, versions avec levier au choix du lecteur
  const labels = nav.map(r => r.date), phaseOf = Object.fromEntries(nav.map(r => [r.date, r.phase]));
  const monPhase = Object.fromEntries(mon.map(r => [r.month, r.phase]));
  const V = { x100: { key: 'x100', leverage: 1, label: '×1', windows: st.windows, annual: st.annual, drawdowns: st.drawdowns || [], behaviour: st.behaviour || {},
    outperformance: st.outperformance, monthly: mon.map(r => ({ month: r.month, ret: r.return, phase: r.phase })), rolling: ro, nav: nav.map(r => r.fv2) } };
  if (vj && vj.versions && nv.length) {
    const byD = Object.fromEntries(nv.map(r => [r.date, r]));
    vj.versions.forEach(v => { V[v.key] = Object.assign({}, v, { monthly: v.monthly.map(m => ({ month: m.month, ret: m.ret, phase: monPhase[m.month] || 'BACKTEST' })),
      nav: labels.map(d => byD[d] && byD[d][v.key] != null ? +byD[d][v.key] : null) }); });
    $('verSel').innerHTML = ['x100', 'x125', 'x150'].filter(k => V[k]).map(k => `<option value="${k}">${V[k].leverage === 1 ? 'FV2 as run, unlevered (default)' : `Illustrative, leverage ×${V[k].leverage} (hedge fund financing)`}</option>`).join('');
    $('feeSel').innerHTML = '<option value="">before fees (default)</option>' + (V.x100n ? '<option value="n">after fees (1.5% + 15%)</option>' : '');
    $('verPick').hidden = false;
  }
  // graphiques créés une fois, données remplacées à chaque changement de version
  const color = { fv2: css('--accent'), estr: css('--grey2') };
  const o1 = baseOpts('Index, 100 = 29/11/2019 (log scale)', true);
  o1.plugins.tooltip.callbacks.label = c => `${c.dataset.label}: ${c.parsed.y == null ? '–' : c.parsed.y.toFixed(1)}`;
  const navCh = new Chart($('navChart'), { type: 'line', data: { labels, datasets: [
    { label: 'FV2', data: V.x100.nav, borderColor: color.fv2, borderWidth: 2, pointRadius: 0, order: 0 },
    { label: '€STR', data: nav.map(r => r.estr), borderColor: color.estr, borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, order: 1 }] }, options: o1, plugins: [freezeLine(st.freeze)] });
  const ixP = csv('data/indices.csv').catch(() => null);   // indices (ETF Yahoo, EUR), partagés par les deux graphiques
  ixP.then(ix => {   // indice au choix du lecteur, même base 100, même échelle
    if (!ix || !ix.length) return;
    const names_ = Object.keys(ix[0]).filter(k => k !== 'date'); if (!names_.length) return;
    const byDate = Object.fromEntries(ix.map(r => [r.date, r]));
    $('benchSel').innerHTML = '<option value="">none</option>' + names_.map(n => `<option value="${n}">${n}</option>`).join('');
    $('benchPick').hidden = false;
    $('benchSel').addEventListener('change', e => {
      const n = e.target.value; navCh.data.datasets = navCh.data.datasets.filter(d => !d._bench);
      if (n) { navCh.data.datasets.push({ _bench: true, label: n, data: labels.map(d => byDate[d] && byDate[d][n] != null && byDate[d][n] !== '' ? +byDate[d][n] : null), borderColor: css('--grey'), borderWidth: 1.4, pointRadius: 0, spanGaps: true, order: 2 }); $('benchSrc').hidden = false; }
      else $('benchSrc').hidden = true;
      navCh.update();
    });
  }).catch(() => {});
  const i0 = labels.indexOf(st.freeze); let liveCh = null;
  const sub = i0 >= 0 ? nav.slice(i0) : [];
  if (i0 >= 0) {
    const e0 = sub[0].estr, o2 = baseOpts('Index, 100 = 13/11/2026');
    o2.scales.x.ticks.callback = function (v) { const l = this.getLabelForValue(v); return l ? l.slice(8, 10) + '/' + l.slice(5, 7) : l; };
    o2.plugins.tooltip.callbacks.afterLabel = c => c.datasetIndex === 0 ? (sub[c.dataIndex].phase === 'LIVE' ? 'published before the next session' : sub[c.dataIndex].phase === 'RECONSTRUCTED' ? 'booked after the session' : '') : '';
    liveCh = new Chart($('liveChart'), { type: 'line', data: { labels: sub.map(r => r.date), datasets: [
      { label: 'FV2 (filled dot = published live)', data: [], borderColor: css('--accent'), borderWidth: 2,
        pointRadius: 3.5, pointBackgroundColor: sub.map(r => r.phase === 'LIVE' ? css('--accent') : css('--bg')), pointBorderColor: css('--accent') },
      { label: '€STR', data: sub.map(r => r.estr / e0 * 100), borderColor: css('--grey2'), borderDash: [4, 3], borderWidth: 1.2, pointRadius: 0 }] }, options: o2 });
    ixP.then(ix => {   // même indice au choix, rebasé à 100 au gel (première cote disponible à partir du gel)
      if (!ix || !ix.length) return;
      const names_ = Object.keys(ix[0]).filter(k => k !== 'date'); if (!names_.length) return;
      const byDate = Object.fromEntries(ix.map(r => [r.date, r])), dates = sub.map(r => r.date);
      const val = (d, n) => byDate[d] && byDate[d][n] != null && byDate[d][n] !== '' ? +byDate[d][n] : null;
      const series = n => { const b0 = dates.map(d => val(d, n)).find(v => v != null); return b0 ? dates.map(d => { const v = val(d, n); return v == null ? null : v / b0 * 100; }) : null; };
      const sel = $('liveSel'); sel.innerHTML = '<option value="">none</option>' + names_.map(n => `<option value="${n}">${n}</option>`).join('');
      const show = n => {
        liveCh.data.datasets = liveCh.data.datasets.filter(d => !d._bench);
        const s = n ? series(n) : null;
        if (s) liveCh.data.datasets.push({ _bench: true, label: n, data: s, borderColor: css('--grey'), borderWidth: 1.4, pointRadius: 0, spanGaps: true, order: 2 });
        $('liveSrc').hidden = !s; liveCh.update();
      };
      sel.addEventListener('change', e => show(e.target.value));
      const def = names_.includes('MSCI World') ? 'MSCI World' : names_[0]; sel.value = def; show(def);
      $('livePick').hidden = false;
    });
  }
  const roll = {};
  if (ro.length) {
    const mk = (id, yt, fmt) => { const o = baseOpts(yt); o.plugins.legend.display = false; o.plugins.tooltip.callbacks.label = c => fmt(c.parsed.y);
      return new Chart($(id), { type: 'line', data: { labels: ro.map(r => r.month), datasets: [{ data: [], borderColor: css('--accent'), borderWidth: 2, pointRadius: 0 }] }, options: o }); };
    roll.ret = mk('rollRet', '%', v => v.toFixed(1) + '%'); roll.sh = mk('rollSharpe', 'Sharpe', v => v.toFixed(2));
  }
  const paint = key => {
    const v = V[key] || V.x100, lev = v.leverage !== 1, net = !!v.net_of_fees;
    const w = v.windows, b = w.backtest, sf = w.since_freeze, lv = w.live, xp = v.exposure;
    $('verBanner').hidden = !(lev || net);
    $('verBanner').innerHTML = (lev ? `<b>Illustrative version, leverage ×${v.leverage}.</b> Same holdings and same decisions as FV2; equities, gold, sector ETFs, shorts and futures are ${v.leverage} times larger, JAAA keeps its weight. The extra exposure uses the model's cash first, which earns €STR − 0.25% a year; the rest is borrowed at max(€STR, 0) + 0.75% a year, and trading costs grow with the square root of order size. It is computed from the FV2 record, not run with orders. ` +
      `Average invested share ${pct(xp.invested_average, 0, false)} of NAV, at most ${pct(xp.invested_max, 0, false)}; borrowing ${pct(xp.borrowed_average, 1, false)} of NAV on average, at most ${pct(xp.borrowed_max, 0, false)}, on ${pct(xp.borrowed_share_of_sessions, 0, false)} of sessions. ` +
      `Returns, drawdowns and the worst month grow with the leverage; the Sharpe ratio barely moves. ` : '') +
      (net ? `<b>${lev ? 'Also net' : 'Net'} of fees.</b> Figures are those of a fund share paying 1.5% a year management fee and 15% of the performance above a high-water mark that grows with €STR (floored at 0), accrued every session and paid at the end of each calendar year. ` : '') +
      `Invested share, allocation, attribution, factor exposure, turnover, composition and trades below are those of FV2 as run, before fees.`;
    $('live').innerHTML = card('Since the freeze', pct(sf && sf.cumulative, 2), `${sf ? sf.sessions : 0} sessions · €STR ${pct(sf && sf.cash_cumulative, 2)}`) +
      card('Since the first live session', lv ? pct(lv.cumulative, 2) : '–', lv ? `${lv.sessions} sessions from ${fdate(st.first_live_session)}` : 'no live session yet') +
      card('Drawdown since the freeze', pct(sf && sf.max_drawdown, 2, false), `current ${pct(sf && sf.current_drawdown, 2, false)}`) +
      (lev ? card('Invested / borrowed', `${Math.round(xp.invested_average * 100)}% / ${(xp.borrowed_average * 100).toFixed(1)}%`, `average, % of NAV · max ${Math.round(xp.invested_max * 100)}% / ${Math.round(xp.borrowed_max * 100)}%`)
        : card('Equities / JAAA / cash', st.exposure_latest ? `${Math.round(st.exposure_latest.equities * 100)} / ${Math.round(st.exposure_latest.jaaa * 100)} / ${Math.round(st.exposure_latest.cash * 100)}` : '–', `% of NAV on ${fdate(st.exposure_latest && st.exposure_latest.date)}`));
    $('bt').innerHTML = card('Annualised return', pct(b.annualised, 1), `${fdate(b.start)} to ${fdate(b.end)}`) + card('Volatility', pct(b.volatility, 1, false), 'monthly returns') +
      card('Sharpe over €STR', num(b.sharpe), 'monthly') + card('Maximum drawdown', pct(b.max_drawdown, 2, false), '') + card('Positive months', Math.round(b.positive_months * 100) + '%', `worst month ${pct(b.worst_month, 2)}`);
    $('btGroup').textContent = `Backtest · 02/12/2019 to 13/11/2026${lev ? ` · illustrative leverage ×${v.leverage}` : ''}${net ? ' · net of fees' : ''}`;
    const nm = 'FV2' + (lev ? ` ×${v.leverage}` : '') + (net ? ' net' : '');
    navCh.data.datasets[0].data = v.nav; navCh.data.datasets[0].label = nm; navCh.update();
    if (liveCh) { const s0 = v.nav[i0]; liveCh.data.datasets[0].data = v.nav.slice(i0).map(x => x == null ? null : x / s0 * 100); liveCh.data.datasets[0].label = `${nm} (filled dot = published live)`; liveCh.update(); }
    if (roll.ret) {
      const byM = Object.fromEntries(v.rolling.map(r => [r.month, r]));
      roll.ret.data.datasets[0].data = ro.map(r => byM[r.month] ? byM[r.month].return_12m * 100 : null); roll.ret.update();
      roll.sh.data.datasets[0].data = ro.map(r => byM[r.month] ? byM[r.month].sharpe_12m : null); roll.sh.update();
    }
    const dd = v.drawdowns || [];
    if (dd.length) $('ddTable').innerHTML = '<tr><th>#</th><th class="l">Peak</th><th class="l">Trough</th><th class="l">Back to the peak</th><th>Depth</th><th>Days down</th><th>Days to recover</th></tr>' +
      dd.map((d, i) => `<tr><td>${i + 1}</td><td class="l">${fdate(d.peak)}</td><td class="l">${fdate(d.trough)}</td><td class="l">${d.recovery ? fdate(d.recovery) : 'not yet'}</td><td class="neg">${pct(d.depth, 2, false)}</td><td>${d.days_to_trough}</td><td>${d.days_to_recover == null ? '–' : d.days_to_recover}</td></tr>`).join('');
    if (ro.length || dd.length) $('riskSec').hidden = false;
    // comportement face aux marchés
    const beh = v.behaviour || {};
    const rows = Object.keys(beh).filter(k => beh[k]).map(k => { const y = beh[k]; return `<tr><td class="l">${k}</td><td>${num(y.beta)}</td><td>${num(y.correlation)}</td><td>${num(y.information_ratio)}</td><td>${pct(y.up_capture, 0, false)}</td><td>${pct(y.down_capture, 0, false)}</td><td>${pct(y.fv2_avg_in_down_months, 2)}</td><td>${pct(y.fv2_positive_in_down_months, 0, false)}</td><td>${y.months}</td><td class="l">${y.start} to ${y.end}</td></tr>`; });
    $('behTable').innerHTML = `<tr><th class="l">Index, in EUR</th><th>${nm} beta</th><th>Correlation</th><th>Information ratio</th><th>Up capture</th><th>Down capture</th><th>${nm} in index down months</th><th>Positive in those months</th><th>Months</th><th class="l">Window</th></tr>` + rows.join('');
    const sp = beh['S&P 500'];
    $('behNote').textContent = sp ? `In the ${sp.down_months} months when the S&P 500 fell in EUR, ${nm} averaged ${pct(sp.fv2_avg_in_down_months, 2)} and was positive in ${pct(sp.fv2_positive_in_down_months, 0, false)} of them. Monthly returns, dividends reinvested, over each index's own window.` : '';
    const op = v.outperformance && v.outperformance.indices;
    if (op && Object.keys(op).length) {
      const ks = Object.keys(op), pt = x => (x > 0 ? '+' : '') + (x * 100).toFixed(1);
      $('outTable').innerHTML = `<tr><th class="l">Index, in EUR</th><th>${nm}, a year</th><th>Index, a year</th><th>Gap, points a year</th><th class="l">Window</th></tr>` +
        ks.map(k => { const o = op[k]; return `<tr><td class="l">${k}</td><td>${pct(o.fv2_annual, 1)}</td><td>${pct(o.index_annual, 1)}</td><td class="${o.gap_annual < 0 ? 'neg' : 'pos'}">${pt(o.gap_annual)}</td><td class="l muted">${fdate(o.start)} to ${fdate(o.end)}</td></tr>`; }).join('');
      const yrs = [...new Set(ks.flatMap(k => op[k].years.map(y => y.year)))].sort();
      $('outYears').innerHTML = `<tr><th class="l">Index</th>${yrs.map(y => `<th>${y}</th>`).join('')}</tr>` +
        ks.map(k => { const by = Object.fromEntries(op[k].years.map(y => [y.year, y])); return `<tr><td class="l">${k}</td>${yrs.map(y => by[y] ? `<td class="${by[y].gap < 0 ? 'neg' : 'pos'}">${pt(by[y].gap)}${by[y].partial ? '*' : ''}</td>` : '<td>–</td>').join('')}</tr>`; }).join('');
      $('outNote').textContent = `${v.outperformance.source}. * part of a year (first and current year). Backtest before 13/11/2026, shadow record after.`;
      $('outBox').hidden = false;
    }
    const sh0 = x => x == null ? '–' : Math.round(x * 100) + '%';
    const ah = Object.entries(beh).filter(([k, x]) => x && x.ahead_months != null);
    if (ah.length) $('aheadTable').innerHTML = '<tr><th class="l">Index, in EUR</th><th>Months ahead</th><th>Ahead in up months</th><th>Ahead in down months</th><th>Rolling 12 months ahead</th><th>Rolling 3 years ahead</th></tr>' +
      ah.map(([k, x]) => `<tr><td class="l">${k}</td><td>${sh0(x.ahead_months)}</td><td>${sh0(x.ahead_in_up_months)}</td><td>${sh0(x.ahead_in_down_months)}</td><td>${sh0(x.ahead_rolling_12m)}</td><td>${sh0(x.ahead_rolling_36m)}</td></tr>`).join('');
    // années civiles et mois
    $('annTable').innerHTML = `<tr><th class="l">Year</th><th>${nm}</th><th>Volatility</th><th>Sharpe</th><th>Max drawdown</th><th class="l">Record</th></tr>` +
      v.annual.map(r => `<tr><td class="l">${r.year}${r.year === +st.as_of.slice(0, 4) ? ' to ' + fdate(r.end).slice(0, 5) : ''}</td><td class="${r.fv2 < 0 ? 'neg' : ''}"><b>${pct(r.fv2)}</b></td><td>${pct(r.volatility, 1, false)}</td><td>${num(r.sharpe_daily)}</td><td>${pct(r.max_drawdown, 1, false)}</td><td class="l">${r.phases.map(p => `<span class="tag ${p === 'LIVE' ? 'live' : ''}">${p.toLowerCase()}</span>`).join(' ')}</td></tr>`).join('');
    const by = {}; v.monthly.forEach(r => { const [y, m] = r.month.split('-'); (by[y] = by[y] || {})[+m] = r; });
    const mn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    $('monTable').innerHTML = `<tr><th class="l">Year</th>${mn.map(m => `<th>${m}</th>`).join('')}</tr>` + Object.keys(by).sort().map(y => `<tr><td class="l">${y}</td>${mn.map((_, i) => { const r = by[y][i + 1]; return r ? `<td class="${r.ret < 0 ? 'neg' : ''}" title="${(r.phase || '').toLowerCase()}">${(r.ret * 100).toFixed(1)}${r.phase === 'LIVE' ? '*' : ''}</td>` : '<td></td>'; }).join('')}</tr>`).join('');
    $('monTitle').textContent = `Monthly returns (%)${lev ? `, illustrative leverage ×${v.leverage}` : ''}${net ? ', net of fees' : ''}`;
  };
  const want = new URLSearchParams(location.search).get('version');
  const start = V[want] ? want : 'x100';
  const cur = () => { const b0 = $('verSel').value || 'x100', f = $('feeSel').value; return V[b0 + f] ? b0 + f : b0; };
  if (!$('verPick').hidden) {
    $('verSel').value = start.replace(/n$/, ''); $('feeSel').value = /n$/.test(start) ? 'n' : '';
    const go = () => { const k = cur(); paint(k); const u = new URL(location.href); if (k === 'x100') u.searchParams.delete('version'); else u.searchParams.set('version', k); history.replaceState(null, '', u); };
    $('verSel').addEventListener('change', go); $('feeSel').addEventListener('change', go);
  }
  paint(start);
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
  const fe = st.factor_exposure && st.factor_exposure.windows;
  if (fe && fe.length) {
    const w0 = fe[0], w1 = fe[1], by1 = w1 ? Object.fromEntries(w1.factors.map(f => [f.key, f])) : {};
    const tc = t => t == null ? '–' : `<span class="${Math.abs(t) >= 2 ? '' : 'muted'}">${t.toFixed(1)}</span>`;
    $('facTable').innerHTML = `<tr><th class="l">Factor</th><th class="l">Measured as</th><th>Beta since ${w0.start.slice(0, 4)}</th><th>t</th>${w1 ? '<th>Beta, last 3 years</th><th>t</th>' : ''}</tr>` +
      w0.factors.map(f => { const g = by1[f.key]; return `<tr><td class="l">${f.label}</td><td class="l muted">${f.definition}</td><td>${num(f.beta)}</td><td>${tc(f.t)}</td>${w1 ? `<td>${g ? num(g.beta) : '–'}</td><td>${g ? tc(g.t) : '–'}</td>` : ''}</tr>`; }).join('') +
      `<tr><td class="l">Alpha, a year</td><td class="l muted">return not explained by the factors</td><td>${pct(w0.alpha_annual, 1)}</td><td>${tc(w0.alpha_t)}</td>${w1 ? `<td>${pct(w1.alpha_annual, 1)}</td><td>${tc(w1.alpha_t)}</td>` : ''}</tr>` +
      `<tr><td class="l">R²</td><td class="l muted">share of weekly variance explained</td><td>${num(w0.r2)}</td><td></td>${w1 ? `<td>${num(w1.r2)}</td><td></td>` : ''}</tr>`;
    $('facNote').textContent = `${w0.weeks} weeks from ${fdate(w0.start)} to ${fdate(w0.end)}${w1 ? `; last 3 years: ${w1.weeks} weeks` : ''}. Newey-West t-statistics. Backtest before 13/11/2026, shadow record after. FV2 as run, unlevered.`;
    $('facBox').hidden = false;
  }
  renderAttribution(st);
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
  const sec = (sn.sectors || []).filter(x => Math.abs(x.net) > 1e-5 || Math.abs(x.short) > 1e-5).sort((a, b) => b.net - a.net);
  if (sec.length) { $('sectorBox').hidden = false; hbar($('sectorChart'), sec.map(x => x.label), sec.map(x => x.net * 100), sec.map(x => x.net < 0 ? S(8) : S(1)), v => v.toFixed(Math.abs(v) >= 1 ? 1 : 2) + '%'); }
  const CN = { US: 'United States', JP: 'Japan', IT: 'Italy', DE: 'Germany', NL: 'Netherlands', GR: 'Greece', ES: 'Spain', TW: 'Taiwan', AT: 'Austria', GB: 'United Kingdom',
    NO: 'Norway', DK: 'Denmark', SE: 'Sweden', FI: 'Finland', FR: 'France', CH: 'Switzerland', BE: 'Belgium', PT: 'Portugal', IE: 'Ireland', KR: 'South Korea', AU: 'Australia', HK: 'Hong Kong' };
  const ct = sn.countries.slice(0, 12);
  hbar($('ctryChart'), ct.map(c => CN[c.code] || c.code), ct.map(c => c.weight * 100), ct.map(() => S(1)), v => v.toFixed(Math.abs(v) >= 1 ? 1 : 2) + '%');
  $('topTable').innerHTML = '<tr><th class="l">Position</th><th class="l">Type</th><th>% of NAV</th></tr>' + sn.top10.map(t => `<tr><td class="l">${t.name}</td><td class="l muted">${t.bucket}</td><td>${(t.weight * 100).toFixed(2)}</td></tr>`).join('');
}

function renderAttribution(st) {
  const at = st.attribution; if (!at || !at.sleeves) return;
  const pp = (x, d = 2) => x == null ? '–' : (x > 0 ? '+' : '') + (x * 100).toFixed(d);
  const sh = x => x == null ? '–' : Math.round(x * 100) + '%';
  const tr = at.sleeves.filter(x => Math.abs(x.contribution_total) > 1e-5 || Math.abs(x.share_of_risk) > 1e-4);
  const tot = tr.reduce((a, x) => a + x.contribution_per_year, 0);
  $('attrTable').innerHTML = '<tr><th class="l">Sleeve</th><th>Average weight, % of NAV</th><th>Contribution, points a year</th><th>Share of risk since 2019</th><th>Share of risk, last 12 months</th></tr>' +
    tr.map(x => `<tr><td class="l">${x.label}</td><td>${x.average_weight == null ? '–' : (x.average_weight * 100).toFixed(1)}</td><td class="${x.contribution_per_year < 0 ? 'neg' : ''}">${pp(x.contribution_per_year)}</td><td class="${x.share_of_risk < 0 ? 'neg' : ''}">${sh(x.share_of_risk)}</td><td class="${x.share_of_risk_last_year < 0 ? 'neg' : ''}">${sh(x.share_of_risk_last_year)}</td></tr>`).join('') +
    `<tr><td class="l"><b>Total</b></td><td>100.0</td><td><b>${pp(tot)}</b></td><td>100%</td><td>100%</td></tr>`;
  const keys = tr.map(x => x.key), lab = Object.fromEntries(at.sleeves.map(x => [x.key, x.label]));
  $('attrYears').innerHTML = `<tr><th class="l">Sleeve</th>${at.years.map(y => `<th>${y.year}</th>`).join('')}</tr>` +
    keys.map(k => `<tr><td class="l">${lab[k]}</td>${at.years.map(y => `<td class="${y[k] < 0 ? 'neg' : ''}">${pp(y[k], 1)}</td>`).join('')}</tr>`).join('') +
    `<tr><td class="l"><b>FV2</b></td>${at.years.map(y => `<td><b>${pp(y.total, 1)}</b></td>`).join('')}</tr>`;
  $('attrNote').textContent = `${fdate(at.start)} to ${fdate(at.end)}. Contributions add up to the arithmetic sum of daily returns, which differs slightly from the compounded return shown in the FV2 row. Costs and rebalancing collects the overlay's trading costs and intraday drift.`;
  $('attrSec').hidden = false;
  const cm = st.sleeve_correlation;
  if (cm && cm.labels) {
    const acc = css('--accent'), bad = css('--bad');
    const bg = (v, diag) => diag ? css('--surface') : `color-mix(in srgb, ${v >= 0 ? acc : bad} ${Math.round(Math.min(Math.abs(v), 1) * 70)}%, transparent)`;
    $('corrTable').innerHTML = `<tr><th class="l"></th>${cm.labels.map(l => `<th>${l}</th>`).join('')}</tr>` +
      cm.matrix.map((row, i) => `<tr><td class="l">${cm.labels[i]}</td>${row.map((v, j) => `<td style="background:${bg(v, i === j)}">${i === j ? '' : v.toFixed(2)}</td>`).join('')}</tr>`).join('');
    $('corrNote').textContent = `${cm.weeks} weeks from ${fdate(cm.start)} to ${fdate(cm.end)}. FV2 is the flagship portfolio, after the overlay; its correlation with each sleeve also reflects that sleeve's weight.`;
    $('corrBox').hidden = false;
  }
  const to = st.turnover;
  if (to && to.engines && to.engines.length) {
    $('toTable').innerHTML = '<tr><th class="l">Engine</th><th>Average lines</th><th>One-way turnover a year, % of the sleeve</th><th>New lines a year</th><th>Median holding, days</th><th>Turnover a year, % of NAV</th></tr>' +
      to.engines.map(e => `<tr><td class="l">${e.label}</td><td>${e.average_positions}</td><td>${Math.round(e.turnover_per_year * 100)}%</td><td>${e.entries_per_year}</td><td>${e.median_holding_days == null ? '–' : e.median_holding_days}</td><td>${e.turnover_of_nav == null ? '–' : (e.turnover_of_nav * 100).toFixed(1) + '%'}</td></tr>`).join('');
    $('toNote').textContent = `Since ${fdate('2019-12-02')}. Stock book of each engine (the VIX-futures hedge of C1 excluded). LowCorr rotates its sector ETFs once a month at most; gold is held throughout.` +
      (to.portfolio_layers_of_nav != null ? ` Portfolio layers (sleeve weights, invested share, JAAA): ${Math.round(to.portfolio_layers_of_nav * 100)}% of NAV a year.` : '');
    $('toBox').hidden = false;
  }
}

const COUNTRY = { US: 'United States', JP: 'Japan', IT: 'Italy', DE: 'Germany', NL: 'Netherlands', GR: 'Greece', ES: 'Spain', TW: 'Taiwan', AT: 'Austria', GB: 'United Kingdom',
  NO: 'Norway', DK: 'Denmark', SE: 'Sweden', FI: 'Finland', FR: 'France', CH: 'Switzerland', BE: 'Belgium', PT: 'Portugal', IE: 'Ireland', KR: 'South Korea', AU: 'Australia', HK: 'Hong Kong' };
const SUFFIX = { T: 'JP', TW: 'TW', TWO: 'TW', KS: 'KR', KQ: 'KR', AX: 'AU', HK: 'HK', L: 'GB', DE: 'DE', F: 'DE', PA: 'FR', AS: 'NL', BR: 'BE', MI: 'IT', MC: 'ES', LS: 'PT',
  SW: 'CH', VI: 'AT', ST: 'SE', CO: 'DK', HE: 'FI', OL: 'NO', AT: 'GR', IR: 'IE' };
const marketOf = s => { const p = String(s).split('.'); return p.length > 1 ? (COUNTRY[SUFFIX[p[p.length - 1]]] || p[p.length - 1]) : 'United States'; };

async function renderComposition() {
  const idx = await csv('holdings/INDEX.csv'); const pub = idx.filter(r => r.positions > 0);
  if (!pub.length) return;
  const last = pub[pub.length - 1], rows = await csv(`holdings/${last.date}.csv`); if (!rows.length) return;
  const SL = { C1: 'C1', GOLD: 'Gold', LOWCORR: 'LowCorr', JAPAN_CORE: 'Japan Core', WESTERN_RT: 'Western RT', JAPAN_RT: 'Japan RT', APAC_RT: 'APAC RT',
    CALM_SHORT: 'Calm-market index short', OVERLAY: 'Cash and JAAA' };
  const ETF = new Set(['GLD', 'JAAA']), FUT = { MES: 'Micro S&P 500 future', FSXE: 'Micro Euro Stoxx 50 future' };
  const kind = r => r.symbol === 'CASH_ESTR' ? ['Cash at €STR', 'Euro area'] : r.symbol === 'CASH_POCHE_FV2' ? ['Cash held in the sleeve', 'Euro area'] :
    FUT[r.symbol] ? [FUT[r.symbol], r.symbol === 'MES' ? 'United States' : 'Euro area'] : r.symbol === 'JAAA' ? ['USD AAA CLO ETF', 'United States'] : r.symbol === 'VOOL.DE' ? ['VIX-futures ETF (hedge)', 'Germany'] :
    (ETF.has(r.symbol) || /^XL[A-Z]{1,2}$/.test(r.symbol)) ? ['ETF', marketOf(r.symbol)] : ['Stock', marketOf(r.symbol)];
  const order = ['C1', 'WESTERN_RT', 'JAPAN_CORE', 'JAPAN_RT', 'APAC_RT', 'LOWCORR', 'GOLD', 'CALM_SHORT', 'OVERLAY'];
  const groups = {}; rows.forEach(r => { if (Math.abs(r.weight_of_nav) < 5e-5) return; r.symbol = String(r.symbol).replace(/^SHORT:/, ''); (groups[r.sleeve] = groups[r.sleeve] || []).push(r); });
  const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
  let html = '<tr><th class="l">Position</th><th class="l">Type</th><th class="l">Market</th><th>% of NAV</th></tr>', n = 0;
  for (const k of keys) {
    const g = groups[k].sort((a, b) => b.weight_of_nav - a.weight_of_nav), tot = g.reduce((a, r) => a + r.weight_of_nav, 0);
    const longs = g.filter(r => r.weight_of_nav > 0), shorts = g.filter(r => r.weight_of_nav < 0);
    const lg = longs.filter(r => kind(r)[0] === 'Stock').length;
    const cnt = k === 'OVERLAY' ? '' : [lg ? lg + ' stock' + (lg > 1 ? 's' : '') : '', shorts.length ? shorts.length + ' short' + (shorts.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
    html += `<tr><td class="l"><b>${SL[k] || k}</b></td><td class="l muted">${cnt}</td><td></td><td><b>${(tot * 100).toFixed(2)}</b></td></tr>`;
    html += longs.map(r => { const [t, m] = kind(r); n++; return `<tr><td class="l">&nbsp;&nbsp;${String(r.symbol).startsWith('CASH') ? '–' : r.symbol}</td><td class="l muted">${t}</td><td class="l muted">${m}</td><td>${(r.weight_of_nav * 100).toFixed(2)}</td></tr>`; }).join('');
    if (shorts.length) {   // panier short : une ligne, titres listés
      n += shorts.length; const st = shorts.reduce((a, r) => a + r.weight_of_nav, 0);
      const mk = [...new Set(shorts.map(r => kind(r)[1]))];
      html += `<tr><td class="l">&nbsp;&nbsp;Short basket</td><td class="l muted">${shorts.map(r => r.symbol).sort().join(', ')}</td><td class="l muted">${mk.length > 3 ? mk.length + ' markets' : mk.join(', ')}</td><td class="neg">${(st * 100).toFixed(2)}</td></tr>`;
    }
  }
  $('compTable').innerHTML = html;
  $('compTitle').textContent = `Full composition on ${fdate(last.date)}`;
  $('compNote').innerHTML = `${n} lines. Weights below 0.005% of NAV are not shown. File: <a href="holdings/${last.date}.csv">holdings/${last.date}.csv</a>; every published session is listed on the Proofs page.`;
  $('compSec').hidden = false;
}

function renderTrades(tr) {
  if (!tr || !tr.best || !tr.best.length) return;
  const CN = { US: 'United States', JP: 'Japan', IT: 'Italy', DE: 'Germany', NL: 'Netherlands', GR: 'Greece', ES: 'Spain', TW: 'Taiwan', AT: 'Austria', GB: 'United Kingdom',
    NO: 'Norway', DK: 'Denmark', SE: 'Sweden', FI: 'Finland', FR: 'France', CH: 'Switzerland', BE: 'Belgium', PT: 'Portugal', IE: 'Ireland', KR: 'South Korea', AU: 'Australia', HK: 'Hong Kong' };
  const s = tr.summary;
  $('tradeCards').innerHTML = card('Closed trades', s.closed, Object.entries(s.by_engine).map(([k, v]) => `${k} ${v}`).join(' · ')) +
    card('Winning trades', Math.round(s.positive * 100) + '%', 'return above zero') + card('Median trade', pct(s.median, 1), `mean ${pct(s.mean, 1)}`) +
    card('Median holding', s.median_days + ' days', 'buy to sell');
  const head = '<tr><th>#</th><th class="l">Stock</th><th class="l">Market</th><th class="l">Engine</th><th class="l">Bought</th><th class="l">Sold</th><th>Days</th><th>Return</th></tr>';
  const row = (t, i) => `<tr><td>${i + 1}</td><td class="l">${t.ticker}</td><td class="l muted">${CN[t.country] || t.country}</td><td class="l muted">${t.engine}</td><td class="l">${fdate(t.entry)}</td><td class="l">${fdate(t.exit)}</td><td>${t.days}</td><td class="${t.ret < 0 ? 'neg' : 'pos'}">${pct(t.ret, 1)}</td></tr>`;
  $('bestTable').innerHTML = head + tr.best.map(row).join('');
  if (tr.worst && tr.worst.length) { $('worstTable').innerHTML = head + tr.worst.map(row).join(''); $('worstBox').hidden = false; }
  $('tradesNote').textContent = `Window ${fdate(tr.window.start)} to ${fdate(tr.window.end)}. Positions still open, or opened after the freeze, are not listed.`;
  $('tradesSec').hidden = false;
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

// version de recherche FV2 Enhanced (01/01/2027) : page séparée, données data/research.json et data/nav_research.csv
async function pageResearch() {
  const [rj, rn, nav, jr] = await Promise.all([json('data/research.json'), csv('data/nav_research.csv'), csv('data/nav.csv'), csv('data/journal.csv')]);
  if (!rj || !rn.length) { $('status').textContent = 'Research data not available yet.'; return; }
  const lastRun = jr.length ? jr[jr.length - 1] : null;
  $('status').innerHTML = `<span>Data as of ${fdate(rj.as_of)}</span><span>Last session booked ${fdate(rj.series_as_of)}</span><span>FV2 rules frozen ${fdate(rj.freeze)}</span><span>Enhanced design frozen ${fdate(rj.design_frozen)}</span>` +
    (lastRun ? `<span>Last run: ${lastRun.status.toLowerCase()}, published ${lastRun.published_utc} UTC</span>` : '');
  const V = Object.fromEntries(rj.versions.map(v => [v.key, v]));
  const labels = rn.map(r => r.date);
  const flag = Object.fromEntries(nav.map(r => [r.date, r.fv2])), f0 = flag[labels[0]];
  const o1 = baseOpts('Index, 100 = 02/12/2019 (log scale)', true);
  o1.plugins.tooltip.callbacks.label = c => `${c.dataset.label}: ${c.parsed.y == null ? '–' : c.parsed.y.toFixed(1)}`;
  const navCh = new Chart($('navChart'), { type: 'line', data: { labels, datasets: [
    { label: 'FV2 Enhanced', data: [], borderColor: css('--accent'), borderWidth: 2, pointRadius: 0, order: 0 },
    { label: 'FV2 record, unlevered, before fees', data: labels.map(d => flag[d] != null && f0 ? flag[d] / f0 * 100 : null), borderColor: css('--grey'), borderWidth: 1.4, pointRadius: 0, spanGaps: true, order: 1 },
    { label: '€STR', data: rn.map(r => r.estr), borderColor: css('--grey2'), borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, order: 2 }] },
    options: o1, plugins: [{ id: 'freezes', afterDatasetsDraw(chart) {   // deux repères : gel des règles de FV2, conception figée de la version
      const xs = [rj.freeze, rj.design_frozen].map(d => chart.data.labels.indexOf(d)).filter(i => i >= 0).map(i => chart.scales.x.getPixelForValue(i));
      if (!xs.length) return;
      const { top, bottom } = chart.chartArea, c = chart.ctx; c.save(); c.strokeStyle = css('--muted'); c.setLineDash([3, 3]);
      xs.forEach(x => { c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke(); });
      c.setLineDash([]); c.fillStyle = css('--muted'); c.font = '12px sans-serif'; c.textAlign = 'right';
      c.fillText(`FV2 rules frozen ${fdate(rj.freeze)} · design frozen ${fdate(rj.design_frozen)}`, xs[0] - 6, top + 12); c.restore();
    } }] });
  csv('data/indices.csv').then(ix => {
    if (!ix || !ix.length) return;
    const names_ = Object.keys(ix[0]).filter(k => k !== 'date'); if (!names_.length) return;
    const byDate = Object.fromEntries(ix.map(r => [r.date, r]));
    const b0 = n => { const d = labels.find(x => byDate[x] && byDate[x][n] != null); return d ? +byDate[d][n] : null; };
    $('benchSel').innerHTML = '<option value="">none</option>' + names_.map(n => `<option value="${n}">${n}</option>`).join('');
    $('benchPick').hidden = false;
    $('benchSel').addEventListener('change', e => {
      const n = e.target.value; navCh.data.datasets = navCh.data.datasets.filter(d => !d._bench);
      if (n) { const z = b0(n); navCh.data.datasets.push({ _bench: true, label: n, data: labels.map(d => byDate[d] && byDate[d][n] != null && z ? byDate[d][n] / z * 100 : null), borderColor: css('--s2'), borderWidth: 1.2, pointRadius: 0, spanGaps: true, order: 3 }); $('benchSrc').hidden = false; }
      else $('benchSrc').hidden = true;
      navCh.update();
    });
  }).catch(() => {});
  const mk = (id, yt, fmt) => { const o = baseOpts(yt); o.plugins.legend.display = false; o.plugins.tooltip.callbacks.label = c => fmt(c.parsed.y);
    return new Chart($(id), { type: 'line', data: { labels: [], datasets: [{ data: [], borderColor: css('--accent'), borderWidth: 2, pointRadius: 0 }] }, options: o }); };
  const rRet = mk('rollRet', '%', v => v.toFixed(1) + '%'), rSh = mk('rollSharpe', 'Sharpe', v => v.toFixed(2));
  const paint = key => {
    const v = V[key] || V[rj.default], net = !!v.net_of_fees, w = v.windows, b = w.backtest, sf = w.since_freeze, sd = w.since_design;
    const nm = 'FV2 Enhanced' + (net ? ' net' : '');
    $('oos').innerHTML = card('Since the design freeze', sd ? pct(sd.cumulative, 2) : '–', sd ? `${sd.sessions} sessions from ${fdate(sd.start)}` : 'first out-of-sample session: 04/01/2027') +
      card('Drawdown since the design freeze', sd ? pct(sd.max_drawdown, 2, false) : '–', sd ? `current ${pct(sd.current_drawdown, 2, false)}` : '') +
      card('Since the FV2 freeze', pct(sf && sf.cumulative, 2), `${sf ? sf.sessions : 0} sessions from 13/11/2026, first ones backfilled`) +
      card('€STR since the FV2 freeze', pct(sf && sf.cash_cumulative, 2), '');
    $('bt').innerHTML = card('Annualised return', pct(b.annualised, 1), `${fdate(b.start)} to ${fdate(b.end)}`) + card('Volatility', pct(b.volatility, 1, false), 'monthly returns') +
      card('Sharpe over €STR', num(b.sharpe), 'monthly') + card('Maximum drawdown', pct(b.max_drawdown, 2, false), '') + card('Positive months', Math.round(b.positive_months * 100) + '%', `worst month ${pct(b.worst_month, 2)}`);
    $('btGroup').textContent = `Backtest · 02/12/2019 to 13/11/2026 · in-sample for the add-ons · leverage 1.5${net ? ' · net of fees' : ' · before fees'}`;
    navCh.data.datasets[0].data = labels.map((d, i) => rn[i][key]); navCh.data.datasets[0].label = nm; navCh.update();
    rRet.data.labels = v.rolling.map(r => r.month); rRet.data.datasets[0].data = v.rolling.map(r => r.return_12m * 100); rRet.update();
    rSh.data.labels = v.rolling.map(r => r.month); rSh.data.datasets[0].data = v.rolling.map(r => r.sharpe_12m); rSh.update();
    const dd = v.drawdowns || [];
    $('ddTable').innerHTML = '<tr><th>#</th><th class="l">Peak</th><th class="l">Trough</th><th class="l">Back to the peak</th><th>Depth</th><th>Days down</th><th>Days to recover</th></tr>' +
      dd.map((d, i) => `<tr><td>${i + 1}</td><td class="l">${fdate(d.peak)}</td><td class="l">${fdate(d.trough)}</td><td class="l">${d.recovery ? fdate(d.recovery) : 'not yet'}</td><td class="neg">${pct(d.depth, 2, false)}</td><td>${d.days_to_trough}</td><td>${d.days_to_recover == null ? '–' : d.days_to_recover}</td></tr>`).join('');
    $('riskSec').hidden = false;
    const beh = v.behaviour || {};
    $('behTable').innerHTML = `<tr><th class="l">Index, in EUR</th><th>Beta</th><th>Correlation</th><th>Information ratio</th><th>Up capture</th><th>Down capture</th><th>${nm} in index down months</th><th>Positive in those months</th><th>Months</th><th class="l">Window</th></tr>` +
      Object.keys(beh).filter(k => beh[k]).map(k => { const y = beh[k]; return `<tr><td class="l">${k}</td><td>${num(y.beta)}</td><td>${num(y.correlation)}</td><td>${num(y.information_ratio)}</td><td>${pct(y.up_capture, 0, false)}</td><td>${pct(y.down_capture, 0, false)}</td><td>${pct(y.fv2_avg_in_down_months, 2)}</td><td>${pct(y.fv2_positive_in_down_months, 0, false)}</td><td>${y.months}</td><td class="l">${y.start} to ${y.end}</td></tr>`; }).join('');
    const mw = beh['MSCI World'];
    $('behNote').textContent = mw ? `In the ${mw.down_months} months when the MSCI World fell in EUR, ${nm} averaged ${pct(mw.fv2_avg_in_down_months, 2)} and was positive in ${pct(mw.fv2_positive_in_down_months, 0, false)} of them. Mostly backtest, in-sample for the add-ons.` : '';
    const op = v.outperformance && v.outperformance.indices;
    if (op && Object.keys(op).length) {
      const ks = Object.keys(op), pt = x => (x > 0 ? '+' : '') + (x * 100).toFixed(1);
      $('outTable').innerHTML = `<tr><th class="l">Index, in EUR</th><th>${nm}, a year</th><th>Index, a year</th><th>Gap, points a year</th><th class="l">Window</th></tr>` +
        ks.map(k => { const o = op[k]; return `<tr><td class="l">${k}</td><td>${pct(o.fv2_annual, 1)}</td><td>${pct(o.index_annual, 1)}</td><td class="${o.gap_annual < 0 ? 'neg' : 'pos'}">${pt(o.gap_annual)}</td><td class="l muted">${fdate(o.start)} to ${fdate(o.end)}</td></tr>`; }).join('');
      const yrs = [...new Set(ks.flatMap(k => op[k].years.map(y => y.year)))].sort();
      $('outYears').innerHTML = `<tr><th class="l">Index</th>${yrs.map(y => `<th>${y}</th>`).join('')}</tr>` +
        ks.map(k => { const by = Object.fromEntries(op[k].years.map(y => [y.year, y])); return `<tr><td class="l">${k}</td>${yrs.map(y => by[y] ? `<td class="${by[y].gap < 0 ? 'neg' : 'pos'}">${pt(by[y].gap)}${by[y].partial ? '*' : ''}</td>` : '<td>–</td>').join('')}</tr>`; }).join('');
      $('outNote').textContent = `${v.outperformance.source}. * part of a year.`;
      $('outBox').hidden = false;
    }
    const tagOf = p => p === 'SHADOW' ? '<span class="tag live">out of sample</span>' : `<span class="tag">${p.toLowerCase()}</span>`;
    $('annTable').innerHTML = `<tr><th class="l">Year</th><th>${nm}</th><th>Volatility</th><th>Sharpe</th><th>Max drawdown</th><th class="l">Record</th></tr>` +
      v.annual.map(r => `<tr><td class="l">${r.year}${r.year === 2019 ? ' from 02/12' : ''}${r.end.slice(5) !== '12-31' && r.year >= 2026 ? ' to ' + fdate(r.end).slice(0, 5) : ''}</td><td class="${r.fv2 < 0 ? 'neg' : ''}"><b>${pct(r.fv2)}</b></td><td>${pct(r.volatility, 1, false)}</td><td>${num(r.sharpe_daily)}</td><td>${pct(r.max_drawdown, 1, false)}</td><td class="l">${r.phases.map(tagOf).join(' ')}</td></tr>`).join('');
    const by = {}; v.monthly.forEach(r => { const [y, m] = r.month.split('-'); (by[y] = by[y] || {})[+m] = r; });
    const mn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    $('monTable').innerHTML = `<tr><th class="l">Year</th>${mn.map(m => `<th>${m}</th>`).join('')}</tr>` + Object.keys(by).sort().map(y => `<tr><td class="l">${y}</td>${mn.map((_, i) => { const r = by[y][i + 1]; return r ? `<td class="${r.ret < 0 ? 'neg' : ''}" title="${(r.phase || '').toLowerCase()}">${(r.ret * 100).toFixed(1)}${r.phase === 'SHADOW' ? '*' : r.phase === 'BACKFILLED' ? '†' : ''}</td>` : '<td></td>'; }).join('')}</tr>`).join('');
    $('monTitle').textContent = `Monthly returns (%), leverage 1.5${net ? ', net of fees' : ', before fees'}`;
  };
  const want = new URLSearchParams(location.search).get('version');
  const start = V[want] ? want : rj.default;
  $('feeSel').value = start;
  $('feeSel').addEventListener('change', e => { const k = e.target.value; paint(k); const u = new URL(location.href); if (k === rj.default) u.searchParams.delete('version'); else u.searchParams.set('version', k); history.replaceState(null, '', u); });
  paint(start);
}

document.addEventListener('DOMContentLoaded', () => {
  const p = document.body.dataset.page;
  document.querySelectorAll('nav a').forEach(a => { if (a.getAttribute('href') === location.pathname.split('/').pop() || (p === 'overview' && a.getAttribute('href') === 'index.html')) a.classList.add('on'); });
  if (p === 'overview') pageOverview().catch(e => { $('status').textContent = 'Could not load the data: ' + e; });
  if (p === 'overview') json('assets/trades.json').then(renderTrades).catch(e => console.error(e));
  if (p === 'overview') renderComposition().catch(e => console.error(e));
  if (p === 'record') pageRecord().catch(e => console.error(e));
  if (p === 'research') pageResearch().catch(e => { $('status').textContent = 'Could not load the data: ' + e; });
});
