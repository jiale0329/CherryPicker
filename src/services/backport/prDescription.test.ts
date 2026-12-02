import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PR_DESCRIPTION_TEMPLATE,
  SUPERSEDED_PR_DESCRIPTION_TEMPLATES,
} from './prDescription';
import { renderTemplate } from './prCreation';
import { PR_DESCRIPTION_MAX_LENGTH } from '@/lib/validation/settings';

/**
 * The description is the one part of a created pull request the team reads
 * before voting, and Azure DevOps rejects the whole create call when it is too
 * long, so size is a correctness property rather than cosmetics.
 */
describe('DEFAULT_PR_DESCRIPTION_TEMPLATE', () => {
  const rendered = renderTemplate(DEFAULT_PR_DESCRIPTION_TEMPLATE, {
    prId: 380676,
    repo: 'component-usage',
    targetVersion: '26.8.1.0',
    targetBranch: 'release/26.8.1.0',
    sourceBranch: 'release/26.8.1.PRE',
    originalTitle: 'Skip open bag event if bag is actually not opened',
    pickSha: 'b01aa03a021d04518f3a528785a6557546cd0898',
  });

  it('renders within the validated length once placeholders are filled', () => {
    // Placeholders expand, so the template being short enough proves nothing.
    expect(rendered.length).toBeLessThanOrEqual(PR_DESCRIPTION_MAX_LENGTH);
  });

  it('leaves no placeholder unfilled', () => {
    expect(rendered).not.toMatch(/\{[a-zA-Z]+\}/);
  });

  it('keeps both checklists and the provenance', () => {
    expect(rendered).toContain('#**Developer Checklist:**');
    expect(rendered).toContain('#**Code Reviewer Checklist:**');
    // Wording follows the hand-written cherry-pick pull requests. The target
    // branch is not repeated: the pull request carries it.
    expect(rendered).toContain('Cherry picked from !380676 on `release/26.8.1.PRE`.');
    expect(rendered).toContain('Commit `b01aa03a021d04518f3a528785a6557546cd0898`.');
  });

  /*
   * Every checklist line is load-bearing: reviewers read them, and the point
   * of this template is that a cherry-pick is indistinguishable from a
   * hand-written pull request. A silent drop would be invisible until someone
   * compared two pull requests side by side.
   */
  it('carries all 32 checklist items: 18 developer, 14 reviewer', () => {
    const [developer, reviewer] = rendered.split('#**Code Reviewer Checklist:**');

    expect(developer.match(/^- \[X\] /gm)).toHaveLength(18);
    expect(reviewer.match(/^- \[X\] /gm)).toHaveLength(14);
  });

  it('uses the compact list form the existing pull requests store', () => {
    // A blank line between items would render as a loose list, unlike every
    // hand-written pull request in these repositories.
    expect(rendered).not.toMatch(/- \[X\].*\n\n- \[X\]/);
  });

  it('is not one of the templates it supersedes', () => {
    expect(SUPERSEDED_PR_DESCRIPTION_TEMPLATES).not.toContain(DEFAULT_PR_DESCRIPTION_TEMPLATE);
  });
});
