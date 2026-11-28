#!/usr/bin/env node
/* global __dirname */
// The app's version lives in app.json: `expo.version` is the number the
// stores and the phones see (iOS and Android only take digits and dots), and
// `expo.extra.releaseStage` is the label shown next to it ("beta"). The app
// shows both as "v0.1.0-beta". package.json carries the same pair as semver.
// constants/changelog.json is what Configuraciones > Novedades shows: its
// first release is the current version and says what changed.
//
// PRs never touch the version (two PRs that bump it always collide). Each PR
// adds its own note, changelog.d/<branch>.json, and the "Versión al mezclar"
// Action (.github/workflows/version-release.yml) runs `release` once it is
// merged: one bump, one Novedades entry, and the notes are deleted.
//
//   npm run changelog:new [-- minor|major]   creates changelog.d/<branch>.json
//   npm run version:check [-- <base ref>]
//     Fails unless app.json, package.json and the changelog agree, and the notes
//     are valid. Given a base ref (the PR's base), also fails if the PR adds no
//     note or changes the version itself.
//   npm run version:release                  what the Action does after a merge
//     (also fine on a LOCAL merge for Expo Go, so the phone shows the next number;
//     never push that).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appJsonPath = path.join(root, 'app.json');
const pkgPath = path.join(root, 'package.json');
const lockPath = path.join(root, 'package-lock.json');
const changelogPath = path.join(root, 'constants', 'changelog.json');
const notesDir = path.join(root, 'changelog.d');
const NOTES_PREFIX = 'changelog.d/';
const KINDS = ['patch', 'minor', 'major'];

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const parse = version => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '');
  if (!match) throw new Error(`"${version}" no es una versión X.Y.Z válida para iOS y Android.`);
  return match.slice(1).map(Number);
};
const semver = (version, stage) => (stage ? `${version}-${stage}` : version);
const current = (appJson = readJson(appJsonPath)) => ({
  version: appJson.expo.version,
  stage: appJson.expo.extra?.releaseStage ?? '',
});
// Novedades dates are Chile's, not the runner's UTC.
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

/** Every note in changelog.d/, oldest name first; each one checked. */
function readNotes() {
  if (!fs.existsSync(notesDir)) return [];
  return fs
    .readdirSync(notesDir)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => {
      const file = path.join(notesDir, name);
      let note;
      try {
        note = readJson(file);
      } catch (error) {
        throw new Error(`${NOTES_PREFIX}${name} no es JSON válido: ${error.message}`);
      }
      const bump = note.bump ?? 'patch';
      if (!KINDS.includes(bump)) throw new Error(`${NOTES_PREFIX}${name}: "bump" es patch, minor o major (no "${bump}").`);
      const clean = list => (Array.isArray(list) ? list.map(item => String(item).trim()).filter(Boolean) : []);
      const items = clean(note.items);
      if (!items.length) throw new Error(`${NOTES_PREFIX}${name} no dice qué cambió: escribe al menos una frase en "items".`);
      return { file, name, bump, title: String(note.title ?? '').trim(), items, highlights: clean(note.highlights) };
    });
}

/** Writes the next version to app.json, package.json and its lock. */
function applyBump(kind) {
  const appJson = readJson(appJsonPath);
  const { version, stage } = current(appJson);
  let [major, minor, patch] = parse(version);
  if (kind === 'major') [major, minor, patch] = [major + 1, 0, 0];
  else if (kind === 'minor') [minor, patch] = [minor + 1, 0];
  else if (kind === 'patch') patch += 1;
  else throw new Error(`Usa patch, minor o major (no "${kind}").`);
  const next = `${major}.${minor}.${patch}`;
  // 1.0.0 is the stable version: it no longer carries the beta label.
  const nextStage = major >= 1 ? '' : stage;

  appJson.expo.version = next;
  if (nextStage) appJson.expo.extra = { ...appJson.expo.extra, releaseStage: nextStage };
  else if (appJson.expo.extra) delete appJson.expo.extra.releaseStage;
  writeJson(appJsonPath, appJson);

  const full = semver(next, nextStage);
  const pkg = readJson(pkgPath);
  pkg.version = full;
  writeJson(pkgPath, pkg);
  if (fs.existsSync(lockPath)) {
    const lock = readJson(lockPath);
    lock.version = full;
    if (lock.packages?.['']) lock.packages[''].version = full;
    writeJson(lockPath, lock);
  }
  return { from: semver(version, stage), full };
}

