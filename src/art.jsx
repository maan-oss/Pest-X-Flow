import { h } from 'preact';
import { Icon } from './icons.jsx';

// Spot artwork for empty pages: a small scene in the app's own materials (cards, tints, the accent), so every empty
// page shows what will live there. Pure markup and CSS: it follows light/dark and the chosen accent.
const SCENE = { wrench: 'list', checkCircle: 'list', form: 'form', people: 'people', person: 'people', calendar: 'cal', chart: 'bars', receipt: 'doc', quote: 'doc', doc: 'doc', cart: 'doc', columns: 'kanban', pin: 'map', bell: 'stack', send: 'stack', folder: 'folder', camera: 'photo', clock: 'stack', lock: 'lock', trash: 'stack', warn: 'stack', inbox: 'stack', search: 'search' };
const L = (w, c = '') => <i class={`al ${c}`} style={`width:${w}%`} />;
function body(scene) {
  switch (scene) {
    case 'list': return <>{[78, 62, 70].map((w, i) => <div class="ar"><span class={`ack ${i === 0 ? 'on' : ''}`}>{i === 0 && <Icon name="check" size={10} sw={3.4} />}</span>{L(w, i === 0 ? 'dim' : '')}</div>)}</>;
    case 'form': return <><div class="afld">{L(40, 'sm')}<i class="abox" /></div><div class="afld">{L(30, 'sm')}<i class="abox" /></div><div class="ar">{L(46, 'acc')}</div></>;
    case 'people': return <>{[0, 1, 2].map((i) => <div class="ar"><span class={`aav a${i}`} />{L([64, 52, 58][i])}</div>)}</>;
    case 'cal': return <><div class="ahead">{L(42, 'sm')}</div><div class="agrid">{Array.from({ length: 21 }).map((_, i) => <i class={i === 9 ? 'on' : i === 16 || i === 4 ? 'mk' : ''} />)}</div></>;
    case 'bars': return <div class="abars">{[38, 62, 48, 84, 66].map((v, i) => <i style={`height:${v}%;animation-delay:${i * 70}ms`} class={i === 3 ? 'on' : ''} />)}</div>;
    case 'doc': return <><div class="adoch"><i class="alogo" />{L(30, 'sm')}</div>{L(80)}{L(64)}{L(72)}<div class="atot">{L(28, 'sm')}<b /></div></>;
    case 'kanban': return <div class="akan">{[2, 3, 1].map((n, c) => <div class="akc">{Array.from({ length: n }).map((_, i) => <i class={c === 1 && i === 0 ? 'on' : ''} />)}</div>)}</div>;
    case 'map': return <div class="amap"><i class="road r1" /><i class="road r2" /><i class="road r3" /><span class="apin"><Icon name="pin" size={22} sw={2.2} /></span></div>;
    case 'stack': return <>{[0, 1].map((i) => <div class={`anote n${i}`}><span class="aav a1" /><div class="grow">{L(70, 'sm')}{L(46, 'sm dim')}</div></div>)}</>;
    case 'folder': return <div class="afold"><i class="ftab" /><i class="fdoc" /><i class="fbody" /></div>;
    case 'photo': return <div class="aphoto"><i class="sun" /><i class="m1" /><i class="m2" /></div>;
    case 'lock': return <div class="alock"><i class="sh" /><i class="bd" /></div>;
    case 'search': return <><div class="asrch"><Icon name="search" size={14} sw={2.4} />{L(52, 'sm')}</div>{L(70)}{L(56)}</>;
    default: return <>{L(80)}{L(60)}{L(70)}</>;
  }
}
export function Art({ name = 'inbox', size }) {
  const scene = SCENE[name] || 'stack';
  return <div class={`art art-${scene}`} aria-hidden="true" style={size ? `--art:${size}` : ''}>
    <i class="aglow" /><i class="aground" />
    <div class="aback" />
    <div class="acard">{body(scene)}</div>
    <span class="abadge"><Icon name={name} size={22} sw={2.1} /></span>
    <i class="aspark s1" /><i class="aspark s2" /><i class="aspark s3" />
  </div>;
}

// Welcome artwork: the day's work as the app shows it, floating in three layers.
export function WelcomeArt() {
  return <div class="wart" aria-hidden="true">
    <i class="aglow" />
    <div class="wcard w1"><span class="wico" style="--c:var(--orange)"><Icon name="ant" size={18} sw={2.1} /></span><div class="grow"><b>Termite inspection</b><span>Today · 9:00am · Ashgrove</span></div><span class="wpill" style="--c:var(--blue)">Booked</span></div>
    <div class="wcard w2"><div class="wphoto"><i class="sun" /><i class="m1" /><i class="m2" /></div><div class="grow"><b>Inspection report</b><span>12 photos · sent to customer</span></div><span class="wck"><Icon name="check" size={13} sw={3.2} /></span></div>
    <div class="wcard w3"><span class="wico" style="--c:var(--green)"><Icon name="receipt" size={18} sw={2.1} /></span><div class="grow"><b>INV-1042</b><span>$279.00</span></div><span class="wpill" style="--c:var(--green)">Paid</span></div>
    <i class="aspark s1" /><i class="aspark s2" /><i class="aspark s3" />
  </div>;
}

// a spreadsheet turning into customer cards: used by onboarding and the import page. `run` keeps rows streaming across
export function ImportArt({ run, names = ['Aisha Haddad', 'Noah Singh', 'Ella Kowalski'], sub = (k) => `Next service · ${['Mar', 'Jun', 'Sep'][k]}` }) {
  return <div class={`sa-stage sa-imp ${run ? 'run' : ''}`} aria-hidden="true"><i class="aglow" />
    <div class="sa-sheet"><div class="sa-sh-top"><Icon name="table" size={13} sw={2.2} /><i /></div>{Array.from({ length: 6 }).map((_, r) => <div class="sa-sr" style={`--i:${r}`}>{[0, 1, 2].map(() => <i class={r === 0 ? 'h' : ''} />)}</div>)}</div>
    <span class="sa-arrow">{run ? <span class="sa-flow"><i /><i /><i /></span> : <Icon name="chevR" size={22} sw={2.6} />}</span>
    <div class="sa-people">{names.map((n, k) => <div class="sa-p" style={`--i:${k}`}><span class="sa-av">{n.split(' ').map((w) => w[0]).join('').slice(0, 2)}</span><div><b>{n}</b><span>{sub(k)}</span></div></div>)}</div>
  </div>;
}
// a document dropping into a tray, for export moments
export function FileArt({ kind = 'xlsx' }) {
  return <div class={`fart k-${kind}`} aria-hidden="true"><i class="aglow" /><div class="fart-doc"><span class="fart-fold" /><div class="fart-grid">{Array.from({ length: 12 }).map((_, i) => <i style={`--i:${i}`} />)}</div><b>{kind.toUpperCase()}</b></div></div>;
}
