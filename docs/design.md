# Schedule Mend design

A venue operator imports a published schedule, records a disruption, inspects a repair against the original, and accepts or edits assignments before exporting the revised schedule. The original placements remain the comparison baseline until the operator explicitly adopts a new baseline. The planner uses one room and one staff member per event. An event can draw its staff member from an explicit list of eligible people and reserve units of shared resources.

## Schedule and constraints

The version 1 JSON format defines a contiguous UTC time grid with 5–120 minutes per slot. Events have integer durations, explicit eligible staff, attendance, optional room features, shared resource demands, and optional allowed start slots. Rooms have capacity, features, and unavailable slots. Staff and resources also have unavailable slots. A resource has an integer concurrent inventory. Half-open intervals allow one event to start when another ends. An assignment contains a start index, room ID, and staff ID. An event can be unassigned. Locked events require their exact baselines.

Turn off a room, set a resource's quantity to zero, or block staff availability to model a disruption without deleting referenced records. Manual placement uses the same constraints as the repair engine. A placement in the imported baseline can violate the revised constraints, which is the reason to run repair. A lock with no valid placement or conflicting locks makes the repair infeasible.

## Repair objective

Minimize the tuple of unassigned events, changed assignments relative to the baseline, total time movement in slots, and missed room and start preferences. A change of room or staff counts even when the start remains the same. Unassigned events contribute no time movement or preference penalty. Apply deterministic tie-breaking by IDs and candidate order. The baseline is a strong initial candidate for each event. The search can move an unaffected event when doing so lets another event take its place.

The search enumerates statically legal placements and starts with the locks. It seeds an incumbent by walking events in domain-size order and selecting the cheapest compatible candidate. Branch-and-bound compares the best known score with a suffix bound built from each remaining event's cheapest independent choice. Ignoring competition for resources in that bound makes it admissible. The search may return the best complete or partial schedule at a deterministic budget boundary. Exhausting the search proves the optimum for the supplied finite model. When that optimum leaves an event unassigned, scheduling every event is infeasible under the current constraints. A budget stop with unresolved events leaves full coverage unknown.

## Interface and verification

Use static browser modules and a dedicated Web Worker for repair. Files and saved schedules stay in the browser. The editor can inspect availability, stage disruptions, assign events by hand, compare placements, and import or export the versioned schedule. Explain a rejected placement by its violated hard conditions, including the conflicting assignments or unavailable inventory. Explain moves relative to the published placements and calculate the same disruption metrics as the solver.

Verify every suggested assignment with a separate validation pass. Compare the search to a brute-force oracle on small schedules and exercise disruptions, impossible locks, search limits, and import round-trips in tests. Use Chromium on desktop and narrow viewports for the main workflow.

## Sources

- [Kingston, Specifying and Solving Minimal Perturbation Problems in Timetabling](https://www.patatconference.org/patat2016/files/proceedings/paper_18.pdf)
- [Phillips et al., Integer Programming for Minimal Perturbation Problems in University Course Timetabling](https://eprints.lancs.ac.uk/77963/4/Phillips_MinPertFinalSubmitted.pdf)
- [Google OR-Tools CP-SAT solver statuses](https://developers.google.com/optimization/cp/cp_solver#cp-sat_return_values)
- [Timefold real-time planning and pinning](https://docs.timefold.ai/timefold-solver/latest/responding-to-change/real-time-planning)
