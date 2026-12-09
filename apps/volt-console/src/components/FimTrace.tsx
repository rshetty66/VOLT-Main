/** One flow of the FIM lineage, as GET /api/finance/lineage returns it (a Databricks query result). */
export type Flow = {
  src: string; arc: string; event: string; rule_dr: string; rule_cr: string; fpr: string; domain: string;
  line: string; line4: string; account: string; account_name: string; fs_line: string; segment: string;
  product: string; journals: number; dr: number;
};
