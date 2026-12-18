#!/usr/bin/env node
// Coverage ratchet.
//
// coverage-baseline.json is the high-water mark for the totals the suite
// reports. A run below it fails; a run above it raises it, so the benchmark
// only ever moves up and nobody edits the number by hand.
//
// Totals come from coverage/coverage-summary.json (Jest) or, when that is
// absent, the line counts in coverage/lcov.info (Bun emits lcov only).
//
//   node scripts/coverage-ratchet.mjs           # check; exits 1 on a drop
//   node scripts/coverage-ratchet.mjs --update  # raise the baseline
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASELINE = "coverage-baseline.json";
const SUMMARY = "coverage/coverage-summary.json";
const LCOV = "coverage/lcov.info";
const METRICS = ["lines", "statements", "branches", "functions"];

const round = (value) => Math.round(value * 100) / 100;

function readSummary() {
  const { total } = JSON.parse(readFileSync(SUMMARY, "utf8"));
  const totals = {};
  for (const metric of METRICS) {
    if (total[metric]) totals[metric] = round(total[metric].pct);
  }
  return totals;
}

function readLcov() {
  let found = 0;
  let hit = 0;
  for (const line of readFileSync(LCOV, "utf8").split("\n")) {
    if (line.startsWith("LF:")) found += Number(line.slice(3));
    else if (line.startsWith("LH:")) hit += Number(line.slice(3));
  }
  if (!found) throw new Error(`${LCOV} has no line counts`);
  return { lines: round((hit / found) * 100) };
}

function ordered(totals) {
  const known = METRICS.filter((metric) => metric in totals);
  const extra = Object.keys(totals)
    .filter((metric) => !known.includes(metric))
    .sort();
  return [...known, ...extra].map((metric) => [metric, totals[metric]]);
}

function main() {
  // A missing report is a setup problem, not a coverage drop: say so instead of
  // throwing ENOENT out of readFileSync.
  if (!existsSync(SUMMARY) && !existsSync(LCOV)) {
    console.error(
      "No coverage report found. Run the suite with coverage first: bun run test:cov"
    );
    process.exitCode = 1;
    return;
  }

  const current = existsSync(SUMMARY) ? readSummary() : readLcov();
  const baseline = existsSync(BASELINE)
    ? JSON.parse(readFileSync(BASELINE, "utf8"))
    : null;
  const update = process.argv.includes("--update");
  const metrics = Object.keys(current);

  const rows = metrics.map((metric) => {
    const was = baseline?.[metric];
    const now = current[metric];
    const change =
      was === undefined
        ? "new"
        : now > was
          ? `+${round(now - was)}`
          : now < was
            ? `${round(now - was)}`
            : "=";
    return `| ${metric} | ${was === undefined ? "—" : `${was}%`} | ${now}% | ${change} |`;
  });

  const print = (label) =>
    console.log(
      [
        label,
        "",
        "| Metric | Baseline | Now | Change |",
        "| --- | --- | --- | --- |",
        ...rows,
      ].join("\n")
    );

  if (!baseline) {
    print("No coverage baseline yet.");
    if (!update) {
      console.log(
        "\nNothing to compare against. Re-run with --update to record it."
      );
      return;
    }
  } else {
    const dropped = metrics.filter(
      (metric) =>
        baseline[metric] !== undefined && current[metric] < baseline[metric]
    );
    if (dropped.length > 0) {
      print("Coverage dropped below the committed baseline.");
      console.error(
        `\n${dropped.join(", ")} fell. Cover the new code — do not lower ${BASELINE} to make a run pass. ` +
          "If the drop is deliberate (covered code was deleted), lower it in the same change and say why. " +
          "If you did not just run the suite, the report may be stale: regenerate it with bun run test:cov."
      );
      process.exitCode = 1;
      return;
    }

    const raised = metrics.filter(
      (metric) =>
        baseline[metric] === undefined || current[metric] > baseline[metric]
    );
    print("Coverage ratchet.");
    if (!update) {
      if (raised.length > 0) {
        console.log(
          `\nImproved (${raised.join(", ")}). On main this raises the baseline; --update records it here.`
        );
      } else {
        console.log("\nBaseline already at the high-water mark.");
      }
      return;
    }
    if (raised.length === 0) {
      console.log("\nBaseline already at the high-water mark.");
      return;
    }
  }

  const next = { ...(baseline ?? {}), ...current };
  writeFileSync(
    BASELINE,
    `${JSON.stringify(Object.fromEntries(ordered(next)), null, 2)}\n`
  );
  console.log(
    `\n${BASELINE} raised to ${metrics.map((metric) => `${metric} ${current[metric]}%`).join(", ")}.`
  );
}

main();
