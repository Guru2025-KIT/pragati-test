import { useState } from 'react'
import axios from 'axios'
import { AnimatedBg, Logo, msg } from './ui'
import Results from './Results'

const blank = { section:'', text:'', a:'', b:'', c:'', d:'', correct:'A', seconds:'' }
const local = iso => new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const when = iso => new Date(iso).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })
const state = q => !q.published ? ['Draft', 'gray'] : Date.parse(q.startAt) > Date.now() ? ['Scheduled', 'blue'] : Date.parse(q.endAt) < Date.now() ? ['Completed', 'green'] : ['Live', 'orange']
const detailFields = { name:['Quiz name', 'text'], startAt:['Students can start from', 'datetime-local'], endAt:['Students can start until', 'datetime-local'], durationMin:['Duration per student (minutes)', 'number'] }
const settingFields = { secondsPerQuestion:['Default seconds per question', 'number'], marks:['Marks per correct answer', 'number'], negative:['Negative marks per wrong answer (0 = off)', 'number'], maxSwitches:['Allowed tab switches', 'number'], accessCode:['Student access code (optional, share it in class)', 'text'] }
const bad = m => { throw { response:{ data:{ message:m } } } }

export default function Admin() {
  const [session, setSession] = useState(), [role, setRole] = useState('FACULTY'), [tab, setTab] = useState('dash'), [list, setList] = useState([]), [stats, setStats] = useState({ attempts:0, recent:[] })
  const [cred, setCred] = useState({ email:'', password:'' }), [error, setError] = useState(''), [staff, setStaff] = useState([]), [fresh, setFresh] = useState({ fullName:'', email:'', password:'' }), [made, setMade] = useState(), [pw, setPw] = useState({ current:'', next:'', again:'' })
  const [quiz, setQuiz] = useState({ durationMin:60, secondsPerQuestion:60, marks:1, negative:0.25, maxSwitches:3 })
  const [qs, setQs] = useState([{ ...blank }]), [link, setLink] = useState(''), [preview, setPreview] = useState(false), [sections, setSections] = useState(false)
  const [notes, setNotes] = useState([]), [target, setTarget] = useState(''), [viewing, setViewing] = useState()
  const auth = { headers:{ Authorization:'Bearer ' + session?.token } }
  const run = f => async () => { setError(''); try { await f() } catch (e) { setError(msg(e)) } }
  const refresh = async c => { const [a, b] = await Promise.all([axios.get('/api/admin/quizzes', c), axios.get('/api/admin/stats', c)]); setList(a.data); setStats(b.data) }
  const loadStaff = async c => setStaff((await axios.get('/api/admin/faculty', c)).data)

  const login = run(async () => {
    wipe()
    const { data } = await axios.post('/api/auth/login', { ...cred, role })
    const c = { headers:{ Authorization:'Bearer ' + data.token } }
    await refresh(c); if (data.role === 'ADMIN') await loadStaff(c)
    setSession(data); setCred({ email:'', password:'' })
  })
  // clear everything on sign-in/out so one account never sees another account's screens
  const wipe = () => { setList([]); setStats({ attempts:0, recent:[] }); setStaff([]); setViewing(); setTab('dash'); setError(''); fresher() }
  const logout = () => { setSession(); wipe() }
  const edit = (i, k, v) => setQs(qs.map((q, j) => j === i ? { ...q, [k]:v } : q))
  const fresher = () => { setQuiz({ durationMin:60, secondsPerQuestion:60, marks:1, negative:0.25, maxSwitches:3 }); setQs([{ ...blank }]); setLink(''); setSections(false); setNotes([]) }

  const save = published => run(async () => {
    if (!quiz.name || !quiz.startAt || !quiz.endAt) bad('Enter the quiz name and both dates')
    if (qs.some(q => !q.text || !q.a || !q.b || !q.c || !q.d)) bad('Complete every question and all four options')
    const body = { quiz:{ ...quiz, published, startAt:new Date(quiz.startAt).toISOString(), endAt:new Date(quiz.endAt).toISOString() },
      questions:qs.map(q => ({ ...q, section:sections ? (q.section || '').trim() : '', seconds:q.seconds || null })) }
    if (sections && body.questions.some(q => !q.section)) bad('Give every question a section name')
    const { data } = await axios.post('/api/admin/quizzes', body, auth)
    setQuiz({ ...quiz, id:data.id }); setLink(published ? `${location.origin}/quiz/${data.code}` : ''); await refresh(auth)
  })
  const open = q => run(async () => {
    const { data } = await axios.get(`/api/admin/quizzes/${q.id}/questions`, auth)
    setQuiz({ ...q, startAt:local(q.startAt), endAt:local(q.endAt) }); setQs(data.map(x => ({ ...x, section:x.section || '', seconds:x.seconds || '' })))
    setSections(data.some(x => x.section)); setLink(q.published ? `${location.origin}/quiz/${q.code}` : ''); setTab('create')
  })
  const remove = q => run(async () => { if (!confirm(`Delete "${q.name}"?`)) return; await axios.delete('/api/admin/quizzes/' + q.id, auth); await refresh(auth) })
  const upload = e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; run(async () => {
    const form = new FormData(); form.append('file', file)
    const { data } = await axios.post('/api/admin/excel', form, auth)
    setQs(old => [...old.filter(q => q.text), ...data.questions.map(q => ({ ...blank, ...q, section:target }))])
    setNotes([`${data.questions.length} questions imported. Review them before publishing.`, ...data.errors])
  })() }
  const template = run(async () => {
    const { data } = await axios.get('/api/admin/excel/template', { ...auth, responseType:'blob' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = 'questions-template.xlsx'; a.click()
  })
  const addStaff = run(async () => { await axios.post('/api/admin/faculty', fresh, auth); setFresh({ username:'', password:'' }); await loadStaff(auth) })
  const makePw = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; return Array.from(crypto.getRandomValues(new Uint32Array(10)), x => a[x % a.length]).join('') + (crypto.getRandomValues(new Uint8Array(1))[0] % 8 + 2) }
  const changePw = run(async () => {
    if (pw.next !== pw.again) bad('The new passwords do not match')
    await axios.post('/api/auth/change-password', { current:pw.current, next:pw.next }, auth)
    setSession({ ...session, mustChange:false }); setPw({ current:'', next:'', again:'' }); setMade({ changed:true })
  })
  const pwForm = () => <><label className="f">Current password<input type="password" value={pw.current} onChange={e => setPw({ ...pw, current:e.target.value })} /></label>
    <label className="f">New password (8+ characters, letters and numbers)<input type="password" value={pw.next} onChange={e => setPw({ ...pw, next:e.target.value })} /></label>
    <label className="f">Confirm new password<input type="password" value={pw.again} onChange={e => setPw({ ...pw, again:e.target.value })} /></label>
    {error && <div className="alert">{error}</div>}<button className="btn primary" onClick={changePw}>Update password</button></>
  const copy = text => navigator.clipboard.writeText(text)

  if (!session) return <div className="login"><AnimatedBg /><div className="pitch"><h1>Run placement assessments with confidence</h1><p>Create timed quizzes, share one secure link and review results and analytics in one place.</p><p><b>Empowering Your Placement Journey</b></p></div><div className="card"><Logo full /><div className="tabs-login">{[['FACULTY', 'Faculty'], ['ADMIN', 'Admin']].map(([k, l]) => <button key={k} className={'btn' + (role === k ? ' on' : '')} onClick={() => setRole(k)}>{l}</button>)}</div>
    <h2 style={{ marginTop:12 }}>{role === 'ADMIN' ? 'Admin' : 'Faculty'} sign in</h2>
    <label className="f">Email<input type="email" autoComplete="username" value={cred.email} onChange={e => setCred({ ...cred, email:e.target.value })} /></label>
    <label className="f">Password<input type="password" value={cred.password} onChange={e => setCred({ ...cred, password:e.target.value })} onKeyDown={e => e.key === 'Enter' && login()} /></label>
    {error && <div className="alert">{error}</div>}<button className="btn primary block" onClick={login}>Sign in</button><p className="mute" style={{ fontSize:13, marginBottom:0 }}>Access is by invitation only. Ask your administrator to create your account.</p></div></div>

  if (session.mustChange) return <div className="login"><AnimatedBg /><div className="pitch"><h1>Welcome, {session.name}</h1><p>For security, set your own password before you continue.</p></div><div className="card"><Logo full /><h2 style={{ marginTop:12 }}>Set a new password</h2>{pwForm()}</div></div>
  const tabs = [['dash', 'Dashboard'], ['create', quiz.id ? 'Edit Quiz' : 'Create Quiz'], ['manage', 'Manage Quizzes'], ['results', 'Student Results'], ...(session.role === 'ADMIN' ? [['staff', 'Faculty']] : []), ['account', 'My account']]
  const total = qs.length * quiz.marks
  const fields = spec => <div className="grid">{Object.entries(spec).map(([k, [label, type]]) => <label className="f" key={k}>{label}
    <input type={type} step="any" value={quiz[k] ?? ''} onChange={e => setQuiz({ ...quiz, [k]:e.target.value })} /></label>)}</div>
  const cards = [['Total quizzes', list.length], ['Published', list.filter(q => q.published).length], ['Scheduled', list.filter(q => state(q)[0] === 'Scheduled').length],
    ['Completed', list.filter(q => state(q)[0] === 'Completed').length], ['Student attempts', stats.attempts]]

  return <div className="shell"><AnimatedBg light /><nav className="nav"><Logo />
    {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
    <span className="sp" /><button onClick={logout}>Log out ({session.role.toLowerCase()})</button></nav>
    <div className="content">{error && <div className="alert">{error}</div>}

    {tab === 'dash' && <><h2>Dashboard</h2><div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="card"><h3>Recent assessments</h3>{list.slice(-5).reverse().map(q => <p key={q.id}>{q.name} <span className={'pill ' + state(q)[1]}>{state(q)[0]}</span></p>)}{!list.length && <p className="mute">No quizzes yet.</p>}</div>
      <div className="card"><h3>Recent submissions</h3>{stats.recent.map((r, i) => <p key={i}>{r.name} ({r.prn}) scored {r.score}, {when(r.at)}</p>)}{!stats.recent.length && <p className="mute">No submissions yet.</p>}</div></>}

    {tab === 'create' && <><div className="row" style={{ justifyContent:'space-between' }}><h2>{quiz.id ? 'Edit quiz' : 'Create quiz'}</h2>{quiz.id && <button className="btn" onClick={fresher}>Start a new quiz</button>}</div>
      <div className="card"><h3>1. Quiz details and schedule</h3>{fields(detailFields)}
        <p className="mute">Students can start only inside the window above. Each student then gets the full duration from their own start time.</p></div>
      <div className="card"><h3>2. Questions</h3>
        <label className="f"><input type="checkbox" checked={sections} onChange={e => setSections(e.target.checked)} />Section-wise quiz</label>
        {sections && <label className="f">Section name for the next Excel import<input value={target} onChange={e => setTarget(e.target.value)} /></label>}
        <div className="row" style={{ marginBottom:14 }}><label className="btn">Upload Excel (.xlsx)<input type="file" accept=".xlsx" hidden onChange={upload} /></label><button className="btn" onClick={template}>Download template</button>
          <button className="btn" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview'}</button></div>
        {notes.map(n => <div className="good" key={n}>{n}</div>)}
        {qs.map((q, i) => <div className="qcard" key={i}><div className="row" style={{ justifyContent:'space-between' }}><b>Question {i + 1}</b>
          {qs.length > 1 && <button className="btn sm" onClick={() => setQs(qs.filter((_, j) => j !== i))}>Delete</button>}</div>
          {sections && <label className="f">Section<input value={q.section} onChange={e => edit(i, 'section', e.target.value)} /></label>}
          <label className="f">Question<input value={q.text} onChange={e => edit(i, 'text', e.target.value)} /></label>
          <div className="grid">{['a', 'b', 'c', 'd'].map(k => <label className="f" key={k}>Option {k.toUpperCase()}<input value={q[k]} onChange={e => edit(i, k, e.target.value)} /></label>)}
            <label className="f">Correct answer<select value={q.correct} onChange={e => edit(i, 'correct', e.target.value)}>{['A', 'B', 'C', 'D'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label className="f">Own timer in seconds (optional)<input type="number" min="1" value={q.seconds} onChange={e => edit(i, 'seconds', e.target.value)} /></label></div></div>)}
        <button className="btn" onClick={() => setQs([...qs, { ...blank }])}>+ Add question</button>
        {preview && <div style={{ marginTop:14 }}>{qs.map((q, i) => <p key={i}><b>{i + 1}. {q.text}</b><br />{['a', 'b', 'c', 'd'].map(k => <span key={k}>{k.toUpperCase()}. {q[k]} {q.correct === k.toUpperCase() && '✓'}&nbsp;&nbsp;</span>)}</p>)}</div>}</div>
      <div className="card"><h3>3. Marking, timers and security</h3>{fields(settingFields)}
        <div className="stats"><div className="stat"><span>Questions</span><b>{qs.length}</b></div><div className="stat"><span>Total marks</span><b>{total}</b></div>
          <div className="stat"><span>Duration</span><b>{quiz.durationMin} min</b></div><div className="stat"><span>Negative marking</span><b>{+quiz.negative ? '-' + quiz.negative : 'Off'}</b></div></div>
        <div className="row"><button className="btn" onClick={save(false)}>Save draft</button><button className="btn primary" onClick={save(true)}>Save and publish</button></div></div>
      {link && <div className="good"><b>Published.</b> Share this link with students:<div className="row"><code>{link}</code><button className="btn sm" onClick={() => copy(link)}>Copy link</button></div></div>}</>}

    {tab === 'manage' && <><h2>Manage quizzes</h2><div className="scroll"><table><thead><tr><th>Quiz</th>{session.role === 'ADMIN' && <th>Created by</th>}<th>Status</th><th>Start window</th><th>Link</th><th /></tr></thead><tbody>
      {list.map(q => <tr key={q.id}><td>{q.name}</td>{session.role === 'ADMIN' && <td>{q.owner}</td>}<td><span className={'pill ' + state(q)[1]}>{state(q)[0]}</span></td><td>{when(q.startAt)} to {when(q.endAt)}</td>
        <td>{q.published ? <button className="btn sm" onClick={() => copy(`${location.origin}/quiz/${q.code}`)}>Copy link</button> : '-'}</td>
        <td><div className="row"><button className="btn sm" onClick={open(q)}>Edit</button><button className="btn sm" onClick={() => { setViewing(q); setTab('results') }}>Results</button><button className="btn sm" onClick={remove(q)}>Delete</button></div></td></tr>)}</tbody></table></div></>}

    {tab === 'results' && (viewing ? <><button className="btn sm noprint" onClick={() => setViewing()}>Back to quiz list</button><Results quiz={viewing} auth={auth} /></>
      : <><h2>Student results</h2>{list.map(q => <div className="card row" key={q.id} style={{ justifyContent:'space-between' }}><span>{q.name}</span><button className="btn sm primary" onClick={() => setViewing(q)}>View results</button></div>)}</>)}

    {tab === 'staff' && <><h2>Faculty accounts</h2>
      <div className="card"><h3>Onboard a faculty member</h3><p className="mute">Only admins can create faculty accounts. The faculty member signs in with this email and must choose a new password at first sign-in.</p>
        <div className="grid"><label className="f">Full name<input value={fresh.fullName} onChange={e => setFresh({ ...fresh, fullName:e.target.value })} /></label>
          <label className="f">Email<input type="email" value={fresh.email} onChange={e => setFresh({ ...fresh, email:e.target.value })} /></label>
          <label className="f">Temporary password<input value={fresh.password} onChange={e => setFresh({ ...fresh, password:e.target.value })} /></label></div>
        <div className="row"><button className="btn" onClick={() => setFresh({ ...fresh, password:makePw() })}>Generate password</button>
          <button className="btn primary" onClick={run(async () => { await axios.post('/api/admin/faculty', fresh, auth); setMade({ email:fresh.email, password:fresh.password }); setFresh({ fullName:'', email:'', password:'' }); await loadStaff(auth) })}>Add faculty</button></div>
        {made?.email && <div className="good"><b>Share these sign-in details privately.</b> They will not be shown again.<br />Email: {made.email}<br />Temporary password: <code>{made.password}</code></div>}</div>
      <div className="scroll"><table><thead><tr><th>Name</th><th>Email</th><th /></tr></thead><tbody>{staff.map(n => <tr key={n.email}><td>{n.fullName}</td><td>{n.email}</td>
        <td><div className="row"><button className="btn sm" onClick={run(async () => { const password = makePw(); await axios.post(`/api/admin/faculty/${encodeURIComponent(n.email)}/reset`, { password }, auth); setMade({ email:n.email, password }) })}>Reset password</button>
          <button className="btn sm" onClick={run(async () => { if (!confirm(`Remove ${n.email}?`)) return; await axios.delete('/api/admin/faculty/' + encodeURIComponent(n.email), auth); await loadStaff(auth) })}>Remove</button></div></td></tr>)}</tbody></table></div></>}

    {tab === 'account' && <><h2>My account</h2><div className="card" style={{ maxWidth:460 }}><p className="mute">{session.name} ({session.role.toLowerCase()})</p>
      {made?.changed && <div className="good">Password updated.</div>}{pwForm()}</div></>}
    </div></div>
}
