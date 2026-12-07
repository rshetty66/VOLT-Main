"""Pilot facts for the studio prototype.

Same generator as databricks/03_build_facts.py, run in-process instead of on a
cluster, so the wireframe carries instrument-level amounts and the drill chain
before the pipeline run. Deterministic: same registry rows, same crc32 seeds,
same money. Nothing here invents a figure that the facts build does not produce.
"""

import zlib

PILOT_PRODUCTS = ["PRD-01", "PRD-04", "PRD-05", "PRD-07", "PRD-14", "PRD-21"]
INSTRUMENTS_PER_PRODUCT = 200
CHANNELS = ["branch", "digital", "broker", "partner"]
BRANCHES = ["0142", "0217", "0331", "0455", "0512", "0678"]
SEGMENTS = ["retail", "sme", "wealth", "corporate"]
GRADES = ["A", "B", "C", "D", "E", "F"]
SYSTEM_BY_PRODUCT = {
    "PRD-01": "Temenos Transact", "PRD-04": "TSYS", "PRD-05": "Temenos Transact",
    "PRD-07": "Temenos Transact", "PRD-14": "Temenos Transact", "PRD-21": "Murex MX.3",
}
RUN_ID = "facts-pilot-2026-03"


def pick(seq, seed, k):
    """Deterministic sample of k items from seq, stable for a given seed."""
    if not seq:
        return []
    idx = sorted({zlib.crc32(f"{seed}:{i}".encode()) % len(seq) for i in range(k)})
    return [seq[i] for i in idx]


def amount_for(txn, balance, eir_bps, stage, h):
    low = (txn or "").lower()
    if "interest" in low:
        return int(balance * eir_bps / 10000 / 12 * 100)
    if "payment" in low or "disbursement" in low:
        return int(balance * 0.0055 * 100)
    if "fee" in low:
        return (45 + h % 205) * 100
    if "allowance" in low or "ecl" in low:
        return int(balance * 0.0125 * stage * 100)
    return (100 + h % 4900) * 100


