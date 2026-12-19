"""Tests des scripts Garmin (course à pied) : python3 tests/test_garmin.py
Réponses factices (vides, None, champs manquants, échelles de vitesse), flux de course (build_stream)
et lecture d'un vrai FIT de course construit à la main (fitdecode requis, sinon ce test est sauté).
Le dossier tests/ n'est pas déployé."""
import io
import struct
import sys
import types
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
try:
    import garminconnect  # noqa: F401
except ImportError:  # les tests de lecture n'ont pas besoin de la vraie bibliothèque
    m = types.ModuleType("garminconnect")
    for n in ("Garmin", "GarminConnectAuthenticationError", "GarminConnectConnectionError", "GarminConnectTooManyRequestsError"):
        setattr(m, n, type(n, (Exception,), {}))
    sys.modules["garminconnect"] = m
import fetch_garmin as fg  # noqa: E402
import recovery as rc  # noqa: E402
import fetch_poi as fp  # noqa: E402
import montre as mt  # noqa: E402

rc.time.sleep = lambda s: None   # pas d'attente entre deux appels factices

try:
    import fitdecode  # noqa: F401
except ImportError:
    fitdecode = None
try:
    import fit_tool  # noqa: F401
except ImportError:
    fit_tool = None


# ---------------------------------------------------------------- Extraits bruts publiés
class RawScrub(unittest.TestCase):
    def test_pas_d_identifiant_de_compte_ni_d_appareil(self):
        r = rc._raw([{"userProfilePK": 1, "pace": 250, "x": {"userId": 2, "deviceId": 3, "primaryTrainingDevice": 4, "ok": 5}}])
        self.assertEqual(r, '[{"pace": 250, "x": {"ok": 5}}]')


# ---------------------------------------------------------------- Respiration de la nuit au dixième
class Respiration(unittest.TestCase):
    def test_moyenne_au_dixieme(self):
        ep = [{"startTimeGMT": i, "respirationValue": v} for i, v in enumerate([11.0] * 12 + [13.0] * 3 + [-1, 0, None, "x", True])]
        self.assertEqual(rc.read_resp({"wellnessEpochRespirationDataDTOList": ep}), {"rx": 11.4})

    def test_autre_liste_et_absence(self):
        ep = [{"respirationAverageValue": 12.5}] * 10
        self.assertEqual(rc.read_resp({"wellnessEpochRespirationAveragesList": ep}), {"rx": 12.5})
        self.assertEqual(rc.read_resp({"wellnessEpochRespirationDataDTOList": [{"respirationValue": 12}] * 9}), {}, "trop peu de mesures")
        self.assertEqual(rc.read_resp({}), {})
        self.assertEqual(rc.read_resp(None), {})


# ---------------------------------------------------------------- Seuil lactique
class LactateThreshold(unittest.TestCase):
    def test_echelles_de_vitesse(self):
        # 4:13/km = 3,953 m/s ; Garmin la rend parfois ÷ 10, ou en km/h
        for raw in (3.953, 0.3953, 14.23):
            self.assertAlmostEqual(rc.pace_from_speed(raw), 253, delta=2, msg=raw)
        self.assertIsNone(rc.pace_from_speed(0.05))   # 3 h/km : n'importe quoi
        self.assertIsNone(rc.pace_from_speed(30))     # 33 s/km
        for bad in (None, 0, -1, "3.9", True):
            self.assertIsNone(rc.pace_from_speed(bad))

    def test_reponse_de_la_bibliotheque(self):
        r = {"speed_and_heart_rate": {"speed": 0.39, "heartRate": 172, "calendarDate": "2026-02-18T08:00:00.0"}, "power": {"functionalThresholdPower": 320}}
        self.assertEqual(rc.read_lt(r), {"pace": 256, "hr": 172, "d": "2026-02-18"})
        self.assertEqual(rc.read_lt({"speed_and_heart_rate": {"speed": 3.9}}), {"pace": 256})  # FC et date absentes
        self.assertEqual(rc.read_lt({"x": {"speed": 3.9, "hearRate": 170}}).get("hr"), 170)     # coquille de Garmin
        self.assertIsNone(rc.read_lt({"speed_and_heart_rate": {"speed": 0.002}}))
        for empty in (None, {}, [], {"speed_and_heart_rate": {"speed": None, "heartRate": None}}, "x"):
            self.assertIsNone(rc.read_lt(empty))


# ---------------------------------------------------------------- Prédictions
class Races(unittest.TestCase):
    def test_latest_et_historique(self):
        latest = {"calendarDate": "2026-10-09", "time5K": 1200.0, "time10K": 2500, "timeHalfMarathon": 5500, "timeMarathon": 11700}
        h1 = [{"calendarDate": "2026-10-07", "time5K": 1210, "time10K": 2520, "timeHalfMarathon": 5520, "timeMarathon": 11800},
              {"calendarDate": "2026-10-08", "time5K": 1210, "time10K": 2520, "timeHalfMarathon": 5520, "timeMarathon": 11800},  # identique : sauté
              {"calendarDate": "2026-10-09", "time5K": 1200, "time10K": 2500, "timeHalfMarathon": 5500, "timeMarathon": 11700}]
        r = rc.read_races(latest, [h1, None, {}])
        self.assertEqual({k: r[k] for k in ("5k", "10k", "hm", "m", "d")}, {"5k": 1200, "10k": 2500, "hm": 5500, "m": 11700, "d": "2026-10-09"})
        self.assertEqual(r["hist"], [["2026-10-07", 1210, 2520, 5520, 11800], ["2026-10-09", 1200, 2500, 5500, 11700]])

    def test_champs_manquants_ou_aberrants(self):
        r = rc.read_races({"time5K": 1200, "time10K": 5}, [])      # 10 km en 5 s : écarté
        self.assertEqual(r, {"5k": 1200})
        self.assertIsNone(rc.read_races(None, []))
        self.assertIsNone(rc.read_races({}, [[], {}, None]))
        self.assertIsNone(rc.read_races({"time5K": None}, [[{"calendarDate": "2026-01-01"}]]))


