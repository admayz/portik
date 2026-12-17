import { uiLocale } from "./i18n";
/** The weekly summary tab. */
import { useEffect, useState } from "react";
import { AppIcon } from "./components/AppIcon";
import { label, span } from "./UsageView";
import { readWeeks, week, type InputHistory, type UsageHistory } from "./weekly";

const nice = (n: number) => n.toLocaleString(uiLocale());

/** "▲ %12" against the week before; nothing when there is no week before. */
function Change({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return <em className="wk-change">{p === 0 ? "aynı" : `${p > 0 ? "▲" : "▼"} %${Math.abs(p)}`}</em>;
}

export function SummaryView() {
  const [data, setData] = useState<{ usage: UsageHistory; input: InputHistory } | null>(null);
  const [back, setBack] = useState(0); // 0 = the last 7 days, 7 = the week before, ...
  useEffect(() => { readWeeks().then(setData).catch(() => setData({ usage: {}, input: {} })); }, []);
  if (!data) return <div className="cu-view"><div className="cu-muted">Okunuyor…</div></div>;

  const now = week(data.usage, data.input, back);
  const before = week(data.usage, data.input, back + 7);
  const active = now.days.filter((d) => d.secs > 0);
  const busiest = [...active].sort((a, b) => b.secs - a.secs)[0];
  const oldest = Object.keys(data.usage).sort()[0];
  const tallest = Math.max(1, ...now.days.map((d) => d.secs));
  return (
    <div className="cu-view">
      <div className="wk-nav">
        <button disabled={!oldest || now.days[0].day <= oldest} onClick={() => setBack(back + 7)}>‹ Önceki</button>
        <b>{back === 0 ? "Son 7 gün" : `${label(now.days[0].day)} – ${label(now.days[6].day)}`}</b>
        <button disabled={back === 0} onClick={() => setBack(Math.max(0, back - 7))}>Sonraki ›</button>
      </div>
      {now.secs === 0 ? <div className="as-empty">Bu haftada kayıt yok.</div> : (
        <>
          <div className="wk-cards">
            <div><span>Toplam süre</span><b>{span(now.secs)}</b><Change now={now.secs} before={before.secs} /></div>
            <div><span>Günlük ortalama</span><b>{span(Math.round(now.secs / active.length))}</b><em className="wk-change">{active.length} günde</em></div>
            <div><span>Tuş basışı</span><b>{nice(now.keys)}</b><Change now={now.keys} before={before.keys} /></div>
            <div><span>Fare tıklaması</span><b>{nice(now.clicks)}</b><Change now={now.clicks} before={before.clicks} /></div>
          </div>
          <div className="wk-days">
            {now.days.map((d) => (
              <div key={d.day} title={`${label(d.day)}: ${span(d.secs)}`} className={d.day === busiest?.day ? "top" : ""}>
                <i style={{ height: `${Math.max(3, (d.secs / tallest) * 100)}%` }} />
                <span>{new Date(`${d.day}T12:00`).toLocaleDateString(uiLocale(), { weekday: "short" })}</span>
              </div>
            ))}
          </div>
          {busiest && <div className="as-total">En yoğun gün: <b>{label(busiest.day)}</b> ({span(busiest.secs)})</div>}
          <div className="as-mem">
            {now.apps.slice(0, 5).map((a) => (
              <div key={a.path} className="as-mrow">
                <AppIcon path={a.path} name={a.name} size={22} />
                <span className="as-mname">{a.name}</span>
                <i><u style={{ width: `${(a.secs / now.apps[0].secs) * 100}%` }} /></i>
                <b>{span(a.secs)}</b>
                <Change now={a.secs} before={before.apps.find((x) => x.name === a.name)?.secs ?? 0} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
