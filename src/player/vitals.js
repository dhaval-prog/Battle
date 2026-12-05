// Health and supplies (bandages, grenades, ammo).
export const MAX_HP = 100;
export const MAG = 30;
// Each gun's magazine and the rounds carried for it (the full load at the start).
export const GUN_AMMO = { m416: { mag: 30, reserve: 120 }, shotgun: { mag: 7, reserve: 35 } };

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
    this.cash = 4000;
    this.bandages = 5;
    this.grenades = 4;
    this.gun = 'm416'; // whose rounds mag/reserve are; the other gun's wait in `stash`
    this.magSize = MAG;
    this.mag = MAG;
    this.reserve = GUN_AMMO.m416.reserve;
    this.stash = {};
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

  // Take a hit; returns the HP lost. (No helmet or body armour for now: every hit goes to health.)
  damage(amount) {
    if (!this.alive || amount <= 0) return 0;
    const lost = Math.min(this.hp, amount);
    this.hp = Math.max(0, this.hp - amount);
    return lost;
  }

  heal(amount) { this.hp = Math.min(MAX_HP, this.hp + amount); }

  canReload() { return this.mag < this.magSize && this.reserve > 0; }
  finishReload() {
    const n = Math.min(this.magSize - this.mag, this.reserve);
    this.mag += n;
    this.reserve -= n;
  }
  // The shotgun loads one shell at a time.
  loadShell() {
    if (!this.canReload()) return false;
    this.mag++;
    this.reserve--;
    return true;
  }
}
