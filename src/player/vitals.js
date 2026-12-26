// Health and supplies (bandages, grenades, ammo).
export const MAX_HP = 100;
export const MAG = 50;
// Each gun's magazine and the rounds carried for it (the full load at the start).
export const GUN_AMMO = { tommy: { mag: 50, reserve: 150 }, pistol: { mag: 12, reserve: 48 },
  sniper: { mag: 5, reserve: 20 }, shotgun: { mag: 5, reserve: 20 }, smg: { mag: 30, reserve: 120 }, toaster: { mag: 36, reserve: 108 } }; // (the pump shotgun: 5 shells in its tube)

// Grenade blast: full damage within 2 m, nothing beyond 7 m.
export const BLAST = { full: 2, none: 7, damage: 180 };
export function blastDamage(dist) {
  if (dist >= BLAST.none) return 0;
  const k = dist <= BLAST.full ? 1 : 1 - (dist - BLAST.full) / (BLAST.none - BLAST.full);
  return BLAST.damage * k;
}

// Cover from a blast (BLAST_COVER): a line from just over where it went off to the chest, and one to the head
// (head m above the chest); each that something solid cuts takes its share off. k: what gets through with 0, 1 or
// 2 of them cut. clear(a, b) -> true when nothing solid is between points a and b ([x, y, z]). The same here and
// on the server (server/src/room.js _blast).
export const BLAST_COVER = { up: 0.3, head: 0.55, k: [1, 0.6, 0.25] };
export function blastCover(clear, at, chest) {
  const from = [at[0], at[1] + BLAST_COVER.up, at[2]];
  let cut = 0;
  if (!clear(from, chest)) cut++;
  if (!clear(from, [chest[0], chest[1] + BLAST_COVER.head, chest[2]])) cut++;
  return BLAST_COVER.k[cut];
}

export class Vitals {
  constructor() { this.reset(); }

  reset() {
    this.hp = MAX_HP;
    this.cash = 4000;
    this.bandages = 5;
    this.grenades = 4;
    this.smokes = 2; // Red Smoke grenades
    this.gun = 'tommy'; // the gun whose rounds mag/reserve are
    this.key = 's0'; // and its inventory slot ('s0' / 's1'); the other slot's rounds wait in `stash`
    this.magSize = MAG;
    this.mag = MAG;
    this.reserve = GUN_AMMO.tommy.reserve;
    this.stash = {};
  }
  // The gun in the hands changed (name: which gun, key: its slot): its own magazine and rounds.
  useGun(name, key = name) {
    if ((name === this.gun && key === this.key) || !GUN_AMMO[name]) return;
    // (the same slot with another gun in it: that gun's full load)
    const a = key === this.key ? GUN_AMMO[name] : this.stash[key] ?? GUN_AMMO[name];
    if (key !== this.key) this.stash[this.key] = { mag: this.mag, reserve: this.reserve };
    delete this.stash[key];
    this.gun = name;
    this.key = key;
    this.mag = a.mag;
    this.reserve = a.reserve;
    this.magSize = GUN_AMMO[name].mag;
  }
  // A gun just picked up into slot `key`: a full load for it.
  fresh(key, name) {
    if (key === this.key) { this.gun = name; this.magSize = GUN_AMMO[name].mag; this.mag = this.magSize; this.reserve = GUN_AMMO[name].reserve; }
    else delete this.stash[key];
  }
  // The rounds of the gun in slot `key` (name: which gun).
  ammo(key, name) { return key === this.key ? this : this.stash[key] ?? GUN_AMMO[name]; }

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
}
