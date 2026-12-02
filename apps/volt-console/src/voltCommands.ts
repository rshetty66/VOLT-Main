/**
 * The /volt command reference behind the "/volt commands" button on the home screen.
 * Workflow commands come from the catalog (the same plugins/volt/data/workflows.json the
 * server loads), so the button always matches what the server can launch; the entry
 * commands are the plugin's hand-written ones. Clicking an entry fills the message box
 * with the command; the server routes `/volt:run-<id>` to that workflow.
 */
import type { CatalogResponse } from "../shared/events";

export interface VoltCommand {
  cmd: string;
  description: string;
}

export interface VoltCommandGroup {
  group: string;
  items: VoltCommand[];
}

const ENTRY_COMMANDS: VoltCommand[] = [
  { cmd: "/volt:ask", description: "Ask VOLT anything — it routes to the right specialists and skills." },
  { cmd: "/volt:rudra", description: "Rudra, the master orchestrator, with its own /commands (try /help)." },
  { cmd: "/volt:find-skill", description: "Find and load the right VOLT skill pack for a question." },
  { cmd: "/volt:services", description: "Browse the consulting services catalogue: agents, workflows, skills." },
  { cmd: "/volt:design-finance-architecture", description: "Design a finance architecture from the information model." },
  { cmd: "/volt:harness", description: "Install VOLT's harness rules into your other projects." },
];

export function voltCommandGroups(catalog: CatalogResponse["workflows"]): VoltCommandGroup[] {
  const lifecycle = catalog.filter((w) => w.id === "program-lifecycle" || w.id.startsWith("lifecycle-"));
  const accelerators = catalog.filter((w) => w.id === "intelligent-payables");
  const others = catalog.filter((w) => !lifecycle.includes(w) && !accelerators.includes(w));
  const toCmd = (w: { id: string; description: string }): VoltCommand => ({
    cmd: `/volt:run-${w.id}`,
    description: w.description.split(". ")[0] + ".",
  });
  const groups: VoltCommandGroup[] = [];
  if (lifecycle.length) {
    groups.push({
      group: "Program lifecycle (brownfield or greenfield; every deliverable tied to an outcome KPI)",
      items: lifecycle.map(toCmd),
    });
  }
  if (accelerators.length) groups.push({ group: "Accelerators", items: accelerators.map(toCmd) });
  groups.push({ group: "Specialist workflows", items: others.map(toCmd) });
  groups.push({ group: "Entry commands", items: ENTRY_COMMANDS });
  return groups;
}
