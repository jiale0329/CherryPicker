import { describe, expect, it } from 'vitest';

import {
  chooseCherryPickSource,
  type SourceCandidate,
  type StageColumn,
} from './sourceSelection';

/**
 * This decides which commit lands on a release, so a wrong answer here is a
 * wrong diff pushed to a release branch. The cases mirror the real column set.
 */

const COLUMNS: StageColumn[] = [
  { branchName: 'release/26.2.1.PRE', versionLabel: '26.2', sortOrder: 0 },
  { branchName: 'release/26.2.1.0', versionLabel: '26.2', sortOrder: 1 },
  { branchName: 'release/26.2.2.0', versionLabel: '26.2.2', sortOrder: 2 },
  { branchName: 'release/26.5.1.PRE', versionLabel: '26.5', sortOrder: 3 },
  { branchName: 'release/26.5.1.0', versionLabel: '26.5', sortOrder: 4 },
  { branchName: 'release/26.8.1.PRE', versionLabel: '26.8', sortOrder: 5 },
  { branchName: 'release/26.8.1.0', versionLabel: '26.8', sortOrder: 6 },
  { branchName: 'release/26.12.1.RC', versionLabel: '26.12', sortOrder: 7 },
];

const ORIGIN = {
  pullRequestId: 369343,
  branchName: 'release/26.2.1.PRE',
  commitSha: 'aaaaaaaaaa',
};

function landed(pullRequestId: number, targetBranch: string, commitSha: string): SourceCandidate {
  return { pullRequestId, targetBranch, pickable: true, commitSha };
}

function open(pullRequestId: number, targetBranch: string): SourceCandidate {
  return { pullRequestId, targetBranch, pickable: false, commitSha: null };
}

const choose = (targetBranch: string, candidates: SourceCandidate[]) =>
  chooseCherryPickSource({ targetBranch, columns: COLUMNS, origin: ORIGIN, candidates });