/** After a merge: one bump for all the notes waiting, one Novedades entry. */
function release() {
  const notes = readNotes();
  if (!notes.length) {
    console.log('No hay notas en changelog.d/: la versión no cambia.');
    return;
  }
  // Two PRs merged at once make one version; the biggest bump wins.
  const kind = notes.reduce((best, note) => (KINDS.indexOf(note.bump) > KINDS.indexOf(best) ? note.bump : best), 'patch');
  const { from, full } = applyBump(kind);
  const entry = {
    version: full,
    date: today(),
    title: notes.map(note => note.title).filter(Boolean).join(' · '),
    items: notes.flatMap(note => note.items),
  };
  const highlights = notes.flatMap(note => note.highlights);
  if (highlights.length) entry.highlights = highlights.slice(0, 3);
  const changelog = readJson(changelogPath);
  changelog.releases.unshift(entry);
  writeJson(changelogPath, changelog);
  notes.forEach(note => fs.unlinkSync(note.file));
  console.log(`v${from} -> v${full} (${notes.map(note => note.name).join(', ')})`);
}

/** The branch name made into a file name: claude/project-thread-x -> project-thread-x. */
function noteName() {
  let branch = '';
  try {
    branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  } catch {
    // Not a git checkout: fall back to a date.
  }
  const slug = (branch && branch !== 'HEAD' ? branch.split('/').pop() : `cambio-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || `cambio-${Date.now()}`}.json`;
}

function newNote(kind = 'patch') {
  if (!KINDS.includes(kind)) throw new Error(`Usa patch, minor o major (no "${kind}").`);
  const file = path.join(notesDir, noteName());
  if (fs.existsSync(file)) {
    console.log(`Ya existe ${path.relative(root, file)}: escribe ahí qué cambió.`);
    return;
  }
  fs.mkdirSync(notesDir, { recursive: true });
  writeJson(file, { bump: kind, title: '', items: [''], highlights: [''] });
  console.log(`Creada ${path.relative(root, file)}: escribe qué cambió (items y highlights). La versión sube sola al mezclar.`);
}

function check(baseRef) {
  const { version, stage } = current();
  parse(version);
  const full = semver(version, stage);
  const pkgVersion = readJson(pkgPath).version;
  if (pkgVersion !== full) {
    throw new Error(`package.json dice ${pkgVersion} y app.json dice ${full}.`);
  }
  const [latest] = readJson(changelogPath).releases;
  if (latest?.version !== full) {
    throw new Error(`El changelog parte en ${latest?.version ?? 'nada'}, no en ${full}.`);
  }
  const notes = readNotes();
  if (!baseRef) {
    console.log(`v${full}${notes.length ? ` + ${notes.length} nota(s) en changelog.d/` : ''}`);
    return;
  }

  // Compare against where the PR started (merging the base in moves it).
  const start = git('merge-base', baseRef, 'HEAD');
  const show = file => JSON.parse(git('show', `${start}:${file}`));
  const base = current(show('app.json'));
  if (semver(base.version, base.stage) !== full || show('package.json').version !== pkgVersion) {
    throw new Error(
      `Este PR cambia la versión (v${semver(base.version, base.stage)} -> v${full}). Ya no se sube en el PR: ` +
        'devuelve app.json, package.json y package-lock.json a la versión de la base. Sube sola al mezclar.',
    );
  }
  const before = show('constants/changelog.json').releases.map(item => item.version).join(',');
  const after = readJson(changelogPath).releases.map(item => item.version).join(',');
  if (before !== after) {
    throw new Error(
      'Este PR agrega o saca versiones en constants/changelog.json. Lo que cambió va en changelog.d/<rama>.json ' +
        '(npm run changelog:new); la entrada de Novedades se arma al mezclar.',
    );
  }
  const touched = git('diff', '--name-only', '--diff-filter=AM', `${start}...HEAD`, '--', NOTES_PREFIX)
    .split('\n')
    .filter(file => file.endsWith('.json'));
  if (!touched.length) {
    throw new Error('Este PR no dice qué cambió. Crea su nota con npm run changelog:new y escribe ahí las novedades.');
  }
  const kinds = notes.filter(note => touched.includes(`${NOTES_PREFIX}${note.name}`)).map(note => note.bump);
  console.log(`v${full}: al mezclar sube ${kinds.includes('major') ? 'major' : kinds.includes('minor') ? 'minor' : 'patch'} (${touched.join(', ')})`);
}

try {
  const [command, arg] = process.argv.slice(2);
  if (command === 'check') check(arg);
  else if (command === 'release') release();
  else if (command === 'new') newNote(arg);
  else throw new Error('Uso: node scripts/version.js new [patch|minor|major] | check [base] | release');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
