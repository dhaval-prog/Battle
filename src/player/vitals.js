// Health, armour and supplies (bandages, grenades, ammo).
export const MAX_HP = 100;
export const MAX_ARMOUR = 100;
export const MAG = 30;
const ARMOUR_SHARE = 0.4; // the vest takes this part of each hit while it lasts

// Grenade blast: full damage within 2 m, nothing beyond 7 m.
export const BLAST = { full: 2, none: 7, damage: 180 };
export function blastDamage(dist) {
  if (dist >= BLAST.none) return 0;
  const k = dist <= BLAST.full ? 1 : 1 - (dist - BLAST.full) / (BLAST.none - BLAST.full);
  return BLAST.damage * k;
}

// Falling: free up to 3.5 m, then 30 HP per extra metre.
export const fallDamage = (h) => (h > 3.5 ? (h - 3.5) * 30 : 0);

export class Vitals {
  constructor() { this.reset(); }

  reset() {
    this.hp = MAX_HP;
    this.armour = MAX_ARMOUR;
    this.bandages = 5;
    this.grenades = 4;
    this.mag = MAG;
    this.reserve = 120;
  }

  get alive() { return this.hp > 0; }

  // Take a hit; returns the HP lost. `pierce` skips the vest.
  damage(amount, { pierce = false } = {}) {
    if (!this.alive || amount <= 0) return 0;
    let toHp = amount;
    if (!pierce && this.armour > 0) {
      const absorbed = Math.min(amount * ARMOUR_SHARE, this.armour);
      this.armour -= absorbed;
      toHp -= absorbed;
    }
    const lost = Math.min(this.hp, toHp);
    this.hp = Math.max(0, this.hp - toHp);
    return lost;
  }

  heal(amount) { this.hp = Math.min(MAX_HP, this.hp + amount); }

  canReload() { return this.mag < MAG && this.reserve > 0; }
  finishReload() {
    const n = Math.min(MAG - this.mag, this.reserve);
    this.mag += n;
    this.reserve -= n;
  }
}
