import { useApp } from '../store';

export function Masthead(){
 const c=useApp();
 const name=c.profile.name || 'Athlete';
 return <header className="mast">
  <div className="word"><svg aria-hidden="true" width="34" height="28" viewBox="0 0 34 28"><path fill="currentColor" d="M0 24L11 4H18L7 24ZM10 24L21 4H34L31 10H25L23 14H29L26 20H20L18 24Z"/></svg>Crypto<span>Fit</span></div>
  <button type="button" aria-label="Open plan and settings" onClick={()=>c.setTab('plan')}>{name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase() || 'CF'}</button>
 </header>
}

/** Header artwork for the workout card and welcome screen: a gym scene (lift), a track with a
 *  heart-rate line (recovery run) or a stretch-and-hydrate scene (rest). Drawn in SVG, no images. */
export function GymArt({ kind = 'lift' }: { kind?: 'lift' | 'run' | 'rest' }) {
  const id = `ga-${kind}`;
  const sky = <>
    <linearGradient id={`${id}-bg`} x2="0" y2="1"><stop stopColor="#0a1940"/><stop offset=".7" stopColor="#173f92"/><stop offset="1" stopColor="#2a62d6"/></linearGradient>
    <radialGradient id={`${id}-spot`} cx="0.8" cy="0.05" r="0.75"><stop stopColor="#bcd6ff" stopOpacity=".55"/><stop offset=".45" stopColor="#5d95ff" stopOpacity=".18"/><stop offset="1" stopColor="#5d95ff" stopOpacity="0"/></radialGradient>
    <linearGradient id={`${id}-shade`}><stop stopColor="#091738"/><stop offset=".42" stopColor="#091738" stopOpacity=".92"/><stop offset=".92" stopColor="#091738" stopOpacity="0"/></linearGradient>
    <linearGradient id={`${id}-steel`} x2="0" y2="1"><stop stopColor="#f2f7ff"/><stop offset=".5" stopColor="#9db8e8"/><stop offset="1" stopColor="#4d6aa6"/></linearGradient>
    <linearGradient id={`${id}-plate`} x2="1"><stop stopColor="#0c2258"/><stop offset=".55" stopColor="#1b47a8"/><stop offset="1" stopColor="#0c2258"/></linearGradient>
  </>;
  const floor = <>
    <path fill="#081632" d="M0 186H400V230H0Z"/>
    <path stroke="#5d95ff" strokeOpacity=".35" strokeWidth="1.5" d="M150 186H400"/>
  </>;
  const plate = (x: number, ry: number, rx: number) => <g key={`${x}-${ry}`}>
    <ellipse cx={x + 3} cy={133} rx={rx} ry={ry} fill="#06112b"/>
    <ellipse cx={x} cy={133} rx={rx} ry={ry} fill={`url(#${id}-plate)`} stroke="#6fa2ff" strokeWidth="1.6"/>
    <ellipse cx={x} cy={133} rx={rx * 0.35} ry={ry * 0.18} fill="#cfe0ff" opacity=".9"/>
  </g>;
  return <svg className="summit gym-art" viewBox="0 0 400 230" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" data-art={kind}>
    <defs>{sky}</defs>
    <path fill={`url(#${id}-bg)`} d="M0 0H400V230H0Z"/>
    <path fill={`url(#${id}-spot)`} d="M0 0H400V230H0Z"/>
    {kind === 'lift' && <>
      {/* light beams */}
      <path fill="#9cc0ff" opacity=".07" d="M300 0L250 186H330Z"/><path fill="#9cc0ff" opacity=".05" d="M360 0L330 186H400Z"/>
      {floor}
      {/* kettlebell */}
      <path fill="none" stroke="#2f63cf" strokeWidth="5" d="M200 186c-3-20 21-20 18 0" transform="translate(0 -12)"/>
      <ellipse cx="209" cy="183" rx="15" ry="13" fill="#1d4bb0"/><ellipse cx="204" cy="179" rx="5" ry="3" fill="#8fb4ff" opacity=".6"/>
      {/* barbell on the floor */}
      <rect x="168" y="130" width="232" height="6" rx="3" fill={`url(#${id}-steel)`}/>
      {plate(262, 52, 13)}{plate(244, 40, 10)}
      <rect x="226" y="127" width="7" height="12" rx="2" fill={`url(#${id}-steel)`}/>
      {plate(372, 52, 13)}{plate(390, 40, 10)}
      <rect x="356" y="127" width="7" height="12" rx="2" fill={`url(#${id}-steel)`}/>
      {/* dumbbell */}
      <g transform="translate(286 200)"><rect x="-16" y="-2.5" width="32" height="5" rx="2.5" fill={`url(#${id}-steel)`}/>
        <rect x="-26" y="-11" width="11" height="22" rx="3" fill="#1b47a8" stroke="#6fa2ff" strokeWidth="1.2"/><rect x="15" y="-11" width="11" height="22" rx="3" fill="#1b47a8" stroke="#6fa2ff" strokeWidth="1.2"/></g>
      {/* chalk dust */}
      {Array.from({ length: 18 }, (_, i) => <circle key={i} cx={190 + (i * 53) % 205} cy={20 + (i * i * 17) % 120} r={i % 4 === 0 ? 1.3 : 0.7} fill="#e7f0ff" opacity=".55"/>)}
    </>}
    {kind === 'run' && <>
      {floor}
      {/* track lanes in perspective */}
      {[0, 1, 2, 3, 4].map((i) => <path key={i} fill="none" stroke="#e8f0ff" strokeOpacity={0.55 - i * 0.07} strokeWidth="1.6" d={`M${150 + i * 18} 230 C ${250 + i * 10} 200, ${330 + i * 8} 196, 400 ${186 - i * 1.5}`}/>)}
      <path fill="#1d4bb0" opacity=".35" d="M150 230C250 200 330 196 400 186V230Z"/>
      {/* heart-rate line */}
      <path fill="none" stroke="#5ce1b9" strokeWidth="6" strokeOpacity=".18" strokeLinejoin="round" d="M170 120H250L262 96L276 150L290 70L304 132L314 120H400"/>
      <path fill="none" stroke="#5ce1b9" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" d="M170 120H250L262 96L276 150L290 70L304 132L314 120H400"/>
      <circle cx="290" cy="70" r="4" fill="#d9fff2"/>
      {/* running shoe */}
      <g transform="translate(318 158) scale(1.05)"><path fill="#e8f0ff" d="M0 18C0 9 6 4 12 2L20 0L28 8C34 12 46 12 56 15C61 17 62 22 60 25H2C0 25 0 22 0 18Z"/>
        <path fill="#2f63cf" d="M0 22H60V27C60 29 58 30 56 30H4C2 30 0 29 0 27Z"/><path stroke="#2f63cf" strokeWidth="2" d="M17 6L23 12M21 4L27 10M25 3L31 9"/></g>
    </>}
    {kind === 'rest' && <>
      <mask id={`${id}-moon`}><rect width="400" height="230" fill="#fff"/><circle cx="344" cy="53" r="27" fill="#000"/></mask>
      <circle cx="330" cy="62" r="30" fill="#e8f4ff" opacity=".92" mask={`url(#${id}-moon)`}/>
      {Array.from({ length: 22 }, (_, i) => <circle key={i} cx={180 + (i * 61) % 215} cy={10 + (i * i * 11) % 100} r={i % 3 === 0 ? 1.1 : 0.6} fill="#fff" opacity=".7"/>)}
      {floor}
      {/* rolled yoga mat */}
      <rect x="200" y="160" width="90" height="26" rx="13" fill="#2f63cf"/><ellipse cx="290" cy="173" rx="8" ry="13" fill="#5d95ff"/>
      <ellipse cx="290" cy="173" rx="3.5" ry="6" fill="#163a86"/>
      {/* water bottle */}
      <rect x="318" y="118" width="26" height="68" rx="8" fill="#9cc0ff" opacity=".85"/><rect x="322" y="108" width="18" height="13" rx="3" fill="#e8f0ff"/>
      <rect x="318" y="146" width="26" height="40" rx="6" fill="#5d95ff" opacity=".7"/>
      {/* foam roller */}
      <rect x="355" y="166" width="45" height="20" rx="10" fill="#1b47a8"/>
    </>}
    <path fill={`url(#${id}-shade)`} d="M0 0H400V230H0Z"/>
  </svg>;
}

/** Kept for the welcome screen: the lifting scene. */
export const Summit = () => <GymArt kind="lift" />;
