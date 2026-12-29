'use strict';
// P2 research model. Accepts the validated snapshot from model.position.
// A gap is a result of the investigation, never a playable outcome.
const assert = require('node:assert/strict');
const {clash, evaluate, sorted, endPhase} = require('./model.cjs');

const D = 1, S = 2, M = 4; // disabled, active at home, active departing
const fixed = mask => !(mask & (mask - 1));
const uncertain = mask => !!(mask & D) && !!(mask & (S | M));
const ids = units => sorted(units.map(u => u.id));

function components(ships) {
  // Hull edges join source to destination. A launched wing only touches its target.
  const touch = new Map();
  for (const ship of ships) for (const cell of [ship.at, ship.to].filter(Boolean)) {
    if (!touch.has(cell)) touch.set(cell, []);
    touch.get(cell).push(ship);
  }
  const unseen = new Set(ships), groups = [];
  for (const start of ships) {
    if (!unseen.delete(start)) continue;
    const group = [start];
    for (const ship of group) for (const cell of [ship.at, ship.to].filter(Boolean)) {
      for (const next of touch.get(cell)) if (unseen.delete(next)) group.push(next);
    }
    groups.push(group);
  }
  return groups;
}

// Outdegree <= 1, so a weak component has at most one nontrivial cell SCC.
function circuit(ships, resident) {
  const path = [], seen = new Map();
  let s = ships.find(u => u.at);
  while (s?.kind) {
    if (seen.has(s)) return path.slice(seen.get(s));
    seen.set(s, path.length);
    path.push(s);
    s = resident.get(s.to);
  }
  return [];
}

function context(ships) {
  const resident = new Map(), incoming = new Map(), domains = new Map();
  for (const s of ships) {
    if (s.at) resident.set(s.at, s);
    if (!s.kind) continue;
    if (!incoming.has(s.to)) incoming.set(s.to, []);
    incoming.get(s.to).push(s);
    domains.set(s, s.kind === 'wing' ? S : s.kind === 'support' ? D | S : D | S | M);
  }
  return {ships, resident, incoming, domains, cycle:circuit(ships, resident),
    stats:{rounds:0, local:0, branches:0}};
}

const home = s => ({...s, role:'home'});
const away = s => ({...s, role:s.kind});

// Range of a Boolean local predicate over a superset of all completions.
// Bit 1: false possible. Bit 2: true possible. Never sample or truncate.
function range(ctx, d, ship, target) {
  const at = target ? ship.to : ship.at;
  const units = [], optional = [];
  const owner = ctx.resident.get(at);
  if (owner) {
    const mask = target && owner.kind ? d.get(owner) : S;
    if (mask & (D | S)) (mask & M ? optional : units).push(home(owner));
  }
  for (const s of ctx.incoming.get(at) || []) {
    const mask = s === ship ? S : d.get(s);
    if (mask & (S | M)) (mask & D ? optional : units).push(away(s));
  }
  function visit(i) {
    if (i === optional.length) {
      ctx.stats.local++;
      const fight = clash(units);
      const yes = target ? fight.entrant?.id === ship.id :
        fight.dead.some(u => u.role === 'home' && u.id === ship.id);
      return yes ? 2 : 1;
    }
    const without = visit(i + 1);
    if (without === 3) return 3;
    units.push(optional[i]);
    const withUnit = visit(i + 1);
    units.pop();
    return without | withUnit;
  }
  return visit(0);
}

// Test an order's own claim as active, even in the D hypothesis. A voluntary
// withdrawal that alone makes the ship die at home is not a certificate.
function propagate(ctx, start, pinned, trace) {
  let d = start;
  for (;;) {
    ctx.stats.rounds++;
    const next = new Map(d);
    let changed = false;
    for (const [s, mask] of d) {
      if (!s.at || pinned.has(s)) continue;
      const enter = s.kind === 'attack' ? range(ctx, d, s, true) : 1;
      const killed = enter & 1 ? range(ctx, d, s, false) : 0;
      const allowed = (enter & 2 ? M : 0) | (killed & 2 ? D : 0) | (killed & 1 ? S : 0);
      if (!(allowed & mask)) return null;
      if ((allowed & mask) !== mask) {
        if (trace) trace.push({round:ctx.stats.rounds,id:s.id,mask:allowed & mask,enter,killed});
        next.set(s, allowed & mask);
        changed = true;
      }
    }
    if (!changed) return d;
    d = next;
  }
}

