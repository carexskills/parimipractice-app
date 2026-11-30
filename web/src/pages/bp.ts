// Blood-pressure trend card (canvas chart + hover tooltip + data-points layer + readings table). Used by Vitals and the provider chart.
import { cx, $, R, api, load, lineChart, fmtDate } from '../core';
import { onLeave } from '../app';

// ---------- Blood-pressure trend (canvas + DOM data layer) ----------
export function bpCard(host: HTMLElement, patientId?: string) {
  const ids = R('canvas', 'table', 'h');
  load(host, () => api('GET', `/vitals/history${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ''}`), (d: any) => {
    host.innerHTML = `<section class="${cx('card')}" aria-labelledby="${ids.h}"><div class="${cx('cardhead')}"><h3 id="${ids.h}">Blood pressure</h3><span class="${cx('muted small')}">Last 12 months · mmHg</span></div><div class="${cx('pad')}">
      <canvas class="${cx('chart')}" id="${ids.canvas}" data-testid="vitals-chart"></canvas><p class="${cx('muted small')}">Hover the chart to see each reading.</p>
      <div class="${cx('tablewrap')}"><table class="${cx('table')}" aria-label="Blood pressure readings" id="${ids.table}"><thead><tr><th>Date</th><th>Blood pressure</th><th>Pulse</th></tr></thead><tbody>${[...d.items].reverse().map((x: any) => `<tr><td>${fmtDate(x.date)}</td><td><b>${x.systolic}/${x.diastolic}</b> mmHg</td><td>${x.pulse} bpm</td></tr>`).join('')}</tbody></table></div></div></section>`;
    const draw = () => { const c = $(ids.canvas) as HTMLCanvasElement; if (c) lineChart(c, [{ label: 'Systolic', color: '#c2410c', values: d.items.map((x: any) => x.systolic) }, { label: 'Diastolic', color: '#0e7c86', values: d.items.map((x: any) => x.diastolic) }], d.items.map((x: any) => x.date.slice(5)), { unit: 'mmHg' }); };
    requestAnimationFrame(draw); const onR = () => draw(); window.addEventListener('resize', onR); onLeave(() => window.removeEventListener('resize', onR));
  });
}
