# Developer Module Agent Guidelines

Read [`WebUI/AGENTS.md`](../../../../AGENTS.md) and root [`AGENTS.md`](../../../../../AGENTS.md). Rules here apply to `WebUI/src/main/ts/developer/**`.

## Workbench Detail Editor Invariants

1. **Shared editor frame**: Every object detail panel MUST use `DeveloperObjectEditor` and `useDeveloperDetailActive(true)` (auto-collapses the shell's right context rail).
2. **Create-wizard separation**: Panels with `isNew` create mode keep `DeveloperCreateWizardShell` in a separate early return with `{saveRow}` inside wizard step 2. In edit mode, pass `{saveRow}` (or action toolbar) to `DeveloperObjectEditor`'s `toolbar` prop — never duplicate `{saveRow}` or `developer-*-detail-title` inside tab bodies.
3. **Gate `title` on loaded `detail`**: Pass `title={detail ? ... : undefined}` (or `!loading && detail ? ... : undefined`) so loading and fetch-error states do not render `developer-*-detail-title`.
4. **No 1-frame tab flash**: Derive the default tab directly from `detail` when the default depends on loaded data rather than switching tabs inside `useEffect`.
5. **Dual-list association pickers**: Multi-select association lists (e.g. Slots, Roles, Communities) use `DeveloperSlushBucket`, preserving existing checkbox `data-testid`s and `aria-label`s.
6. **i18n**: All tab and slush-bucket chrome strings live in `messages.ts` (`perc.ui.developer@…`).

## Testing Tabbed Detail Panels

- `DeveloperObjectEditor` keeps inactive tab panels mounted with HTML `hidden` so unsaved state and refs persist across tab switches.
- jsdom refuses focus inside `[hidden]` and `getByRole()` / Playwright `.toBeVisible()` ignore `[hidden]` subtrees: always click `developer-<prefix>-tab-<id>` before interacting with or asserting focus/visibility in a non-default tab, and wrap async post-save focus assertions in `waitFor(...)`.
