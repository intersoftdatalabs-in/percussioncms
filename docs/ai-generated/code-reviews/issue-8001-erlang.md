## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The settings flow can discard edits, erase unrelated configuration, and leave iframe URL changes unapplied. All 14 focused tests pass, but they do not cover these integration scenarios.

Full review comments:

- [P2] Seed fallback widgets before updating their settings — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w2/WebUI/src/main/ts/dashboard/Dashboard.tsx:402-403
  When the dashboard GET returns an empty configuration, Dashboard renders DEFAULT_GADGETS, but `updateWidget` still updates the empty `config.widgets` array. Its config change triggers Dashboard's synchronization effect, which restores DEFAULT_GADGETS and immediately discards the settings just saved. Initialize the configuration with the rendered fallback widgets before applying the update.

- [P2] Preserve settings outside the editable schema — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w2/WebUI/src/main/ts/dashboard/Dashboard.tsx:403-403
  For a configured widget, saving replaces its entire settings object with only the schema fields. Existing props such as Activity's `durationType` or widget `refreshInterval` are silently discarded when Dashboard rebuilds tiles from the updated config; editing an Activity title can therefore change its reporting window from weeks to days. Preserve non-editable settings when constructing the update.

- [P2] Represent cleared fields explicitly in saved settings — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w2/WebUI/src/main/ts/dashboard/GadgetSettingsModal.tsx:145-147
  When settings are managed only in local gadget state, clearing an existing title, path, or site and saving has no effect: blank fields are omitted here, and `handleSaveGadgetSettings` merges the result over the old props. This also occurs when the configuration GET fails and `updateWidget` is a no-op. Emit an explicit reset value and remove the corresponding old prop so users can restore gadget defaults.

- [P2] Apply iframe URL changes to the mounted widget — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w2/WebUI/src/main/ts/dashboard/GadgetSettingsModal.tsx:94-97
  Saving the new URL field changes the iframe widget's `src` prop, but `IframeWidget` only uses that prop to initialize `draft` and `active` via `useState`. Because the tile remains mounted with the same key, neither the embedded page nor its URL input changes after Save. Synchronize the widget's sanitized active URL with prop changes, or route this setting through its existing URL-apply behavior.
