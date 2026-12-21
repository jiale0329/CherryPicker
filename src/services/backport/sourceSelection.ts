/**
 * Chooses which pull request a backport is cherry-picked *from*.
 *
 * The naive answer is "always the original fix", and that is what this tool did
 * until now: a fix born on 26.2.1.PRE was picked from PR !369343 onto every
 * other release, 26.8.1.0 included. That is the wrong parent. Releases here
 * propagate in two steps - forward to the next version's PRE, then sideways
 * from PRE to .0 within that version - so by the time 26.8.1.0 is actioned the
 * change already exists on 26.8.1.PRE, adapted to that line. Picking the 26.2
 * commit instead reapplies a diff written against a six-month-older tree,
 * which conflicts far more often and can undo whatever the PRE backport had to
 * adjust.
 *
 * So: for a target that has an earlier stage in its own version, pick from the
 * pull request that landed on that stage. For the first stage of a version
 * (PRE, or RC where that is all there is), pick from the origin, because there
 * is nothing nearer.
 *
 *   target 26.5.1.0    -> the PR merged into release/26.5.1.PRE
 *   target 26.8.1.0    -> the PR merged into release/26.8.1.PRE
 *   target 26.5.1.PRE  -> the origin pull request
 *   target 26.2.2.0    -> the origin pull request (26.2.2 has no earlier stage)
 *
 * "Earlier stage of the same version" is read from the configured columns
 * rather than from the stage name, so adding a stage to a version works
 * without touching this file and nothing here hardcodes "PRE".
 */

/**
 * Targets that are picked from a named release instead of an earlier stage of
 * their own version.
 *
 * 26.12.1.RC is the newest line and has no PRE of its own yet, so for now it is
 * picked from 26.8.1.PRE. The same fallbacks apply as for any other source: if
 * the fix has no completed pull request on that release (it began later, or
 * the branch does not exist in the repository), the origin is used. Remove the
 * entry once 26.12 gets a PRE column, and the stage rule takes over.
 */
export const FIXED_SOURCE_BRANCHES: Readonly<Record<string, string>> = {
  'release/26.12.1.RC': 'release/26.8.1.PRE',
};

/**
 * Back-merge targets, and the release each one is back-merged from.
 *
 * A back-merge carries a fix that shipped on a release into `develop`, so that
 * the next release does not regress it. It is picked from the 26.12.1.RC pull
 * request, the newest release, and from nothing else: unlike an ordinary
 * target there is no fallback to the origin. `develop` should receive what
 * the release candidate actually shipped, and a pick from an older release
 * would reapply a diff written against a much older tree.
 *
 * So a back-merge target is *waiting* (not actionable) until the pull request
 * into its source release is completed.
 */
export const BACKMERGE_SOURCES: Readonly<Record<string, string>> = {
  develop: 'release/26.12.1.RC',
};

/** True for a branch that receives back-merges instead of ordinary backports. */
export function isBackMergeTarget(branchName: string): boolean {
  return Object.hasOwn(BACKMERGE_SOURCES, branchName);
}

/** The release a back-merge into this branch is picked from, if it is one. */
export function backMergeSourceFor(branchName: string): string | undefined {
  return isBackMergeTarget(branchName) ? BACKMERGE_SOURCES[branchName] : undefined;
}

/** A configured release column. Structural, so this module stays independent. */
export interface StageColumn {
  branchName: string;
  versionLabel: string;
  sortOrder: number;
}

/** A pull request belonging to the same fix, as a possible pick source. */
export interface SourceCandidate {
  pullRequestId: number;
  /** Release branch this pull request landed on. */
  targetBranch: string;
  /**
   * Whether the commit it produced can actually be picked: completed, with a
   * merge commit. An open backport pull request is not a source - its commit is
   * not on the release branch yet - so a target whose earlier stage is still in
   * review falls back to the origin.
   */
  pickable: boolean;
  commitSha: string | null;
}

export interface SourceChoice {
  pullRequestId: number;
  /** The release the commit is taken from. */
  branchName: string;
  commitSha: string | null;
  /** True when this is the fix's own origin, i.e. no redirection happened. */
  isOrigin: boolean;
  /**
   * False while the source is not ready to pick from. Only a back-merge can be
   * not ready: it has no fallback, so it waits for the release candidate PR.
   * Every other target always has a source, so this is true for them.
   */
  ready: boolean;
  /** Why, for the detail panel and the execution log. */
  reason: string;
}

