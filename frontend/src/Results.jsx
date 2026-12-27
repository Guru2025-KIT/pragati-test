import { useEffect, useState } from 'react'
import axios from 'axios'

const C = { ok:'#12b76a', bad:'#7a5af8', skip:'#f04438', late:'#f79009', blue:'#2563eb', grey:'#98a2b3' }
const pct = (n, d) => d ? Math.round(100 * n / d) : 0
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0
const r1 = n => Math.round(n * 10) / 10
const shade = v => v >= 70 ? C.ok : v >= 40 ? C.blue : C.skip
const LABEL = { ok:'Correct', bad:'Incorrect', skip:'Unattempted' }

const KIND = { TAB_SWITCH:'Tab switch', FULLSCREEN_EXIT:'Left full screen', BLOCKED_ACTION:'Blocked copy/paste/shortcut' }
const Events = ({ id, auth }) => { const [ev, setEv] = useState([]); useEffect(() => { axios.get(`/api/admin/attempts/${id}/events`, auth).then(r => setEv(r.data)).catch(() => setEv([])) }, [id])
  return ev.length ? <ul className="box">{ev.map(e => <li key={e.id}>{new Date(e.happenedAt).toLocaleTimeString()}: {KIND[e.kind] || e.kind}</li>)}</ul> : <p className="mute">No violations were recorded.</p> }
