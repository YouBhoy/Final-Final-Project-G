#!/usr/bin/env node
"use strict";

// Gradle wrapper for @expo CLI (export:embed).
// Forces the React Native entry file to an absolute path so Expo resolves it
// against apps/mobile instead of the monorepo root.
const path = require("node:path");
const fs = require("node:fs");

// Run from the mobile app directory so module resolution matches the app.
process.chdir(path.resolve(__dirname, ".."));

const ENTRY_FLAG = "--entry-file";
const flagIndex = process.argv.indexOf(ENTRY_FLAG);
const absoluteEntry = path.resolve(__dirname, "..", "index.ts");

if (flagIndex !== -1 && flagIndex + 1 < process.argv.length) {
  const currentValue = process.argv[flagIndex + 1];
  const alreadyAbsoluteAndExists =
    path.isAbsolute(currentValue) && fs.existsSync(currentValue);
  if (!alreadyAbsoluteAndExists) {
    process.argv[flagIndex + 1] = absoluteEntry;
  }
}

// Locate @expo/cli the same way the Gradle cliFile expression does, then run it
// with the modified process.argv so export:embed uses the absolute entry path.
const cliEntry = require.resolve("@expo/cli", {
  paths: [require.resolve("expo/package.json")],
});
require(cliEntry);
