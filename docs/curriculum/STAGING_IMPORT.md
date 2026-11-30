# Staging curriculum import preparation

This is an operator guide for the 24-month curriculum importer. **Preparation only:** no Supabase connection or database write was performed while creating this artifact.

## Month 01 lesson-content refresh

The 12 completed Month 01 lessons use existing `learning_items` rows from `STAGING_LEARNING_ITEM_ID_MAP.json`. Their Markdown belongs in the existing nullable `learning_items.content_markdown` TEXT column defined by the original schema; no migration is needed for this content-only update. This path is separate from the full 288-item curriculum importer below.

The dedicated script is pinned to the same staging project and does not read `.env.local`:

```powershell
node .\scripts\import-month01-content-staging.mjs --validate-local
node .\scripts\import-month01-content-staging.mjs --plan
node .\scripts\import-month01-content-staging.mjs --apply
```

`--validate-local` checks the curriculum and all 12 staging-map entries without network access. `--plan` signs in as the mapped staging learner, rechecks the existing IDs and owner/phase/week relationships, and reports what would change without writing. `--apply` repeats those checks, requires typing the exact staging confirmation shown by the script, and conditionally updates only `content_markdown` on the 12 mapped rows. It never inserts or deletes rows and does not change item IDs, parents, titles, durations, statuses, study records, or evidence. References from the curriculum catalog are appended to the stored Markdown.

Supply `SUPABASE_STAGING_ANON_KEY` through a local secret manager/environment, never a service-role key. The learner password is entered through hidden terminal input. The staging owner recorded in the map must match the authenticated learner. The mapping is marked verified at import time, not freshly checked; the live plan/apply checks are required.

The local resume manifest is stored outside the repository at `~/.ot-learning-tracker/month01-staging-content-manifest.json`. It records the source fingerprint and hashes of prior/target Markdown, not credentials or lesson plaintext. A rerun skips content already equal to the imported version and can resume after an interrupted request. If the source changes, or a row's content has changed since the import, the script stops instead of overwriting it. Preserve the manifest for a safe retry and review conflicts manually.

If staging does not expose the existing `content_markdown` column or a required owner-scoped operation, stop; do not apply a migration or broaden permissions as part of this task. The repository's original staging schema already defines the column.

### Password sign-in diagnostics

For a `sb_publishable_` key only, the importer removes the exact Supabase-client default `Authorization: Bearer <project-key>` from the password-token request. It retains the `apikey` header and leaves any other Authorization value untouched. This follows the installed SDK's rule that publishable keys are not Bearer tokens.

The importer reports only the sign-in error name/message, nested cause name/message/code, HTTP status when available, and non-secret request shape (argument types, option names, body type/presence, and signal state). It never logs request bodies, passwords, API keys, access/refresh tokens, or authorization header values. `network_error` means fetch rejected before receiving an HTTP response; `http_authentication_error` means Supabase Auth returned HTTP 401/403. A 401 from the project root or another endpoint does not establish the status of the password sign-in request itself.

## Target and safeguards

The script is hard-pinned to staging project `ot-learning-tracker-staging`, ID `kocihpymaazddfvcvmwt`, URL `https://kocihpymaazddfvcvmwt.supabase.co`. It does not read `.env.local`, uses no production URL, and requires `SUPABASE_STAGING_ANON_KEY` plus an interactive learner sign-in. Never supply a `service_role` key. The learner password is entered without terminal echo; the Supabase session is not persisted. Each personal row receives the authenticated user ID and is subject to authenticated RLS and the migration's same-owner foreign keys.

