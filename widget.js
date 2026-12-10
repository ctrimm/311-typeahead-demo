// <city311-typeahead> — embeddable 311 service typeahead web component.
// One-line embed:
//   <script type="module" src="https://ctrimm.github.io/311-typeahead-demo/widget.js"></script>
//   <city311-typeahead model="https://your-city.example/model.json" city="your-city"></city311-typeahead>
// Inference is fully client-side; no keystroke leaves the resident's device.
// Fires a bubbling, composed "city311-select" CustomEvent with
// detail {service, city, aspect, prob} when a suggestion is chosen.
// You can also set the model programmatically: el.modelData = modelObject.
import { loadModel, predict } from "./typeahead.js";

let uid = 0;

class City311Typeahead extends HTMLElement {
  static get observedAttributes() { return ["model", "city", "placeholder", "label"]; }

  constructor() {
    super();
    this._model = null;
    this._results = [];
    this._active = -1;
    this._open = false;
    this._id = ++uid;
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host{display:block;font-family:"Public Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1b1b1b}
        label{display:block;font-weight:700;margin:0 0 .4rem}
        .wrap{position:relative}
        input{width:100%;box-sizing:border-box;font:inherit;font-size:1.06rem;line-height:1.4;
          padding:.65rem .8rem;border:2px solid #565c65;border-radius:0;background:#fff;color:#1b1b1b}
        input:focus{outline:4px solid #2491ff;outline-offset:0;border-color:#1b1b1b}
        ul{position:absolute;left:0;right:0;top:calc(100% + 2px);margin:0;padding:.25rem 0;list-style:none;
          background:#fff;border:2px solid #1b1b1b;box-shadow:0 8px 24px rgba(0,0,0,.18);z-index:50;max-height:19rem;overflow:auto}
        li{display:grid;grid-template-columns:1fr 6.5rem 3rem;gap:.7rem;align-items:center;
          padding:.55rem .8rem;cursor:pointer}
        li[aria-selected="true"]{background:#d9e8f6}
        .svc{font-weight:600}
        .aspect{display:block;font-weight:400;color:#565c65;font-size:.85rem}
        .bar{height:8px;background:#dfe1e2;overflow:hidden}
        .bar>i{display:block;height:100%;background:#005ea8}
        li:first-child .bar>i{background:#007a33}
        .pct{text-align:right;color:#565c65;font-variant-numeric:tabular-nums}
        .status{color:#565c65;font-size:.85rem;margin:.35rem 0 0}
        @media (max-width:480px){li{grid-template-columns:1fr 3rem}.bar{display:none}}
      </style>
      <label part="label" for="q-${this._id}"></label>
      <div class="wrap">
        <input id="q-${this._id}" type="text" role="combobox" aria-expanded="false"
               aria-controls="lb-${this._id}" aria-autocomplete="list" autocomplete="off"
               autocapitalize="off" spellcheck="false">
        <ul id="lb-${this._id}" role="listbox" aria-label="Suggested services" hidden></ul>
      </div>
      <p class="status" role="status"></p>`;
    this._input = root.querySelector("input");
    this._list = root.querySelector("ul");
    this._label = root.querySelector("label");
    this._status = root.querySelector(".status");
    this._input.addEventListener("input", () => this._render());
    this._input.addEventListener("keydown", e => this._onKey(e));
    this._input.addEventListener("blur", () => setTimeout(() => this._close(), 150));
    this._list.addEventListener("mousedown", e => {
      const li = e.target.closest("li[data-i]");
      if (li) { e.preventDefault(); this._choose(Number(li.dataset.i)); }
    });
  }

  connectedCallback() {
    this._label.textContent = this.getAttribute("label") || "What do you need help with?";
    this._input.placeholder = this.getAttribute("placeholder") || "Start typing, e.g. trash not picked up";
    const url = this.getAttribute("model");
    if (url && !this._model) this._load(url);
    else if (!this._model) this._status.textContent = "No model set yet.";
  }

  attributeChangedCallback(name, _old, value) {
    if (!this.isConnected) return;
    if (name === "model" && value) this._load(value);
    if (name === "city") this._render();
    if (name === "placeholder") this._input.placeholder = value || "";
    if (name === "label") this._label.textContent = value || "What do you need help with?";
  }

  set modelData(model) {
    this._model = loadModel(model);
    this._status.textContent = `Model ready · ${model.labels.length} services · runs locally`;
    this._render();
  }
  get modelData() { return this._model; }
  get value() { return this._input.value; }
  set value(v) { this._input.value = v; this._render(); }
  focus() { this._input.focus(); }

  async _load(url) {
    this._status.textContent = "Loading model…";
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      this.modelData = await r.json();
    } catch (e) {
      this._status.textContent = "Could not load the model: " + e.message;
    }
  }

  _render() {
    const text = this._input.value;
    this.dispatchEvent(new CustomEvent("city311-input", {
      bubbles: true, composed: true, detail: { value: text },
    }));
    if (!this._model || text.trim().length < 3) { this._close(); return; }
    const city = this.getAttribute("city") || undefined;
    this._results = predict(this._model, text, city, 5);
    this._active = this._results.length ? 0 : -1;
    this._open = this._results.length > 0;
    const pretty = a => a && a !== "other_unmapped"
      ? a.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "";
    this._list.innerHTML = this._results.map((r, i) => `
      <li role="option" id="opt-${this._id}-${i}" data-i="${i}"
          aria-selected="${i === this._active}">
        <span><span class="svc"></span>${pretty(r.aspect) ? `<span class="aspect">${pretty(r.aspect)}</span>` : ""}</span>
        <span class="bar"><i style="width:${Math.max(1.5, r.prob * 100).toFixed(1)}%"></i></span>
        <span class="pct">${(r.prob * 100).toFixed(0)}%</span>
      </li>`).join("");
    // Service names via textContent: model files are data, never markup.
    this._list.querySelectorAll(".svc").forEach((el, i) => el.textContent = this._results[i].service);
    this._list.hidden = !this._open;
    this._input.setAttribute("aria-expanded", String(this._open));
    this._syncActive();
  }

  _syncActive() {
    this._list.querySelectorAll("li").forEach((li, i) =>
      li.setAttribute("aria-selected", String(i === this._active)));
    if (this._active >= 0)
      this._input.setAttribute("aria-activedescendant", `opt-${this._id}-${this._active}`);
    else this._input.removeAttribute("aria-activedescendant");
  }

  _close() {
    this._open = false;
    this._list.hidden = true;
    this._input.setAttribute("aria-expanded", "false");
    this._input.removeAttribute("aria-activedescendant");
  }

  _choose(i) {
    const r = this._results[i];
    if (!r) return;
    this._input.value = r.service;
    this._close();
    this.dispatchEvent(new CustomEvent("city311-select", {
      bubbles: true, composed: true,
      detail: { service: r.service, city: r.city, aspect: r.aspect, prob: r.prob },
    }));
    this._status.textContent = "Selected: " + r.service;
  }

  _onKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!this._open) { this._render(); return; }
      const d = e.key === "ArrowDown" ? 1 : -1;
      this._active = (this._active + d + this._results.length) % this._results.length;
      this._syncActive();
    } else if (e.key === "Enter" && this._open && this._active >= 0) {
      e.preventDefault(); this._choose(this._active);
    } else if (e.key === "Escape") {
      this._close();
    }
  }
}

if (!customElements.get("city311-typeahead"))
  customElements.define("city311-typeahead", City311Typeahead);
export { City311Typeahead };