function candidates(ctx, d, pinned) {
  if (!d) return [];
  const unknown = [...d].find(([,mask]) => !fixed(mask));
  if (unknown) {
    const [ship, mask] = unknown;
    const all = [];
    for (const state of [D, S, M]) if (mask & state) {
      ctx.stats.branches++;
      const sub = propagate(ctx, new Map(d).set(ship, state), pinned);
      for (const result of candidates(ctx, sub, pinned)) all.push(result);
    }
    return all;
  }
  const X = new Set(), moves = new Set();
  for (const [s, state] of d) {
    if (state === D) X.add(s.id);
    if (state === M) moves.add(s.id);
  }
  const r = evaluate(ctx.ships, X, moves);
  if (r.elected.size !== moves.size || [...moves].some(id => !r.elected.has(id)) ||
      [...r.interrupted].some(id => !X.has(id)) || r.twice.length) return [];
  return [{X, moves, r}];
}

// Classify the cell circuit with all its own orders active. External
// contributors must already be known, including any launched aircraft.
function classify(ctx, d, includeWingDefense=false) {
  const {cycle, incoming, resident} = ctx;
  if (!cycle.length || cycle.some(s => fixed(d.get(s)))) return {kind:'ordinary'};
  const pivots = [];
  let free = true, invertible = true, conditional = false;
  for (const s of cycle) {
    const owner = resident.get(s.to);
    const group = incoming.get(s.to);
    conditional ||= group.some(t => t !== s && uncertain(d.get(t)));
    if (s.kind === 'support') continue;
    const units = group.filter(t => t === s || d.get(t) !== D).map(away);
    const empty = clash(units), defended = clash([...units, home(owner)]);
    const go = empty.entrant?.id === s.id;
    const stay = defended.entrant?.id === s.id;
    const allied = units.every(t => t.side === s.side);
    free &&= go && allied;
    invertible &&= go !== stay;
    if (!go && stay && (allied || includeWingDefense) &&
        units.filter(t => t.side === s.side).length > 1 &&
        defended.dead.some(u => u.role === 'home')) pivots.push(owner);
    else if (!go && stay) invertible = false;
  }
  // With allied participants, winning an empty cell against every possible
  // competitor also wins it against any subset. This only proves the circuit.
  if (cycle[0].kind === 'support') return {kind:conditional ? 'conditional' : 'ungrounded'};
  if (free) return {kind:'free'};
  if (conditional) return {kind:'conditional'};
  if (invertible && pivots.length) return {kind:'joint', pivots};
  return {kind:'ordinary'};
}

// A disputed pair fixes the putative involution. Follow incoming edges,
// matching combat roles and preserving only meaningful same-class tie order.
function mirror(ctx, pivots) {
  const swap = new Map(), queue = [pivots, [...pivots].reverse()];
  function incoming(s) {
    const key = t => [t.side === s.side,t.kind,t.type].join('/');
    return [...(ctx.incoming.get(s.at) || [])].sort((a,b) =>
      key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.seq - b.seq);
  }
  for (const [a,b] of queue) {
    if (swap.has(a.id)) {
      if (swap.get(a.id) !== b.id) return null;
      continue;
    }
    if (a.side === b.side || a.kind !== b.kind || a.type !== b.type) return null;
    swap.set(a.id,b.id);
    const left = incoming(a), right = incoming(b);
    if (left.length !== right.length) return null;
    for (const [i,t] of left.entries()) queue.push([t,right[i]]);
  }
  if (swap.size !== ctx.ships.length) return null;
  for (const [a,b] of swap) if (swap.get(b) !== a) return null;
  return swap;
}

function symmetricPair(ctx, pivots, choices) {
  if (pivots.length !== 2 || choices.length !== 2) return false;
  const swap = mirror(ctx,pivots);
  if (!swap || swap.get(pivots[0].id) !== pivots[1].id) return false;
  const [a,b] = choices;
  for (const key of ['X','moves']) {
    if (a[key].size !== b[key].size || [...a[key]].some(id => !b[key].has(swap.get(id)))) return false;
  }
  return pivots.every(s => (a.X.has(s.id) && b.moves.has(s.id)) ||
    (b.X.has(s.id) && a.moves.has(s.id)));
}

function summary({X,moves,r}) {
  return {excluded:sorted(X), moves:sorted(moves), dead:sorted(r.losses),
    positions:r.survivors.map(([id,,,at]) => [id,at]).sort(), wings:sorted(r.wings)};
}