def build(events, rules, arcs):
    route = {}
    for e in events:
        if e["prd"] in PILOT_PRODUCTS:
            route.setdefault(e["prd"], []).append(e)
    rule_map = {r["arc"]: r for r in rules}

    instruments, ev_rows, lines = [], [], []

    for prd in PILOT_PRODUCTS:
        prd_events = route.get(prd, [])
        if not prd_events:
            continue
        for n in range(INSTRUMENTS_PER_PRODUCT):
            iid = f"{prd}-{n:05d}"
            h = zlib.crc32(iid.encode())
            balance = 50_000 + (h % 850_000)
            stage = 1 + (h >> 3) % 3
            channel = CHANNELS[h % len(CHANNELS)]
            eir_bps = 250 + (h >> 5) % 400
            instruments.append({
                "instrument_id": iid, "prd": prd, "balance": balance,
                "eir_bps": eir_bps, "stage": stage, "channel": channel,
                "branch": BRANCHES[h % len(BRANCHES)] if channel == "branch" else "",
                "segment": SEGMENTS[(h >> 9) % len(SEGMENTS)],
                "grade": GRADES[(h >> 11) % len(GRADES)],
                "ltv": round(0.40 + ((h >> 13) % 55) / 100, 2),
                "system": SYSTEM_BY_PRODUCT.get(prd, "Temenos Transact"),
            })
            k = 6 + (h >> 15) % 5
            for j, ev in enumerate(pick(prd_events, iid, k)):
                day = 1 + (h >> (j + 1)) % 28
                month = 1 + ((h >> (j + 3)) % 3)
                ts = f"2026-{month:02d}-{day:02d}"
                amt = amount_for(ev["txn"], balance, eir_bps, stage, h)
                eid = f"{iid}-{ev['id']}-{j:02d}"
                ev_rows.append({
                    "event_id": eid, "instrument_id": iid, "evt": ev["id"],
                    "prd": prd, "stg": ev["stg"], "arc": ev["arc"],
                    "posted": ts, "month": month, "amount_minor": amt,
                    "channel": channel, "system": SYSTEM_BY_PRODUCT.get(prd, "Temenos Transact"),
                })
                rule = rule_map.get(ev["arc"])
                if not rule or not rule["dr"] or not rule["cr"]:
                    continue
                for line_no, (acct, name, side) in enumerate(
                    [(rule["dr"], rule["drn"], "DR"), (rule["cr"], rule["crn"], "CR")], start=1):
                    lines.append({
                        "journal_id": f"J-{eid}", "line_no": line_no, "event_id": eid,
                        "instrument_id": iid, "account": acct, "account_name": name,
                        "dr_cr": side, "amount_minor": amt,
                    })

    balance_by_inst = {i["instrument_id"]: i["balance"] for i in instruments}
    by_evt, by_sys, by_acct, by_prd, samples, sample_line = {}, {}, {}, {}, {}, {}
    by_evt_prd = {}
    for r in ev_rows:
        e = by_evt.setdefault(r["evt"], {"id": r["evt"], "prd": r["prd"], "stg": r["stg"],
                                        "arc": r["arc"], "n": 0, "amt": 0, "nMar": 0, "amtMar": 0})
        e["n"] += 1
        e["amt"] += r["amount_minor"]
        if r["month"] == 3:
            e["nMar"] += 1
            e["amtMar"] += r["amount_minor"]
            s = by_sys.setdefault(r["system"], {"sys": r["system"], "n": 0, "amt": 0})
            s["n"] += 1
            s["amt"] += r["amount_minor"]
            p = by_prd.setdefault(r["prd"], {"prd": r["prd"], "n": 0, "amt": 0})
            p["n"] += 1
            p["amt"] += r["amount_minor"]
        pe = by_evt_prd.setdefault((r["evt"], r["prd"]), {"id": r["evt"], "prd": r["prd"], "nMar": 0, "amtMar": 0})
        if r["month"] == 3:
            pe["nMar"] += 1
            pe["amtMar"] += r["amount_minor"]
        bucket = samples.setdefault(r["evt"], [])
        if len(bucket) < 3:
            bucket.append({"event": r["event_id"], "inst": r["instrument_id"],
                           "posted": r["posted"], "amt": r["amount_minor"],
                           "bal": balance_by_inst[r["instrument_id"]],
                           "channel": r["channel"], "stg": r["stg"]})
    for ln in lines:
        a = by_acct.setdefault(ln["account"], {"acct": ln["account"], "name": ln["account_name"],
                                              "dr": 0, "cr": 0, "n": 0})
        a["dr" if ln["dr_cr"] == "DR" else "cr"] += ln["amount_minor"]
        a["n"] += 1
    # journal lines for every sampled event instance, keyed by event id
    sample_ids = {s["event"] for b in samples.values() for s in b}
    for ln in lines:
        if ln["event_id"] in sample_ids:
            sample_line.setdefault(ln["event_id"], []).append(
                {"no": ln["line_no"], "side": ln["dr_cr"], "acct": ln["account"],
                 "name": ln["account_name"], "amt": ln["amount_minor"]})

    # Gates: identical checks to 03_build_facts.py, run over the same rows.
    inst_ids = {i["instrument_id"] for i in instruments}
    ev_ids = {e["event_id"] for e in ev_rows}
    arc_ids = {a["id"] for a in arcs}
    unbalanced = {}
    for ln in lines:
        d = unbalanced.setdefault(ln["journal_id"], 0)
        unbalanced[ln["journal_id"]] = d + (ln["amount_minor"] if ln["dr_cr"] == "DR" else -ln["amount_minor"])
    gates = [
        ("fact_instrument rows > 0", "PASS" if instruments else "FAIL", len(instruments)),
        ("fact_event rows > 0", "PASS" if ev_rows else "FAIL", len(ev_rows)),
        ("orphan events -> instrument", "PASS" if all(e["instrument_id"] in inst_ids for e in ev_rows) else "FAIL", 0),
        ("orphan events -> archetype", "PASS" if all(e["arc"] in arc_ids for e in ev_rows) else "FAIL",
         sum(1 for e in ev_rows if e["arc"] not in arc_ids)),
        ("orphan journal -> event", "PASS" if all(ln["event_id"] in ev_ids for ln in lines) else "FAIL", 0),
        ("journals balanced Dr = Cr", "PASS" if all(v == 0 for v in unbalanced.values()) else "FAIL",
         sum(1 for v in unbalanced.values() if v != 0)),
        ("journal lines carry an account", "PASS" if all(ln["account"] for ln in lines) else "FAIL",
         sum(1 for ln in lines if not ln["account"])),
        ("one current row per instrument", "PASS" if len(inst_ids) == len(instruments) else "FAIL",
         len(instruments) - len(inst_ids)),
    ]

    def dollars(minor):
        return (minor + 50) // 100 if minor >= 0 else -((-minor + 50) // 100)

    def strip(d):
        return {k: (dollars(v) if k in ("amt", "amtMar", "dr", "cr") else v) for k, v in d.items()}

    return {
        "runId": RUN_ID, "asOf": "2026-03-31", "basis": "pilot portfolio, March 2026 posted",
        "instruments": len(instruments), "eventRows": len(ev_rows), "journalLines": len(lines),
        "totalAmt": dollars(sum(r["amount_minor"] for r in ev_rows if r["month"] == 3)),
        "bySystem": sorted((strip(v) for v in by_sys.values()), key=lambda x: -x["amt"]),
        "byProduct": sorted((strip(v) for v in by_prd.values()), key=lambda x: -x["amt"]),
        "byEvent": sorted((strip(v) for v in by_evt.values()), key=lambda x: -x["amtMar"]),
        "byEvtPrd": [{"id": v["id"], "prd": v["prd"], "nMar": v["nMar"], "amtMar": dollars(v["amtMar"])}
                     for v in by_evt_prd.values() if v["nMar"]],
        "byAccount": sorted((strip(v) for v in by_acct.values()), key=lambda x: -(x["dr"] + x["cr"]))[:24],
        "samples": {evt: [{k: (dollars(v) if k == "amt" else v) for k, v in s.items()} for s in b]
                    for evt, b in samples.items()},
        "lineByEvent": {eid: [{**ln, "amt": dollars(ln["amt"])} for ln in b] for eid, b in sample_line.items()},
        "gates": [{"gate": g, "status": s, "detail": d} for g, s, d in gates],
        "gatePass": sum(1 for g in gates if g[1] == "PASS"),
        "gateTotal": len(gates),
    }

