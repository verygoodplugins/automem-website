import { useEffect, useRef, useState } from 'react';
import history from '../data/benchmark-history.json';
import '../styles/benchmark-history.css';

const lanes: Record<string, string> = {
  core: 'Core', answers: 'Answers', recall: 'Retrieval', graph: 'Graph', lifecycle: 'Lifecycle', mcp: 'MCP',
};
const status: Record<string, string> = {
  merged: 'Merged', measured: 'Measured', open: 'In progress', stopped: 'Set aside',
};
const symbols: Record<string, string> = { merged: '✓', measured: '●', open: '◌', stopped: '×' };
const modes = ['Branches', 'Scores', 'Trace lineage'] as const;
type Mode = typeof modes[number];
type Step = { event: string; id: string; label: string; role: string; parent?: string;
  delta?: string; score?: number; result?: string; why?: string; date?: string; status?: string; refs?: string[][] };
type Family = { id: string; title: string; caption: string; steps: Step[] };
const families: Family[] = history.lineages;
const date = (value: string) => new Date(value + 'T00:00Z').toLocaleDateString('en-US',
  { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// Equal spacing per milestone. Events on the same day can align across branches.
const days: string[] = [];
const occupied = new Set<string>();
const events = history.events.map(e => {
  if (days.at(-1) !== e.date || occupied.has(e.lane)) {
    days.push(e.date);
    occupied.clear();
  }
  occupied.add(e.lane);
  return { ...e, column: days.length - 1 };
});
type Event = typeof events[number];
const event = (id: string) => events.find(e => e.id === id)!;
const lineage = (id: string) => families.find(f => f.steps.some(s => s.event === id));
const number = (raw: string) => {
  const [a, b] = raw.replaceAll(',', '').split('/').map(parseFloat);
  return b ? a / b * 100 : a;
};
type Series = { title: string; bounds: [number, number]; rows: [string, number, number?][]; unit?: string };
const series: Record<string, Series> = {
  graph: { title: 'Graph evidence found', bounds: [0, 100], rows: [['gateway', 0], ['paths', 0], ['authored', 0]] },
  answers: { title: 'LongMemEval-S · answers / recall@5', bounds: [84, 100],
    rows: [['lme-april', 0], ['lme-may', 0], ['lme-june', 0], ['post-merge-baseline', 0]] },
  core: { title: 'LoCoMo full · diagnostic', bounds: [78, 79], rows: [['prefix', 0], ['original', 0]] },
  recall: { title: 'LoCoMo mini · diagnostic', bounds: [80, 92], rows: [['rerank', 0], ['keywords', 1], ['parallel', 2]] },
  lifecycle: { title: 'Replay time saved', bounds: [0, 100], rows: [['batch', 0], ['custom', 0]] },
  mcp: { title: 'Write calls per history', unit: '', bounds: [2, 6], rows: [['inline-tool', 0, 2], ['adoption', 3, 2], ['guidance', 1, 4]] },
  latency: { title: 'Latency · % of control', bounds: [0, 120], rows: [['parallel', 0], ['inline-scan', 1], ['metadata', 1]] },
  beam: { title: 'BEAM · rubric score', bounds: [50, 75], rows: [['amb', 0], ['amb', 1], ['amb', 2], ['amb', 3]] },
};
function measurements(key: string) {
  return series[key].rows.map(([id, index, divisor = 1]) => {
    const e = event(id);
    const metrics = e.metrics!;
    const [label, before, after] = metrics[index];
    const a = before ? number(before) / divisor : 0;
    const b = number(after!) / divisor;
    const values = key === 'answers' ? [b, number(metrics[1][2]!)] :
      key === 'lifecycle' ? [100 * (1 - b / a)] : key === 'latency' ? [100, 100 * b / a] :
      before ? [a, b] : [b];
    const result = values.map(v => Number(v.toFixed(2)) + (series[key].unit ?? '%')).join(key === 'answers' ? ' / ' : ' → ');
    return { e, values, label: key === 'beam' ? label! : e.title, result };
  });
}
type Pick = (e: Event, step?: Step) => void;

function ScoreChart({ name, selected, pick, window }: {
  name: string; selected: Event; pick: Pick; window?: [number, number];
}) {
  const { title, bounds: [lo, hi], unit = '%' } = series[name];
  const all = measurements(name);
  const rows = window ? all.filter(({e}) => e.column >= window[0] && e.column < window[1]) : all;
  const x = (index: number) => window ? (rows[index].e.column - window[0] + .5) * 100 / (window[1] - window[0])
    : (index + .5) * 100 / rows.length;
  const y = (v: number) => 100 - 80 * (v - lo) / (hi - lo);
  const focus = rows.find(r => r.e === selected);
  const paired = name !== 'answers' && rows[0]?.values.length === 2;
  const Point = name === 'beam' ? 'div' : 'button';
  const actions = (e: Event) => name === 'beam' ? {} : { onClick: () => pick(e), 'aria-pressed': e === selected };
  return <div className="bh-plot">
    <div className="bh-flex"><strong>{title}</strong>
      {paired && <span>○ Control &nbsp; ● Test</span>}
      {name === 'answers' && <span>○ Answers &nbsp; ● Recall</span>}
      {name === 'beam' && <span>95% intervals where reported</span>}
      {window && focus && <b>{focus.result}</b>}
    </div>
    {!rows.length ? <button onClick={() => pick(all[0].e)}>Show first measurement →</button> :
      <div className={window ? 'bh-inset' : ''}>
        <div className="bh-field">
          {[lo, (lo + hi) / 2, hi].map(v => <div key={v} className="bh-grid" style={{top: y(v)}}><span>{v}{unit}</span></div>)}
          {name === 'answers' && <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true">
            {[0, 1].map(k => <polyline key={k} strokeDasharray={k ? '4 3' : undefined}
              points={rows.map((r, i) => `${x(i)},${y(r.values[k])}`).join(' ')} />)}
          </svg>}
          {rows.map(({e, values, label, result}, i) =>
            <Point key={i} style={{left: x(i) + '%'}} {...actions(e)} data-lane={e.lane}
              title={label + ' · ' + result} aria-label={label + ' · ' + result}>
              {paired && <i style={{top: Math.min(...values.map(y)), height: Math.abs(y(values[0]) - y(values[1]))}} />}
              {values.map((v, k) => <span className="bh-dot" key={k} style={{top: y(v)}} data-ring={values.length > 1 && !k} />)}
              {!window && <small>{name === 'beam' ? label.slice(5) : date(e.date).split(',')[0]}</small>}
            </Point>)}
        </div>
      </div>}
    {!window && <div className="bh-options">{rows.map(({e, label, result}, i) =>
      <Point key={i} {...actions(e)} data-lane={e.lane}>
        <span>{label}</span><b>{result}{name === 'beam' && e.beamRanges?.[i] ? ' ± ' + e.beamRanges[i] + ' pp' : ''}</b>
      </Point>)}</div>}
  </div>;
}

function Branches({ selected, pick, trace, open, toggle }: {
  selected: Event; pick: Pick; trace?: Family; open: string[]; toggle: (lane: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [capacity, resize] = useState(days.length);
  const [offset, scroll] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const px = matchMedia('(pointer:coarse)').matches ? 44 : 30;
      resize(Math.max(1, Math.min(days.length, Math.floor((entry.contentRect.width - 128) / px))));
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const clamp = (n: number) => Math.min(days.length - capacity, Math.max(0, n));
  const start = selected.column < offset || selected.column >= offset + capacity ?
    clamp(selected.column - Math.floor(capacity / 2)) : clamp(offset);
  useEffect(() => scroll(start), [start]);
  const end = start + capacity;
  const shown = (e: Event) => e.column >= start && e.column < end;
  const x = (n: number) => (n - start + .5) * 100 / capacity;
  const page = (delta: number) => {
    const next = clamp(start + delta * capacity);
    scroll(next);
    pick(events.find(e => e.column === (delta > 0 ? end : start - 1))!);
  };
  const names = Object.keys(lanes);
  const active = new Set(trace?.steps.map(s => s.event));
  const y = (e: Event) => names.indexOf(e.lane) * 48 + 24;
  const ticks = days.slice(start, end).map((d, i) => ({i, d})).filter(({d,i}) => !i || d.slice(0, 7) !== days[start + i - 1].slice(0, 7));
  return <div ref={container}>
    {capacity < days.length && <div className="bh-flex bh-page">
      <button disabled={!start} onClick={() => page(-1)}>← Earlier</button>
      <span>{date(days[start]).split(',')[0]} – {date(days[end - 1]).split(',')[0]}</span>
      <button disabled={end === days.length} onClick={() => page(1)}>Later →</button>
    </div>}
    <div className="bh-timeline">
      <div className="bh-inset bh-months" aria-hidden="true">
        {ticks.map(({i,d}) =>
          <span key={i} style={{left:x(i + ((ticks.find(t => t.i > i)?.i ?? capacity) - i - 1) / 2 + start) + '%'}}>{date(d).slice(0,3)}</span>)}
      </div>
      <div className="bh-inset bh-back" aria-hidden="true">
        <i style={{left: x(selected.column) + '%'}} />
        {ticks.map(({i}) => <b key={i} style={{left:(i * 100 / capacity) + '%'}} />)}
        {trace && <svg viewBox={`0 0 100 ${names.length * 48}`} preserveAspectRatio="none">
          {trace.steps.map(s => {
            const parent = trace.steps.find(p => p.id === s.parent);
            if (!parent || parent.event === s.event) return null;
            const a = event(parent.event), b = event(s.event);
            const mid = (x(a.column) + x(b.column)) / 2 + (a.column === b.column ? 1.5 : 0);
            return <path key={s.id} data-lane={b.lane} d={`M ${x(a.column)} ${y(a)} C ${mid} ${y(a)} ${mid} ${y(b)} ${x(b.column)} ${y(b)}`} />;
          })}
        </svg>}
      </div>
      {names.map(lane => {
        const points = events.filter(e => e.lane === lane);
        const expanded = !trace && open.includes(lane);
        return <div data-lane={lane} key={lane}>
          <div className="bh-track">
            {trace ? <strong>{lanes[lane]}</strong> :
              <button onClick={() => {
                toggle(lane);
                const scores = measurements(lane);
                if (!expanded && !scores.some(r => shown(r.e))) pick(scores[0].e);
              }} aria-expanded={expanded}><span aria-hidden="true">{expanded ? '⌄' : '›'}</span> {lanes[lane]}</button>}
            <div className="bh-rail" onKeyDown={ev => {
              if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
              ev.preventDefault();
              const node = ev.target as HTMLElement;
              const next = ev.key === 'ArrowLeft' ? node.previousElementSibling : node.nextElementSibling;
              if (next instanceof HTMLButtonElement) next.focus();
            }}>
              <i style={{left: x(points[0].column) + '%', right: 100 - x(points.at(-1)!.column) + '%', opacity: trace ? .2 : .85}} />
              {points.filter(shown).map(e => <button key={e.id}
                tabIndex={e === (selected.lane === lane ? selected : points.find(shown)) ? 0 : -1} style={{left:x(e.column)+'%'}}
                title={e.title} aria-label={`${date(e.date)} · ${e.title} · ${status[e.status]}`}
                aria-pressed={selected === e} data-faded={!!trace && !active.has(e.id)} onClick={() => pick(e)}>
                <span data-state={e.status}>{symbols[e.status]}</span>
              </button>)}
            </div>
          </div>
          {expanded && <ScoreChart name={lane} selected={selected} pick={pick} window={[start, end]} />}
        </div>;
      })}
    </div>
    <div className="bh-key">{Object.entries(status).map(([id,label]) => <span key={id}>{symbols[id]} {label}</span>)}</div>
  </div>;
}

function Tree({ family, active, pick }: { family: Family; active: string; pick: Pick }) {
  const branch = (parent?: string): React.ReactNode => {
    const children = family.steps.filter(s => s.parent === parent);
    return children.length > 0 && <ul>{children.map(s => {
      const e = event(s.event);
      const state = s.status ?? e.status;
      return <li key={s.id}>
        <button data-lane={e.lane} aria-pressed={s.id === active} onClick={() => pick(e, s)}>
          <span><span aria-hidden="true">{symbols[state]} </span>{s.label}
            <small>{date(s.date ?? e.date)} · {s.role} · {status[state]}</small>
          </span>
          <b>{s.result ?? s.score + '%'}{s.delta && <small>{s.delta}</small>}</b>
        </button>
        {branch(s.id)}
      </li>;
    })}</ul>;
  };
  return <div className="bh-tree"><p>{family.caption}</p>{branch()}</div>;
}

export default function BenchmarkHistory() {
  const [selected, select] = useState(event('gateway'));
  const [mode, view] = useState<Mode>('Branches');
  const [variant, setVariant] = useState<Step>();
  const [open, expand] = useState(['graph']);
  const [comparison, compare] = useState('graph');
  const tracing = mode === 'Trace lineage';
  const family = lineage(selected.id);
  const showing = tracing ? variant : undefined;
  const details = showing?.id !== selected.id ? showing : undefined;
  const state = details?.status ?? selected.status;
  const metrics = details ? [] : selected.metrics;
  const paired = metrics?.some(m => m[1] !== null);
  const headings: Record<string, string[]> = {
    links: ['Linked', 'Removed'], guidance: ['Original', 'Revised'],
    abstain: ['0.30', '0.35'], 'precision-context-pruning': ['Full', 'Pruned'],
  };
  const columns = paired ? headings[selected.id] ?? ['Before', 'After'] : ['Result'];
  const sequence = tracing && family ? family.steps : mode === 'Scores' ?
    Array.from(new Set(measurements(comparison).map(r => r.e))) : events;
  const position = sequence.findIndex(item => item.id === (showing?.id ?? selected.id));

  useEffect(() => {
    function restore() {
      const [prefix, id, step] = location.hash.split('/');
      const e = events.find(item => item.id === id);
      if (prefix !== '#history' || !e) return;
      const s = lineage(id)?.steps.find(item => item.event === id && item.id === step);
      select(e);
      setVariant(s);
      view(s ? 'Trace lineage' : 'Branches');
      expand([e.lane]);
      document.getElementById('history')?.scrollIntoView();
    }
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, []);

  function pick(e: Event, step?: Step, next = mode) {
    select(e);
    view(next);
    const trace = next === 'Trace lineage' ? step ?? lineage(e.id)?.steps.find(s => s.id === e.id) : undefined;
    setVariant(trace);
    window.history.replaceState(null, '', '#history/' + e.id + (trace ? '/' + trace.id : ''));
  }
  function move(delta: number) {
    const item = sequence[position + delta];
    if (item) 'event' in item ? pick(event(item.event), item) : pick(item);
  }
  function scores(key: string) {
    const rows = measurements(key);
    compare(key);
    pick(rows.find(r => r.e === selected)?.e ?? rows[0].e, undefined, 'Scores');
  }
  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === 'Scores') {
      scores(Object.keys(series).find(k => series[k].rows.some(([id]) => id === selected.id)) ?? selected.lane);
    } else {
      if (next === 'Branches' && !open.includes(selected.lane)) expand([...open, selected.lane]);
      pick(selected, undefined, next);
    }
  }

  return <div className="bh" data-lane={selected.lane}>
    <a className="sr-only focus:not-sr-only" href="#experiment" onClick={ev => {
      ev.preventDefault();
      document.getElementById('experiment')?.focus();
    }}>Skip to selected experiment</a>
    <div className="bh-flex bh-toolbar">
      <div role="group" aria-label="History view">
        {modes.map(name => <button key={name} onClick={() => switchMode(name)} aria-pressed={name === mode}>{name}</button>)}
      </div>
      {tracing ? <select aria-label="Choose a lineage" value={family?.id ?? ''} onChange={ev => {
        const f = families.find(group => group.id === ev.target.value)!;
        pick(event(f.steps.find(s => s.event === s.id)!.event));
      }}>
        {!family && <option value="">Choose a lineage</option>}
        {families.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
      </select> : mode === 'Scores' ?
        <select aria-label="Choose scores" value={comparison} onChange={ev => scores(ev.target.value)}>
          {Object.entries(series).map(([k,s]) => <option key={k} value={k}>{s.title}</option>)}
        </select> :
        <select aria-label="Jump to experiment" value={selected.id} onChange={ev => pick(event(ev.target.value))}>
          {events.map(e => <option key={e.id} value={e.id}>{date(e.date)} · {e.title}</option>)}
        </select>}
    </div>
    {mode === 'Scores' ? <ScoreChart name={comparison} selected={selected} pick={pick} /> :
      <Branches selected={selected} pick={pick} trace={tracing ? family : undefined}
        open={open} toggle={k => expand(open.includes(k) ? open.filter(l => l !== k) : [...open, k])} />}
    {tracing && (family ? <Tree family={family} active={showing?.id ?? selected.id} pick={pick} /> :
      <p className="p-4">No documented lineage for this milestone.</p>)}
    <div className="bh-flex bh-nav">
      <strong>{status[state]} · {lanes[selected.lane]} · {date(details?.date ?? selected.date)}</strong>
      {!tracing && family && <button onClick={() => switchMode('Trace lineage')}>Trace {family.steps.length} steps ↗</button>}
      <div>
        <button aria-label="Previous experiment" disabled={position <= 0} onClick={() => move(-1)}>←</button>
        {position + 1} / {sequence.length}
        <button aria-label="Next experiment" disabled={position >= sequence.length - 1} onClick={() => move(1)}>→</button>
      </div>
    </div>
    <div className="bh-detail" id="experiment" tabIndex={-1} aria-live="polite" aria-atomic="true">
      <div>
        <h3>{details?.label ?? selected.title}</h3>
        <p>{details?.why ?? selected.why}</p>
        <small>{details ? family?.caption : selected.scope}</small>
        <div className="bh-links">{(details?.refs ?? selected.refs).map(([label,url]) =>
          <a key={url} href={url === 'https://automem.ai/benchmarks/' ? '#results' : url}>{label}</a>)}</div>
      </div>
      {metrics?.length ? <table>
        <caption className="sr-only">{selected.title}</caption>
        <thead><tr><th>Measure</th>{columns.map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{metrics.map(([label, a, b]) =>
          <tr key={label}><th scope="row">{label}</th>{paired && <td>{a ?? '—'}</td>}<td>{b}</td></tr>)}</tbody>
      </table> : details && <strong>{details.result ?? details.score + '%'} {details.delta}</strong>}
    </div>
    {!details && selected.related.length > 0 && <div className="bh-related">Related
      {selected.related.map(id => <button key={id} onClick={() => {
        pick(event(id), undefined, 'Branches');
        expand([event(id).lane]);
      }}>{event(id).title}</button>)}
    </div>}
  </div>;
}
