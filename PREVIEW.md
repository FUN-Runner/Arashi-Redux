# Development preview

M4B final stabilization pinned to 5befa584400f77e6cc7c412d704fc4c948cb3d25 (draft PR #19, stacked on accepted M4A). index.html and candidate.html are identical to dist/index.html; visual-lab.html is identical to dist/visual-lab.html (unchanged from M3C). The approved display and control defaults and existing audio are retained.

M4B adds manual suspended runs (one per mode, separate from legacy Save Game) and a larger responsive settings panel. A resumed run is removed from storage and must be suspended again to retain it. Format 2 checkpoints replace the first review-only format; older or incompatible records are retained with a reason. If a write cannot be confirmed or undone, the run is closed rather than risk duplicate playable copies. Cross-tab locking requires Web Locks; without them the race is narrowed, not eliminated.

Development playtest, not a final release. Corresponding source, build tools and third-party notices are included. Reported automated results: 234/234 Node, 202 Chrome and 200 Firefox checks. Manual hardware, Safari, actual mobile and screen-reader acceptance remain open. Original audio provenance limitations remain documented. Update only with PMO review; main and review branches remain separate.