# ---------------------------------------------------------------- Séries hebdo, tolérance, records, VO2max
class Series(unittest.TestCase):
    def test_une_valeur_par_semaine(self):
        r = {"groupMap": {"2026-10-05": {"groupAverage": 7000}, "2026-10-12": {"groupAverage": 7100}}}
        self.assertEqual(rc.read_series(r, ("overallScore", "groupAverage"), 0, 30000), [["2026-10-05", 7000], ["2026-10-12", 7100]])
        daily = [{"calendarDate": f"2026-10-0{d}", "overallScore": 40 + d} for d in range(5, 10)]   # lun 5 -> ven 9 : même semaine
        self.assertEqual(rc.read_series({"hillScoreDTOList": daily}, ("overallScore",), 0, 200), [["2026-10-09", 49]])
        for empty in (None, {}, [], [{"calendarDate": "2026-10-05"}], {"x": [{"calendarDate": "2026-10-05", "overallScore": "n/a"}]}):
            self.assertEqual(rc.read_series(empty, ("overallScore",), 0, 200), [])

    def test_tolerance(self):
        r = [{"startDate": "2026-10-05", "acuteLoad": 420.123, "chronicLoad": 380, "name": "x"}, {"startDate": "2026-10-12"}]
        self.assertEqual(rc.read_tol(r), [["2026-10-05", {"acuteLoad": 420.12, "chronicLoad": 380}]])
        for empty in (None, [], {}, [{}]):
            self.assertEqual(rc.read_tol(empty), [])

    def test_records_course_seulement(self):
        items = [
            {"typeId": 3, "activityType": "running", "value": 1185.4, "activityId": 11, "prStartTimeGmt": 1771059600000, "prStartTimeGmtFormatted": "2026-02-14T09:00:00.0", "prStartTimeLocal": None},
            {"typeId": 3, "activityType": "running", "value": 1300.0, "activityId": 10, "prStartTimeGmtFormatted": "2025-06-01T09:00:00.0"},  # ancien record
            {"typeId": 5, "activityType": "running", "value": 5460, "activityId": 12, "prStartTimeGmt": 1772289026000},          # horodatage seul : 28/02/2026
            {"typeId": 7, "activityType": "running", "value": 32100.5, "activityId": 13, "prStartTimeLocalFormatted": "2026-03-01T09:00:00.0"},
            {"typeId": 3, "activityType": "cycling", "value": 900, "activityId": 14},      # pas de la course
            {"typeId": 3, "activityType": "running", "value": 12, "activityId": 15},        # 5 km en 12 s
            {"typeId": 99, "activityType": "running", "value": 1000}, "x", None,
        ]
        r = rc.read_pr(items)
        self.assertEqual(r["5k"], [1185, "2026-02-14", 11])
        self.assertEqual(r["hm"], [5460, "2026-02-28", 12])
        self.assertEqual(r["long"][0], 32100.5)
        self.assertEqual(sorted(r), ["5k", "hm", "long"])
        for empty in (None, [], {}, [{}], {"personalRecords": []}):
            self.assertIsNone(rc.read_pr(empty))
        self.assertEqual(rc.read_pr({"records": [items[0]]})["5k"][0], 1185)

    def test_vo2_course_seulement_generic(self):
        mm = [{"calendarDate": "2026-10-05", "generic": {"calendarDate": "2026-10-05", "vo2MaxPreciseValue": 63.7}, "cycling": {"calendarDate": "2026-10-05", "vo2MaxPreciseValue": 55.0}},
              {"generic": {"vo2MaxValue": 63}, "calendarDate": "2026-10-09"}, {"generic": None, "calendarDate": "2026-10-10"}]
        self.assertEqual(rc.read_vo2_run(mm), [("2026-10-05", 63.7), ("2026-10-09", 63.0)])
        for empty in (None, [], {}, [{"cycling": {"vo2MaxPreciseValue": 55}}]):
            self.assertEqual(rc.read_vo2_run(empty), [])


    def test_vo2_velo_sans_melange(self):
        mm = [{"generic": {"calendarDate": "2026-03-01", "vo2MaxPreciseValue": 57.3}},
              {"generic": {"calendarDate": "2026-03-10", "vo2MaxPreciseValue": 57.5}, "cycling": {"calendarDate": "2026-03-10", "vo2MaxPreciseValue": 59.0}},
              {"generic": {"calendarDate": "2026-11-22", "vo2MaxPreciseValue": 58.0}},
              {"cycling": {"calendarDate": "2026-11-21", "vo2MaxValue": 61}}]
        self.assertEqual(rc.read_vo2_bike(mm), [("2026-03-01", 57.3), ("2026-03-10", 59.0), ("2026-11-21", 61.0)], "course seulement avant le premier vélo")
        self.assertEqual(rc.read_vo2_bike([mm[0]]), [("2026-03-01", 57.3)], "sans vélo : la valeur générique")
        self.assertEqual(rc.read_vo2_bike(None), [])

# ---------------------------------------------------------------- fetch_run_profile : appels indépendants
class FakeApi:
    def __init__(self, **resp):
        self.resp, self.calls = resp, []

    def _get(self, name, *a, **kw):
        self.calls.append(name)
        v = self.resp.get(name)
        if isinstance(v, Exception):
            raise v
        return v

    def __getattr__(self, name):
        if name.startswith("get_"):
            return lambda *a, **kw: self._get(name, *a, **kw)
        raise AttributeError(name)


TODAY = date(2026, 10, 9)


class RunProfile(unittest.TestCase):
    def test_tout_vide_ou_en_erreur(self):
        for api in (FakeApi(), FakeApi(get_lactate_threshold=RuntimeError("404"), get_personal_record=ValueError("x"),
                                        get_hill_score={}, get_endurance_score=[], get_running_tolerance=None)):
            run, raw = rc.fetch_run_profile(api, date(2026, 1, 1), TODAY)
            self.assertEqual(run, {"d": "2026-10-09", "v": rc.RUN_V})
            self.assertTrue(set(raw) <= set(rc.RUN_RAW))

    def test_un_appel_en_erreur_ne_bloque_pas_les_autres(self):
        api = FakeApi(get_lactate_threshold=RuntimeError("boom"), get_race_predictions={"time5K": 1200},
                      get_personal_record=[{"typeId": 3, "activityType": "running", "value": 1190, "activityId": 1}])
        run, _ = rc.fetch_run_profile(api, date(2026, 1, 1), TODAY, mm=[{"generic": {"vo2MaxPreciseValue": 63.7}, "calendarDate": "2026-10-09"}])
        self.assertNotIn("lt", run)
        self.assertEqual(run["races"]["5k"], 1200)
        self.assertEqual(run["pr"]["5k"][0], 1190)
        self.assertEqual(run["vo2"], [("2026-10-09", 63.7)])

    def test_historique_decoupe_en_demandes_d_un_an(self):
        api = FakeApi()
        rc.fetch_run_profile(api, date(2026, 1, 1), TODAY)
        self.assertEqual(api.calls.count("get_race_predictions"), 1 + 2)   # du jour + 1er mars 2025 -> aujourd'hui en 2 fois

    def test_limite_429_interrompt_et_garde_l_ancien_bloc(self):
        api = FakeApi(get_race_predictions=type("GarminConnectTooManyRequestsError", (Exception,), {})("429"))
        self.assertIsNone(rc.fetch_run_profile(api, date(2026, 1, 1), TODAY))
        old = {"run": {"d": "2026-10-08", "lt": {"pace": 250}}, "raw": {"runLt": "x", "ftp": "y"}}
        prof = rc.fetch_profile(_ProfileApi(api), date(2026, 1, 1), TODAY, old)
        self.assertEqual(prof["run"], old["run"])
        self.assertEqual(prof["raw"]["runLt"], "x")

    def test_une_fois_par_jour(self):
        api = _ProfileApi(FakeApi())
        old = {"run": {"d": "2026-10-09", "v": rc.RUN_V, "lt": {"pace": 250}}, "raw": {"runLt": "x"}}
        prof = rc.fetch_profile(api, date(2026, 1, 1), TODAY, old)
        self.assertEqual(prof["run"], old["run"])                       # repris tel quel
        self.assertFalse([c for c in api.inner.calls if c in ("get_lactate_threshold", "get_race_predictions", "get_personal_record",
                                                              "get_running_tolerance", "get_endurance_score", "get_hill_score")])
        prof = rc.fetch_profile(_ProfileApi(FakeApi()), date(2026, 1, 1), TODAY, {"run": {"d": "2026-10-08", "v": rc.RUN_V}})
        self.assertEqual(prof["run"]["d"], "2026-10-09")                # la veille : on rafraîchit
        prof = rc.fetch_profile(_ProfileApi(FakeApi()), date(2026, 1, 1), TODAY, {"run": {"d": "2026-10-09", "v": 1, "lt": {"pace": 250}}})
        self.assertNotIn("lt", prof["run"])                             # ancien format : relu même si c'est le même jour


