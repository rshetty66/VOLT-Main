/**
 * The landing banner: which role you are, what you land on, and why.
 *
 * The Experience layer said every role landed on the same layout. That is now decided by a policy the
 * server resolves, and this is where the screen states the decision rather than applying it silently:
 * the role, the reason, and the section you landed on. If the policy has drifted, or names a section
 * this screen does not have, it says that too instead of quietly ignoring it.
 */

export interface LandingSection {
  id: string;
  label: string;
  title: string;
  is: string;
  hidden: boolean;
}

export interface Landing {
  role: string;
  label: string;
  actor: string;
  identity: string;
  unrecognised: boolean;
  lands_on: string | null;
  why: string;
  has_screen: boolean;
  order: LandingSection[];
  hidden: string[];
  policy_version: string | null;
  fallback: boolean;
  audit: { ok: boolean; problems: string[] };
  partner_strip: { shown: boolean; audience: string; note: string; measures: unknown[] };
}

/** The section ids this screen renders. A policy id outside this set is reported, not swallowed. */
const RENDERED = [
  "pv-reference",
  "pv-layers",
  "pv-orchestration",
  "pv-book",
  "pv-sample",
  "pv-processes",
  "pv-taxonomy",
  "pv-activity",
  "pv-governance",
];

export function LandingBanner({ landing }: { landing: Landing | null }) {
  if (!landing) return null;

  const unknown = landing.order.filter((section) => !RENDERED.includes(section.id)).map((section) => section.id);
  const landed = landing.order.find((section) => section.id === landing.lands_on);

  return (
    <div className="pv-landing">
      <span className="pv-landing-who">
        {landing.label}
        {landing.unrecognised && <em> · not a known user, narrowed to a default role</em>}
      </span>
      {landing.has_screen && landed ? (
        <span className="pv-landing-what">
          lands on <b>{landed.label}</b> — {landing.why}
        </span>
      ) : (
        <span className="pv-landing-what">{landing.why}</span>
      )}
      <span className="pv-landing-why">
        {landing.hidden.length > 0 && `hidden for this role: ${landing.hidden.join(", ")} · `}
        {landing.policy_version ? `layout policy v${landing.policy_version}` : "no layout policy"}
        {landing.identity !== "session" ? ` · identity ${landing.identity}` : ""}
      </span>
      {(landing.fallback || !landing.audit.ok || unknown.length > 0) && (
        <span className="pv-landing-warn">
          {landing.fallback ? "The layout policy is not in force, so this is the default order. " : ""}
          {landing.audit.problems.length > 0 ? `${landing.audit.problems.length} policy problem(s): ${landing.audit.problems[0]}. ` : ""}
          {unknown.length > 0 ? `The policy names sections this screen does not have: ${unknown.join(", ")}.` : ""}
        </span>
      )}
    </div>
  );
}
