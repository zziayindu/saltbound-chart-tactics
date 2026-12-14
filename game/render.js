'use strict';
/* Saltbound Chart — rendering, input, forecast panel and screenshot scenes. */

const UI = {
  selectedId: null,
  mode: 'move', // move | attack | ability
  cursor: { col: 1, row: 4 },
  hover: null,
  floats: [],
  busy: false,
  started: false,
};

const $ = (id) => document.getElementById(id);
const tileKey = (c, r) => c + ',' + r;

function selectedUnit() {
  return Game.units.find((u) => u.id === UI.selectedId && u.alive) || null;
}
function firstReadyHero() {
  return Game.aliveHeroes().find((u) => !u.acted) || Game.aliveHeroes()[0] || null;
}
function selectUnit(unit, mode) {
  UI.selectedId = unit ? unit.id : null;
  UI.mode = mode || 'move';
  if (unit) UI.cursor = { col: unit.col, row: unit.row };
  Sound.select();
  renderAll();
}

function statusText(u) {
  const bits = [];
  if (u.shield > 0) bits.push('🛡 Shield ' + u.shield);
  if (u.blind > 0) bits.push('◐ Blind (−30 hit)');
  if (u.root > 0) bits.push('⚓ Rooted (no move)');
  if (u.cooldown > 0) bits.push('Ability ready in ' + u.cooldown);
  if (u.acted) bits.push('Done this round');
  else if (u.moved) bits.push('Moved — action still available');
  return bits.join(' · ');
}

function renderBoard() {
  const board = $('board');
  board.innerHTML = '';
  const sel = selectedUnit();
  const moveTiles = sel && sel.kind === 'hero' && !sel.moved && !sel.acted && Game.phase === 'hero'
    ? Game.reachable(sel) : new Map();
  const attackTiles = sel && sel.kind === 'hero' && !sel.acted && Game.phase === 'hero'
    ? new Set(Game.attackTiles(sel).map((t) => tileKey(t.col, t.row))) : new Set();
  const abilityTiles = sel && UI.mode === 'ability'
    ? new Set(Game.abilityTargets(sel).map((t) => tileKey(t.col, t.row))) : new Set();
  let pathTiles = new Set();
  if (sel && UI.hover && moveTiles.has(tileKey(UI.hover.col, UI.hover.row))) {
    pathTiles = new Set(moveTiles.get(tileKey(UI.hover.col, UI.hover.row)).path.map((p) => tileKey(p.col, p.row)));
  }
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const info = Game.terrainInfo(col, row);
      const tile = document.createElement('div');
      tile.className = 'tile ' + info.css;
      tile.dataset.col = col;
      tile.dataset.row = row;
      tile.title = info.name + ' — ' + info.note;
      if (Game.isFlooded(col, row)) tile.classList.add('flooded');
      const k = tileKey(col, row);
      if (UI.mode === 'ability' && abilityTiles.has(k)) tile.classList.add('ability-range');
      else if (moveTiles.has(k) && !(sel && col === sel.col && row === sel.row)) tile.classList.add('move-range');
      if (UI.mode !== 'ability' && attackTiles.has(k) && Game.unitAt(col, row) && Game.unitAt(col, row).kind === 'foe') {
        tile.classList.add('attack-range');
      } else if (UI.mode === 'attack' && attackTiles.has(k)) {
        tile.classList.add('attack-range');
      }
      if (pathTiles.has(k)) tile.classList.add('path-tile');
      if (UI.cursor.col === col && UI.cursor.row === row) tile.classList.add('cursor-tile');
      if (sel && sel.col === col && sel.row === row) tile.classList.add('selected-tile');
      tile.innerHTML = '<span class="terrain-icon">' + info.icon + '</span>' +
        '<span class="coord">' + String.fromCharCode(65 + col) + (row + 1) + '</span>';
      const unit = Game.unitAt(col, row);
      if (unit) {
        const el = document.createElement('div');
        el.className = 'unit ' + unit.kind + (unit.boss ? ' boss' : '') +
          (unit.acted && unit.kind === 'hero' ? ' acted' : '') +
          (sel && sel.id === unit.id ? ' active-unit' : '');
        const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
        el.innerHTML = unit.glyph +
          '<span class="hpnum">' + unit.hp + '</span>' +
          (unit.shield > 0 ? '<span class="status-dot">🛡</span>' : unit.blind > 0 ? '<span class="status-dot">◐</span>' : '') +
          '<span class="hpbar"><span class="hpfill" style="display:block;width:' + pct + '%"></span></span>';
        tile.appendChild(el);
      }
      UI.floats.filter((f) => f.col === col && f.row === row).forEach((f) => {
        const el = document.createElement('div');
        el.className = 'float-text ' + f.cls;
        el.textContent = f.text;
        tile.appendChild(el);
      });
      tile.addEventListener('click', () => onTileClick(col, row));
      tile.addEventListener('mouseenter', () => { UI.hover = { col, row }; renderBoard(); renderForecast(); });
      board.appendChild(tile);
    }
  }
}