class Weight(unittest.TestCase):
    BC = {"dateWeightList": [
        {"calendarDate": "2026-10-01", "weight": 72450.0, "timestampGMT": 100, "bodyFat": 14.2},
        {"calendarDate": "2026-10-01", "weight": 72100.0, "timestampGMT": 200},
        {"calendarDate": "2026-10-05", "weight": 71800.0, "date": 300},
        {"calendarDate": "2026-10-06", "weight": 999.0}],
        "totalAverage": {"from": 1, "until": 2, "weight": 72000.0}}

    def test_lecture(self):
        self.assertEqual(rc.read_weight(self.BC), [["2026-10-01", 72.1], ["2026-10-05", 71.8]])   # dernière pesée du jour, hors plage écartée
        self.assertEqual(rc.read_weight(None), [])

    def test_profil_en_repli_et_echec(self):
        api = FakeApi(get_body_composition={"dateWeightList": []}, get_user_profile={"userData": {"weight": 73000.0}})
        self.assertEqual(rc.fetch_weight(api, date(2026, 1, 1), TODAY), ([], 73.0))
        api = FakeApi(get_body_composition=self.BC)
        self.assertEqual(rc.fetch_weight(api, date(2026, 1, 1), TODAY)[0][-1], ["2026-10-05", 71.8])
        self.assertNotIn("get_user_profile", api.calls)                  # pesées présentes : profil non lu
        api = FakeApi(get_body_composition=RuntimeError("500"))
        self.assertEqual(rc.fetch_weight(api, date(2026, 1, 1), TODAY, {"weight": [["2026-10-01", 72.1]]})[0], [["2026-10-01", 72.1]])
        prof = rc.fetch_profile(_ProfileApi(FakeApi(get_body_composition=self.BC)), date(2026, 1, 1), TODAY,
                                {"run": {"d": "2026-10-09", "v": rc.RUN_V}})
        self.assertEqual(prof["weight"][-1], ["2026-10-05", 71.8])


class _ProfileApi:
    """Les appels vélo de fetch_profile répondent vide ; les appels course sont ceux de l'API factice."""
    def __init__(self, inner):
        self.inner = inner

    def __getattr__(self, name):
        if name in ("get_cycling_ftp", "get_functional_threshold_power_range", "get_max_metrics_range", "get_heart_rate_zones"):
            return lambda *a, **kw: None
        return getattr(self.inner, name)


# ---------------------------------------------------------------- Flux de course
T0 = datetime(2026, 10, 9, 18, 0, 0, tzinfo=timezone.utc)


def run_recs(n=400, **extra):
    out = []
    for i in range(n):
        r = {"timestamp": T0 + timedelta(seconds=i), "heart_rate": 150 + i // 40, "cadence": 86, "fractional_cadence": 0.5,
             "enhanced_speed": 3.9, "power": 280, "step_length": 1125.0, "stance_time": 240.0, "vertical_oscillation": 85.0,
             "position_lat": int(48.1 / (180 / 2 ** 31)), "position_long": int(-1.7 / (180 / 2 ** 31))}
        r.update(extra)
        out.append(r)
    return out


class Streams(unittest.TestCase):
    def test_course(self):
        st = fg.build_stream(1, run_recs(), 400, run=True)
        self.assertEqual(st["c"][0], 173)             # (86 + 0,5) × 2 pas/min
        self.assertIn(st["sl"][0], (112, 113))     # 1 125 mm -> 112,5 cm
        self.assertEqual(st["gct"][0], 240)
        self.assertEqual(st["vo"][0], 8.5)            # 85 mm -> 8,5 cm
        self.assertEqual(st["p"][0], 280)
        self.assertEqual(st["v"][0], 140)             # 3,9 m/s = 14,04 km/h (× 10)

    def test_champs_optionnels_absents(self):
        recs = [{k: v for k, v in r.items() if k not in ("step_length", "stance_time", "vertical_oscillation", "fractional_cadence", "power")} for r in run_recs()]
        st = fg.build_stream(1, recs, 400, run=True)
        self.assertEqual(st["c"][0], 172)
        for k in ("sl", "gct", "vo", "p"):
            self.assertNotIn(k, st)

    def test_valeurs_aberrantes_ecartees(self):
        st = fg.build_stream(1, run_recs(step_length=65535.0, stance_time=0.0, vertical_oscillation=9000.0), 400, run=True)
        for k in ("sl", "gct", "vo"):
            self.assertNotIn(k, st)

    def test_velo_inchange(self):
        st = fg.build_stream(2, run_recs(), 400)       # run=False : cadence brute, pas de champs course
        self.assertEqual(st["c"][0], 86)
        for k in ("sl", "gct", "vo"):
            self.assertNotIn(k, st)

    def test_tapis_sans_gps(self):
        self.assertIn("g", fg.build_stream(3, run_recs(), 400, run=True))   # le retrait du GPS se fait dans update_streams
        self.assertTrue({"VirtualRide", "treadmill_running", "virtual_run"} <= fg.NO_GPS_TYPES)

    def test_sport(self):
        self.assertEqual([fg.sport_of({"t": t}) for t in ("Ride", "VirtualRide", "running", "trail_running", "treadmill_running", "track_running", "virtual_run", "walking", "strength_training")],
                         ["bike", "bike", "run", "run", "run", "run", "run", None, None])


# ---------------------------------------------------------------- Vrai FIT de course
def _crc(data, crc=0):
    tbl = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400]
    for b in data:
        for nib in (b & 0xF, (b >> 4) & 0xF):
            crc = (((crc >> 4) & 0x0FFF) ^ tbl[crc & 0xF] ^ tbl[nib])
    return crc


def make_fit(n=400):
    """FIT minimal : un message record (timestamp, FC, cadence, vitesse, puissance, cadence fractionnaire, dynamique de course)."""
    fields = [(253, 4, 0x86), (3, 1, 0x02), (4, 1, 0x02), (6, 2, 0x84), (7, 2, 0x84), (53, 1, 0x02), (39, 2, 0x84), (41, 2, 0x84), (85, 2, 0x84)]
    body = bytes([0x40, 0, 0]) + struct.pack("<HB", 20, len(fields)) + b"".join(struct.pack("BBB", *f) for f in fields)
    ts0 = int((T0 - datetime(1989, 12, 31, tzinfo=timezone.utc)).total_seconds())
    for i in range(n):
        # vitesse 1 000 / m·s⁻¹ ; fractional_cadence ×128 ; oscillation et longueur de pas ×10 ; temps de contact ×10
        body += bytes([0x00]) + struct.pack("<IBBHHBHHH", ts0 + i, 155, 86, 3900, 280, 64, 850, 2405, 11250)
    head = struct.pack("<BBHI4s", 14, 0x20, 2132, len(body), b".FIT") + b"\x00\x00"
    blob = head + body
    return blob + struct.pack("<H", _crc(blob))


