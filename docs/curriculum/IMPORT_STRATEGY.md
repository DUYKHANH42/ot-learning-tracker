# Proposed curriculum import strategy (not executed)

This document describes a future user-approved import. No Supabase connection, SQL, database write, or import was performed for this preparation.

## Preconditions and explicit choices

1. Confirm the Phase 10.6 migration is fully applied and its validator passes in the intended environment. If staging is partial, stop and resolve that separately before curriculum import.
2. Sign in as the learner whose roadmap will own the imported rows. Derive every `user_id` from the authenticated session; do not put a user UUID in the dataset.
3. Ask the learner whether to attach the curriculum to an existing roadmap or create a new roadmap. Read existing roadmap/phase/week data first; never overwrite, delete, reorder, or reclassify legacy records automatically.
4. Map each of the six competency domains to an explicit existing, same-owner `skills.id`. If one or more domains have no suitable Skill, pause for approval before creating any Skill rows. Do not assume IDs or equate a target level with `skills.current_level`.
5. Confirm whether to create the 96 expected evidence requirement rows and 24 milestone target rows. They are plans only, but are persistent user-owned records.

## Parent-to-child ID mapping

Use the stable `definition_key` values in the JSON as source keys. Before the first write, generate UUIDs for the chosen owner and persist a local import manifest mapping:

`definition_key → database UUID`

Create IDs for the roadmap, each phase, month, week, learning item, evidence requirement, milestone, and milestone requirement. Persist the manifest before writes and retain it for safe resume. Never add manifest IDs or user IDs to the shared curriculum source file.

Recommended insertion order:

1. Roadmap (existing selected roadmap or newly approved one).
2. Seven phases, all with allowed initial `status='planned'` and requested phase order/month bounds.
3. Twenty-four `curriculum_months`, resolving each `phase_id`; serialize arrays as readable Markdown in the existing TEXT fields.
4. Ninety-six `weeks`, using phase-local `week_number` from `phase_week_number`, their resolved `phase_id`, `month_id`, `objectives`, `deliverables`, and allowed initial `status='planned'`. Leave dates null unless the learner explicitly supplies a start schedule. Do not touch legacy weeks.
5. 288 `learning_items`, three per new week, with the exact allowed `item_type`, `content_markdown`, `estimated_minutes`, resolved `week_id`, and initial `status='planned'`.
6. 288 `learning_item_competencies`, after the learner confirms the six domain-to-Skill ID map. Insert `target_level` as the curriculum target only; do not update `skills.current_level`, `assessment_note`, or `last_assessed_at`.
7. 96 `evidence_requirements`, each attached to its planned practical learning item. Do not create rows in `evidence` or `evidence_requirement_evidence`.
8. 24 `milestones`, each linked to its month and phase, with no status value. Add one `milestone_requirements` row per milestone targeting the mapped final-week practical `learning_item_id`; set the other target FKs and `minimum_level` to NULL.

Do not create `labs`, `learning_item_labs`, `reviews`, `study_sessions`, `skill_assessments`, or `skill_assessment_evidence` during curriculum import. Those records represent actual learner activity, review, or assessment history.

## Duplicate prevention and safe resume

- Use the persisted manifest’s same UUIDs on retry. Use authenticated owner-scoped `INSERT`, never a broad upsert that can replace user edits or progress.
- If an insert reports a primary-key conflict, fetch that exact ID under the current owner’s RLS and compare its expected parent/definition fields. Treat an exact prior import as already present; abort on ownership or content mismatch. Do not update the row automatically.
- Before starting, perform an owner-scoped read-only collision review by roadmap, phase order/title, month number, phase-local week number, and parent. Because the current schema has no `definition_key`/import-batch column and weeks/items have no complete natural unique key, ambiguous matches must be resolved by the learner. Do not claim global idempotency if the manifest is unavailable.
- Supabase client requests are not a single transaction. Import parent-first in small batches, record each successful definition key in the manifest, stop at first error, and resume only after re-reading persisted rows. Do not automatically delete prior successful inserts as rollback.
- Preserve user edits. On retry, exact IDs can be re-read; a changed row is a conflict for review, not something to overwrite.

## RLS and ownership

Use the existing authenticated Supabase client only. Set `user_id` from the current Auth user on every personal-table insert. The existing owner-scoped RLS and Phase 10.6 same-owner composite FKs must reject cross-user or cross-parent links. Do not use `service_role`, disable RLS, or broaden grants.

## Current limitations to resolve before import

- The current application schema stores phases, weeks, and learning items as personal roadmap/progress records; it has no separate shared curriculum-definition tables. Importing converts these definitions into planned tasks owned by the learner.
- The database has no competency-domain table or `definition_key` column. The explicit skill mapping and local manifest are necessary for linking and retry safety.
- The current schema has no bulk atomic import API. Partial insert sets are possible; the manifest and read-before-resume checks limit risk but do not make the import atomic.
- No learner start date is provided; all curriculum dates remain unset. Month ordering uses `month_number`; week ordering uses per-phase `week_number` while the global curriculum week remains a source-only key.