function renderTurnOrder() {
  const wrap = $('turn-order');
  wrap.innerHTML = '';
  const sel = selectedUnit();
  Game.turnOrder().forEach((u) => {
    const chip = document.createElement('span');
    chip.className = 'queue-chip ' + u.kind + (u.acted ? ' done' : '') + (sel && sel.id === u.id ? ' now' : '');
    const shortName = { husk: 'Husk', fogarcher: 'Archer', brute: 'Brute', skitter: 'Eel', mother: 'Mother' }[u.classId] || u.name;
    chip.innerHTML = '<span class="face" style="background:' + (u.kind === 'hero' ? '#2b7fd4' : '#c93b32') + '">' +
      u.glyph + '</span>' + shortName + ' ·' + u.speed;
    chip.title = u.name + ' — speed ' + u.speed + (u.acted ? ' (done)' : '');
    wrap.appendChild(chip);
  });
  $('round-label').textContent = 'ROUND ' + Game.round + (Game.phase === 'foe' ? ' · FOE PHASE' : ' · HERO PHASE');
}

function renderUnitCard() {
  const u = selectedUnit() || (UI.hover ? Game.unitAt(UI.hover.col, UI.hover.row) : null);
  const portrait = $('unit-portrait');
  if (!u) {
    $('unit-name').textContent = 'Select a warden';
    $('unit-class').textContent = 'Click a blue unit, or press Tab';
    $('unit-hp').innerHTML = '';
    $('unit-stats').innerHTML = '';
    $('unit-status').textContent = '';
    portrait.textContent = '?';
    portrait.className = '';
    return;
  }
  portrait.textContent = u.glyph;
  portrait.className = u.kind === 'foe' ? 'foe' : '';
  $('unit-name').textContent = u.name;
  $('unit-class').textContent = u.title + ' · ' + u.blurb;
  $('unit-hp').innerHTML = u.hp + ' / ' + u.maxHp + '<small>HP' + (u.shield ? ' · 🛡' + u.shield : '') + '</small>';
  const [lo, hi] = Game.effectiveRange(u);
  const terrain = Game.terrainInfo(u.col, u.row);
  $('unit-stats').innerHTML = [
    ['Move', u.move], ['Speed', u.speed], ['Weapon', u.weapon],
    ['Range', lo === hi ? lo : lo + '–' + hi], ['Damage', u.dmg], ['Hit', u.hit + '%'],
    ['Ground', terrain.name],
  ].map(([k, v]) => '<span class="stat-chip">' + k + ' <b>' + v + '</b></span>').join('');
  $('unit-status').textContent = statusText(u);
  const mine = u.kind === 'hero' && Game.phase === 'hero' && !UI.busy;
  $('attack-btn').disabled = !(mine && !u.acted);
  $('attack-btn').classList.toggle('active', UI.mode === 'attack');
  $('attack-btn').textContent = '⚔ Attack (' + lo + '–' + hi + ')';
  const abilityBtn = $('ability-btn');
  abilityBtn.disabled = !(mine && !u.acted && u.ability && u.cooldown === 0);
  abilityBtn.classList.toggle('active', UI.mode === 'ability');
  abilityBtn.textContent = u.ability
    ? '✦ ' + u.ability + (u.cooldown > 0 ? ' (' + u.cooldown + ')' : '')
    : '✦ No ability';
  abilityBtn.title = u.abilityText || '';
  $('wait-btn').disabled = !(mine && !u.acted);
  $('undo-btn').disabled = !(mine && u.moved && !u.acted);
  $('hint-line').textContent = u.kind === 'foe'
    ? u.abilityText
    : UI.mode === 'ability' ? u.ability + ': ' + u.abilityText
    : UI.mode === 'attack' ? 'Click a red-highlighted enemy. The forecast below is exact — no hidden rolls.'
    : 'Blue tiles are reachable (hover shows the path). Red enemies are in weapon range.';
}

