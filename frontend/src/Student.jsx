import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { AnimatedBg, Header, msg } from './ui'

const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') }
const when = iso => new Date(iso).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })
const ST = { ok:'Correct', bad:'Incorrect', skip:'Unattempted' }
const COL = { ok:'#12b76a', bad:'#7a5af8', skip:'#f04438', late:'#f79009' }
function Submitted({ result: r, error }) {
  const pct = (n, d) => d ? Math.round(100 * n / d) : 0
  const tot = r ? r.correct + r.wrong + r.unattempted : 0
  const parts = r ? [['Correct', r.correct, COL.ok], ['Incorrect', r.wrong, COL.bad], ['Unattempted', r.unattempted, COL.skip]] : []
  let acc = 0
  return <>
    <div className="card center"><div className="tick">✓</div><h2>Quiz submitted</h2>
      <p className="mute">{r ? `${r.name} (${r.prn}), ${r.quiz}` : 'Your responses have been recorded.'}</p>{r?.endedBy && <p className="mute">Ended by: {r.endedBy}</p>}
      <div className="row noprint" style={{ justifyContent:'center' }}>{r && <button className="btn primary" onClick={() => window.print()}>Download result (PDF)</button>}</div></div>
    {error && !r && <div className="alert">{error}</div>}{!r && !error && <div className="card center">Loading your result…</div>}
    {r && <>
      <div className="stats">{[['Score', `${r.score} / ${r.totalMarks}`], ['Percentage', Math.max(0, pct(r.score, r.totalMarks)) + '%'], ['Correct', r.correct], ['Incorrect', r.wrong], ['Unattempted', r.unattempted], ['Time taken', r.minutes + ' min']]
        .map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="charts">
        <div className="card"><h3>Answer outcome</h3><div className="donut"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" fill="none" stroke="#eef0f4" strokeWidth="18" />
          {tot > 0 && parts.map(([l, v, c]) => { const len = 276.46 * v / tot; const el = <circle key={l} cx="60" cy="60" r="44" fill="none" stroke={c} strokeWidth="18" strokeDasharray={`${len} ${276.46 - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)" />; acc += len; return el })}
          <text x="60" y="65" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0b2559">{tot}</text></svg>
          <ul>{parts.map(([l, v, c]) => <li key={l}><i style={{ background:c }} />{l}: <b>{v}</b></li>)}</ul></div></div>
        {r.sections.length > 0 && <div className="card"><h3>Section-wise performance</h3>{r.sections.map(s => <div className="hb" key={s.name}><span title={s.name}>{s.name}</span>
          <div className="track"><i style={{ width:pct(s.correct, s.total) + '%', background:'#2563eb' }} /></div><b>{s.correct}/{s.total}</b></div>)}</div>}</div>
      {r.detailsVisible ? <div className="card"><h3>Question-wise review</h3>
        <div className="qgrid">{r.questions.map(q => <span key={q.number} className={'qg ' + q.status + (q.late ? ' late' : '')} title={ST[q.status] + (q.late ? ', time exceeded' : '')}>{q.number}</span>)}</div>
        <div className="legend"><span><i className="dot" style={{ background:COL.ok }} />Correct</span><span><i className="dot" style={{ background:COL.bad }} />Incorrect</span><span><i className="dot" style={{ background:COL.skip }} />Unattempted</span><span><i className="dot" style={{ background:COL.late }} />Orange ring: time limit exceeded</span></div>
        <div className="scroll tall" style={{ marginTop:12 }}><table><thead><tr><th>#</th><th>Question</th><th>Your answer</th><th>Correct answer</th><th>Result</th></tr></thead><tbody>
          {r.questions.map(q => <tr key={q.number}><td>{q.number}</td><td style={{ whiteSpace:'normal' }}>{q.section && <span className="badge">{q.section}</span>}{q.text}<br /><small className="mute">A. {q.A} | B. {q.B} | C. {q.C} | D. {q.D}</small></td>
            <td>{q.chosen || '-'}</td><td>{q.correct}</td><td><b style={{ color:COL[q.status] }}>{ST[q.status]}</b>{q.late && <b style={{ color:COL.late }}> | Time exceeded</b>}</td></tr>)}</tbody></table></div></div>
        : <div className="note">Correct answers and the question-wise review will be available after {new Date(r.detailsAt).toLocaleString()}, once the quiz has closed for everyone. Download your result now, or keep this tab open and refresh it then.</div>}</>}
  </>
}
const Shell = ({ children }) => <><AnimatedBg light /><Header /><main className="page">{children}</main></>

export default function Student() {
  const { code } = useParams(), key = 'attempt-' + code
  const [info, setInfo] = useState(), [form, setForm] = useState({}), [step, setStep] = useState('form')
  const [token, setToken] = useState(sessionStorage.getItem(key) || localStorage.getItem(key)), [s, setS] = useState()
  const [review, setReview] = useState(false), [result, setResult] = useState(), [ack, setAck] = useState(false), [error, setError] = useState(''), [modal, setModal] = useState()
  const [full, setFull] = useState(!!document.fullscreenElement)
  const last = useRef(0), blocked = useRef(0), latest = useRef(), asked = useRef(0), [, setTick] = useState(0), [toast, setToast] = useState('')
  latest.current = s

  const send = async (op, body = {}) => {
    try {
      const { data } = await axios.post(`/api/attempts/${token}/${op}`, body, { timeout:8000 })
      const qEnd = Date.now() + data.questionLeft * 1000, tEnd = Date.now() + data.totalLeft * 1000
      setS(old => old?.submitted || (!data.submitted && old?.number > data.number) ? old : { ...data, qEnd, tEnd })
      setError('')
      if (data.submitted && document.fullscreenElement) document.exitFullscreen()
      return data
    } catch (e) { setError(msg(e)) }
  }
  useEffect(() => { axios.get('/api/public/' + code).then(r => setInfo(r.data)).catch(e => setError(msg(e))) }, [code])
  useEffect(() => { if (token) send('state') }, [token])

  useEffect(() => {   // clock-driven: moves on by itself when a timer ends, retries after a dropped request
    if (!token) return
    const id = setInterval(() => {
      const c = latest.current
      setTick(n => n + 1)
      if (c && !c.submitted && Date.now() >= Math.min(c.qEnd, c.tEnd) && Date.now() - asked.current > 2000) { asked.current = Date.now(); send('state') }
      else if (!c && Date.now() - asked.current > 3000) { asked.current = Date.now(); send('state') }
    }, 250)
    return () => clearInterval(id)
  }, [token])

  useEffect(() => {
    if (!token) return
    const away = async () => {
      if (Date.now() - last.current < 1500) return   // blur and visibility fire together
      last.current = Date.now()
      const d = await send('switch')
      if (d && !d.submitted) setModal({ title:'Tab switch detected', text:`Violation ${d.violations} of ${d.maxSwitches} allowed. ${d.maxSwitches - d.violations} remaining. Going over the limit submits your quiz automatically.` })
    }
    const vis = () => document.hidden && away()
    const fs = () => { setFull(!!document.fullscreenElement); if (!document.fullscreenElement) send('fullscreen') }
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', vis); document.addEventListener('fullscreenchange', fs)
    return () => { window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fs) }
  }, [token])

  useEffect(() => {   // deterrent: copy, paste, right-click, print and developer shortcuts are blocked and recorded
    if (!token || !s || s.submitted) return
    const block = e => { e.preventDefault(); if (Date.now() - blocked.current > 1500) { blocked.current = Date.now(); send('blocked'); setToast('That action is disabled during the quiz and has been recorded.'); setTimeout(() => setToast(''), 2500) } }
    const keys = e => { const k = e.key.toLowerCase(); if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'p', 's', 'u'].includes(k)) || (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(k))) block(e) }
    const evs = ['contextmenu', 'copy', 'cut', 'paste', 'dragstart']
    evs.forEach(n => document.addEventListener(n, block)); document.addEventListener('keydown', keys)
    return () => { evs.forEach(n => document.removeEventListener(n, block)); document.removeEventListener('keydown', keys) }
  }, [token, !!s, s?.submitted])
  useEffect(() => {   // after submission, fetch this student's own result
    if (!s?.submitted || !token) return
    sessionStorage.setItem(key, token); localStorage.removeItem(key)   // a new tab or window starts fresh for the next student
    if (!result) axios.get(`/api/attempts/${token}/result`).then(r => setResult(r.data)).catch(e => setError(msg(e)))
  }, [s?.submitted])
  const goFull = () => document.documentElement.requestFullscreen?.().catch(() => setError('Full screen was blocked'))
  const details = () => {
    if (['name','rollNo','prn','branch','division'].some(k => !form[k]?.trim())) return setError('Please fill in all fields')
    if (info.needsCode && !form.accessCode?.trim()) return setError('Enter the quiz access code given by your faculty')
    setError(''); setStep('camera')
  }
  const camera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video:true })
      stream.getTracks().forEach(t => t.stop())      // permission check only, nothing is recorded
      setError(''); setStep('rules')
    } catch { setError('Camera permission was denied. Allow camera access in your browser settings, then try again.') }
  }
  const start = async () => {
    if (!document.documentElement.requestFullscreen) return setError('This browser does not support full screen. Use a desktop or Android browser.')
    try {
      await document.documentElement.requestFullscreen(); setFull(true)
      const { data } = await axios.post(`/api/public/${code}/start`, form)
      localStorage.setItem(key, data.token); setToken(data.token)
    } catch (e) { setError(msg(e)); if (document.fullscreenElement) document.exitFullscreen() }
  }
  const err = error && <div className="alert">{error}</div>

  if (s?.submitted) return <Shell><Submitted result={result} error={error} /></Shell>

  if (token) {
    if (!s) return <Shell><div className="card center">Restoring your attempt…{err}</div></Shell>
    const q = s.question, left = end => Math.max(0, Math.ceil((end - Date.now()) / 1000)), ql = left(s.qEnd), tl = left(s.tEnd)
    const normal = s.mode === 'NORMAL', pal = s.palette || []
    const cnt = (...k) => pal.filter(x => k.includes(x)).length
    const unanswered = s.count - cnt('ok', 'markedAns')
    const submit = () => setModal({ title:'Submit quiz?', text:(normal && unanswered ? `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. ` : '') + 'You cannot change your answers after submitting.', confirm:() => send('submit') })
    const go = i => { setReview(false); send('goto', { index:i }) }
    return <div className="exam">
      <AnimatedBg light />
      <Header><span className="chip">{s.quiz}</span><span className="chip">{s.student}</span><span className={'timer' + (tl <= 300 ? ' low' : '')}>{clock(tl)}</span></Header>
      <div className="exam-body">
        {normal && review ? <section className="card"><h2>Review your answers</h2>
          <div className="stats">{[['Answered', cnt('ok', 'markedAns')], ['Not answered', unanswered], ['Marked for review', cnt('marked', 'markedAns')], ['Not visited', cnt('new')]].map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
          <p className="mute">Select a question number to go back and change your answer. Nothing is final until you submit.</p>
          <div className="pal big">{pal.map((p, i) => <button key={i} className={'pn ' + p} onClick={() => go(i)}>{i + 1}</button>)}</div>
          <div className="legend"><span><i className="dot" style={{ background:'#12b76a' }} />Answered</span><span><i className="dot" style={{ background:'#f04438' }} />Not answered</span><span><i className="dot" style={{ background:'#7a5af8' }} />Marked for review</span><span><i className="dot" style={{ background:'#98a2b3' }} />Not visited</span></div>
          <div className="q-foot"><button className="btn" onClick={() => setReview(false)}>Back to questions</button><button className="btn danger" onClick={submit}>Submit quiz</button></div></section>
        : <section className="card">
          <div className="q-head"><div>{s.section && <span className="badge">{s.section}</span>}<b>Question {s.number}</b> <span className="mute">of {s.count}</span>{normal && s.marked && <span className="pill purple" style={{ marginLeft:8 }}>Marked for review</span>}</div>
            {!normal && <span className={'timer sm' + (ql <= 10 ? ' low' : '')}>Question time {clock(ql)}</span>}</div>
          <h2 className="q-text">{q.text}</h2>
          {['A','B','C','D'].map(o => <button key={o} className={'opt' + (s.selected === o ? ' on' : '')} onClick={() => send(normal ? 'answer' : 'select', { questionId:q.id, answer:o })}><span className="key">{o}</span>{q[o]}</button>)}
          {normal ? <div className="q-foot"><div className="row"><button className="btn" disabled={s.number === 1} onClick={() => go(s.number - 2)}>← Previous</button>
              <button className="btn" disabled={!s.selected} onClick={() => send('clear', { questionId:q.id })}>Clear response</button>
              <button className={'btn mark' + (s.marked ? ' on' : '')} onClick={() => send('mark', { questionId:q.id })}>{s.marked ? '★ Marked for review' : '☆ Mark for review'}</button></div>
              <button className="btn primary" onClick={() => s.number === s.count ? setReview(true) : go(s.number)}>{s.number === s.count ? 'Review & submit' : 'Next →'}</button></div>
            : <div className="q-foot"><span className="mute">You cannot return to a question once you move on.</span>
              <button className="btn primary" disabled={!s.selected} onClick={() => send('next', { questionId:q.id, answer:s.selected })}>{s.number === s.count ? 'Save and finish' : 'Save and next'}</button></div>}
          {err}
        </section>}
        <aside>
          <div className="card"><h4>Time remaining</h4><div className={'big' + (tl <= 300 ? ' low' : '')}>{clock(tl)}</div></div>
          <div className="card"><h4>{normal ? 'Questions' : 'Progress'}</h4>
            {normal ? <div className="pal">{pal.map((p, i) => <button key={i} className={'pn ' + p + (i + 1 === s.number && !review ? ' cur' : '')} onClick={() => go(i)}>{i + 1}</button>)}</div>
              : <div className="pal">{Array.from({ length:s.count }, (_, i) => <span key={i} className={'pn' + (i + 1 < s.number ? ' ' + (s.history?.[i] || 'ok') : i + 1 === s.number ? ' cur' : '')}>{i + 1}</span>)}</div>}
            {normal ? <div className="legend"><span><i className="dot" style={{ background:'#12b76a' }} />Answered</span><span><i className="dot" style={{ background:'#f04438' }} />Not answered</span><span><i className="dot" style={{ background:'#7a5af8' }} />Marked</span><span><i className="dot" style={{ background:'#98a2b3' }} />Not visited</span></div>
              : <div className="legend"><span><i className="dot" style={{ background:'#12b76a' }} />Answered</span><span><i className="dot" style={{ background:'#f04438' }} />Unattempted</span><span><i className="dot" style={{ background:'#f79009' }} />Time exceeded</span><span><i className="dot" style={{ background:'#2563eb' }} />Current</span></div>}</div>
          <div className="card"><h4>Tab switches</h4><b>{s.violations}</b> of {s.maxSwitches} used</div>
          {normal && <button className="btn block" style={{ marginBottom:10 }} onClick={() => setReview(true)}>Review answers</button>}
          <button className="btn danger block" onClick={submit}>Submit quiz</button>
        </aside>
      </div>
      {toast && <div className="toast">{toast}</div>}
      {modal && <div className="overlay"><div className="modal"><h3>{modal.title}</h3><p>{modal.text}</p><div className="row">
        {modal.confirm && <button className="btn" onClick={() => setModal()}>Cancel</button>}
        <button className={'btn ' + (modal.confirm ? 'danger' : 'primary')} onClick={() => { modal.confirm?.(); setModal() }}>{modal.confirm ? 'Yes, submit' : 'OK'}</button></div></div></div>}
      {!full && <div className="overlay" style={{ zIndex:60 }}><div className="modal"><h3>Full screen required</h3>
        <p>You left full screen. This has been recorded. Return to full screen to continue.</p>
        <div className="row"><button className="btn primary" onClick={goFull}>Return to full screen</button></div></div></div>}
    </div>
  }

  if (!info) return <Shell><div className="card center">{error ? <div className="alert">{error}</div> : 'Loading quiz…'}</div></Shell>
  const now = Date.now(), before = now < Date.parse(info.startAt), after = now > Date.parse(info.endAt)
  const idx = { form:0, camera:1, rules:2 }[step]
  return <Shell>
    <div className="card hero"><h1>{info.name}</h1><div className="chips">
      <span className="chip">{info.count} questions</span><span className="chip">{info.durationMin} minutes</span><span className="chip">{info.totalMarks} marks</span>
      <span className="chip">Opens {when(info.startAt)}</span><span className="chip">Last start {when(info.endAt)}</span></div></div>
    {(before || after) ? <div className="card center"><h3>{before ? 'This quiz has not started yet' : 'This quiz is closed'}</h3>
      <p className="mute">{before ? `You can start it from ${when(info.startAt)}.` : `Starting was possible until ${when(info.endAt)}.`}</p></div> : <>
      <div className="steps">{['Your details','Camera check','Instructions'].map((t, i) => <div key={t} className={'st' + (i === idx ? ' on' : i < idx ? ' done' : '')}>{i < idx ? '✓ ' : i + 1 + '. '}{t}</div>)}</div>
      {step === 'form' && <div className="card"><h3>Your details</h3><div className="grid">
        {[['name','Full name'],['rollNo','Roll number'],['prn','PRN number'],['branch','Branch'],['division','Division']].map(([k, l]) =>
          <label className="f" key={k}>{l}<input value={form[k] || ''} onChange={e => setForm({ ...form, [k]:e.target.value })} /></label>)}
        {info.needsCode && <label className="f">Quiz access code<input value={form.accessCode || ''} onChange={e => setForm({ ...form, accessCode:e.target.value })} /></label>}</div>
        {err}<p className="mute">Your PRN identifies your attempt. Each PRN can attempt this quiz once.</p>
        <button className="btn primary" onClick={details}>Continue</button></div>}
      {step === 'camera' && <div className="card"><h3>Camera permission</h3>
        <p>This assessment requires camera access. Please allow it when your browser asks. Your video is not recorded or analysed in this version.</p>
        {err}<div className="row"><button className="btn" onClick={() => setStep('form')}>Back</button><button className="btn primary" onClick={camera}>{error ? 'Try again' : 'Allow camera'}</button></div></div>}
      {step === 'rules' && <div className="card"><h3>Instructions</h3><ul className="rules">
        <li>{info.count} questions in {info.durationMin} minutes.{info.mode === 'NORMAL' ? ' Manage your time yourself: you can answer in any order.' : ` Each question has ${info.secondsPerQuestion} seconds unless it shows its own timer.`}</li>
        <li>Total {info.totalMarks} marks: +{info.marks} for correct, {info.negative ? '-' + info.negative : 'no deduction'} for incorrect, 0 for unattempted.</li>
        <li>You get your full duration from the moment you start.</li>
        <li>Up to {info.maxSwitches} tab switches are allowed. One more submits your quiz automatically.</li>
        <li>Full screen and camera permission are required. Leaving full screen is recorded.</li>
        {info.mode === 'NORMAL' ? <li>You can move forward and back, skip questions, mark questions for review and change answers until you submit. Answers are saved as you select them.</li> : <li>You cannot go back or skip ahead. When a question's time ends, the next one opens automatically.</li>}
        <li>The quiz submits automatically {info.mode === 'NORMAL' ? '' : 'after the last question, '}at your deadline, or if you exceed the switch limit.</li></ul>
        <div className="note">"Any suspected malpractice, detection of unauthorized gadgets, or repeated suspicious activity such as looking away from the screen may trigger alerts and may result in automatic quiz submission as per examination rules."<br /><small>Gadget and gaze detection are not part of this version.</small></div>
        <label className="f"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />I have read and understood the instructions</label>
        {err}<div className="row"><button className="btn" onClick={() => setStep('camera')}>Back</button><button className="btn primary" disabled={!ack} onClick={start}>Enter full screen and start</button></div></div>}</>}
  </Shell>
}
