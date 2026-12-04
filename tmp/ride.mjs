import fs from "fs";
const src = fs.readFileSync("sortie.js", "utf8");
const BRF_STRICT = new Function(src.slice(src.indexOf("const BRF = `"), src.indexOf("async function brProfile")) + "; return BRF_STRICT")();
const BR = "https://brouter.de/brouter"; const out = {};
const pr = await (await fetch(BR + "/profile", { method: "POST", body: BRF_STRICT })).json();
const w = [[48.1173,-1.6778],[47.958,-1.498],[47.942,-1.230],[47.848,-0.949],[47.945,-0.912],[47.997,-0.713],[48.069,-0.771],[48.124,-1.209],[48.1173,-1.6778]];
const ll = w.map(p => `${p[1]},${p[0]}`).join("|");
for (let t = 0; t < 3; t++) try {
  const j = await (await fetch(`${BR}?lonlats=${ll}&profile=${pr.profileid}&alternativeidx=0&format=geojson`)).json();
  const f = j.features[0]; out.km = f.properties["track-length"]; out.msg = f.properties.messages; break;
} catch (e) { out.err = String(e); await new Promise(r => setTimeout(r, 3000)); }
fs.writeFileSync("tmp/ride.json", JSON.stringify(out));