function forecastTarget() {
  const sel = selectedUnit();
  if (!sel || sel.kind !== 'hero') return null;
  const hovered = UI.hover ? Game.unitAt(UI.hover.col, UI.hover.row) : null;
  if (hovered && hovered.kind === 'foe' && Game.inWeaponRange(sel, hovered)) return hovered;
  const inRange = Game.aliveFoes().filter((f) => Game.inWeaponRange(sel, f));
  return inRange.sort((a, b) => a.hp - b.hp)[0] || null;
}

function renderForecast() {
  const body = $('forecast-body');
  const sel = selectedUnit();
  const target = forecastTarget();
  if (!sel || sel.kind !== 'hero') {
    body.textContent = 'Select a warden, then hover an enemy in range to preview damage, hit chance and counterattack before you commit.';
    return;
  }
  if (!target) {
    body.innerHTML = '<b>' + sel.name + '</b> has no enemy in ' + sel.weapon + ' range yet. ' +
      'Move into the blue, or end the hero phase and let them come to you.';
    return;
  }
  const f = Game.forecast(sel, target);
  body.innerHTML =
    '<div class="forecast-vs"><span>' + sel.name + ' ⚔ ' + target.name + '</span><span>' +
    f.hit + '% · ' + f.dmg + ' dmg</span></div>' +
    '<ul class="forecast-lines">' +
    f.lines.map((l) => '<li>' + l + '</li>').join('') +
    '<li>Crit ' + f.critChance + '% for ' + f.critDmg + ' dmg · expected ' + f.expected.toFixed(1) + '</li>' +
    '<li>' + (f.counter
      ? 'Counterattack: ' + target.name + ' replies at ' + f.counter.hit + '% for ' + f.counter.dmg + ' dmg'
      : 'No counterattack — ' + target.name + ' cannot reach ' + sel.name) + '</li>' +
    '</ul>' +
    '<div class="forecast-verdict">' + (f.kills
      ? '☠ A hit finishes ' + target.name + ' (' + target.hp + ' HP' + (target.shield ? ' + ' + target.shield + ' shield' : '') + ').'
      : target.name + ' survives a hit at ' + Math.max(0, target.hp + target.shield - f.dmg) + ' effective HP. Miss = ' + f.missReason + '.') +
    '</div>';
}

function renderChrome() {
  const m = Game.mission();
  $('mission-line').textContent = 'Mission ' + m.id + ' of 3 · ' + m.name + ' · ' + DIFFICULTY[Game.difficulty].label;
  $('objective-text').textContent = m.objective;
  $('enemy-count').textContent = 'Foes left: ' + Game.aliveFoes().length + ' · Wardens standing: ' + Game.aliveHeroes().length;
  const banner = Game.tideBanner();
  $('tide-title').textContent = banner.title;
  $('tide-note').textContent = banner.note;
  $('campaign-map').innerHTML = MISSIONS.map((mm, i) =>
    '<div class="campaign-node ' + (Game.campaignDone[i] ? 'done' : i === Game.missionIndex ? 'current' : '') + '">' +
    mm.id + '. ' + mm.short + '</div>').join('');
  $('battle-log').innerHTML = Game.log.slice(0, 9).map((l) => '<li>' + l + '</li>').join('');
  $('end-turn-btn').disabled = Game.phase !== 'hero' || UI.busy;
}

function renderAll() {
  renderChrome();
  renderTurnOrder();
  renderBoard();
  renderUnitCard();
  renderForecast();
}

function showFloats(events) {
  UI.floats = events || [];
  renderAll();
  setTimeout(() => { UI.floats = []; renderBoard(); }, 1150);
}

