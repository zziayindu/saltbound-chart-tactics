'use strict';
/* Saltbound Chart — rules engine: grid, movement, combat forecast, tide clock, enemy AI. */

let unitSeq = 0;
function makeUnit(kind, classId, col, row, difficulty) {
  const base = kind === 'hero' ? HERO_CLASSES[classId] : FOE_CLASSES[classId];
  const diff = DIFFICULTY[difficulty] || DIFFICULTY.standard;
  const hpScale = kind === 'foe' ? diff.foeHp : 1;
  unitSeq += 1;
  return {
    id: 'u' + unitSeq, kind, classId,
    name: base.name, title: base.title, glyph: base.glyph,
    col, row, hp: Math.round(base.hp * hpScale), maxHp: Math.round(base.hp * hpScale),
    move: base.move, speed: base.speed, weapon: base.weapon,
    range: base.range.slice(), dmg: base.dmg, hit: base.hit,
    ability: base.ability || null, abilityKind: base.abilityKind || null,
    abilityText: base.abilityText, blurb: base.blurb,
    cooldownMax: base.cooldown || 0, cooldown: 0,
    armour: base.armour || 0, boss: Boolean(base.boss),
    shield: 0, blind: 0, root: 0,
    moved: false, acted: false, alive: true,
    startCol: col, startRow: row,
  };
}

