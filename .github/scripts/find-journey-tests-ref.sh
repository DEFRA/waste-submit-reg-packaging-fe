#!/bin/bash
# Finds the waste-submit-journey-tests commit a pull request's journey tests run from, for both journey-test jobs in
# check-pull-request.yml. A frontend change and its journey-test changes run together before either merges: when
# waste-submit-journey-tests has a branch with this PR's branch name (BRANCH), the tests and the action come from it,
# otherwise from main. The commit is pinned here, so the tests and the action match if the branch moves during the run.
#
# Writes ref and sha to GITHUB_OUTPUT.
set -euo pipefail

REPO=https://github.com/DEFRA/waste-submit-journey-tests.git

# Dependabot names its branches after the dependency and version (dependabot/npm_and_yarn/undici-8.14.0), so the same
# update in both repos gives the same name. A Dependabot pull request here runs the tests from main, never from an
# unmerged Dependabot branch there.
if [[ "$BRANCH" == dependabot/* ]]; then
  status=2
else
  set +e
  found=$(git ls-remote --exit-code --heads "$REPO" "refs/heads/$BRANCH")
  status=$?
  set -e
fi
case "$status" in
  0) ref="$BRANCH" ;;
  2) ref=main ;;
  *) echo "::error::Couldn't list the branches of waste-submit-journey-tests (git ls-remote exit $status)"; exit 1 ;;
esac
if [[ "$ref" == main ]]; then
  found=$(git ls-remote --exit-code --heads "$REPO" refs/heads/main)
fi
sha=$(echo "$found" | cut -f1)
echo "ref=$ref" >> "$GITHUB_OUTPUT"
echo "sha=$sha" >> "$GITHUB_OUTPUT"
echo "::notice::Journey tests from waste-submit-journey-tests $ref at ${sha:0:7}"
