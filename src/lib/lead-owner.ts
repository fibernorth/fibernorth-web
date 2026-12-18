// Who a lead belongs to. `owner` is a first name ("Maddy"), as the Jarvis
// feed already writes it; blank means nobody yet.

/** Longest owner name kept on a lead. */
export const OWNER_MAX = 60;

/** First name of a person, from their profile name or, failing that, email. */
export function firstNameOf(p: { name?: string | null; email?: string | null }): string {
  const name = (p.name || "").trim().split(/\s+/)[0] || "";
  if (name) return name;
  const local = (p.email || "").split("@")[0] || "";
  const word = local.split(/[._+-]/)[0] || "";
  return word ? word[0].toUpperCase() + word.slice(1) : "";
}

function norm(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * True when `owner` names this person: their first name or the part of
 * their email before the @ (or its first word), any case. "Madison" and
 * "Maddy" are different names; set the owner to the one the team uses.
 */
export function ownsLead(owner: string | undefined | null, me: { name?: string | null; email?: string | null }): boolean {
  const o = norm(owner || "");
  if (!o) return false;
  const first = norm(firstNameOf({ name: me.name }));
  const local = norm((me.email || "").split("@")[0] || "");
  const localWord = local.split(/[._+-]/)[0] || "";
  return [first, local, localWord].some((x) => x && x === o);
}

/** Owner choices for the picker: each person's first name once, plus the current owner. */
export function ownerChoices(people: Array<{ name?: string | null; email?: string | null }>, current?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (n: string) => {
    const k = norm(n);
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(n.trim());
    }
  };
  for (const p of people) add(firstNameOf(p));
  if (current) add(current);
  return out.sort((a, b) => a.localeCompare(b));
}
