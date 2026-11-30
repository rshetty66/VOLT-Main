"""Canadian Financial Services metrics dataset builder for Databricks (Unity Catalog).

Run as a Databricks Python script or notebook task. Builds the schema
``canadian_fs_metrics`` in the current Unity Catalog and populates four initial
Delta tables:

1. ``data_source_registry``      master metadata for the seven initial open-source
                                 Canadian financial-services sources.
2. ``boc_benchmark_rates``       live fetch of the Bank of Canada Valet API
                                 (last 24 observations of the three benchmark rates).
3. ``osfi_regulated_entities``   live fetch of the OSFI "who we regulate" entity CSV.
4. ``sedar_extracted_metrics``   standardized metrics parsed from SEDAR+ MD&A text
                                 with the Mistral SDK (a synthetic sample runs
                                 end-to-end so all four tables populate on execution).

Boundaries:
- Free Edition is learning and experimentation only (quota-limited, serverless,
  non-commercial). Outbound network access depends on workspace egress settings;
  on a fetch failure the script logs a warning, still creates the table with its
  documented schema, and continues.
- Every source row carries ``source_url`` and ``ingested_at`` lineage columns.
- Nothing here is an official OSFI, Bank of Canada or StatCan product, and it is
  not a filing or accounting system. The SEDAR+ sample is synthetic; never parse
  real filings without the institution's data rights and model-risk approval.
- The Mistral API key comes from a Databricks secret scope (``volt/mistral-api-key``)
  or the ``MISTRAL_API_KEY`` environment variable - never from code. Without a key
  the SEDAR+ sample is written with null metrics and ``parse_status =
  'PENDING_NO_API_KEY'``; no metric value is ever invented.
"""
from __future__ import annotations

import csv
import io
import json
import os
from datetime import datetime, timezone

SCHEMA_NAME = "canadian_fs_metrics"

# ---------------------------------------------------------------------------
# 1. Master source registry (the exact initial source set)
# ---------------------------------------------------------------------------

DATA_SOURCE_REGISTRY: list[dict[str, str]] = [
    {
        "source_id": "OSFI-BANKS-FIN",
        "organization": "OSFI",
        "dataset_name": "Banks & Foreign Bank Branches Financial Data",
        "category": "Banking",
        "url": "https://open.canada.ca/data/en/dataset/91ed76b4-a1a2-4f87-9c4c-59cd64f7a9de",
        "data_format": "CSV/XML",
        "description": "Balance sheets, income statements (P3), Basel III capital (BCAR), leverage ratios",
    },
    {
        "source_id": "OSFI-ENTITIES",
        "organization": "OSFI",
        "dataset_name": "Who We Regulate Entity Registry",
        "category": "All FS",
        "url": "https://open.canada.ca/data/en/dataset/b27ec3ef-7338-4e76-a6fd-128339a92df5",
        "data_format": "CSV",
        "description": "Institution names, classifications, regulatory statuses",
    },
    {
        "source_id": "BOC-VALET-RATES",
        "organization": "Bank of Canada",
        "dataset_name": "Valet API - Policy & Benchmark Rates",
        "category": "Macro / Banking",
        "url": ("https://www.bankofcanada.ca/valet/observations/"
                "V39079,V122530,V80691311/json?recent=24"),
        "data_format": "JSON API",
        "description": "Target overnight rate, 5-year GoC bond yield, prime business rate",
    },
    {
        "source_id": "BOC-VALET-CHARTERED",
        "organization": "Bank of Canada",
        "dataset_name": "Valet API - Chartered Bank Assets & Liabilities",
        "category": "Banking",
        "url": "https://www.bankofcanada.ca/valet/observations/group/chartered_banks_assets_liabilities/json",
        "data_format": "JSON API",
        "description": "Chartered bank assets, liabilities, household and business credit",
    },
    {
        "source_id": "STATCAN-1010000601",
        "organization": "Statistics Canada",
        "dataset_name": "New and Existing Lending (Table 10-10-0006-01)",
        "category": "Lending",
        "url": "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010000601",
        "data_format": "CSV / WDS API",
        "description": "Funds advanced, balances, effective rates for mortgages, personal loans, credit cards",
    },
    {
        "source_id": "ISED-SME-FINPERF",
        "organization": "ISED",
        "dataset_name": "Financial Performance Data (SMEs)",
        "category": "Financial Intermediaries",
        "url": "https://open.canada.ca/data/en/dataset/3f9e1080-4a08-4c0f-ace7-1b94a1afd61d",
        "data_format": "CSV",
        "description": "Revenue, expense breakdowns, balance sheet items, profitability ratios",
    },
    {
        "source_id": "SEDAR-PLUS",
        "organization": "SEDAR+",
        "dataset_name": "Public Filings & MD&A Disclosures",
        "category": "Public FS / Big Six",
        "url": "https://www.sedarplus.ca/",
        "data_format": "PDF / HTML",
        "description": "Segment reporting, loan loss provisions, wealth AUM, ROE",
    },
]

