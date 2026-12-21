import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetIdentityLookupState, resolveIdentity } from './identity';
import { AdoApiError } from '@/services/ado/client';

/**
 * The property under test: a PAT scoped to Code and Work Items - everything a
 * backport needs - must not make the tool look broken. The profile lookup it
 * cannot perform is for reporting only.
 */

const LIVE = { id: 'live-id', displayName: 'JiaLe Loh', email: 'JiaLe_Loh@jabil.com' };
const SAVED = { id: 'saved-id', displayName: 'Saved Owner' };

const denied = () =>
  Promise.reject(
    new AdoApiError(
      'Azure DevOps denied access to _apis/connectionData (403).',
      403,
      '_apis/connectionData',
    ),
  );

describe('resolveIdentity', () => {
  beforeEach(() => {
    resetIdentityLookupState();
  });

  it('prefers the live identity when the PAT can read the profile', async () => {
    const result = await resolveIdentity({
      fetchIdentity: () => Promise.resolve(LIVE),
      saved: SAVED,
    });

    expect(result.source).toBe('azure-devops');
    expect(result.identity).toEqual(LIVE);
    expect(result.ok).toBe(true);
  });

  it('falls back to the saved identity on a 403 and still reports healthy', async () => {
    const result = await resolveIdentity({ fetchIdentity: denied, saved: SAVED });

    expect(result.source).toBe('saved');
    expect(result.identity).toEqual(SAVED);
    expect(result.ok).toBe(true);
    expect(result.remedy).toContain('User Profile (read)');
  });

  it('fails only when neither source has an identity', async () => {
    const result = await resolveIdentity({ fetchIdentity: denied, saved: null });

    expect(result.source).toBe('none');
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('403');
  });

  it('falls back on a network failure too, without remembering it', async () => {
    const offline = () => Promise.reject(new Error('fetch failed'));

    const first = await resolveIdentity({ fetchIdentity: offline, saved: SAVED });
    expect(first.source).toBe('saved');

    // A transient failure must not disable the live lookup: the next poll has
    // to be able to succeed.
    const second = await resolveIdentity({
      fetchIdentity: () => Promise.resolve(LIVE),
      saved: SAVED,
    });
    expect(second.source).toBe('azure-devops');
  });

  /*
   * The health check polls every two minutes. Re-asking an endpoint that has
   * already said 403 adds a guaranteed-failing request to every poll and
   * teaches nothing.
   */
  it('stops re-asking after a denial, until the process restarts', async () => {
    const fetchIdentity = vi.fn(denied);

    await resolveIdentity({ fetchIdentity, saved: SAVED });
    await resolveIdentity({ fetchIdentity, saved: SAVED });
    const third = await resolveIdentity({ fetchIdentity, saved: SAVED });

    expect(fetchIdentity).toHaveBeenCalledTimes(1);
    expect(third.source).toBe('saved');

    resetIdentityLookupState();
    await resolveIdentity({ fetchIdentity, saved: SAVED });
    expect(fetchIdentity).toHaveBeenCalledTimes(2);
  });
});
