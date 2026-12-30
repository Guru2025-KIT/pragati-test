import { useEffect, useState } from 'react'

export const msg = e => e.response?.data?.message || (e.response?.status === 401 ? 'Login failed or session expired' : 'Request failed. Check details and connection.')

export const AnimatedBg = ({ light }) => <div className={'bg' + (light ? ' light' : '')} aria-hidden="true"><i /><i /><i />
  <svg viewBox="0 0 1440 500" preserveAspectRatio="none"><path d="M0 440C200 420 300 360 480 350S760 310 900 230 1180 120 1440 40" /><path d="M0 480C240 470 380 400 560 390S860 350 1010 280 1250 190 1440 130" /></svg></div>

export const Logo = ({ full }) => {
  const [ok, setOk] = useState(true)
  return <div className={'brand' + (full ? ' full' : '')}>
    {ok ? <img src={full ? '/logo.png' : '/logo-mark.png'} alt="Pragati Test" onError={() => setOk(false)} />
      : <svg viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#132548" /><path d="M8 22l8 9L32 9" stroke="#0aa896" strokeWidth="5" fill="none" /></svg>}
    {!full && <div><b>PRAGATI TEST</b><small>Empowering Your Placement Journey</small></div>}
  </div>
}
export const Header = ({ children }) => <header className="topbar"><Logo /><div className="row">{children}</div></header>

// ---- toast notifications (use toast.ok / toast.err / toast.warn from anywhere)
const bus = new Set()
const push = (text, kind, ms, onClick) => bus.forEach(f => f({ id:Math.random(), text, kind, ms, onClick }))
export const toast = { ok:t => push(t, 'ok', 3500), err:t => push(t, 'err', 6000), warn:(t, fn) => push(t, 'warn', 10000, fn), info:t => push(t, 'info', 3500) }
export const Toasts = () => {
  const [list, setList] = useState([])
  useEffect(() => {
    const f = t => { setList(l => [...l.slice(-4), t]); setTimeout(() => setList(l => l.filter(x => x.id !== t.id)), t.ms) }
    bus.add(f); return () => bus.delete(f)
  }, [])
  const icon = { ok:'✓', err:'!', warn:'⚠', info:'i' }
  return <div className="toasts" role="status" aria-live="polite">{list.map(t => <div key={t.id} className={'tst ' + t.kind} onClick={() => { t.onClick?.(); setList(l => l.filter(x => x.id !== t.id)) }}>
    <span className="ico">{icon[t.kind]}</span><span>{t.text}</span></div>)}</div>
}

// ---- number that counts up when it appears
export const Num = ({ v }) => {
  const s = String(v), m = s.match(/^(-?\d+(?:\.\d+)?)(.*)$/), [x, setX] = useState(0)
  useEffect(() => {
    if (!m) return
    const to = parseFloat(m[1]); let raf, t0
    const step = t => { t0 ??= t; const p = Math.min(1, (t - t0) / 700); setX(to * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf)
  }, [s])
  if (!m) return s
  const dec = (m[1].split('.')[1] || '').length
  return (dec ? x.toFixed(dec) : Math.round(x)) + m[2]
}
