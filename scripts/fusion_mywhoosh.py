"""Ponctuel (19/12/2026) : fusionne les 2 dernières séances MyWhoosh en un seul FIT pour Strava.
Ne touche ni Garmin ni data/. Réutilise mywhoosh.login/activities/download/disguise."""
import sys, tempfile
from pathlib import Path
import fitdecode
from fit_tool.fit_file import FitFile
from fit_tool.profile.messages.record_message import RecordMessage
from fit_tool.profile.messages.session_message import SessionMessage
sys.path.insert(0, str(Path(__file__).parent))
import os, mywhoosh as mw

tok, wid = mw.login(os.environ["MYWHOOSH_EMAIL"], os.environ["MYWHOOSH_PASSWORD"])
acts = mw.activities(tok)[:2][::-1]  # les 2 plus récentes, dans l'ordre
print("Séances :", [a.get("name") for a in acts])
tmp = Path(tempfile.mkdtemp())
fits = []
for i, a in enumerate(acts):
    p = tmp / f"s{i}.fit"
    mw.download(tok, wid, a["activityFileId"], p)
    fits.append(FitFile.from_file(str(p)))

def recs(f): return [r.message for r in f.records if isinstance(r.message, RecordMessage) and r.message.timestamp]
def sess(f): return next(r.message for r in f.records if isinstance(r.message, SessionMessage))
r1, r2 = recs(fits[0]), recs(fits[1])
assert max(m.timestamp for m in r1) < min(m.timestamp for m in r2), "séances qui se chevauchent"
off = max((m.distance or 0) for m in r1)
for m in r2:  # la distance repart de 0 dans la 2e séance : on la met bout à bout
    if m.distance is not None:
        m.distance += off
s1, s2 = sess(fits[0]), sess(fits[1])
s1.total_calories = (s1.total_calories or 0) + (s2.total_calories or 0) or None
s1.total_ascent = (s1.total_ascent or 0) + (s2.total_ascent or 0) or None
merged = type("M", (), {"records": fits[0].records + fits[1].records})()

orig = FitFile.from_file
FitFile.from_file = staticmethod(lambda p: merged if p == "MERGED" else orig(p))
out = Path("out/MyWhoosh_2026-12-19_fusion.fit"); out.parent.mkdir(exist_ok=True)
start, n, watts = mw.disguise("MERGED", out)
FitFile.from_file = orig

# contrôle indépendant avec fitdecode
pts, ses = 0, None
with fitdecode.FitReader(str(out)) as fr:
    for fm in fr:
        if isinstance(fm, fitdecode.FitDataMessage):
            if fm.name == "record": pts += 1
            elif fm.name == "session": ses = {f.name: f.value for f in fm.fields}
assert pts == len(r1) + len(r2) == n, (pts, len(r1), len(r2), n)
assert watts == sum(m.power or 0 for m in r1 + r2)
print(f"OK : {pts} points ({len(r1)} + {len(r2)})")
for k in ("start_time", "total_elapsed_time", "total_timer_time", "total_distance", "avg_power", "normalized_power",
          "max_power", "avg_heart_rate", "max_heart_rate", "avg_cadence", "total_calories", "total_ascent", "num_laps"):
    print(k, ses.get(k))
