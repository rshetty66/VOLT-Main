/**
 * The actor the console acts as.
 *
 * In shared-token mode the server cannot know who the caller is, so every scoped read states an
 * actor and the server says back that the identity was claimed, not proved. In password mode the
 * session wins and this value is ignored.
 *
 * One identity for the whole screen: the Governance panel changes it, and every scoped read
 * re-runs when it changes, so the book and the queue cannot disagree about who is asking.
 */
const KEY = "volt.actor";
const CHANGED = "volt:actor-changed";

/** The default is a configured user rather than an invented one: roles.json holds `rakesh`. */
export const DEFAULT_ACTOR = "rakesh";

export function getActor(): string {
  try {
    return localStorage.getItem(KEY) ?? DEFAULT_ACTOR;
  } catch {
    return DEFAULT_ACTOR;
  }
}

export function setActor(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    // A blocked storage API should not stop the screen working; the in-memory default stands.
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: name }));
}

/** Headers for a scoped read. Empty object when the actor is unknown, which narrows rather than widens. */
export function actorHeaders(): Record<string, string> {
  const actor = getActor();
  return actor ? { "x-volt-actor": actor } : {};
}

/** Re-run a fetch when the actor changes. Returns the unsubscribe. */
export function onActorChange(handler: (actor: string) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<string>).detail ?? getActor());
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}
