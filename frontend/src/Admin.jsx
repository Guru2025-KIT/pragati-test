import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { AnimatedBg, Logo, msg, Num, toast } from './ui'
import Results from './Results'
import Activity, { KIND_TEXT } from './Activity'

const blank = { section:'', text:'', a:'', b:'', c:'', d:'', correct:'A', seconds:'' }
const newQuiz = () => ({ quizMode:'NORMAL', durationMin:60, secondsPerQuestion:60, marks:1, negative:0.25, maxSwitches:3 })
const local = iso => new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const when = iso => new Date(iso).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })
const state = q => !q.published ? ['Draft', 'gray'] : Date.parse(q.startAt) > Date.now() ? ['Scheduled', 'blue'] : Date.parse(q.endAt) < Date.now() ? ['Completed', 'green'] : ['Live', 'orange']
const detailFields = { name:['Quiz name', 'text'], startAt:['Students can start from', 'datetime-local'], endAt:['Students can start until', 'datetime-local'], durationMin:['Total quiz duration per student (minutes)', 'number'] }
const bad = m => { throw { response:{ data:{ message:m } } } }
const MODES = [['NORMAL', 'Normal quiz', 'Students use the overall quiz duration at their own pace. They can move forward and back, skip, mark for review and change answers before submitting.'],
  ['TIMED', 'Timed per question', 'Every question has its own time limit. Students move forward only and each question moves on automatically when its time ends.']]

