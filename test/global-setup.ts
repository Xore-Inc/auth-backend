// #106/#107: enables select-authenticator's real trigger condition.
//
// Keycloak's built-in `browser` flow already ships a "WebAuthn Authenticator"
// alternative execution inside the "Browser - Conditional 2FA" subflow,
// alongside "OTP Form" -- it just imports DISABLED. When a user has more than
// one usable ("applicable") ALTERNATIVE credential in that subflow, Keycloak
// shows select-authenticator to let them pick; with exactly one applicable
// alternative it skips straight to it. So the only fixture change needed to
// exercise select-authenticator against real markup is flipping that one
// execution to ALTERNATIVE -- no custom flow copy, no client flow-binding
// override, and nothing realm-JSON-import can express directly (execution
// IDs are generated fresh per import, so this has to run once Keycloak is up).
//
// Test-fixture-only. The real APIARY realm has never added a WebAuthn
// executor to its browser flow (docs/PAGE-MATRIX.md's realm-facts table) --
// whether to do that in production is a separate product decision, not made
// here. This only ever runs against the disposable realm this compose file
// creates.
import type { FullConfig } from '@playwright/test';
import { adminToken } from './realm-admin';

const REALM = 'test-apiary';

export default async function globalSetup(config: FullConfig) {
  const base = config.projects[0]?.use.baseURL ?? process.env.KEYCLOAK_TEST_BASE_URL ?? 'http://localhost:8180';
  const token = await adminToken(base);
  const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const executionsUrl = `${base}/admin/realms/${REALM}/authentication/flows/browser/executions`;
  const executionsRes = await fetch(executionsUrl, { headers: authHeaders });
  if (!executionsRes.ok) throw new Error(`failed to list browser flow executions: ${executionsRes.status}`);
  const executions = await executionsRes.json();

  const webauthn = executions.find((e: { providerId?: string }) => e.providerId === 'webauthn-authenticator');
  if (!webauthn) throw new Error('browser flow has no webauthn-authenticator execution -- Keycloak upgrade changed the default flow shape, see keycloak.lock');

  const putRes = await fetch(executionsUrl, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ ...webauthn, requirement: 'ALTERNATIVE' }),
  });
  if (!putRes.ok) throw new Error(`failed to enable WebAuthn Authenticator as ALTERNATIVE: ${putRes.status} ${await putRes.text()}`);

  await usernameFirstClient(base, authHeaders);
}

// The real realm asks for the username on one page and the password on the
// next (Keycloak's own username form and password form), while this
// fixture's default browser flow keeps both on one page, which
// xore-auth.js then stages. So that the two pages people really see are
// tested as well, one more client signs in through a copy of the browser
// flow with those two forms; every other client keeps the default flow.
// A flow's ids are made on import, so this cannot stand in the fixture.
// Safe to run again: each step is skipped when it has been done.
const USERNAME_FIRST_FLOW = 'browser-username-first';
export const USERNAME_FIRST_CLIENT = 'theme-test-username-first-client';

async function usernameFirstClient(base: string, headers: Record<string, string>) {
  const admin = `${base}/admin/realms/${REALM}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${admin}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok && res.status !== 409) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };
  type Execution = { id: string; providerId?: string; displayName?: string; index: number; level: number };
  const executions = async (): Promise<Execution[]> => (await call('GET', `/authentication/flows/${USERNAME_FIRST_FLOW}/executions`)).json();

  await call('POST', '/authentication/flows/browser/copy', { newName: USERNAME_FIRST_FLOW });
  const forms = encodeURIComponent(`${USERNAME_FIRST_FLOW} forms`);
  const both = (await executions()).find((e) => e.providerId === 'auth-username-password-form');
  if (both) {
    await call('DELETE', `/authentication/executions/${both.id}`);
    // Added in the order they must run in; each is then raised to the top
    // of the forms, so the password ends below the username and both
    // stand before the second factor.
    for (const provider of ['auth-password-form', 'auth-username-form']) {
      await call('POST', `/authentication/flows/${forms}/executions/execution`, { provider });
      for (;;) {
        const all = await executions();
        const mine = all.find((e) => e.providerId === provider)!;
        if (!all.some((e) => e.level === mine.level && e.index < mine.index)) break;
        await call('POST', `/authentication/executions/${mine.id}/raise-priority`);
      }
      const mine = (await executions()).find((e) => e.providerId === provider)!;
      await call('PUT', `/authentication/flows/${USERNAME_FIRST_FLOW}/executions`, { ...mine, requirement: 'REQUIRED' });
    }
  }

  const flows: { id: string; alias: string }[] = await (await call('GET', '/authentication/flows')).json();
  const flow = flows.find((f) => f.alias === USERNAME_FIRST_FLOW);
  if (!flow) throw new Error(`flow ${USERNAME_FIRST_FLOW} is missing after its copy`);
  await call('POST', '/clients', {
    clientId: USERNAME_FIRST_CLIENT,
    enabled: true,
    publicClient: true,
    protocol: 'openid-connect',
    standardFlowEnabled: true,
    directAccessGrantsEnabled: false,
    redirectUris: [`${base}/realms/${REALM}/theme-test-landing*`],
    webOrigins: [base],
    authenticationFlowBindingOverrides: { browser: flow.id },
  });
}
