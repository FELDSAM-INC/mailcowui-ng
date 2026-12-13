#!/usr/bin/env bash
# Prints the version a CI build of the interface shows (VITE_MODERN_UI_VERSION, "Modern UI
# version" under System & Containers).
#
# A release commit carries its version in package.json. A release tag promotes the image that CI
# built for that commit on main (release.yml), so the version cannot come from the tag: the tag
# does not exist yet when the image is built. CI therefore shows `v<version>` for a build of main
# whose package.json holds a release version, as long as the tag `v<version>` does not exist yet
# or points at this very commit. Every other build shows its revision: pull requests, other
# branches, the development version 0.0.0, and the commits on main after a release, whose
# package.json still names the released version.
set -euo pipefail

root="${GITHUB_WORKSPACE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
ref="${GITHUB_REF:?GITHUB_REF is not set}"
sha="${GITHUB_SHA:?GITHUB_SHA is not set}"
version="$(jq -er .version "$root/package.json")"
release='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-preview\.[1-9][0-9]*)?$'

label="$sha"
if [[ "$ref" == refs/heads/main && "$version" != 0.0.0 && "$version" =~ $release ]]; then
  # A lightweight tag lists its commit. An annotated tag lists its own object and, as `^{}`, the
  # commit; that line sorts last. A lookup that fails ends the script: it never labels a build.
  tags="$(git -C "$root" ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")"
  tagged="$(printf '%s\n' "$tags" | LC_ALL=C sort -k2 | tail -n1 | cut -f1)"
  if [[ -z "$tagged" || "$tagged" == "$sha" ]]; then
    label="v$version"
  fi
fi
printf '%s\n' "$label"