export function chooseCherryPickSource(input: {
  targetBranch: string;
  columns: readonly StageColumn[];
  origin: { pullRequestId: number; branchName: string; commitSha: string | null };
  /** Pull requests of this fix, oldest first. */
  candidates: readonly SourceCandidate[];
}): SourceChoice {
  const { targetBranch, columns, origin, candidates } = input;

  const fromOrigin = (reason: string): SourceChoice => ({
    pullRequestId: origin.pullRequestId,
    branchName: origin.branchName,
    commitSha: origin.commitSha,
    isOrigin: true,
    ready: true,
    reason,
  });

  const backMergeFrom = backMergeSourceFor(targetBranch);
  if (backMergeFrom) {
    // The fix began on the release candidate itself: its own PR is the source.
    if (origin.branchName === backMergeFrom) {
      return fromOrigin(
        `${backMergeFrom} is where this fix originated, so it is the back-merge source.`,
      );
    }

    // Last match, not first, for the same reason as below: when the release
    // received several pull requests for this fix, take the most recent.
    const landedOnRelease = candidates
      .filter((candidate) => candidate.pickable && candidate.targetBranch === backMergeFrom)
      .at(-1);

    if (landedOnRelease) {
      return {
        pullRequestId: landedOnRelease.pullRequestId,
        branchName: backMergeFrom,
        commitSha: landedOnRelease.commitSha,
        isOrigin: false,
        ready: true,
        reason:
          `Back-merging !${landedOnRelease.pullRequestId} from ${backMergeFrom} into ` +
          `${targetBranch}.`,
      };
    }

    // No fallback: see BACKMERGE_SOURCES. The origin is returned only so the
    // fields are populated; `ready: false` keeps it from being actioned.
    return {
      ...fromOrigin(''),
      ready: false,
      reason:
        `Waiting: ${targetBranch} is back-merged from ${backMergeFrom}, and no completed ` +
        `pull request into ${backMergeFrom} exists for this fix yet.`,
    };
  }

  const target = columns.find((column) => column.branchName === targetBranch);
  if (!target) {
    return fromOrigin(`${targetBranch} is not a configured release column.`);
  }

  const fixedSource = FIXED_SOURCE_BRANCHES[targetBranch];

  // Nearest first, so a version with three stages steps through them one at a
  // time instead of jumping back to the first.
  const earlierStages: { branchName: string }[] = fixedSource
    ? [{ branchName: fixedSource }]
    : columns
      .filter(
        (column) =>
          column.versionLabel === target.versionLabel && column.sortOrder < target.sortOrder,
      )
      .sort((a, b) => b.sortOrder - a.sortOrder);

  if (earlierStages.length === 0) {
    return fromOrigin(
      `${targetBranch} is the first stage of ${target.versionLabel}, so the fix comes ` +
      'from its origin.',
    );
  }

  for (const stage of earlierStages) {
    /*
     * When the nearest earlier stage is the fix's own origin, use the origin
     * pull request and stop. A work item often has more than one pull request
     * into the same release, and those later ones are usually separate changes
     * rather than a better version of this fix - swapping to one of them would
     * pick a different diff than the fix being tracked.
     */
    if (stage.branchName === origin.branchName) {
      return fromOrigin(
        `${stage.branchName} is where this fix originated, so it is the pick source.`,
      );
    }

    // Last match, not first: `candidates` is oldest first, so when a release
    // received several pull requests for this fix, this takes the one that
    // landed most recently.
    const landed = candidates.filter(
      (candidate) => candidate.pickable && candidate.targetBranch === stage.branchName,
    );
    const chosen = landed.at(-1);
    if (!chosen) continue;

    return {
      pullRequestId: chosen.pullRequestId,
      branchName: stage.branchName,
      commitSha: chosen.commitSha,
      isOrigin: false,
      ready: true,
      reason: fixedSource
        ? `Picking from !${chosen.pullRequestId} on ${stage.branchName}, the configured source ` +
          `for ${targetBranch}, rather than from the origin on ${origin.branchName}.`
        : `Picking from !${chosen.pullRequestId} on ${stage.branchName}, the nearest earlier ` +
          `stage of ${target.versionLabel}, rather than from the origin on ${origin.branchName}.`,
    };
  }

  return fromOrigin(
    fixedSource
      ? `No completed pull request on ${fixedSource} yet, so the fix comes from its ` +
        `origin on ${origin.branchName}.`
      : `No completed pull request on an earlier stage of ${target.versionLabel} yet, ` +
        `so the fix comes from its origin on ${origin.branchName}.`,
  );
}
