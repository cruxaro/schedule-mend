export const limits = Object.freeze({
  slots: 64,
  events: 32,
  rooms: 12,
  staff: 24,
  eligibleStaff: 8,
  resources: 12,
  fileBytes: 200_000,
});

function invalid(path, expectation) {
  throw new Error(`${path} ${expectation}`);
}

function object(value, path) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid(path, 'must be an object.');
  return value;
}

function integer(value, min, max, path) {
  if (!Number.isSafeInteger(value) || value < min || value > max) invalid(path, `must be an integer from ${min} to ${max}.`);
  return value;
}

function string(value, path) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100 || /[\x00-\x1f\x7f]/.test(value)) {
    invalid(path, 'must be nonempty text of at most 100 characters.');
  }
  return value.trim();
}

function id(value, path) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(value)) {
    invalid(path, 'must be a lowercase identifier of up to 40 characters.');
  }
  return value;
}

function array(value, max, path, parse) {
  if (!Array.isArray(value) || value.length > max) invalid(path, `must be an array with up to ${max} entries.`);
  return value.map((entry, i) => parse(entry, `${path}[${i}]`));
}

function distinct(values, path, key = value => value) {
  if (new Set(values.map(key)).size !== values.length) invalid(path, 'has duplicate entries.');
  return values;
}

function flag(value, path) {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') invalid(path, 'must be true or false.');
  return value;
}

function known(value, ids, path) {
  if (!ids.has(id(value, path))) invalid(path, 'references an unknown identifier.');
  return value;
}

export function parseSchedule(value) {
  const data = object(value, 'Schedule');
  if (data.version !== 1) invalid('Schedule version', 'must be 1.');
  const title = string(data.title, 'Schedule title');
  const start = data.start;
  if (typeof start !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(start) ||
      !Number.isFinite(Date.parse(start)) || new Date(start).toISOString() !== start) {
    invalid('Schedule start', 'must be a UTC timestamp in the form YYYY-MM-DDTHH:MM:00.000Z.');
  }
  const slotMinutes = integer(data.slotMinutes, 5, 120, 'Slot length');
  const slots = integer(data.slots, 1, limits.slots, 'Slot count');
  const slot = (value, path) => integer(value, 0, slots - 1, path);
  const slotList = (value, path) => distinct(array(value, slots, path, slot), path).sort((a, b) => a - b);
  const features = (value, path) => distinct(array(value, 12, path, id), path);
  const entries = (value, max, collection, parse) => distinct(array(value, max, collection, (raw, path) => {
    const entry = object(raw, path);
    return { id: id(entry.id, path + '.id'), name: string(entry.name, path + '.name'), ...parse(entry, path) };
  }), collection, row => row.id);
  const rooms = entries(data.rooms, limits.rooms, 'Rooms', (entry, path) => ({
    capacity: integer(entry.capacity, 1, 10_000, path + '.capacity'),
    features: features(entry.features ?? [], path + '.features'),
    unavailable: slotList(entry.unavailable ?? [], path + '.unavailable'),
    closed: flag(entry.closed, path + '.closed'),
  }));
  const staff = entries(data.staff, limits.staff, 'Staff', (entry, path) => ({
    unavailable: slotList(entry.unavailable ?? [], path + '.unavailable'),
  }));
  const resources = entries(data.resources, limits.resources, 'Resources', (entry, path) => ({
    units: integer(entry.units, 0, 100, path + '.units'),
    unavailable: slotList(entry.unavailable ?? [], path + '.unavailable'),
  }));
  const roomIds = new Set(rooms.map(room => room.id));
  const staffIds = new Set(staff.map(person => person.id));
  const resourceIds = new Set(resources.map(resource => resource.id));

  const events = entries(data.events, limits.events, 'Events', (entry, path) => {
    const duration = integer(entry.duration, 1, Math.min(slots, 16), path + '.duration');
    const rawPlacement = entry.placement == null ? null : object(entry.placement, path + '.placement');
    const placement = rawPlacement === null ? null : {
      start: slot(rawPlacement.start, path + '.placement.start'),
      room: known(rawPlacement.room, roomIds, path + '.placement.room'),
      staff: known(rawPlacement.staff, staffIds, path + '.placement.staff'),
    };
    const staffOptions = distinct(array(entry.staffOptions, limits.eligibleStaff, path + '.staffOptions',
      (value, at) => known(value, staffIds, at)), path + '.staffOptions');
    const needs = distinct(array(entry.needs ?? [], limits.resources, path + '.needs', (raw, at) => {
      const need = object(raw, at);
      return { resource: known(need.resource, resourceIds, at + '.resource'), units: integer(need.units, 1, 100, at + '.units') };
    }), path + '.needs', need => need.resource);
    return {
      duration,
      attendees: integer(entry.attendees, 1, 10_000, path + '.attendees'),
      staffOptions,
      needs,
      features: features(entry.features ?? [], path + '.features'),
      allowedStarts: entry.allowedStarts == null ? null : slotList(entry.allowedStarts, path + '.allowedStarts'),
      preferredRoom: entry.preferredRoom == null ? null : known(entry.preferredRoom, roomIds, path + '.preferredRoom'),
      preferredStart: entry.preferredStart == null ? null : slot(entry.preferredStart, path + '.preferredStart'),
      locked: flag(entry.locked, path + '.locked'),
      placement,
    };
  });

  return { version: 1, title, start, slots, slotMinutes, rooms, staff, resources, events };
}

