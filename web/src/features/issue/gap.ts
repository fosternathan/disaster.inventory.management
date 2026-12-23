import type { Gap } from '../../api/types';

type Value = { code: string; name: string };

/**
 * What the Group, Activity and Position dropdowns offer. Each narrows the next. A value the combinations do not mention (added by
 * an administrator) is always offered, matching what the API accepts.
 */
export function gapChoices(gap: Gap, group: string, activity: string, position: string) {
  const rows = gap.combinations.filter((c) => c.group === group);
  const narrow = (values: Value[], field: 'activity' | 'position', allowed: (string | null)[]) => {
    const known = new Set(gap.combinations.map((c) => c[field]));
    return values.filter((v) => rows.length === 0 || allowed.includes(v.code) || !known.has(v.code));
  };
  const activities = group ? narrow(gap.activities, 'activity', rows.map((c) => c.activity)) : [];
  const under = rows.filter((c) => c.activity === (activity || null));
  // An activity the table has no positions for offers any of the group's.
  const positions = group ? narrow(gap.positions, 'position', (activity && under.length === 0 ? rows : under).map((c) => c.position)) : [];
  // Some posts (a chief, say) belong to the group itself and have no activity.
  const activityRequired = rows.some((c) => c.activity !== null) && !(position && rows.some((c) => c.activity === null && c.position === position));
  return { activities, positions, activityRequired };
}
