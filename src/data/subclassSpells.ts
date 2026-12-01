import type { Character } from '../types/character';
import { computeSpellSlots } from './spellSlots';
import { getSpell } from './spells';

/** Spells a subclass always grants (always known; they don't count against spells known). */
export const SUBCLASS_SPELLS: Record<string, string[]> = {
  'Spirit Caller': [
    'Command',
    'Mage Armor',
    'Minor Illusion',
    'Aid',
    'Mirror Image',
    'Plant Growth',
    'Phantom Steed',
    'Banishment',
    'Guardian of Faith',
    'Reincarnate',
    'Seeming',
    'Astral Projection',
  ],
};

/**
 * Names of spells granted by the character's subclasses that they can cast
 * already (cantrips always; levelled spells once they have a slot of that level).
 */
export function getGrantedSpells(character: Character): string[] {
  const { slots } = computeSpellSlots(character.classes);
  const maxSlotLevel = slots.findLastIndex((s) => s > 0) + 1;
  const out: string[] = [];
  for (const cl of character.classes) {
    if (!cl.subclass) continue;
    for (const name of SUBCLASS_SPELLS[cl.subclass] ?? []) {
      const sp = getSpell(name);
      if (!sp || out.includes(name)) continue;
      if (sp.level === 0 || sp.level <= maxSlotLevel) out.push(name);
    }
  }
  return out;
}