@unittest.skipUnless(fitdecode, "fitdecode non installé")
class RealFit(unittest.TestCase):
    def test_fit_records_puis_flux(self):
        recs = fg.fit_records(make_fit())
        self.assertEqual(len(recs), 400)
        st = fg.build_stream(9, recs, 400, run=True)
        self.assertEqual(st["c"][0], 173)
        self.assertEqual(st["p"][0], 280)
        self.assertIn(st["sl"][0], (112, 113))
        self.assertEqual(st["vo"][0], 8.5)
        self.assertEqual(st["gct"][0], 240)    # 240,5 ms
        self.assertAlmostEqual(st["v"][0], 140, delta=1)



# ---------------------------------------------------------------- MyWhoosh : réécriture du FIT
def make_mywhoosh_fit(path, n=600):
    """Séance MyWhoosh factice : en-tête de l'appli (fabricant 331), vélo virtuel, puissance et cardio."""
    from fit_tool.fit_file_builder import FitFileBuilder
    from fit_tool.profile.messages.file_id_message import FileIdMessage
    from fit_tool.profile.messages.record_message import RecordMessage
    from fit_tool.profile.messages.session_message import SessionMessage
    b = FitFileBuilder(auto_define=True)
    t0 = int(T0.timestamp() * 1000)
    fid = FileIdMessage()
    fid.type, fid.manufacturer, fid.product, fid.time_created = 4, 331, 1, t0
    b.add(fid)
    for i in range(n):
        r = RecordMessage()
        r.timestamp, r.power, r.heart_rate, r.cadence, r.distance, r.speed = t0 + i * 1000, 200 + i % 50, 140, 90, i * 9.0, 9.0
        b.add(r)
    s = SessionMessage()
    s.timestamp, s.start_time, s.sport, s.sub_sport = t0 + n * 1000, t0, 2, 58
    b.add(s)
    b.build().to_file(str(path))


@unittest.skipUnless(fit_tool and fitdecode, "fit-tool ou fitdecode non installé")
class MyWhooshIdentity(unittest.TestCase):
    def head(self, path):
        out = {}
        with fitdecode.FitReader(str(path)) as fr:
            for f in fr:
                if isinstance(f, fitdecode.FitDataMessage) and f.name in ("file_id", "device_info", "session") and f.name not in out:
                    out[f.name] = {("product" if x.name == "garmin_product" else x.name): x.raw_value for x in f.fields}
        return out

    def disguised(self):
        import json, tempfile
        import mywhoosh as mw
        d = Path(tempfile.mkdtemp())
        make_mywhoosh_fit(d / "mw.fit")
        start, npts, watts = mw.disguise(d / "mw.fit", d / "out.fit")
        self.assertEqual(npts, 600)
        self.assertEqual(watts, sum(200 + i % 50 for i in range(600)))
        return self.head(d / "out.fit")

    def test_appli_tacx(self):
        h = self.disguised()
        self.assertEqual((h["file_id"]["manufacturer"], h["file_id"]["product"], h["file_id"]["serial_number"]), (89, 20533, 1))
        self.assertEqual(h["device_info"]["manufacturer"], 89)
        self.assertEqual((h["session"]["sport"], h["session"]["sub_sport"]), (2, 58))   # reste du vélo virtuel
        self.assertEqual(h["session"]["avg_power"], round(sum(200 + i % 50 for i in range(600)) / 600))


class MyWhooshWait(unittest.TestCase):
    """Séance envoyée sur Garmin : on attend qu'elle soit analysée, pour la récupérer au même passage."""
    T0 = datetime(2026, 11, 16, 18, 0, tzinfo=timezone.utc)

    def run_wait(self, replies, timeout=120):
        import mywhoosh as mw
        calls, now = [], [0.0]

        class Api:
            def get_activities(self, start, n):
                calls.append(n)
                r = replies[min(len(calls), len(replies)) - 1]
                if isinstance(r, Exception):
                    raise r
                return r

        def sleep(s):
            now[0] += s
        n = mw.wait_on_garmin(Api(), [self.T0.timestamp() * 1000], timeout=timeout, step=8, sleep=sleep, clock=lambda: now[0])
        return n, len(calls), now[0]

    def act(self, minutes=1, tl=None):
        t = (self.T0 + timedelta(minutes=minutes)).strftime("%Y-%m-%d %H:%M:%S")
        return {"startTimeGMT": t, "manufacturer": "TACX", **({"activityTrainingLoad": tl} if tl else {})}

    def test_attend_la_seance_et_sa_charge(self):
        n, calls, waited = self.run_wait([[], [], [self.act()], [self.act(tl=85)]])
        self.assertEqual((n, calls, waited), (1, 4, 24))

    def test_erreur_reseau_puis_seance(self):
        n, calls, _ = self.run_wait([ValueError("coupure"), [self.act(tl=60)]])
        self.assertEqual((n, calls), (1, 2))

    def test_abandon_a_l_echeance(self):
        n, calls, waited = self.run_wait([[self.act(minutes=10, tl=50)]], timeout=40)   # autre séance, à 10 min
        self.assertEqual(n, 0)
        self.assertLessEqual(waited, 40)
        n, _, _ = self.run_wait([[self.act()]], timeout=40)                               # listée sans charge
        self.assertEqual(n, 1)

    def test_rien_d_envoye(self):
        import mywhoosh as mw
        self.assertEqual(mw.wait_on_garmin(object(), []), 0)


# ---------------------------------------------------------------- Confidentialité des traces publiées
class Privacy(unittest.TestCase):
    HOME = (48.0, -1.7)

    def ray(self, bearing, km=15, step=50):
        """Sortie en ligne droite qui part du domicile dans la direction donnée (degrés)."""
        import math
        b = math.radians(bearing)
        return [(self.HOME[0] + i * step * math.cos(b) / 110540,
                 self.HOME[1] + i * step * math.sin(b) / (111320 * math.cos(math.radians(self.HOME[0]))))
                for i in range(int(km * 1000 / step))]

    def test_pas_de_cercle_autour_du_domicile(self):
        import random
        import statistics
        rnd = random.Random(1)
        first = [fg.private_trace(self.ray(b), 400, 400, rnd)[0] for b in range(0, 360, 12)]
        d = [fg.dist_m(p, self.HOME) for p in first]
        self.assertGreaterEqual(min(d), 1400 - 60)          # rayon de 400 m + au moins 1 km le long du tracé
        self.assertGreater(statistics.pstdev(d), 150)        # plus de cercle commun d'où retrouver le centre

    def test_les_deux_bouts_et_trace_courte(self):
        import random
        pts = self.ray(90, km=15)
        t = fg.private_trace(pts + pts[::-1], 400, 2000, random.Random(2))   # aller-retour : fin aussi au domicile
        self.assertGreater(fg.dist_m(t[-1], self.HOME), 1300)
        self.assertIsNone(fg.private_trace(self.ray(0, km=3), 400, 400, random.Random(3)))   # 3 km : rien ne reste

    def test_flux_et_migration(self):
        import random
        g = [list(p) for p in self.ray(45, km=10)]
        out = fg.trim_stream_g([0] * 5 + g + [0] * 5, random.Random(4))
        kept = [p for p in out if p]
        self.assertEqual(len(out), len(g) + 10)              # même longueur : les autres mesures restent alignées
        self.assertGreater(fg.dist_m(kept[0], self.HOME), 950)
        self.assertLess(len(kept), len(g))
        self.assertIsNone(fg.trim_trace([list(p) for p in self.ray(0, km=2)], random.Random(5)))


