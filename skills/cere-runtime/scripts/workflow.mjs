import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DelegationAuthProvider, VaultSDK } from '@cef-ai/vault-sdk';

function vaultOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('CERE_VAULT_URL must be the HTTPS origin of the intended vault API');
  }
  return url.origin;
}

export function prepareWorkflow({ vault, scope, agent, workflow, payload, context }) {
  for (const [label, value] of Object.entries({ vault, scope, agent, workflow })) {
    if (!value?.trim()) throw new Error(`--${label} is required`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Workflow payload must be a JSON object');
  }
  const runContext = context ?? `wf-${workflow}-${randomUUID()}`;
  if (!runContext.trim()) throw new Error('--context must be nonempty');
  return {
    vault,
    scope,
    context: runContext,
    runId: `run-${runContext}`,
    event: { type: 'workflow.start', context: runContext, payload, target: agent },
  };
}

export async function publishWorkflow(plan, { endpoint, token, fetch }) {
  if (!token?.trim()) throw new Error('CERE_VAULT_WRITE_TOKEN is required to send');
  const sdk = new VaultSDK({
    endpoint: vaultOrigin(endpoint),
    auth: new DelegationAuthProvider(token),
    fetch,
  });
  const vault = await sdk.vault.byId(plan.vault);
  const receipt = await vault.scope(plan.scope).publish(plan.event);
  if (!receipt.eventId) {
    throw new Error(`Event was not accepted for context ${plan.context}`);
  }
  return { context: plan.context, runId: plan.runId, eventId: receipt.eventId };
}

async function main() {
  const { values } = parseArgs({
    options: {
      vault: { type: 'string' },
      scope: { type: 'string' },
      agent: { type: 'string' },
      workflow: { type: 'string' },
      payload: { type: 'string' },
      context: { type: 'string' },
      send: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log('Usage: node workflow.mjs --vault ID --scope SCOPE --agent ID --workflow ID --payload FILE [--context ID] [--send]');
    return;
  }
  if (!values.payload) throw new Error('--payload is required');
  const payload = JSON.parse(await readFile(values.payload, 'utf8'));
  const plan = prepareWorkflow({ ...values, payload });
  if (!values.send) {
    console.log(JSON.stringify({ mode: 'preview', ...plan }, null, 2));
    return;
  }
  const endpoint = process.env.CERE_VAULT_URL;
  if (!endpoint) throw new Error('CERE_VAULT_URL is required to send');
  try {
    const receipt = await publishWorkflow(plan, { endpoint, token: process.env.CERE_VAULT_WRITE_TOKEN });
    console.log(JSON.stringify({ mode: 'accepted', ...receipt }, null, 2));
  } catch (error) {
    console.error(`Publish failed for context ${plan.context}. Check ROC before resending.`);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
