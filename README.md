# Fenzit

<!-- ?branch=release pins the badge to the branch the pipelines actually run
     on (both workflows trigger only on push to release + manual dispatch).
     Without it, GitHub falls back to the latest run on ANY branch — an ad-hoc
     dispatch from main would flip the badge on the repo landing page. -->

[![iOS release build](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/ios-release.yml/badge.svg?branch=release)](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/ios-release.yml)
[![Android release build](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/android-release.yml/badge.svg?branch=release)](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/android-release.yml)
[![Coverage](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/coverage.yml/badge.svg?branch=main)](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/coverage.yml)

[![codecov](https://codecov.io/gh/ashishkumar1000/fenzit-app/branch/main/graph/badge.svg)](https://app.codecov.io/gh/ashishkumar1000/fenzit-app)

This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

> **Note**: Make sure you have completed the [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide before proceeding.

## Step 1: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of your React Native project:

```sh
# Using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Build and run your app

With Metro running, open a new terminal window/pane from the root of your React Native project, and use one of the following commands to build and run your Android or iOS app:

### Android

```sh
# Using npm
npm run android

# OR using Yarn
yarn android
```

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or after updating native deps).

The first time you create a new project, run the Ruby bundler to install CocoaPods itself:

```sh
bundle install
```

Then, and every time you update your native dependencies, run:

```sh
bundle exec pod install
```

For more information, please visit [CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

```sh
# Using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up correctly, you should see your new app running in the Android Emulator, iOS Simulator, or your connected device.

This is one way to run your app — you can also build it directly from Android Studio or Xcode.

## Step 3: Modify your app

Now that you have successfully run the app, let's make changes!

Open `App.tsx` in your text editor of choice and make some changes. When you save, your app will automatically update and reflect these changes — this is powered by [Fast Refresh](https://reactnative.dev/docs/fast-refresh).

When you want to forcefully reload, for example to reset the state of your app, you can perform a full reload:

- **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Dev Menu**, accessed via <kbd>Ctrl</kbd> + <kbd>M</kbd> (Windows/Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (macOS).
- **iOS**: Press <kbd>R</kbd> in iOS Simulator.

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [docs](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you're having issues getting the above steps to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.

## Testing and coverage

| Command            | What it does                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `bun run test`     | Jest suite                                                                               |
| `bun run test:cov` | Jest suite + coverage, writes `coverage/lcov.info` and `coverage/lcov-report/index.html` |

To measure one file, append it: `bun run test:cov -- src/hooks/useJobs.test.ts`.

Coverage runs on every push to `main` in the [coverage workflow](https://github.com/ashishkumar1000/fenzit-app/actions/workflows/coverage.yml). Each run shows the totals on its own page and attaches the full HTML report as the **coverage-html** artifact; `gh run download <run-id> -n coverage-html` pulls it. The full report is also published at **https://ashishkumar1000.github.io/fenzit-app/**. The [Codecov dashboard](https://app.codecov.io/gh/ashishkumar1000/fenzit-app) tracks the trend once `CODECOV_TOKEN` is added as a repository secret (Codecov requires a token even for public repos).

The percentage counts `src/` only — specs, assets and type declarations are excluded. The Jest threshold is a fixed floor at the first measured run (**lines 90.2 / statements 88.3 / branches 83.4 / functions 84.2**), so a local run cannot regress past it. The ratchet itself lives in the repo: `coverage-baseline.json` holds the highest totals measured so far, `bun run coverage:check` fails with the delta when a run comes in below them, and the coverage workflow raises the file with a bot commit whenever a run improves — so the benchmark only ever moves up. Some suites read the skills catalog from `../backend/fenzit-be`, so keep that repo next to this one when running tests locally (CI checks it out at the commit pinned in `.fenzit-be-ref`).
