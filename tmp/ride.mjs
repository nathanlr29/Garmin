import fs from "fs";
const src = fs.readFileSync("sortie.js", "utf8");
const BRF_STRICT = new Function(src.slice(src.indexOf("const BRF = `"), src.indexOf("async function brProfile")) + "; return BRF_STRICT")();
const BR = "https://brouter.de/brouter"; const out = { routes: {} };
const pr = await (await fetch(BR + "/profile", { method: "POST", body: BRF_STRICT })).json();
const R = {
  rhuys: [[48.1173,-1.6778],[47.967,-1.795],[47.809,-2.384],[47.699,-2.337],[47.660,-2.452],[47.628,-2.656],[47.595,-2.709],[47.528,-2.768],[47.501,-2.840],[47.548,-2.917],[47.585,-2.795],[47.665,-2.752]],
  briere: [[48.1173,-1.6778],[47.967,-1.795],[47.824,-1.810],[47.651,-2.084],[47.519,-2.303],[47.449,-2.318],[47.374,-2.293],[47.328,-2.429],[47.304,-2.448],[47.292,-2.512],[47.280,-2.430],[47.287,-2.392]],
  briere2: [[48.1173,-1.6778],[47.967,-1.795],[47.824,-1.810],[47.651,-2.084],[47.519,-2.303],[47.449,-2.318],[47.374,-2.293],[47.328,-2.429],[47.304,-2.448],[47.292,-2.512],[47.280,-2.430],[47.268,-2.340],[47.279,-2.212]],
};
for (const [k, w] of Object.entries(R)) {
  const ll = w.map(p => `${p[1]},${p[0]}`).join("|");
  for (let t = 0; t < 3; t++) try { const j = await (await fetch(`${BR}?lonlats=${ll}&profile=${pr.profileid}&alternativeidx=0&format=geojson`)).json();
    const f = j.features[0]; out.routes[k] = { km: f.properties["track-length"] / 1000, asc: f.properties["filtered ascend"], c: f.geometry.coordinates }; break; }
  catch (e) { out.routes[k] = String(e); await new Promise(r => setTimeout(r, 3000)); }
  await new Promise(r => setTimeout(r, 1500));
}
fs.writeFileSync("tmp/ride.json", JSON.stringify(out));