class RecoveryKeepsOldDay(unittest.TestCase):
    def test_un_appel_en_echec_n_efface_pas_la_nuit(self):
        import json
        import json, tempfile
        tmp = Path(tempfile.mkdtemp()) / "recovery.json"
        today = datetime.now(rc.TZ).date().isoformat()
        tmp.write_text(json.dumps({"days": {today: {"d": today, "f": 1, "sl": 27000, "hrv": 61, "wx": {"tMin": 9.0}}}}))
        saved = rc.JSON_FILE, rc.weather, rc.fetch_profile
        rc.JSON_FILE, rc.weather, rc.fetch_profile = tmp, (lambda *a: {}), (lambda *a, **k: {})
        try:
            rc.run(FakeApi(get_sleep_data=RuntimeError("500"), get_hrv_data=RuntimeError("500")))
        finally:
            rc.JSON_FILE, rc.weather, rc.fetch_profile = saved
        day = json.loads(tmp.read_text())["days"][today]
        self.assertEqual((day["sl"], day["hrv"], day["wx"]), (27000, 61, {"tMin": 9.0}))


# ---------------------------------------------------------------- Points d'arrêt préparés (data/poi)
class PoiTiles(unittest.TestCase):
    def test_memes_filtres_et_champs_que_le_site(self):
        js = (Path(__file__).resolve().parent.parent / "arrets.js").read_text(encoding="utf-8")
        for f in fp.FILTERS:
            self.assertIn(f"A('{f}')", js)
        self.assertIn(", ".join(f'"{k}"' for k in fp.KEEP_T), js.replace("\n", " "))

    def test_grille(self):
        t = fp.tiles()
        self.assertEqual(len(t), 6 * 12)
        self.assertIn("48.0_-2.0", t)   # Rennes
        self.assertIn("48.0_-5.0", t)   # Brest
        self.assertIn("48.0,-2.0,48.5,-1.5", fp.query("48.0_-2.0"))

    def test_compact(self):
        self.assertEqual(fp.compact({"type": "way", "id": 5, "center": {"lat": 48.123456, "lon": -1.7}, "tags": {"landuse": "cemetery", "x": 1}}),
                         {"id": "w5", "lat": 48.12346, "lon": -1.7, "t": {"landuse": "cemetery"}})
        self.assertIsNone(fp.compact({"type": "node", "id": 1, "lat": 48, "lon": -1, "tags": {"tourism": "viewpoint"}}))
        self.assertIsNone(fp.compact({"type": "way", "id": 2, "tags": {}}))
        tags = {"shop": "bakery", "name": "Au Bon Pain", "addr:city": "Betton", "website": "https://x.fr", "phone": "+33 2 99 00 00 00",
                "check_date:opening_hours": "2025-03-01", "fixme": "x"}
        self.assertEqual(fp.compact({"type": "node", "id": 3, "lat": 48, "lon": -1, "tags": tags})["t"],
                         {k: v for k, v in tags.items() if k != "fixme"})

    def test_ancien_format_rafraichi_peu_a_peu(self):
        from datetime import date
        t = fp.tiles()
        idx = {x: "2026-10-20" for x in t[1:]}
        ver = {x: fp.FORMAT_V for x in t[3:]}
        ver[t[2]] = 1
        todo = fp.todo(idx, ver, date(2026, 10, 26))
        self.assertEqual(todo, [t[0], t[1], t[2]])  # jamais fait, puis ancien format (sans entrée = version 1) ; les autres sont frais
        idx[t[5]] = "2026-10-01"  # plus vieux que 14 jours, au bon format : après les anciens formats
        self.assertEqual(fp.todo(idx, ver, date(2026, 10, 26)), [t[0], t[1], t[2], t[5]])


# ---------------------------------------------------------------- Séances clés course → calendrier Garmin (scripts/montre.py)
SEANCES = __import__("json").loads((Path(__file__).resolve().parent / "fixtures" / "montre_seances.json").read_text())


class _WatchApi:
    """Faux Garmin Connect : bibliothèque, calendrier, activités reliées aux séances prévues."""
    def __init__(self, fail_on=None):
        self.n, self.calls, self.fail_on, self.sched, self.linked = 1000, [], fail_on, {}, set()

    def upload_workout(self, j):
        if self.fail_on == "upload":
            raise RuntimeError("panne")
        self.n += 1
        self.calls.append(("up", j["workoutName"], self.n))
        return {"workoutId": self.n}

    def schedule_workout(self, wid, d):
        sid = wid * 10 + len(self.sched)
        self.sched[sid] = (wid, d)
        self.calls.append(("sched", wid, d))
        return {"workoutScheduleId": sid, "calendarDate": d}

    def get_scheduled_workout_by_id(self, sid):
        self.calls.append(("get", sid))
        return {"workoutScheduleId": sid, "associatedActivityId": 555 if sid in self.linked else None}

    def unschedule_workout(self, sid):
        self.sched.pop(sid, None)
        self.calls.append(("unsched", sid))

    def delete_workout(self, wid):
        self.calls.append(("del", wid))


def _wk(i, mon, days, done=False):
    v = {"mon": mon, "days": days, "done": done, **{k: x for k, x in SEANCES[i].items() if k != "sig"}}
    v["sig"] = mt.sig(v)
    return {"id": "key:" + mon, "ts": 1, "v": v}


