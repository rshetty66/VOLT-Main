import pytest

from ftstudio.analytics.sql_guard import (
    QUERY_TEMPLATES,
    SqlGuardError,
    check_sql,
    check_template_name,
)


def test_select_statements_pass():
    for name, sql in QUERY_TEMPLATES.items():
        assert check_sql(sql) == sql  # all shipped templates are safe


def test_mutation_rejected():
    with pytest.raises(SqlGuardError):
        check_sql("INSERT INTO fact_gl_balance VALUES (1)")


def test_drop_and_pragma_rejected():
    for sql in ["DROP TABLE fact_gl_balance", "PRAGMA query_only = OFF",
                "ATTACH DATABASE 'x' AS y"]:
        with pytest.raises(SqlGuardError):
            check_sql(sql)


def test_multi_statement_rejected():
    with pytest.raises(SqlGuardError):
        check_sql("SELECT 1; SELECT 2")


def test_comment_trick_rejected():
    with pytest.raises(SqlGuardError):
        check_sql("SELECT * FROM dim_period -- WHERE 1=1")


def test_unknown_table_rejected():
    with pytest.raises(SqlGuardError):
        check_sql("SELECT * FROM secret_table")


def test_non_select_rejected():
    with pytest.raises(SqlGuardError):
        check_sql("EXPLAIN SELECT 1")


def test_unknown_template_rejected():
    with pytest.raises(SqlGuardError):
        check_template_name("drop_everything")
    assert check_template_name("journals_by_period") == "journals_by_period"