The local resume manifest is stored outside the repository at `~/.ot-learning-tracker/staging-curriculum-manifest.json` (Windows resolves `~` to the current user's profile). It includes the staging project ID, authenticated learner UID, dataset hash, chosen roadmap, six Skill IDs, and generated database IDs. Keep it private and back it up securely if an import is interrupted. Do not add it to Git or share it. Deleting it after a partial import removes the safe resume mapping; do not delete it to “retry.”

## Preconditions

1. Confirm manually that the SQL staging preflight identified this exact staging project and contains no production learning data.
2. Apply the approved original schema and Phase 10.6 migrations to staging only, then run the approved Phase 10.6 validator manually and resolve all failures. This importer does not apply SQL or infer RLS/catalog state.
3. Confirm authenticated `SELECT` and `INSERT` privileges exist for the required tables. The importer tests table/column visibility and fails closed on a permission/schema error. Do not broaden grants to make it pass without separate security review.
4. Sign in to the staging application and ensure the learner has a roadmap with no phases. The tool will only attach to an existing learner-owned roadmap; it does not create one. Choose a dedicated empty roadmap. It aborts if that roadmap already has phases, protecting legacy weeks and progress.
5. Ensure the same learner has six appropriate, existing, distinct Skill records, one for each domain below. The importer will not create Skills or guess their IDs.
6. Review the source dataset and import mapping. Curriculum targets are not learner assessments.

## Mapping and expected rows

The manifest maps the dataset's stable `definition_key` values to generated UUIDs. It also contains stable keys for each item/domain junction (`Wxx-T::domain_key`, etc.) and milestone requirement (`MR-MSxx`). UUIDs are written to the local manifest before the first database insert.

| Source definitions | Database mapping | Planned rows |
|---|---|---:|
| 7 phase definitions | Existing `roadmaps` parent + `phases` (`status='planned'`) | 7 |
| 24 months | `curriculum_months`; source arrays serialized as Markdown text | 24 |
| 96 weekly plans | `weeks`; `week_number=phase_week_number`, `month_id` resolved, `status='planned'`; dates null | 96 |
| 288 learning items | `learning_items`; content/minutes/item_type, `status='planned'` | 288 |
| 288 item competency mappings | `learning_item_competencies`; target levels are planned targets only | 288 |
| 96 expected output definitions | `evidence_requirements` attached to the source practical item; not Evidence | 96 |
| 24 monthly target definitions | `milestones` with target date from source; no status column | 24 |
| 24 milestone targets | `milestone_requirements` pointing to the source target learning item; other FKs and minimum level null | 24 |
| **Total** | Excludes the already existing selected roadmap | **847** |

For each of the six competency domains, the operator interactively selects an existing Skill from the authenticated user's RLS-visible Skill list. The selected IDs are verified by querying only `skills` rows whose `user_id` is the authenticated user. The source `target_level` maps to the junction's `target_level`; it never updates `skills.current_level`, `target_level`, or assessment fields.

The importer does **not** create Labs, `learning_item_labs`, Evidence files/records, evidence-to-requirement links, Reviews, Study Sessions, Skill Assessments, or completion states. Lab instructions stay as curriculum learning-item content. Evidence requirements and milestones remain planned definitions without an achieved status.

## Run: preflight first

From the repository root in PowerShell, use a staging anon/publishable key supplied through a local secret manager or another method that does not place the value in shell history. Do not read `.env.local` or paste credentials into chat. Then run:

First, optional offline validation can check the dataset and existing manifest without credentials or database access:

```powershell
node .\scripts\import-curriculum-staging.mjs --validate-local
```

```powershell
node .\scripts\import-curriculum-staging.mjs
```

This preflight authenticates the learner, verifies the saved roadmap and six Skill IDs against that owner's RLS-visible rows when a manifest already exists, checks required columns/read access, and checks that the selected roadmap has no unexpected phases. On a first run only, it asks the learner to choose a roadmap and Skills. It prints IDs in the local terminal and row counts. It does not create a manifest or write application-table rows. Supabase Auth sign-in may create a session and update routine authentication metadata. A successful preflight is necessary but does not itself prove the Phase 10.6 RLS catalog policies; run the approved SQL validator in staging separately.

On a resume, each `.maybeSingle()` lookup is handled as a nullable object: `data: null` means the manifest ID is not yet present, while an object must match the complete expected payload. Empty arrays are never treated as a found row. The importer also verifies each required same-owner parent relationship before inserting a child row and reports progress by table. If the process or network stops, rerun with the same manifest; rows committed before a lost response are found by their stable manifest IDs and compared without being overwritten. For an existing manifest, the saved roadmap and Skill map are reused and revalidated, so they need not be selected again.

## Execute only after separate explicit approval

After reviewing preflight output and obtaining approval to write staging data, rerun:

```powershell
node .\scripts\import-curriculum-staging.mjs --import
```

The script repeats preflight, then requires typing the exact phrase `IMPORT kocihpymaazddfvcvmwt`. It never connects to another project. It inserts one row at a time in parent-first order: phases, months, weeks, learning items, competency links, evidence requirements, milestones, then milestone requirements. Each successful insert is verified and checkpointed in the local manifest. Inserts are ordinary authenticated `INSERT`s, not upserts. Existing rows are only read and compared by their manifest IDs; differing rows stop the run without update/delete.

## Partial import and duplicate handling

The database does not provide an atomic multi-table curriculum import. If an operation fails, preserve the manifest and all successful rows. Review the exact error and staging state, resolve the underlying issue, then rerun with the same source file, learner, roadmap, Skill mapping, and manifest. Exact manifest rows are verified and skipped; missing rows are inserted. Any mismatch, changed dataset, changed owner/roadmap/Skill mapping, unexpected phase, or duplicate conflict stops for manual review. Never manually delete successful rows to restart. If records exist but the manifest is missing, select an empty roadmap and stop for manual reconciliation; the script intentionally will not guess which records belong to this curriculum.

## Post-import verification

Use the same authenticated learner session/staging SQL Editor to confirm owner-scoped counts for the selected roadmap and its imported phase IDs:

- 7 phases; 24 curriculum months; 96 weeks; 288 learning items.
- 288 competency mappings; 96 evidence requirements; 24 milestones; 24 milestone requirements.
- All imported phases/weeks/learning items have `status='planned'`.
- All rows have the learner's `user_id`; each week month matches its phase and owner; all selected Skill FKs belong to that learner.
- No new `labs`, `evidence`, `evidence_requirement_evidence`, `reviews`, `study_sessions`, `skill_assessments`, or `skill_assessment_evidence` rows were created.
- Open the roadmap in the app and check phase/week/item display and timezone-independent ordering. Curriculum source global week keys are not imported as `weeks.week_number`.

Do not run any verification query against production. Keep the manifest until counts, relationships, and application display have been reviewed.

## Limitations

- This is a sequence of authenticated REST inserts, not an atomic transaction. Manifest checkpoints enable cautious resume but do not roll back partial data.
- PostgREST cannot establish catalog-level RLS flags/policy definitions; the approved staging SQL validator and independent ACL checks remain prerequisites.
- The source schema has no `definition_key` column. The manifest is the only mapping from curriculum source keys to imported IDs.
- The existing application models phases/weeks/items as user-owned learning records. Their planned status is intentional, but the application has no separate global curriculum-definition layer.