class Montre(unittest.TestCase):
    def test_empreinte_identique_au_site(self):
        # empreintes calculées par seances.js (tests/seances.mjs vérifie que le fichier est à jour)
        for v in SEANCES:
            self.assertEqual(mt.sig(v), v["sig"], v["name"])
        self.assertEqual(mt.sig({**SEANCES[0], "mon": "2026-11-23", "days": ["2026-11-25"]}), SEANCES[0]["sig"], "les jours n'entrent pas dans l'empreinte")

    def test_lien_de_synchro(self):
        import base64
        import json
        code = base64.urlsafe_b64encode(json.dumps({"url": "https://script.google.com/macros/s/AbC-123_x/exec", "key": "k" * 20}).encode()).decode().rstrip("=")
        self.assertEqual(mt.parse_link(f"https://x.github.io/Garmin/#sync={code}"), ("https://script.google.com/macros/s/AbC-123_x/exec", "k" * 20))
        self.assertEqual(mt.parse_link(code)[1], "k" * 20)
        bad = base64.urlsafe_b64encode(json.dumps({"url": "https://evil.example/exec", "key": "k" * 20}).encode()).decode()
        for x in ("", "n'importe quoi", bad):
            self.assertIsNone(mt.parse_link(x))
        url = "https://script.google.com/macros/s/AbC-123_x/exec"
        for x in (f'  "https://x.github.io/Garmin/#sync={code}"\n', f"https://x.github.io/Garmin/%23sync={code}", f"Lien : https://x.github.io/Garmin/#sync={code} (à garder)", code + "=="):
            self.assertEqual(mt.parse_link(x), (url, "k" * 20), x)
        for x, r in (("https://script.google.com/macros/s/AbC/exec", "sans la clé"), ("bonjour", "#sync="), ("https://x.io/#sync=" + code[:-9], "tronqué")):
            why = []
            self.assertIsNone(mt.parse_link(x, why))
            self.assertIn(r, why[0])
            self.assertNotIn("k" * 20, why[0])

    def test_format_garmin(self):
        v = SEANCES[0]   # seuil : échauffement, 4 × (4 min au seuil, 1 min trot), retour au calme
        j = mt.garmin_json(v)
        self.assertEqual(j["sportType"]["sportTypeKey"], "running")
        st = j["workoutSegments"][0]["workoutSteps"]
        self.assertEqual([x["type"] for x in st], ["ExecutableStepDTO", "RepeatGroupDTO", "ExecutableStepDTO"])
        self.assertEqual([x["stepOrder"] for x in st], [1, 2, 5])
        rep = st[1]
        self.assertEqual(rep["numberOfIterations"], 4)
        run = rep["workoutSteps"][0]
        self.assertEqual(run["targetType"]["workoutTargetTypeKey"], "pace.zone")
        fast, slow = v["steps"][1]["steps"][0]["p"]
        self.assertAlmostEqual(run["targetValueOne"], 1000 / slow, 3)   # la plus lente d'abord (m/s)
        self.assertLess(run["targetValueOne"], run["targetValueTwo"])
        self.assertEqual(run["endConditionValue"], 240.0)
        self.assertEqual(j["estimatedDurationInSecs"], mt.total(v["steps"]))
        h = mt.garmin_json(SEANCES[2])["workoutSegments"][0]["workoutSteps"]
        self.assertEqual(h[0]["endCondition"]["conditionTypeKey"], "lap.button")
        self.assertNotIn("endConditionValue", h[0])
        self.assertEqual(h[1]["workoutSteps"][0]["targetType"]["workoutTargetTypeKey"], "no.target")

    def test_format_conforme_a_la_bibliotheque(self):
        try:
            from garminconnect.workout import RunningWorkout, create_interval_step
        except Exception:
            self.skipTest("garminconnect.workout (pydantic) absent")
        for v in SEANCES:
            j = mt.garmin_json(v)
            w = RunningWorkout(**j)
            self.assertEqual(w.to_dict()["workoutSegments"][0]["workoutSteps"][0]["stepType"], j["workoutSegments"][0]["workoutSteps"][0]["stepType"])
        ref = create_interval_step(240.0, 3).model_dump(exclude_none=True)
        mine = mt.garmin_json(SEANCES[0])["workoutSegments"][0]["workoutSteps"][1]["workoutSteps"][0]
        self.assertEqual(ref["stepType"], mine["stepType"])
        self.assertEqual(ref["endCondition"], mine["endCondition"])

    def test_validation(self):
        v = _wk(0, "2026-11-23", ["2026-11-25", "2026-11-27"])["v"]
        self.assertTrue(mt.valid(v, "2026-11-23"))
        self.assertFalse(mt.valid(v, "2026-11-30"), "mauvaise semaine")
        self.assertFalse(mt.valid({**v, "days": ["2026-12-01"]}, "2026-11-23"), "jour hors de la semaine")
        self.assertFalse(mt.valid({**v, "days": ["2026-11-27", "2026-11-25"]}, "2026-11-23"), "jours dans le désordre")
        self.assertFalse(mt.valid({**v, "steps": [{"t": "interval", "s": 60, "p": [100, 200]}]}, "2026-11-23"), "allure hors plage")
        self.assertFalse(mt.valid({**v, "steps": [{"t": "sprint", "s": 60, "p": None}]}, "2026-11-23"), "type inconnu")
        self.assertFalse(mt.valid({**v, "steps": [{"rep": 3, "steps": [{"rep": 2, "steps": []}]}]}, "2026-11-23"), "répétitions imbriquées")
        bad = dict(v, sig="00000000")
        self.assertEqual(mt.wanted([{"id": "key:2026-11-23", "v": bad}])[1], ["2026-11-23"], "empreinte fausse : ignorée")

    def test_seance_du_jour_qui_avance(self):
        api, mon = _WatchApi(), "2026-11-23"
        items = [_wk(0, mon, ["2026-11-25", "2026-11-27", "2026-11-29"])]
        st = mt.sync_watch(api, items, {"v": 1, "w": {}}, "2026-11-24")
        e = st["w"][mon]
        self.assertEqual((e["date"], e["s"]), ("2026-11-25", SEANCES[0]["sig"]), "premier jour conseillé")
        self.assertEqual([c[0] for c in api.calls], ["up", "sched"])
        # même jour, rien de changé : rien
        api.calls.clear()
        self.assertEqual(mt.sync_watch(api, items, st, "2026-11-24")["w"], st["w"])
        self.assertEqual(api.calls, [])
        # le 25 passé sans la faire : le 26 elle passe au jour conseillé suivant (le 27), sans être recréée
        api.calls.clear()
        st2 = mt.sync_watch(api, items, st, "2026-11-26")
        self.assertEqual(st2["w"][mon]["date"], "2026-11-27")
        self.assertEqual([c[0] for c in api.calls], ["get", "unsched", "sched"])
        # faite le 27 en suivant la montre : figée, plus jamais déplacée ni retirée
        api.linked.add(st2["w"][mon]["sid"])
        st3 = mt.sync_watch(api, items, st2, "2026-11-28")
        self.assertEqual(st3["w"][mon]["done"], 555)
        self.assertEqual(st3["w"][mon]["date"], "2026-11-27")
        api.calls.clear()
        st4 = mt.sync_watch(api, [{"id": "key:" + mon, "v": None}], st3, "2026-11-29")
        self.assertEqual(st4["w"][mon]["done"], 555, "faite : jamais retirée")
        self.assertEqual(api.calls, [])

    def test_validee_sur_le_site_remplacee_retiree(self):
        api, mon = _WatchApi(), "2026-11-23"
        st = mt.sync_watch(api, [_wk(0, mon, ["2026-11-25"])], {"v": 1, "w": {}}, "2026-11-24")
        wid = st["w"][mon]["id"]
        # autre palier : retirée puis recréée
        st2 = mt.sync_watch(api, [_wk(1, mon, ["2026-11-25"])], st, "2026-11-24")
        self.assertIn(("del", wid), api.calls)
        self.assertNotEqual(st2["w"][mon]["id"], wid)
        # validée sur le site sans la montre : retirée du calendrier et de la bibliothèque, marquée faite
        st3 = mt.sync_watch(api, [_wk(1, mon, ["2026-11-25"], done=True)], st2, "2026-11-24")
        self.assertEqual(st3["w"][mon], {"s": SEANCES[1]["sig"], "done": True, "site": True})
        # validation annulée sur le site : elle revient sur la montre
        st3b = mt.sync_watch(api, [_wk(1, mon, ["2026-11-25"])], st3, "2026-11-24")
        self.assertEqual(st3b["w"][mon]["date"], "2026-11-25")
        self.assertNotIn("done", st3b["w"][mon])
        st3 = mt.sync_watch(api, [_wk(1, mon, ["2026-11-25"], done=True)], st3b, "2026-11-24")
        # semaine suivante sans séance clé (null) : rien créé ; plus de jour conseillé : rien créé
        st4 = mt.sync_watch(api, [{"id": "key:2026-11-30", "v": None}, _wk(0, "2026-12-07", [])], st3, "2026-11-24")
        self.assertNotIn("2026-11-30", st4["w"])
        self.assertNotIn("2026-12-07", st4["w"])
        # retirée du Plan avant d'être faite : retirée de Garmin
        st5 = mt.sync_watch(api, [_wk(2, "2026-11-30", ["2026-12-01"])], st4, "2026-11-30")
        wid5 = st5["w"]["2026-11-30"]["id"]
        st6 = mt.sync_watch(api, [{"id": "key:2026-11-30", "v": None}], st5, "2026-11-30")
        self.assertNotIn("2026-11-30", st6["w"])
        self.assertIn(("del", wid5), api.calls)
        # 3 semaines après : la vieille entrée quitte l'état (et Garmin)
        st7 = mt.sync_watch(api, [], st6, "2026-12-20")
        self.assertNotIn(mon, st7["w"])

    def test_forme_du_matin(self):
        # VFC basse ou 3 h de vélo la veille : la séance clé n'est pas la séance du jour, elle passe au jour conseillé suivant (14/12/2026)
        import json, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); (root / "data").mkdir()
            self.assertIsNone(mt.morning("2026-12-14", root), "fichiers absents : rien")
            (root / "data" / "recovery.json").write_text(json.dumps({"days": {"2026-12-14": {"d": "2026-12-14", "hrv": 76, "hrvLo": 87, "hrvUp": 111}}}))
            (root / "data" / "activities.json").write_text(json.dumps([
                {"id": 1, "t": "Ride", "d": "2026-12-13T10:19:02", "mt": 16184}, {"id": 2, "t": "running", "d": "2026-12-13T18:00:00", "mt": 20000}]))
            self.assertEqual(mt.morning("2026-12-14", root), "VFC basse, 4,5 h de vélo hier")
            (root / "data" / "recovery.json").write_text(json.dumps({"days": {"2026-12-14": {"hrv": 84, "hrvLo": 87}}}))
            self.assertEqual(mt.morning("2026-12-14", root), "4,5 h de vélo hier", "84 ≥ 95 % de 87 : VFC normale")
            self.assertIsNone(mt.morning("2026-12-15", root), "pas de vélo la veille, pas de nuit : rien")
        api, mon = _WatchApi(), "2026-12-14"
        items = [_wk(0, mon, ["2026-12-14", "2026-12-16"]), dict(_wk(1, "2026-12-14", ["2026-12-14"]), id="own:2026-12-14")]
        st = mt.sync_watch(api, items, {"v": 1, "w": {}}, "2026-12-14", gate="VFC basse")
        self.assertEqual(st["w"][mon]["date"], "2026-12-16", "séance clé décalée")
        self.assertEqual(st["w"]["own:2026-12-14"]["date"], "2026-12-14", "course fixée à la main : pas touchée")
        # déjà la séance du jour : retirée d'aujourd'hui et remise au jour suivant
        st0 = mt.sync_watch(_WatchApi(), [items[0]], {"v": 1, "w": {}}, "2026-12-14")
        self.assertEqual(st0["w"][mon]["date"], "2026-12-14")
        api2 = _WatchApi(); api2.n = 100
        st1 = mt.sync_watch(api2, [items[0]], st0, "2026-12-14", gate="VFC basse")
        self.assertEqual(st1["w"][mon]["date"], "2026-12-16"); self.assertIn("unsched", [c[0] for c in api2.calls])
        # plus aucun autre jour : pas créée ; déjà au calendrier aujourd'hui : retirée du calendrier, gardée dans la bibliothèque
        one = [_wk(0, mon, ["2026-12-14"])]
        self.assertNotIn(mon, mt.sync_watch(_WatchApi(), one, {"v": 1, "w": {}}, "2026-12-14", gate="VFC basse")["w"])
        api3 = _WatchApi(); s3 = mt.sync_watch(api3, one, {"v": 1, "w": {}}, "2026-12-14")
        s4 = mt.sync_watch(api3, one, s3, "2026-12-14", gate="VFC basse")
        self.assertEqual((s4["w"][mon]["date"], s4["w"][mon]["id"]), (None, s3["w"][mon]["id"])); self.assertNotIn("del", [c[0] for c in api3.calls])

    def test_course_ajoutee_a_la_main(self):
        # own:<jour> : course structurée ajoutée à la main dans le Plan, mise au calendrier ce jour-là, à côté de la séance clé de la semaine
        api, day = _WatchApi(), "2026-11-29"
        own = dict(_wk(0, day, [day]), id="own:" + day)
        st = mt.sync_watch(api, [own, _wk(1, "2026-11-30", ["2026-11-30"])], {"v": 1, "w": {}}, day)
        self.assertEqual(st["w"]["own:" + day]["date"], day)
        self.assertEqual(st["w"]["2026-11-30"]["date"], "2026-11-30", "la séance clé de la semaine n'est pas touchée")
        bad = dict(_wk(0, day, [day, "2026-11-30"]), id="own:" + day)
        self.assertEqual(mt.wanted([bad])[1], ["own:" + day], "une course ajoutée n'a qu'un jour")
        # retirée du Plan : retirée de Garmin
        wid = st["w"]["own:" + day]["id"]
        st2 = mt.sync_watch(api, [{"id": "own:" + day, "v": None}], st, day)
        self.assertNotIn("own:" + day, st2["w"])
        self.assertIn(("del", wid), api.calls)
        # 3 semaines après : l'entrée quitte l'état
        st3 = mt.sync_watch(api, [], mt.sync_watch(_WatchApi(), [own], {"v": 1, "w": {}}, day), "2026-12-20")
        self.assertEqual(st3["w"], {})

    def test_erreur_garmin_garde_l_etat(self):
        api = _WatchApi(fail_on="upload")
        st = mt.sync_watch(api, [_wk(0, "2026-11-23", ["2026-11-25"])], {"v": 1, "w": {}}, "2026-11-24")
        self.assertEqual(st["err"], "RuntimeError")
        self.assertEqual(st["w"], {})
        st2 = mt.sync_watch(_WatchApi(), [_wk(0, "2026-11-23", ["2026-11-25"])], st, "2026-11-24")
        self.assertNotIn("err", st2, "réussite : l'erreur disparaît")

    def test_panne_passagere_pas_de_doublon(self):
        api, mon = _WatchApi(), "2026-11-23"
        items = [_wk(0, mon, ["2026-11-25", "2026-11-27"])]
        st = mt.sync_watch(api, items, {"v": 1, "w": {}}, "2026-11-24")

        def panne(sid):
            raise RuntimeError("Connection reset")
        api.get_scheduled_workout_by_id = panne
        api.calls.clear()
        st2 = mt.sync_watch(api, items, st, "2026-11-26")
        self.assertEqual(st2["w"][mon], st["w"][mon], "panne : rien ne change")
        self.assertEqual(api.calls, [], "ni création ni mise au calendrier")

        class NotFound(Exception):
            status_code = 404

        def introuvable(sid):
            raise NotFound("introuvable")
        api.get_scheduled_workout_by_id = introuvable
        st3 = mt.sync_watch(api, items, st, "2026-11-26")
        self.assertEqual(st3["w"][mon]["id"], st["w"][mon]["id"], "même séance, pas de doublon dans la bibliothèque")
        self.assertEqual(st3["w"][mon]["date"], "2026-11-27", "retirée à la main : remise au calendrier")

    def test_journal_sans_adresse(self):
        import io
        import contextlib
        url = "https://script.google.com/macros/s/SECRET123/exec"

        class E(Exception):
            pass
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            mt.log("erreur " + mt.why(E(f"Max retries exceeded with url: {url}")))
        self.assertNotIn("SECRET123", out.getvalue())
        self.assertIn("E", out.getvalue())

    def test_essai_reel_une_fois(self):
        api = _WatchApi()
        r = mt.probe(api, "2026-11-24")
        self.assertEqual(r, {"ok": True, "d": "2026-11-24"})
        self.assertEqual([c[0] for c in api.calls], ["up", "sched", "unsched", "del"], "rien ne reste chez Garmin")
        self.assertEqual(api.calls[1][2], "2027-01-23")
        api = _WatchApi(fail_on="upload")
        self.assertEqual(mt.probe(api, "2026-11-24"), {"ok": False, "d": "2026-11-24", "err": "RuntimeError"})

    def test_run_sans_secret_et_sans_changement(self):
        import json, tempfile
        import base64
        import json
        old = mt.STATE
        with tempfile.TemporaryDirectory() as d:
            mt.STATE = Path(d) / "montre.json"
            try:
                r = mt.run(None, today="2026-11-24", env={})
                self.assertEqual(r["cfg"], False)
                txt = mt.STATE.read_text()
                mt.run(None, today="2026-11-24", env={})
                self.assertEqual(mt.STATE.read_text(), txt, "rien de changé : fichier intact (pas de commit inutile)")

                class R:
                    def raise_for_status(self):
                        pass

                    def json(self):
                        return {"ok": True, "items": [_wk(0, "2026-11-23", ["2026-11-25"])]}
                link = base64.urlsafe_b64encode(json.dumps({"url": "https://script.google.com/macros/s/x/exec", "key": "k" * 20}).encode()).decode()
                seen = {}

                def post(url, **kw):
                    seen.update(url=url, body=json.loads(kw["data"]))
                    return R()
                api = _WatchApi()
                r = mt.run(api, today="2026-11-24", env={"SYNC_LINK": link}, post=post)
                self.assertEqual(seen["body"], {"k": "k" * 20, "op": "sync", "c": "montre", "items": []})
                self.assertEqual(r["w"]["2026-11-23"]["date"], "2026-11-25")
                self.assertEqual(r["probe"], {"ok": True, "d": "2026-11-24"})
                api.calls.clear()
                mt.run(api, today="2026-11-25", env={"SYNC_LINK": link}, post=post)
                self.assertFalse(any(c[1] == "Breizh Watts essai" for c in api.calls if c[0] == "up"), "essai réussi : jamais refait")
                self.assertNotIn("k" * 20, mt.STATE.read_text(), "la clé n'est jamais écrite")
            finally:
                mt.STATE = old


