/**
 * The commentary, and the links to the policy and the treatment behind a figure.
 *
 * The narrative is written here rather than by a model: every clause is drawn from a field the
 * payload carries, and a clause whose fact is absent says so instead of guessing. Read it as the
 * caption to the screen — what this application is, what it posts, what is proved, and what to open
 * next — not as an opinion.
 *
 * The links stay inside the application. This book's accounting treatment is its own event card, and
 * its standards basis is the registry's: the FIM's IFRS / US GAAP reference column and the
 * IFRS-vs-US-GAAP difference register, both read from the files the registry is built from. Nothing
 * here sends a reader to a setter's website to make a claim this repository cannot evidence.
 */
import { num, type ProductView, type TabId, type ViewEvent } from "./types";

const plural = (count: number, one: string, many: string) => `${num(count)} ${count === 1 ? one : many}`;

/** The product's own story, in the order a reader asks it: what it is, what it posts, what is proved. */
export function businessNarrative(view: ProductView): string[] {
  const paragraphs: string[] = [];

  if (view.scope.kind === "all") {
    paragraphs.push(
      `The portfolio carries ${num(view.counts.events.global)} accounting events across ${plural(view.products.length, "product", "products")}. This is the comparison, not the subject: choose an application to see its own architecture, its own book and its own evidence.`,
    );
  } else if (view.product) {
    const stages = view.counts.stages.product;
    const bookable = view.counts.bookable.product;
    const tail = view.counts.events.product - bookable;
    paragraphs.push(
      `${view.product.prdId} ${view.product.group} is a ${view.product.lob.toLowerCase()} application carrying ${num(view.counts.events.product)} accounting events, ${view.counts.events.product} of the registry's ${num(view.counts.events.global)}. They sit in ${plural(stages, "lifecycle stage", "lifecycle stages")}${
        tail === 0
          ? ", and every one of them carries a rule and both accounts, so all of them are bookable."
          : `; ${num(bookable)} ${bookable === 1 ? "is" : "are"} bookable and ${num(tail)} ${tail === 1 ? "is designed" : "are designed"}, with no rule or no account pair yet.`
      }`,
    );
  }

  const status = view.status;
  if (status) {
    const why = /[.!?]$/.test(status.why.trim()) ? status.why.trim() : `${status.why.trim()}.`;
    const origin =
      view.book?.origin === "sample"
        ? `The book shown is a sample built from its own events${view.book.journals ? `, ${num(view.book.journals)} journals` : ""}.`
        : view.book?.origin === "posted"
          ? `The book shown is the posted book${view.book.journals ? `, ${num(view.book.journals)} journals` : ""}.`
          : "";
    paragraphs.push(`Its evidence status is ${status.value}: ${why}${origin ? ` ${origin}` : ""}`);
  }

  const { verified, defined, gap, total } = view.evidence;
  if (total > 0) {
    const gaps = view.events.filter((event) => event.evidence === "gap").slice(0, 3).map((event) => event.evtId);
    paragraphs.push(
      `Of its ${num(total)} events, ${num(verified)} ${verified === 1 ? "is" : "are"} verified, ${num(defined)} defined by a rule with nothing posted, and ${num(gap)} ${gap === 1 ? "is a gap" : "are gaps"}${
        gaps.length > 0 ? ` (${gaps.join(", ")}${gap > gaps.length ? ` and ${num(gap - gaps.length)} more` : ""})` : ""
      }. ${num(view.fim.counts.inUse)} of the ${num(view.fim.counts.total)} FIM lines are resolved here, against ${num(view.fim.counts.globalInUse)} across the portfolio.`,
    );
  }

  const archetypes = [...new Set(view.events.map((event) => event.archetype).filter(Boolean))];
  const topStage = view.stages.filter((stage) => stage.events > 0).sort((left, right) => right.events - left.events)[0];
  paragraphs.push(
    `${plural(archetypes.length, "archetype", "archetypes")} do the accounting${
      topStage ? `, and the heaviest stage is ${topStage.stage} with ${plural(topStage.events, "event", "events")}` : ""
    }. The dashboards carry the breaks and the gates; the drawer carries the proof of any single posting.`,
  );

  return paragraphs;
}

