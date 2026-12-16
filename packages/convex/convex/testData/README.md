# Convex Test Data Modules

This directory owns internal test-data seed and cleanup definitions grouped by fixture domain.

## Ownership

- `seeds.ts`: Focused single-feature E2E seed helpers (tour/survey/carousel/outbound/articles/visitor/segment/settings).
- `cleanup.ts`: E2E-prefixed cleanup flows plus aggregate seed/cleanup helpers.
- `demoWorkspace.ts`: Full workspace demo seeding for screenshot and high-fidelity fixture flows.
- `appleDemo.ts` (+ `appleDemoCatalog.ts`, `appleDemoContacts.ts`, `appleDemoEngagement.ts`): seed of the product demo workspace "Apple Support" (#417), run by `scripts/demo-workspace-seed.sh`. Writes only into the workspace passed with the owner e-mail. Not tied to `ALLOW_TEST_DATA`.
- `landing.ts`: Landing-page-specific demo cleanup and seeding flows.

## Compatibility

`../testData.ts` remains the compatibility entrypoint for `api.testData.*` while this folder owns module-local fixture definitions.
