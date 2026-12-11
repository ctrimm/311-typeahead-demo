// Agent-assist mock: a simulated 311 call console. The resident's words stream
// in (simulated, typed, or via the browser's SpeechRecognition where available),
// the routing model categorizes in real time, and a pertinent-information panel
// surfaces mock per-aspect guidance. Simulated transcript is invented; the
// agency/SLA/collect-info content is generic mock data, labeled as such in the UI.
import { loadModel, predict, predictAspects } from "./typeahead.js";

const SIMULATED_CALL =
  "Hi, yeah, I'm calling about my trash. The cart has been sitting at the curb since Tuesday " +
  "and nobody picked it up, and now the raccoons are getting into it. My neighbors on the " +
  "whole block got theirs collected, it looks like they just skipped our house.";

const MOCK_INFO = {
  sanitation_waste: { agency: "Public Works — Solid Waste", sla: "Re-collection within 2 business days (mock)", collect: ["Service address", "Cart size / lid closed?", "Missed since which pickup day"], related: ["Recycling missed pickup", "Bulk item pickup", "Cart repair"] },
  streets_roads: { agency: "Public Works — Streets", sla: "Inspect within 5 business days (mock)", collect: ["Nearest cross street", "Lane blocked?", "Photo if available"], related: ["Street sweeping", "Curb repair", "Pothole patching"] },
  street_lighting: { agency: "Public Works — Electrical", sla: "Repair within 7–10 days (mock)", collect: ["Pole number if visible", "Whole block or single light"], related: ["Traffic signal outage", "Downed wire (urgent)"] },
  parking_vehicles: { agency: "Parking Enforcement", sla: "Officer check within 24h (mock)", collect: ["Plate / description", "How long parked", "Blocking driveway?"], related: ["Abandoned vehicle", "Permit questions"] },
  water_sewer_drains: { agency: "Water / Sewer Utility", sla: "Same-day for active leaks (mock)", collect: ["Water shutoff needed?", "Inside or street side", "Flooding?"], related: ["Drain blockage", "Water quality"] },
  pests_animals: { agency: "Animal Services", sla: "Response within 48h (mock)", collect: ["Animal type / contained?", "Anyone bitten or at risk"], related: ["Dead animal removal", "Stray pickup"] },
  noise: { agency: "Code Enforcement / Non-emergency", sla: "Log + follow-up (mock)", collect: ["Times it occurs", "Source address"], related: ["Property maintenance"] },
  parks_trees: { agency: "Parks & Forestry", sla: "Inspect within 10 days (mock)", collect: ["Tree on public or private land", "Blocking sidewalk/road?"], related: ["Park maintenance", "Stump removal"] },
  housing_building: { agency: "Code Enforcement — Housing", sla: "Inspect within 5 days (mock)", collect: ["Tenant or owner", "Heat/water working?"], related: ["Permits", "Vacant property"] },
  permits_construction: { agency: "Permitting Office", sla: "Callback within 2 days (mock)", collect: ["Permit number if any", "Work type"], related: ["Inspections", "Zoning questions"] },
  traffic_signals_signs: { agency: "Traffic Engineering", sla: "Signal outage: same day (mock)", collect: ["Intersection", "Signal dark or flashing"], related: ["Street lights", "Sign replacement"] },
  sidewalks: { agency: "Public Works — Sidewalks", sla: "Inspect within 10 days (mock)", collect: ["Trip hazard height", "Nearest address"], related: ["Curb ramps", "Snow/ice clearing"] },
  environment_air: { agency: "Environmental Health", sla: "Investigate within 5 days (mock)", collect: ["Odor/smoke source", "When strongest"], related: ["Illegal dumping"] },
  public_health: { agency: "Public Health", sla: "Callback within 2 days (mock)", collect: ["Nature of concern", "Anyone ill?"], related: ["Food establishment complaints"] },
  transit_mobility: { agency: "Transit Agency", sla: "Callback within 2 days (mock)", collect: ["Route / stop", "Accessibility need"], related: ["Bus stop maintenance"] },
  benefits_human_services: { agency: "Human Services", sla: "Callback within 2 days (mock)", collect: ["Program in question", "Best callback number"], related: ["Food assistance", "Utility assistance"] },
  public_safety: { agency: "Non-emergency / Public Safety", sla: "Same day (mock)", collect: ["Immediate danger? If yes, 911", "Location"], related: ["Street lighting", "Graffiti"] },
  other_unmapped: { agency: "311 General Intake", sla: "Route within 1 business day (mock)", collect: ["Best callback number", "Location"], related: ["General questions"] },
};
const pretty = (a) => a.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function mountAgentAssist(root, { modelUrl = "model.json", city = "louisville" } = {}) {
  root.innerHTML = `
  <style>
    .aa{border:1px solid #1f2937;border-radius:14px;overflow:hidden;background:#0f172a;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
    .aa-head{display:flex;align-items:center;gap:.7rem;padding:.7rem 1rem;background:#111827;border-bottom:1px solid #1f2937;flex-wrap:wrap}
    .aa-dot{width:.65rem;height:.65rem;border-radius:50%;background:#64748b}
    .aa-dot.live{background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.2)}
    .aa-head b{font-size:.95rem}.aa-timer{font-variant-numeric:tabular-nums;color:#94a3b8}
    .aa-head .sp{flex:1}
    .aa button{font:inherit;font-weight:600;padding:.45rem .9rem;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer}
    .aa button.primary{background:#2563eb;border-color:#2563eb;color:#fff}
    .aa button:disabled{opacity:.45;cursor:default}
    .aa button:focus-visible{outline:3px solid #38bdf8;outline-offset:2px}
    .aa-grid{display:grid;grid-template-columns:1fr 1fr;gap:0}
    @media(max-width:720px){.aa-grid{grid-template-columns:1fr}}
    .aa-pane{padding:1rem;min-height:15rem}
    .aa-pane+.aa-pane{border-left:1px solid #1f2937}
    @media(max-width:720px){.aa-pane+.aa-pane{border-left:none;border-top:1px solid #1f2937}}
    .aa-label{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8;margin:0 0 .6rem;font-weight:700}
    .aa-transcript{font-size:1.02rem;line-height:1.6;min-height:6.5rem}
    .aa-transcript .cursor{color:#38bdf8}
    .aa-typed{width:100%;box-sizing:border-box;margin-top:.8rem;padding:.55rem .7rem;border-radius:8px;border:1px solid #334155;background:#111827;color:#e2e8f0;font:inherit}
    .aa-svc{margin-bottom:.55rem}
    .aa-svc .row{display:flex;justify-content:space-between;gap:1rem;font-size:.95rem}
    .aa-bar{height:.45rem;background:#1e293b;border-radius:99px;margin-top:.25rem;overflow:hidden}
    .aa-bar i{display:block;height:100%;background:#38bdf8;border-radius:99px;transition:width .25s}
    .aa-svc.top .row{font-weight:700;color:#fff}.aa-svc.top .aa-bar i{background:#22c55e}
    .aa-info{margin-top:1rem;background:#111827;border:1px solid #1f2937;border-radius:10px;padding:.85rem 1rem;font-size:.92rem;line-height:1.55}
    .aa-info h4{margin:0 0 .4rem;font-size:.95rem;color:#fff}
    .aa-info ul{margin:.3rem 0;padding-left:1.15rem;color:#cbd5e1}
    .aa-note{padding:.7rem 1rem;border-top:1px solid #1f2937;color:#94a3b8;font-size:.85rem;line-height:1.5}
    .aa-tag{display:inline-block;background:#422006;border:1px solid #a16207;color:#fde68a;border-radius:999px;padding:.05rem .55rem;font-size:.75rem;font-weight:700}
  </style>
  <div class="aa">
    <div class="aa-head">
      <span class="aa-dot" data-aa="dot"></span><b>Agent assist — live call mock</b>
      <span class="aa-timer" data-aa="timer">00:00</span><span class="sp"></span>
      <button type="button" class="primary" data-aa="play">Play simulated call</button>
      <button type="button" data-aa="mic" hidden>Use microphone</button>
      <button type="button" data-aa="reset">Reset</button>
    </div>
    <div class="aa-grid">
      <div class="aa-pane">
        <p class="aa-label">Resident (transcript)</p>
        <div class="aa-transcript" data-aa="transcript" aria-live="polite">Press play and an invented resident describes a problem, word by word, the way it arrives on a call.</div>
        <input class="aa-typed" data-aa="typed" type="text" placeholder="…or type what the resident says" aria-label="Type what the resident says">
      </div>
      <div class="aa-pane">
        <p class="aa-label">Routing suggestions (agent view)</p>
        <div data-aa="suggestions"><p style="color:#94a3b8;margin:0">Waiting for the resident to speak…</p></div>
        <div class="aa-info" data-aa="info" hidden></div>
      </div>
    </div>
    <p class="aa-note">Mock console, invented resident, <span class="aa-tag">mock</span> agency/SLA guidance —
    a real deployment wires this panel to the city's own service directory. Categorization runs on this
    device. The simulated call needs no microphone; if you use the mic button, speech recognition is
    provided by your browser and audio handling depends on the browser vendor.</p>
  </div>`;
  const $ = (n) => root.querySelector(`[data-aa="${n}"]`);
  let model = null, timer = null, seconds = 0, playing = null, recognition = null;
  fetch(modelUrl).then((r) => r.json()).then((m) => { model = loadModel(m); }).catch(() => {});

  function render(text) {
    if (!model || text.trim().length < 3) return;
    const top = predict(model, text, city, 4);
    const aspect = predictAspects(model, text, city, 1)[0];
    $("suggestions").innerHTML =
      top.map((s, i) => `<div class="aa-svc${i === 0 ? " top" : ""}"><div class="row"><span>${s.service}</span><span>${(s.prob * 100).toFixed(0)}%</span></div><div class="aa-bar"><i style="width:${Math.max(2, s.prob * 100)}%"></i></div></div>`).join("") +
      (aspect ? `<p style="color:#94a3b8;margin:.6rem 0 0">Topic: <b style="color:#e2e8f0">${pretty(aspect.aspect)}</b> ${(aspect.prob * 100).toFixed(0)}%</p>` : "");
    const info = MOCK_INFO[top[0].aspect] || MOCK_INFO.other_unmapped;
    const el = $("info");
    el.hidden = false;
    el.innerHTML = `<h4>Pertinent information — ${top[0].service} <span class="aa-tag">mock</span></h4>
      <div>Owning agency: <b>${info.agency}</b></div>
      <div>Typical SLA: ${info.sla}</div>
      <div style="margin-top:.4rem">Collect from the resident:<ul>${info.collect.map((c) => `<li>${c}</li>`).join("")}</ul></div>
      <div>Related: ${info.related.join(" · ")}</div>`;
  }
  function startTimer() {
    stopTimer(); seconds = 0; $("dot").classList.add("live");
    timer = setInterval(() => { seconds++; $("timer").textContent =
      String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0"); }, 1000);
  }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; $("dot").classList.remove("live"); }
  function reset() {
    if (playing) clearInterval(playing); playing = null;
    if (recognition) { try { recognition.stop(); } catch {} recognition = null; }
    stopTimer(); seconds = 0; $("timer").textContent = "00:00";
    $("transcript").textContent = "Press play and an invented resident describes a problem, word by word, the way it arrives on a call.";
    $("typed").value = "";
    $("suggestions").innerHTML = `<p style="color:#94a3b8;margin:0">Waiting for the resident to speak…</p>`;
    $("info").hidden = true; $("play").disabled = false;
  }
  $("play").addEventListener("click", () => {
    reset(); startTimer(); $("play").disabled = true;
    const words = SIMULATED_CALL.split(" "); let i = 0;
    playing = setInterval(() => {
      i++;
      const text = words.slice(0, i).join(" ");
      $("transcript").innerHTML = text.replace(/</g, "&lt;") + (i < words.length ? ' <span class="cursor">▌</span>' : "");
      render(text);
      if (i >= words.length) { clearInterval(playing); playing = null; $("play").disabled = false; }
    }, 320);
  });
  $("reset").addEventListener("click", reset);
  $("typed").addEventListener("input", (e) => {
    $("transcript").textContent = e.target.value || "…";
    render(e.target.value);
  });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    const mic = $("mic"); mic.hidden = false;
    mic.addEventListener("click", () => {
      if (recognition) { recognition.stop(); return; }
      reset(); startTimer();
      recognition = new SR();
      recognition.continuous = true; recognition.interimResults = true; recognition.lang = "en-US";
      mic.textContent = "Stop microphone";
      recognition.onresult = (e) => {
        const text = [...e.results].map((r) => r[0].transcript).join(" ");
        $("transcript").textContent = text; render(text);
      };
      recognition.onend = () => { recognition = null; mic.textContent = "Use microphone"; stopTimer(); };
      recognition.onerror = () => { $("transcript").textContent = "Microphone recognition failed in this browser — the simulated call and typed input still work."; };
      recognition.start();
    });
  }
  return { reset };
}