BOC_RATE_SERIES = {
    "V39079": "target_overnight_rate",
    "V122530": "goc_5yr_bond_yield",
    "V80691311": "prime_business_rate",
}

SEDAR_METRIC_FIELDS = ("institution_name", "reporting_period_end", "cet1_ratio_pct",
                       "roe_pct", "pcl_cad_millions", "net_interest_margin_pct")

# Placeholder schema for the OSFI table when the live fetch fails (mirrors the
# registry description: institution names, classifications, regulatory statuses).
# Reconcile against the real CSV header on the first successful load.
OSFI_FALLBACK_COLUMNS = ("entity_name", "classification", "regulatory_status")

now_iso = lambda: datetime.now(timezone.utc).isoformat(timespec="seconds")  # noqa: E731


def sanitize_columns(names: list[str]) -> list[str]:
    """Delta-compatible column names: lowercase, non-alphanumeric to underscores,
    no leading digit, unique."""
    out: list[str] = []
    for name in names:
        col = "".join(ch if ch.isalnum() else "_" for ch in str(name).strip().lower())
        while "__" in col:
            col = col.replace("__", "_")
        col = col.strip("_") or "col"
        if col[0].isdigit():
            col = f"c_{col}"
        base, n = col, 2
        while col in out:
            col = f"{base}_{n}"
            n += 1
        out.append(col)
    return out


# ---------------------------------------------------------------------------
# 2. Bank of Canada Valet: policy and benchmark rates
# ---------------------------------------------------------------------------

def parse_boc_payload(payload: dict) -> list[dict]:
    """Flatten Valet observations to one row per date. Valet values arrive either
    as plain strings or nested objects ({"v": value}); both are handled, missing
    series become null, rates parse to float or null."""
    rows: list[dict] = []
    for obs in payload.get("observations", []):
        row: dict = {"date": obs.get("v")}
        for series_id, column in BOC_RATE_SERIES.items():
            value = obs.get(series_id)
            if isinstance(value, dict):
                value = value.get("v")
            try:
                row[column] = float(value) if value is not None else None
            except (TypeError, ValueError):
                row[column] = None
        rows.append(row)
    return rows


def fetch_boc_rates(url: str = DATA_SOURCE_REGISTRY[2]["url"], timeout: int = 30) -> list[dict]:
    import requests
    response = requests.get(url, timeout=timeout,
                            headers={"User-Agent": "volt-ledger-canadian-fs/1.0"})
    response.raise_for_status()
    return parse_boc_payload(response.json())


def write_boc_benchmark_rates(spark, rows: list[dict], source_url: str, table: str) -> int:
    import pandas as pd
    stamped = [{**r, "source_url": source_url, "ingested_at": now_iso()} for r in rows]
    df = spark.createDataFrame(pd.DataFrame(
        stamped, columns=["date", *BOC_RATE_SERIES.values(), "source_url", "ingested_at"]))
    df.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(table)
    return len(stamped)


# ---------------------------------------------------------------------------
# 3. OSFI regulated entities CSV
# ---------------------------------------------------------------------------

def fetch_osfi_entities(url: str = ("https://www.osfi-bsif.gc.ca/sites/default/files/"
                                    "import-media/who-we-regulate/en/who-we-regulate.csv"),
                        timeout: int = 60) -> tuple[list[str], list[list[str]]]:
    """(sanitized columns, string rows). Raises on any fetch or parse failure."""
    import requests
    response = requests.get(url, timeout=timeout,
                            headers={"User-Agent": "volt-ledger-canadian-fs/1.0"})
    response.raise_for_status()
    reader = csv.reader(io.StringIO(response.content.decode("utf-8-sig")))
    rows = [r for r in reader if any(cell.strip() for cell in r)]
    if len(rows) < 2:
        raise ValueError("OSFI entity CSV has no data rows")
    columns = sanitize_columns(rows[0])
    width = len(columns)
    return columns, [r + [""] * (width - len(r)) if len(r) < width else r[:width] for r in rows[1:]]


