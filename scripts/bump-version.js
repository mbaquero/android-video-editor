#!/usr/bin/env node
// Bumps the app version and the Android build number (versionCode) in app.json,
// and keeps the "version" in package.json in sync.
//
// Usage: node scripts/bump-version.js [patch|minor|major|build]
//   patch (default)  1.1.0 -> 1.1.1, versionCode +1
//   minor            1.1.0 -> 1.2.0, versionCode +1
//   major            1.1.0 -> 2.0.0, versionCode +1
//   build            version unchanged, versionCode +1
//
// The files are edited in place with targeted replacements so their formatting is preserved.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const APP_JSON = path.join(ROOT, 'app.json');
const PACKAGE_JSON = path.join(ROOT, 'package.json');

const level = process.argv[2] ?? 'patch';
if (!['patch', 'minor', 'major', 'build'].includes(level)) {
  console.error(`Unknown bump level "${level}". Use patch, minor, major or build.`);
  process.exit(1);
}

function bumpVersion(version, kind) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Version "${version}" is not in MAJOR.MINOR.PATCH form.`);
  let [major, minor, patch] = match.slice(1).map(Number);
  if (kind === 'major') [major, minor, patch] = [major + 1, 0, 0];
  else if (kind === 'minor') [minor, patch] = [minor + 1, 0];
  else if (kind === 'patch') patch += 1;
  return `${major}.${minor}.${patch}`;
}

function replaceOnce(text, regex, replacement, what) {
  if (!regex.test(text)) throw new Error(`Could not find ${what}.`);
  return text.replace(regex, replacement);
}

const appText = fs.readFileSync(APP_JSON, 'utf8');
const { expo } = JSON.parse(appText);
const oldVersion = expo.version;
const oldVersionCode = expo.android?.versionCode;
if (typeof oldVersion !== 'string') throw new Error('expo.version is missing in app.json.');
if (!Number.isInteger(oldVersionCode)) throw new Error('expo.android.versionCode is missing in app.json.');

const newVersion = bumpVersion(oldVersion, level);
const newVersionCode = oldVersionCode + 1;

let newAppText = replaceOnce(
  appText,
  /("version"\s*:\s*)"[^"]*"/,
  `$1"${newVersion}"`,
  'expo.version in app.json',
);
newAppText = replaceOnce(
  newAppText,
  /("versionCode"\s*:\s*)\d+/,
  `$1${newVersionCode}`,
  'expo.android.versionCode in app.json',
);

const pkgText = fs.readFileSync(PACKAGE_JSON, 'utf8');
const newPkgText = replaceOnce(
  pkgText,
  /("version"\s*:\s*)"[^"]*"/,
  `$1"${newVersion}"`,
  'version in package.json',
);

// Sanity check: both files must still be valid JSON with the new values.
const check = JSON.parse(newAppText).expo;
if (check.version !== newVersion || check.android.versionCode !== newVersionCode) {
  throw new Error('app.json was not updated as expected; nothing written.');
}
JSON.parse(newPkgText);

fs.writeFileSync(APP_JSON, newAppText);
fs.writeFileSync(PACKAGE_JSON, newPkgText);

console.log(`version:     ${oldVersion} -> ${newVersion}`);
console.log(`versionCode: ${oldVersionCode} -> ${newVersionCode}`);
