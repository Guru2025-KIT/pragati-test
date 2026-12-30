import { useEffect, useState } from 'react'
import axios from 'axios'
import { Num, toast } from './ui'
import { KIND_TEXT } from './Activity'

const C = { ok:'#12b76a', bad:'#7a5af8', skip:'#f04438', late:'#f79009', blue:'#2563eb', grey:'#98a2b3' }
const KC = { TAB_SWITCH:'#f79009', FULLSCREEN_EXIT:'#2563eb', BLOCKED_ACTION:'#7a5af8', AUTO_SUBMIT:'#f04438' }
const pct = (n, d) => d ? Math.round(100 * n / d) : 0
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0
const r1 = n => Math.round(n * 10) / 10
const shade = v => v >= 70 ? C.ok : v >= 40 ? C.blue : C.skip
const LABEL = { ok:'Correct', bad:'Incorrect', skip:'Unattempted' }
const CATS = [['all', 'All attempts'], ['regular', 'Regularly completed'], ['flag', 'Malpractice / auto-submitted']]
const slug = s => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
const stamp = iso => new Date(iso).toLocaleString()

const Donut = ({ parts }) => { const total = parts.reduce((a, p) => a + p.value, 0); let acc = 0
  return <div className="donut"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" fill="none" stroke="#eef0f4" strokeWidth="18" />
    {total > 0 && parts.map(p => { const len = 276.46 * p.value / total; const el = <circle key={p.label} cx="60" cy="60" r="44" fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${len} ${276.46 - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)"><title>{p.label}: {p.value}</title></circle>; acc += len; return el })}
    <text x="60" y="65" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0b2559">{total}</text></svg>
    <ul>{parts.map(p => <li key={p.label}><i style={{ background:p.color }} />{p.label}: <b>{p.value}</b> ({pct(p.value, total)}%)</li>)}</ul></div> }
const VBars = ({ data, onPick, active }) => { const max = Math.max(1, ...data.map(d => d.value))
  return <div className="vb">{data.map((d, i) => <div className={'col' + (onPick ? ' click' : '') + (active === i ? ' act' : '')} key={d.label} onClick={() => onPick?.(i)} title={`${d.label}: ${d.value}`}><b>{d.value}</b><div className="bar"><i style={{ height:100 * d.value / max + '%', background:d.color || C.blue }} /></div><span>{d.label}</span></div>)}</div> }
const HBars = ({ data, unit = '%', max, onPick, active }) => data.length ? <div>{data.map(d => <div className={'hb' + (onPick ? ' click' : '') + (active === d.label ? ' act' : '')} key={d.label} onClick={() => onPick?.(d)}><span title={d.label}>{d.label}</span>
  <div className="track"><i style={{ width:Math.min(100, Math.max(0, max ? 100 * d.value / max : d.value)) + '%', background:d.color || shade(d.value) }} /></div><b>{d.value}{unit}</b></div>)}</div> : <p className="mute">No data for the selected filters.</p>

export default function Results({ quiz, auth }) {
  const [data, setData] = useState(), [tab, setTab] = useState('class'), [cat, setCat] = useState('all'), [pass, setPass] = useState(40), [pick, setPick] = useState(''), [sort, setSort] = useState('score')
  const [band, setBand] = useState(null), [qf, setQf] = useState(null), [job, setJob] = useState(null)
  const [f, setF] = useState({ branch:'', division:'', status:'Submitted', find:'' })
  useEffect(() => {
    setData(); setPick('')
    const url = `/api/admin/quizzes/${quiz.id}`
    Promise.all([axios.get(url + '/results', auth), axios.get(url + '/questions', auth), axios.get('/api/admin/activity', { ...auth, params:{ quizId:quiz.id } })])
      .then(([r, q, l]) => setData({ rows:r.data, qs:q.data, log:l.data }))
      .catch(() => { setData({ rows:[], qs:[], log:[], failed:true }); toast.err('Could not load results for this quiz') })
  }, [quiz.id])
  useEffect(() => {   // print only after the report layout has been drawn
    if (!job) return
    const old = document.title, done = () => setJob(null)
    document.title = job.title
    window.addEventListener('afterprint', done)
    const t = setTimeout(() => window.print(), 600)
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); document.title = old }
  }, [job])
  if (!data) return <p>Loading results…</p>
  if (data.failed) return <div className="alert">Could not load results for this quiz.</div>

  const { qs, log } = data, total = qs.length * quiz.marks
  const flagged = r => r.violations > 0 || r.fullscreenExits > 0 || (r.blockedActions || 0) > 0 || /Tab-switch/.test(r.submitReason || '')
  const all = data.rows.map(r => ({ ...r, flag:flagged(r), p:Math.max(0, pct(r.score, total)), mins:r.submittedAt ? r1((Date.parse(r.submittedAt) - Date.parse(r.startedAt)) / 60000) : null }))
  const opts = k => [...new Set(all.map(r => r[k]).filter(Boolean))].sort()
  const derive = c => { const rows = all.filter(r => (c === 'all' || (c === 'flag') === r.flag) && (!f.branch || r.branch === f.branch) && (!f.division || r.division === f.division) && (f.status === 'All' || r.submittedAt)
      && `${r.name} ${r.prn} ${r.rollNo}`.toLowerCase().includes(f.find.toLowerCase()))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'time' ? (a.mins ?? 1e9) - (b.mins ?? 1e9) : b.score - a.score)
    return { rows, done:rows.filter(r => r.submittedAt) } }
  const counts = Object.fromEntries(CATS.map(([k]) => [k, derive(k).rows.length]))
  const d = derive(cat)
  const me = d.done.find(r => String(r.id) === pick) || d.done[0]

  const right = (r, q) => r.answers[q.id] === q.correct
  const status = (r, q) => !r.answers[q.id] ? 'skip' : right(r, q) ? 'ok' : 'bad'
  const late = (r, q) => (r.timedOutIds || []).includes(q.id)
  const acc = (list, rs) => pct(rs.reduce((n, r) => n + list.filter(q => right(r, q)).length, 0), rs.length * list.length)
  const sections = [...new Set(qs.map(q => q.section).filter(Boolean))]
  const group = (k, done) => opts(k).map(v => ({ label:v, value:Math.round(avg(done.filter(r => r[k] === v).map(r => r.p))) })).filter(x => done.some(r => r[k] === x.label))
  const filterText = [f.branch && 'Branch ' + f.branch, f.division && 'Division ' + f.division, f.find && 'Search "' + f.find + '"', f.status === 'All' ? 'Including in-progress' : 'Submitted only'].filter(Boolean).join(' | ')
  const eventsOf = id => log.filter(e => e.attemptId === id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  const cell = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'
  const csv = (name, head, body) => { const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([[head, ...body].map(x => x.map(cell).join(',')).join('\n')], { type:'text/csv' })); a.download = name; a.click(); toast.ok('Report downloaded: ' + name) }
  const HEAD = ['Name', 'PRN', 'Roll', 'Branch', 'Division', 'Score', 'Percent', 'Correct', 'Wrong', 'Unattempted', 'Minutes', 'Tab switches', 'Full-screen exits', 'Blocked actions', 'Ended by', 'Category', 'Status', 'Recorded events']
  const line = r => [r.name, r.prn, r.rollNo, r.branch, r.division, r.score, r.p, r.correct, r.wrong, r.unattempted, r.mins, r.violations, r.fullscreenExits, r.blockedActions || 0, r.submitReason || '',
    r.flag ? 'Malpractice / auto-submitted' : 'Regular', r.submittedAt ? 'Submitted' : 'In progress', eventsOf(r.id).map(e => `${KIND_TEXT[e.kind] || e.kind} (${stamp(e.at)})`).join('; ')]
  const classCsv = c => csv(`${slug(quiz.name)}-${c === 'all' ? 'all-attempts' : c === 'flag' ? 'malpractice-attempts' : 'regular-attempts'}.csv`, HEAD, derive(c).rows.map(line))
  const studentCsv = r => csv(`${slug(r.prn)}-report.csv`, ['Question', 'Section', 'Text', 'Chosen', 'Correct', 'Result', 'Time exceeded'],
    (r.questionOrder || '').split(',').map(id => qs.find(q => q.id === +id)).filter(Boolean).map((q, i) => [i + 1, q.section, q.text, r.answers[q.id] || '', q.correct, LABEL[status(r, q)], late(r, q) ? 'Yes' : 'No']))
  const printClass = c => { if (!derive(c).rows.length) return toast.warn('There are no attempts in this category for the current filters'); setJob({ scope:'class', cat:c, title:`${quiz.name} ${CATS.find(x => x[0] === c)[1]} report` }) }
  const printStudent = r => setJob({ scope:'student', id:r.id, title:`${quiz.name} ${r.name} report` })

  const eventTable = evs => evs.length ? <div className="scroll"><table><thead><tr><th>Time</th><th>Student</th><th>PRN</th><th>Event</th></tr></thead><tbody>
    {evs.map(e => <tr key={e.id}><td>{stamp(e.at)}</td><td>{e.name}</td><td>{e.prn}</td><td>{KIND_TEXT[e.kind] || e.kind}</td></tr>)}</tbody></table></div> : <p className="mute">No malpractice events were recorded.</p>

  const classBody = (dd, print) => {
    const { rows, done } = dd
    const shown = !print && band !== null ? rows.filter(r => r.submittedAt && r.p >= band * 10 && (r.p < band * 10 + 10 || band === 9)) : rows
    const tot = k => done.reduce((n, r) => n + r[k], 0)
    const dist = Array.from({ length:10 }, (_, i) => ({ label:`${i * 10}-${i * 10 + 10}`, value:done.filter(r => r.p >= i * 10 && (r.p < i * 10 + 10 || i === 9)).length }))
    const ids = new Set(rows.map(r => r.id)), evs = log.filter(e => ids.has(e.attemptId))
    const byKind = Object.keys(KIND_TEXT).map(k => ({ label:KIND_TEXT[k], value:evs.filter(e => e.kind === k).length, color:KC[k] }))
    const nFlag = done.filter(r => r.flag).length
    const cards = [['Attempts', rows.length], ['Completed', done.length], ['Average score', r1(avg(done.map(r => r.score)))], ['Average %', Math.round(avg(done.map(r => r.p))) + '%'],
      ['Highest', done.length ? Math.max(...done.map(r => r.score)) : '-'], ['Lowest', done.length ? Math.min(...done.map(r => r.score)) : '-'],
      ['Pass %', pct(done.filter(r => r.p >= pass).length, done.length) + '%'], ['Avg time (min)', r1(avg(done.map(r => r.mins)))], ['Flagged attempts', nFlag]]
    const q = !print && qf !== null ? qs[qf] : null
    const pickBranch = x => setF({ ...f, branch:f.branch === x.label ? '' : x.label }), pickDiv = x => setF({ ...f, division:f.division === x.label ? '' : x.label })
    return <>
      <div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{print ? v : <Num v={v} />}</b></div>)}</div>
      <div className="charts">
        <div className="card"><h3>Score distribution</h3><VBars data={dist} onPick={print ? null : i => setBand(band === i ? null : i)} active={print ? null : band} />{!print && <p className="mute">Click a bar to list only those students.</p>}</div>
        <div className="card"><h3>Overall answer outcome</h3><Donut parts={[{ label:'Correct', value:tot('correct'), color:C.ok }, { label:'Incorrect', value:tot('wrong'), color:C.bad }, { label:'Unattempted', value:tot('unattempted'), color:C.skip }]} /></div>
        <div className="card"><h3>Attempt integrity</h3><Donut parts={[{ label:'Regularly completed', value:done.length - nFlag, color:C.ok }, { label:'Malpractice / auto-submitted', value:nFlag, color:C.skip }]} /></div>
        <div className="card"><h3>Malpractice events by type</h3><HBars data={byKind} unit="" max={Math.max(1, ...byKind.map(x => x.value))} /></div>
        <div className="card"><h3>Question-wise accuracy</h3>{print ? <HBars data={qs.map((x, i) => ({ label:`Q${i + 1} ${x.text.slice(0, 28)}`, value:acc([x], done) }))} />
          : <div className="box"><HBars data={qs.map((x, i) => ({ label:`Q${i + 1} ${x.text.slice(0, 28)}`, value:acc([x], done) }))} onPick={x => setQf(qf === +x.label.slice(1).split(' ')[0] - 1 ? null : +x.label.slice(1).split(' ')[0] - 1)} active={qf !== null ? `Q${qf + 1} ${qs[qf].text.slice(0, 28)}` : null} /></div>}
          <p className="mute">Green 70%+ (easy), blue 40-69%, red under 40% (hard).{!print && ' Click a question for its answer breakdown.'}</p></div>
        {sections.length > 0 && <div className="card"><h3>Section-wise accuracy</h3><HBars data={sections.map(s => ({ label:s, value:acc(qs.filter(x => x.section === s), done) }))} /></div>}
        <div className="card"><h3>Average % by branch</h3><HBars data={group('branch', done)} onPick={print ? null : pickBranch} active={f.branch} />{!print && <p className="mute">Click a branch to filter.</p>}</div>
        <div className="card"><h3>Average % by division</h3><HBars data={group('division', done)} onPick={print ? null : pickDiv} active={f.division} /></div>
        <div className="card"><h3>Top 5 performers</h3>{done.slice(0, 5).map((r, i) => <p key={r.id}>{i + 1}. {r.name} ({r.prn}): {r.score} marks, {r.p}%</p>)}{!done.length && <p className="mute">No submissions match the filters.</p>}</div>
      </div>
      {q && <div className="card"><div className="row" style={{ justifyContent:'space-between' }}><h3>Q{qf + 1}: {q.text}</h3><button className="btn sm" onClick={() => setQf(null)}>Close</button></div>
        <HBars unit="%" data={['A', 'B', 'C', 'D'].map(o => ({ label:`Option ${o}: ${q['abcd'['ABCD'.indexOf(o)]]}${q.correct === o ? ' (correct)' : ''}`, value:pct(done.filter(r => r.answers[q.id] === o).length, done.length), color:q.correct === o ? C.ok : C.bad }))
          .concat([{ label:'Not attempted', value:pct(done.filter(r => !r.answers[q.id]).length, done.length), color:C.skip }])} /></div>}
      <h3 style={{ marginTop:18 }}>Students {!print && band !== null && <span className="pill blue">Score band {band * 10}-{band * 10 + 10}% <button className="link" onClick={() => setBand(null)}>clear</button></span>} <span className="mute">({shown.length})</span></h3>
      <div className={print ? '' : 'scroll tall'}><table><thead><tr>{(print ? ['Name', 'PRN', 'Branch', 'Div', 'Score', '%', 'Correct', 'Wrong', 'Unatt.', 'Time', 'Tab sw.', 'FS exits', 'Blocked', 'Ended by'] : ['Name', 'PRN', 'Roll', 'Branch', 'Div', 'Score', '%', 'Correct', 'Wrong', 'Unattempted', 'Time (min)', 'Integrity', 'Ended by']).map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {shown.map(r => print ? <tr key={r.id}><td>{r.name}</td><td>{r.prn}</td><td>{r.branch}</td><td>{r.division}</td><td>{r.score}</td><td>{r.p}%</td><td>{r.correct}</td><td>{r.wrong}</td><td>{r.unattempted}</td><td>{r.mins ?? ''}</td><td>{r.violations}</td><td>{r.fullscreenExits}</td><td>{r.blockedActions || 0}</td><td>{r.submitReason || (r.submittedAt ? '' : 'In progress')}</td></tr>
          : <tr key={r.id} style={{ cursor:r.submittedAt ? 'pointer' : 'default' }} onClick={() => { if (r.submittedAt) { setPick(String(r.id)); setTab('student') } }}>
          <td>{r.name}</td><td>{r.prn}</td><td>{r.roll || r.rollNo}</td><td>{r.branch}</td><td>{r.division}</td><td>{r.score}</td><td>{r.p}%</td><td>{r.correct}</td><td>{r.wrong}</td><td>{r.unattempted}</td><td>{r.mins ?? ''}</td>
          <td>{r.flag ? <span className="pill red" title={`${r.violations} tab switches, ${r.fullscreenExits} full-screen exits, ${r.blockedActions || 0} blocked actions`}>Flagged</span> : <span className="pill green">Clear</span>}</td><td>{r.submitReason || (r.submittedAt ? '' : 'In progress')}</td></tr>)}
        {!shown.length && <tr><td colSpan="14" className="mute">No attempts match the current selection.</td></tr>}</tbody></table></div>
      {print && evs.length > 0 && <><h3 style={{ marginTop:18 }}>Malpractice activity log</h3>{eventTable(evs)}</>}</>
  }

  const studentBody = (dd, print, m) => { if (!m) return <p className="mute">No submitted students match the filters.</p>
    const { done } = dd
    const rank = [...done].sort((a, b) => b.score - a.score).findIndex(r => r.score === m.score) + 1
    const seq = (m.questionOrder || '').split(',').map(id => qs.find(q => q.id === +id)).filter(Boolean)
    const classAvg = Math.round(avg(done.map(r => r.p)))
    const cards = [['Score', `${m.score} / ${total}`], ['Percentage', m.p + '%'], ['Class rank', `${rank || '-'} of ${done.length}`], ['Class average', classAvg + '%'], ['Time taken', m.mins + ' min'], ['Tab switches', m.violations], ['Full-screen exits', m.fullscreenExits], ['Blocked actions', m.blockedActions || 0], ['Ended by', m.submitReason || '-']]
    const evs = eventsOf(m.id)
    return <>
      <h3>{m.name} <span className="mute">({m.prn}, {m.branch} {m.division}, roll {m.rollNo})</span> {m.flag ? <span className="pill red">Flagged</span> : <span className="pill green">Clear</span>}</h3>
      <div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{print ? v : <Num v={v} />}</b></div>)}</div>
      <div className="charts">
        <div className="card"><h3>Answer outcome</h3><Donut parts={[{ label:'Correct', value:m.correct, color:C.ok }, { label:'Incorrect', value:m.wrong, color:C.bad }, { label:'Unattempted', value:m.unattempted, color:C.skip }]} /></div>
        <div className="card"><h3>Performance vs class average</h3>
          <HBars data={[{ label:'Overall: student', value:m.p, color:C.blue }, { label:'Overall: class', value:classAvg, color:C.grey },
            ...sections.flatMap(s => { const l = qs.filter(q => q.section === s); return [{ label:`${s}: student`, value:pct(l.filter(q => right(m, q)).length, l.length), color:C.blue }, { label:`${s}: class`, value:acc(l, done), color:C.grey }] })]} /></div>
        <div className="card"><h3>Integrity log</h3>{evs.length ? <ul className={print ? '' : 'box'}>{evs.map(e => <li key={e.id}>{new Date(e.at).toLocaleTimeString()}: {KIND_TEXT[e.kind] || e.kind}</li>)}</ul> : <p className="mute">No violations were recorded.</p>}</div>
        <div className="card" style={{ gridColumn:'1 / -1' }}><h3>Question-wise status (in the order this student saw them)</h3>
          <div className="qgrid">{seq.map((q, i) => <span key={q.id} className={'qg ' + status(m, q) + (late(m, q) ? ' late' : '')} title={`Q${i + 1}: ${LABEL[status(m, q)]}${late(m, q) ? ', time exceeded' : ''}`}>{i + 1}</span>)}</div>
          <div className="legend"><span><i className="dot" style={{ background:C.ok }} />Correct</span><span><i className="dot" style={{ background:C.bad }} />Incorrect</span><span><i className="dot" style={{ background:C.skip }} />Unattempted</span><span><i className="dot" style={{ background:C.late }} />Orange ring: time limit exceeded</span></div>
          <div className={print ? '' : 'scroll tall'} style={{ marginTop:12 }}><table><thead><tr><th>#</th><th>Section</th><th>Question</th><th>Chosen</th><th>Correct</th><th>Result</th></tr></thead><tbody>
            {seq.map((q, i) => <tr key={q.id}><td>{i + 1}</td><td>{q.section}</td><td style={{ whiteSpace:'normal' }}>{q.text}</td><td>{m.answers[q.id] || '-'}</td><td>{q.correct}</td>
              <td><span style={{ color:C[status(m, q)], fontWeight:700 }}>{LABEL[status(m, q)]}</span>{late(m, q) && <span style={{ color:C.late, fontWeight:700 }}> | Time exceeded</span>}</td></tr>)}</tbody></table></div></div>
      </div></>
  }

  const report = job && (() => {
    const dd = job.scope === 'class' ? derive(job.cat) : derive('all'), m = job.scope === 'student' ? all.find(r => r.id === job.id) : null
    return <div className="print-report">
      <div className="pr-head"><img src="/logo-mark.png" alt="" height="44" /><div><h1>{quiz.name}</h1>
        <p>{job.scope === 'class' ? `Class performance report: ${CATS.find(x => x[0] === job.cat)[1]}` : 'Individual student report'} | Generated {new Date().toLocaleString()}{job.scope === 'class' && ` | Filters: ${filterText}`} | Pragati Test</p></div></div>
      {job.scope === 'class' ? classBody(dd, true) : studentBody(dd, true, m)}</div>
  })()

  return <>
    <section className="screen-only" style={{ marginTop:12 }}>
      <div className="row" style={{ justifyContent:'space-between' }}><h2>Results: {quiz.name}</h2>
        <div className="row">{tab === 'class' ? <><button className="btn" onClick={() => printClass(cat)}>Download PDF report</button><button className="btn" onClick={() => classCsv(cat)}>Download CSV</button></>
          : me && <><button className="btn" onClick={() => printStudent(me)}>Download PDF report</button><button className="btn" onClick={() => studentCsv(me)}>Download CSV</button></>}</div></div>
      <div className="tabs"><button className={'btn' + (tab === 'class' ? ' on' : '')} onClick={() => setTab('class')}>Class performance</button><button className={'btn' + (tab === 'student' ? ' on' : '')} onClick={() => setTab('student')}>Individual student</button></div>
      <div className="catbar">{CATS.map(([k, l]) => <button key={k} className={'cat ' + k + (cat === k ? ' on' : '')} onClick={() => { setCat(k); setBand(null) }}>{l}<small>{counts[k]}</small></button>)}</div>
      <div className="card filters" style={{ marginTop:12 }}>{[['branch', 'Branch'], ['division', 'Division']].map(([k, l]) => <label className="f" key={k}>{l}<select value={f[k]} onChange={e => setF({ ...f, [k]:e.target.value })}><option value="">All</option>{opts(k).map(x => <option key={x}>{x}</option>)}</select></label>)}
        <label className="f">Show<select value={f.status} onChange={e => setF({ ...f, status:e.target.value })}><option>Submitted</option><option>All</option></select></label>
        <label className="f">Search<input placeholder="Name, PRN, roll" value={f.find} onChange={e => setF({ ...f, find:e.target.value })} /></label>
        <label className="f">Sort table by<select value={sort} onChange={e => setSort(e.target.value)}><option value="score">Score</option><option value="name">Name</option><option value="time">Time</option></select></label>
        <label className="f">Pass mark (%)<input type="number" value={pass} onChange={e => setPass(+e.target.value)} /></label>
        {tab === 'student' && <label className="f">Student<select value={me?.id ?? ''} onChange={e => setPick(e.target.value)}>{d.done.map(r => <option key={r.id} value={r.id}>{r.name} ({r.prn})</option>)}</select></label>}</div>
      <div className="card"><h3>Download category reports</h3><p className="mute">Each report uses the branch, division and search filters above, and includes only that category.</p>
        <div className="grid">{CATS.map(([k, l]) => <div className="rep" key={k}><b>{l}</b><span className="mute">{counts[k]} attempts</span><div className="row"><button className="btn sm" onClick={() => printClass(k)}>PDF</button><button className="btn sm" onClick={() => classCsv(k)}>CSV</button></div></div>)}</div></div>
      {tab === 'class' ? classBody(d, false) : studentBody(d, false, me)}
    </section>
    {report}
  </>
}
