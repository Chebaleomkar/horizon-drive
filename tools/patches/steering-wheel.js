// Touch steering choice: the stock left/right buttons, or an on-screen steering wheel.
//
// The wheel is turned by dragging around its centre, up to WHEEL_LOCK radians each way, and springs
// back when released. Its angle is sent as an analog steer value (-1..1) on the game's existing
// `touch:input` channel, which the input class (k5) already merges into the player's steering.
// The choice lives in Settings → Driving → Touch steering and is saved with the other UI prefs.

const { replaceOnce } = require('./util');

const WHEEL_LOCK = 2.1; // ~120° of wheel rotation for full lock

const WHEEL_SVG = [
  '<svg viewBox="0 0 100 100" aria-hidden="true">',
  '<circle cx="50" cy="50" r="43" fill="none" stroke="#0a0e1480" stroke-width="13"/>',
  '<circle cx="50" cy="50" r="43" fill="none" stroke="#ffffff4d" stroke-width="9"/>',
  '<path d="M50 3v11" stroke="#ffb866" stroke-width="9"/>',
  '<path d="M11 54h26M63 54h26M50 67v25" stroke="#ffffff52" stroke-width="7" stroke-linecap="round"/>',
  '<circle cx="50" cy="54" r="13" fill="#0a0e1499" stroke="#ffffff59" stroke-width="2"/>',
  '</svg>',
].join('');

// Methods added to the touch controls class (iE). `this.wheel`/`this.wheelRim` are built in its
// constructor; `this.onSteer` is set by the UI.
const WHEEL_METHODS =
  'setSteering(e){this.mode=e===`wheel`?`wheel`:`buttons`,this.el.classList.toggle(`is-wheel`,this.mode===`wheel`),this.releaseAll()}' +
  '_bindWheel(){let e=this.wheel,t=null,n=(e,n)=>Math.atan2(e-t.cx,t.cy-n),r=e=>e-Math.PI*2*Math.round(e/(Math.PI*2));' +
  'e.addEventListener(`pointerdown`,i=>{if(t)return;i.preventDefault(),i.stopPropagation(),e.setPointerCapture?.(i.pointerId);' +
  'let a=e.getBoundingClientRect();t={id:i.pointerId,cx:a.left+a.width/2,cy:a.top+a.height/2,r:a.width/2,last:0},t.last=n(i.clientX,i.clientY),e.classList.add(`is-down`)});' +
  // near the hub the angle is unstable, so ignore movement there
  'e.addEventListener(`pointermove`,i=>{if(!t||i.pointerId!==t.id||Math.hypot(i.clientX-t.cx,i.clientY-t.cy)<t.r*.22)return;' +
  'let a=n(i.clientX,i.clientY);this._wheelTo(this.wheelRot+r(a-t.last)),t.last=a});' +
  'this._wheelEnd=()=>{t&&(t=null,e.classList.remove(`is-down`),this._wheelTo(0))};' +
  'for(let k of[`pointerup`,`pointercancel`,`lostpointercapture`])e.addEventListener(k,i=>{t&&i.pointerId===t.id&&this._wheelEnd()});' +
  'e.addEventListener(`contextmenu`,e=>e.preventDefault())}' +
  `_wheelTo(e){let t=${WHEEL_LOCK};e=Math.max(-t,Math.min(t,e)),this.wheelRot=e,this.wheelRim.style.transform=\`rotate(\${e}rad)\`,` +
  'this.wheel.setAttribute(`aria-valuenow`,(e/t).toFixed(2)),this.onSteer?.(e/t)}';

const CSS = [
  '.hd-wheel{pointer-events:auto;touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;width:148px;height:148px;display:none;position:absolute;left:calc(14px + var(--safe-left));bottom:calc(14px + var(--safe-bottom))}',
  '.hd-touch.is-wheel .hd-wheel{display:block}',
  '.hd-touch.is-wheel .hd-steer{display:none}',
  '.hd-wheel__rim{width:100%;height:100%;transition:transform .22s var(--ease);filter:drop-shadow(0 6px 16px #0004)}',
  '.hd-wheel.is-down .hd-wheel__rim{transition:none}',
  '.hd-wheel svg{width:100%;height:100%;display:block}',
  '@media (max-width:700px),(max-height:520px){.hd-wheel{width:122px;height:122px;bottom:calc(8px + var(--safe-bottom))}}',
  '.hd:not(.is-touch) .hd-row--steering{display:none}',
].join('');

