
# DEVELOPMENT ROADMAP

Build one milestone at a time.

Do not proceed until the current milestone passes its acceptance checks.

## MILESTONE 0 — Project Setup

- Inspect existing repository.
- Create React + TypeScript + Vite.
- Configure project structure.
- Create environment example.
- Create basic responsive layout.
- Add README.

Acceptance:
- App runs locally.
- TypeScript works.
- Production build succeeds.

## MILESTONE 1 — Database and Authentication

- Configure Supabase.
- Create database migrations.
- Configure RLS.
- Configure private storage.
- Implement sign in and sign out.

Acceptance:
- Authentication works.
- Unauthenticated users cannot access private data.
- RLS is verified.

## MILESTONE 2 — Roadmap

- Create phases.
- Create weeks.
- Create learning items.
- Edit objectives.
- Update statuses.

Acceptance:
- Roadmap data persists after reload.

## MILESTONE 3 — Study Journal

- Create study sessions.
- Edit sessions.
- Delete sessions.
- Add notes.
- Track actual study duration.
- Link sessions to roadmap.

Acceptance:
- Study history persists correctly.

## MILESTONE 4 — Labs and Reviews

- Create lab records.
- Save expected and actual results.
- Save failed experiments.
- Create review records.
- Schedule future reviews.

Acceptance:
- Lab and review records persist.

## MILESTONE 5 — Evidence Vault

- Upload files.
- Download files.
- Delete files.
- Link files to learning activities.
- Validate size and file types.

Acceptance:
- Evidence is private and accessible after re-login.

## MILESTONE 6 — Skill Tracker

- Create skill categories.
- Assess skill levels.
- Add assessment notes.
- Link evidence.
- Display skill progress.

Acceptance:
- Skills are not automatically marked mastered.

## MILESTONE 7 — Reports and Backup

- Export JSON.
- Export Markdown.
- Export evidence manifest.
- Implement import preview.
- Implement restore.

Acceptance:
- Backup can be restored without silent overwriting.

## MILESTONE 8 — Deployment

- Configure production environment.
- Deploy frontend.
- Verify authentication redirects.
- Test database access.
- Test evidence uploads.
- Test backup and restore.

Acceptance:
- Application works in production.
- Data persists.
- Evidence remains private.

## IMPORTANT

Do not add unnecessary features.

Do not add AI tutor, social network, push notifications, or paid services without approval.
