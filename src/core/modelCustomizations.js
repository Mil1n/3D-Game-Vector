import { WEAPON_ORDER } from '../configs/weaponConfigs.js';
import { sanitizeWeaponOrnaments } from '../configs/ornamentConfigs.js';
export function normalizeModelCustomizations(value={}) {
  const input=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  return Object.fromEntries(WEAPON_ORDER.map(id=>[id,sanitizeWeaponOrnaments(input[id])]));
}
