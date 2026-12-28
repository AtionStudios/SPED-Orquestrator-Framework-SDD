---
name: sped-postgres
description: PostgreSQL and Supabase schema design, migrations, indexes, RLS, and query tuning. Use when creating or changing tables, writing SQL or policies, or fixing a slow query.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# PostgreSQL & Supabase

Changing a schema is a SPED **Hard Stop**: show the migration, its locks, and its rollback, then wait for approval.

## Schema
- Follow the existing naming. For new schemas: `snake_case`, plural tables, no reserved words.
- Default types: `timestamptz`, `text` with a `CHECK`, `numeric` for money, `bigint` identity or UUIDv7 keys (random UUIDv4 keys fragment large indexes).
- Put invariants in the database: `NOT NULL`, `UNIQUE`, `CHECK`, foreign keys with a deliberate `ON DELETE`.
- Use `jsonb` only for data with no fixed shape. Anything you filter or join on deserves a column.

## Indexes & Queries
- Postgres does not index foreign keys automatically. Add the index when you join on or delete through them.
- Order composite indexes by equality columns, then range or sort. Consider partial indexes for skewed filters, GIN for `jsonb` and full text, and BRIN for huge append-only tables.
- Tune from evidence: `EXPLAIN (ANALYZE, BUFFERS)` on realistic data, before and after. `ANALYZE` executes the statement, so wrap writes in a transaction and roll back.
- Page by key (`WHERE id > $1 ORDER BY id LIMIT n`), not by a large `OFFSET`.

## Safe Migrations
- Never edit a migration that has already run. Add a new one.
- Expand, backfill in batches, then contract. Do not rename or drop a column that running code still uses.
- Set `lock_timeout`. Create indexes on live tables with `CREATE INDEX CONCURRENTLY`, outside a transaction.
- Add constraints as `NOT VALID`, then `VALIDATE CONSTRAINT`.

## RLS & Supabase
- Enable RLS on every table in an exposed schema, and write a policy per operation. `UPDATE` needs both `USING` and `WITH CHECK`.
- Write `(select auth.uid())` so it runs once per query, and index the columns used in policies.
- Never authorize from `user_metadata`: users can edit it. Never ship the service role key to a client.
- `SECURITY DEFINER` functions need `SET search_path = ''`, qualified names, and restricted `EXECUTE`.
- Views bypass RLS unless created with `security_invoker = true`.

## Verify
Apply the migration to a clean database and to a copy with data. Test each policy as the owner, as another user, and as an anonymous user.
