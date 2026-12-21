import { AdoApiError } from '@/services/ado/client';

/**
 * Who the tool is acting as.
 *
 * The identity drives one thing: the "only my pull requests" filter, which
 * compares `adoUserId` against `PullRequest.createdBy.id`. It is read from
 * `_apis/connectionData`, the only call in this tool that needs the PAT's
 * "User Profile (read)" scope - nothing else here reads a profile.
 *
 * A PAT scoped to Code and Work Items only, which is everything a backport
 * actually does, gets a 403 there. That is not a broken tool: the identity was
 * resolved once at first run and saved, so the filter keeps working. This
 * module exists so the health check can say that plainly instead of reporting
 * a failure while backports are being created successfully.
 */

export interface AdoIdentity {
  id: string;
  displayName: string;
  email?: string;
}

export type IdentitySource = 'azure-devops' | 'saved' | 'none';

export interface IdentityResolution {
  identity: AdoIdentity | null;
  source: IdentitySource;
  /** False only when there is no identity from either source. */
  ok: boolean;
  detail: string;
  remedy?: string;
}

/*
 * A denied profile lookup is remembered for the life of the process.
 *
 * The health check polls every two minutes, and re-asking an endpoint that has
 * already answered 403 would add a guaranteed-failing request to every poll for
 * no new information. Scoped to the process rather than cached permanently so
 * that widening the PAT's scopes takes effect on the next restart.
 */
let profileLookupDenied = false;

/** Test seam. */
export function resetIdentityLookupState(): void {
  profileLookupDenied = false;
}

export async function resolveIdentity(input: {
  /** Live lookup, injected so this is testable without Azure DevOps. */
  fetchIdentity: () => Promise<AdoIdentity>;
  /** Identity saved in AppConfig at first run, if any. */
  saved: AdoIdentity | null;
}): Promise<IdentityResolution> {
  let failure: Error | null = null;

  if (!profileLookupDenied) {
    try {
      const identity = await input.fetchIdentity();
      return {
        identity,
        source: 'azure-devops',
        ok: true,
        detail: `Authenticated as ${identity.displayName}.`,
      };
    } catch (error) {
      failure = error as Error;
      if (error instanceof AdoApiError && error.isAuthFailure) profileLookupDenied = true;
    }
  }

  if (input.saved) {
    return {
      identity: input.saved,
      source: 'saved',
      ok: true,
      detail:
        `Acting as ${input.saved.displayName}, from the identity saved at first run. ` +
        'Azure DevOps would not confirm it live.',
      remedy:
        'Harmless unless the PAT now belongs to someone else, in which case "only my pull ' +
        'requests" would filter for the previous owner. Add the "User Profile (read)" scope ' +
        'to the PAT and restart to confirm it live.',
    };
  }

  return {
    identity: null,
    source: 'none',
    ok: false,
    detail:
      failure?.message ??
      'The profile lookup was refused earlier in this session and no identity is saved.',
    remedy:
      'Add the "User Profile (read)" scope to the PAT and restart. Until then, "only my pull ' +
      'requests" has nothing to match against.',
  };
}
