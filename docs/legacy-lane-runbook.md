# Anonymous ("legacy") lane for the paid AI routes

Since 2026-12-03 (commit 3a9fe8d, migration `008_server_usage.sql`) the routes
`/api/transform`, `/api/generate-image`, `/api/suggest` and `/api/sync-recipe`
identify the caller from the Supabase sign-in token and enforce the plan in the
database. App versions released before that date send no token:

| Client | Sends a token |
|---|---|
| Website, Android (Play) app | yes (live site) |
| iOS 1.0.2 (build 13) and later | yes |
| iOS 1.0 (build 9), iOS 1.0.1 (build 12) | no |

Requests with **no token** go through the legacy lane. It is open on purpose,
only so those iPhone versions keep working until their users update.

## What limits it

Enforced inside Postgres (`public.usage_begin`), so the limits are the same
whichever server instance handles a request. Per 24 hours:

| Kind | Per address | Everyone together |
|---|---|---|
| Recipe transformation | 5 | 60 |
| Image | 8 | 90 |
| Suggestions | 8 | 80 |
| Ingredient re-sync | 10 | 100 |

Addresses are stored hashed. A request that sends a token that is not valid is
refused (401); it never falls back to this lane. Headers such as User-Agent or
Origin and body fields are ignored — there is nothing a caller can claim to get in.

## How to see who still uses it

Supabase → SQL Editor (aggregates only):

```sql
select date_trunc('day', created_at)::date as day,
       kind,
       count(*) filter (where user_id is not null and status = 'committed') as signed_in,
       count(*) filter (where user_id is null     and status = 'committed') as legacy
from public.usage_events
where created_at > now() - interval '21 days'
group by 1, 2 order by 1 desc, 2;
```

`legacy` is old iPhone versions (plus the odd browser tab left open since before
the change). It cannot tell 1.0 from 1.0.1, and it says nothing about people who
have the old app installed but did not use it that day. App Store Connect →
Analytics → app version shows installed-version adoption.

## How to close it (needs Kim's approval first)

No deploy is needed. Supabase → SQL Editor:

```sql
update public.usage_settings set legacy_lane = false where id;
select legacy_lane from public.usage_settings;   -- expect: false
```

Effect: any request without a token gets `401 {"code":"auth_required"}` and no
AI call is made. iPhone users on 1.0 / 1.0.1 cannot create recipes, images or
suggestions until they update; signed-in web, Android and iOS 1.0.2+ users are
unaffected.

## How to verify closure

1. The select above returns `false`.
2. This must return `legacy_closed` and insert nothing:
   ```sql
   select public.usage_begin(gen_random_uuid(), null, 'ip:selftest', 'suggest');
   ```
3. From a terminal (no token, cannot reach a paid provider once closed):
   `curl -s -X POST https://old2new.app/api/suggest -H 'content-type: application/json' -d '{"mealType":"Dinner"}'`
   → `401` with `"code":"auth_required"`.
4. The usage query above shows no new `legacy` rows afterwards.

## How to reopen

```sql
update public.usage_settings set legacy_lane = true where id;
```
