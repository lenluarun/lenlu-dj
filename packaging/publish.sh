#!/usr/bin/env bash
# Run in the directory containing the three verified desktop installers.
set -euo pipefail
tag="v${VERSION:?Missing desktop version}"
assets=("Lenlu-DJ-$VERSION-Windows-x64.exe" "Lenlu-DJ-$VERSION-macOS-universal.pkg" "Lenlu-DJ-$VERSION-Linux-x64.run")
sha256sum "${assets[@]}" > SHA256SUMS.txt

# Include drafts so a retry can finish a previously interrupted upload.
state=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" \
  --jq ".[] | select(.tag_name == \"$tag\") | if .draft then \"draft\" else \"published\" end")
if [[ "$state" == published ]]; then
  echo "$tag is already published. Keeping the existing installers." | tee -a "$GITHUB_STEP_SUMMARY"
  exit 0
fi

# Never attach binaries from a different commit to an existing tag.
refs=$(git ls-remote origin "refs/tags/$tag" "refs/tags/$tag^{}")
if [[ -n "$refs" ]]; then
  commit=$(awk 'END { print $1 }' <<< "$refs")
  if [[ "$commit" != "$GITHUB_SHA" ]]; then
    echo "::error::$tag already points to a different commit. Increment the desktop version."
    exit 1
  fi
else
  gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" -f ref="refs/tags/$tag" -f sha="$GITHUB_SHA" --silent
fi

if [[ -z "$state" ]]; then
  gh release create "$tag" --repo "$GITHUB_REPOSITORY" --verify-tag --draft \
    --title "Lenlu DJ $tag" --notes "Rust desktop installers for Windows x64, macOS (Intel and Apple silicon), and Linux x64. Windows and macOS packages are unsigned. On Linux run sudo sh ./Lenlu-DJ-$VERSION-Linux-x64.run. The desktop runtime, Rust engine, online search helper and Inter font are bundled. The experimental C++ workstation is separate."
fi
gh release upload "$tag" "${assets[@]}" SHA256SUMS.txt --repo "$GITHUB_REPOSITORY" --clobber
gh release edit "$tag" --repo "$GITHUB_REPOSITORY" --draft=false --latest
echo "[Lenlu DJ $tag](https://github.com/$GITHUB_REPOSITORY/releases/tag/$tag)" >> "$GITHUB_STEP_SUMMARY"