def write_osfi_entities(spark, columns: list[str], rows: list[list[str]], source_url: str,
                        table: str) -> int:
    import pandas as pd
    stamped = [dict(zip(columns, r)) | {"source_url": source_url, "ingested_at": now_iso()}
               for r in rows]
    df = spark.createDataFrame(pd.DataFrame(stamped, columns=[*columns, "source_url", "ingested_at"]))
    df.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(table)
    return len(stamped)


# ---------------------------------------------------------------------------
# 4. SEDAR+ MD&A extraction with the Mistral SDK
# ---------------------------------------------------------------------------

def _mistral_client():
    """Official mistralai SDK client. Key from the Databricks secret scope
    'volt' (key 'mistral-api-key') or MISTRAL_API_KEY. Returns None unconfigured."""
    api_key = None
    try:
        from pyspark.dbutils import DBUtils
        from pyspark.sql import SparkSession
        api_key = DBUtils(SparkSession.getActiveSession()).secrets.get("volt", "mistral-api-key")
    except Exception:
        api_key = None
    if not api_key:
        api_key = os.environ.get("MISTRAL_API_KEY")
    if not api_key:
        return None
    from mistralai import Mistral
    return Mistral(api_key=api_key)


SEDAR_SYSTEM_PROMPT = (
    "You extract standardized financial metrics from Canadian public-company MD&A text. "
    "Return one JSON object and nothing else, with exactly these keys: "
    "institution_name (string), reporting_period_end (YYYY-MM-DD or null), "
    "cet1_ratio_pct (number or null), roe_pct (number or null), "
    "pcl_cad_millions (number or null), net_interest_margin_pct (number or null). "
    "Use only figures stated in the text. Never estimate, convert or infer a value; "
    "use null when the text does not state the metric for the period."
)


def coerce_sedar_record(parsed: dict, source_url: str) -> dict:
    """Validate and type one LLM record; unparseable numerics become null, never guessed."""
    record: dict = {"source_url": source_url}
    for field in SEDAR_METRIC_FIELDS:
        value = parsed.get(field)
        if field == "institution_name":
            record[field] = str(value) if value else None
        elif field == "reporting_period_end":
            record[field] = str(value)[:10] if value else None
        else:
            try:
                record[field] = float(value) if value is not None else None
            except (TypeError, ValueError):
                record[field] = None
    return record


def extract_sedar_metrics(text: str, source_url: str, client, model: str = "mistral-large-latest") -> dict:
    """One MD&A text in, one standardized record out. Raises when the model call
    fails or the answer is not a JSON object; the caller decides the fallback."""
    response = client.chat.complete(
        model=model,
        messages=[{"role": "system", "content": SEDAR_SYSTEM_PROMPT},
                  {"role": "user", "content": text[:20000]}],
        response_format={"type": "json_object"},
        temperature=0.0,
    )
    content = response.choices[0].message.content
    if not content:
        raise ValueError("model returned an empty message")
    parsed = json.loads(content)
    if not isinstance(parsed, dict):
        raise ValueError("model output is not a JSON object")
    return coerce_sedar_record(parsed, source_url)


def write_sedar_metrics(spark, records: list[dict], table: str) -> int:
    import pandas as pd
    columns = [*SEDAR_METRIC_FIELDS, "source_url", "parse_status", "ingested_at"]
    df = spark.createDataFrame(pd.DataFrame(records, columns=columns))
    df.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(table)
    return len(records)


SEDAR_MOCK_MDA = (
    "SYNTHETIC SAMPLE - Northwind Bank of Canada (a fictional institution) "
    "Management's Discussion and Analysis, fiscal year ended 2026-10-31. "
    "The Common Equity Tier 1 (CET1) capital ratio was 13.2 percent at year end, "
    "up from 12.8 percent a year earlier. Return on common equity (ROE) was 14.6 percent. "
    "Provision for credit losses on impaired loans totalled CAD 1,842 million, "
    "with CAD 214 million on performing loans in the same period. "
    "Net interest margin was 2.14 percent for the fiscal year. "
    "This text is a synthetic sample for pipeline testing only."
)


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------

def _empty_boc_df(spark, source_url: str, reason: str):
    import pandas as pd
    print(f"WARNING: Bank of Canada fetch failed ({reason}); writing an empty "
          f"boc_benchmark_rates with its documented schema.")
    df = spark.createDataFrame(pd.DataFrame(
        [], columns=["date", *BOC_RATE_SERIES.values(), "source_url", "ingested_at"]))
    return df


