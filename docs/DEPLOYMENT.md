
# DEPLOYMENT GUIDE

## Architecture

Frontend:
React + TypeScript + Vite

Database:
Supabase PostgreSQL

Authentication:
Supabase Auth

File Storage:
Supabase Storage

Hosting:
Cloudflare Pages

Source:
GitHub

## Deployment Principles

- Use static frontend hosting.
- Avoid a dedicated backend server.
- Store persistent data in Supabase.
- Keep evidence storage private.
- Use environment variables.
- Never commit secrets.

## Environment Variables

VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=

Only use the public anon/publishable key in the frontend.

Never expose the service-role key.

## Deployment Steps

1. Create GitHub repository.
2. Create Supabase project.
3. Apply SQL migrations.
4. Configure authentication.
5. Create private evidence bucket.
6. Configure storage policies.
7. Add environment variables.
8. Deploy Vite frontend to Cloudflare Pages.
9. Configure authentication redirect URLs.
10. Test the deployed application.

## Free Tier Considerations

Free hosting and database plans have quotas and may change.

Check official provider documentation before deployment.

Do not assume free services provide permanent unlimited storage.

## Backup

At least once a week:

- Export database records as JSON.
- Download evidence files.
- Store backups outside the hosting provider.
- Keep at least two copies.

Test restore every few months.

## Privacy

Do not upload:

- Customer personal information.
- Payment data.
- Passwords.
- API keys.
- Internal company logs.
- Confidential workplace screenshots.

Use synthetic data or redacted examples.
