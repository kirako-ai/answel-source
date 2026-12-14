# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - Unreleased

First public release, prepared for npm (not published yet).

### Changed

- Single self-contained package: `@answel/sdk-core` and `@answel/types` are bundled, built with `tsup` (CommonJS, ES module and types).
- `react-native` and `source` fields removed from `package.json`: apps use the built files, not the TypeScript sources.
- Native modules (`@react-native-async-storage/async-storage`, `react-native-svg`, `react-native-safe-area-context`) are now peer dependencies, so the app keeps a single copy of each.
- Minimum versions: React 18.2, React Native 0.73.

### Added

- Installation guide (`docs/installation.md`) and publishing notes (`docs/publishing.md`).
