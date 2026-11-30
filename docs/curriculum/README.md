# 24-Month International OT Cybersecurity Curriculum

**Status:** review draft; curriculum definitions only. No database import was performed. The 288-item structure is present, but the lessons are **not** complete or ready as a full self-study program; see the measured [content QC report](./CONTENT_QC_REPORT.md).

The structured source is [`ot-cybersecurity-24-month-curriculum.json`](./ot-cybersecurity-24-month-curriculum.json). It contains 7 phases, 24 months, 96 four-week plans, 288 learning-item definitions, 96 future evidence requirements, and 24 milestone targets.

## Data dictionary

| JSON entity/field | Meaning | Existing schema mapping |
|---|---|---|
| `phases[]` | Seven ordered curriculum phases with month bounds | `public.phases`: `title`, `phase_order`, `description`, `start_month`, `end_month`; importer supplies authenticated `user_id`, selected/created `roadmap_id`, and allowed initial `status='planned'` |
| `months[]` | Monthly learning definition, objectives, knowledge, outcomes, deliverables, references | Phase 10.6 `public.curriculum_months`; arrays must serialize to newline-delimited Markdown/text for the existing TEXT columns. Importer supplies generated `id`, authenticated `user_id`, and resolved `phase_id` |
| `weeks[]` | Weekly objective, output, criteria, source-only global key, and phase-local week number | `public.weeks`: importer supplies `user_id`, `phase_id`, `title`, `week_number=phase_week_number`, `objectives`, `deliverables`, initial `status='planned'`; Phase 10.6 `month_id` points to the resolved month. No legacy week is updated or guessed |
| `weeks[].learning_items[]` | One theory, one practical, and one documentation plan per week; content and minutes | `public.learning_items`: `title`, `content_markdown`, `estimated_minutes`, allowed `item_type`, `week_id`, authenticated `user_id`, initial `status='planned'` |
| `learning_items[].competencies[]` | Domain label and target level for planned study | Phase 10.6 `public.learning_item_competencies`: `learning_item_id`, `skill_id`, `target_level` (1–4), `mapping_note`, authenticated `user_id`. Schema stores a Skill FK, not a domain key; user must map approved domain labels to owned Skill IDs before import |
| `evidence_requirement_definition` | Expected future artifact and acceptance criteria | Phase 10.6 `public.evidence_requirements`, attached through `learning_item_id`; importer supplies generated IDs and owner. This is not an Evidence record or proof of completion |
| `months[].milestone_target` | Monthly target, criteria, and a source pointer to the final practical item | Phase 10.6 `public.milestones` plus a `milestone_requirements` row targeting that resolved learning item. Milestones have no status column; do not add one |
| `definition_key` | Stable key within this curriculum version, such as `W01-P` or `ER-W01` | Import manifest only; no such column exists in the database |
| `references` / `reference_ids` | Source identifiers in [`REFERENCES.md`](./REFERENCES.md) | No reference table or URL column exists in the current schema; preserve source links in item/month `content_markdown` during an import if they must appear in-app |

## Existing schema limits

- Phases, weeks, and learning items are **user-owned application records**, not separate global curriculum-definition tables. Importing them creates planned work in the selected user’s roadmap. This dataset itself remains user-neutral and contains no learner progress.
- `curriculum_months.objectives`, `core_knowledge`, `expected_outcomes`, and `monthly_deliverables` are TEXT, not arrays. Preserve their structure as Markdown bullets or headings.
- `weeks.week_number` is displayed and sorted by the current UI within phase context. This curriculum uses phase-local values: 1–12 in phases 1–6 and 1–24 in phase 7. `curriculum_week_number` is only a source key and is not inserted as `week_number`.
- The database has no curriculum domain table. Competency links need an explicit mapping from the six labels here to existing user-owned `skills.id` values. Do not assume IDs or silently create Skills.
- `labs` is a table of actual planned/in-progress/completed lab activity records. Curriculum lab instructions therefore stay in `learning_items.content_markdown`; no `labs` or `learning_item_labs` activity records are generated.
- Evidence requirements describe expected work. No `evidence`, `evidence_requirement_evidence`, `study_sessions`, `reviews`, or `skill_assessments` rows/files are present in this dataset.
- Existing `skills.current_level=0` continues to mean not assessed. Planned competency `target_level` does not alter it.

## Competency domains and levels

The JSON includes the six requested domains and the approved target scale: L1 Understand, L2 Apply, L3 Analyze, L4 Engineer. Each learning item has a target mapping. These are planned learning targets, never learner-achievement values.

## Workload

Every week is planned for 510 minutes (8.5 hours): 153 theory minutes, 255 practical minutes, and 102 documentation minutes. This is a target allocation only, not actual time or completion data. The practical instructions require a disposable VM, local simulator, fictional design, or supplied synthetic/offline data; they prohibit active work against a real plant or production controller.

## Week 01 self-study start

Week 01 is expanded into an executable starter lab rather than a broad one-line task. It specifies the host prerequisites, official Ubuntu Server image, Hyper-V or VirtualBox setup paths, guest resource allocation, disconnected virtual networking, read-only Windows/Linux inventory commands, expected observations, snapshot restore check, fallback for a host that cannot safely run a VM, and two sanitized host-side Markdown deliverables. Its newly added installation, hypervisor, and local inventory references are listed by ID in [`REFERENCES.md`](./REFERENCES.md). The VM-only checks must be marked deferred when using the host-only fallback; they must not be reported as passed.

## App content architecture and current limits

The Roadmap Learning Item reader loads the curriculum JSON as read-only definition content and displays it alongside the selected authenticated Learning Item record. It does not write curriculum content into learner status or activity. Because the existing schema has no `definition_key` column and no authorized database IDs are available in this repository, the current association is a conservative runtime match on unique exact title and planned duration. Items that do not match exactly are not offered a lesson link. This is a compatibility bridge, not durable identity; a reviewed additive key/relationship design is needed before production-scale content release.

The catalog currently has no separate structured Vietnamese explanations, glossary, technical notes, full case study, or complete assessment answer explanations for most items. Do not consider an item complete based only on text existing in `content_markdown`. The generated [content inventory](./CONTENT_INVENTORY.json) keeps every definition key and leaves database IDs null; the [QC report](./CONTENT_QC_REPORT.md) records missing sections item by item.
