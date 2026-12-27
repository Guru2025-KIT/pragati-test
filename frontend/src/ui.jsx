import { useState } from 'react'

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