class Tracks(unittest.TestCase):
    """Carte « Routes parcourues » : tracés complets de toutes les activités dehors (choix de Nathan du 19/12/2026)."""
    def test_dehors_et_compression(self):
        self.assertTrue(fg.is_outdoor({"t": "Ride", "tr": 0, "n": "Sortie du soir"}))
        self.assertFalse(fg.is_outdoor({"t": "Ride", "tr": 0, "n": "MyWhoosh - Seuil"}))
        self.assertFalse(fg.is_outdoor({"t": "VirtualRide", "tr": 1, "tk": "virtual_ride"}))
        self.assertTrue(fg.is_outdoor({"t": "running", "tk": "running"}))
        self.assertTrue(fg.is_outdoor({"t": "walking", "tk": "walking"}))
        self.assertFalse(fg.is_outdoor({"t": "strength_training", "tk": "strength_training"}))
        pts = [[48.1, -1.6], [48.1003, -1.5998]]
        self.assertEqual(fg.pack(pts), [481000, -16000, 3, 2])
        self.assertEqual(fg.unpack(fg.pack(pts)), pts)

    def test_trace_complete_sans_coupe(self):
        pts = [(48.1 + i * 1e-3, -1.6) for i in range(30)]
        full = fg.private_trace(pts, 400, 400, cut=False)
        self.assertEqual(full[0], [48.1, -1.6])
        self.assertEqual(full[-1], [round(48.1 + 29e-3, 4), -1.6])   # départ et arrivée gardés
        self.assertEqual(len(full), 30)
        few = fg.private_trace(pts, 400, 7, cut=False)
        self.assertLessEqual(len(few), 8)
        self.assertEqual(few[-1], full[-1])                          # le dernier point reste, même échantillonné

    def test_mise_a_jour(self):
        import json, tempfile
        d = Path(tempfile.mkdtemp())
        old = (fg.TRACKS_FILE, fg.EXPLORE_FILE, fg.fetch_trace, fg.time.sleep)
        fg.TRACKS_FILE, fg.EXPLORE_FILE = d / "tracks.json", d / "explore.json"
        fg.EXPLORE_FILE.write_text("{}")
        calls = []
        def ft(api, i, radius, n, cut=True):
            self.assertFalse(cut)
            calls.append(i)
            return None if i == 3 else [[48.1, -1.6], [48.1001, -1.6001]]
        fg.fetch_trace, fg.time.sleep = ft, lambda s: None
        try:
            acts = [{"id": i, "t": t, "tk": tk, "tr": 0, "m": 5000, "n": ""} for i, t, tk in
                    [(1, "Ride", "road_biking"), (2, "Ride", "cycling"), (3, "running", "running"), (4, "strength_training", "strength_training"), (5, "walking", "walking")]]
            fg.update_tracks(None, acts, 400)
            got = json.loads(fg.TRACKS_FILE.read_text())
            self.assertEqual(set(got), {"1", "2", "3", "5"})   # 4 n'a pas de GPS
            self.assertIsNone(got["3"])
            self.assertEqual(got["2"], [481000, -16000, 1, -1])
            self.assertEqual(calls, [5, 3, 2, 1])            # les plus récentes d'abord
            self.assertFalse(fg.EXPLORE_FILE.exists())       # complet : l'ancienne version coupée est retirée
            calls.clear(); fg.update_tracks(None, acts, 400)
            self.assertEqual(calls, [])                      # rien n'est redemandé
            # Garmin limite (429) au milieu : ce qui est déjà récupéré est écrit, la suite au passage suivant
            fg.TRACKS_FILE.unlink()
            def lim(api, i, radius, n, cut=True):
                if i == 3:
                    raise fg.GarminConnectTooManyRequestsError("429")
                return [[48.1, -1.6], [48.1001, -1.6001]]
            fg.fetch_trace = lim
            fg.update_tracks(None, acts, 400)
            self.assertEqual(set(json.loads(fg.TRACKS_FILE.read_text())), {"5"})
        finally:
            fg.TRACKS_FILE, fg.EXPLORE_FILE, fg.fetch_trace, fg.time.sleep = old


if __name__ == "__main__":
    unittest.main(verbosity=1)
