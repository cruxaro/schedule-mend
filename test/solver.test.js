import assert from 'node:assert/strict';
import test from 'node:test';
import { baseline, parseSchedule, validateAssignments } from '../public/model.js';
import { sample } from '../public/sample.js';
import { repair } from '../public/solver.js';

function fixture() {
  return {
    version: 1, title: 'Small schedule', start: '2026-03-04T09:00:00.000Z', slotMinutes: 30, slots: 2,
    rooms: [{ id: 'one', name: 'Room 1', capacity: 10 }, { id: 'two', name: 'Room 2', capacity: 10 }],
    staff: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    resources: [{ id: 'kit', name: 'Kit', units: 1 }],
    events: [
      { id: 'a', name: 'A', duration: 1, attendees: 10, staffOptions: ['a'], placement: { start: 0, room: 'one', staff: 'a' } },
      { id: 'b', name: 'B', duration: 1, attendees: 4, staffOptions: ['a'], placement: { start: 0, room: 'two', staff: 'a' }, allowedStarts: [0] },
    ],
  };
}

test('repairs room, staff and resource disruptions and preserves the lock', () => {
  for (const update of [
    model => { model.rooms[1].closed = true; },
    model => { model.staff[1].unavailable = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]; },
    model => { model.resources[0].units = 0; },
  ]) {
    const model = parseSchedule(sample);
    assert.deepEqual(validateAssignments(model, baseline(model)), []);
    update(model);
    const result = repair(model);
    assert.equal(result.status, 'optimal');
    assert.deepEqual(validateAssignments(model, result.assignments), []);
    assert.deepEqual(result.assignments.opening, model.events[0].placement);
    assert.ok(result.summary.changed > 0);
    assert.deepEqual(result, repair(model));
    if (!model.resources[0].units) {
      assert.equal(result.summary.unassigned, 2);
      assert.equal(result.completePossible, false);
      assert.ok(result.explanations.find(entry => entry.event === 'maps').reasons.some(reason => reason.includes('Captioning kit')));
    } else assert.equal(result.completePossible, true);
  }
});

test('preserves infeasibility and search exhaustion as distinct outcomes', () => {
  const input = fixture();
  input.rooms[1].capacity = 5;
  Object.assign(input.events[0], { attendees: 5, allowedStarts: [0] });
  Object.assign(input.events[1], { attendees: 10, staffOptions: ['a', 'b'], placement: { start: 0, room: 'one', staff: 'b' } });
  const capped = repair(input, { budget: 0 });
  assert.equal(capped.status, 'budget_exhausted');
  assert.equal(capped.completePossible, null);
  assert.deepEqual(validateAssignments(parseSchedule(input), capped.assignments), []);
  assert.equal(repair(input).completePossible, true);

  const impossible = fixture();
  impossible.events = impossible.events.map(event => ({ ...event, locked: true }));
  const result = repair(impossible);
  assert.equal(result.status, 'infeasible');
  assert.equal(result.assignments, null);
  assert.ok(result.issues.length > 0);
});

test('versioned input round-trips and rejects unknown references or impossible dates', () => {
  const model = parseSchedule(sample);
  assert.deepEqual(parseSchedule(JSON.parse(JSON.stringify(model))), model);
  assert.throws(() => parseSchedule({ ...sample, start: '2026-02-30T09:00:00.000Z' }), /UTC timestamp/);
  assert.throws(() => parseSchedule({ ...sample, rooms: sample.rooms.slice(1) }), /unknown identifier/);
  assert.throws(() => parseSchedule({ ...sample, rooms: [sample.rooms[0], sample.rooms[0]] }), /duplicate/);
});

function oracle(model) {
  const all = [null, ...model.rooms.flatMap(room => model.staff.flatMap(person =>
    Array.from({ length: model.slots }, (_, start) => ({ room: room.id, staff: person.id, start }))))];
  let best = null;
  const choices = [];
  function check() {
    const slots = Array.from({ length: model.slots }, () => ({ people: new Set(), rooms: new Set(), kit: 0 }));
    let unassigned = 0, changed = 0, movement = 0, missed = 0;
    for (const [i, event] of model.events.entries()) {
      const choice = choices[i];
      if (choice === null) {
        unassigned++;
        if (event.placement) changed++;
        continue;
      }
      const room = model.rooms.find(room => room.id === choice.room);
      const person = model.staff.find(person => person.id === choice.staff);
      if (room.closed || room.capacity < event.attendees || !event.staffOptions.includes(person.id) ||
          (event.allowedStarts && !event.allowedStarts.includes(choice.start)) ||
          !event.features.every(feature => room.features.includes(feature)) || choice.start + event.duration > model.slots) return;
      for (let t = choice.start; t < choice.start + event.duration; t++) {
        const slot = slots[t];
        if (room.unavailable.includes(t) || person.unavailable.includes(t) || slot.people.has(person.id) || slot.rooms.has(room.id)) return;
        slot.people.add(person.id);
        slot.rooms.add(room.id);
        slot.kit += event.needs[0]?.units ?? 0;
        const kit = model.resources[0];
        if (slot.kit && (kit.unavailable.includes(t) || slot.kit > kit.units)) return;
      }
      if (!event.placement || ['room', 'staff', 'start'].some(key => event.placement[key] !== choice[key])) changed++;
      if (event.placement) movement += Math.abs(event.placement.start - choice.start);
      if (event.preferredRoom && event.preferredRoom !== choice.room) missed++;
      if (event.preferredStart !== null && event.preferredStart !== choice.start) missed++;
    }
    const score = unassigned * 1_000_000 + changed * 10_000 + movement * 100 + missed;
    if (!best || score < best.score) best = { score, summary: { unassigned, changed, movement, missedPreferences: missed } };
  }
  function enumerate(i) {
    if (i === model.events.length) return check();
    for (const placement of all) {
      choices[i] = placement;
      enumerate(i + 1);
    }
  }
  enumerate(0);
  return best.summary;
}

test('bounded search agrees with an independent exhaustive oracle', () => {
  let seed = 42;
  const bit = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed >>> 31;
  };
  for (let i = 0; i < 80; i++) {
    const model = fixture();
    model.rooms[0].closed = Boolean(bit());
    model.staff[1].unavailable = bit() ? [1] : [];
    model.events.push({ id: 'c', name: 'C', duration: bit() ? 2 : 1, attendees: 5, staffOptions: ['a', 'b'], preferredRoom: 'two', preferredStart: 1 });
    model.events[0].preferredStart = bit();
    if (bit()) model.events[0].needs = [{ resource: 'kit', units: 1 }];
    if (bit()) model.events[2].needs = [{ resource: 'kit', units: 1 }];
    const parsed = parseSchedule(model);
    const actual = repair(parsed);
    assert.equal(actual.status, 'optimal', `fixture ${i}`);
    assert.deepEqual(actual.summary, oracle(parsed), `fixture ${i}`);
    assert.deepEqual(validateAssignments(parsed, actual.assignments), [], `fixture ${i}`);
  }
});
