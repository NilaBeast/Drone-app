// WebSocket Drone controller client
const wsUrl = `ws://${location.hostname}:81`; // hostname will be 192.168.4.1 when connected to AP
let ws;
const sensitivity = 40; // roll/pitch/yaw range +-40 (sensitivity A)
const sendIntervalMs = 50;

let state = { thr:0, roll:0, pitch:0, yaw:0 };

function logConn(txt, ok){
  const el = document.getElementById('conn');
  el.textContent = txt;
  el.style.color = ok ? '#6f6' : '#f66';
}

function connectWS(){
  if(ws && ws.readyState === WebSocket.OPEN) return;
  ws = new WebSocket(wsUrl);
  ws.onopen = ()=> { logConn('Connected', true); };
  ws.onclose = ()=> { logConn('Disconnected', false); };
  ws.onerror = (e)=> { logConn('Error', false); console.error(e); };
  ws.onmessage = (ev)=> {
    try {
      const data = JSON.parse(ev.data);
      document.getElementById('telemetry').textContent = JSON.stringify(data, null, 2);
    } catch(e) {
      console.log('RX', ev.data);
    }
  };
}

function sendCommand(cmd){
  if(!ws || ws.readyState !== WebSocket.OPEN) {
    console.warn('WS not open', cmd);
    return;
  }
  ws.send(cmd);
}

document.getElementById('connectBtn').onclick = connectWS;
document.getElementById('armBtn').onclick = ()=> sendCommand('ARM');
document.getElementById('disarmBtn').onclick = ()=> sendCommand('DISARM');
document.getElementById('stopBtn').onclick = ()=> sendCommand('STOP');
document.getElementById('incBtn').onclick = ()=> sendCommand('INC');
document.getElementById('decBtn').onclick = ()=> sendCommand('DEC');
document.getElementById('statusBtn').onclick = ()=> sendCommand('STATUS');

// motor sliders
['m1','m2','m3','m4'].forEach(id=>{
  const el = document.getElementById(id);
  const out = document.getElementById(id+'v');
  el.addEventListener('input', ()=> { out.textContent = el.value; });
  el.addEventListener('change', ()=> {
    sendCommand(`${id.toUpperCase()}:${el.value}`);
  });
});

// helper map
function mapRange(v, inMin, inMax, outMin, outMax){
  return (v - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;
}

// joystick drawing + handling
function makeStick(canvasId, onMove, options={}) {
  const c = document.getElementById(canvasId);
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  const r = Math.min(w,h)/6;
  let pointerId = null;
  let cx = w/2, cy = h/2;

  function draw(){
    ctx.clearRect(0,0,w,h);
    // outer circle
    ctx.beginPath(); ctx.arc(w/2,h/2, Math.min(w,h)/2 - 6, 0, Math.PI*2); ctx.strokeStyle='#444'; ctx.lineWidth=4; ctx.stroke();
    // handle
    ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fillStyle='#888'; ctx.fill();
  }

  function toLocal(e){
    const rect = c.getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const y = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
    return {x,y};
  }

  function pointerDown(e){
    e.preventDefault();
    const p = (e.touches && e.touches[0]) ? {x: e.touches[0].clientX, y: e.touches[0].clientY} : {x:e.clientX,y:e.clientY};
    pointerId = (e.pointerId !== undefined) ? e.pointerId : 't';
    const rect = c.getBoundingClientRect();
    const x = p.x - rect.left;
    const y = p.y - rect.top;
    cx = x; cy = y;
    draw();
    onMove(cx, cy, w, h);
  }

  function pointerMove(e){
    if(pointerId===null && e.touches && e.touches.length===0) return;
    e.preventDefault();
    const rect = c.getBoundingClientRect();
    let x, y;
    if (e.touches && e.touches.length>0) {
      x = e.touches[0].clientX - rect.left;
      y = e.touches[0].clientY - rect.top;
    } else {
      x = e.clientX - rect.left;
      y = e.clientY - rect.top;
    }
    // clamp to canvas
    x = Math.max(0, Math.min(w, x));
    y = Math.max(0, Math.min(h, y));
    cx = x; cy = y;
    draw();
    onMove(cx, cy, w, h);
  }

  function pointerUp(e){
    e.preventDefault();
    pointerId = null;
    // if we want non-centering (T2) for throttle: leave handle where released
    // For right stick we may want to auto-center: here we do NOT auto center; we keep values (T2 chosen)
    draw();
  }

  c.addEventListener('mousedown', pointerDown);
  c.addEventListener('mousemove', pointerMove);
  c.addEventListener('mouseup', pointerUp);
  c.addEventListener('touchstart', pointerDown);
  c.addEventListener('touchmove', pointerMove);
  c.addEventListener('touchend', pointerUp);

  draw();
  return {draw};
}

// Left stick: throttle(vertical) and yaw(horizontal)
makeStick('leftStick', (cx,cy,w,h) => {
  // throttle: map vertical: top -> 255, bottom -> 0
  const thr = Math.round(mapRange(h - cy, 0, h, 0, 255));
  const yaw = Math.round(mapRange(cx, 0, w, -sensitivity, sensitivity));
  state.thr = Math.max(0, Math.min(255, thr));
  state.yaw = Math.max(-sensitivity, Math.min(sensitivity, yaw));
  document.getElementById('thrVal').textContent = state.thr;
  document.getElementById('yawVal').textContent = state.yaw;
});

// Right stick: roll(horizontal) and pitch(vertical)
makeStick('rightStick', (cx,cy,w,h) => {
  const roll = Math.round(mapRange(cx, 0, w, -sensitivity, sensitivity));
  const pitch = Math.round(mapRange(h - cy, 0, h, -sensitivity, sensitivity)); // up positive
  state.roll = Math.max(-sensitivity, Math.min(sensitivity, roll));
  state.pitch = Math.max(-sensitivity, Math.min(sensitivity, pitch));
  document.getElementById('rollVal').textContent = state.roll;
  document.getElementById('pitchVal').textContent = state.pitch;
});

// Send loop
setInterval(()=>{
  if(ws && ws.readyState === WebSocket.OPEN) {
    const msg = `${state.thr},${state.roll},${state.pitch},${state.yaw}`;
    ws.send(msg);
  }
}, sendIntervalMs);

// initial attempt to connect automatically
setTimeout(connectWS, 800);

// also wire yaw button momentary control
document.getElementById('yawVal').textContent = '0';
document.getElementById('yawLeftBtn')?.addEventListener('click', ()=>{ state.yaw = -sensitivity; });
document.getElementById('yawRightBtn')?.addEventListener('click', ()=>{ state.yaw = sensitivity; });

// ensure motor slider sends on change (already hooked)
['m1','m2','m3','m4'].forEach(id=>{
  document.getElementById(id).addEventListener('change', ()=>{
    const v = document.getElementById(id).value;
    document.getElementById(id+'v').textContent = v;
    sendCommand(`${id.toUpperCase()}:${v}`);
  });
});
