# 0002. Difficulty-First Progression Engine Over Volume Inflation

- **Date**: 2026-11-30
- **Category**: Product
- **Status**: Superseded by [0007](0007-four-exercise-cumulative-tracker-pivot.md)

## Context

Generic workout trackers encourage endless set/rep accumulation or complex multi-split gym routines. The creator prefers minimal exercises (`5` bodyweight movements twice a week + `2` focused runs), low fixed rep targets, advancing via **harder movement variations**, capping upper-body max goals into a **maintenance mode**, and avoiding juvenile gamification.

## Options Considered

1. **Generic Free-Form Set Logger**: Let users type arbitrary exercises, sets, and reps every session with no built-in progression state.
2. **Rule-Driven Variation Ladder & Cycle Engine**: Pre-populate today's exact sets from `program_states`, capture 2-RIR final sets and form flags, and automatically evaluate variation promotions, demotions, upper-body maintenance transitions, and the 8-week running cycle.

## Decision

Adopt **Option 2** as specified in [program-spec.md](../product/program-spec.md).

## Consequences

- Opening `/today` requires zero typing for standard sets—just single-thumb taps plus automatic rest/hold timers.
- Progression logic lives in pure, deterministic TypeScript functions (`src/domain/`) covered by unit tests before touching UI or database code.
