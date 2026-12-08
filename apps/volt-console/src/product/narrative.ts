/**
 * The commentary, and the links to the policy and the treatment behind a figure.
 *
 * The narrative is written here rather than by a model: every clause is drawn from a field the
 * payload carries, and a clause whose fact is absent says so instead of guessing. Read it as the
 * caption to the screen — what this application is, what it posts, what is proved, and what to open
 * next — not as an opinion.
 *
 * The links are of two kinds. The accounting treatment lives in this repository: an event's card is
 * the record of the rule, the accounts and the divergence, so the link points at the record rather
 * than at a page that claims one. The standards themselves live with the setters, so IFRS references
 * go to the IFRS Foundation's standard list and US GAAP references to the FASB codification; the
 * reference text is shown as the registry carries it, not paraphrased.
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

/** The IFRS Foundation publishes one page per standard; the registry carries the reference, not a URL. */
const IFRS_PAGES: Record<string, string> = {
  "IFRS 7": "ifrs-7-financial-instruments-disclosures",
  "IFRS 9": "ifrs-9-financial-instruments",
  "IFRS 13": "ifrs-13-fair-value-measurement",
  "IFRS 15": "ifrs-15-revenue-from-contracts-with-customers",
  "IFRS 16": "ifrs-16-leases",
  "IFRS 17": "ifrs-17-insurance-contracts",
  "IAS 19": "ias-19-employee-benefits",
  "IAS 21": "ias-21-the-effects-of-changes-in-foreign-exchange-rates",
  "IAS 32": "ias-32-financial-instruments-presentation",
  "IAS 36": "ias-36-impairment-of-assets",
  "IAS 37": "ias-37-provisions-contingent-liabilities-and-contingent-assets",
  "IAS 39": "ias-39-financial-instruments-recognition-and-measurement",
};

const IFRS_LIST = "https://www.ifrs.org/issued-standards/list-of-standards/";
const FASB = "https://asc.fasb.org/";

export interface ReferenceLink {
  label: string;
  href: string;
  kind: "treatment" | "ifrs" | "usgaap" | "policy";
  note: string;
}

/**
 * Where the treatment and the standards for one event actually live.
 *
 * The first link is this repository's own record — the event card, which carries the archetype, the
 * Dr/Cr pair, the two references and the divergence. The second and third are the setters' published
 * standards. There is no policy document in this build, and the policy link says so rather than
 * pointing at a page that does not exist.
 */
export function treatmentLinks(event: ViewEvent): ReferenceLink[] {
  const links: ReferenceLink[] = [
    {
      label: `Treatment record for ${event.evtId}`,
      href: `/api/gsib/events/${encodeURIComponent(event.evtId)}/card`,
      kind: "treatment",
      note: `${event.archetype || "no archetype"} · ${event.dr || "no debit"} / ${event.cr || "no credit"} · the rule as the registry holds it`,
    },
  ];

  if (event.ifrs.ref) {
    const standard = Object.keys(IFRS_PAGES).find((key) => event.ifrs.ref.toUpperCase().includes(key.toUpperCase()));
    const named = /^(IFRS|IAS)\s/i.test(event.ifrs.ref);
    links.push({
      label: named ? event.ifrs.ref : `IFRS ${event.ifrs.ref}`,
      href: standard ? `${IFRS_LIST}${IFRS_PAGES[standard]}/` : IFRS_LIST,
      kind: "ifrs",
      note: event.ifrs.entry || "the IFRS entry",
    });
  }

  if (event.usGaap.ref) {
    links.push({
      label: /^ASC|^US GAAP/i.test(event.usGaap.ref) ? event.usGaap.ref : `US GAAP ${event.usGaap.ref}`,
      href: FASB,
      kind: "usgaap",
      note: event.usGaap.entry || "the US GAAP entry",
    });
  }

  links.push({
    label: "Policy basis",
    href: IFRS_LIST,
    kind: "policy",
    note: `divergence: ${event.divergence || "not rated"} · this build carries no policy document, so the divergence record is the policy evidence`,
  });

  return links;
}

/** The standards the product's events cite, deduplicated, for the overview's reference block. */
export function standardsInUse(view: ProductView): { code: string; events: number; href: string; kind: "ifrs" | "usgaap" }[] {
  const counts = new Map<string, { code: string; events: number; href: string; kind: "ifrs" | "usgaap" }>();
  for (const event of view.events) {
    if (event.ifrs.ref) {
      const key = /^(IFRS|IAS)\s/i.test(event.ifrs.ref) ? event.ifrs.ref : `IFRS ${event.ifrs.ref}`;
      const standard = Object.keys(IFRS_PAGES).find((name) => event.ifrs.ref.toUpperCase().includes(name.toUpperCase()));
      const row = counts.get(key) ?? { code: key, events: 0, href: standard ? `${IFRS_LIST}${IFRS_PAGES[standard]}/` : IFRS_LIST, kind: "ifrs" as const };
      row.events += 1;
      counts.set(key, row);
    }
    if (event.usGaap.ref) {
      const key = /^ASC|^US GAAP/i.test(event.usGaap.ref) ? event.usGaap.ref : `US GAAP ${event.usGaap.ref}`;
      const row = counts.get(key) ?? { code: key, events: 0, href: FASB, kind: "usgaap" as const };
      row.events += 1;
      counts.set(key, row);
    }
  }
  return [...counts.values()].sort((left, right) => right.events - left.events);
}
