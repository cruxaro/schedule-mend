# Schedule Mend

Schedule Mend repairs a venue or workshop timetable after a room closure, a resource shortage, or a staff absence. It keeps the published schedule on screen while it searches for a valid proposal and explains the changes.

![Proposed timetable after a room closure](docs/screenshots/repaired-desktop.png)

[Compare assignments on a narrow screen](docs/screenshots/comparison-mobile.png).

## Start locally

Use Node.js 24 or later. The editor has no runtime packages.

Sign in to GitHub CLI with an account that has access to the private repository.

```sh
gh repo clone cruxaro/schedule-mend
cd schedule-mend
npm start
```

Open [the editor](http://127.0.0.1:8076). To change the loopback port, run `PORT=8090 npm start`. You can also serve the `public/` folder from a static host.

## Repair a schedule

The Harbor Forum sample opens on the first visit. In **Disruptions**, select **Dock Studio**, mark the room out of service, and save. Select **Repair schedule** and open **Changes** to compare the two affected events with the baseline. Check **Event** to lock an original assignment or make a manual move.

Export the proposal to carry its assignments into another session. **Adopt as baseline** uses the accepted placements as the reference for future repairs. An imported file can set up your rooms, staff, resource inventories and scheduling constraints using the [version 1 JSON format](docs/format.md).

## How repair works

The planner first minimizes unassigned events, then the number of changed assignments, total time movement, and missed preferences. Capacity, event windows, room and staff availability, shared inventory, and locks are hard constraints. The exact search runs in a dedicated browser worker. When the search reaches its budget, the interface reports the best proposal it has verified and shows that optimality remains open. See [the constraint model and solver design](docs/design.md).

The planning horizon supports up to 32 events, 12 rooms, and 64 slots. Each event schedules one eligible staff member. UTC timestamps, fixed-size slots, and integral inventory keep the model explicit. Recurring events, shifts spanning discontinuous time grids, and simultaneous multi-person staffing are outside the format. Reloading restores the last saved baseline and disruptions. Export a proposal to keep it across reloads.

## Verify

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

The unit suite compares the optimizer with a separate exhaustive oracle on small schedules. The browser suite uses a real loopback server and exercises file import, repair, export, keyboard interactions, and accessibility checks at 1440 and 390 pixels.

Schedule data is processed in the browser. The local server serves only the application files. Saved schedules are readable to other scripts with access to the same browser origin, so serve the app on a dedicated origin.

[MIT license](LICENSE)
