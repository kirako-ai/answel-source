# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - Unreleased

First public release, prepared for npm (not published yet).

### Changed

- Single self-contained package: `@answel/sdk-core` and `@answel/types` are bundled, built with `tsup` (CommonJS, ES module and types).
- `react-native` and `source` fields removed from `package.json`: apps use the built files, not the TypeScript sources.
- Native modules (`@react-native-async-storage/async-storage`, `react-native-svg`, `react-native-safe-area-context`) are now peer dependencies, so the app keeps a single copy of each.
- Minimum versions: React 18.2, React Native 0.73.

- Screens follow the answel widget grammar (#519): answel neutrals in light and dark, system font with monospace caps labels and badges, radii 6 / 8 / 10 / 12 / 16 px, pill buttons, 1 px borders instead of shadows, stroke icons instead of emoji and text glyphs, flat launcher, chat bubbles with a 4 px corner on the author's side, header with the client logo and reply time.
- `AnswelTheme` keeps its fields and adds `accentColor`, `borderStrongColor`, `statusOpenColor`, `statusPendingColor` and `statusErrorColor`. `primaryColor` is now the colour actually drawn: the workspace colour, or the text colour when it is too close to the background (contrast under 1.6). `textOnPrimary` is white or `#0a0a0a`, whichever contrasts more, and `accentColor` is the workspace colour adjusted to 4.5:1 on the background.

### Added

- Installation guide (`docs/installation.md`) and publishing notes (`docs/publishing.md`).
