"""FSDM: the rebuilt finance data model, generator and close engine.

Layout: schema.sql (Oracle-dialect DDL plus post-load checks), make_synthetic.py
(deterministic G-SIB generator), engine.py (deterministic close engine).
Databricks Free Edition is the canonical host; SQLite via to_sqlite() is the
offline fallback used by tests and the local demo.
"""