function afterAction() {
  const end = Game.checkEnd();
  if (end) { showEnd(end); renderAll(); return true; }
  const sel = selectedUnit();
  if (!sel || sel.acted) {
    const next = Game.aliveHeroes().find((u) => !u.acted);
    UI.selectedId = next ? next.id : UI.selectedId;
    UI.mode = 'move';
  }
  renderAll();
  return false;
}

function onTileClick(col, row) {
  if (UI.busy || Game.phase !== 'hero') return;
  UI.cursor = { col, row };
  const clicked = Game.unitAt(col, row);
  const sel = selectedUnit();
  if (sel && sel.kind === 'hero' && !sel.acted && UI.mode === 'ability') {
    const target = Game.abilityTargets(sel).find((t) => t.col === col && t.row === row);
    if (target) {
      const events = Game.resolveAbility(sel, target);
      UI.mode = 'move';
      showFloats(events);
      afterAction();
      return;
    }
  }
  if (clicked && clicked.kind === 'hero') { selectUnit(clicked); return; }
  if (sel && sel.kind === 'hero' && !sel.acted && clicked && clicked.kind === 'foe') {
    if (Game.inWeaponRange(sel, clicked)) {
      const events = Game.resolveAttack(sel, clicked);
      showFloats(events);
      afterAction();
      return;
    }
    UI.hover = { col, row };
    renderAll();
    $('hint-line').textContent = clicked.name + ' is out of ' + sel.weapon + ' range — move closer (blue tiles) first.';
    return;
  }
  if (sel && sel.kind === 'hero' && !sel.moved && !sel.acted) {
    const reach = Game.reachable(sel);
    const node = reach.get(tileKey(col, row));
    if (node && (col !== sel.col || row !== sel.row)) {
      sel.col = col; sel.row = row; sel.moved = true;
      Sound.move();
      Game.addLog(sel.name + ' moves to ' + String.fromCharCode(65 + col) + (row + 1) +
        ' (' + Game.terrainInfo(col, row).name + ').');
      UI.mode = Game.aliveFoes().some((f) => Game.inWeaponRange(sel, f)) ? 'attack' : 'move';
      renderAll();
      return;
    }
  }
  if (clicked) { UI.selectedId = clicked.id; renderAll(); }
}

function endHeroPhase() {
  if (Game.phase !== 'hero' || UI.busy) return;
  UI.busy = true;
  Game.endHeroPhase();
  renderAll();
  const foes = Game.turnOrder().filter((u) => u.kind === 'foe');
  let i = 0;
  const step = () => {
    if (Game.checkEnd()) { UI.busy = false; showEnd(Game.checkEnd()); renderAll(); return; }
    if (i >= foes.length) {
      const events = Game.startNextRound();
      UI.busy = false;
      const next = firstReadyHero();
      UI.selectedId = next ? next.id : null;
      UI.mode = 'move';
      showFloats(events);
      if (!afterAction()) renderAll();
      return;
    }
    const foe = foes[i++];
    if (foe.alive) {
      UI.selectedId = foe.id;
      const events = Game.foeTurn(foe);
      showFloats(events);
    }
    setTimeout(step, 520);
  };
  setTimeout(step, 420);
}

function showOverlay(title, bodyHtml, actions) {
  $('overlay-title').textContent = title;
  $('overlay-body').innerHTML = bodyHtml;
  const wrap = $('overlay-actions');
  wrap.innerHTML = '';
  actions.forEach(([label, fn]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.addEventListener('click', () => { $('overlay').hidden = true; fn(); });
    wrap.appendChild(btn);
  });
  $('overlay').hidden = false;
}

function showIntro() {
  const m = Game.mission();
  showOverlay('Mission ' + m.id + ': ' + m.name,
    '<p>' + m.intro + '</p><ul>' +
    '<li><b>Goal:</b> ' + m.objective.replace('Objective: ', '') + '.</li>' +
    '<li><b>Turn order</b> runs by speed (top bar). Each warden moves, then attacks or uses an ability.</li>' +
    '<li><b>Forecasts are exact:</b> cover, flanking, height and Blind are itemised before you commit.</li>' +
    '<li><b>The tide clock</b> floods the shallows every 2 rounds — low ground costs 3 HP and slows movement.</li>' +
    '</ul>',
    [['Begin the battle ▸', () => {}]]);
}