export default function Admin() {
  const [session, setSession] = useState(), [filter, setFilter] = useState('All'), [role, setRole] = useState('FACULTY'), [tab, setTab] = useState('dash'), [list, setList] = useState([]), [stats, setStats] = useState({ attempts:0, recent:[] })
  const [cred, setCred] = useState({ email:'', password:'' }), [staff, setStaff] = useState([]), [fresh, setFresh] = useState({ fullName:'', email:'', password:'' }), [made, setMade] = useState(), [pw, setPw] = useState({ current:'', next:'', again:'' })
  const [quiz, setQuiz] = useState(newQuiz()), [qs, setQs] = useState([{ ...blank }]), [link, setLink] = useState(''), [preview, setPreview] = useState(false), [sections, setSections] = useState(false)
  const [skipped, setSkipped] = useState([]), [target, setTarget] = useState(''), [viewing, setViewing] = useState(), [busy, setBusy] = useState(''), [unread, setUnread] = useState(0), [alertVer, setAlertVer] = useState(0)
  const lastAlert = useRef(-1), linkRef = useRef()
  const auth = { headers:{ Authorization:'Bearer ' + session?.token } }
  const timed = quiz.quizMode === 'TIMED'
  // every action: blocks double clicks, shows a toast on success or failure
  const run = (f, ok, key = 'task') => async () => {
    if (busy) return
    setBusy(key)
    try { await f(); if (ok) toast.ok(ok) } catch (e) { toast.err(msg(e)) } finally { setBusy('') }
  }
  const refresh = async c => { const [a, b] = await Promise.all([axios.get('/api/admin/quizzes', c), axios.get('/api/admin/stats', c)]); setList(a.data); setStats(b.data) }
  const loadStaff = async c => setStaff((await axios.get('/api/admin/faculty', c)).data)

  // near real-time malpractice alerts for the quizzes this person created
  useEffect(() => {
    if (!session || session.mustChange) return
    let stop = false
    const tick = async () => {
      try {
        const { data } = await axios.get('/api/admin/alerts', { params:{ since:lastAlert.current }, headers:{ Authorization:'Bearer ' + session.token } })
        if (stop) return
        if (lastAlert.current >= 0 && data.events.length) {
          data.events.forEach(e => toast.warn(`${e.name} (${e.prn}): ${KIND_TEXT[e.kind] || e.kind}. Quiz: ${e.quiz}`, () => { setUnread(0); setTab('activity') }))
          setUnread(n => n + data.events.length); setAlertVer(v => v + 1)
        }
        lastAlert.current = data.latest
      } catch { /* keep trying */ }
    }
    tick(); const id = setInterval(tick, 5000)
    return () => { stop = true; clearInterval(id) }
  }, [session?.token])

  const login = run(async () => {
    wipe(); lastAlert.current = -1
    const { data } = await axios.post('/api/auth/login', { ...cred, role })
    const c = { headers:{ Authorization:'Bearer ' + data.token } }
    await refresh(c); if (data.role === 'ADMIN') await loadStaff(c)
    setSession(data); setCred({ email:'', password:'' })
  }, 'Signed in successfully', 'login')
  // clear everything on sign-in/out so one account never sees another account's screens
  const wipe = () => { setList([]); setStats({ attempts:0, recent:[] }); setStaff([]); setViewing(); setTab('dash'); setUnread(0); fresher() }
  const logout = () => { setSession(); wipe(); toast.info('You have been signed out') }
  const edit = (i, k, v) => setQs(qs.map((q, j) => j === i ? { ...q, [k]:v } : q))
  const fresher = () => { setQuiz(newQuiz()); setQs([{ ...blank }]); setLink(''); setSections(false); setSkipped([]) }

  const save = published => run(async () => {
    if (!quiz.name || !quiz.startAt || !quiz.endAt) bad('Enter the quiz name and both dates')
    if (qs.some(q => !q.text || !q.a || !q.b || !q.c || !q.d)) bad('Complete every question and all four options')
    if (timed && !(+quiz.secondsPerQuestion >= 1)) bad('Timed mode needs at least 1 second per question. Set a time, or switch to Normal quiz.')
    if (timed && qs.some(q => q.seconds !== '' && q.seconds != null && !(+q.seconds >= 1))) bad("A question's own timer must be at least 1 second, or leave it empty")
    const body = { quiz:{ ...quiz, published, secondsPerQuestion:timed ? +quiz.secondsPerQuestion : 0, startAt:new Date(quiz.startAt).toISOString(), endAt:new Date(quiz.endAt).toISOString() },
      questions:qs.map(q => ({ ...q, section:sections ? (q.section || '').trim() : '', seconds:timed && q.seconds ? +q.seconds : null })) }
    if (sections && body.questions.some(q => !q.section)) bad('Give every question a section name')
    const { data } = await axios.post('/api/admin/quizzes', body, auth)
    setQuiz(old => ({ ...old, id:data.id, code:data.code, published:data.published })); setLink(published ? `${location.origin}/quiz/${data.code}` : '')
    await refresh(auth)
    if (published) setTimeout(() => linkRef.current?.scrollIntoView({ behavior:'smooth', block:'center' }), 150)
  }, published ? (quiz.published ? 'Published quiz updated' : 'Quiz published. Copy the link below and share it with students') : 'Draft saved', published ? 'publish' : 'draft')
  const open = q => run(async () => {
    const { data } = await axios.get(`/api/admin/quizzes/${q.id}/questions`, auth)
    setQuiz({ ...q, quizMode:q.quizMode === 'NORMAL' ? 'NORMAL' : 'TIMED', startAt:local(q.startAt), endAt:local(q.endAt) }); setQs(data.map(x => ({ ...x, section:x.section || '', seconds:x.seconds || '' })))
    setSections(data.some(x => x.section)); setLink(q.published ? `${location.origin}/quiz/${q.code}` : ''); setTab('create')
  }, null, 'open')
  const remove = q => run(async () => { if (!confirm(`Delete "${q.name}"?`)) return; await axios.delete('/api/admin/quizzes/' + q.id, auth); await refresh(auth); toast.ok('Quiz deleted') }, null, 'delete')
  const upload = e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; run(async () => {
    const form = new FormData(); form.append('file', file)
    const { data } = await axios.post('/api/admin/excel', form, auth)
    setQs(old => [...old.filter(q => q.text), ...data.questions.map(q => ({ ...blank, ...q, section:target }))]); setSkipped(data.errors)
    if (data.errors.length) toast.warn(`${data.questions.length} questions imported, ${data.errors.length} rows skipped. See the list below.`); else toast.ok(`${data.questions.length} questions imported. Review them before publishing.`)
  }, null, 'import')() }
  const template = run(async () => {
    const { data } = await axios.get('/api/admin/excel/template', { ...auth, responseType:'blob' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = 'questions-template.xlsx'; a.click()
  }, 'Template downloaded', 'template')
  const makePw = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; return Array.from(crypto.getRandomValues(new Uint32Array(10)), x => a[x % a.length]).join('') + (crypto.getRandomValues(new Uint8Array(1))[0] % 8 + 2) }
  const changePw = run(async () => {
    if (pw.next !== pw.again) bad('The new passwords do not match')
    await axios.post('/api/auth/change-password', { current:pw.current, next:pw.next }, auth)
    setSession({ ...session, mustChange:false }); setPw({ current:'', next:'', again:'' })
  }, 'Password updated', 'password')
  const addStaff = run(async () => { await axios.post('/api/admin/faculty', fresh, auth); setMade({ email:fresh.email, password:fresh.password }); setFresh({ fullName:'', email:'', password:'' }); await loadStaff(auth) }, 'Faculty account created', 'staff')
  const pwForm = () => <><label className="f">Current password<input type="password" value={pw.current} onChange={e => setPw({ ...pw, current:e.target.value })} /></label>
    <label className="f">New password (8+ characters, letters and numbers)<input type="password" value={pw.next} onChange={e => setPw({ ...pw, next:e.target.value })} /></label>
    <label className="f">Confirm new password<input type="password" value={pw.again} onChange={e => setPw({ ...pw, again:e.target.value })} /></label>
    <button className="btn primary" disabled={!!busy} onClick={changePw}>{busy === 'password' ? 'Updating…' : 'Update password'}</button></>
  const copy = text => navigator.clipboard.writeText(text).then(() => toast.ok('Link copied to clipboard'), () => toast.err('Could not copy. Select the link and copy it manually.'))

  if (!session) return <div className="login"><AnimatedBg /><div className="pitch"><h1>Run placement assessments with confidence</h1><p>Create timed quizzes, share one secure link and review results and analytics in one place.</p><p><b>Empowering Your Placement Journey</b></p></div><div className="card"><Logo full /><div className="tabs-login">{[['FACULTY', 'Faculty'], ['ADMIN', 'Admin']].map(([k, l]) => <button key={k} className={'btn' + (role === k ? ' on' : '')} onClick={() => setRole(k)}>{l}</button>)}</div>
    <h2 style={{ marginTop:12 }}>{role === 'ADMIN' ? 'Admin' : 'Faculty'} sign in</h2>
    <label className="f">Email<input type="email" autoComplete="username" value={cred.email} onChange={e => setCred({ ...cred, email:e.target.value })} /></label>
    <label className="f">Password<input type="password" value={cred.password} onChange={e => setCred({ ...cred, password:e.target.value })} onKeyDown={e => e.key === 'Enter' && login()} /></label>
    <button className="btn primary block" disabled={!!busy} onClick={login}>{busy === 'login' ? 'Signing in…' : 'Sign in'}</button><p className="mute" style={{ fontSize:13, marginBottom:0 }}>Access is by invitation only. Ask your administrator to create your account.</p></div></div>

  if (session.mustChange) return <div className="login"><AnimatedBg /><div className="pitch"><h1>Welcome, {session.name}</h1><p>For security, set your own password before you continue.</p></div><div className="card"><Logo full /><h2 style={{ marginTop:12 }}>Set a new password</h2>{pwForm()}</div></div>
  const tabs = [['dash', 'Dashboard'], ['create', quiz.id ? 'Edit Quiz' : 'Create Quiz'], ['manage', 'Manage Quizzes'], ['results', 'Student Results'], ['activity', 'Activity Log'], ...(session.role === 'ADMIN' ? [['staff', 'Faculty']] : []), ['account', 'My account']]
  const total = qs.length * quiz.marks
  const settingSpec = { ...(timed ? { secondsPerQuestion:['Default seconds per question (at least 1)', 'number'] } : {}), marks:['Marks per correct answer', 'number'], negative:['Negative marks per wrong answer (0 = off)', 'number'], maxSwitches:['Allowed tab switches', 'number'], accessCode:['Student access code (optional, share it in class)', 'text'] }
  const fields = spec => <div className="grid">{Object.entries(spec).map(([k, [label, type]]) => <label className="f" key={k}>{label}
    <input type={type} step="any" value={quiz[k] ?? ''} onChange={e => setQuiz({ ...quiz, [k]:e.target.value })} /></label>)}</div>
  const status = q => state(q)[0]
  const count = k => list.filter(q => status(q) === k).length
  const go = (t, f = 'All') => { setFilter(f); setTab(t) }
  const cards = [['Total quizzes', list.length, 'Manage', () => go('manage')], ['Drafts', count('Draft'), 'Open drafts', () => go('manage', 'Draft')],
    ['Scheduled', count('Scheduled'), 'View scheduled', () => go('manage', 'Scheduled')], ['Live now', count('Live'), 'View live', () => go('manage', 'Live')],
    ['Completed', count('Completed'), 'View completed', () => go('manage', 'Completed')], ['Student attempts', stats.attempts, 'See results', () => setTab('results')],
    ['Malpractice alerts', unread, 'Open activity log', () => { setUnread(0); setTab('activity') }],
    ...(session.role === 'ADMIN' ? [['Faculty', staff.length, 'Manage faculty', () => setTab('staff')]] : [])]
  const upcoming = list.filter(q => ['Live', 'Scheduled'].includes(status(q))).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))

  return <div className="shell"><AnimatedBg light /><nav className="nav"><Logo />
    {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); if (k === 'activity') setUnread(0) }}>{l}{k === 'activity' && unread > 0 && <span className="badge-n">{unread}</span>}</button>)}
    <span className="sp" /><button onClick={logout}>Log out ({session.role.toLowerCase()})</button></nav>
    <div className="content">

    {tab === 'dash' && <>
      <div className="card hero"><h2>Welcome back, {session.name}</h2>
        <p>{new Date().toLocaleDateString([], { weekday:'long', day:'numeric', month:'long', year:'numeric' })}. You have {count('Live')} live and {count('Scheduled')} scheduled quizzes.</p>
        <div className="row"><button className="btn primary" onClick={() => { fresher(); setTab('create') }}>+ Create quiz</button><button className="btn" onClick={() => go('manage')}>Manage quizzes</button><button className="btn" onClick={() => setTab('results')}>View results</button></div></div>
      <div className="stats">{cards.map(([k, v, hint, fn]) => <button className="stat click" key={k} onClick={fn}><span>{k}</span><b><Num v={v} /></b><small>{hint} →</small></button>)}</div>
      <div className="charts">
        <div className="card"><h3>Quizzes by status</h3>{['Draft', 'Scheduled', 'Live', 'Completed'].map(k => <div className="hb click" key={k} onClick={() => go('manage', k)} style={{ gridTemplateColumns:'90px 1fr 36px' }}>
          <span>{k}</span><div className="track"><i style={{ width:(list.length ? 100 * count(k) / list.length : 0) + '%', background:{ Draft:'#98a2b3', Scheduled:'#2563eb', Live:'#f79009', Completed:'#12b76a' }[k] }} /></div><b>{count(k)}</b></div>)}
          {!list.length && <p className="mute">No quizzes yet. Create your first quiz to get started.</p>}</div>
        <div className="card"><h3>Live and upcoming</h3><div className="box">{upcoming.map(q => <div className="row-link" key={q.id} onClick={() => { setViewing(q); setTab('results') }}>
          <span><b>{q.name}</b><br /><small className="mute">{when(q.startAt)} to {when(q.endAt)}</small></span><span className={'pill ' + state(q)[1]}>{status(q)}</span></div>)}
          {!upcoming.length && <p className="mute">Nothing is live or scheduled. Publish a quiz to see it here.</p>}</div></div>
        <div className="card"><h3>Recent assessments</h3><div className="box">{[...list].reverse().slice(0, 8).map(q => <div className="row-link" key={q.id} onClick={open(q)}>
          <span>{q.name}</span><span className={'pill ' + state(q)[1]}>{status(q)}</span></div>)}{!list.length && <p className="mute">No quizzes yet.</p>}</div></div>
        <div className="card"><h3>Recent submissions</h3><div className="box">{stats.recent.map((r, i) => <div className="row-link" key={i} onClick={() => setTab('results')}>
          <span><b>{r.name}</b> <span className="mute">({r.prn})</span><br /><small className="mute">{when(r.at)}</small></span><b>{r.score}</b></div>)}
          {!stats.recent.length && <p className="mute">No submissions yet. They appear here as students finish.</p>}</div></div>
      </div></>}

    {tab === 'create' && <><div className="row" style={{ justifyContent:'space-between' }}><div className="row"><h2>{quiz.id ? 'Edit quiz' : 'Create quiz'}</h2>{quiz.id && <span className={'pill ' + (quiz.published ? 'green' : 'gray')}>{quiz.published ? 'Published' : 'Draft'}</span>}</div>{quiz.id && <button className="btn" onClick={fresher}>Start a new quiz</button>}</div>
      <div className="card"><h3>1. Quiz details and schedule</h3>{fields(detailFields)}
        <p className="mute">Students can start only inside the window above. Each student then gets the full duration from their own start time.</p></div>
      <div className="card"><h3>2. Quiz mode</h3><div className="modes">{MODES.map(([k, t, dsc]) => <label key={k} className={'mode' + (quiz.quizMode === k ? ' on' : '')}>
        <input type="radio" name="mode" checked={quiz.quizMode === k} onChange={() => setQuiz({ ...quiz, quizMode:k })} /><b>{t}</b><span>{dsc}</span></label>)}</div></div>
      <div className="card"><h3>3. Questions</h3>
        <label className="f"><input type="checkbox" checked={sections} onChange={e => setSections(e.target.checked)} />Section-wise quiz</label>
        {sections && <label className="f">Section name for the next Excel import<input value={target} onChange={e => setTarget(e.target.value)} /></label>}
        <div className="row" style={{ marginBottom:14 }}><label className="btn">{busy === 'import' ? 'Importing…' : 'Upload Excel (.xlsx)'}<input type="file" accept=".xlsx" hidden onChange={upload} /></label><button className="btn" disabled={!!busy} onClick={template}>Download template</button>
          <button className="btn" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview'}</button></div>
        {skipped.length > 0 && <div className="note"><div className="row" style={{ justifyContent:'space-between' }}><b>Rows skipped during import</b><button className="btn sm" onClick={() => setSkipped([])}>Dismiss</button></div>{skipped.map(n => <div key={n}>{n}</div>)}</div>}
        {qs.map((q, i) => <div className="qcard" key={i}><div className="row" style={{ justifyContent:'space-between' }}><b>Question {i + 1}</b>
          {qs.length > 1 && <button className="btn sm" onClick={() => setQs(qs.filter((_, j) => j !== i))}>Delete</button>}</div>
          {sections && <label className="f">Section<input value={q.section} onChange={e => edit(i, 'section', e.target.value)} /></label>}
          <label className="f">Question<input value={q.text} onChange={e => edit(i, 'text', e.target.value)} /></label>
          <div className="grid">{['a', 'b', 'c', 'd'].map(k => <label className="f" key={k}>Option {k.toUpperCase()}<input value={q[k]} onChange={e => edit(i, k, e.target.value)} /></label>)}
            <label className="f">Correct answer<select value={q.correct} onChange={e => edit(i, 'correct', e.target.value)}>{['A', 'B', 'C', 'D'].map(x => <option key={x}>{x}</option>)}</select></label>
            {timed && <label className="f">Own timer in seconds (optional)<input type="number" min="1" value={q.seconds} onChange={e => edit(i, 'seconds', e.target.value)} /></label>}</div></div>)}
        <button className="btn" onClick={() => setQs([...qs, { ...blank }])}>+ Add question</button>
        {preview && <div style={{ marginTop:14 }}>{qs.map((q, i) => <p key={i}><b>{i + 1}. {q.text}</b><br />{['a', 'b', 'c', 'd'].map(k => <span key={k}>{k.toUpperCase()}. {q[k]} {q.correct === k.toUpperCase() && '✓'}&nbsp;&nbsp;</span>)}</p>)}</div>}</div>
      <div className="card"><h3>4. Marking, timers and security</h3>{fields(settingSpec)}
        <label className="f">What students see after submitting<select value={['SCORE_ONLY', 'AFTER_CLOSE'].includes(quiz.resultMode) ? 'SCORE_ONLY' : 'IMMEDIATE'} onChange={e => setQuiz({ ...quiz, resultMode:e.target.value })}>
          <option value="IMMEDIATE">Full result with correct answers</option>
          <option value="SCORE_ONLY">Score summary only, without answers</option></select></label>
        <div className="stats"><div className="stat"><span>Mode</span><b>{timed ? 'Timed' : 'Normal'}</b></div><div className="stat"><span>Questions</span><b>{qs.length}</b></div><div className="stat"><span>Total marks</span><b>{total}</b></div>
          <div className="stat"><span>Duration</span><b>{quiz.durationMin} min</b></div><div className="stat"><span>Negative marking</span><b>{+quiz.negative ? '-' + quiz.negative : 'Off'}</b></div></div>
        <div className="row"><button className="btn" disabled={!!busy} onClick={save(false)}>{busy === 'draft' ? 'Saving…' : 'Save draft'}</button>
          <button className="btn primary" disabled={!!busy} onClick={save(true)}>{busy === 'publish' ? 'Publishing…' : quiz.published ? 'Update published quiz' : 'Save and publish'}</button></div></div>
      {link && <div className="good" ref={linkRef}><b>✓ Published.</b> Share this link with students:<div className="row"><code>{link}</code><button className="btn sm" onClick={() => copy(link)}>Copy link</button></div></div>}</>}

    {tab === 'manage' && <><h2>Manage quizzes</h2><div className="tabs">{['All', 'Draft', 'Scheduled', 'Live', 'Completed'].map(k => <button key={k} className={'btn' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{k} ({k === 'All' ? list.length : count(k)})</button>)}</div><div className="scroll tall"><table><thead><tr><th>Quiz</th>{session.role === 'ADMIN' && <th>Created by</th>}<th>Mode</th><th>Status</th><th>Start window</th><th>Link</th><th /></tr></thead><tbody>
      {list.filter(q => filter === 'All' || status(q) === filter).map(q => <tr key={q.id}><td>{q.name}</td>{session.role === 'ADMIN' && <td>{q.owner}</td>}<td>{q.quizMode === 'NORMAL' ? 'Normal' : 'Timed'}</td><td><span className={'pill ' + state(q)[1]}>{state(q)[0]}</span></td><td>{when(q.startAt)} to {when(q.endAt)}</td>
        <td>{q.published ? <button className="btn sm" onClick={() => copy(`${location.origin}/quiz/${q.code}`)}>Copy link</button> : '-'}</td>
        <td><div className="row"><button className="btn sm" disabled={!!busy} onClick={open(q)}>Edit</button><button className="btn sm" onClick={() => { setViewing(q); setTab('results') }}>Results</button><button className="btn sm" disabled={!!busy} onClick={remove(q)}>Delete</button></div></td></tr>)}
      {!list.length && <tr><td colSpan="7" className="mute">No quizzes yet.</td></tr>}</tbody></table></div></>}

    {tab === 'results' && (viewing ? <><button className="btn sm noprint" onClick={() => setViewing()}>Back to quiz list</button><Results quiz={viewing} auth={auth} /></>
      : <><h2>Student results</h2>{list.map(q => <div className="card row" key={q.id} style={{ justifyContent:'space-between' }}><span>{q.name} <span className={'pill ' + state(q)[1]}>{status(q)}</span></span><button className="btn sm primary" onClick={() => setViewing(q)}>View results</button></div>)}{!list.length && <p className="mute">No quizzes yet.</p>}</>)}

    {tab === 'activity' && <Activity auth={auth} list={list} ver={alertVer} />}

    {tab === 'staff' && <><h2>Faculty accounts</h2>
      <div className="card"><h3>Onboard a faculty member</h3><p className="mute">Only admins can create faculty accounts. The faculty member signs in with this email and must choose a new password at first sign-in.</p>
        <div className="grid"><label className="f">Full name<input value={fresh.fullName} onChange={e => setFresh({ ...fresh, fullName:e.target.value })} /></label>
          <label className="f">Email<input type="email" value={fresh.email} onChange={e => setFresh({ ...fresh, email:e.target.value })} /></label>
          <label className="f">Temporary password<input value={fresh.password} onChange={e => setFresh({ ...fresh, password:e.target.value })} /></label></div>
        <div className="row"><button className="btn" onClick={() => setFresh({ ...fresh, password:makePw() })}>Generate password</button>
          <button className="btn primary" disabled={!!busy} onClick={addStaff}>{busy === 'staff' ? 'Adding…' : 'Add faculty'}</button></div>
        {made?.email && <div className="good"><b>Share these sign-in details privately.</b> They will not be shown again.<br />Email: {made.email}<br />Temporary password: <code>{made.password}</code></div>}</div>
      <div className="scroll"><table><thead><tr><th>Name</th><th>Email</th><th /></tr></thead><tbody>{staff.map(n => <tr key={n.email}><td>{n.fullName}</td><td>{n.email}</td>
        <td><div className="row"><button className="btn sm" disabled={!!busy} onClick={run(async () => { const password = makePw(); await axios.post(`/api/admin/faculty/${encodeURIComponent(n.email)}/reset`, { password }, auth); setMade({ email:n.email, password }) }, 'Password reset. Share the new password privately', 'reset')}>Reset password</button>
          <button className="btn sm" disabled={!!busy} onClick={run(async () => { if (!confirm(`Remove ${n.email}?`)) return; await axios.delete('/api/admin/faculty/' + encodeURIComponent(n.email), auth); await loadStaff(auth); toast.ok('Faculty account removed') }, null, 'remove')}>Remove</button></div></td></tr>)}
        {!staff.length && <tr><td colSpan="3" className="mute">No faculty accounts yet.</td></tr>}</tbody></table></div></>}

    {tab === 'account' && <><h2>My account</h2><div className="card" style={{ maxWidth:460 }}><p className="mute">{session.name} ({session.role.toLowerCase()})</p>{pwForm()}</div></>}
    </div></div>
}