export function indexSchedule(schedule) {
  return {
    ...schedule,
    roomById: new Map(schedule.rooms.map(room => [room.id, room])),
    staffById: new Map(schedule.staff.map(person => [person.id, person])),
    resourceById: new Map(schedule.resources.map(resource => [resource.id, resource])),
  };
}

export function samePlacement(a, b) {
  if (a === null || b === null) return a === b;
  return a.start === b.start && a.staff === b.staff && a.room === b.room;
}

export function staticProblems(model, event, placement) {
  const { start, room: roomId, staff: staffId } = placement;
  const room = model.roomById.get(roomId);
  const person = model.staffById.get(staffId);
  const end = start + event.duration;
  const during = index => index >= start && index < end;
  const problems = [];
  if (!Number.isInteger(start) || start < 0 || end > model.slots) problems.push('Outside the schedule window.');
  if (event.allowedStarts && !event.allowedStarts.includes(start)) problems.push('That start is outside the event’s allowed times.');
  if (!room) problems.push('Room is unknown.');
  else {
    if (room.closed || room.unavailable.some(during)) problems.push(`${room.name} is unavailable.`);
    if (room.capacity < event.attendees) problems.push(`${room.name} seats ${room.capacity} for ${event.attendees} attendees.`);
    const missing = event.features.filter(feature => !room.features.includes(feature));
    if (missing.length) problems.push(`${room.name} lacks ${missing.join(', ')}.`);
  }
  if (!person || !event.staffOptions.includes(staffId)) problems.push('That staff member is ineligible.');
  else if (person.unavailable.some(during)) problems.push(`${person.name} is unavailable.`);
  for (const need of event.needs) {
    const resource = model.resourceById.get(need.resource);
    if (resource.units < need.units || resource.unavailable.some(during)) {
      problems.push(`${resource.name} has fewer than ${need.units} available units.`);
    }
  }
  return problems;
}

export function placementProblems(model, event, placement, assignments) {
  const problems = staticProblems(model, event, placement);
  if (problems.length) return problems;
  const end = placement.start + event.duration;
  const shared = new Map(event.needs.map(need => [need.resource, new Uint16Array(model.slots)]));
  for (const other of model.events) {
    if (other.id === event.id) continue;
    const position = assignments[other.id];
    if (!position) continue;
    const first = Math.max(placement.start, position.start);
    const last = Math.min(end, position.start + other.duration);
    if (first >= last) continue;
    if (position.room === placement.room) problems.push(`The room overlaps ${other.name}.`);
    if (position.staff === placement.staff) problems.push(`The staff assignment overlaps ${other.name}.`);
    for (const need of other.needs) {
      const usage = shared.get(need.resource);
      if (usage) for (let i = first; i < last; i++) usage[i] += need.units;
    }
  }
  for (const need of event.needs) {
    const resource = model.resourceById.get(need.resource);
    if (shared.get(need.resource).some(used => used + need.units > resource.units)) {
      problems.push(`${resource.name} is already reserved by overlapping events.`);
    }
  }
  return [...new Set(problems)];
}

export function validateAssignments(schedule, assignments) {
  const model = indexSchedule(schedule);
  const issues = [];
  for (const event of model.events) {
    const placement = assignments[event.id] ?? null;
    if (event.locked && (placement === null || !samePlacement(placement, event.placement))) {
      issues.push({ event: event.id, message: 'The event must keep its locked placement.' });
    }
    if (placement !== null) {
      for (const message of placementProblems(model, event, placement, assignments)) issues.push({ event: event.id, message });
    }
  }
  return issues;
}

export function baseline(schedule) {
  return Object.fromEntries(schedule.events.map(event => [event.id, event.placement]));
}

export function timeLabel(schedule, slot) {
  const time = new Date(Date.parse(schedule.start) + slot * schedule.slotMinutes * 60_000).toISOString();
  const clock = time.slice(11, 16);
  return time.slice(0, 10) === schedule.start.slice(0, 10) ? clock : time.slice(5, 10) + ' ' + clock;
}
