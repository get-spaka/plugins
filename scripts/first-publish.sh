#!/usr/bin/env bash
# The first publish of new plugins, by Matt, once per plugin (Q659).
#
# npm takes a trusted publisher only for a package that exists. So, for each
# plugin named, this publishes an empty version 0.0.0 from your npm account,
# then makes this repository's publish.yml, in its npm environment, the
# package's trusted publisher.
# After that, the CI publishes every real version with provenance, and no
# token is kept anywhere.
#
#   npm login                                   # your account, with its 2FA
#   ./scripts/first-publish.sh hello email
#
# npm asks for your second factor once; it holds for five minutes.
set -euo pipefail

if [ $# -eq 0 ]; then
  echo "Name the plugins: ./scripts/first-publish.sh hello email" >&2
  exit 1
fi
npm whoami >/dev/null 2>&1 || { echo "Sign in to npm first: npm login" >&2; exit 1; }

for name in "$@"; do
  package="@get-spaka/$name"
  if npm view "$package" version >/dev/null 2>&1; then
    echo "$package is already on npm."
  else
    placeholder="$(mktemp -d)"
    cat >"$placeholder/package.json" <<JSON
{
  "name": "$package",
  "version": "0.0.0",
  "description": "Reserved for Spaka's plugin $package: its versions are published from github.com/get-spaka/plugins.",
  "license": "MIT",
  "repository": { "type": "git", "url": "git+https://github.com/get-spaka/plugins.git", "directory": "plugins/$name" }
}
JSON
    printf '# %s\n\nReserved: the versions of this plugin of [Spaka](https://spaka.app) are published from [get-spaka/plugins](https://github.com/get-spaka/plugins), with provenance.\n' "$package" >"$placeholder/README.md"
    (cd "$placeholder" && npm publish --access public)
    rm -rf "$placeholder"
  fi
  if npm trust list "$package" 2>/dev/null | grep -q "get-spaka/plugins"; then
    echo "$package already trusts get-spaka/plugins."
  else
    npm trust github "$package" --repository get-spaka/plugins --file publish.yml --environment npm --allow-publish --yes
    sleep 2
  fi
done
echo "Done: the CI publishes the next version of each from main."