function solve(ships) {
  const ctx = context(ships);
  const {cycle, domains, stats} = ctx;
  const pinned = new Map();
  let d = propagate(ctx, domains, pinned);
  const rule = d ? classify(ctx,d) : {kind:'empty'};
  const info = {group:ids(ships), circuit:ids(cycle), rule:rule.kind, stats};
  const gap = (reason, list=[]) => ({...info, reason, alternatives:list.map(summary)});
  if (!d) return gap('empty-domain');
  const initial = d;
  if (rule.kind === 'conditional') {
    return gap('conditional-circuit', candidates(ctx,d,pinned));
  }
  if (rule.kind === 'free' || rule.kind === 'ungrounded') {
    for (const s of cycle) pinned.set(s, rule.kind === 'free' ? M : D);
  }
  if (rule.kind === 'joint') {
    info.pivots = ids(rule.pivots);
    if (rule.pivots.length === 1) {
      pinned.set(rule.pivots[0], D);
    } else {
      const choices = candidates(ctx,d,pinned);
      if (!symmetricPair(ctx,rule.pivots,choices)) return gap('competing-pivots',choices);
      info.beforeAbort = choices.map(summary);
      info.rule = 'aborted';
      for (const s of rule.pivots) pinned.set(s,D);
    }
  }
  // Start afresh. No provisional casualty, departure or contribution persists.
  if (pinned.size) d = propagate(ctx, new Map([...domains,...pinned]), pinned);
  if (d && [...d].some(([s,m]) => s.kind === 'support' && !fixed(m))) {
    return gap('unproven-support');
  }
  const list = candidates(ctx,d,pinned);
  if (list.length !== 1) return gap(list.length ? 'multiple' : 'no-solution',list);
  const [result] = list;
  // No exception may invalidate a fixed external premise of its own proof.
  if (pinned.size) for (const s of cycle) {
    for (const t of ctx.incoming.get(s.to)) {
      if (t !== s && !uncertain(initial.get(t)) && result.X.has(t.id) !== (initial.get(t) === D)) {
        return gap('changed-premise',list);
      }
    }
  }
  if (info.rule === 'joint' && (!result.r.home.has(rule.pivots[0].id) ||
      cycle.some(s => s !== rule.pivots[0] && !result.moves.has(s.id)))) {
    return gap('unconfirmed-pivot',list);
  }
  return {...info, ...summary(result)};
}

function resolve(ships, previous={active:false,holder:null,count:0}) {
  return finalize(ships, previous, components(ships).map(solve));
}

function finalize(ships, previous, parts) {
  if (parts.some(p => p.reason)) return {status:'open',parts};
  const X = new Set(parts.flatMap(p => p.excluded));
  const moves = new Set(parts.flatMap(p => p.moves));
  const aborted = new Set(parts.filter(p => p.rule === 'aborted').flatMap(p => p.pivots));
  const r = evaluate(ships,X,moves);
  assert.deepEqual(r.elected,moves);
  assert(!r.twice.length && [...r.interrupted].every(id => X.has(id)));
  assert.equal(new Set(r.survivors.map(s => s[3])).size,r.survivors.length);
  const events = [];
  for (const s of ships) {
    const emit = (kind,cell) => events.push({id:s.id,kind,cell});
    if (X.has(s.id)) emit(aborted.has(s.id) ? 'aborted' : 'interrupted',s.at);
    else if (s.kind === 'support') emit('support',s.to);
    else if (s.kind) {
      if (moves.has(s.id) || (s.kind === 'wing' && r.wings.includes(s.to) && !r.remote.has(s.id))) {
        emit(ships.some(t => t.at === s.to && t.side !== s.side) ? 'attack' : 'move',s.to);
      } else emit('denied',s.to);
    }
    if (r.losses.has(s.id)) emit('destroyed',r.home.has(s.id) ? s.at : s.to);
    if (s.kind === 'wing' && !r.losses.has(s.id)) emit('expired',s.to);
  }
  const dominium = {};
  for (const includeActivationPhase of [true,false]) {
    dominium[includeActivationPhase] = endPhase(r.survivors,previous,includeActivationPhase);
  }
  return {status:'resolved',parts,...summary({X,moves,r}),aborted:sorted(aborted),events,dominium};
}
module.exports = {resolve};

// Shared diagnostic primitives for P3. The P2 selection policy stays separate.
module.exports.tools = {D,S,M,fixed,uncertain,ids,components,context,range,propagate,candidates,
  classify,symmetricPair,summary,finalize};
