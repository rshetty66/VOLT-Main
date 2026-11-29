"""Finance process taxonomy: PCF-mapped four-level taxonomy and report linkage."""
from __future__ import annotations

import re

from fsdm import report_inventory, process_taxonomy

_ROWS = {r[0]: r for r in process_taxonomy.process_rows()}
_PCF = re.compile(r"^\d+(\.\d+)*$")


def test_seven_l1_domains_present() -> None:
    domains = [r for r in process_taxonomy.process_rows() if r[4] == 1]
    assert len(domains) == 7
    assert all(r[3] is None for r in domains)


def test_pcf_ids_well_formed() -> None:
    bad = [r[0] for r in process_taxonomy.process_rows() if r[1] is not None and not _PCF.match(r[1])]
    assert bad == []


def test_parents_resolve_and_chain() -> None:
    for pid, _pcf, _name, parent, level, _src, _stage in process_taxonomy.process_rows():
        if parent is None:
            assert level == 1, pid
            continue
        prow = _ROWS[parent]
        if level == 4:  # worked examples attach to the closest PCF node (L2 group or L3 activity)
            assert prow[4] in (2, 3), f"{pid}: parent {parent} is level {prow[4]}"
        else:
            assert prow[4] == level - 1, f"{pid}: parent {parent} is level {prow[4]}, child level {level}"


def test_l4_examples_carry_sourcing_and_stage() -> None:
    l4 = [r for r in process_taxonomy.process_rows() if r[4] == 4]
    assert len(l4) >= 50
    for r in l4:
        assert r[5] in ("SHARED_SERVICE_CANDIDATE", "RETAINED"), r[0]
        assert r[6] in ("ENTER", "STAGE", "ORGANIZE", "TRANSLATE", "REPORT", "ANALYZE"), r[0]


def test_both_sourcing_models_present() -> None:
    l4 = [r for r in process_taxonomy.process_rows() if r[4] == 4]
    src = {r[5] for r in l4}
    assert src == {"SHARED_SERVICE_CANDIDATE", "RETAINED"}


def test_every_inventory_category_maps_to_a_process() -> None:
    # the seventh CATEGORY_META element is the fsdm_d_process node for the category
    for cat, meta in report_inventory.CATEGORY_META.items():
        assert meta[6] in _ROWS, f"category {cat}: process {meta[6]} not in the taxonomy"


def test_process_rows_are_cached_pure() -> None:
    first = process_taxonomy.process_rows()
    second = process_taxonomy.process_rows()
    assert first == second
    first[0][1] = "tampered"          # mutating a returned row must not poison the cache
    assert process_taxonomy.process_rows()[0][1] == second[0][1]
