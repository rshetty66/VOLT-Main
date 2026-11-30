"""Size the documented annual consulting spend VOLT could compete for at one account."""
import argparse
import json
import re
import sys
from decimal import Decimal, InvalidOperation, localcontext
from itertools import groupby
from operator import itemgetter
from pathlib import Path

METRICS = ("gross_external_consulting", "eligible", "contestable", "excluded")
ACCOUNT_FIELDS = {"account", "currency", "period", "records"}
LINE_FIELDS = {"id", "source_ref", "workstream", "category", "amount",
               "eligible_share", "contestable_share", "evidence"}
ZERO = Decimal(0)


def unique_fields(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate JSON object key.")
    return obj


def reject_constant(token):
    raise ValueError(f"Invalid JSON number: {token}.")


def load_input(content):
    return json.loads(content, parse_float=Decimal, parse_constant=reject_constant,
                      object_pairs_hook=unique_fields)


def check_fields(obj, required, label):
    if not isinstance(obj, dict) or set(obj) != required:
        raise ValueError(f"{label} must contain exactly: {', '.join(sorted(required))}.")


def text_field(obj, name):
    value = obj[name]
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name} must be a nonempty string.")
    return value.strip()


def number(obj, name):
    raw = obj[name]
    if raw is None:
        return None
    try:
        value = Decimal(str(raw))
    except InvalidOperation as error:
        raise ValueError(f"{name} must be a decimal or null.") from error
    if not value.is_finite() or value < 0:
        raise ValueError(f"{name} must be nonnegative and finite.")
    if value.adjusted() >= 18 or value.as_tuple().exponent < -8:
        raise ValueError(f"{name} supports up to 18 integer and 8 fractional digits.")
    if name.endswith("_share") and value > 1:
        raise ValueError(f"{name} must be between zero and one.")
    return value


def multiply(base, share):
    if base == ZERO or share == ZERO:
        return ZERO
    return None if base is None or share is None else base * share


def display(value):
    if value is None:
        return None
    return "0" if value == ZERO else format(value.normalize(), "f")


def qualify(raw):
    check_fields(raw, LINE_FIELDS, "Each record")
    labels = {key: text_field(raw, key) for key in ("id", "source_ref", "workstream", "category", "evidence")}
    amount, eligible_share, contestable_share = (number(raw, key) for key in ("amount", "eligible_share", "contestable_share"))
    if labels["category"] not in {"external_consulting", "excluded"}:
        raise ValueError("category must be external_consulting or excluded.")
    excluded = labels["category"] == "excluded"
    if excluded and (eligible_share is not None or contestable_share is not None):
        raise ValueError("Excluded records must carry null shares.")
    gross = ZERO if excluded else amount
    eligible = multiply(gross, eligible_share)
    return {**labels, "amount": amount, "eligible_share": eligible_share,
            "contestable_share": contestable_share, "gross_external_consulting": gross,
            "eligible": eligible, "contestable": multiply(eligible, contestable_share),
            "excluded": amount if excluded else ZERO}


def summarize(lines):
    def measure(metric):
        unknown = [line["id"] for line in lines if line[metric] is None]
        known = sum((line[metric] for line in lines if line[metric] is not None), ZERO)
        return {"known_subtotal": display(known), "complete": not unknown, "unknown_record_ids": unknown}
    return {metric: measure(metric) for metric in METRICS}


def estimate(data):
    check_fields(data, ACCOUNT_FIELDS, "Account")
    account, currency, period = (text_field(data, key) for key in ("account", "currency", "period"))
    if not re.fullmatch("[A-Z]{3}", currency):
        raise ValueError("Use one uppercase three-letter currency code for the account.")
    if not isinstance(data["records"], list) or not data["records"]:
        raise ValueError("Supply at least one atomic record for the account period.")
    with localcontext() as context:
        context.prec = 64
        lines = [qualify(line) for line in data["records"]]
        for key in ("id", "source_ref"):
            if len({line[key].casefold() for line in lines}) != len(lines):
                raise ValueError(f"Duplicate {key}. Use each source spend line exactly once.")
        workstream_key = itemgetter("workstream")
        groups = groupby(sorted(lines, key=workstream_key), key=workstream_key)
        return {"account": account, "currency": currency, "period": period,
                "totals": summarize(lines),
                "workstreams": {name: summarize(list(group)) for name, group in groups},
                "lines": [{k: display(v) if isinstance(v, Decimal) else v for k, v in line.items()}
                          for line in lines]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="JSON for one account, currency and annual period. Use - for stdin.")
    args = parser.parse_args()
    try:
        content = sys.stdin.buffer.read().decode("utf-8-sig") if args.input == "-" else Path(args.input).read_text(encoding="utf-8-sig")
        result = estimate(load_input(content))
    except (OSError, ValueError) as error:
        parser.exit(2, f"Input error: {error}\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
