import type { Location } from '../../api/types';

/** A location, or the heading it sits under: one per Disaster Response and one for the places on no DR. */
export type LocationNode = Location & { group?: boolean; children?: LocationNode[] };

/** Locations as a tree: by Disaster Response (or none), then each inside the one it belongs to. */
export function locationTree(locations: Location[]): LocationNode[] {
  const nodes = new Map<number, LocationNode>(locations.map((l) => [l.id, { ...l, children: [] }]));
  const groups = new Map<number | null, LocationNode>();
  for (const node of nodes.values()) {
    const parent = node.parentLocationId === null ? undefined : nodes.get(node.parentLocationId);
    if (parent) { parent.children!.push(node); continue; }
    let group = groups.get(node.disasterResponseId);
    if (!group) {
      const name = node.disasterResponseId === null ? 'Not on a DR' : `DR ${node.drNumber ?? ''}`.trim();
      group = { ...node, id: -groups.size - 1, group: true, code: '', name, city: '', state: '', itemCount: 0, parentName: null, dateClosed: null, children: [] };
      groups.set(node.disasterResponseId, group);
    }
    group.children!.push(node);
    group.itemCount += node.itemCount;
  }
  return [...groups.values()].sort((a, b) => Number(a.disasterResponseId === null) - Number(b.disasterResponseId === null) || a.name.localeCompare(b.name));
}