def build_canadian_fs_dataset(spark, mistral_client=None) -> dict:
    catalog = spark.sql("SELECT current_catalog() AS c").first()["c"]
    qualified = f"{catalog}.{SCHEMA_NAME}"
    spark.sql(f"CREATE SCHEMA IF NOT EXISTS {qualified}")
    spark.sql(f"USE SCHEMA {qualified}")
    print(f"Building {qualified}")

    counts: dict[str, int] = {}

    # 1. source registry
    import pandas as pd
    registry = spark.createDataFrame(pd.DataFrame(
        DATA_SOURCE_REGISTRY,
        columns=["source_id", "organization", "dataset_name", "category", "url",
                 "data_format", "description"]))
    registry.write.mode("overwrite").option("overwriteSchema", "true") \
        .saveAsTable(f"{qualified}.data_source_registry")
    counts["data_source_registry"] = len(DATA_SOURCE_REGISTRY)

    # 2. Bank of Canada benchmark rates (live)
    boc_url = DATA_SOURCE_REGISTRY[2]["url"]
    try:
        rows = fetch_boc_rates(boc_url)
        counts["boc_benchmark_rates"] = write_boc_benchmark_rates(
            spark, rows, boc_url, f"{qualified}.boc_benchmark_rates")
    except Exception as e:  # noqa: BLE001 - degraded mode must still complete
        print(f"WARNING: Bank of Canada Valet fetch failed: {e}")
        _empty_boc_df(spark, boc_url, str(e)).write.mode("overwrite") \
            .option("overwriteSchema", "true") \
            .saveAsTable(f"{qualified}.boc_benchmark_rates")
        counts["boc_benchmark_rates"] = 0

    # 3. OSFI regulated entities (live)
    osfi_url = ("https://www.osfi-bsif.gc.ca/sites/default/files/"
                "import-media/who-we-regulate/en/who-we-regulate.csv")
    try:
        columns, rows = fetch_osfi_entities(osfi_url)
        counts["osfi_regulated_entities"] = write_osfi_entities(
            spark, columns, rows, osfi_url, f"{qualified}.osfi_regulated_entities")
    except Exception as e:  # noqa: BLE001
        print(f"WARNING: OSFI entity fetch failed: {e}")
        import pandas as pd
        empty = spark.createDataFrame(pd.DataFrame(
            [], columns=[*OSFI_FALLBACK_COLUMNS, "source_url", "ingested_at"]))
        empty.write.mode("overwrite").option("overwriteSchema", "true") \
            .saveAsTable(f"{qualified}.osfi_regulated_entities")
        counts["osfi_regulated_entities"] = 0
        print("WARNING: osfi_regulated_entities holds the placeholder schema "
              "(entity_name, classification, regulatory_status); reconcile it with "
              "the real CSV header on the first successful load.")

    # 4. SEDAR+ extraction on the synthetic sample (runs end-to-end without a key)
    if mistral_client is None:
        mistral_client = _mistral_client()
    if mistral_client is not None:
        try:
            record = extract_sedar_metrics(SEDAR_MOCK_MDA, "https://www.sedarplus.ca/",
                                           mistral_client)
            record["parse_status"] = "LLM_EXTRACTED"
        except Exception as e:  # noqa: BLE001
            print(f"WARNING: Mistral SEDAR+ extraction failed: {e}")
            record = {f: None for f in SEDAR_METRIC_FIELDS}
            record["source_url"] = "https://www.sedarplus.ca/"
            record["parse_status"] = "FAILED"
    else:
        print("Mistral API key not configured (databricks secrets scope 'volt' or "
              "MISTRAL_API_KEY); writing the sample with null metrics and "
              "parse_status PENDING_NO_API_KEY. No metric value is invented.")
        record = {f: None for f in SEDAR_METRIC_FIELDS}
        record["source_url"] = "https://www.sedarplus.ca/"
        record["parse_status"] = "PENDING_NO_API_KEY"
    record["ingested_at"] = now_iso()
    counts["sedar_extracted_metrics"] = write_sedar_metrics(
        spark, [record], f"{qualified}.sedar_extracted_metrics")

    print(" canadian_fs_metrics built:", counts)
    return counts


def main() -> dict:
    from pyspark.sql import SparkSession
    spark = SparkSession.getActiveSession()
    if spark is None:
        raise RuntimeError("No active Spark session: run inside Databricks (script task or notebook).")
    return build_canadian_fs_dataset(spark)


if __name__ == "__main__":
    main()
