# Pre-push local code review — PR #7568 (issue #7546)

Scope: new `PSTemplateVersion` + `PSTemplateVersionHistory` (data),
new `PSTemplateVersionRecorder` (save/delete hook), `PSAssemblyService`
save/delete call sites + `isNewTemplate`/`savedVersion` helpers, 18 new
tests, new `product-docs/8.2/admin/template-versioning.md`. Base: origin/main.
Persona: Erlang Shen (strict, independent of implementer).

## Static gate

Author evidence: `mkd-code-review --machine-only` 0 findings; full `system`
`clean install` BUILD SUCCESS, Tests run: 3262, Failures: 0. Checks: all green.

## Erlang this-run verdict: LGTM

- Hook is strictly best-effort: `recordSave`/`recordDelete` swallow all
  failures (debug-logged); save/delete outcome can never break from versioning.
- `recordDelete` captures name/GUID before `session.remove` — correct order.
- `savedVersion` prefers the post-flush managed copy, falls back to pre-save —
  read-only use of the optimistic-lock `@Version` (no force-bump, no pre-merge
  nulling — no depoyer/Hibernate anti-patterns).
- `PSTemplateVersion.capture` degrades per-field (`toXML`/slots/bindings each
  guarded); `getTemplate()` unguarded but any throw is caught by the
  `recordSave` outer guard, so the save still succeeds.
- Revision-number caveat (Hibernate seeds `@Version` at 0; create and first
  update can share revision 1) and REQUIRES_NEW-survives-rollback audit-row
  timing are both documented on the recorder with canonical sequencing
  deferred to the durable-store follow-on — recorded Codex [P2] disposition,
  non-blocking, consistent with the existing inline audit pattern.
- Tests are behavioral (snapshot content, DESN codes, actor/revision rows,
  monotonicity, no-op/never-throw paths); copyright headers correct.
- Product-docs page added and linked; issue stays open with residuals #7569 /
  #7570 already filed for the follow-on slices.

Findings: none blocking. Non-blocking notes: revision numbering is not
gap-free by design in this slice (documented; follow-on owns sequencing).
