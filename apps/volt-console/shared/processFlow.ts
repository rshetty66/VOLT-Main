/** The Process flows pillar payload (GET /api/process/close), shared by the server and the screen. */
export const AGENTIC_LANE = "Agentic AI";

export type ProcessStage = { code: string; name: string; purpose: string; pcf: string | null; tasks: number; complete: number };
export type ProcessTask = {
  stage: string;
  name: string;
  type: string;
  owner: string;
  status: string;
  dueBd: number | null;
  completedBd: number | null;
  evidence: string;
  /** The lane in the future state: the owner, or the Agentic AI lane. */
  futureLane: string;
  agentic: boolean;
};
export type ProcessFlow = {
  mode: "live" | "snapshot";
  period: string | null;
  stages: ProcessStage[];
  tasks: ProcessTask[];
  forecast: { bd: number; complete: number; total: number }[];
  rule: string;
  sources: string[];
  /** What could not be read, and why. Drawn as nothing, never as zero. */
  missing: string[];
};
