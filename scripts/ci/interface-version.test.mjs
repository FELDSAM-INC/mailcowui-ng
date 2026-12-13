// scripts/ci/interface-version.sh in real Git checkouts whose origin is a local repository: which
// builds show a release version and which show their revision.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./interface-version.sh', import.meta.url))
const roots = []
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })))

const git = (cwd, ...args) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.org',
      '-c',
      'init.defaultBranch=main',
      ...args,
    ],
    { cwd, encoding: 'utf8' },
  ).trim()

/** An origin whose main holds the given package.json version, and a checkout of it. */
function fixture(version) {
  const root = mkdtempSync(join(tmpdir(), 'interface-version-'))
  roots.push(root)
  const origin = join(root, 'origin')
  const checkout = join(root, 'checkout')
  mkdirSync(origin)
  git(origin, 'init', '--quiet')
  const commit = (message) => {
    writeFileSync(join(origin, 'package.json'), JSON.stringify({ version, message }))
    git(origin, 'add', 'package.json')
    git(origin, 'commit', '--quiet', '-m', message)
    return git(origin, 'rev-parse', 'HEAD')
  }
  const first = commit('Release')
  return {
    origin,
    first,
    commit,
    tag: (name, revision, annotated = false) =>
      git(origin, 'tag', ...(annotated ? ['-a', '-m', name] : []), name, revision),
    /** The label of a build of the origin's current main for the given ref. */
    label(ref = 'refs/heads/main', prepare = () => undefined) {
      rmSync(checkout, { recursive: true, force: true })
      git(root, 'clone', '--quiet', origin, checkout)
      const sha = git(checkout, 'rev-parse', 'HEAD')
      prepare(checkout)
      const result = spawnSync('bash', [SCRIPT], {
        cwd: root,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          HOME: root,
          GITHUB_WORKSPACE: checkout,
          GITHUB_REF: ref,
          GITHUB_SHA: sha,
        },
      })
      return { ...result, sha, label: result.stdout.trim() }
    },
  }
}

test('the release commit on main shows its version before the tag exists', () => {
  assert.equal(fixture('1.2.3').label().label, 'v1.2.3')
  assert.equal(fixture('0.1.0-preview.8').label().label, 'v0.1.0-preview.8')
})

test('the tagged commit keeps its version, for lightweight and annotated tags', () => {
  for (const annotated of [false, true]) {
    const f = fixture('1.2.3')
    f.tag('v1.2.3', f.first, annotated)
    assert.equal(f.label().label, 'v1.2.3')
  }
})

test('commits on main after the release show their revision', () => {
  for (const annotated of [false, true]) {
    const f = fixture('1.2.3')
    f.tag('v1.2.3', f.first, annotated)
    f.commit('Later work')
    const build = f.label()
    assert.equal(build.label, build.sha)
    assert.notEqual(build.sha, f.first)
  }
})

test('another release tag does not make a build a release', () => {
  const f = fixture('1.2.3')
  f.tag('v1.2.30', f.first)
  f.commit('Later work')
  assert.equal(f.label().label, 'v1.2.3')
})

test('development and non-release versions show their revision', () => {
  for (const version of ['0.0.0', '1.2.3-dev', '1.2', '1.2.3-rc.1', '01.2.3']) {
    const build = fixture(version).label()
    assert.equal(build.status, 0, build.stderr)
    assert.equal(build.label, build.sha, version)
  }
})

test('only builds of main show a release version', () => {
  const f = fixture('1.2.3')
  for (const ref of [
    'refs/pull/7/merge',
    'refs/heads/feature',
    'refs/tags/v1.2.3',
    'refs/heads/main-2',
  ]) {
    const build = f.label(ref)
    assert.equal(build.label, build.sha, ref)
  }
})

test('a failed tag lookup fails the build instead of labelling it', () => {
  const f = fixture('1.2.3')
  const broken = f.label('refs/heads/main', (checkout) =>
    git(checkout, 'remote', 'set-url', 'origin', join(f.origin, 'missing')),
  )
  assert.notEqual(broken.status, 0)
  assert.equal(broken.label, '')
})
