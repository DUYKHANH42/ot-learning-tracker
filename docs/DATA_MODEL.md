
# DATABASE DESIGN

Database: Supabase PostgreSQL

Every user-owned table must have:

- id
- user_id
- created_at
- updated_at

Every user-owned table must use Row Level Security.

## 1. profiles

- id
- display_name
- timezone
- created_at
- updated_at

## 2. roadmaps

- id
- user_id
- title
- description
- start_date
- target_end_date
- is_active

## 3. phases

- id
- user_id
- roadmap_id
- title
- phase_order
- description
- start_month
- end_month
- status

## 4. weeks

- id
- user_id
- phase_id
- week_number
- title
- objectives
- deliverables
- start_date
- end_date
- status

## 5. learning_items

- id
- user_id
- week_id
- title
- content_markdown
- estimated_minutes
- status

## 6. study_sessions

- id
- user_id
- learning_item_id
- phase_id
- week_id
- title
- studied_at
- duration_minutes
- what_learned
- blockers
- next_action
- evidence_level

## 7. labs

- id
- user_id
- phase_id
- week_id
- title
- objective
- lab_date
- environment
- tools
- prerequisites
- steps
- expected_result
- actual_result
- troubleshooting
- lessons_learned
- status
- evidence_level

## 8. reviews

- id
- user_id
- phase_id
- week_id
- title
- reviewed_at
- score
- max_score
- weak_areas
- reflection
- next_review_at

## 9. skills

- id
- user_id
- name
- category
- description
- current_level
- target_level
- assessment_note
- last_assessed_at

## 10. evidence

- id
- user_id
- study_session_id
- lab_id
- review_id
- skill_id
- file_name
- mime_type
- file_size
- storage_path
- description
- created_at

## Storage

Use a private Supabase Storage bucket:

learning-evidence

Storage path:

user_uuid/evidence_uuid/filename

## Security

- Enable RLS on every user-owned table.
- Only authenticated owners can access their own records.
- Private storage only.
- Storage policies must verify the authenticated user UUID.
- Never expose service-role credentials.
- Validate that referenced records belong to the same user.

## Constraints

Status values:

- planned
- in_progress
- completed
- verified

Evidence level:

0 to 4

Duration:

Must be zero or greater.

Add indexes for user_id and frequently filtered date and relationship fields.
