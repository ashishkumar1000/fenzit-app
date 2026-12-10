module.exports = {
  // Named directly (RN's own `react-native/jest-preset` is just a shim that
  // re-exports this package — the dependency is the real requirement).
  preset: "@react-native/jest-preset",
  setupFiles: ["./jest.setup.js"],
  // Coverage (see `test:cov`). Kept out of the release workflows on purpose:
  // instrumenting 387 suites roughly doubles their runtime, and the reports
  // only need to follow main.
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "!src/**/*.d.ts",
    "!src/**/*.test.{ts,tsx}",
    "!src/**/*.spec.{ts,tsx}",
    "!src/assets/**",
    "!src/types/**",
  ],
  coverageDirectory: "coverage",
  coverageReporters: ["text-summary", "lcov", "json-summary"],
  // Watchman can't be relied on in sandboxed environments (its state dir sits
  // outside the repo and mkdirs fail) — use jest's own crawler instead.
  watchman: false,
  // GitHub's macOS runners are 3-core and run ~2.5x slower than a dev machine
  // for this suite (245s vs 96s), which pushed the double-render test in
  // LeaveBalancesCard past Jest's 5s default (run 46900160544). Keep local
  // runs strict and give CI headroom rather than encoding a slow render into
  // every test. `test:cov` passes --testTimeout=15000 itself: instrumentation
  // is roughly 2x slower, so its runs need the same headroom locally.
  testTimeout: process.env.CI ? 15000 : 5000,
  // Some deps (notably @react-navigation, react-native-reanimated) publish
  // only ESM builds under lib/module — jest must transform them, not skip
  // node_modules wholesale. react-native-image-picker publishes raw TS at
  // "main" (src/index.ts), so it needs the same treatment.
  // react-native-signature-canvas ships raw ESM (JSX) at "main".
  // @lodev09/react-native-true-sheet publishes ESM under lib/module — the
  // `/mock` subpath that jest.setup.js routes the main entry to resolves
  // inside that ESM build, so it needs a transform too.
  // react-native-url-polyfill (Story 3.3, Hermes URL polyfill for supabase-js)
  // publishes raw ESM at "main".
  // react-native-image-viewing (Story 9-1) publishes ESM under dist/.
  // react-native-nitro-geolocation (Story 7-10) publishes raw ESM at the
  // `/compat` subpath that features/technicianApp/geolocation.ts imports.
  // lucide-react-native (2026-09-26): 1.48.0 resolves its "react-native"
  // export condition to a raw-ESM .mjs build — jest must transform it, or
  // every suite that imports an icon crashes at parse. transformIgnorePatterns
  // alone is NOT enough: the RN preset's transform table covers only
  // .js/.ts/.tsx, so .mjs files match NO transformer and load raw. This extra
  // entry routes them through babel-jest.
  transform: {
    "^.+\\.mjs$": "babel-jest",
  },
  transformIgnorePatterns: [
    "node_modules/(?!(react-native|@react-native|@react-navigation|react-native-safe-area-context|react-native-reanimated|react-native-worklets|@react-native-community/datetimepicker|react-native-image-picker|react-native-signature-canvas|react-native-webview|@lodev09|react-native-url-polyfill|react-native-image-viewing|react-native-nitro-geolocation|lucide-react-native|react-native-ui-datepicker)/)",
  ],
};
