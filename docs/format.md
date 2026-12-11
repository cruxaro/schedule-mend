# Schedule file format

Import a UTF-8 JSON object up to 200 KB. The following document contains one event and can be imported as written.

```json
{
  "version": 1,
  "title": "Workshop rota",
  "start": "2026-09-17T09:00:00.000Z",
  "slotMinutes": 30,
  "slots": 8,
  "rooms": [{ "id": "studio", "name": "Studio", "capacity": 45, "features": ["projection"] }],
  "staff": [{ "id": "lead", "name": "Session lead", "unavailable": [5, 6] }],
  "resources": [{ "id": "kit", "name": "Captioning kit", "units": 1 }],
  "events": [{
    "id": "briefing",
    "name": "Opening briefing",
    "duration": 2,
    "attendees": 32,
    "staffOptions": ["lead"],
    "features": ["projection"],
    "needs": [{ "resource": "kit", "units": 1 }],
    "allowedStarts": [0, 1, 2],
    "preferredStart": 0,
    "preferredRoom": "studio",
    "locked": false,
    "placement": { "start": 0, "room": "studio", "staff": "lead" }
  }]
}
```

The schedule starts at a whole UTC minute in the exact form shown. A slot is zero-based, and a duration of two at start four occupies slots four and five. Slot lengths range from 5 to 120 minutes. The schedule can contain up to 64 slots, 32 events, 12 rooms, 24 staff, and 12 resources.

All referenced IDs must exist in their collections. IDs are unique within a collection and use lowercase ASCII letters, digits, hyphens, or underscores, starting with a letter or digit. They have at most 40 characters.

Rooms and staff can have `unavailable` slots. A room can set `closed` to true for the whole horizon. Resource `units` are the total inventory available concurrently and `unavailable` makes the inventory zero during those slots. Events specify eligible staff in `staffOptions` and up to 16 slots of duration. `features` are exact identifiers and `needs` consume shared inventory for the full duration.

Omit `allowedStarts` or use null to allow every time in the horizon. An empty list allows no start. Preferences and the placement may be omitted or set to null. A locked event requires a valid placement and is fixed to that placement during repair. The file can import an original placement that violates a changed constraint. The editor flags it until the conflict is repaired.
