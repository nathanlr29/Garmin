import fs from "fs"; import { execSync } from "child_process";
const src = fs.readFileSync("sortie.js", "utf8");
const BRF_STRICT = new Function(src.slice(src.indexOf("const BRF = `"), src.indexOf("async function brProfile")) + "; return BRF_STRICT")();
const BR = "https://brouter.de/brouter"; const out = { wx: {}, routes: {} };
const curl = u => execSync(`curl -s -m 60 "${u}"`).toString();
const P = { rennes:[48.1173,-1.6778], antrain:[48.46,-1.485], mont:[48.615,-1.509], cancale:[48.67,-1.851], stmalo:[48.649,-2.007], dinan:[48.456,-2.046], redon:[47.651,-2.084], rochebernard:[47.519,-2.303], chgontier:[47.828,-0.703], vitre:[48.124,-1.209], combourg:[48.41,-1.75], ploermel:[47.93,-2.4], vannes:[47.658,-2.76] };
for (const [k,[la,lo]] of Object.entries(P)) {
  for (const m of ["", "&models=meteofrance_seamless", "&models=ecmwf_ifs025", "&models=gfs_seamless"]) {
    try { out.wx[k + (m ? m.split("=")[1] : "")] = JSON.parse(curl(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code&daily=sunrise,sunset&timezone=Europe%2FParis&start_date=2026-12-05&end_date=2026-12-05${m}`)); }
    catch (e) { out.wx[k+m] = String(e); }
  }
}
const pr = await (await fetch(BR + "/profile", { method: "POST", body: BRF_STRICT })).json();
const R = {
  baie: [[48.1173,-1.6778],[48.2611,-1.6017],[48.46,-1.485],[48.5536,-1.5086],[48.615,-1.509],[48.605,-1.705],[48.602,-1.774],[48.670,-1.851],[48.649,-2.007],[48.570,-1.972],[48.456,-2.046],[48.329,-1.836],[48.1173,-1.6778]],
  baie_direct: [[48.1173,-1.6778],[48.2611,-1.6017],[48.46,-1.485],[48.5536,-1.5086],[48.615,-1.509],[48.605,-1.705],[48.602,-1.774],[48.670,-1.851],[48.649,-2.007],[48.570,-1.972],[48.41,-1.75],[48.1173,-1.6778]],
  vilaine: [[48.1173,-1.6778],[48.024,-1.746],[47.995,-1.778],[47.824,-1.810],[47.721,-1.849],[47.651,-2.084],[47.598,-2.107],[47.519,-2.303],[47.598,-2.107],[47.651,-2.084],[47.809,-1.946],[47.967,-1.795],[48.1173,-1.6778]],
};
for (const [k, w] of Object.entries(R)) for (const rev of [0, 1]) {
  const wp = rev ? [...w].reverse() : w, ll = wp.map(p => `${p[1]},${p[0]}`).join("|");
  try { const j = await (await fetch(`${BR}?lonlats=${ll}&profile=${pr.profileid}&alternativeidx=0&format=geojson`)).json();
    const f = j.features[0]; out.routes[k + (rev ? "_rev" : "")] = { km: f.properties["track-length"] / 1000, asc: f.properties["filtered ascend"], c: f.geometry.coordinates }; }
  catch (e) { out.routes[k + (rev ? "_rev" : "")] = String(e); }
  await new Promise(r => setTimeout(r, 1500));
}
fs.writeFileSync("tmp/ride.json", JSON.stringify(out));