describe('chooseCherryPickSource', () => {
  it('takes a .0 target from the PRE of the same version', () => {
    const choice = choose('release/26.5.1.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(384961, 'release/26.5.1.PRE', 'bbbbbbbbbb'),
    ]);

    expect(choice.pullRequestId).toBe(384961);
    expect(choice.branchName).toBe('release/26.5.1.PRE');
    expect(choice.commitSha).toBe('bbbbbbbbbb');
    expect(choice.isOrigin).toBe(false);
  });

  it('takes 26.8.1.0 from 26.8.1.PRE, not from the older line it came from', () => {
    const choice = choose('release/26.8.1.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(384961, 'release/26.5.1.PRE', 'bbbbbbbbbb'),
      landed(387113, 'release/26.8.1.PRE', 'cccccccccc'),
    ]);

    expect(choice.pullRequestId).toBe(387113);
    expect(choice.branchName).toBe('release/26.8.1.PRE');
  });

  it('takes a PRE target from the origin', () => {
    const choice = choose('release/26.8.1.PRE', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(384961, 'release/26.5.1.PRE', 'bbbbbbbbbb'),
    ]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.branchName).toBe('release/26.2.1.PRE');
    expect(choice.isOrigin).toBe(true);
  });

  it('reports the origin as the source when the fix was born on that PRE', () => {
    const choice = choose('release/26.2.1.0', [landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa')]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.isOrigin).toBe(true);
  });

  /*
   * One work item often has several pull requests into the same release and
   * they are usually separate changes, so a later one must not displace the
   * fix being tracked.
   */
  it('keeps the origin when the PRE of this version is the origin release', () => {
    const choice = choose('release/26.2.1.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(385945, 'release/26.2.1.PRE', 'zzzzzzzzzz'),
    ]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.isOrigin).toBe(true);
  });

  it('falls back to the origin while the earlier stage is still only a pull request', () => {
    const choice = choose('release/26.5.1.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      open(384961, 'release/26.5.1.PRE'),
    ]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.isOrigin).toBe(true);
    expect(choice.reason).toContain('No completed pull request');
  });

  it('falls back to the origin when the version has no earlier stage', () => {
    // 26.2.2 contributes a single column, so there is nothing nearer than the
    // origin to pick from.
    const choice = choose('release/26.2.2.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(384961, 'release/26.5.1.PRE', 'bbbbbbbbbb'),
    ]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.isOrigin).toBe(true);
    expect(choice.reason).toContain('first stage');
  });

  describe('develop, which is back-merged from 26.12.1.RC', () => {
    it('takes the pull request that landed on 26.12.1.RC', () => {
      const choice = choose('develop', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        landed(387113, 'release/26.8.1.PRE', 'cccccccccc'),
        landed(390051, 'release/26.12.1.RC', 'rrrrrrrrrr'),
      ]);

      expect(choice.pullRequestId).toBe(390051);
      expect(choice.branchName).toBe('release/26.12.1.RC');
      expect(choice.commitSha).toBe('rrrrrrrrrr');
      expect(choice.isOrigin).toBe(false);
      expect(choice.ready).toBe(true);
    });

    it('waits while the 26.12.1.RC pull request is still open', () => {
      const choice = choose('develop', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        open(390051, 'release/26.12.1.RC'),
      ]);

      expect(choice.ready).toBe(false);
      expect(choice.reason).toContain('Waiting');
    });

    it('does not fall back to the origin when nothing reached 26.12.1.RC', () => {
      // Unlike an ordinary target. Picking an old release's diff into develop
      // would reapply a change written against a much older tree.
      const choice = choose('develop', [landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa')]);

      expect(choice.ready).toBe(false);
    });

    it('uses the origin when the fix began on 26.12.1.RC', () => {
      const choice = chooseCherryPickSource({
        targetBranch: 'develop',
        columns: COLUMNS,
        origin: { pullRequestId: 700, branchName: 'release/26.12.1.RC', commitSha: 'hhhhhhhhhh' },
        candidates: [landed(700, 'release/26.12.1.RC', 'hhhhhhhhhh')],
      });

      expect(choice.pullRequestId).toBe(700);
      expect(choice.isOrigin).toBe(true);
      expect(choice.ready).toBe(true);
    });

    it('takes the newest pull request when 26.12.1.RC received several', () => {
      const choice = choose('develop', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        landed(390051, 'release/26.12.1.RC', 'oldoldoldo'),
        landed(390099, 'release/26.12.1.RC', 'newnewnewn'),
      ]);

      expect(choice.pullRequestId).toBe(390099);
    });

    it('ignores a pull request already merged into develop itself', () => {
      const choice = choose('develop', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        landed(390051, 'release/26.12.1.RC', 'rrrrrrrrrr'),
        landed(390500, 'develop', 'ddddddddd0'),
      ]);

      expect(choice.pullRequestId).toBe(390051);
    });

    it('is ready for every ordinary target', () => {
      for (const target of COLUMNS.slice(1).map((column) => column.branchName)) {
        expect(choose(target, [landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa')]).ready).toBe(
          true,
        );
      }
    });
  });

  /*
   * 26.12.1.PRE is a configured column, but the branch has not been cut in any
   * repository, so no fix can have a pull request on it. These cases use a
   * column set without it, which is the shape that matters while that is true:
   * the configured fallback has to carry 26.12.
   */
  describe('26.12.1.RC, while 26.12 has no PRE carrying fixes', () => {
    it('takes the pull request that landed on 26.8.1.PRE', () => {
      const choice = choose('release/26.12.1.RC', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        landed(384961, 'release/26.5.1.PRE', 'bbbbbbbbbb'),
        landed(387113, 'release/26.8.1.PRE', 'cccccccccc'),
        landed(387114, 'release/26.8.1.0', 'dddddddddd'),
      ]);

      expect(choice.pullRequestId).toBe(387113);
      expect(choice.branchName).toBe('release/26.8.1.PRE');
      expect(choice.commitSha).toBe('cccccccccc');
      expect(choice.isOrigin).toBe(false);
    });

    it('falls back to the origin while the 26.8.1.PRE pull request is still open', () => {
      const choice = choose('release/26.12.1.RC', [
        landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
        open(387113, 'release/26.8.1.PRE'),
      ]);

      expect(choice.pullRequestId).toBe(369343);
      expect(choice.isOrigin).toBe(true);
      expect(choice.reason).toContain('release/26.8.1.PRE');
    });

    it('falls back to the origin when the fix never went through 26.8.1.PRE', () => {
      const choice = chooseCherryPickSource({
        targetBranch: 'release/26.12.1.RC',
        columns: COLUMNS,
        // Began on 26.8.1.0, which is newer than 26.8.1.PRE.
        origin: { pullRequestId: 500, branchName: 'release/26.8.1.0', commitSha: 'eeeeeeeeee' },
        candidates: [landed(500, 'release/26.8.1.0', 'eeeeeeeeee')],
      });

      expect(choice.pullRequestId).toBe(500);
      expect(choice.isOrigin).toBe(true);
    });

    it('uses the origin when the fix itself began on 26.8.1.PRE', () => {
      const choice = chooseCherryPickSource({
        targetBranch: 'release/26.12.1.RC',
        columns: COLUMNS,
        origin: { pullRequestId: 600, branchName: 'release/26.8.1.PRE', commitSha: 'ffffffffff' },
        candidates: [
          landed(600, 'release/26.8.1.PRE', 'ffffffffff'),
          landed(601, 'release/26.8.1.PRE', 'gggggggggg'),
        ],
      });

      expect(choice.pullRequestId).toBe(600);
      expect(choice.isOrigin).toBe(true);
    });
  });

  /*
   * The handover. Once 26.12.1.PRE starts carrying fixes, it must win over the
   * configured fallback with no code change: an entry that has to be deleted
   * by hand on a date nobody has written down is an entry that stays wrong.
   */
  describe('26.12.1.RC, once its own PRE carries the fix', () => {
    const withPre: StageColumn[] = [
      ...COLUMNS.filter((column) => column.versionLabel !== '26.12'),
      { branchName: 'release/26.12.1.PRE', versionLabel: '26.12', sortOrder: 7 },
      { branchName: 'release/26.12.1.RC', versionLabel: '26.12', sortOrder: 8 },
    ];

    const chooseWithPre = (candidates: SourceCandidate[]) =>
      chooseCherryPickSource({
        targetBranch: 'release/26.12.1.RC',
        columns: withPre,
        origin: ORIGIN,
        candidates,
      });

    it('prefers its own PRE over the configured fallback', () => {
      const choice = chooseWithPre([
        landed(387113, 'release/26.8.1.PRE', 'cccccccccc'),
        landed(392800, 'release/26.12.1.PRE', 'pppppppppp'),
      ]);

      expect(choice.pullRequestId).toBe(392800);
      expect(choice.branchName).toBe('release/26.12.1.PRE');
      expect(choice.reason).toContain('nearest earlier stage');
    });

    it('still uses the fallback while its own PRE has nothing', () => {
      const choice = chooseWithPre([landed(387113, 'release/26.8.1.PRE', 'cccccccccc')]);

      expect(choice.pullRequestId).toBe(387113);
      expect(choice.branchName).toBe('release/26.8.1.PRE');
      expect(choice.reason).toContain('configured fallback');
    });

    it('falls back to the origin when neither has it', () => {
      const choice = chooseWithPre([landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa')]);

      expect(choice.isOrigin).toBe(true);
      expect(choice.reason).toContain('release/26.8.1.PRE');
    });
  });

  it('does not cross versions: 26.5.1.0 ignores a landed 26.2.1.0', () => {
    const choice = choose('release/26.5.1.0', [
      landed(369343, 'release/26.2.1.PRE', 'aaaaaaaaaa'),
      landed(369344, 'release/26.2.1.0', 'dddddddddd'),
    ]);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.branchName).toBe('release/26.2.1.PRE');
  });

  it('prefers the newest landed pull request when a release has more than one', () => {
    const choice = choose('release/26.5.1.0', [
      landed(384900, 'release/26.5.1.PRE', 'oldoldoldo'),
      landed(384961, 'release/26.5.1.PRE', 'newnewnewn'),
    ]);

    expect(choice.pullRequestId).toBe(384961);
    expect(choice.commitSha).toBe('newnewnewn');
  });

  it('steps back one stage at a time when a version has three', () => {
    const columns: StageColumn[] = [
      { branchName: 'release/26.2.1.PRE', versionLabel: '26.2', sortOrder: 0 },
      { branchName: 'release/26.9.1.PRE', versionLabel: '26.9', sortOrder: 1 },
      { branchName: 'release/26.9.1.RC', versionLabel: '26.9', sortOrder: 2 },
      { branchName: 'release/26.9.1.0', versionLabel: '26.9', sortOrder: 3 },
    ];

    const choice = chooseCherryPickSource({
      targetBranch: 'release/26.9.1.0',
      columns,
      origin: ORIGIN,
      candidates: [
        landed(100, 'release/26.9.1.PRE', 'pppppppppp'),
        landed(200, 'release/26.9.1.RC', 'rrrrrrrrrr'),
      ],
    });

    expect(choice.pullRequestId).toBe(200);
    expect(choice.branchName).toBe('release/26.9.1.RC');
  });

  it('skips an earlier stage that never landed and uses the one before it', () => {
    const columns: StageColumn[] = [
      { branchName: 'release/26.9.1.PRE', versionLabel: '26.9', sortOrder: 1 },
      { branchName: 'release/26.9.1.RC', versionLabel: '26.9', sortOrder: 2 },
      { branchName: 'release/26.9.1.0', versionLabel: '26.9', sortOrder: 3 },
    ];

    const choice = chooseCherryPickSource({
      targetBranch: 'release/26.9.1.0',
      columns,
      origin: ORIGIN,
      candidates: [landed(100, 'release/26.9.1.PRE', 'pppppppppp')],
    });

    expect(choice.pullRequestId).toBe(100);
    expect(choice.branchName).toBe('release/26.9.1.PRE');
  });

  it('falls back to the origin for a branch that is not a configured column', () => {
    const choice = choose('release/26.99.9.9', []);

    expect(choice.pullRequestId).toBe(369343);
    expect(choice.isOrigin).toBe(true);
  });
});
