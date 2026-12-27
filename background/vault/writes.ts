// What deleting an item leaves behind for a later merge (ADR-024).

import type { Conflict } from '../../shared/vault-schema';
import { keyOf } from './merge';
import { updateConflicts } from './storage';

// `codeKey` is only needed when a login's key is among the ones dropped.
export const conflictsWithout = (conflicts: Conflict[], keys: string[], codeKey = '') =>
  conflicts.filter((conflict) => !keys.includes(keyOf(conflict.item, codeKey)));

/** A deleted item takes its waiting alternatives with it: none stays stored. */
export function forgetConflicts(key: string): Promise<void> {
  return updateConflicts((draft) => conflictsWithout(draft, [key]));
}
