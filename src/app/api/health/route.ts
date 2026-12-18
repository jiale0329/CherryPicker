import { accessSync, constants } from 'node:fs';

import { tryGetServerEnv } from '@/lib/config/env';
import { prisma } from '@/lib/prisma/client';
import { AdoClient } from '@/services/ado/client';
import {
  getAuthenticatedIdentity,
  getRepository,
  listRepositories,
} from '@/services/ado/repositories';
import { resolveIdentity } from '@/services/config/identity';
import { handle, ok } from '@/lib/validation/http';

export const dynamic = 'force-dynamic';

/**
 * Connection and environment health, surfaced in the dashboard header.
 *
 * Checks the three things that actually break on this machine: the ADO PAT,
 * TLS through the Zscaler proxy, and the git executable (where `git` on PATH
 * resolves to a zero-byte stub in C:\WINDOWS\system32).
 *
 * A check fails here only when something a backport needs is broken. Anything
 * the tool can work around - the profile lookup the PAT is not scoped for, for
 * instance - reports what it did instead, with a remedy, and stays green. A
 * red banner above the matrix while pull requests are being created would
 * train the reader to ignore the banner.
 */

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
  remedy?: string;
}

interface Identity {
  id: string;
  displayName: string;
  email?: string;
}

export interface HealthResponse {
  ok: boolean;
  organization: string | null;
  project: string | null;
  identity: Identity | null;
  checks: CheckResult[];
}

export async function GET() {
  return handle('health', async () => {
    const checks: CheckResult[] = [];

    const envResult = tryGetServerEnv();
    if (!envResult.ok) {
      checks.push({
        name: 'configuration',
        ok: false,
        detail: envResult.issues.join('; '),
        remedy: 'Fix .env.local and restart the dev server.',
      });
      return ok<HealthResponse>({
        ok: false,
        organization: null,
        project: null,
        identity: null,
        checks,
      });
    }

    const env = envResult.env;
    checks.push({ name: 'configuration', ok: true, detail: 'All required values present.' });

    // Database
    try {
      await prisma.releaseBranchConfig.count();
      checks.push({ name: 'database', ok: true, detail: 'SQLite reachable.' });
    } catch (error) {
      checks.push({
        name: 'database',
        ok: false,
        detail: (error as Error).message,
        remedy: 'Run `npm run db:push`.',
      });
    }

    // Git executable
    try {
      accessSync(env.GIT_EXECUTABLE, constants.X_OK);
      checks.push({ name: 'git', ok: true, detail: env.GIT_EXECUTABLE });
    } catch {
      checks.push({
        name: 'git',
        ok: false,
        detail: `Not executable: ${env.GIT_EXECUTABLE}`,
        remedy:
          'Set GIT_EXECUTABLE to the full path of git.exe. Note that `git` on PATH ' +
          'resolves to a zero-byte stub in C:\\WINDOWS\\system32 on this machine.',
      });
    }

    // CA bundle
    if (env.caBundlePath) {
      try {
        accessSync(env.caBundlePath, constants.R_OK);
        checks.push({ name: 'ca-bundle', ok: true, detail: env.caBundlePath });
      } catch {
        checks.push({
          name: 'ca-bundle',
          ok: false,
          detail: `Unreadable: ${env.caBundlePath}`,
          remedy: 'Run `npm run ca:export`.',
        });
      }
    }

    /*
     * Azure DevOps reachability, measured by a call a backport depends on.
     *
     * Listing repositories exercises TLS through the proxy, the PAT itself and
     * the Code scope. The previous version of this check called
     * `_apis/connectionData` instead, which was the wrong probe twice over: it
     * is the only call in the tool that needs the PAT's "User Profile (read)"
     * scope, so it reported a failure while backports were being created
     * successfully, and passing it would have said nothing about whether Code
     * or Work Items are readable.
     */
    const client = AdoClient.fromEnv();
    const probe = await prisma.trackedRepository.findFirst({
      where: { enabled: true },
      orderBy: { sortOrder: 'asc' },
      select: { name: true, adoRepositoryId: true },
    });

    try {
      if (probe) {
        /*
         * One tracked repository, not the whole list. This project has 262
         * repositories and the header polls every two minutes, so listing them
         * all would move a few hundred kilobytes per poll to answer a yes/no
         * question. Reading a repository the tool actually backports into is
         * both cheaper and a closer match to what has to work.
         */
        await getRepository(client, probe.adoRepositoryId);
        checks.push({
          name: 'azure-devops',
          ok: true,
          detail: `Reachable; read ${probe.name} in ${env.ADO_PROJECT}.`,
        });
      } else {
        // First run, before any repository is registered.
        const repositories = await listRepositories(client);
        checks.push({
          name: 'azure-devops',
          ok: true,
          detail: `Reachable; ${repositories.length} repositories visible in ${env.ADO_PROJECT}.`,
        });
      }
    } catch (error) {
      checks.push({
        name: 'azure-devops',
        ok: false,
        detail: (error as Error).message,
        remedy:
          'Check the PAT has not expired and still carries Code (read & write) and ' +
          'Work Items (read & write) for this organisation.',
      });
    }

    // Identity, which degrades to the one saved at first run rather than
    // failing. See services/config/identity.ts.
    const saved = await prisma.appConfig.findFirst({
      select: { adoUserId: true, adoUserDisplayName: true },
    });

    const resolution = await resolveIdentity({
      fetchIdentity: () => getAuthenticatedIdentity(client),
      saved:
        saved?.adoUserId != null
          ? { id: saved.adoUserId, displayName: saved.adoUserDisplayName ?? saved.adoUserId }
          : null,
    });

    const identity: Identity | null = resolution.identity;
    checks.push({
      name: 'identity',
      ok: resolution.ok,
      detail: resolution.detail,
      ...(resolution.remedy ? { remedy: resolution.remedy } : {}),
    });

    return ok<HealthResponse>({
      ok: checks.every((check) => check.ok),
      organization: env.ADO_ORG_URL,
      project: env.ADO_PROJECT,
      identity,
      checks,
    });
  });
}
