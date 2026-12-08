/**
 * The product screen, as one application rather than nine stacked sections.
 *
 * This file is now the mount point only. The screen itself lives in src/product/: a rail of ten
 * tabs, one read that carries every product figure beside its portfolio figure, and one evidence
 * drawer. The previous stacked layout (reference architecture, books, activity, taxonomy,
 * governance and the CFO strip, each its own panel) is gone from the page; all of its data is
 * still reachable, redistributed across the tabs rather than dropped:
 *
 *   reference architecture, agents and use cases -> Platform
 *   product books, comparatives, breaks          -> Drilldown (behind a summary)
 *   subledger processes, recon/variance inventory -> Process flows (behind a summary)
 *   model risk register, audit trail             -> Governance
 */
export { ProductArchitecture as ProductView } from "../product/ProductArchitecture";