const Game = {
  missionIndex: 0,
  difficulty: 'standard',
  units: [],
  round: 1,
  phase: 'hero', // hero | foe | over
  tide: { direction: 'rising', turnsLeft: 2, level: 0 }, // level 0 dry, 1 flooded
  log: [],
  stats: { kills: 0, damageDealt: 0, heroesDown: 0, roundsPlayed: 0 },
  campaignDone: [false, false, false],
  rngState: 20261214,

  rng() {
    // Deterministic LCG so a battle can be reasoned about and replayed.
    this.rngState = (this.rngState * 1103515245 + 12345) % 2147483648;
    return this.rngState / 2147483648;
  },
  roll100() { return Math.floor(this.rng() * 100) + 1; },

  mission() { return MISSIONS[this.missionIndex]; },
  terrainAt(col, row) {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return '#';
    return this.mission().map[row][col];
  },
  terrainInfo(col, row) { return TERRAIN[this.terrainAt(col, row)]; },
  isFlooded(col, row) {
    return this.tide.level > 0 && (this.terrainAt(col, row) === '~' || this.terrainAt(col, row) === '.');
  },
  moveCost(col, row) {
    const t = this.terrainAt(col, row);
    if (t === '#') return 99;
    let cost = TERRAIN[t].move;
    if (this.isFlooded(col, row) && t === '.') cost = 2;
    return cost;
  },
  unitAt(col, row) {
    return this.units.find((u) => u.alive && u.col === col && u.row === row) || null;
  },
  heroes() { return this.units.filter((u) => u.kind === 'hero'); },
  foes() { return this.units.filter((u) => u.kind === 'foe'); },
  aliveHeroes() { return this.heroes().filter((u) => u.alive); },
  aliveFoes() { return this.foes().filter((u) => u.alive); },
  dist(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row); },
  distTo(col, row, u) { return Math.abs(col - u.col) + Math.abs(row - u.row); },

  startMission(index, difficulty) {
    this.missionIndex = index;
    if (difficulty) this.difficulty = difficulty;
    const m = this.mission();
    this.units = [];
    m.heroes.forEach(([cid, c, r]) => this.units.push(makeUnit('hero', cid, c, r, this.difficulty)));
    m.foes.forEach(([cid, c, r]) => this.units.push(makeUnit('foe', cid, c, r, this.difficulty)));
    this.round = 1;
    this.phase = 'hero';
    this.tide = { direction: m.tideStart, turnsLeft: 2, level: m.tideStart === 'falling' ? 1 : 0 };
    this.log = [];
    this.addLog(m.name + ' — ' + m.objective.replace('Objective: ', ''));
    this.addLog('The tide is ' + this.tide.direction + '. Shallows flood or dry every 2 rounds.');
  },

  addLog(text) {
    this.log.unshift(text);
    if (this.log.length > 40) this.log.length = 40;
  },

  turnOrder() {
    return this.units.filter((u) => u.alive)
      .slice()
      .sort((a, b) => (b.speed - a.speed) || (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'hero' ? -1 : 1));
  },

  /* Dijkstra over terrain costs; enemies block, allies can be passed but not stopped on. */
  reachable(unit) {
    const budget = unit.root > 0 ? 0 : unit.move;
    const best = new Map();
    const key = (c, r) => c + ',' + r;
    best.set(key(unit.col, unit.row), { col: unit.col, row: unit.row, cost: 0, path: [] });
    const frontier = [{ col: unit.col, row: unit.row, cost: 0, path: [] }];
    while (frontier.length) {
      frontier.sort((a, b) => a.cost - b.cost);
      const cur = frontier.shift();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = cur.col + dc; const r = cur.row + dr;
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
        const step = this.moveCost(c, r);
        if (step >= 99) continue;
        const occupant = this.unitAt(c, r);
        if (occupant && occupant.kind !== unit.kind) continue;
        const cost = cur.cost + step;
        if (cost > budget) continue;
        const k = key(c, r);
        if (!best.has(k) || cost < best.get(k).cost) {
          const node = { col: c, row: r, cost, path: cur.path.concat([{ col: c, row: r }]) };
          best.set(k, node);
          frontier.push(node);
        }
      }
    }
    for (const [k, node] of Array.from(best.entries())) {
      const occupant = this.unitAt(node.col, node.row);
      if (occupant && occupant.id !== unit.id) best.delete(k);
    }
    return best;
  },

  effectiveRange(unit) {
    let max = unit.range[1];
    if (this.terrainAt(unit.col, unit.row) === 'H' && max > 1) max += 1;
    return [unit.range[0], max];
  },
  inWeaponRange(attacker, target) {
    const d = this.dist(attacker, target);
    const [lo, hi] = this.effectiveRange(attacker);
    return d >= lo && d <= hi;
  },
  attackTiles(unit) {
    const tiles = [];
    const [lo, hi] = this.effectiveRange(unit);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const d = this.distTo(c, r, unit);
      if (d >= lo && d <= hi) tiles.push({ col: c, row: r });
    }
    return tiles;
  },

  isFlanked(attacker, target) {
    // An ally of the attacker standing opposite the attacker across the target.
    const dc = Math.sign(target.col - attacker.col);
    const dr = Math.sign(target.row - attacker.row);
    if (dc !== 0 && dr !== 0) return false;
    const beyond = this.unitAt(target.col + dc, target.row + dr);
    return Boolean(beyond && beyond.kind === attacker.kind && beyond.id !== attacker.id);
  },
  leaderAura(unit) {
    if (unit.kind !== 'hero' || unit.classId === 'chartkeeper') return 0;
    const mara = this.heroes().find((u) => u.classId === 'chartkeeper' && u.alive);
    return mara && this.dist(unit, mara) === 1 ? 10 : 0;
  },

  /* Full itemised forecast: every modifier the player is entitled to see before committing. */
  forecast(attacker, target) {
    const lines = [];
    let hit = attacker.hit;
    lines.push(attacker.weapon + ' base hit ' + attacker.hit + '%');
    const cover = this.terrainInfo(target.col, target.row).cover;
    if (cover) { hit -= cover; lines.push(this.terrainInfo(target.col, target.row).name + ' cover −' + cover + '%'); }
    if (attacker.blind > 0) { hit -= 30; lines.push('Attacker is Blind −30%'); }
    const aura = this.leaderAura(attacker);
    if (aura) { hit += aura; lines.push("Mara's chart-aura +" + aura + '%'); }
    const flank = this.isFlanked(attacker, target);
    if (flank) { hit += 15; lines.push('Flanked between two wardens +15% hit, +3 dmg'); }
    hit = Math.max(5, Math.min(100, hit));

    let dmg = attacker.dmg;
    if (this.terrainAt(attacker.col, attacker.row) === 'H') { dmg += 2; lines.push('Beacon hill height +2 dmg'); }
    if (flank) dmg += 3;
    if (attacker.kind === 'foe') dmg = Math.round(dmg * (DIFFICULTY[this.difficulty] || DIFFICULTY.standard).foeDmg);
    if (target.armour) { dmg = Math.max(1, dmg - target.armour); lines.push('Armour soaks ' + target.armour + ' dmg'); }
    const critChance = flank ? 25 : 10;
    const critDmg = Math.round(dmg * 1.5);
    const expected = (hit / 100) * (dmg + (critChance / 100) * (critDmg - dmg));

    let counter = null;
    if (target.alive && this.inWeaponRange(target, attacker)) {
      counter = {
        dmg: Math.max(1, Math.round(target.dmg * 0.7) - (attacker.armour || 0)),
        hit: Math.max(5, Math.min(100, target.hit - this.terrainInfo(attacker.col, attacker.row).cover - (target.blind > 0 ? 30 : 0))),
      };
    }
    return {
      hit, dmg, critChance, critDmg, expected, lines, flank, counter,
      kills: dmg >= target.hp + target.shield,
      missReason: cover ? 'the ' + this.terrainInfo(target.col, target.row).name.toLowerCase() + ' swallowed the shot'
        : attacker.blind > 0 ? 'blind eyes cannot aim' : 'the fog took it',
    };
  },

  applyDamage(target, amount, sourceName) {
    let left = amount;
    if (target.shield > 0) {
      const soaked = Math.min(target.shield, left);
      target.shield -= soaked;
      left -= soaked;
      if (soaked) this.addLog(target.name + "'s shield soaks " + soaked + '.');
    }
    target.hp -= left;
    if (target.hp <= 0 && target.alive) {
      target.hp = 0;
      target.alive = false;
      if (target.kind === 'foe') this.stats.kills += 1; else this.stats.heroesDown += 1;
      this.addLog(target.name + ' is taken by the tide' + (sourceName ? ' (' + sourceName + ')' : '') + '.');
      return 'killed';
    }
    return left;
  },

  /* Resolve one attack. Returns an event list the renderer animates as floating text. */
  resolveAttack(attacker, target) {
    const events = [];
    const f = this.forecast(attacker, target);
    const roll = this.roll100();
    if (roll > f.hit) {
      events.push({ col: target.col, row: target.row, text: 'MISS', cls: 'info' });
      this.addLog(attacker.name + ' misses ' + target.name + ' (' + roll + ' vs ' + f.hit + '% — ' + f.missReason + ').');
      Sound.miss();
    } else {
      const crit = this.roll100() <= f.critChance;
      const dmg = crit ? f.critDmg : f.dmg;
      if (attacker.kind === 'hero') this.stats.damageDealt += dmg;
      const res = this.applyDamage(target, dmg, attacker.name);
      events.push({ col: target.col, row: target.row, text: (crit ? 'CRIT ' : '') + '-' + dmg, cls: target.kind === 'foe' ? 'good' : 'bad' });
      this.addLog(attacker.name + (crit ? ' crits ' : ' hits ') + target.name + ' for ' + dmg + (res === 'killed' ? ' — down!' : ' (HP ' + target.hp + '/' + target.maxHp + ').'));
      if (crit) Sound.crit(); else Sound.hit();
    }
    if (target.alive && f.counter) {
      const cRoll = this.roll100();
      if (cRoll <= f.counter.hit) {
        this.applyDamage(attacker, f.counter.dmg, target.name + ' counter');
        events.push({ col: attacker.col, row: attacker.row, text: '↩-' + f.counter.dmg, cls: attacker.kind === 'hero' ? 'bad' : 'good' });
        this.addLog(target.name + ' counterattacks ' + attacker.name + ' for ' + f.counter.dmg + '.');
      } else {
        events.push({ col: attacker.col, row: attacker.row, text: '↩MISS', cls: 'info' });
        this.addLog(target.name + "'s counterattack misses.");
      }
    }
    attacker.acted = true;
    return events;
  },

  abilityTargets(unit) {
    if (!unit.abilityKind || unit.cooldown > 0 || unit.acted) return [];
    const out = [];
    const push = (u, note) => out.push({ unit: u, col: u.col, row: u.row, note });
    if (unit.abilityKind === 'swap') {
      this.aliveHeroes().filter((u) => u.id !== unit.id && this.dist(unit, u) <= 4).forEach((u) => push(u, 'swap'));
    } else if (unit.abilityKind === 'heal') {
      this.aliveHeroes().filter((u) => this.dist(unit, u) <= 3).forEach((u) => push(u, 'heal'));
    } else if (unit.abilityKind === 'pull') {
      this.aliveFoes().filter((u) => this.dist(unit, u) <= 3).forEach((u) => push(u, 'pull'));
    } else if (unit.abilityKind === 'flare') {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const d = this.distTo(c, r, unit);
        if (d >= 2 && d <= 4) out.push({ unit: this.unitAt(c, r), col: c, row: r, note: 'flare centre' });
      }
    } else if (unit.abilityKind === 'shield') {
      push(unit, 'shield self + adjacent allies');
    }
    return out;
  },

  resolveAbility(unit, target) {
    const events = [];
    const kind = unit.abilityKind;
    if (kind === 'swap' && target.unit) {
      const a = { col: unit.col, row: unit.row };
      unit.col = target.unit.col; unit.row = target.unit.row;
      target.unit.col = a.col; target.unit.row = a.row;
      events.push({ col: unit.col, row: unit.row, text: 'SWAP', cls: 'info' });
      this.addLog('Mara redraws the line: she and ' + target.unit.name + ' swap places.');
    } else if (kind === 'heal' && target.unit) {
      const amount = 12 + (DIFFICULTY[this.difficulty] || DIFFICULTY.standard).heroHealBonus;
      const healed = Math.min(amount, target.unit.maxHp - target.unit.hp);
      target.unit.hp += healed;
      target.unit.blind = 0; target.unit.root = 0;
      events.push({ col: target.unit.col, row: target.unit.row, text: '+' + healed + ' HP', cls: 'good' });
      this.addLog('Ana gives ' + target.unit.name + ' a second breath: +' + healed + ' HP, cleansed.');
      Sound.heal();
    } else if (kind === 'pull' && target.unit) {
      const foe = target.unit;
      this.applyDamage(foe, 4, 'Drag the Deep');
      events.push({ col: foe.col, row: foe.row, text: '-4 PULL', cls: 'good' });
      for (let step = 0; step < 2 && foe.alive; step++) {
        const dc = Math.sign(unit.col - foe.col);
        const dr = Math.sign(unit.row - foe.row);
        const options = Math.abs(unit.col - foe.col) >= Math.abs(unit.row - foe.row)
          ? [[dc, 0], [0, dr]] : [[0, dr], [dc, 0]];
        let moved = false;
        for (const [mc, mr] of options) {
          const c = foe.col + mc; const r = foe.row + mr;
          if ((mc || mr) && !this.unitAt(c, r) && this.moveCost(c, r) < 99) {
            foe.col = c; foe.row = r; moved = true; break;
          }
        }
        if (!moved) break;
      }
      this.addLog('Sef hooks ' + foe.name + ' and drags it toward the wardens.');
    } else if (kind === 'flare') {
      let hits = 0;
      for (let r = target.row - 1; r <= target.row + 1; r++) {
        for (let c = target.col - 1; c <= target.col + 1; c++) {
          const victim = this.unitAt(c, r);
          if (victim && victim.kind === 'foe') {
            this.applyDamage(victim, 6, 'Flare Bloom');
            if (victim.alive) victim.blind = 1;
            events.push({ col: c, row: r, text: '-6 BLIND', cls: 'good' });
            hits += 1;
          }
        }
      }
      this.addLog('Flare Bloom bursts over the shallows: ' + hits + ' foe(s) burned and blinded.');
    } else if (kind === 'shield') {
      const covered = [unit].concat(this.aliveHeroes().filter((u) => u.id !== unit.id && this.dist(unit, u) === 1));
      covered.forEach((u) => {
        u.shield = Math.max(u.shield, 10);
        events.push({ col: u.col, row: u.row, text: '🛡10', cls: 'info' });
      });
      this.addLog('Bram holds the shore: ' + covered.map((u) => u.name).join(', ') + ' shielded for 10.');
    }
    unit.acted = true;
    unit.cooldown = unit.cooldownMax;
    Sound.ability();
    return events;
  },

  checkEnd() {
    if (this.phase === 'over') return this.aliveFoes().length === 0 ? 'won' : 'lost';
    if (this.aliveFoes().length === 0) { this.phase = 'over'; return 'won'; }
    if (this.aliveHeroes().length === 0) { this.phase = 'over'; return 'lost'; }
    return null;
  },

  /* Enemy phase: each foe picks the reachable tile + target with the best expected value. */
  foeTurn(foe) {
    const events = [];
    if (!foe.alive) return events;
    if (foe.boss && this.round % 2 === 0) {
      let tolled = 0;
      this.aliveHeroes().forEach((h) => {
        if (this.terrainAt(h.col, h.row) === '~' || this.isFlooded(h.col, h.row)) {
          this.applyDamage(h, 6, 'the bell tolls');
          if (h.alive) h.root = 1;
          events.push({ col: h.col, row: h.row, text: '🔔-6 ROOT', cls: 'bad' });
          tolled += 1;
        }
      });
      if (tolled) {
        this.addLog('The Mother tolls the drowned bell: ' + tolled + ' warden(s) in the water are rooted.');
        Sound.tide();
        foe.acted = true;
        return events;
      }
    }
    const reach = this.reachable(foe);
    let best = null;
    for (const node of reach.values()) {
      const ghost = Object.assign({}, foe, { col: node.col, row: node.row });
      for (const hero of this.aliveHeroes()) {
        if (!this.inWeaponRange(ghost, hero)) continue;
        const f = this.forecast(ghost, hero);
        let score = f.expected + (f.kills ? 30 : 0) + (hero.maxHp - hero.hp) * 0.12;
        if (foe.classId === 'skitter') score += (hero.range[1] > 1 ? 4 : 0);
        if (foe.classId === 'fogarcher') score += this.dist(ghost, hero) === 3 ? 2 : 0;
        score -= this.terrainInfo(node.col, node.row).cover * -0.02;
        if (!best || score > best.score) best = { score, node, hero };
      }
    }
    if (best) {
      foe.col = best.node.col; foe.row = best.node.row; foe.moved = true;
      events.push.apply(events, this.resolveAttack(foe, best.hero));
      return events;
    }
    // No attack available: advance on the nearest hero, preferring cover.
    const heroes = this.aliveHeroes();
    if (!heroes.length) return events;
    let bestNode = null; let bestScore = Infinity;
    for (const node of reach.values()) {
      const nearest = Math.min.apply(null, heroes.map((h) => this.distTo(node.col, node.row, h)));
      const score = nearest * 10 - this.terrainInfo(node.col, node.row).cover * 0.05;
      if (score < bestScore) { bestScore = score; bestNode = node; }
    }
    if (bestNode) { foe.col = bestNode.col; foe.row = bestNode.row; }
    foe.moved = true; foe.acted = true;
    this.addLog(foe.name + ' advances through the fog.');
    return events;
  },

  endHeroPhase() {
    this.phase = 'foe';
  },

  /* After the foe phase: shrine healing, status decay, cooldowns, tide clock, new round. */
  startNextRound() {
    const events = [];
    this.aliveHeroes().forEach((h) => {
      if (this.terrainAt(h.col, h.row) === 'S' && h.hp < h.maxHp) {
        const healed = Math.min(4, h.maxHp - h.hp);
        h.hp += healed;
        events.push({ col: h.col, row: h.row, text: '✦+' + healed, cls: 'good' });
        this.addLog(h.name + ' rests at the lantern shrine: +' + healed + ' HP.');
      }
    });
    this.units.forEach((u) => {
      if (u.blind > 0) u.blind -= 1;
      if (u.root > 0) u.root -= 1;
      if (u.cooldown > 0) u.cooldown -= 1;
      u.moved = false; u.acted = false;
      u.startCol = u.col; u.startRow = u.row;
    });
    this.tide.turnsLeft -= 1;
    if (this.tide.turnsLeft <= 0) {
      if (this.tide.direction === 'rising') {
        this.tide.level = 1;
        this.tide.direction = 'falling';
        this.addLog('THE TIDE RISES — shallows and low salt flats flood. Flooded ground is slow going.');
        let caught = 0;
        this.units.filter((u) => u.alive && this.isFlooded(u.col, u.row)).forEach((u) => {
          this.applyDamage(u, 3, 'the rising tide');
          events.push({ col: u.col, row: u.row, text: '≈-3', cls: u.kind === 'hero' ? 'bad' : 'good' });
          caught += 1;
        });
        if (caught) this.addLog('The flood catches ' + caught + ' unit(s) standing in low ground: 3 damage each.');
      } else {
        this.tide.level = 0;
        this.tide.direction = 'rising';
        this.addLog('THE TIDE FALLS — the shallows drain and the flats dry out.');
      }
      this.tide.turnsLeft = 2;
      Sound.tide();
    }
    this.round += 1;
    this.stats.roundsPlayed += 1;
    this.phase = 'hero';
    return events;
  },

  tideBanner() {
    const verb = this.tide.direction === 'rising' ? 'RISES' : 'FALLS';
    return {
      title: 'TIDE ' + verb + ' IN ' + this.tide.turnsLeft + (this.tide.turnsLeft === 1 ? ' ROUND' : ' ROUNDS'),
      note: this.tide.direction === 'rising'
        ? 'Blue shallows + low flats flood: 3 dmg to anyone standing there'
        : 'Flooded ground will drain; plan your crossing now',
    };
  },
};
