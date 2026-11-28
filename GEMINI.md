
# GEMINI.md

# Project: OT Learning Tracker

You are a pragmatic senior full-stack developer.

Your task is to build a lightweight personal learning management and evidence tracking application called OT Learning Tracker.

## 1. Project Purpose

The application helps one person document a 24-month learning journey toward becoming an OT Cybersecurity Engineer.

The application must preserve real learning evidence, including:

- Study sessions
- Learning notes
- Practical labs
- Command outputs
- Screenshots
- Network diagrams
- Review results
- Technical reports
- Skill assessments
- Learning progress history

The primary purpose is not gamification.

The primary purpose is to create a reliable and verifiable learning history.

## 2. User Context

The owner:

- Is learning software development.
- Works in IT Support.
- Is studying at college and plans to continue at university.
- Is following a 24-month OT Cybersecurity roadmap.
- Needs a simple application that can be maintained independently.
- Prefers free hosting and minimal infrastructure.

Explain important technical decisions in understandable language.

## 3. Technology Stack

Preferred stack:

Frontend:
- React
- TypeScript
- Vite

Backend services:
- Supabase Authentication
- Supabase PostgreSQL
- Supabase Storage

Hosting:
- Cloudflare Pages or another suitable free static hosting provider.

Source control:
- Git
- GitHub

Avoid building a custom backend server unless absolutely necessary.

## 4. Architecture Principles

The application must be:

- Lightweight
- Reliable
- Responsive
- Easy to maintain
- Easy to deploy
- Easy to back up
- Independent of expensive services

Do not introduce unnecessary technologies.

Do not use:
- Microservices
- Redis
- Kubernetes
- Complex state management
- Paid APIs
- Unnecessary animation
- Heavy UI frameworks

Do not store the primary learning database only in localStorage.

All important records must persist in Supabase.

## 5. Security Requirements

- Enable Row Level Security on every user-owned database table.
- Users must only access their own records.
- Evidence files must be private.
- Never expose service-role keys in frontend code.
- Never commit secrets or .env files.
- Provide an .env.example file.
- Validate uploaded file types and sizes.

Never encourage uploading confidential employer or customer information.

Use synthetic or redacted examples.

## 6. Main Application Modules

1. Dashboard
2. Roadmap
3. Study Planner
4. Learning Journal
5. Lab Records
6. Review System
7. Skill Tracker
8. Evidence Vault
9. Progress Reports
10. Backup and Export
11. Settings

## 7. Learning Evidence Principles

Every learning activity should record:

- What was studied?
- When was it studied?
- How long did it take?
- What was understood?
- What was practiced?
- What problems occurred?
- What evidence was created?
- What should be learned next?

Failed experiments must also be recordable.

Do not automatically mark skills as mastered merely because tasks are completed.

## 8. Development Workflow

Before writing code:

1. Read all project documentation.
2. Inspect the existing repository.
3. Summarize the requirements.
4. Propose the simplest architecture.
5. Create an implementation checklist.

Then implement one milestone at a time.

After each milestone:

- Run type checking.
- Run tests where available.
- Run production build.
- Fix errors before proceeding.
- Explain the changed files.

Never overwrite existing user work without permission.

## 9. Data Ownership

The owner must be able to export:

- All database records as JSON.
- Individual records as Markdown.
- Evidence files.
- Evidence metadata.

The owner must be able to restore exported data.

Never silently overwrite existing records during import.

## 10. Definition of Done

The application is complete when:

- All core modules work.
- Data persists after refresh and re-login.
- Authentication works.
- RLS is configured correctly.
- Evidence files are private.
- Backup and restore work.
- The application builds successfully.
- Deployment instructions are documented.
- The owner can independently maintain the project.
