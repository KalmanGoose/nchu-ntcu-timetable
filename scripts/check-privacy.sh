#!/usr/bin/env bash
# Generic privacy guard: blocks pushing personal IDs, transcripts, grades, or local denylist matches.
# Put personal literal strings (never committed) in .git/info/privacy-denylist (one pattern per line).
set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

FAILED=0

# 1. Block accidental image/screenshot/backup commits
if git ls-files | grep -E '\.(png|jpg|jpeg|pdf)$|^timetable-.*\.json$|^backup.*\.json$' >/dev/null 2>&1; then
  echo "[privacy] Blocked: tracked image, PDF, or personal backup file detected."
  git ls-files | grep -E '\.(png|jpg|jpeg|pdf)$|^timetable-.*\.json$|^backup.*\.json$'
  FAILED=1
fi

# 2. Generic sensitive-content scan across tracked files (excluding this script itself)
TRACKED=$(git ls-files | grep -v '^scripts/check-privacy\.sh$' || true)
if [ -n "$TRACKED" ]; then
  # 10-digit student ID pattern (e.g. 31xxxxxxxx or 41xxxxxxxx)
  if echo "$TRACKED" | xargs grep -nE '(^|[^0-9])[34]1[0-9]{8}([^0-9]|$)' 2>/dev/null; then
    echo "[privacy] Blocked: potential 10-digit student ID detected."
    FAILED=1
  fi
  # Personal transcript / grade wording
  if echo "$TRACKED" | xargs grep -nE '成績|已及格|不及格|歷年成績|操行|不採計|學號|姓名' 2>/dev/null; then
    echo "[privacy] Blocked: transcript or grade keyword detected."
    FAILED=1
  fi
fi

# 3. Optional untracked local denylist (.git/info/privacy-denylist)
DENYLIST="$REPO_ROOT/.git/info/privacy-denylist"
if [ -f "$DENYLIST" ]; then
  while IFS= read -r pat || [ -n "$pat" ]; do
    [ -z "$pat" ] && continue
    case "$pat" in \#*) continue ;; esac
    if [ -n "$TRACKED" ] && echo "$TRACKED" | xargs grep -nF -- "$pat" 2>/dev/null; then
      echo "[privacy] Blocked: matched local privacy denylist entry."
      FAILED=1
    fi
  done < "$DENYLIST"
fi

if [ "$FAILED" -ne 0 ]; then
  echo "[privacy] Push aborted. Please remove sensitive data before pushing."
  exit 1
fi

echo "[privacy] OK - no personal data patterns found."
