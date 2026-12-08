"""Give every product a book, without pretending the warehouse posted it.

Twelve of the twenty-six products have no instruments in the warehouse snapshot: the registry
declares their events, but nothing has been booked. The Product screen could only say "Design
only" for them, which reads as missing data rather than as a design-only product.

This builds a sample book for exactly those products, from their own registry rows: each
instrument is booked under an event that product declares, and each journal uses that event's
own debit and credit accounts. Nothing is invented that the registry does not already carry;
what is invented is the population, and the payload says so with `synthetic: true`, a seed, and
a note on every book.

    python databricks/wireframes/build_product_books.py

Writes apps/volt-console/server/knowledge/gsib/product_books.json.

Every journal is balanced by construction (the debit legs equal the credit legs to the cent),
and the totals a screen shows are sums of the rows underneath, so a sample book cannot claim
more journals than it contains.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import sys
from datetime import date, timedelta

SEED = 20261208
AS_OF = date(2026, 12, 8)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
REGISTRY = os.path.join(ROOT, "apps", "volt-console", "server", "knowledge", "gsib")
FINANCE = os.path.join(ROOT, "apps", "volt-console", "server", "knowledge", "finance", "finance.json")
TARGET = os.path.join(REGISTRY, "product_books.json")


def rows(name: str) -> list[dict[str, str]]:
    with io.open(os.path.join(REGISTRY, name), encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def h(*parts: object) -> int:
    return int(hashlib.sha256(("|".join(str(p) for p in (SEED,) + parts)).encode()).hexdigest()[:12], 16)


def pick(*parts: object, lo: int, hi: int) -> int:
    return lo + h(*parts) % (hi - lo + 1)


def money(*parts: object, lo: int, hi: int) -> int:
    """A whole-dollar amount, rounded to the ten so a book reads like a book."""
    return pick(*parts, lo=lo, hi=hi) * 10


def build() -> dict:
    with io.open(FINANCE, encoding="utf-8") as handle:
        coverage = json.load(handle)["coverage"]
    events = rows("25_Event_Catalogue.csv")
    products = {row["PRD_ID"]: row for row in rows("23_Product_Master.csv")}

    empty = [row["product"] for row in coverage["rows"] if int(row["instruments"]) == 0]
    if not empty:
        sys.exit("no product is without instruments: nothing to build")

    by_product: dict[str, list[dict[str, str]]] = {}
    for row in events:
        if row.get("Debit Account") and row.get("Credit Account"):
            by_product.setdefault(row["PRD_ID"], []).append(row)

    books: dict[str, dict] = {}
    for prd in empty:
        product_events = by_product.get(prd, [])
        if len(product_events) < 2:
            sys.exit(f"{prd} has fewer than two bookable events: a book would be one repeated entry")
        group = products.get(prd, {})
        count = pick("instruments", prd, lo=9, hi=16)

        instruments = []
        journals = []
        accounts: set[str] = set()
        fim: set[str] = set()
        for index in range(count):
            event = product_events[index % len(product_events)]
            notional = money("notional", prd, index, lo=25_000, hi=4_000_000)
            opened = AS_OF - timedelta(days=pick("opened", prd, index, lo=30, hi=720))
            instrument_id = f"INS-{prd[4:]}-{index + 1:03d}"
            instruments.append(
                {
                    "instrument": instrument_id,
                    "event": event["EVT_ID"],
                    "transaction_event": event["Transaction Event"],
                    "archetype": event["ARC_ID"],
                    "notional": notional,
                    "opened": opened.isoformat(),
                    "status": "active" if opened > AS_OF - timedelta(days=400) else "matured",
                }
            )
            accounts.add(event["Debit Account"])
            accounts.add(event["Credit Account"])
            if event.get("FPR_ID"):
                fim.add(event["FPR_ID"])

            # Two postings per instrument: the booking, and an accrual at the period end.
            for leg in range(2):
                booking = leg == 0
                amount = notional if booking else max(1, round(notional * pick("accrue", prd, index, lo=1, hi=40) / 10_000))
                journals.append(
                    {
                        "journal": f"JE-{prd[4:]}-{index + 1:03d}-{leg + 1}",
                        "instrument": instrument_id,
                        "event": event["EVT_ID"],
                        "archetype": event["ARC_ID"],
                        "posted_on": (opened if booking else AS_OF).isoformat(),
                        "purpose": "booking" if booking else "period-end accrual",
                        "lines": [
                            {
                                "account": event["Debit Account"],
                                "account_name": event["Debit Account Name"],
                                "dr": amount,
                                "cr": 0,
                            },
                            {
                                "account": event["Credit Account"],
                                "account_name": event["Credit Account Name"],
                                "dr": 0,
                                "cr": amount,
                            },
                        ],
                    }
                )

        for journal in journals:
            debit = sum(line["dr"] for line in journal["lines"])
            credit = sum(line["cr"] for line in journal["lines"])
            if debit != credit:
                sys.exit(f"{journal['journal']} does not balance: {debit} against {credit}")

        books[prd] = {
            "prd_id": prd,
            "group": group.get("Product Group", ""),
            "lob": group.get("Line of Business", ""),
            "origin": "sample",
            "synthetic": True,
            "seed": SEED,
            "note": (
                f"{prd} has no instrument in the warehouse snapshot. This book is built from the product's own "
                f"{len(product_events)} bookable registry events, using each event's declared debit and credit accounts. "
                f"It is a sample, not a posting."
            ),
            "totals": {
                "instruments": len(instruments),
                "journals": len(journals),
                "lines": sum(len(journal["lines"]) for journal in journals),
                "accounts": len(accounts),
                "fim_lines": len(fim),
                "events_used": len({event["EVT_ID"] for event in product_events[:count]}),
                "registry_events": len(product_events),
            },
            "accounts": sorted(accounts),
            "fim_lines": sorted(fim),
            "instruments": instruments,
            "journals": journals,
        }

    totals = {
        "products": len(books),
        "instruments": sum(book["totals"]["instruments"] for book in books.values()),
        "journals": sum(book["totals"]["journals"] for book in books.values()),
        "lines": sum(book["totals"]["lines"] for book in books.values()),
    }
    return {
        "generated": AS_OF.isoformat(),
        "as_of": AS_OF.isoformat(),
        "seed": SEED,
        "synthetic": True,
        "currency": "CAD",
        "note": (
            "Sample books for the products the warehouse snapshot holds no instrument for. Each instrument is booked "
            "under an event the product declares in the registry and each line uses that event's own accounts, so a "
            "book can be traced back to the catalogue. The population is synthetic; the accounts and events are not."
        ),
        "source": "25_Event_Catalogue.csv, 23_Product_Master.csv, finance.json coverage",
        "totals": totals,
        "books": books,
        "warnings": [],
    }


def main() -> None:
    payload = build()
    with io.open(TARGET, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print(f"wrote {TARGET}")
    print(
        f"  {payload['totals']['products']} sample books, {payload['totals']['instruments']} instruments, "
        f"{payload['totals']['journals']} journals, {payload['totals']['lines']} lines"
    )


if __name__ == "__main__":
    main()