const EDITS = [
  // saved preference, default keeps the stock buttons
  ['$w(oE,{units:`kmh`,paint:null})', '$w(oE,{units:`kmh`,paint:null,steering:`buttons`})'],

  // touch controls: build the wheel next to the left/right pads
  ['this.steer=$(`div`,{class:`hd-steer`},this.steerLeft,this.steerRight);',
    'this.steer=$(`div`,{class:`hd-steer`},this.steerLeft,this.steerRight);' +
    `this.wheelRot=0,this.wheelRim=$(\`div\`,{class:\`hd-wheel__rim\`,html:\`${WHEEL_SVG}\`}),` +
    'this.wheel=$(`div`,{class:`hd-wheel`,role:`slider`,"aria-label":`Steering wheel`,"aria-valuemin":`-1`,"aria-valuemax":`1`,"aria-valuenow":`0`},this.wheelRim);'],
  ['$(`div`,{class:`hd-touch`,"aria-label":`Driving controls`,role:`group`},this.steer,',
    '$(`div`,{class:`hd-touch`,"aria-label":`Driving controls`,role:`group`},this.steer,this.wheel,'],
  ['for(let e of[n,r,i])this._bind(e,()=>e);', 'for(let e of[n,r,i])this._bind(e,()=>e);this._bindWheel();'],
  ['_bind(e,t){let n=e=>{let n=t(e),r=n.dataset.code', WHEEL_METHODS + '_bind(e,t){let n=e=>{let n=t(e),r=n.dataset.code'],
  ['releaseAll(){for(let e of[...this.pointers.keys()])this._release(e)}',
    'releaseAll(){for(let e of[...this.pointers.keys()])this._release(e);this._wheelEnd?.()}'],

  // UI: feed the wheel into the input channel and apply the saved choice
  ['this.touch=new iE(this.root),',
    'this.touch=new iE(this.root),this.touch.onSteer=t=>n(`touch:input`,{steer:t}),this.touch.setSteering(this.prefs.steering),'],
  ['units:e=>{this.prefs.units=e,this._savePrefs()},',
    'units:e=>{this.prefs.units=e,this._savePrefs()},steering:e=>{this.prefs.steering=e,this._savePrefs(),this.touch.setSteering(e)},'],
  ['units:s},i)', 'units:s,steering:this.prefs.steering},i)'],

  // settings drawer: Driving → Touch steering
  ['this.units=HT(`Units`,[[`kmh`,`km/h`],[`mph`,`mph`]],e=>t.units(e),`hd-segments--compact hd-segments--inline`)',
    'this.units=HT(`Units`,[[`kmh`,`km/h`],[`mph`,`mph`]],e=>t.units(e),`hd-segments--compact hd-segments--inline`),' +
    'this.steering=HT(`Touch steering`,[[`buttons`,`Buttons`],[`wheel`,`Wheel`]],e=>t.steering(e),`hd-segments--compact hd-segments--inline`)'],
  ['$(`span`,{class:`hd-row__label`,text:`Units`}),this.units.el)',
    '$(`span`,{class:`hd-row__label`,text:`Units`}),this.units.el),$(`div`,{class:`hd-row hd-row--steering`},$(`span`,{class:`hd-row__label`,text:`Touch steering`}),this.steering.el)'],
  ['update(e,{quality:t,muted:n,volume:r,units:i},a){', 'update(e,{quality:t,muted:n,volume:r,units:i,steering:hdSteer},a){'],
  ['this.units.select(i),', 'this.units.select(i),this.steering.select(hdSteer),'],

  ['.hd.is-touch .hd-touch{display:block}', '.hd.is-touch .hd-touch{display:block}' + CSS],
];

function apply(html) {
  EDITS.forEach(([from, to], i) => { html = replaceOnce(html, from, to, `steering-wheel #${i}`); });
  return html;
}

module.exports = { apply, WHEEL_LOCK };