/** One sentence per tab, so the charts are read the way they were drawn. */
export function tabCommentary(view: ProductView, tab: TabId): string {
  const inView = view.counts.events.product;
  switch (tab) {
    case "overview":
      return `Five layers, left to right: ${num(inView)} events of ${num(view.counts.events.global)}, ${num(view.evidence.gap)} of them without a rule.`;
    case "business":
      return `Every event this application raises, split by the lifecycle stage it enters.`;
    case "accounting":
      return `The archetype, the debit and the credit behind each event; the standards text is in the drawer and in the links below.`;
    case "orchestration":
      return `Ten stages and who acts in each: a system, an agent, or a person.`;
    case "fim":
      return `${num(view.fim.counts.inUse)} of ${num(view.fim.counts.total)} finance information model lines are resolved by this application's events.`;
    case "lineage":
      return `One event traced from its source system to the books that read it.`;
    case "process":
      return `The close proposes its days by rule; the queue shows what is waiting and for whom, at portfolio grain.`;
    case "drilldown":
      return `Every row behind the figures, filtered and ten at a time, each row opening its evidence.`;
    case "datasets":
      return `What this screen reads: the Databricks catalogs and tables when a warehouse is connected, and the committed snapshot when it is not.`;
    case "dashboards":
      return `Breaks, gates and the queue. Breaks are portfolio grain: the inventory is kept by tower and reconciliation, not by application.`;
    case "governance":
      return `The register, the approvals and the hashed trail. An approval is a person's decision, and the screen says who.`;
    case "platform":
      return `The six layers, the three agents and the eight use cases this screen sits on.`;
    default:
      return "";
  }
}

const STANDARDS = (code: string): string => `/api/gsib/standards/${encodeURIComponent(code)}`;

export interface ReferenceLink {
  label: string;
  /** An in-app route. Nothing on this screen sends the reader out to a setter's website. */
  href: string;
  kind: "treatment" | "ifrs" | "usgaap" | "policy";
  /** What to look up in the registry when this link is opened. */
  code: string;
  note: string;
}

/**
 * Where the treatment and the standards basis for one event actually live: in this repository.
 *
 * The treatment record is the event's own card — the archetype, the Dr/Cr pair and the difference.
 * An IFRS or US GAAP reference opens the registry's standards record for that code: the FIM lines
 * that cite it and the differences recorded against the other framework. "Policy" opens the
 * divergence register itself, because that register *is* the policy basis here: where the two
 * frameworks part, the entry this book posts, and how the difference is rated. No link leaves the
 * application, so no reader is sent to a page that cannot answer for this book.
 */
export function treatmentLinks(event: ViewEvent): ReferenceLink[] {
  const links: ReferenceLink[] = [
    {
      label: `Treatment record for ${event.evtId}`,
      href: `/api/gsib/events/${encodeURIComponent(event.evtId)}/card`,
      kind: "treatment",
      code: `record:${event.evtId}`,
      note: `${event.archetype || "no archetype"} · ${event.dr || "no debit"} / ${event.cr || "no credit"} · the rule as the registry holds it`,
    },
  ];

  if (event.ifrs.ref) {
    const named = /^(IFRS|IAS)\s/i.test(event.ifrs.ref) ? event.ifrs.ref : `IFRS ${event.ifrs.ref}`;
    links.push({
      label: named,
      href: STANDARDS(named),
      kind: "ifrs",
      code: named,
      note: event.ifrs.entry || "the IFRS entry the registry carries",
    });
  }

  if (event.usGaap.ref) {
    const named = /^ASC|^US GAAP/i.test(event.usGaap.ref) ? event.usGaap.ref : `US GAAP ${event.usGaap.ref}`;
    links.push({
      label: named,
      href: STANDARDS(named),
      kind: "usgaap",
      code: named,
      note: event.usGaap.entry || "the US GAAP entry the registry carries",
    });
  }

  links.push({
    label: "Policy basis",
    href: STANDARDS("policy"),
    kind: "policy",
    code: "policy",
    note: `divergence: ${event.divergence || "not rated"} · the divergence register is the policy evidence in this build`,
  });

  return links;
}

/** The standards the product's events cite, deduplicated, for the overview's reference block. */
export function standardsInUse(view: ProductView): { code: string; events: number; href: string; kind: "ifrs" | "usgaap" }[] {
  const counts = new Map<string, { code: string; events: number; href: string; kind: "ifrs" | "usgaap" }>();
  for (const event of view.events) {
    if (event.ifrs.ref) {
      const key = /^(IFRS|IAS)\s/i.test(event.ifrs.ref) ? event.ifrs.ref : `IFRS ${event.ifrs.ref}`;
      const row = counts.get(key) ?? { code: key, events: 0, href: STANDARDS(key), kind: "ifrs" as const };
      row.events += 1;
      counts.set(key, row);
    }
    if (event.usGaap.ref) {
      const key = /^ASC|^US GAAP/i.test(event.usGaap.ref) ? event.usGaap.ref : `US GAAP ${event.usGaap.ref}`;
      const row = counts.get(key) ?? { code: key, events: 0, href: STANDARDS(key), kind: "usgaap" as const };
      row.events += 1;
      counts.set(key, row);
    }
  }
  return [...counts.values()].sort((left, right) => right.events - left.events);
}