function showEnd(result) {
  if (result === 'won') {
    Game.campaignDone[Game.missionIndex] = true;
    Sound.victory();
    const last = Game.missionIndex >= MISSIONS.length - 1;
    const body = '<p>The last foe sinks beneath a suddenly quiet sea. The lanterns along the coast relight one by one.</p><ul>' +
      '<li>Rounds fought: <b>' + Game.round + '</b></li>' +
      '<li>Foes defeated this campaign: <b>' + Game.stats.kills + '</b></li>' +
      '<li>Damage dealt by the wardens: <b>' + Game.stats.damageDealt + '</b></li>' +
      '<li>Wardens standing: <b>' + Game.aliveHeroes().length + ' / 5</b></li></ul>' +
      (last ? '<p><b>Campaign complete.</b> The chart is redrawn, the bell is silent, and the tide keeps its appointments again.</p>' : '');
    const actions = last
      ? [['Play the campaign again', () => startCampaign(0)], ['Replay this mission', () => startCampaign(Game.missionIndex)]]
      : [['Next mission ▸', () => startCampaign(Game.missionIndex + 1)], ['Replay this mission', () => startCampaign(Game.missionIndex)]];
    showOverlay(last ? '✦ The Coast Breathes Again' : '✦ Mission Complete', body, actions);
  } else {
    Sound.defeat();
    showOverlay('The Tide Takes the Chart',
      '<p>Every warden has fallen, and the fog closes over the causeway. The chart, however, can be redrawn.</p><ul>' +
      '<li>You reached round <b>' + Game.round + '</b> with <b>' + Game.aliveFoes().length + '</b> foe(s) still standing.</li>' +
      '<li>Tip: forest cover is −25% to be hit, flanking is +15% and +3 damage, and Bram\u2019s shield soaks a whole Brute swing.</li></ul>',
      [['Retry this mission', () => startCampaign(Game.missionIndex)], ['Back to Mission 1', () => startCampaign(0)]]);
  }
}

function startCampaign(missionIndex) {
  Game.startMission(missionIndex, $('difficulty').value);
  const first = firstReadyHero();
  UI.selectedId = first ? first.id : null;
  UI.mode = 'move';
  UI.floats = [];
  UI.busy = false;
  renderAll();
}

/* Deterministic mid-battle scenes for the entry screenshots (?shot=1..4). */
function setupShot(n) {
  $('overlay').hidden = true;
  if (n === 1) {
    startCampaign(0);
    const mara = Game.heroes()[0]; const bram = Game.heroes()[4];
    mara.col = 6; mara.row = 4; bram.col = 8; bram.row = 4; bram.shield = 10;
    const husk = Game.foes()[0]; husk.col = 7; husk.row = 4; husk.hp = 11;
    Game.foes()[1].hp = 13;
    Game.round = 3;
    Game.tide = { direction: 'rising', turnsLeft: 2, level: 0 };
    Game.addLog('Mara flanks the Drowned Husk with Bram — forecast shows +15% hit, +3 dmg.');
    Game.addLog('Ivo\u2019s prism lantern blinds the Fog Archer on the hill.');
    selectUnit(mara, 'attack');
    UI.hover = { col: 7, row: 4 };
  } else if (n === 2) {
    startCampaign(1);
    const ivo = Game.heroes()[1];
    ivo.col = 5; ivo.row = 4;
    Game.heroes()[0].col = 4; Game.heroes()[0].row = 5;
    Game.heroes()[4].col = 5; Game.heroes()[4].row = 6; Game.heroes()[4].shield = 10;
    Game.foes()[2].col = 8; Game.foes()[2].row = 4;
    Game.foes()[3].col = 8; Game.foes()[3].row = 5;
    Game.round = 2;
    Game.tide = { direction: 'rising', turnsLeft: 1, level: 0 };
    Game.addLog('Flare Bloom primed: the Brute and Husk stand inside one 3x3 burst.');
    selectUnit(ivo, 'ability');
    UI.hover = { col: 8, row: 4 };
  } else if (n === 3) {
    startCampaign(2);
    const spots = [[4, 2], [5, 3], [7, 4], [5, 5], [4, 6]];
    Game.heroes().forEach((h, i) => { h.col = spots[i][0]; h.row = spots[i][1]; });
    Game.heroes()[4].shield = 10; Game.heroes()[0].hp = 24;
    const mother = Game.foes()[0]; mother.hp = 41;
    Game.round = 4;
    Game.tide = { direction: 'rising', turnsLeft: 1, level: 0 };
    Game.addLog('The Mother of Low Water tolls next round — wardens in the shallows will be rooted.');
    Game.addLog('Sef dragged the Brine Brute off the shrine and into Bram\u2019s maul range.');
    selectUnit(Game.heroes()[2], 'attack');
    UI.hover = { col: 8, row: 3 };
  } else if (n === 4) {
    startCampaign(2);
    Game.campaignDone = [true, true, true];
    Game.stats = { kills: 20, damageDealt: 312, heroesDown: 1, roundsPlayed: 17 };
    Game.round = 6;
    Game.foes().forEach((f) => { f.alive = false; f.hp = 0; });
    Game.phase = 'over';
    renderAll();
    showEnd('won');
    return;
  }
  renderAll();
}

