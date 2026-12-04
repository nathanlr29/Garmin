import fs from "fs";
const src = fs.readFileSync("sortie.js", "utf8");
const BRF_STRICT = new Function(src.slice(src.indexOf("const BRF = `"), src.indexOf("async function brProfile")) + "; return BRF_STRICT")();
const BR = "https://brouter.de/brouter"; const out = { routes: {} };
const pr = await (await fetch(BR + "/profile", { method: "POST", body: BRF_STRICT })).json();
const R = {
  oust: [[48.1173,-1.6778],[48.024,-1.746],[47.995,-1.778],[47.824,-1.810],[47.721,-1.849],[47.651,-2.084],[47.680,-2.200],[47.699,-2.337],[47.809,-2.384],[47.808,-2.153],[47.809,-1.946],[47.967,-1.795],[48.1173,-1.6778]],
  oust_rev: [[48.1173,-1.6778],[47.967,-1.795],[47.809,-1.946],[47.808,-2.153],[47.809,-2.384],[47.699,-2.337],[47.680,-2.200],[47.651,-2.084],[47.721,-1.849],[47.824,-1.810],[47.995,-1.778],[48.024,-1.746],[48.1173,-1.6778]],
  est: [[48.1173,-1.6778],[47.958,-1.498],[47.942,-1.230],[47.848,-0.949],[47.945,-0.912],[47.997,-0.713],[48.069,-0.771],[48.124,-1.209],[48.1173,-1.6778]],
};
for (const [k, w] of Object.entries(R)) {
  const ll = w.map(p => `${p[1]},${p[0]}`).join("|");
  for (let t = 0; t < 3; t++) try { const j = await (await fetch(`${BR}?lonlats=${ll}&profile=${pr.profileid}&alternativeidx=0&format=geojson`)).json();
    const f = j.features[0]; out.routes[k] = { km: f.properties["track-length"] / 1000, asc: f.properties["filtered ascend"], c: f.geometry.coordinates }; break; }
  catch (e) { out.routes[k] = String(e); await new Promise(r => setTimeout(r, 3000)); }
  await new Promise(r => setTimeout(r, 1500));
}
fs.writeFileSync("tmp/ride.json", JSON.stringify(out));
