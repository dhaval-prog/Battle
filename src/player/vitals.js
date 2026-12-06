// Health and supplies (bandages, grenades, ammo).
export const MAX_HP = 100;
export const MAG = 50;
// Each gun's magazine and the rounds carried for it (the full load at the start).
export const GUN_AMMO = { tommy: { mag: 50, reserve: 150 }, pistol: { mag: 12, reserve: 48 } };

// Grenade blast: full damage within 2 m, nothing beyond 7 m.
export const BLAST = { full: 2, none: 7, damage: 180 };
export function blastDamage(dist) {
  if (dist >= BLAST.none) return 0;
  const k = dist <= BLAST.full ? 1 : 1 - (dist - BLAST.full) / (BLAST.none - BLAST.full);
  return BLAST.damage * k;
}

// Falling: free up to 3.5 m, then 30 HP per extra metre.
export const fallDamage = (h) => (h > 3.5 ? (h - 3.5) * 30 : 0);

// Armour, picked up in a match: a vest (points it can soak up) and a helmet (head hits hurt less).
export const ARMOR = { vest: 100, soak: 0.55, helmet: 0.5 }; // vest points; share of a bullet's damage it takes; head hits x
export class Vitals {
  constructor() { this.reset(); }

  reset() {
    this.hp = MAX_HP;
    this.cash = 4000;
    this.bandages = 5;
    this.grenades = 4;
    this.gun = 'tommy'; // whose rounds mag/reserve are; the other gun's wait in `stash`
    this.magSize = MAG;
    this.mag = MAG;
    this.reserve = GUN_AMMO.tommy.reserve;
    this.stash = {};
    this.armor = 0; // vest points left (0: none)
    this.helmet = false;
  }
  // The gun in the hands changed: its own magazine and rounds.
  useGun(name) {
    if (name === this.gun || !GUN_AMMO[name]) return;
    this.stash[this.gun] = { mag: this.mag, reserve: this.reserve };
    const a = this.stash[name] ?? GUN_AMMO[name];
    this.gun = name;
    this.mag = a.mag;
    this.reserve = a.reserve;
    this.magSize = GUN_AMMO[name].mag;
  }

  get alive() { return this.hp > 0; }

  // Take a hit; returns the HP lost. A bullet (not pierce: blasts, falls and the zone go straight to health)
  // is partly soaked up by the vest while it has points, and a head hit by the helmet.
  damage(amount, { pierce = true, head = false } = {}) {
    if (!this.alive || amount <= 0) return 0;
    if (!pierce) {
      if (head && this.helmet) amount *= ARMOR.helmet;
      if (this.armor > 0) { const soak = Math.min(this.armor, amount * ARMOR.soak); this.armor -= soak; amount -= soak; }
    }
    const lost = Math.min(this.hp, amount);
    this.hp = Math.max(0, this.hp - amount);
    return lost;
  }

  // Rounds picked up for a gun (in the hands or not), up to `cap` in reserve; returns how many were taken.
  addAmmo(gun, n, cap = (GUN_AMMO[gun]?.reserve ?? 0) * 2) {
    if (!GUN_AMMO[gun]) return 0;
    const a = gun === this.gun ? this : (this.stash[gun] ??= { mag: GUN_AMMO[gun].mag, reserve: GUN_AMMO[gun].reserve });
    const took = Math.max(0, Math.min(n, cap - a.reserve));
    a.reserve += took;
    return took;
  }

  heal(amount) { this.hp = Math.min(MAX_HP, this.hp + amount); }

  canReload() { return this.mag < this.magSize && this.reserve > 0; }
  finishReload() {
    const n = Math.min(this.magSize - this.mag, this.reserve);
    this.mag += n;
    this.reserve -= n;
  }
}
