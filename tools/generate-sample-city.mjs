// Generates sample-city.csv: a SYNTHETIC city ("Exampleton") with invented
// services and template-generated descriptions. No real resident text.
// Deterministic (seeded) so the file is reproducible: node tools/generate-sample-city.mjs
import fs from "fs";
let a = 1234567;
const rng = () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = arr => arr[Math.floor(rng() * arr.length)];
const streets = ["Maple Ave","Oak Street","Cedar Blvd","Juniper Lane","Willow Court","Birchwood Drive",
  "Sycamore Street","Chestnut Ave","Hawthorne Road","Magnolia Drive","Poplar Street","Elmwood Ave"];
const spots = ["near the corner","by the bus stop","in front of my house","at the intersection",
  "halfway down the block","next to the park entrance","outside the library","near the school crossing"];
const openers = ["", "Hi, ", "Hello, ", "Please help: ", "Reporting that ", "There is ", "We have "];
const closers = ["", " Please send someone.", " This has been going on for days.", " Thank you.",
  " It is getting worse.", " Can this be fixed soon?", " Second time reporting this."];

// service -> description templates ({s}=street, {p}=spot)
const SERVICES = {
  "Pothole Repair": ["big pothole on {s} {p}", "pothole in the road on {s} damaging tires",
    "deep hole in the pavement {p} on {s}", "road surface crumbling on {s} {p}"],
  "Missed Trash Pickup": ["trash not picked up on {s}", "garbage bin still full after collection day on {s}",
    "missed trash collection {p}", "rubbish left behind on {s} again"],
  "Missed Recycling Pickup": ["recycling not collected on {s}", "blue bin missed again {p}",
    "recycling truck skipped our street {s}", "recyclables still at curb on {s}"],
  "Street Light Outage": ["street light out on {s} {p}", "lamp post dark for a week on {s}",
    "streetlight flickering then dead {p}", "no street lighting on {s} at night"],
  "Graffiti Removal": ["graffiti on the wall {p} on {s}", "spray paint tags on the bridge near {s}",
    "vandalism paint on the bus shelter {p}", "graffiti covering the sign on {s}"],
  "Abandoned Vehicle": ["abandoned car parked on {s} for weeks", "vehicle with flat tires left {p}",
    "old truck dumped on {s} with no plates", "car has not moved in a month on {s}"],
  "Noise Complaint": ["loud music all night near {s}", "neighbors partying loudly {p}",
    "construction noise early morning on {s}", "dog barking constantly near {s}"],
  "Water Leak": ["water leaking from a pipe on {s}", "burst water main flooding {s} {p}",
    "water bubbling up through pavement on {s}", "leaking hydrant spraying water {p}"],
  "Sewer Backup": ["sewage backing up into basement near {s}", "sewer smell and overflow {p}",
    "blocked sewer drain on {s}", "wastewater pooling in the street on {s}"],
  "Tree Trimming": ["tree branches hanging over sidewalk on {s}", "overgrown tree blocking the sign {p}",
    "dead tree leaning toward houses on {s}", "branches touching power lines near {s}"],
  "Sidewalk Repair": ["cracked sidewalk trip hazard on {s}", "sidewalk slab lifted by roots {p}",
    "broken pavement on footpath near {s}", "uneven sidewalk where kids walk on {s}"],
  "Park Maintenance": ["playground equipment broken at park near {s}", "park bench damaged {p}",
    "overgrown grass in the park by {s}", "litter and broken glass in playground near {s}"],
  "Animal Control": ["stray dog roaming on {s}", "raccoon in the attic near {s}",
    "dead animal in the road {p}", "aggressive dog off leash near {s}"],
  "Illegal Dumping": ["mattress dumped in alley off {s}", "someone dumped construction debris {p}",
    "tires and furniture dumped near {s}", "illegal dumping behind shops on {s}"],
  "Snow and Ice Removal": ["snow not plowed on {s}", "icy sidewalk dangerous {p}",
    "street still covered in snow near {s}", "ice sheet across the road on {s}"],
  "Traffic Signal Issue": ["traffic light stuck on red at {s}", "signal timing causing jams {p}",
    "crosswalk signal not working near {s}", "traffic lights flashing yellow on {s}"],
  "Flooding and Drainage": ["street flooding after rain on {s}", "storm drain blocked {p}",
    "standing water across road near {s}", "drain grate clogged with leaves on {s}"],
  "Building Code Violation": ["building work without permit on {s}", "unsafe scaffolding {p}",
    "property falling apart and vacant on {s}", "illegal conversion suspected near {s}"],
  "Leaf Collection": ["leaf piles not collected on {s}", "bags of leaves missed {p}",
    "leaves blocking drain near {s}", "yard waste pickup missed on {s}"],
  "Roadkill Removal": ["dead deer on {s} {p}", "animal carcass in bike lane near {s}",
    "roadkill needs removal on {s}", "dead raccoon by curb {p}"],
  "Parking Enforcement": ["car blocking driveway on {s}", "illegal parking in bike lane {p}",
    "vehicle parked on sidewalk near {s}", "expired plates parking all day on {s}"],
  "Overgrown Vegetation": ["weeds overgrowing vacant lot on {s}", "hedge blocking sidewalk {p}",
    "tall grass and weeds near {s}", "vines covering fence and path on {s}"],
  "Street Sweeping": ["street needs sweeping on {s}", "debris and gravel in road {p}",
    "broken glass across street near {s}", "dirt buildup along curb on {s}"],
  "Public Restroom Issue": ["restroom locked during park hours near {s}", "broken toilet in public restroom {p}",
    "restroom needs cleaning near {s}", "no water in park restroom by {s}"],
};
const rows = [["service_name", "description"]];
for (const [service, templates] of Object.entries(SERVICES)) {
  const seen = new Set();
  let made = 0, guard = 0;
  while (made < 150 && guard++ < 5000) {
    let d = pick(openers) + pick(templates)
      .replace("{s}", pick(streets)).replace("{p}", pick(spots)) + pick(closers);
    d = d.charAt(0).toUpperCase() + d.slice(1);
    if (seen.has(d)) continue;
    seen.add(d); rows.push([service, d]); made++;
  }
}
// shuffle data rows
const data = rows.slice(1);
for (let i = data.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [data[i], data[j]] = [data[j], data[i]]; }
const esc = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
fs.writeFileSync(new URL("../sample-city.csv", import.meta.url),
  [rows[0], ...data].map(r => r.map(esc).join(",")).join("\n") + "\n");
console.log("sample-city.csv:", data.length, "synthetic rows,", Object.keys(SERVICES).length, "invented services (Exampleton)");