const Donut = ({ parts }) => { const total = parts.reduce((a, p) => a + p.value, 0); let acc = 0
  return <div className="donut"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" fill="none" stroke="#eef0f4" strokeWidth="18" />
    {total > 0 && parts.map(p => { const len = 276.46 * p.value / total; const el = <circle key={p.label} cx="60" cy="60" r="44" fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${len} ${276.46 - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)" />; acc += len; return el })}
    <text x="60" y="65" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0b2559">{total}</text></svg>
    <ul>{parts.map(p => <li key={p.label}><i style={{ background:p.color }} />{p.label}: <b>{p.value}</b> ({pct(p.value, total)}%)</li>)}</ul></div> }
const VBars = ({ data }) => { const max = Math.max(1, ...data.map(d => d.value))
  return <div className="vb">{data.map(d => <div className="col" key={d.label}><b>{d.value}</b><div className="bar"><i style={{ height:100 * d.value / max + '%', background:d.color || C.blue }} /></div><span>{d.label}</span></div>)}</div> }
const HBars = ({ data, unit = '%' }) => data.length ? <div>{data.map(d => <div className="hb" key={d.label}><span title={d.label}>{d.label}</span>
  <div className="track"><i style={{ width:Math.min(100, Math.max(0, d.value)) + '%', background:d.color || shade(d.value) }} /></div><b>{d.value}{unit}</b></div>)}</div> : <p className="mute">No data for the selected filters.</p>

export default function Results({ quiz, auth }) {
  const [data, setData] = useState(), [tab, setTab] = useState('class'), [pass, setPass] = useState(40), [pick, setPick] = useState(''), [sort, setSort] = useState('score')
  const [f, setF] = useState({ branch:'', division:'', status:'Submitted', find:'' })
  useEffect(() => {
    setData(); setPick('')
    const url = `/api/admin/quizzes/${quiz.id}`
    Promise.all([axios.get(url + '/results', auth), axios.get(url + '/questions', auth)]).then(([r, q]) => setData({ rows:r.data, qs:q.data })).catch(() => setData({ rows:[], qs:[], failed:true }))
  }, [quiz.id])
  if (!data) return <p>Loading results…</p>
  if (data.failed) return <div className="alert">Could not load results for this quiz.</div>

  const { qs } = data, total = qs.length * quiz.marks
  const all = data.rows.map(r => ({ ...r, p:Math.max(0, pct(r.score, total)), mins:r.submittedAt ? r1((Date.parse(r.submittedAt) - Date.parse(r.startedAt)) / 60000) : null }))
  const opts = k => [...new Set(all.map(r => r[k]).filter(Boolean))].sort()
  const rows = all.filter(r => (!f.branch || r.branch === f.branch) && (!f.division || r.division === f.division) && (f.status === 'All' || r.submittedAt)
    && `${r.name} ${r.prn} ${r.rollNo}`.toLowerCase().includes(f.find.toLowerCase()))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'time' ? (a.mins ?? 1e9) - (b.mins ?? 1e9) : b.score - a.score)
  const done = rows.filter(r => r.submittedAt)
  const right = (r, q) => r.answers[q.id] === q.correct
  const status = (r, q) => !r.answers[q.id] ? 'skip' : right(r, q) ? 'ok' : 'bad'
  const late = (r, q) => (r.timedOutIds || []).includes(q.id)
  const acc = (list, rs) => pct(rs.reduce((n, r) => n + list.filter(q => right(r, q)).length, 0), rs.length * list.length)
  const sections = [...new Set(qs.map(q => q.section).filter(Boolean))]
  const group = k => opts(k).map(v => ({ label:v, value:Math.round(avg(done.filter(r => r[k] === v).map(r => r.p))) })).filter(d => done.some(r => r[k] === d.label))
  const filterText = [f.branch && 'Branch ' + f.branch, f.division && 'Division ' + f.division, f.find && 'Search "' + f.find + '"', f.status === 'All' ? 'Including in-progress' : 'Submitted only'].filter(Boolean).join(' | ')
  const me = done.find(r => String(r.id) === pick) || done[0]

  const cell = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'
  const csv = (name, head, body) => { const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([[head, ...body].map(x => x.map(cell).join(',')).join('\n')], { type:'text/csv' })); a.download = name; a.click() }
  const printPdf = () => { const t = document.title; document.title = `${quiz.name} ${tab === 'class' ? 'class' : me?.name} report`; window.print(); document.title = t }
  const sel = (k, label, list) => <label className="f">{label}<select value={f[k]} onChange={e => setF({ ...f, [k]:e.target.value })}><option value="">All</option>{list.map(x => <option key={x}>{x}</option>)}</select></label>

  const classTab = () => { const tot = k => done.reduce((n, r) => n + r[k], 0), dist = Array.from({ length:10 }, (_, i) => ({ label:`${i * 10}-${i * 10 + 10}`, value:done.filter(r => r.p >= i * 10 && (r.p < i * 10 + 10 || i === 9)).length }))
    const cards = [['Attempts', rows.length], ['Completed', done.length], ['Average score', r1(avg(done.map(r => r.score)))], ['Average %', Math.round(avg(done.map(r => r.p))) + '%'],
      ['Highest', done.length ? Math.max(...done.map(r => r.score)) : '-'], ['Lowest', done.length ? Math.min(...done.map(r => r.score)) : '-'],
      ['Pass %', pct(done.filter(r => r.p >= pass).length, done.length) + '%'], ['Avg time (min)', r1(avg(done.map(r => r.mins)))]]
    return <>
      <div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="charts">
        <div className="card"><h3>Score distribution (students per % band)</h3><VBars data={dist} /></div>
        <div className="card"><h3>Overall answer outcome</h3><Donut parts={[{ label:'Correct', value:tot('correct'), color:C.ok }, { label:'Incorrect', value:tot('wrong'), color:C.bad }, { label:'Unattempted', value:tot('unattempted'), color:C.skip }]} /></div>
        <div className="card"><h3>Question-wise accuracy</h3><div className="box"><HBars data={qs.map((q, i) => ({ label:`Q${i + 1} ${q.text.slice(0, 28)}`, value:acc([q], done) }))} /></div>
          <p className="mute">Green 70%+ (easy), blue 40-69%, red under 40% (hard).</p></div>
        {sections.length > 0 && <div className="card"><h3>Section-wise accuracy</h3><HBars data={sections.map(s => ({ label:s, value:acc(qs.filter(q => q.section === s), done) }))} /></div>}
        <div className="card"><h3>Average % by branch</h3><HBars data={group('branch')} /></div>
        <div className="card"><h3>Average % by division</h3><HBars data={group('division')} /></div>
        <div className="card"><h3>Top 5 performers</h3>{done.slice(0, 5).map((r, i) => <p key={r.id}>{i + 1}. {r.name} ({r.prn}): {r.score} marks, {r.p}%</p>)}{!done.length && <p className="mute">No submissions match the filters.</p>}</div>
      </div>
      <h3 style={{ marginTop:18 }}>Students</h3>
      <div className="scroll tall"><table><thead><tr>{['Name', 'PRN', 'Roll', 'Branch', 'Div', 'Score', '%', 'Correct', 'Wrong', 'Unattempted', 'Time (min)', 'Status', 'Ended by'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {rows.map(r => <tr key={r.id} style={{ cursor:r.submittedAt ? 'pointer' : 'default' }} onClick={() => { if (r.submittedAt) { setPick(String(r.id)); setTab('student') } }}>
          <td>{r.name}</td><td>{r.prn}</td><td>{r.rollNo}</td><td>{r.branch}</td><td>{r.division}</td><td>{r.score}</td><td>{r.p}%</td><td>{r.correct}</td><td>{r.wrong}</td><td>{r.unattempted}</td><td>{r.mins ?? ''}</td><td>{r.submittedAt ? 'Submitted' : 'In progress'}</td><td>{r.submitReason || ''}</td></tr>)}</tbody></table></div></>
  }

  const studentTab = () => { if (!me) return <p className="mute">No submitted students match the filters.</p>
    const rank = [...done].sort((a, b) => b.score - a.score).findIndex(r => r.score === me.score) + 1
    const seq = (me.questionOrder || '').split(',').map(id => qs.find(q => q.id === +id)).filter(Boolean)
    const classAvg = Math.round(avg(done.map(r => r.p)))
    const cards = [['Score', `${me.score} / ${total}`], ['Percentage', me.p + '%'], ['Class rank', `${rank} of ${done.length}`], ['Class average', classAvg + '%'], ['Time taken', me.mins + ' min'], ['Tab switches', me.violations], ['Full-screen exits', me.fullscreenExits], ['Blocked actions', me.blockedActions || 0], ['Ended by', me.submitReason || '-']]
    return <>
      <h3>{me.name} <span className="mute">({me.prn}, {me.branch} {me.division}, roll {me.rollNo})</span></h3>
      <div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="charts">
        <div className="card"><h3>Answer outcome</h3><Donut parts={[{ label:'Correct', value:me.correct, color:C.ok }, { label:'Incorrect', value:me.wrong, color:C.bad }, { label:'Unattempted', value:me.unattempted, color:C.skip }]} /></div>
        <div className="card"><h3>Performance vs class average</h3>
          <HBars data={[{ label:'Overall: student', value:me.p, color:C.blue }, { label:'Overall: class', value:classAvg, color:C.grey },
            ...sections.flatMap(s => { const l = qs.filter(q => q.section === s); return [{ label:`${s}: student`, value:pct(l.filter(q => right(me, q)).length, l.length), color:C.blue }, { label:`${s}: class`, value:acc(l, done), color:C.grey }] })]} /></div>
        <div className="card"><h3>Integrity log</h3><Events id={me.id} auth={auth} /></div>
        <div className="card" style={{ gridColumn:'1 / -1' }}><h3>Question-wise status (in the order this student saw them)</h3>
          <div className="qgrid">{seq.map((q, i) => <span key={q.id} className={'qg ' + status(me, q) + (late(me, q) ? ' late' : '')} title={`Q${i + 1}: ${LABEL[status(me, q)]}${late(me, q) ? ', time exceeded' : ''}`}>{i + 1}</span>)}</div>
          <div className="legend"><span><i className="dot" style={{ background:C.ok }} />Correct</span><span><i className="dot" style={{ background:C.bad }} />Incorrect</span><span><i className="dot" style={{ background:C.skip }} />Unattempted</span><span><i className="dot" style={{ background:C.late }} />Orange ring: time limit exceeded</span></div>
          <div className="scroll tall" style={{ marginTop:12 }}><table><thead><tr><th>#</th><th>Section</th><th>Question</th><th>Chosen</th><th>Correct</th><th>Result</th></tr></thead><tbody>
            {seq.map((q, i) => <tr key={q.id}><td>{i + 1}</td><td>{q.section}</td><td style={{ whiteSpace:'normal' }}>{q.text}</td><td>{me.answers[q.id] || '-'}</td><td>{q.correct}</td>
              <td><span style={{ color:C[status(me, q)], fontWeight:700 }}>{LABEL[status(me, q)]}</span>{late(me, q) && <span style={{ color:C.late, fontWeight:700 }}> | Time exceeded</span>}</td></tr>)}</tbody></table></div></div>
      </div></>
  }

  return <section style={{ marginTop:12 }}>
    <div className="printonly"><h2>{quiz.name}: {tab === 'class' ? 'class performance report' : 'student report'}</h2><p>Generated {new Date().toLocaleString()} | Filters: {filterText} | Pragati Test</p></div>
    <div className="row noprint" style={{ justifyContent:'space-between' }}><h2>Results: {quiz.name}</h2>
      <div className="row"><button className="btn" onClick={printPdf}>Download PDF report</button>
        {tab === 'class' ? <button className="btn" onClick={() => csv('class-results.csv', ['Name', 'PRN', 'Roll', 'Branch', 'Division', 'Score', 'Percent', 'Correct', 'Wrong', 'Unattempted', 'Minutes', 'Status'], rows.map(r => [r.name, r.prn, r.rollNo, r.branch, r.division, r.score, r.p, r.correct, r.wrong, r.unattempted, r.mins, r.submittedAt ? 'Submitted' : 'In progress']))}>Download CSV</button>
          : me && <button className="btn" onClick={() => csv(`${me.prn}-report.csv`, ['Question', 'Section', 'Text', 'Chosen', 'Correct', 'Result', 'Time exceeded'], (me.questionOrder || '').split(',').map(id => qs.find(q => q.id === +id)).filter(Boolean).map((q, i) => [i + 1, q.section, q.text, me.answers[q.id] || '', q.correct, LABEL[status(me, q)], late(me, q) ? 'Yes' : 'No']))}>Download CSV</button>}</div></div>
    <div className="tabs noprint"><button className={'btn' + (tab === 'class' ? ' on' : '')} onClick={() => setTab('class')}>Class performance</button><button className={'btn' + (tab === 'student' ? ' on' : '')} onClick={() => setTab('student')}>Individual student</button></div>
    <div className="card filters noprint">{sel('branch', 'Branch', opts('branch'))}{sel('division', 'Division', opts('division'))}
      <label className="f">Show<select value={f.status} onChange={e => setF({ ...f, status:e.target.value })}><option>Submitted</option><option>All</option></select></label>
      <label className="f">Search<input placeholder="Name, PRN, roll" value={f.find} onChange={e => setF({ ...f, find:e.target.value })} /></label>
      <label className="f">Sort table by<select value={sort} onChange={e => setSort(e.target.value)}><option value="score">Score</option><option value="name">Name</option><option value="time">Time</option></select></label>
      <label className="f">Pass mark (%)<input type="number" value={pass} onChange={e => setPass(+e.target.value)} /></label>
      {tab === 'student' && <label className="f">Student<select value={me?.id ?? ''} onChange={e => setPick(e.target.value)}>{done.map(r => <option key={r.id} value={r.id}>{r.name} ({r.prn})</option>)}</select></label>}</div>
    {tab === 'class' ? classTab() : studentTab()}
  </section>
}