function bindControls() {
  $('attack-btn').addEventListener('click', () => { UI.mode = 'attack'; renderAll(); });
  $('ability-btn').addEventListener('click', () => {
    const sel = selectedUnit();
    if (sel && sel.abilityKind === 'shield') {
      const events = Game.resolveAbility(sel, { unit: sel, col: sel.col, row: sel.row });
      showFloats(events);
      afterAction();
      return;
    }
    UI.mode = UI.mode === 'ability' ? 'move' : 'ability';
    renderAll();
  });
  $('wait-btn').addEventListener('click', () => {
    const sel = selectedUnit();
    if (sel) { sel.acted = true; Game.addLog(sel.name + ' holds position and watches the water.'); afterAction(); }
  });
  $('undo-btn').addEventListener('click', () => {
    const sel = selectedUnit();
    if (sel && sel.moved && !sel.acted) {
      sel.col = sel.startCol; sel.row = sel.startRow; sel.moved = false;
      UI.mode = 'move';
      renderAll();
    }
  });
  $('end-turn-btn').addEventListener('click', endHeroPhase);
  $('restart-btn').addEventListener('click', () => { startCampaign(Game.missionIndex); showIntro(); });
  $('difficulty').addEventListener('change', () => startCampaign(Game.missionIndex));
  $('sound-btn').addEventListener('click', () => {
    Sound.enabled = !Sound.enabled;
    $('sound-btn').textContent = 'Sound: ' + (Sound.enabled ? 'On' : 'Off');
  });
  $('help-btn').addEventListener('click', showIntro);
  document.addEventListener('keydown', (ev) => {
    if (!$('overlay').hidden) return;
    const k = ev.key.toLowerCase();
    if (k === 'tab') {
      ev.preventDefault();
      const ready = Game.aliveHeroes().filter((u) => !u.acted);
      if (ready.length) {
        const idx = ready.findIndex((u) => u.id === UI.selectedId);
        selectUnit(ready[(idx + 1) % ready.length]);
      }
    } else if (k.startsWith('arrow')) {
      ev.preventDefault();
      if (k === 'arrowleft') UI.cursor.col = Math.max(0, UI.cursor.col - 1);
      if (k === 'arrowright') UI.cursor.col = Math.min(COLS - 1, UI.cursor.col + 1);
      if (k === 'arrowup') UI.cursor.row = Math.max(0, UI.cursor.row - 1);
      if (k === 'arrowdown') UI.cursor.row = Math.min(ROWS - 1, UI.cursor.row + 1);
      UI.hover = { col: UI.cursor.col, row: UI.cursor.row };
      renderAll();
    } else if (k === 'enter') {
      onTileClick(UI.cursor.col, UI.cursor.row);
    } else if (k === 'a') { UI.mode = 'attack'; renderAll(); }
    else if (k === 'q') { $('ability-btn').click(); }
    else if (k === ' ') { ev.preventDefault(); $('wait-btn').click(); }
    else if (k === 'escape') { UI.mode = 'move'; renderAll(); }
    else if (k === 'e') { endHeroPhase(); }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindControls();
  const shot = new URLSearchParams(location.search).get('shot');
  if (shot) {
    setupShot(parseInt(shot, 10) || 1);
  } else {
    startCampaign(0);
    showIntro();
  }
  UI.started = true;
});
