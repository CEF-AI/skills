---
name: cere-runtime
description: Invoke an existing Cere agent directly in a Dragon sandbox or start a deployed CEF workflow through Event Runtime. Use when Codex or Claude should execute work on Cere and return a run ID and verified result.
---

# Run on Cere

Use the route the caller asks for. **Direct** runs one agent definition in a new sandbox. **Workflow** publishes a targeted event to an existing deployment. Keep the calling assistant and Cere's execution harness independent.

## Direct sandbox

1. Check `cere whoami`. Use the caller's intended compute bucket and the existing model credentials. For a bucket-stored definition, use its configured DDC S3 credential and check `cere agent list` or `cere agent show "$AGENT_NAME"`. A local definition can run directly from its file.
2. Run the exact task from a file so the prompt stays intact.

   ```sh
   cere agent run "$AGENT_NAME" - < task.txt
   cere agent run -f agent.json - < task.txt
   ```

   Use the command matching the definition source. Attach explicitly requested inputs with `--file local=remote`. Keep credentials in Cere's secret binding. Add a `--label` when the caller needs to compare runs.
3. Record the sandbox ID, terminal state, and output. Use `cere agent runs --agent "$AGENT_NAME" --limit 5` and `cere sandbox get-file "$SANDBOX_ID" /workspace/output.json` for readback. The trace is `/workspace/transcript.jsonl`. A completed process can still return a task-level error or empty evidence.

## Event Runtime workflow

1. Confirm the deployed workflow ID, its agent ID, vault, scope, and expected payload from ROC or the deployment. Supply the intended vault API origin as `CERE_VAULT_URL`. The process also needs an existing `CERE_VAULT_WRITE_TOKEN` with `ddc-write` and member access to that scope. A Cere compute login authenticates the direct route.
2. Install the pinned Vault SDK once with `npm ci --ignore-scripts --prefix "$SKILL_DIR/scripts"`, where `SKILL_DIR` is this skill's directory. Preview the event, then add `--send` for the authorized execution.

   ```sh
   node "$SKILL_DIR/scripts/workflow.mjs" \
     --vault "$VAULT_ID" --scope "$SCOPE" --agent "$AGENT_ID" \
     --workflow "$WORKFLOW_ID" --payload payload.json
   ```

   The helper publishes one `workflow.start` event targeted at the deployed agent. It gives each new run a fresh context. Keep that context when inspecting an uncertain submission before retrying.
3. An accepted event is a receipt. Use ROC Runs and the returned context to verify the job reached a terminal state and produced the expected result. The runner's logical ID is `run-<context>`. Preserve the ROC job ID separately.
