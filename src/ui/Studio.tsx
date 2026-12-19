import { useApp } from '../store';

export function Masthead(){
 const c=useApp();
 const name=c.profile.name || 'Athlete';
 return <header className="mast">
  <div className="word"><svg aria-hidden="true" width="34" height="28" viewBox="0 0 34 28"><path fill="currentColor" d="M0 24L11 4H18L7 24ZM10 24L21 4H34L31 10H25L23 14H29L26 20H20L18 24Z"/></svg>Crypto<span>Fit</span></div>
  <button type="button" aria-label="Open plan and settings" onClick={()=>c.setTab('plan')}>{name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase() || 'CF'}</button>
 </header>
}

export function Summit(){
 return <svg className="summit" viewBox="0 0 400 230" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
  <defs>
   <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#102159"/><stop offset=".63" stopColor="#458aff"/><stop offset="1" stopColor="#accaff"/></linearGradient>
   <linearGradient id="ice" x2=".3" y2="1"><stop stopColor="#e5faff"/><stop offset=".7" stopColor="#4f92ff"/></linearGradient>
   <linearGradient id="shade"><stop stopColor="#091738"/><stop offset=".42" stopColor="#091738" stopOpacity=".95"/><stop offset=".95" stopColor="#091738" stopOpacity="0"/></linearGradient>
  </defs>
  <path fill="url(#sky)" d="M0 0H400V230H0Z"/>
  {Array.from({length:36},(_,i)=><circle key={i} cx={175+i*67%225} cy={8+i*i*13%80} r={i%3===0?1:.6} fill="white" opacity=".7"/>)}
  <circle cx="326" cy="80" r="43" fill="#c3edff" opacity=".12"/>
  <circle cx="326" cy="80" r="34" fill="#ecfaff"/>
  <path fill="#689fff" d="M0 180L217 110L243 122L260 108L266 109L281 94L316 109L369 76L380 82L400 68V230H0Z"/>
  <path fill="#2354ae" d="M0 180L231 118L256 132L289 106L305 102L330 73L348 96L356 99L369 116L400 94V230H0Z"/>
  <path fill="url(#ice)" d="M330 73L321 98L309 110L315 101L286 123L305 102ZM330 73L348 96L356 99L369 116L349 103L343 100L346 106Z"/>
  <path fill="#123686" d="M0 190L241 126L265 110L276 110L295 85L303 95L318 102L342 132L369 122L400 95V230H0Z"/>
  <path fill="url(#ice)" d="M295 85L289 109L275 125L279 113L244 142L258 123L265 110L276 110ZM295 85L303 95L318 102L342 132L320 118L303 103Z"/>
  <path fill="#0c2461" d="M0 201L250 142L278 148L313 127L331 133L360 110L366 111L389 93L400 103V230H0Z"/>
  <path fill="#3675df" d="M389 93L376 119L378 110L344 134L360 110L366 111Z"/>
  <path fill="#081532" d="M0 154L216 132L292 169L329 154L369 142L400 115V230H0Z"/>
  {Array.from({length:60},(_,i)=>{const h=8+i*27%23;return <path key={i} fill="#081532" transform={`translate(${220+i*3.2} ${180-Math.abs(24-i)*1.4}) scale(${h/25})`} d="M0 -25L-4 -14H-2L-6 -6H-3L-8 3H8L3 -6H6L2 -14H4Z"/>})}
  <path fill="url(#shade)" d="M0 0H400V230H0Z"/>
 </svg>
}
