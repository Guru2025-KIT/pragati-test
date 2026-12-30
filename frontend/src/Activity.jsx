import { useEffect, useState } from 'react'
import axios from 'axios'
import { Num, toast } from './ui'

export const KIND_TEXT = { TAB_SWITCH:'Switched tab or window', FULLSCREEN_EXIT:'Exited full screen', BLOCKED_ACTION:'Tried copy, paste or a blocked shortcut', AUTO_SUBMIT:'Quiz auto-submitted: tab-switch limit exceeded', AWAY_TIMEOUT:'Quiz auto-submitted: away from the quiz window for over 30 seconds' }
const PILL = { TAB_SWITCH:'orange', FULLSCREEN_EXIT:'blue', BLOCKED_ACTION:'purple', AUTO_SUBMIT:'red', AWAY_TIMEOUT:'red' }
const cell = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'

export default function Activity({ auth, list, ver }) {
  const [rows, setRows] = useState(null), [quizId, setQuizId] = useState(''), [kind, setKind] = useState(''), [find, setFind] = useState('')
  useEffect(() => {
    axios.get('/api/admin/activity', { ...auth, params:quizId ? { quizId } : {} }).then(r => setRows(r.data))
      .catch(() => { setRows([]); toast.err('Could not load the activity log') })
  }, [quizId, ver])
  if (!rows) return <p>Loading activity log…</p>
  const shown = rows.filter(r => (!kind || r.kind === kind) && `${r.name} ${r.prn} ${r.rollNo} ${r.quiz}`.toLowerCase().includes(find.toLowerCase()))
  const students = new Set(rows.map(r => r.attemptId)).size
  const download = () => {
    const head = ['Time', 'Student', 'PRN', 'Roll', 'Branch', 'Division', 'Quiz', 'Event']
    const body = shown.map(r => [new Date(r.at).toLocaleString(), r.name, r.prn, r.rollNo, r.branch, r.division, r.quiz, KIND_TEXT[r.kind] || r.kind])
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[head, ...body].map(x => x.map(cell).join(',')).join('\n')], { type:'text/csv' }))
    a.download = 'malpractice-activity-log.csv'; a.click(); toast.ok('Activity log downloaded')
  }
  return <>
    <div className="row" style={{ justifyContent:'space-between' }}><h2>Malpractice activity log</h2><button className="btn" onClick={download} disabled={!shown.length}>Download CSV</button></div>
    <p className="mute">Every tab switch, full-screen exit, blocked shortcut and automatic submission is recorded with a time stamp. New events appear here automatically and stay available after a quiz ends.</p>
    <div className="stats">
      <button className={'stat click' + (!kind ? ' act' : '')} onClick={() => setKind('')}><span>All events</span><b><Num v={rows.length} /></b><small>{students} students involved</small></button>
      {Object.entries(KIND_TEXT).map(([k, t]) => <button key={k} className={'stat click' + (kind === k ? ' act' : '')} onClick={() => setKind(kind === k ? '' : k)}><span>{t}</span><b><Num v={rows.filter(r => r.kind === k).length} /></b><small>Filter →</small></button>)}
    </div>
    <div className="card filters"><label className="f">Quiz<select value={quizId} onChange={e => setQuizId(e.target.value)}><option value="">All quizzes</option>{list.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
      <label className="f">Search<input placeholder="Student, PRN, roll, quiz" value={find} onChange={e => setFind(e.target.value)} /></label></div>
    <div className="scroll tall"><table><thead><tr><th>Time</th><th>Student</th><th>PRN</th><th>Branch / Div</th><th>Quiz</th><th>Event</th></tr></thead><tbody>
      {shown.map(r => <tr key={r.id}><td>{new Date(r.at).toLocaleString()}</td><td>{r.name}</td><td>{r.prn}</td><td>{r.branch} {r.division}</td><td>{r.quiz}</td>
        <td><span className={'pill ' + (PILL[r.kind] || 'gray')}>{KIND_TEXT[r.kind] || r.kind}</span></td></tr>)}
      {!shown.length && <tr><td colSpan="6" className="mute">No malpractice events recorded for this selection.</td></tr>}</tbody></table></div>
  </>
}
