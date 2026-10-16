# Teable Integration Guide

## ⚠️ Critical Rules

1. **Server Actions Only**: Wrap all Teable calls in `"use server"` functions
2. **SQL for Queries**: Use `sqlQuery()` with `dbTableName` and `dbFieldName` from schema
3. **Field IDs for Writes**: Use `fldXXX` IDs when creating/updating records
4. **Double Quotes**: All SQL identifiers must use double quotes: `"schema"."table"`, `"field"`, aliases like `as "total"`. Link columns keep the case of the name they were created with (usually `"__fk_fldXXX"`); an unquoted identifier is lower-cased by PostgreSQL and fails with `column "__fk_fldxxx" does not exist`
5. **No cross-table JOIN**: Each SQL query can only access ONE table. Query separately, join in JS
6. **Error resilience**: `sqlQuery()` throws on failure. Single-query pages let it throw (ErrorReporter catches it). Multi-query pages (dashboards) must use `Promise.allSettled` so one failed query doesn't crash the whole page — show error UI for failed sections, not silent empty data
7. **Rate limit (10 req/sec)**: For read-heavy / public pages, prefer Next.js ISR (see "ISR for read-heavy pages" below) to keep API calls flat under traffic spikes

## Quick Start

```typescript
// Server Action
"use server";
import { sqlQuery, createRecord, signAttachments, safeParseJson } from '@/lib/teable';

// Query (use dbTableName/dbFieldName from schema)
export async function getUsers() {
  const { rows } = await sqlQuery('bseXXX', 
    `SELECT "__id", "fld_name", "fld_status" FROM "bseXXX"."tbl_users" WHERE "fld_status" = 'Active' LIMIT 100`
  );
  return rows;
}

// Aggregation (no LIMIT needed; use COUNT("__id") not COUNT(*); always quote aliases)
export async function getStats() {
  const { rows } = await sqlQuery('bseXXX',
    `SELECT COUNT("__id") as "total", COALESCE(SUM(CAST("fld_amount" AS numeric)), 0) as "sum" FROM "bseXXX"."tbl_orders"`
  );
  return rows[0];
}

// Create (use field IDs)
export async function addUser(name: string) {
  return createRecord('tblXXX', { fldName: name, fldStatus: 'Active' });
}
```

## SQL Reference

| Rule | Example |
|------|---------|
| Table name | `"bseXXX"."tbl_users"` (from `dbTableName`) |
| Field name | `"fld_name"` (from `dbFieldName`) |
| Record ID | `"__id"` |
| String value | `'Active'` (single quotes) |
| Always add | `LIMIT 100` for non-aggregate queries |
| Aggregation | `COUNT("__id")` not `COUNT(*)`, always `COALESCE(SUM(...), 0)` |
| Aliases | Always double-quote: `as "total"`, `as "cnt"` |
| Number arithmetic | `CAST("fld" AS numeric)` for SUM/AVG |

### Field Type → SQL

| Type | SQL Usage |
|------|-----------|
| text | `"fld_name" = 'value'` |
| number | `CAST("fld_amount" AS numeric)` for SUM/AVG |
| checkbox | `"fld_done" = true` |
| singleSelect | `"fld_status" = 'Active'` |
| multipleSelect | `"fld_tags" @> '["tag1"]'` |
| date | `"fld_date" > '2024-01-01'` |
| attachment | Parse JSON, use `signAttachments()` |

### Link Field (Important!)

Single-value links have **two columns**: JSON (`dbFieldName`) and FK (`options.foreignKeyName`). Read the FK name from the field instead of constructing it, and note that only the side owning the foreign key holds the linked record id: there `foreignKeyName` is `__fk_<fieldId>`. On the inverse side of a two-way one-one link `foreignKeyName` is `__id` — that is the row's **own** id, so filtering it by the linked record id returns the wrong rows; read the linked id from the JSON column instead, or query the owning table and join in application code.

| Type | JSON Column | FK Column |
|------|-------------|-----------|
| Single (ManyOne/OneOne) | `{"id":"recXXX","title":"..."}` | `options.foreignKeyName` = `recXXX` when it is `"__fk_fldXXX"`; `"__id"` on the inverse side is the row's own id, not the linked one |
| Multi (OneMany/ManyMany) | `[{"id":".."},{}]` | N/A (use JSON) |

Filter a single-value link through the FK column of the side that owns it, quoted like every other identifier:

```sql
-- ✅ SELECT "__id", "fld_name" FROM "bseXXX"."tbl_tasks" WHERE "__fk_fldProject" = 'recXXX' LIMIT 100
-- ❌ WHERE __fk_fldProject = 'recXXX'   → PostgreSQL lower-cases the written name →
--    error: column "__fk_fldproject" does not exist
```

**⚠️ Cross-table JOIN is NOT allowed — each SQL query can only access one table.** Use FK column to get the linked record ID, then query the other table separately and join in application code:

```typescript
// ✅ CORRECT: Separate queries + application-side join
const { rows: tasks } = await sqlQuery('bseXXX',
  `SELECT "__id", "fld_name", "__fk_fldProject" FROM "bseXXX"."tbl_tasks" LIMIT 100`
);
const { rows: projects } = await sqlQuery('bseXXX',
  `SELECT "__id", "fld_name" FROM "bseXXX"."tbl_projects" LIMIT 100`
);
const projMap = new Map(projects.map(p => [p.__id, p.fld_name]));
const result = tasks.map(t => ({
  ...t,
  project_name: projMap.get(t.__fk_fldProject) || null,
}));
```

```sql
-- ❌ WRONG: Cross-table JOIN causes "permission denied" error
SELECT t.*, p."fld_name" FROM "bseXXX"."tbl_tasks" t
LEFT JOIN "bseXXX"."tbl_projects" p ON p."__id" = t."__fk_fldProject";
```

**Multi-value links (use JSON within the same table):**
```sql
SELECT * FROM "bseXXX"."tbl_projects" WHERE "fld_tasks"::jsonb @> '[{"id":"recXXX"}]';
SELECT "fld_name", jsonb_array_length("fld_tasks"::jsonb) as "cnt" FROM "bseXXX"."tbl_projects";
```

### User Field

User fields: `{ id, title, email? }`. Check `isMultipleCellValue` for single vs multi.

```sql
-- Single user
SELECT "fld_assignee"::jsonb->>'id' as "user_id", "fld_assignee"::jsonb->>'title' as "user_name"
FROM "bseXXX"."tbl_tasks";

-- Multi user: check contains
SELECT * FROM "bseXXX"."tbl_tasks" WHERE "fld_members"::jsonb @> '[{"id":"usrXXX"}]';
```

## Attachments

Batch ALL attachments in ONE request:

```typescript
const { rows } = await sqlQuery(baseId, `SELECT "__id", "fld_files" FROM "bseXXX"."tbl_docs" LIMIT 50`);

// Collect all attachments (use safeParseJson from above)
const all = rows.flatMap(row => {
  const files = safeParseJson(row.fld_files) || [];
  return files.map((f: any) => ({ ...f, rowId: row.__id }));
});

// Sign once
const signed = await signAttachments(baseId, all);
```

## Write Operations

Use field IDs (`fldXXX`), not `dbFieldName`:

```typescript
await createRecord('tblXXX', { fldName: 'Task', fldStatus: 'Pending' });
await updateRecord('tblXXX', 'recXXX', { fldStatus: 'Done' });
await deleteRecord('tblXXX', 'recXXX');
```

| Type | Format |
|------|--------|
| Text | `"value"` |
| Number | `123.45` |
| Checkbox | `true` / `false` |
| Date | `"2024-01-15T00:00:00.000Z"` |
| Select | `"Option"` or `["A", "B"]` |
| User/Link | `["usrXXX"]` / `["recXXX"]` |

## ⚠️ Common Mistakes

### 1. Wrong field name
```sql
-- ❌ SELECT "Access Key" FROM ...     (uses 'name' with spaces)
-- ✅ SELECT "Access_Key" FROM ...     (uses 'dbFieldName')
```

### 2. Missing quotes
```sql
-- ❌ SELECT fld_name FROM bseXXX.users
-- ✅ SELECT "fld_name" FROM "bseXXX"."users"

-- ❌ SELECT "__id" FROM "bseXXX"."tbl_tasks" WHERE __fk_fldXxxYyy = 'recXXX'
--     PostgreSQL lower-cases the unquoted identifier → column "__fk_fldxxxyyy" does not exist
--     (names that only use lower case, like __fk_fldproject, happen to work, so this
--      breaks only the link fields whose field id contains upper-case letters)
-- ✅ SELECT "__id" FROM "bseXXX"."tbl_tasks" WHERE "__fk_fldXxxYyy" = 'recXXX'
```

### 3. Reserved words (must quote)
`"Group"`, `"Order"`, `"User"`, `"Date"`, `"Name"`, `"Status"`, `"Type"`, `"Key"`

### 4. Alias without quotes
```sql
-- ❌ SELECT "Group" as group FROM ...
-- ✅ SELECT "Group" as "group_name" FROM ...
```

### 5. Quote rule
- **Double quotes** `"..."` → identifiers (tables, fields, aliases)
- **Single quotes** `'...'` → string values

### 6. JSON field parsing
JSON fields (User, Link, Attachment) may be string OR already-parsed object. Always use safe parse:

```typescript
import { safeParseJson } from '@/lib/teable';

const user = safeParseJson(row.fld_assignee);
const attachments = safeParseJson(row.fld_files) || [];
```

### 7. COUNT(*) → use COUNT("__id")
```sql
-- ❌ COUNT(*)              (may cause permission issues)
-- ✅ COUNT("__id")         (explicit column reference)
```

### 8. Promise.all with raw sqlQuery
```typescript
// ❌ Promise.all + sqlQuery → one failure crashes all
await Promise.all([sqlQuery(...), sqlQuery(...), sqlQuery(...)]);

// ✅ Promise.allSettled → each query independent, check .status
const results = await Promise.allSettled([sqlQuery(...), sqlQuery(...), sqlQuery(...)]);
```

### 9. Silently swallowing errors
```typescript
// ❌ safeSqlQuery hides errors — user never knows something is broken
async function safeSqlQuery(sql: string) {
  try { return await sqlQuery(BASE_ID, sql); }
  catch { return { rows: [] }; }  // errors invisible!
}

// ✅ Promise.allSettled — errors are captured and shown in UI
const results = await Promise.allSettled([...]);
// results[i].status === "rejected" → show error message in that section
```

## Schema Files

`schema/table-{id}.json` contains:
- `dbTableName`: Use in SQL (e.g., `"bseXXX"."tbl_xxx"`)
- `fields[].dbFieldName`: Column name for SQL
- `fields[].id`: Field ID for write operations
- `fields[].isMultipleCellValue`: true = multi-value (link/user)
- `fields[].options.foreignKeyName`: FK column for single-value link (e.g., `"__fk_fldXXX"`)

## Runtime

Keep `<ErrorReporter />` in `app/layout.tsx`.

## Teable Resources Context

### Current Teable Project

- Project ID: `bsefETWqluitbiLBUXL`
- Use this `baseId` for any API that requires a project identifier

### Teable Resources Schema

All Teable table schemas are stored as JSON files under the `schema/` directory of this project.

Available tables (id → name → schema file):

- `tbl0oIOUtM4JS37qz7y` → Quad — Doctrinal References → `schema/table-tbl0oIOUtM4JS37qz7y.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0oIOUtM4JS37qz7y"`)
- `tblZTiTUCCgTcSRFMtn` → African Union — Doctrinal References → `schema/table-tblZTiTUCCgTcSRFMtn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZTiTUCCgTcSRFMtn"`)
- `tblZRqLl8NUQwMArRoY` → Mission Conductor — Success → `schema/table-tblZRqLl8NUQwMArRoY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZRqLl8NUQwMArRoY"`)
- `tblLiz8oApiw0JaOIXN` → Pacific Islands Forum — Doctrinal References → `schema/table-tblLiz8oApiw0JaOIXN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLiz8oApiw0JaOIXN"`)
- `tblWOL2ANagY18ok33J` → ATT&CK Tactics → `schema/table-tblWOL2ANagY18ok33J.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWOL2ANagY18ok33J"`)
- `tblCaGNWmLnCdwQPak1` → Alliance of Sahel States — Doctrinal References → `schema/table-tblCaGNWmLnCdwQPak1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCaGNWmLnCdwQPak1"`)
- `tblykODe2J0l8XcGjA5` → RCEP — Doctrinal References → `schema/table-tblykODe2J0l8XcGjA5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblykODe2J0l8XcGjA5"`)
- `tbl8MZatXyrf8ADoN4C` → Browser Collector — Success → `schema/table-tbl8MZatXyrf8ADoN4C.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8MZatXyrf8ADoN4C"`)
- `tblVOjTLH3w3A5wQcBz` → Browser Collector — Failure → `schema/table-tblVOjTLH3w3A5wQcBz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVOjTLH3w3A5wQcBz"`)
- `tblfoKmu39YJ89aDFlP` → Signal Monitor — Success → `schema/table-tblfoKmu39YJ89aDFlP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfoKmu39YJ89aDFlP"`)
- `tbl11tJNYW7yX3qX4XL` → Signal Monitor — Failure → `schema/table-tbl11tJNYW7yX3qX4XL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl11tJNYW7yX3qX4XL"`)
- `tblgBlsmljhogM2HmRc` → Entity Discovery — Success → `schema/table-tblgBlsmljhogM2HmRc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgBlsmljhogM2HmRc"`)
- `tbl8w5dtrJxFZoGDPy0` → Entity Discovery — Failure → `schema/table-tbl8w5dtrJxFZoGDPy0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8w5dtrJxFZoGDPy0"`)
- `tbl2VUl6Lr2XU5K4puj` → Validation Agent — Success → `schema/table-tbl2VUl6Lr2XU5K4puj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2VUl6Lr2XU5K4puj"`)
- `tblvw7e97baXS4bhLds` → Validation Agent — Failure → `schema/table-tblvw7e97baXS4bhLds.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvw7e97baXS4bhLds"`)
- `tblSWYvCE9xRsGCawME` → DISARM Phases → `schema/table-tblSWYvCE9xRsGCawME.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSWYvCE9xRsGCawME"`)
- `tblsHsdQTzOj2MTDdND` → Entity Research Agent — Success → `schema/table-tblsHsdQTzOj2MTDdND.json` (SQL: `"bsefETWqluitbiLBUXL"."tblsHsdQTzOj2MTDdND"`)
- `tblDE5KRSXpMWyvyF6G` → Entity Research Agent — Failure → `schema/table-tblDE5KRSXpMWyvyF6G.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDE5KRSXpMWyvyF6G"`)
- `tblRaBxZQXjaRDTTbWR` → Artifact Extraction Agent — Success → `schema/table-tblRaBxZQXjaRDTTbWR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRaBxZQXjaRDTTbWR"`)
- `tblqYqtkw1YK9u6kz8s` → Artifact Extraction Agent — Failure → `schema/table-tblqYqtkw1YK9u6kz8s.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqYqtkw1YK9u6kz8s"`)
- `tbl8AwoT3Khob4oEhiJ` → DISARM Tactics → `schema/table-tbl8AwoT3Khob4oEhiJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8AwoT3Khob4oEhiJ"`)
- `tblWtYhhfm0IH8ctH7I` → DISARM Techniques (Red) → `schema/table-tblWtYhhfm0IH8ctH7I.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWtYhhfm0IH8ctH7I"`)
- `tblYSi2WIqAasC8nPTz` → DISARM Countermeasures (Blue) → `schema/table-tblYSi2WIqAasC8nPTz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYSi2WIqAasC8nPTz"`)
- `tbl9LnBm5u9b0EuQx7z` → Local Reasoning Agent — Failure → `schema/table-tbl9LnBm5u9b0EuQx7z.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9LnBm5u9b0EuQx7z"`)
- `tblO0ikyvQIV4CoYSWh` → Technical Analysis Agent — Success → `schema/table-tblO0ikyvQIV4CoYSWh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO0ikyvQIV4CoYSWh"`)
- `tblId34Nj3fuegcXfsK` → QA/QC Agent — Success → `schema/table-tblId34Nj3fuegcXfsK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblId34Nj3fuegcXfsK"`)
- `tblPSTDB5LcRlWHbzEW` → Technical Analysis Agent — Failure → `schema/table-tblPSTDB5LcRlWHbzEW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPSTDB5LcRlWHbzEW"`)
- `tblZUaIAgQCGrwhPNw8` → QA/QC Agent — Failure → `schema/table-tblZUaIAgQCGrwhPNw8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZUaIAgQCGrwhPNw8"`)
- `tblfi4HjzZPtyegFzH4` → Sentiment Analysis Agent — Failure → `schema/table-tblfi4HjzZPtyegFzH4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfi4HjzZPtyegFzH4"`)
- `tbljqaPHGQdH2LWkQuX` → Chad — Information Environment → `schema/table-tbljqaPHGQdH2LWkQuX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljqaPHGQdH2LWkQuX"`)
- `tblDYKAg4v3iWBagWRw` → GRIDICON Maintenance Artifacts → `schema/table-tblDYKAg4v3iWBagWRw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDYKAg4v3iWBagWRw"`)
- `tblNfsQgboig5wNAgDW` → ATT&CK Mitigations → `schema/table-tblNfsQgboig5wNAgDW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNfsQgboig5wNAgDW"`)
- `tblht9HOAFIUUFPjcxi` → Christmas Island — Information Environment → `schema/table-tblht9HOAFIUUFPjcxi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblht9HOAFIUUFPjcxi"`)
- `tblPpPJN8IlC53U9pi0` → Curaçao — Information Environment → `schema/table-tblPpPJN8IlC53U9pi0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPpPJN8IlC53U9pi0"`)
- `tblpVU34iF37FmzMsQW` → Denmark — Information Environment → `schema/table-tblpVU34iF37FmzMsQW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpVU34iF37FmzMsQW"`)
- `tblXrpMg0fnTKCt4Hyd` → Algeria — Official Sources → `schema/table-tblXrpMg0fnTKCt4Hyd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXrpMg0fnTKCt4Hyd"`)
- `tblVyR3a2oOXouZI8jQ` → Albania — Official Sources → `schema/table-tblVyR3a2oOXouZI8jQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVyR3a2oOXouZI8jQ"`)
- `tblre30g4HpizpxlglM` → Antigua and Barbuda — Official Sources → `schema/table-tblre30g4HpizpxlglM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblre30g4HpizpxlglM"`)
- `tblW2WXUXLVZl3r5iYO` → Aruba — Official Sources → `schema/table-tblW2WXUXLVZl3r5iYO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblW2WXUXLVZl3r5iYO"`)
- `tbltfbuikcHYwyK74XR` → Austria — Official Sources → `schema/table-tbltfbuikcHYwyK74XR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltfbuikcHYwyK74XR"`)
- `tblaCAQ2MHol30bJ98I` → Azerbaijan — Official Sources → `schema/table-tblaCAQ2MHol30bJ98I.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaCAQ2MHol30bJ98I"`)
- `tbl3WKYrJdMmfEy15T9` → Bahamas — Official Sources → `schema/table-tbl3WKYrJdMmfEy15T9.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3WKYrJdMmfEy15T9"`)
- `tblocRWMjO9sGAyOd3A` → Bahrain — Official Sources → `schema/table-tblocRWMjO9sGAyOd3A.json` (SQL: `"bsefETWqluitbiLBUXL"."tblocRWMjO9sGAyOd3A"`)
- `tblBpQ9uQ38xN2kR9uU` → Bangladesh — Official Sources → `schema/table-tblBpQ9uQ38xN2kR9uU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBpQ9uQ38xN2kR9uU"`)
- `tbl7CzLv8AybwKe06qL` → Bermuda — Official Sources → `schema/table-tbl7CzLv8AybwKe06qL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7CzLv8AybwKe06qL"`)
- `tblezcjQKVQFy9zJOW6` → Bonaire, Sint Eustatius and Saba — Official Sources → `schema/table-tblezcjQKVQFy9zJOW6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblezcjQKVQFy9zJOW6"`)
- `tblyoxyGQYnnWLosFPT` → Botswana — Official Sources → `schema/table-tblyoxyGQYnnWLosFPT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyoxyGQYnnWLosFPT"`)
- `tbl6XPjEeHUEHUD929k` → Bouvet Island — Official Sources → `schema/table-tbl6XPjEeHUEHUD929k.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6XPjEeHUEHUD929k"`)
- `tblKyOLbpKw9pFGislN` → Burkina Faso — Official Sources → `schema/table-tblKyOLbpKw9pFGislN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKyOLbpKw9pFGislN"`)
- `tblDUl7mIe32CpjOvJP` → Burundi — Official Sources → `schema/table-tblDUl7mIe32CpjOvJP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDUl7mIe32CpjOvJP"`)
- `tbl2N8lXox4eB1XcsNb` → Cabo Verde — Official Sources → `schema/table-tbl2N8lXox4eB1XcsNb.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2N8lXox4eB1XcsNb"`)
- `tbltooeJPhNKl9BQSDC` → Cambodia — Official Sources → `schema/table-tbltooeJPhNKl9BQSDC.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltooeJPhNKl9BQSDC"`)
- `tblehQLKGAaxWZFgJXk` → Central African Republic — Official Sources → `schema/table-tblehQLKGAaxWZFgJXk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblehQLKGAaxWZFgJXk"`)
- `tblIfQI8IGy7kztFuOB` → Chad — Official Sources → `schema/table-tblIfQI8IGy7kztFuOB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIfQI8IGy7kztFuOB"`)
- `tblJosrzipzYBfTgbfP` → China — Official Sources → `schema/table-tblJosrzipzYBfTgbfP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJosrzipzYBfTgbfP"`)
- `tblQBvmnCtFBNhdD05k` → Christmas Island — Official Sources → `schema/table-tblQBvmnCtFBNhdD05k.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQBvmnCtFBNhdD05k"`)
- `tbl3yYdFgmMMkfMSbir` → Cocos (Keeling) Islands — Official Sources → `schema/table-tbl3yYdFgmMMkfMSbir.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3yYdFgmMMkfMSbir"`)
- `tbljjmgb72H1I586b94` → Curaçao — Official Sources → `schema/table-tbljjmgb72H1I586b94.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljjmgb72H1I586b94"`)
- `tbldPSxiAusbmONvQTR` → Democratic Republic of the Congo — Official Sources → `schema/table-tbldPSxiAusbmONvQTR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldPSxiAusbmONvQTR"`)
- `tbl3S1o0Zrf9VyKfZNr` → Djibouti — Official Sources → `schema/table-tbl3S1o0Zrf9VyKfZNr.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3S1o0Zrf9VyKfZNr"`)
- `tblSe36h4uGVzRiiKcX` → Dominican Republic — Official Sources → `schema/table-tblSe36h4uGVzRiiKcX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSe36h4uGVzRiiKcX"`)
- `tblFTdrsuQW4OffI5DE` → Ecuador — Official Sources → `schema/table-tblFTdrsuQW4OffI5DE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFTdrsuQW4OffI5DE"`)
- `tbl8KfaUnsxdkoyrFP1` → El Salvador — Official Sources → `schema/table-tbl8KfaUnsxdkoyrFP1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8KfaUnsxdkoyrFP1"`)
- `tblUj2wlUmXo61qXWhn` → Equatorial Guinea — Official Sources → `schema/table-tblUj2wlUmXo61qXWhn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUj2wlUmXo61qXWhn"`)
- `tblTwuZJJN4OQ999uvl` → Eritrea — Official Sources → `schema/table-tblTwuZJJN4OQ999uvl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTwuZJJN4OQ999uvl"`)
- `tbl6BncQF23dmwVWnac` → Eswatini — Official Sources → `schema/table-tbl6BncQF23dmwVWnac.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6BncQF23dmwVWnac"`)
- `tblofdGiTc9AGeElKc2` → Ethiopia — Official Sources → `schema/table-tblofdGiTc9AGeElKc2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblofdGiTc9AGeElKc2"`)
- `tblfd9zloOlKsZEwqzB` → Falkland Islands (Malvinas) — Official Sources → `schema/table-tblfd9zloOlKsZEwqzB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfd9zloOlKsZEwqzB"`)
- `tblR9Rua5FqUTYlds8y` → Guadeloupe — Official Sources → `schema/table-tblR9Rua5FqUTYlds8y.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR9Rua5FqUTYlds8y"`)
- `tblGnZrYnYZ5ilsY5Sw` → Faroe Islands — Official Sources → `schema/table-tblGnZrYnYZ5ilsY5Sw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGnZrYnYZ5ilsY5Sw"`)
- `tblWIdQhA35AqcabEMn` → Fiji — Official Sources → `schema/table-tblWIdQhA35AqcabEMn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWIdQhA35AqcabEMn"`)
- `tbl1GNkWv7HCbTEll2B` → France — Official Sources → `schema/table-tbl1GNkWv7HCbTEll2B.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1GNkWv7HCbTEll2B"`)
- `tbl6MZmwo5NP7VZ4AZ5` → French Polynesia — Official Sources → `schema/table-tbl6MZmwo5NP7VZ4AZ5.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6MZmwo5NP7VZ4AZ5"`)
- `tblDq1QdrMdOL09eX85` → French Guiana — Official Sources → `schema/table-tblDq1QdrMdOL09eX85.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDq1QdrMdOL09eX85"`)
- `tblcW5QbvSKmlfGjnYz` → French Southern Territories — Official Sources → `schema/table-tblcW5QbvSKmlfGjnYz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcW5QbvSKmlfGjnYz"`)
- `tbl3CJlSJXmvm9ejBVS` → Gabon — Official Sources → `schema/table-tbl3CJlSJXmvm9ejBVS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3CJlSJXmvm9ejBVS"`)
- `tblFl4PCzwrcKZWG47l` → Gambia — Official Sources → `schema/table-tblFl4PCzwrcKZWG47l.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFl4PCzwrcKZWG47l"`)
- `tbla9XeY6V5mAt9HPtD` → Georgia — Official Sources → `schema/table-tbla9XeY6V5mAt9HPtD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbla9XeY6V5mAt9HPtD"`)
- `tblenkirEYdUtfnfnvx` → Operational Contradictions → `schema/table-tblenkirEYdUtfnfnvx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblenkirEYdUtfnfnvx"`)
- `tblcZ5JjMcMn2H2aXBS` → Doctrinal Reference Directory → `schema/table-tblcZ5JjMcMn2H2aXBS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcZ5JjMcMn2H2aXBS"`)
- `tblhPv2PNnh456twpCI` → Greenland — Official Sources → `schema/table-tblhPv2PNnh456twpCI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhPv2PNnh456twpCI"`)
- `tblXaMjBFMOVRwVXejz` → Guam — Official Sources → `schema/table-tblXaMjBFMOVRwVXejz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXaMjBFMOVRwVXejz"`)
- `tblQ8mVjjCzHysJJlVn` → Guatemala — Official Sources → `schema/table-tblQ8mVjjCzHysJJlVn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ8mVjjCzHysJJlVn"`)
- `tbl3sDXVR14Re3OZSDD` → Guinea — Official Sources → `schema/table-tbl3sDXVR14Re3OZSDD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3sDXVR14Re3OZSDD"`)
- `tblD9DdwPO14HpwBI9n` → Guinea-Bissau — Official Sources → `schema/table-tblD9DdwPO14HpwBI9n.json` (SQL: `"bsefETWqluitbiLBUXL"."tblD9DdwPO14HpwBI9n"`)
- `tblqEx0QgiywJVfbzJK` → Haiti — Official Sources → `schema/table-tblqEx0QgiywJVfbzJK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqEx0QgiywJVfbzJK"`)
- `tblasWyZPsvKZ2SdiQO` → Holy See — Official Sources → `schema/table-tblasWyZPsvKZ2SdiQO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblasWyZPsvKZ2SdiQO"`)
- `tbllL9Ctn0c60R2EJ5N` → Honduras — Official Sources → `schema/table-tbllL9Ctn0c60R2EJ5N.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllL9Ctn0c60R2EJ5N"`)
- `tblG1qJu4j691OvW1ob` → Isle of Man — Official Sources → `schema/table-tblG1qJu4j691OvW1ob.json` (SQL: `"bsefETWqluitbiLBUXL"."tblG1qJu4j691OvW1ob"`)
- `tbl6qu5JVe5HxAQ6avG` → Jamaica — Official Sources → `schema/table-tbl6qu5JVe5HxAQ6avG.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6qu5JVe5HxAQ6avG"`)
- `tblLD0jo2wcUq9AnCai` → Japan — Official Sources → `schema/table-tblLD0jo2wcUq9AnCai.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLD0jo2wcUq9AnCai"`)
- `tblOmsP9voydZOwh9jR` → Kazakhstan — Official Sources → `schema/table-tblOmsP9voydZOwh9jR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOmsP9voydZOwh9jR"`)
- `tbljSkcJuy0Lp2Q2Y89` → Kiribati — Official Sources → `schema/table-tbljSkcJuy0Lp2Q2Y89.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljSkcJuy0Lp2Q2Y89"`)
- `tblHr7nEEfttt1I7oTH` → Kosovo — Official Sources → `schema/table-tblHr7nEEfttt1I7oTH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHr7nEEfttt1I7oTH"`)
- `tblCDWA5sAVZron4kO0` → Kuwait — Official Sources → `schema/table-tblCDWA5sAVZron4kO0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCDWA5sAVZron4kO0"`)
- `tblurbZmWcBsLrdEaXs` → Kyrgyzstan — Official Sources → `schema/table-tblurbZmWcBsLrdEaXs.json` (SQL: `"bsefETWqluitbiLBUXL"."tblurbZmWcBsLrdEaXs"`)
- `tblECRuJyNUCicVrihS` → Laos — Official Sources → `schema/table-tblECRuJyNUCicVrihS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblECRuJyNUCicVrihS"`)
- `tblY9phTJB9ujqA1ajo` → Latvia — Official Sources → `schema/table-tblY9phTJB9ujqA1ajo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblY9phTJB9ujqA1ajo"`)
- `tbloSuDVMySlhmjdxFM` → Libya — Official Sources → `schema/table-tbloSuDVMySlhmjdxFM.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloSuDVMySlhmjdxFM"`)
- `tbljMGDQLofDjjXvkZE` → Liechtenstein — Official Sources → `schema/table-tbljMGDQLofDjjXvkZE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljMGDQLofDjjXvkZE"`)
- `tblc8T0Fmf6lAHK07kd` → Lithuania — Official Sources → `schema/table-tblc8T0Fmf6lAHK07kd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblc8T0Fmf6lAHK07kd"`)
- `tblhgJ19g38RlPdGOoj` → Madagascar — Official Sources → `schema/table-tblhgJ19g38RlPdGOoj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhgJ19g38RlPdGOoj"`)
- `tbl81HsUrQ1dtoo1QgV` → Malawi — Official Sources → `schema/table-tbl81HsUrQ1dtoo1QgV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl81HsUrQ1dtoo1QgV"`)
- `tblIxnkjnSfDYrKmg2H` → Mali — Official Sources → `schema/table-tblIxnkjnSfDYrKmg2H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIxnkjnSfDYrKmg2H"`)
- `tblbiBnd8P2FSo2sg9l` → Malta — Official Sources → `schema/table-tblbiBnd8P2FSo2sg9l.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbiBnd8P2FSo2sg9l"`)
- `tblFEFGiwtDDHqCd4EQ` → Marshall Islands — Official Sources → `schema/table-tblFEFGiwtDDHqCd4EQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFEFGiwtDDHqCd4EQ"`)
- `tblmYCAdpcmeVxQ4zY0` → Martinique — Official Sources → `schema/table-tblmYCAdpcmeVxQ4zY0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmYCAdpcmeVxQ4zY0"`)
- `tblEKequlAGf0GaZX9Y` → Mauritania — Official Sources → `schema/table-tblEKequlAGf0GaZX9Y.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEKequlAGf0GaZX9Y"`)
- `tblI1tsJZcD76JMC7lv` → Mauritius — Official Sources → `schema/table-tblI1tsJZcD76JMC7lv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblI1tsJZcD76JMC7lv"`)
- `tbl8toNpBpfVflTQjb2` → Mayotte — Official Sources → `schema/table-tbl8toNpBpfVflTQjb2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8toNpBpfVflTQjb2"`)
- `tblbpJzF1eAQ9a2WKW8` → Mexico — Official Sources → `schema/table-tblbpJzF1eAQ9a2WKW8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbpJzF1eAQ9a2WKW8"`)
- `tbl8HDr3LyyhtOeproK` → Micronesia, Federated States of — Official Sources → `schema/table-tbl8HDr3LyyhtOeproK.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8HDr3LyyhtOeproK"`)
- `tblymLg3xfpZJhVZZFV` → Moldova — Official Sources → `schema/table-tblymLg3xfpZJhVZZFV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblymLg3xfpZJhVZZFV"`)
- `tblR6OeXULwQHyabwW6` → Monaco — Official Sources → `schema/table-tblR6OeXULwQHyabwW6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR6OeXULwQHyabwW6"`)
- `tbl9JDTgB3AxM3railL` → Mongolia — Official Sources → `schema/table-tbl9JDTgB3AxM3railL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9JDTgB3AxM3railL"`)
- `tbly2hanb5twuyDI6rk` → Montenegro — Official Sources → `schema/table-tbly2hanb5twuyDI6rk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbly2hanb5twuyDI6rk"`)
- `tblFVBhw8uh2PZWzZfO` → Montserrat — Official Sources → `schema/table-tblFVBhw8uh2PZWzZfO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFVBhw8uh2PZWzZfO"`)
- `tbl7I07dmzjBV31pkNj` → Mozambique — Official Sources → `schema/table-tbl7I07dmzjBV31pkNj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7I07dmzjBV31pkNj"`)
- `tblSSuf2JBhuYT02hqo` → Myanmar — Official Sources → `schema/table-tblSSuf2JBhuYT02hqo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSSuf2JBhuYT02hqo"`)
- `tblO4EsU2i0joKYZgoK` → Namibia — Official Sources → `schema/table-tblO4EsU2i0joKYZgoK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO4EsU2i0joKYZgoK"`)
- `tbl0Rb50NC05DvaOSPY` → Nauru — Official Sources → `schema/table-tbl0Rb50NC05DvaOSPY.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0Rb50NC05DvaOSPY"`)
- `tbluKddDJ0v6SscB0ba` → Nepal — Official Sources → `schema/table-tbluKddDJ0v6SscB0ba.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluKddDJ0v6SscB0ba"`)
- `tblUf7gMTnObFhhswlk` → New Caledonia — Official Sources → `schema/table-tblUf7gMTnObFhhswlk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUf7gMTnObFhhswlk"`)
- `tblRkNLayT2ofjX2yck` → New Zealand — Official Sources → `schema/table-tblRkNLayT2ofjX2yck.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRkNLayT2ofjX2yck"`)
- `tblH0wG0W5H0puZKnSO` → Nicaragua — Official Sources → `schema/table-tblH0wG0W5H0puZKnSO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblH0wG0W5H0puZKnSO"`)
- `tbljTqetf44n1QZ2auM` → Information Environment — Source Catalog → `schema/table-tbljTqetf44n1QZ2auM.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljTqetf44n1QZ2auM"`)
- `tblrwvVZhiogm57h4Vq` → Niger — Official Sources → `schema/table-tblrwvVZhiogm57h4Vq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrwvVZhiogm57h4Vq"`)
- `tblLXk6x7CATD92AaDU` → Nigeria — Official Sources → `schema/table-tblLXk6x7CATD92AaDU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLXk6x7CATD92AaDU"`)
- `tblD5x0rVd1AX9G4HLk` → Niue — Official Sources → `schema/table-tblD5x0rVd1AX9G4HLk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblD5x0rVd1AX9G4HLk"`)
- `tblLqyvHAL66LzrgXsM` → Norfolk Island — Official Sources → `schema/table-tblLqyvHAL66LzrgXsM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLqyvHAL66LzrgXsM"`)
- `tblYHcfcQTFYxAD7sUW` → North Korea — Official Sources → `schema/table-tblYHcfcQTFYxAD7sUW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYHcfcQTFYxAD7sUW"`)
- `tblQyMBCZFZkbxntKZ7` → Northern Mariana Islands — Official Sources → `schema/table-tblQyMBCZFZkbxntKZ7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQyMBCZFZkbxntKZ7"`)
- `tbldDkUE6IvPoKFmswl` → Pakistan — Official Sources → `schema/table-tbldDkUE6IvPoKFmswl.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldDkUE6IvPoKFmswl"`)
- `tbloXpJQL3076NG9UxN` → Palau — Official Sources → `schema/table-tbloXpJQL3076NG9UxN.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloXpJQL3076NG9UxN"`)
- `tbla52uU5ZFXJUotK6N` → Palestine — Official Sources → `schema/table-tbla52uU5ZFXJUotK6N.json` (SQL: `"bsefETWqluitbiLBUXL"."tbla52uU5ZFXJUotK6N"`)
- `tbl32zQcI834m5KOSI3` → Papua New Guinea — Official Sources → `schema/table-tbl32zQcI834m5KOSI3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl32zQcI834m5KOSI3"`)
- `tblwaeNgicN0cTz3RxC` → Paraguay — Official Sources → `schema/table-tblwaeNgicN0cTz3RxC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwaeNgicN0cTz3RxC"`)
- `tblraB0PhYb0EcDCXK2` → Pitcairn — Official Sources → `schema/table-tblraB0PhYb0EcDCXK2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblraB0PhYb0EcDCXK2"`)
- `tblwnDwgBFPKYYGQhK6` → Portugal — Official Sources → `schema/table-tblwnDwgBFPKYYGQhK6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwnDwgBFPKYYGQhK6"`)
- `tblro9KxNsmNqsksR1e` → Puerto Rico — Official Sources → `schema/table-tblro9KxNsmNqsksR1e.json` (SQL: `"bsefETWqluitbiLBUXL"."tblro9KxNsmNqsksR1e"`)
- `tblE4v1QTLKYYICtLET` → Republic of the Congo — Official Sources → `schema/table-tblE4v1QTLKYYICtLET.json` (SQL: `"bsefETWqluitbiLBUXL"."tblE4v1QTLKYYICtLET"`)
- `tblaXYUCb5PkiMfsBSd` → Romania — Official Sources → `schema/table-tblaXYUCb5PkiMfsBSd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaXYUCb5PkiMfsBSd"`)
- `tblYXKqPhPyOdbVSrNM` → Russia — Official Sources → `schema/table-tblYXKqPhPyOdbVSrNM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYXKqPhPyOdbVSrNM"`)
- `tblhsJSi2OcOi4nHqbr` → South Georgia and the South Sandwich Islands — Official Sources → `schema/table-tblhsJSi2OcOi4nHqbr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhsJSi2OcOi4nHqbr"`)
- `tbloze3PyGRbYZoK8oh` → Réunion — Official Sources → `schema/table-tbloze3PyGRbYZoK8oh.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloze3PyGRbYZoK8oh"`)
- `tblYa0M0jdivMltngZA` → Rwanda — Official Sources → `schema/table-tblYa0M0jdivMltngZA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYa0M0jdivMltngZA"`)
- `tblpTh2hUpazvBnCghx` → Saint Barthélemy — Official Sources → `schema/table-tblpTh2hUpazvBnCghx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpTh2hUpazvBnCghx"`)
- `tblKxWLmLFunmLcyMmP` → Saint Helena, Ascension and Tristan da Cunha — Official Sources → `schema/table-tblKxWLmLFunmLcyMmP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKxWLmLFunmLcyMmP"`)
- `tblecBzN0WHlW1AReg1` → Saint Kitts and Nevis — Official Sources → `schema/table-tblecBzN0WHlW1AReg1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblecBzN0WHlW1AReg1"`)
- `tblwtVvI1czFahFvC62` → Saint Martin (French part) — Official Sources → `schema/table-tblwtVvI1czFahFvC62.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwtVvI1czFahFvC62"`)
- `tblaO6uWli9clhG8Cri` → Saint Pierre and Miquelon — Official Sources → `schema/table-tblaO6uWli9clhG8Cri.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaO6uWli9clhG8Cri"`)
- `tblJIvBFkjUy3E9KlnX` → Saint Vincent and the Grenadines — Official Sources → `schema/table-tblJIvBFkjUy3E9KlnX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJIvBFkjUy3E9KlnX"`)
- `tbl3LWaVcX70J7Njj8a` → Samoa — Official Sources → `schema/table-tbl3LWaVcX70J7Njj8a.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3LWaVcX70J7Njj8a"`)
- `tblXfr7ElJZud4iTdQm` → San Marino — Official Sources → `schema/table-tblXfr7ElJZud4iTdQm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXfr7ElJZud4iTdQm"`)
- `tblGxgg5OG69yI4dKVR` → Sao Tome and Principe — Official Sources → `schema/table-tblGxgg5OG69yI4dKVR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGxgg5OG69yI4dKVR"`)
- `tbl2zPgDV0zWPPLoQ3A` → Côte d'Ivoire — Information Environment → `schema/table-tbl2zPgDV0zWPPLoQ3A.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2zPgDV0zWPPLoQ3A"`)
- `tblCA3Hi4JZEezSpnPI` → Democratic Republic of the Congo — Information Environment → `schema/table-tblCA3Hi4JZEezSpnPI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCA3Hi4JZEezSpnPI"`)
- `tblkKJTT4I0wtRozi1A` → Djibouti — Information Environment → `schema/table-tblkKJTT4I0wtRozi1A.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkKJTT4I0wtRozi1A"`)
- `tbl4OTfNIiyvySVvlAx` → Senegal — Official Sources → `schema/table-tbl4OTfNIiyvySVvlAx.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4OTfNIiyvySVvlAx"`)
- `tblppf6PpBabYCvDbcG` → Serbia — Official Sources → `schema/table-tblppf6PpBabYCvDbcG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblppf6PpBabYCvDbcG"`)
- `tblVYfPgeVPhPxMR1JD` → Sierra Leone — Official Sources → `schema/table-tblVYfPgeVPhPxMR1JD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVYfPgeVPhPxMR1JD"`)
- `tblQ0e2slKcFE24t5ci` → Sint Maarten (Dutch part) — Official Sources → `schema/table-tblQ0e2slKcFE24t5ci.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ0e2slKcFE24t5ci"`)
- `tblhbrmKcP3PbfL26aP` → Solomon Islands — Official Sources → `schema/table-tblhbrmKcP3PbfL26aP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhbrmKcP3PbfL26aP"`)
- `tbl6C6YAvRcFhKC55xc` → South Sudan — Official Sources → `schema/table-tbl6C6YAvRcFhKC55xc.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6C6YAvRcFhKC55xc"`)
- `tblBTzFdkfsqfkztZeN` → Sri Lanka — Official Sources → `schema/table-tblBTzFdkfsqfkztZeN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBTzFdkfsqfkztZeN"`)
- `tblDMqAr0EaCKNdTBEK` → Svalbard and Jan Mayen — Official Sources → `schema/table-tblDMqAr0EaCKNdTBEK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDMqAr0EaCKNdTBEK"`)
- `tblQROPPHrR4CAuffpX` → Syria — Official Sources → `schema/table-tblQROPPHrR4CAuffpX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQROPPHrR4CAuffpX"`)
- `tblHNdf5WWOpueUr5S4` → Tajikistan — Official Sources → `schema/table-tblHNdf5WWOpueUr5S4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHNdf5WWOpueUr5S4"`)
- `tblnB81H8L4FVScg0eF` → Thailand — Official Sources → `schema/table-tblnB81H8L4FVScg0eF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnB81H8L4FVScg0eF"`)
- `tbl7UPZ3eDYbk8wZr2T` → Information Environment — Agent Guide → `schema/table-tbl7UPZ3eDYbk8wZr2T.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7UPZ3eDYbk8wZr2T"`)
- `tblYmUF2I4QtLHp3ebR` → Togo — Official Sources → `schema/table-tblYmUF2I4QtLHp3ebR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYmUF2I4QtLHp3ebR"`)
- `tblmIZsdwpqg5HYekbt` → Tokelau — Official Sources → `schema/table-tblmIZsdwpqg5HYekbt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmIZsdwpqg5HYekbt"`)
- `tblaNXvUJL3rIy2JHbo` → Trinidad and Tobago — Official Sources → `schema/table-tblaNXvUJL3rIy2JHbo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaNXvUJL3rIy2JHbo"`)
- `tbl016hym758JR2VgX5` → Tunisia — Official Sources → `schema/table-tbl016hym758JR2VgX5.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl016hym758JR2VgX5"`)
- `tblJuD9N3rLLnbtoGW6` → Mission Conductor — Failure → `schema/table-tblJuD9N3rLLnbtoGW6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJuD9N3rLLnbtoGW6"`)
- `tbl9ptk4rvZgpZQ3vCf` → Turkmenistan — Official Sources → `schema/table-tbl9ptk4rvZgpZQ3vCf.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9ptk4rvZgpZQ3vCf"`)
- `tblwTmWt5d8vADmzZcA` → Tuvalu — Official Sources → `schema/table-tblwTmWt5d8vADmzZcA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwTmWt5d8vADmzZcA"`)
- `tblz6H8GVE19xVBYHGD` → Venezuela — Official Sources → `schema/table-tblz6H8GVE19xVBYHGD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblz6H8GVE19xVBYHGD"`)
- `tbl1Ngm6chuWBqjqiMy` → Uganda — Official Sources → `schema/table-tbl1Ngm6chuWBqjqiMy.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1Ngm6chuWBqjqiMy"`)
- `tblqjToAm5fQ9Hn1Lzr` → Türkiye — Official Sources → `schema/table-tblqjToAm5fQ9Hn1Lzr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqjToAm5fQ9Hn1Lzr"`)
- `tblUNWvFyU0j7WfVqSt` → United Arab Emirates — Official Sources → `schema/table-tblUNWvFyU0j7WfVqSt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUNWvFyU0j7WfVqSt"`)
- `tblHi4uzs4xuBVD9AnH` → United Kingdom — Official Sources → `schema/table-tblHi4uzs4xuBVD9AnH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHi4uzs4xuBVD9AnH"`)
- `tblWe5ibu1TTrl4YrmY` → United States — Official Sources → `schema/table-tblWe5ibu1TTrl4YrmY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWe5ibu1TTrl4YrmY"`)
- `tblQEU13MgriAi7Bwjt` → United States Minor Outlying Islands — Official Sources → `schema/table-tblQEU13MgriAi7Bwjt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQEU13MgriAi7Bwjt"`)
- `tblTpb1uaIDq8KVJUDP` → Uzbekistan — Official Sources → `schema/table-tblTpb1uaIDq8KVJUDP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTpb1uaIDq8KVJUDP"`)
- `tblQTNKyZckBdLBeWn0` → Uruguay — Official Sources → `schema/table-tblQTNKyZckBdLBeWn0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQTNKyZckBdLBeWn0"`)
- `tblYLKjJYplrdVILUmL` → Vanuatu — Official Sources → `schema/table-tblYLKjJYplrdVILUmL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYLKjJYplrdVILUmL"`)
- `tbleY537e1FuOK0GrsN` → Virgin Islands, British — Official Sources → `schema/table-tbleY537e1FuOK0GrsN.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleY537e1FuOK0GrsN"`)
- `tbleP15Er6S5GPsXLmj` → Virgin Islands, U.S. — Official Sources → `schema/table-tbleP15Er6S5GPsXLmj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleP15Er6S5GPsXLmj"`)
- `tbl2nJjpndG87yO3Qkt` → Wallis and Futuna — Official Sources → `schema/table-tbl2nJjpndG87yO3Qkt.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2nJjpndG87yO3Qkt"`)
- `tblGl36NrnTWId5w5lY` → Western Sahara — Official Sources → `schema/table-tblGl36NrnTWId5w5lY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGl36NrnTWId5w5lY"`)
- `tblPBPKX2iKkFhCNNp6` → Yemen — Official Sources → `schema/table-tblPBPKX2iKkFhCNNp6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPBPKX2iKkFhCNNp6"`)
- `tblQ3AluISLcscYW12r` → Zambia — Official Sources → `schema/table-tblQ3AluISLcscYW12r.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ3AluISLcscYW12r"`)
- `tblOF8bmn8GcrIolDvE` → Zimbabwe — Official Sources → `schema/table-tblOF8bmn8GcrIolDvE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOF8bmn8GcrIolDvE"`)
- `tbloFAV4boqYT8cBBC1` → Åland Islands — Official Sources → `schema/table-tbloFAV4boqYT8cBBC1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloFAV4boqYT8cBBC1"`)
- `tblGx2PxgIpkmlODjWr` → NATO — Official Sources → `schema/table-tblGx2PxgIpkmlODjWr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGx2PxgIpkmlODjWr"`)
- `tblcYSxkCfNnVevLcVp` → African Union — Official Sources → `schema/table-tblcYSxkCfNnVevLcVp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcYSxkCfNnVevLcVp"`)
- `tblQyiihy4hvKhOZPPH` → Alliance of Sahel States — Official Sources → `schema/table-tblQyiihy4hvKhOZPPH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQyiihy4hvKhOZPPH"`)
- `tbl7yaUx2sDTyIWVMXd` → APEC — Official Sources → `schema/table-tbl7yaUx2sDTyIWVMXd.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7yaUx2sDTyIWVMXd"`)
- `tblVi8nheNYMLrKHzZS` → Arab League — Official Sources → `schema/table-tblVi8nheNYMLrKHzZS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVi8nheNYMLrKHzZS"`)
- `tbl8b06rczvSTXAdrdl` → AUKUS — Official Sources → `schema/table-tbl8b06rczvSTXAdrdl.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8b06rczvSTXAdrdl"`)
- `tblExHYGGB1IlFFOWtI` → BIMSTEC — Official Sources → `schema/table-tblExHYGGB1IlFFOWtI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblExHYGGB1IlFFOWtI"`)
- `tblxaRpBv4239SHuXx5` → BRICS — Official Sources → `schema/table-tblxaRpBv4239SHuXx5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxaRpBv4239SHuXx5"`)
- `tbliOEcdxbrghkZUE41` → CARICOM — Official Sources → `schema/table-tbliOEcdxbrghkZUE41.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliOEcdxbrghkZUE41"`)
- `tblzSUXTyp0jXnDh3AM` → Council of Europe — Official Sources → `schema/table-tblzSUXTyp0jXnDh3AM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzSUXTyp0jXnDh3AM"`)
- `tblhwSRz34og8Up5yfV` → Commonwealth of Nations — Official Sources → `schema/table-tblhwSRz34og8Up5yfV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhwSRz34og8Up5yfV"`)
- `tblfyfGfyKHse9falUw` → CPTPP — Official Sources → `schema/table-tblfyfGfyKHse9falUw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfyfGfyKHse9falUw"`)
- `tblK2Gn40F2GpifYzGL` → ECOWAS — Official Sources → `schema/table-tblK2Gn40F2GpifYzGL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblK2Gn40F2GpifYzGL"`)
- `tble4PXVPeWzoAvJCZO` → Eurasian Economic Union — Official Sources → `schema/table-tble4PXVPeWzoAvJCZO.json` (SQL: `"bsefETWqluitbiLBUXL"."tble4PXVPeWzoAvJCZO"`)
- `tblUjHbfZzMB1bLjIu5` → Five Eyes — Official Sources → `schema/table-tblUjHbfZzMB1bLjIu5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUjHbfZzMB1bLjIu5"`)
- `tbl5XjV7cGyGriMRxQs` → FPDA — Official Sources → `schema/table-tbl5XjV7cGyGriMRxQs.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5XjV7cGyGriMRxQs"`)
- `tblMICTPxfHH2tkNNQz` → G20 — Official Sources → `schema/table-tblMICTPxfHH2tkNNQz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMICTPxfHH2tkNNQz"`)
- `tbl6mujgyd2fwWj2qja` → 04_State_Controls_and_Space → `schema/table-tbl6mujgyd2fwWj2qja.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6mujgyd2fwWj2qja"`)
- `tblBr50PqqLjdHeBRNk` → GCC — Official Sources → `schema/table-tblBr50PqqLjdHeBRNk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBr50PqqLjdHeBRNk"`)
- `tblkHjf750GKB4sbgXy` → IGAD — Official Sources → `schema/table-tblkHjf750GKB4sbgXy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkHjf750GKB4sbgXy"`)
- `tbl0F4WkfBueJtkixSF` → IORA — Official Sources → `schema/table-tbl0F4WkfBueJtkixSF.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0F4WkfBueJtkixSF"`)
- `tbleCxzL3Br3naraNt6` → MERCOSUR — Official Sources → `schema/table-tbleCxzL3Br3naraNt6.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleCxzL3Br3naraNt6"`)
- `tblKlExhXXdtp0Cfz6Q` → OECS — Official Sources → `schema/table-tblKlExhXXdtp0Cfz6Q.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKlExhXXdtp0Cfz6Q"`)
- `tblAcPO8zRrHGtnYjhP` → NORDEFCO — Official Sources → `schema/table-tblAcPO8zRrHGtnYjhP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAcPO8zRrHGtnYjhP"`)
- `tblvM01ZbKMJH5ig86j` → OAS — Official Sources → `schema/table-tblvM01ZbKMJH5ig86j.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvM01ZbKMJH5ig86j"`)
- `tblmQfyIqg4HM1we1Lp` → OIC — Official Sources → `schema/table-tblmQfyIqg4HM1we1Lp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmQfyIqg4HM1we1Lp"`)
- `tbl5TJvXpsAqHNt5Y6W` → Organization of Turkic States — Official Sources → `schema/table-tbl5TJvXpsAqHNt5Y6W.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5TJvXpsAqHNt5Y6W"`)
- `tbl6HhBjyxMR3WCZabA` → Pacific Islands Forum — Official Sources → `schema/table-tbl6HhBjyxMR3WCZabA.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6HhBjyxMR3WCZabA"`)
- `tblM6tTgECM5x59shrM` → Pacific Alliance — Official Sources → `schema/table-tblM6tTgECM5x59shrM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM6tTgECM5x59shrM"`)
- `tblbv9Hk1bn7EqHsxFV` → Quad — Official Sources → `schema/table-tblbv9Hk1bn7EqHsxFV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbv9Hk1bn7EqHsxFV"`)
- `tblrcECzABkhKbSbWUf` → SCO — Official Sources → `schema/table-tblrcECzABkhKbSbWUf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrcECzABkhKbSbWUf"`)
- `tblfbdeaN3ociZS90Ra` → SAARC — Official Sources → `schema/table-tblfbdeaN3ociZS90Ra.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfbdeaN3ociZS90Ra"`)
- `tbllnKJcCDFD18VbKyQ` → SADC — Official Sources → `schema/table-tbllnKJcCDFD18VbKyQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllnKJcCDFD18VbKyQ"`)
- `tbl6Aedybpj0ysZduOE` → United Nations — Official Sources → `schema/table-tbl6Aedybpj0ysZduOE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6Aedybpj0ysZduOE"`)
- `tbl4IQygAK0RpRbRXnK` → APEC — Doctrinal References → `schema/table-tbl4IQygAK0RpRbRXnK.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4IQygAK0RpRbRXnK"`)
- `tbliIig7aP1nicWXT2j` → Arab League — Doctrinal References → `schema/table-tbliIig7aP1nicWXT2j.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliIig7aP1nicWXT2j"`)
- `tblmYTKTfoHids8y4u8` → G20 — Doctrinal References → `schema/table-tblmYTKTfoHids8y4u8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmYTKTfoHids8y4u8"`)
- `tbl5jayQxF96Cu0Xmkk` → AUKUS — Doctrinal References → `schema/table-tbl5jayQxF96Cu0Xmkk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5jayQxF96Cu0Xmkk"`)
- `tblTBSATnYVqetiY5X9` → ASEAN — Doctrinal References → `schema/table-tblTBSATnYVqetiY5X9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTBSATnYVqetiY5X9"`)
- `tblgYxMWRlJgOhH5HKf` → BIMSTEC — Doctrinal References → `schema/table-tblgYxMWRlJgOhH5HKf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgYxMWRlJgOhH5HKf"`)
- `tblm540kRgJ11ahE3pH` → BRICS — Doctrinal References → `schema/table-tblm540kRgJ11ahE3pH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblm540kRgJ11ahE3pH"`)
- `tbldG5wYXzwllXBnGvn` → ECOWAS — Doctrinal References → `schema/table-tbldG5wYXzwllXBnGvn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldG5wYXzwllXBnGvn"`)
- `tbl05l4esu6e3jPKHDS` → CELAC — Doctrinal References → `schema/table-tbl05l4esu6e3jPKHDS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl05l4esu6e3jPKHDS"`)
- `tblCPvuD4JCVY3Bw2Ql` → CARICOM — Doctrinal References → `schema/table-tblCPvuD4JCVY3Bw2Ql.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCPvuD4JCVY3Bw2Ql"`)
- `tblEJhUdAHkN2NhkTtY` → East African Community — Doctrinal References → `schema/table-tblEJhUdAHkN2NhkTtY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEJhUdAHkN2NhkTtY"`)
- `tblJMj0TinCtc86iOEU` → CICA — Doctrinal References → `schema/table-tblJMj0TinCtc86iOEU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJMj0TinCtc86iOEU"`)
- `tblATIQwvL4cv84b0ii` → COMESA — Doctrinal References → `schema/table-tblATIQwvL4cv84b0ii.json` (SQL: `"bsefETWqluitbiLBUXL"."tblATIQwvL4cv84b0ii"`)
- `tbl9NXFnH2DdzyV6RuA` → Council of Europe — Doctrinal References → `schema/table-tbl9NXFnH2DdzyV6RuA.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9NXFnH2DdzyV6RuA"`)
- `tblNCnERBCr4T9Hc0Bi` → Commonwealth of Nations — Doctrinal References → `schema/table-tblNCnERBCr4T9Hc0Bi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNCnERBCr4T9Hc0Bi"`)
- `tblpWKoW2fXV6KH5uIu` → CPTPP — Doctrinal References → `schema/table-tblpWKoW2fXV6KH5uIu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpWKoW2fXV6KH5uIu"`)
- `tblSooWi52M0gNVryNF` → CSTO — Doctrinal References → `schema/table-tblSooWi52M0gNVryNF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSooWi52M0gNVryNF"`)
- `tblWlRe6KxHYx48pi8H` → ECCAS — Doctrinal References → `schema/table-tblWlRe6KxHYx48pi8H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWlRe6KxHYx48pi8H"`)
- `tblvjXBv0p7F1PpncH4` → European Union — Doctrinal References → `schema/table-tblvjXBv0p7F1PpncH4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvjXBv0p7F1PpncH4"`)
- `tbl8D0SQhHxoCd0x3Rm` → Eurasian Economic Union — Doctrinal References → `schema/table-tbl8D0SQhHxoCd0x3Rm.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8D0SQhHxoCd0x3Rm"`)
- `tblmx9yJDbsPutlFKaW` → Five Eyes — Doctrinal References → `schema/table-tblmx9yJDbsPutlFKaW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmx9yJDbsPutlFKaW"`)
- `tblIM1wWOJ6BXgP65Or` → FPDA — Doctrinal References → `schema/table-tblIM1wWOJ6BXgP65Or.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIM1wWOJ6BXgP65Or"`)
- `tbl3i9hWUp0dP6ZBSMa` → G7 — Doctrinal References → `schema/table-tbl3i9hWUp0dP6ZBSMa.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3i9hWUp0dP6ZBSMa"`)
- `tblKZS4MiiWuTX8WmBT` → GCC — Doctrinal References → `schema/table-tblKZS4MiiWuTX8WmBT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKZS4MiiWuTX8WmBT"`)
- `tblWQ9oK7cLb1VnX1bT` → IGAD — Doctrinal References → `schema/table-tblWQ9oK7cLb1VnX1bT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWQ9oK7cLb1VnX1bT"`)
- `tblbCheBpt8ChTpgNHH` → IORA — Doctrinal References → `schema/table-tblbCheBpt8ChTpgNHH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbCheBpt8ChTpgNHH"`)
- `tblP5EFQqgGvFgvuVAT` → Joint Expeditionary Force — Doctrinal References → `schema/table-tblP5EFQqgGvFgvuVAT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblP5EFQqgGvFgvuVAT"`)
- `tblLZNiEZlSuNA9nT46` → MERCOSUR — Doctrinal References → `schema/table-tblLZNiEZlSuNA9nT46.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLZNiEZlSuNA9nT46"`)
- `tbl9YHZCYwOaFXCgxWk` → NORDEFCO — Doctrinal References → `schema/table-tbl9YHZCYwOaFXCgxWk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9YHZCYwOaFXCgxWk"`)
- `tblzbC06knLPDdg52nG` → SAARC — Doctrinal References → `schema/table-tblzbC06knLPDdg52nG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzbC06knLPDdg52nG"`)
- `tblWyrllDZFpD7xoy2u` → OAS — Doctrinal References → `schema/table-tblWyrllDZFpD7xoy2u.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWyrllDZFpD7xoy2u"`)
- `tblROU90VkLCue2kOmz` → OIC — Doctrinal References → `schema/table-tblROU90VkLCue2kOmz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblROU90VkLCue2kOmz"`)
- `tbljnJbbWQlIuTJcnzg` → OECS — Doctrinal References → `schema/table-tbljnJbbWQlIuTJcnzg.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljnJbbWQlIuTJcnzg"`)
- `tblHMMSPIVAC6gP9bHt` → Organization of Turkic States — Doctrinal References → `schema/table-tblHMMSPIVAC6gP9bHt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHMMSPIVAC6gP9bHt"`)
- `tblhJyKd6R2gUam5ccr` → OSCE — Doctrinal References → `schema/table-tblhJyKd6R2gUam5ccr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhJyKd6R2gUam5ccr"`)
- `tblBtRhyyTByAPwZK26` → Pacific Alliance — Doctrinal References → `schema/table-tblBtRhyyTByAPwZK26.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBtRhyyTByAPwZK26"`)
- `tblOgnGwUkkHp3pvOsa` → SADC — Doctrinal References → `schema/table-tblOgnGwUkkHp3pvOsa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOgnGwUkkHp3pvOsa"`)
- `tblNYNrVyAGTzcuOmmZ` → SCO — Doctrinal References → `schema/table-tblNYNrVyAGTzcuOmmZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNYNrVyAGTzcuOmmZ"`)
- `tbl3PuLjRk1m9b6mDjR` → United Nations — Doctrinal References → `schema/table-tbl3PuLjRk1m9b6mDjR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3PuLjRk1m9b6mDjR"`)
- `tblbEYj8zi8kC7h0o2o` → Heard Island and McDonald Islands — Official Sources → `schema/table-tblbEYj8zi8kC7h0o2o.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbEYj8zi8kC7h0o2o"`)
- `tblarV8ixH7lZoZH5xB` → Jersey — Official Sources → `schema/table-tblarV8ixH7lZoZH5xB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblarV8ixH7lZoZH5xB"`)
- `tblPXsRcBiCYAnBQn4n` → Grenada — Official Sources → `schema/table-tblPXsRcBiCYAnBQn4n.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPXsRcBiCYAnBQn4n"`)
- `tblblSzQLdNtZlTOsZS` → Cameroon — Official Sources → `schema/table-tblblSzQLdNtZlTOsZS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblblSzQLdNtZlTOsZS"`)
- `tbl4GZpeGyM6fkUrgBJ` → Iraq — Official Sources → `schema/table-tbl4GZpeGyM6fkUrgBJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4GZpeGyM6fkUrgBJ"`)
- `tbl7BtzcuJwRBOwOpJy` → Hungary — Official Sources → `schema/table-tbl7BtzcuJwRBOwOpJy.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7BtzcuJwRBOwOpJy"`)
- `tblOiIKbPuwJeTwWVze` → Germany — Official Sources → `schema/table-tblOiIKbPuwJeTwWVze.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOiIKbPuwJeTwWVze"`)
- `tblaL5nMdVJaze6UfrD` → Croatia — Official Sources → `schema/table-tblaL5nMdVJaze6UfrD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaL5nMdVJaze6UfrD"`)
- `tblohNjjkVtP5FLebIr` → Dominica — Official Sources → `schema/table-tblohNjjkVtP5FLebIr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblohNjjkVtP5FLebIr"`)
- `tblsbh3jJe8tFH2BNGC` → Iran — Official Sources → `schema/table-tblsbh3jJe8tFH2BNGC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblsbh3jJe8tFH2BNGC"`)
- `tblPWNFqkJvZeXABMw0` → Kenya — Official Sources → `schema/table-tblPWNFqkJvZeXABMw0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPWNFqkJvZeXABMw0"`)
- `tblvaP6fwQvuKGhnxJW` → Denmark — Official Sources → `schema/table-tblvaP6fwQvuKGhnxJW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvaP6fwQvuKGhnxJW"`)
- `tblmGGZYIWTOZ6lAkur` → Andorra — Official Sources → `schema/table-tblmGGZYIWTOZ6lAkur.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmGGZYIWTOZ6lAkur"`)
- `tbltOXuaR1scAtNr41H` → Cayman Islands — Official Sources → `schema/table-tbltOXuaR1scAtNr41H.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltOXuaR1scAtNr41H"`)
- `tblLmAFQHlYt3tXvXNk` → Belize — Official Sources → `schema/table-tblLmAFQHlYt3tXvXNk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLmAFQHlYt3tXvXNk"`)
- `tbliWlL8MHUo1jclCRw` → British Indian Ocean Territory — Official Sources → `schema/table-tbliWlL8MHUo1jclCRw.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliWlL8MHUo1jclCRw"`)
- `tblcn5pGHUtN4S8BfON` → Israel — Official Sources → `schema/table-tblcn5pGHUtN4S8BfON.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcn5pGHUtN4S8BfON"`)
- `tblAZVplWbqdxkc5dUy` → Costa Rica — Official Sources → `schema/table-tblAZVplWbqdxkc5dUy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAZVplWbqdxkc5dUy"`)
- `tbljy6TKF2uXLWd3pOt` → Finland — Official Sources → `schema/table-tbljy6TKF2uXLWd3pOt.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljy6TKF2uXLWd3pOt"`)
- `tblQPE9RIKQI6HhbFXt` → Canada — Official Sources → `schema/table-tblQPE9RIKQI6HhbFXt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQPE9RIKQI6HhbFXt"`)
- `tblM8thwXbuJqgDfb28` → Côte d'Ivoire — Official Sources → `schema/table-tblM8thwXbuJqgDfb28.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM8thwXbuJqgDfb28"`)
- `tbl9Cl7k8OSCO3cIj1I` → Iceland — Official Sources → `schema/table-tbl9Cl7k8OSCO3cIj1I.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9Cl7k8OSCO3cIj1I"`)
- `tblJ5lAJPTjuWcbuLow` → Brazil — Official Sources → `schema/table-tblJ5lAJPTjuWcbuLow.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJ5lAJPTjuWcbuLow"`)
- `tbl9h7nbBiQias7l7vS` → Anguilla — Official Sources → `schema/table-tbl9h7nbBiQias7l7vS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9h7nbBiQias7l7vS"`)
- `tbl7UJzicSw9aNTlzJT` → India — Official Sources → `schema/table-tbl7UJzicSw9aNTlzJT.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7UJzicSw9aNTlzJT"`)
- `tbli4WRA3YRIJfRyCww` → Liberia — Official Sources → `schema/table-tbli4WRA3YRIJfRyCww.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli4WRA3YRIJfRyCww"`)
- `tblLhUL8s6BDDMBszrv` → Gibraltar — Official Sources → `schema/table-tblLhUL8s6BDDMBszrv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLhUL8s6BDDMBszrv"`)
- `tblf7GyBsJmQSyIO8QP` → Italy — Official Sources → `schema/table-tblf7GyBsJmQSyIO8QP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblf7GyBsJmQSyIO8QP"`)
- `tbl92F0Hekr5oVC02NW` → Greece — Official Sources → `schema/table-tbl92F0Hekr5oVC02NW.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl92F0Hekr5oVC02NW"`)
- `tbl1nrIvPrtbWCxtkhP` → Afghanistan — Official Sources → `schema/table-tbl1nrIvPrtbWCxtkhP.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1nrIvPrtbWCxtkhP"`)
- `tblnSlWJC4WISHbSiEh` → Maldives — Official Sources → `schema/table-tblnSlWJC4WISHbSiEh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnSlWJC4WISHbSiEh"`)
- `tblWpEVimlmH6W9ZNCi` → Guyana — Official Sources → `schema/table-tblWpEVimlmH6W9ZNCi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWpEVimlmH6W9ZNCi"`)
- `tblMrDSu4lAsR2ZAgHb` → Belarus — Official Sources → `schema/table-tblMrDSu4lAsR2ZAgHb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMrDSu4lAsR2ZAgHb"`)
- `tbl2xXII4nWmOsEomxn` → Belgium — Official Sources → `schema/table-tbl2xXII4nWmOsEomxn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2xXII4nWmOsEomxn"`)
- `tblbeeNwgyQMwlPZR53` → Ireland — Official Sources → `schema/table-tblbeeNwgyQMwlPZR53.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbeeNwgyQMwlPZR53"`)
- `tblc3rJpZKwbnSWsGbm` → Guernsey — Official Sources → `schema/table-tblc3rJpZKwbnSWsGbm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblc3rJpZKwbnSWsGbm"`)
- `tblRVSCEhBTAiXTiLBh` → Ghana — Official Sources → `schema/table-tblRVSCEhBTAiXTiLBh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRVSCEhBTAiXTiLBh"`)
- `tblji6OuTX4lCbnisjh` → Macao — Official Sources → `schema/table-tblji6OuTX4lCbnisjh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblji6OuTX4lCbnisjh"`)
- `tblQ8mRe6HflG8JkWzw` → Barbados — Official Sources → `schema/table-tblQ8mRe6HflG8JkWzw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ8mRe6HflG8JkWzw"`)
- `tblLFy4ClwRFRUpJc5C` → Bhutan — Official Sources → `schema/table-tblLFy4ClwRFRUpJc5C.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLFy4ClwRFRUpJc5C"`)
- `tblDYQtMFeSVUUJsjYT` → Bosnia and Herzegovina — Official Sources → `schema/table-tblDYQtMFeSVUUJsjYT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDYQtMFeSVUUJsjYT"`)
- `tbllYvtGpBpK33KZ9rI` → Norway — Official Sources → `schema/table-tbllYvtGpBpK33KZ9rI.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllYvtGpBpK33KZ9rI"`)
- `tblJVHMVbMmApZII7QY` → Netherlands — Official Sources → `schema/table-tblJVHMVbMmApZII7QY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJVHMVbMmApZII7QY"`)
- `tblWP9OA7n56q90KhZo` → Jordan — Official Sources → `schema/table-tblWP9OA7n56q90KhZo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWP9OA7n56q90KhZo"`)
- `tblORgEe92klQkA7bLq` → Cook Islands — Official Sources → `schema/table-tblORgEe92klQkA7bLq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblORgEe92klQkA7bLq"`)
- `tbl2ZxYGV4V5BKrcE8H` → Lesotho — Official Sources → `schema/table-tbl2ZxYGV4V5BKrcE8H.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2ZxYGV4V5BKrcE8H"`)
- `tbln5AQPCDeGPQh8vlP` → Cuba — Official Sources → `schema/table-tbln5AQPCDeGPQh8vlP.json` (SQL: `"bsefETWqluitbiLBUXL"."tbln5AQPCDeGPQh8vlP"`)
- `tbl8OeRFRjGpBHAzZ8i` → Argentina — Official Sources → `schema/table-tbl8OeRFRjGpBHAzZ8i.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8OeRFRjGpBHAzZ8i"`)
- `tbl5I37Meblwl3jzOXY` → Indonesia — Official Sources → `schema/table-tbl5I37Meblwl3jzOXY.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5I37Meblwl3jzOXY"`)
- `tblQ5FcbCJwoN6I2qKo` → Malaysia — Official Sources → `schema/table-tblQ5FcbCJwoN6I2qKo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ5FcbCJwoN6I2qKo"`)
- `tblU3cKeq69tQp0dBac` → Oman — Official Sources → `schema/table-tblU3cKeq69tQp0dBac.json` (SQL: `"bsefETWqluitbiLBUXL"."tblU3cKeq69tQp0dBac"`)
- `tbl0gttuCDUaICHL6KX` → Morocco — Official Sources → `schema/table-tbl0gttuCDUaICHL6KX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0gttuCDUaICHL6KX"`)
- `tbllKKgALDJ6HvZktDl` → Lebanon — Official Sources → `schema/table-tbllKKgALDJ6HvZktDl.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllKKgALDJ6HvZktDl"`)
- `tblLCNrWu4BuxSpTRoo` → Qatar — Official Sources → `schema/table-tblLCNrWu4BuxSpTRoo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLCNrWu4BuxSpTRoo"`)
- `tbl3d10KeI013n11kBP` → Antarctica — Official Sources → `schema/table-tbl3d10KeI013n11kBP.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3d10KeI013n11kBP"`)
- `tblH7bMd0OdHbJ1sQSw` → Afghanistan — Information Environment → `schema/table-tblH7bMd0OdHbJ1sQSw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblH7bMd0OdHbJ1sQSw"`)
- `tblJXKYj6MKXHKxkAgU` → American Samoa — Official Sources → `schema/table-tblJXKYj6MKXHKxkAgU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJXKYj6MKXHKxkAgU"`)
- `tbloJnJBWwq7nchQTva` → Egypt — Official Sources → `schema/table-tbloJnJBWwq7nchQTva.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloJnJBWwq7nchQTva"`)
- `tbllINh9i7b3ysrtrql` → North Macedonia — Official Sources → `schema/table-tbllINh9i7b3ysrtrql.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllINh9i7b3ysrtrql"`)
- `tbl1SXctHczjj3iYdd9` → Colombia — Official Sources → `schema/table-tbl1SXctHczjj3iYdd9.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1SXctHczjj3iYdd9"`)
- `tbl9e3UmB5LSr0cetjr` → Comoros — Official Sources → `schema/table-tbl9e3UmB5LSr0cetjr.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9e3UmB5LSr0cetjr"`)
- `tblfbC1iRwom6oOhU5S` → Angola — Official Sources → `schema/table-tblfbC1iRwom6oOhU5S.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfbC1iRwom6oOhU5S"`)
- `tblIro1EdosWsoMU5PG` → Bolivia — Official Sources → `schema/table-tblIro1EdosWsoMU5PG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIro1EdosWsoMU5PG"`)
- `tbl3q737qBxaDApBpOX` → Seychelles — Official Sources → `schema/table-tbl3q737qBxaDApBpOX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3q737qBxaDApBpOX"`)
- `tblVIc4v6QiDSUf3TpR` → Peru — Official Sources → `schema/table-tblVIc4v6QiDSUf3TpR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVIc4v6QiDSUf3TpR"`)
- `tblWKWzbuYprWNOiDev` → Slovakia — Official Sources → `schema/table-tblWKWzbuYprWNOiDev.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWKWzbuYprWNOiDev"`)
- `tblzHHB2GGFFOsu8Zc7` → Slovenia — Official Sources → `schema/table-tblzHHB2GGFFOsu8Zc7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzHHB2GGFFOsu8Zc7"`)
- `tbl15whmUbghHzZsuFY` → Somalia — Official Sources → `schema/table-tbl15whmUbghHzZsuFY.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl15whmUbghHzZsuFY"`)
- `tbl5Q3ZKaQwENB4QeYI` → Estonia — Official Sources → `schema/table-tbl5Q3ZKaQwENB4QeYI.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5Q3ZKaQwENB4QeYI"`)
- `tbl8mgAgXytC3etxpfz` → Czechia — Official Sources → `schema/table-tbl8mgAgXytC3etxpfz.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8mgAgXytC3etxpfz"`)
- `tblchtBGGv0WwhuyPNE` → Cook Islands — Information Environment → `schema/table-tblchtBGGv0WwhuyPNE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblchtBGGv0WwhuyPNE"`)
- `tblfddF0x0kEVJMZVYM` → Spain — Official Sources → `schema/table-tblfddF0x0kEVJMZVYM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfddF0x0kEVJMZVYM"`)
- `tbl9XBIxgwJ7dmFeylj` → Panama — Official Sources → `schema/table-tbl9XBIxgwJ7dmFeylj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9XBIxgwJ7dmFeylj"`)
- `tbl84nIFSf3yRAMZmGb` → Sudan — Official Sources → `schema/table-tbl84nIFSf3yRAMZmGb.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl84nIFSf3yRAMZmGb"`)
- `tblvZRvZGE3j5Hl5aU1` → Suriname — Official Sources → `schema/table-tblvZRvZGE3j5Hl5aU1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvZRvZGE3j5Hl5aU1"`)
- `tbl36M7pwkJf8QB0Tt2` → Philippines — Official Sources → `schema/table-tbl36M7pwkJf8QB0Tt2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl36M7pwkJf8QB0Tt2"`)
- `tbl6TnEDrh3PnheZoXl` → Benin — Official Sources → `schema/table-tbl6TnEDrh3PnheZoXl.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6TnEDrh3PnheZoXl"`)
- `tblhtjBzemaAOZURhlc` → Timor-Leste — Official Sources → `schema/table-tblhtjBzemaAOZURhlc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhtjBzemaAOZURhlc"`)
- `tblev1bSfXUq0OktiSL` → Tonga — Official Sources → `schema/table-tblev1bSfXUq0OktiSL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblev1bSfXUq0OktiSL"`)
- `tbl5lhOriCUIWIgAw3a` → Brunei — Official Sources → `schema/table-tbl5lhOriCUIWIgAw3a.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5lhOriCUIWIgAw3a"`)
- `tblqLBPcAoWRtv3XUKd` → Chile — Official Sources → `schema/table-tblqLBPcAoWRtv3XUKd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqLBPcAoWRtv3XUKd"`)
- `tblUpGXZkaYa4R7jbaC` → Switzerland — Official Sources → `schema/table-tblUpGXZkaYa4R7jbaC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUpGXZkaYa4R7jbaC"`)
- `tblzOWqcOYHNmLfMcol` → Singapore — Official Sources → `schema/table-tblzOWqcOYHNmLfMcol.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzOWqcOYHNmLfMcol"`)
- `tblHfji2rC9sOORhl4y` → Saint Lucia — Official Sources → `schema/table-tblHfji2rC9sOORhl4y.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHfji2rC9sOORhl4y"`)
- `tblGBMmxQOssODUXQPu` → Turks and Caicos Islands — Official Sources → `schema/table-tblGBMmxQOssODUXQPu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGBMmxQOssODUXQPu"`)
- `tblGhxpZRXSGChYsjUa` → Tanzania — Official Sources → `schema/table-tblGhxpZRXSGChYsjUa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGhxpZRXSGChYsjUa"`)
- `tblZ1Jk2xpPqXKHeo8w` → Vietnam — Official Sources → `schema/table-tblZ1Jk2xpPqXKHeo8w.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZ1Jk2xpPqXKHeo8w"`)
- `tblSrz2kWrQIGsGqAO3` → Hong Kong — Official Sources → `schema/table-tblSrz2kWrQIGsGqAO3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSrz2kWrQIGsGqAO3"`)
- `tbl8YEYqCCWWbkB83iP` → Luxembourg — Official Sources → `schema/table-tbl8YEYqCCWWbkB83iP.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8YEYqCCWWbkB83iP"`)
- `tblN6CJluvUCRhrbVgi` → Ukraine — Official Sources → `schema/table-tblN6CJluvUCRhrbVgi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblN6CJluvUCRhrbVgi"`)
- `tbleqzlpzBphtqkrRWz` → ASEAN — Official Sources → `schema/table-tbleqzlpzBphtqkrRWz.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleqzlpzBphtqkrRWz"`)
- `tblS5yUSL25N8NGUifc` → G7 — Official Sources → `schema/table-tblS5yUSL25N8NGUifc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblS5yUSL25N8NGUifc"`)
- `tblTU0Nqi54d6rl1YGJ` → CICA — Official Sources → `schema/table-tblTU0Nqi54d6rl1YGJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTU0Nqi54d6rl1YGJ"`)
- `tbl1zefGdNp6TgoVVsU` → CELAC — Official Sources → `schema/table-tbl1zefGdNp6TgoVVsU.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1zefGdNp6TgoVVsU"`)
- `tblux1yHMUfFxFnXtjP` → East African Community — Official Sources → `schema/table-tblux1yHMUfFxFnXtjP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblux1yHMUfFxFnXtjP"`)
- `tbljjcsL8hSMXIVzyIG` → CSTO — Official Sources → `schema/table-tbljjcsL8hSMXIVzyIG.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljjcsL8hSMXIVzyIG"`)
- `tblIjPICEohzsDqqLBe` → COMESA — Official Sources → `schema/table-tblIjPICEohzsDqqLBe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIjPICEohzsDqqLBe"`)
- `tblROBvJBpyKAm1QufB` → Joint Expeditionary Force — Official Sources → `schema/table-tblROBvJBpyKAm1QufB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblROBvJBpyKAm1QufB"`)
- `tblZAXJJj98tM4njAFF` → OSCE — Official Sources → `schema/table-tblZAXJJj98tM4njAFF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZAXJJj98tM4njAFF"`)
- `tblSkFTdsI6rGDJzQ83` → RCEP — Official Sources → `schema/table-tblSkFTdsI6rGDJzQ83.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSkFTdsI6rGDJzQ83"`)
- `tbl86463PQYJ6NlGo3t` → ECCAS — Official Sources → `schema/table-tbl86463PQYJ6NlGo3t.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl86463PQYJ6NlGo3t"`)
- `tblzDZscb6VaSCu5CXK` → European Union — Official Sources → `schema/table-tblzDZscb6VaSCu5CXK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzDZscb6VaSCu5CXK"`)
- `tblzKcUXGux0sYvtDEM` → South Africa — Official Sources → `schema/table-tblzKcUXGux0sYvtDEM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzKcUXGux0sYvtDEM"`)
- `tbljBLBgaChcaBo4ZbQ` → South Korea — Official Sources → `schema/table-tbljBLBgaChcaBo4ZbQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljBLBgaChcaBo4ZbQ"`)
- `tbl2lAuKcsis9UnsoPK` → Armenia — Official Sources → `schema/table-tbl2lAuKcsis9UnsoPK.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2lAuKcsis9UnsoPK"`)
- `tbla2xLxdkLemLRoFcv` → Saudi Arabia — Official Sources → `schema/table-tbla2xLxdkLemLRoFcv.json` (SQL: `"bsefETWqluitbiLBUXL"."tbla2xLxdkLemLRoFcv"`)
- `tblz28U8U5TVdzXBJIx` → Australia — Official Sources → `schema/table-tblz28U8U5TVdzXBJIx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblz28U8U5TVdzXBJIx"`)
- `tblKuiOQX2MLK3VexgG` → Cyprus — Official Sources → `schema/table-tblKuiOQX2MLK3VexgG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKuiOQX2MLK3VexgG"`)
- `tblflXbmIg47zylRcZv` → Planning Agent — Success → `schema/table-tblflXbmIg47zylRcZv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblflXbmIg47zylRcZv"`)
- `tblg0ILfhP1CWrSojlZ` → Poland — Official Sources → `schema/table-tblg0ILfhP1CWrSojlZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblg0ILfhP1CWrSojlZ"`)
- `tblO3Sw5diMQzmsmPEd` → Taiwan — Official Sources → `schema/table-tblO3Sw5diMQzmsmPEd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO3Sw5diMQzmsmPEd"`)
- `tbl0aZSQCJ51ppCNNHa` → Bulgaria — Official Sources → `schema/table-tbl0aZSQCJ51ppCNNHa.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0aZSQCJ51ppCNNHa"`)
- `tbliN4KrGoofakx8J28` → Bahrain — Information Environment → `schema/table-tbliN4KrGoofakx8J28.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliN4KrGoofakx8J28"`)
- `tblWNiKG8yl6DiZ2qAH` → Sweden — Official Sources → `schema/table-tblWNiKG8yl6DiZ2qAH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWNiKG8yl6DiZ2qAH"`)
- `tblxoLPeQMQt0CYUwoF` → TraceGrid Runtime → `schema/table-tblxoLPeQMQt0CYUwoF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxoLPeQMQt0CYUwoF"`)
- `tbl2UkXT1dekxKTaeJw` → Doctrinal Multinational Index → `schema/table-tbl2UkXT1dekxKTaeJw.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2UkXT1dekxKTaeJw"`)
- `tblYCl8oRyeUY8vQ3Z1` → Local Reasoning Agent — Success → `schema/table-tblYCl8oRyeUY8vQ3Z1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYCl8oRyeUY8vQ3Z1"`)
- `tblnTP47x70Ck5NxOi4` → Sentiment Analysis Agent — Success → `schema/table-tblnTP47x70Ck5NxOi4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnTP47x70Ck5NxOi4"`)
- `tbl7hIpt7l4asU6kb3D` → Burkina Faso — Information Environment → `schema/table-tbl7hIpt7l4asU6kb3D.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7hIpt7l4asU6kb3D"`)
- `tbl8V8RKpnvAu6nJjS3` → Costa Rica — Information Environment → `schema/table-tbl8V8RKpnvAu6nJjS3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8V8RKpnvAu6nJjS3"`)
- `tblAZ3kiy9z5nZammqU` → Mission Tool Map → `schema/table-tblAZ3kiy9z5nZammqU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAZ3kiy9z5nZammqU"`)
- `tblmuA2t9RIdARe21gG` → Azerbaijan — Information Environment → `schema/table-tblmuA2t9RIdARe21gG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmuA2t9RIdARe21gG"`)
- `tblPmw8lH6I0avPJ8uX` → TraceGrid Users → `schema/table-tblPmw8lH6I0avPJ8uX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPmw8lH6I0avPJ8uX"`)
- `tbl3LmfLp0MCye0Gjqc` → Aruba — Information Environment → `schema/table-tbl3LmfLp0MCye0Gjqc.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3LmfLp0MCye0Gjqc"`)
- `tble94fROeKDSeuBvtH` → Agent Contracts → `schema/table-tble94fROeKDSeuBvtH.json` (SQL: `"bsefETWqluitbiLBUXL"."tble94fROeKDSeuBvtH"`)
- `tbltQSB1TbTLBcDcAM1` → Bahamas — Information Environment → `schema/table-tbltQSB1TbTLBcDcAM1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltQSB1TbTLBcDcAM1"`)
- `tblbnaoqTNP68RyHRN5` → Cocos (Keeling) Islands — Information Environment → `schema/table-tblbnaoqTNP68RyHRN5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbnaoqTNP68RyHRN5"`)
- `tblGypZCq1UmEppkb7m` → Mission Repository → `schema/table-tblGypZCq1UmEppkb7m.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGypZCq1UmEppkb7m"`)
- `tbliYanb8HSYMjajt6s` → Planning Agent — Failure → `schema/table-tbliYanb8HSYMjajt6s.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliYanb8HSYMjajt6s"`)
- `tblj6timErnwnkiMv97` → Bangladesh — Information Environment → `schema/table-tblj6timErnwnkiMv97.json` (SQL: `"bsefETWqluitbiLBUXL"."tblj6timErnwnkiMv97"`)
- `tblMO7NKTiONYydRYA2` → Belize — Information Environment → `schema/table-tblMO7NKTiONYydRYA2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMO7NKTiONYydRYA2"`)
- `tblTNL8xRCoM3il10ZI` → Belgium — Information Environment → `schema/table-tblTNL8xRCoM3il10ZI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTNL8xRCoM3il10ZI"`)
- `tbl7C8l6F4U4n9vL8Lh` → Bonaire, Sint Eustatius and Saba — Information Environment → `schema/table-tbl7C8l6F4U4n9vL8Lh.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7C8l6F4U4n9vL8Lh"`)
- `tblXrGbO2g5tP9iNxNY` → Botswana — Information Environment → `schema/table-tblXrGbO2g5tP9iNxNY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXrGbO2g5tP9iNxNY"`)
- `tblHVl4mMRib3lZYp2b` → Bouvet Island — Information Environment → `schema/table-tblHVl4mMRib3lZYp2b.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHVl4mMRib3lZYp2b"`)
- `tblMpcT86n6RuqtrI0Q` → British Indian Ocean Territory — Information Environment → `schema/table-tblMpcT86n6RuqtrI0Q.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMpcT86n6RuqtrI0Q"`)
- `tble6aGQ5xohdReshiN` → Brunei — Information Environment → `schema/table-tble6aGQ5xohdReshiN.json` (SQL: `"bsefETWqluitbiLBUXL"."tble6aGQ5xohdReshiN"`)
- `tblmSAwuJRigFwl8xws` → TraceGrid Technique Mapping → `schema/table-tblmSAwuJRigFwl8xws.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmSAwuJRigFwl8xws"`)
- `tbljc94WfxKQW1NHjsp` → Reference Framework Versions → `schema/table-tbljc94WfxKQW1NHjsp.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljc94WfxKQW1NHjsp"`)
- `tblxnMkmTceH94aBVYb` → ATT&CK Techniques → `schema/table-tblxnMkmTceH94aBVYb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxnMkmTceH94aBVYb"`)
- `tbldKfIEa1M85WKT0UW` → Cuba — Information Environment → `schema/table-tbldKfIEa1M85WKT0UW.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldKfIEa1M85WKT0UW"`)
- `tbl56K8YAMxUF6gD5S6` → Dominican Republic — Information Environment → `schema/table-tbl56K8YAMxUF6gD5S6.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl56K8YAMxUF6gD5S6"`)
- `tblDhMgPVRUVwnUcixd` → Finland — Information Environment → `schema/table-tblDhMgPVRUVwnUcixd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDhMgPVRUVwnUcixd"`)
- `tblIe6CLG4M4yYtQ380` → Dominica — Information Environment → `schema/table-tblIe6CLG4M4yYtQ380.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIe6CLG4M4yYtQ380"`)
- `tblWcqyYTB3ymc2amrf` → Ecuador — Information Environment → `schema/table-tblWcqyYTB3ymc2amrf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWcqyYTB3ymc2amrf"`)
- `tblLnve6Wed1zBdH4F9` → Guyana — Information Environment → `schema/table-tblLnve6Wed1zBdH4F9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLnve6Wed1zBdH4F9"`)
- `tblWddCn62dUwfMWotu` → Egypt — Information Environment → `schema/table-tblWddCn62dUwfMWotu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWddCn62dUwfMWotu"`)
- `tbldgvcxmqZKGispoNx` → Faroe Islands — Information Environment → `schema/table-tbldgvcxmqZKGispoNx.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldgvcxmqZKGispoNx"`)
- `tblsGzz8D2DSUD6bAuS` → Equatorial Guinea — Information Environment → `schema/table-tblsGzz8D2DSUD6bAuS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblsGzz8D2DSUD6bAuS"`)
- `tbltqZg6Yqqsn72rjoW` → El Salvador — Information Environment → `schema/table-tbltqZg6Yqqsn72rjoW.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltqZg6Yqqsn72rjoW"`)
- `tblmZAUH4yYJUz63fSL` → Kyrgyzstan — Information Environment → `schema/table-tblmZAUH4yYJUz63fSL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmZAUH4yYJUz63fSL"`)
- `tblpIrQ5KzS4n6DWUDO` → Eritrea — Information Environment → `schema/table-tblpIrQ5KzS4n6DWUDO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpIrQ5KzS4n6DWUDO"`)
- `tbly4qmkwNZlkuQpicj` → Estonia — Information Environment → `schema/table-tbly4qmkwNZlkuQpicj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbly4qmkwNZlkuQpicj"`)
- `tblDVSBrLinlWoMnkrH` → Eswatini — Information Environment → `schema/table-tblDVSBrLinlWoMnkrH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDVSBrLinlWoMnkrH"`)
- `tblKuDYhYnXIGhMQajV` → Ethiopia — Information Environment → `schema/table-tblKuDYhYnXIGhMQajV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKuDYhYnXIGhMQajV"`)
- `tbloJTymxkAteR4m38p` → Micronesia, Federated States of — Information Environment → `schema/table-tbloJTymxkAteR4m38p.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloJTymxkAteR4m38p"`)
- `tblm7t4D3zn7JNEmVZi` → Gabon — Information Environment → `schema/table-tblm7t4D3zn7JNEmVZi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblm7t4D3zn7JNEmVZi"`)
- `tblRPtPtg6dIgsJaw2k` → Ghana — Information Environment → `schema/table-tblRPtPtg6dIgsJaw2k.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRPtPtg6dIgsJaw2k"`)
- `tblu9Adny1MocjttDjk` → Guatemala — Information Environment → `schema/table-tblu9Adny1MocjttDjk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblu9Adny1MocjttDjk"`)
- `tbl4gy02h83VhMPxl87` → Latvia — Information Environment → `schema/table-tbl4gy02h83VhMPxl87.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4gy02h83VhMPxl87"`)
- `tblZDTlYeyuKl7qy9KH` → Falkland Islands (Malvinas) — Information Environment → `schema/table-tblZDTlYeyuKl7qy9KH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZDTlYeyuKl7qy9KH"`)
- `tblX6BHQnODf7UivtFZ` → Fiji — Information Environment → `schema/table-tblX6BHQnODf7UivtFZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblX6BHQnODf7UivtFZ"`)
- `tblC67sBx4swheyEN9K` → Guinea-Bissau — Information Environment → `schema/table-tblC67sBx4swheyEN9K.json` (SQL: `"bsefETWqluitbiLBUXL"."tblC67sBx4swheyEN9K"`)
- `tblC43Tw3wT47Eyj9EW` → French Guiana — Information Environment → `schema/table-tblC43Tw3wT47Eyj9EW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblC43Tw3wT47Eyj9EW"`)
- `tblcLhNv1mrxqs9XJyw` → French Polynesia — Information Environment → `schema/table-tblcLhNv1mrxqs9XJyw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcLhNv1mrxqs9XJyw"`)
- `tblDUzQMmTO9fJkifGC` → French Southern Territories — Information Environment → `schema/table-tblDUzQMmTO9fJkifGC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDUzQMmTO9fJkifGC"`)
- `tblYS5c0h2b1YzfBdY9` → France — Information Environment → `schema/table-tblYS5c0h2b1YzfBdY9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYS5c0h2b1YzfBdY9"`)
- `tblTguS3dGbpUztiTTu` → Gambia — Information Environment → `schema/table-tblTguS3dGbpUztiTTu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTguS3dGbpUztiTTu"`)
- `tblGthfxdHSI6UNucqm` → Georgia — Information Environment → `schema/table-tblGthfxdHSI6UNucqm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGthfxdHSI6UNucqm"`)
- `tblxV2LTCqbo0HcjYMo` → Guernsey — Information Environment → `schema/table-tblxV2LTCqbo0HcjYMo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxV2LTCqbo0HcjYMo"`)
- `tbl3yyyN9YMiMzSNJPJ` → Hong Kong — Information Environment → `schema/table-tbl3yyyN9YMiMzSNJPJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3yyyN9YMiMzSNJPJ"`)
- `tblvAjhQnkYIMNFM81X` → Indonesia — Information Environment → `schema/table-tblvAjhQnkYIMNFM81X.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvAjhQnkYIMNFM81X"`)
- `tblNvC7DxyybgZZnNOj` → Gibraltar — Information Environment → `schema/table-tblNvC7DxyybgZZnNOj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNvC7DxyybgZZnNOj"`)
- `tblwOCuDKP0waGUvj8E` → Greenland — Information Environment → `schema/table-tblwOCuDKP0waGUvj8E.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwOCuDKP0waGUvj8E"`)
- `tblPkw1uz3am1nIaSWd` → Guam — Information Environment → `schema/table-tblPkw1uz3am1nIaSWd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPkw1uz3am1nIaSWd"`)
- `tbllLkvayRuS1CqiiyB` → Grenada — Information Environment → `schema/table-tbllLkvayRuS1CqiiyB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllLkvayRuS1CqiiyB"`)
- `tbl20V1TqFttMqaCsH8` → Greece — Information Environment → `schema/table-tbl20V1TqFttMqaCsH8.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl20V1TqFttMqaCsH8"`)
- `tblzCA5omu5iktk6YOd` → Jordan — Information Environment → `schema/table-tblzCA5omu5iktk6YOd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzCA5omu5iktk6YOd"`)
- `tblKP9jxpKIgrDe44tZ` → Guadeloupe — Information Environment → `schema/table-tblKP9jxpKIgrDe44tZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKP9jxpKIgrDe44tZ"`)
- `tblIDC2lpjqdtR4NE7e` → Guinea — Information Environment → `schema/table-tblIDC2lpjqdtR4NE7e.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIDC2lpjqdtR4NE7e"`)
- `tblzqoPCqOVTu9wZug7` → Iran — Information Environment → `schema/table-tblzqoPCqOVTu9wZug7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzqoPCqOVTu9wZug7"`)
- `tblJd789sRClSthYwDN` → Kenya — Information Environment → `schema/table-tblJd789sRClSthYwDN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJd789sRClSthYwDN"`)
- `tblRjr5vLpDhEtQWe6E` → Haiti — Information Environment → `schema/table-tblRjr5vLpDhEtQWe6E.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRjr5vLpDhEtQWe6E"`)
- `tblcT9qbxEpSssr5opv` → Marshall Islands — Information Environment → `schema/table-tblcT9qbxEpSssr5opv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcT9qbxEpSssr5opv"`)
- `tblPuT6AJYT0UUy3vsW` → Heard Island and McDonald Islands — Information Environment → `schema/table-tblPuT6AJYT0UUy3vsW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPuT6AJYT0UUy3vsW"`)
- `tbliHIoOv3qWryfJ5C0` → Honduras — Information Environment → `schema/table-tbliHIoOv3qWryfJ5C0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliHIoOv3qWryfJ5C0"`)
- `tblRMTLoKTcpE3yBqAq` → Holy See — Information Environment → `schema/table-tblRMTLoKTcpE3yBqAq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRMTLoKTcpE3yBqAq"`)
- `tblO2lW3tY93zPUkhOJ` → Hungary — Information Environment → `schema/table-tblO2lW3tY93zPUkhOJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO2lW3tY93zPUkhOJ"`)
- `tbldDOez8nHCEpSAV9L` → India — Information Environment → `schema/table-tbldDOez8nHCEpSAV9L.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldDOez8nHCEpSAV9L"`)
- `tblDhD3O1ogMdPVqIrJ` → Isle of Man — Information Environment → `schema/table-tblDhD3O1ogMdPVqIrJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDhD3O1ogMdPVqIrJ"`)
- `tblvSihCSWOPpQ15JYs` → Iceland — Information Environment → `schema/table-tblvSihCSWOPpQ15JYs.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvSihCSWOPpQ15JYs"`)
- `tblDyNOr1TpHGsmxM8R` → Iraq — Information Environment → `schema/table-tblDyNOr1TpHGsmxM8R.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDyNOr1TpHGsmxM8R"`)
- `tblfHbzbKH9K3lvq4Yx` → Ireland — Information Environment → `schema/table-tblfHbzbKH9K3lvq4Yx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfHbzbKH9K3lvq4Yx"`)
- `tblnIoaLUklSdHmAzV7` → Israel — Information Environment → `schema/table-tblnIoaLUklSdHmAzV7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnIoaLUklSdHmAzV7"`)
- `tblM14zB1VTnGLuqby6` → Italy — Information Environment → `schema/table-tblM14zB1VTnGLuqby6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM14zB1VTnGLuqby6"`)
- `tbljlaMroxAwdwkBO6k` → Malta — Information Environment → `schema/table-tbljlaMroxAwdwkBO6k.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljlaMroxAwdwkBO6k"`)
- `tbliMWTaJYSlLkFOf7D` → Sao Tome and Principe — Information Environment → `schema/table-tbliMWTaJYSlLkFOf7D.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliMWTaJYSlLkFOf7D"`)
- `tblmtcYQsv7nKmfQ4z8` → Jamaica — Information Environment → `schema/table-tblmtcYQsv7nKmfQ4z8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmtcYQsv7nKmfQ4z8"`)
- `tblEamr6710yUb4H6zb` → Jersey — Information Environment → `schema/table-tblEamr6710yUb4H6zb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEamr6710yUb4H6zb"`)
- `tbl5QlLlVWZzFWmwQwO` → Japan — Information Environment → `schema/table-tbl5QlLlVWZzFWmwQwO.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5QlLlVWZzFWmwQwO"`)
- `tbl8Sr4mLCfJacUOdho` → Kazakhstan — Information Environment → `schema/table-tbl8Sr4mLCfJacUOdho.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8Sr4mLCfJacUOdho"`)
- `tbl9pDn872TttF4tgZa` → Kiribati — Information Environment → `schema/table-tbl9pDn872TttF4tgZa.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9pDn872TttF4tgZa"`)
- `tbl2ECb5RUT2OC0pZY1` → Martinique — Information Environment → `schema/table-tbl2ECb5RUT2OC0pZY1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2ECb5RUT2OC0pZY1"`)
- `tbl9juFDYGDRFwKYPG3` → Mauritania — Information Environment → `schema/table-tbl9juFDYGDRFwKYPG3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9juFDYGDRFwKYPG3"`)
- `tbl4w1MWgyBz30YJHh1` → Kosovo — Information Environment → `schema/table-tbl4w1MWgyBz30YJHh1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4w1MWgyBz30YJHh1"`)
- `tblMgFCAPc0P6rIcl5L` → Malawi — Information Environment → `schema/table-tblMgFCAPc0P6rIcl5L.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMgFCAPc0P6rIcl5L"`)
- `tblvAE8EwP0LtOPBE2O` → New Zealand — Information Environment → `schema/table-tblvAE8EwP0LtOPBE2O.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvAE8EwP0LtOPBE2O"`)
- `tblUEOg7ONEbYph9HbX` → Kuwait — Information Environment → `schema/table-tblUEOg7ONEbYph9HbX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUEOg7ONEbYph9HbX"`)
- `tblyLyvNV7tUIztT9kz` → Malaysia — Information Environment → `schema/table-tblyLyvNV7tUIztT9kz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyLyvNV7tUIztT9kz"`)
- `tbl4fAS2iMK1lGit31v` → Laos — Information Environment → `schema/table-tbl4fAS2iMK1lGit31v.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4fAS2iMK1lGit31v"`)
- `tblb2LskfFxt6LPjhWJ` → Lebanon — Information Environment → `schema/table-tblb2LskfFxt6LPjhWJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblb2LskfFxt6LPjhWJ"`)
- `tblEspQGDwFz00nLxdw` → Liechtenstein — Information Environment → `schema/table-tblEspQGDwFz00nLxdw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEspQGDwFz00nLxdw"`)
- `tblgw2RjRb2D1HhF74o` → Lesotho — Information Environment → `schema/table-tblgw2RjRb2D1HhF74o.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgw2RjRb2D1HhF74o"`)
- `tbl3qPYebTHaBAzXrMS` → Liberia — Information Environment → `schema/table-tbl3qPYebTHaBAzXrMS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3qPYebTHaBAzXrMS"`)
- `tbl6Ay1pOqeEflkrG1n` → Lithuania — Information Environment → `schema/table-tbl6Ay1pOqeEflkrG1n.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6Ay1pOqeEflkrG1n"`)
- `tblfmJU6br6ujt4t2ah` → Madagascar — Information Environment → `schema/table-tblfmJU6br6ujt4t2ah.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfmJU6br6ujt4t2ah"`)
- `tbljMFpvwqYbJu2TC0N` → Moldova — Information Environment → `schema/table-tbljMFpvwqYbJu2TC0N.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljMFpvwqYbJu2TC0N"`)
- `tblBm9Zx9OJMgRliDIe` → Libya — Information Environment → `schema/table-tblBm9Zx9OJMgRliDIe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBm9Zx9OJMgRliDIe"`)
- `tblL9VALI6A61KmGpHi` → Luxembourg — Information Environment → `schema/table-tblL9VALI6A61KmGpHi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblL9VALI6A61KmGpHi"`)
- `tbl0JPpviA7gML67QQ1` → Macao — Information Environment → `schema/table-tbl0JPpviA7gML67QQ1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0JPpviA7gML67QQ1"`)
- `tbloD9sbsV1pCjqiZvx` → Maldives — Information Environment → `schema/table-tbloD9sbsV1pCjqiZvx.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloD9sbsV1pCjqiZvx"`)
- `tblNdJosP8P5m6CTV0t` → Mali — Information Environment → `schema/table-tblNdJosP8P5m6CTV0t.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNdJosP8P5m6CTV0t"`)
- `tblwFQUTGM8fLXVX6IK` → Mauritius — Information Environment → `schema/table-tblwFQUTGM8fLXVX6IK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwFQUTGM8fLXVX6IK"`)
- `tblagheb9Ed9lX1EBhA` → Mayotte — Information Environment → `schema/table-tblagheb9Ed9lX1EBhA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblagheb9Ed9lX1EBhA"`)
- `tblM8qlkT4ZAeIWnqxT` → Mexico — Information Environment → `schema/table-tblM8qlkT4ZAeIWnqxT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM8qlkT4ZAeIWnqxT"`)
- `tbloCtTCP2vrNwkwdLW` → Monaco — Information Environment → `schema/table-tbloCtTCP2vrNwkwdLW.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloCtTCP2vrNwkwdLW"`)
- `tblLJHvOvgrGn6Pzhkz` → Mongolia — Information Environment → `schema/table-tblLJHvOvgrGn6Pzhkz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLJHvOvgrGn6Pzhkz"`)
- `tblShHC6dt3g9cFSiip` → Nepal — Information Environment → `schema/table-tblShHC6dt3g9cFSiip.json` (SQL: `"bsefETWqluitbiLBUXL"."tblShHC6dt3g9cFSiip"`)
- `tblIXYtIAYjEQGQcQfo` → New Caledonia — Information Environment → `schema/table-tblIXYtIAYjEQGQcQfo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIXYtIAYjEQGQcQfo"`)
- `tbl1ZHhjcxeG0zlOtof` → Montenegro — Information Environment → `schema/table-tbl1ZHhjcxeG0zlOtof.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1ZHhjcxeG0zlOtof"`)
- `tblWcYLh978NaSBANUz` → Palau — Information Environment → `schema/table-tblWcYLh978NaSBANUz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWcYLh978NaSBANUz"`)
- `tbl6OE79C7dQg7tTF9M` → Namibia — Information Environment → `schema/table-tbl6OE79C7dQg7tTF9M.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6OE79C7dQg7tTF9M"`)
- `tblizssc5UfI5WhfGYJ` → Saint Vincent and the Grenadines — Information Environment → `schema/table-tblizssc5UfI5WhfGYJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblizssc5UfI5WhfGYJ"`)
- `tblSIkpPUv8tf7hVviG` → Oman — Information Environment → `schema/table-tblSIkpPUv8tf7hVviG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSIkpPUv8tf7hVviG"`)
- `tbl95t3Ssw6Sr33mevS` → Montserrat — Information Environment → `schema/table-tbl95t3Ssw6Sr33mevS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl95t3Ssw6Sr33mevS"`)
- `tbllVEk6NYqjrOdDlBy` → Morocco — Information Environment → `schema/table-tbllVEk6NYqjrOdDlBy.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllVEk6NYqjrOdDlBy"`)
- `tblYN3M8wvNioX9yFVq` → Rwanda — Information Environment → `schema/table-tblYN3M8wvNioX9yFVq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYN3M8wvNioX9yFVq"`)
- `tbluVhLy0IiRwXR692d` → Myanmar — Information Environment → `schema/table-tbluVhLy0IiRwXR692d.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluVhLy0IiRwXR692d"`)
- `tbl3rGdODPsIuIp07bs` → Nigeria — Information Environment → `schema/table-tbl3rGdODPsIuIp07bs.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3rGdODPsIuIp07bs"`)
- `tblKdesGuNttgpaLHPM` → Romania — Information Environment → `schema/table-tblKdesGuNttgpaLHPM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKdesGuNttgpaLHPM"`)
- `tblYLAoh2BIH1wWi2hA` → Solomon Islands — Information Environment → `schema/table-tblYLAoh2BIH1wWi2hA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYLAoh2BIH1wWi2hA"`)
- `tblpvpGwFxC22COAdCA` → Mozambique — Information Environment → `schema/table-tblpvpGwFxC22COAdCA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpvpGwFxC22COAdCA"`)
- `tblNfJWzCsuni0zK51R` → Nauru — Information Environment → `schema/table-tblNfJWzCsuni0zK51R.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNfJWzCsuni0zK51R"`)
- `tblnGccw0h1IZaI9Unm` → Netherlands — Information Environment → `schema/table-tblnGccw0h1IZaI9Unm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnGccw0h1IZaI9Unm"`)
- `tblfcNlgxHKjGAImyXf` → Nicaragua — Information Environment → `schema/table-tblfcNlgxHKjGAImyXf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfcNlgxHKjGAImyXf"`)
- `tblF8JP8KJvaPxbbgzZ` → Spain — Information Environment → `schema/table-tblF8JP8KJvaPxbbgzZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblF8JP8KJvaPxbbgzZ"`)
- `tblvfk0Uyn2bNu8vIrY` → Suriname — Information Environment → `schema/table-tblvfk0Uyn2bNu8vIrY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvfk0Uyn2bNu8vIrY"`)
- `tbl0pF1bDpFw5SxQGS5` → Niger — Information Environment → `schema/table-tbl0pF1bDpFw5SxQGS5.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0pF1bDpFw5SxQGS5"`)
- `tblCAgjpWfO6I00oO0a` → Niue — Information Environment → `schema/table-tblCAgjpWfO6I00oO0a.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCAgjpWfO6I00oO0a"`)
- `tblGPt3fps5kyt0vtH2` → North Korea — Information Environment → `schema/table-tblGPt3fps5kyt0vtH2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGPt3fps5kyt0vtH2"`)
- `tbli8n2H90QEvZAS6oL` → North Macedonia — Information Environment → `schema/table-tbli8n2H90QEvZAS6oL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli8n2H90QEvZAS6oL"`)
- `tblYb0E6ZoqUuUzyfdd` → Norfolk Island — Information Environment → `schema/table-tblYb0E6ZoqUuUzyfdd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYb0E6ZoqUuUzyfdd"`)
- `tblbPgK2alTng7VhSBy` → South Georgia and the South Sandwich Islands — Information Environment → `schema/table-tblbPgK2alTng7VhSBy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbPgK2alTng7VhSBy"`)
- `tblOpWpJg9WeT81N0sQ` → Tunisia — Information Environment → `schema/table-tblOpWpJg9WeT81N0sQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOpWpJg9WeT81N0sQ"`)
- `tblfyuAo3QYHsmbgWsv` → Northern Mariana Islands — Information Environment → `schema/table-tblfyuAo3QYHsmbgWsv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfyuAo3QYHsmbgWsv"`)
- `tblpmoIVEtwmiEdJ6uV` → Norway — Information Environment → `schema/table-tblpmoIVEtwmiEdJ6uV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpmoIVEtwmiEdJ6uV"`)
- `tblSntjPb5OfiN0mj7c` → Pakistan — Information Environment → `schema/table-tblSntjPb5OfiN0mj7c.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSntjPb5OfiN0mj7c"`)
- `tblURoCmN9WplQvZylC` → Palestine — Information Environment → `schema/table-tblURoCmN9WplQvZylC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblURoCmN9WplQvZylC"`)
- `tblV2sAyVEkVTbfBMmS` → Somalia — Information Environment → `schema/table-tblV2sAyVEkVTbfBMmS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblV2sAyVEkVTbfBMmS"`)
- `tbleiCpswaHBDDMUgqB` → Panama — Information Environment → `schema/table-tbleiCpswaHBDDMUgqB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleiCpswaHBDDMUgqB"`)
- `tbl6TSTp3nJAkKKee8t` → Timor-Leste — Information Environment → `schema/table-tbl6TSTp3nJAkKKee8t.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6TSTp3nJAkKKee8t"`)
- `tblFQtKhRNUt2WGEtDV` → Papua New Guinea — Information Environment → `schema/table-tblFQtKhRNUt2WGEtDV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFQtKhRNUt2WGEtDV"`)
- `tblcrfLxvd6HZj6XutL` → Portugal — Information Environment → `schema/table-tblcrfLxvd6HZj6XutL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcrfLxvd6HZj6XutL"`)
- `tbli6Ge1Cbzyk8Wgkff` → Paraguay — Information Environment → `schema/table-tbli6Ge1Cbzyk8Wgkff.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli6Ge1Cbzyk8Wgkff"`)
- `tblzm5ciLjysVQ05olL` → Peru — Information Environment → `schema/table-tblzm5ciLjysVQ05olL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzm5ciLjysVQ05olL"`)
- `tblTN15Z7w0jcJQ7pyY` → Russia — Information Environment → `schema/table-tblTN15Z7w0jcJQ7pyY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTN15Z7w0jcJQ7pyY"`)
- `tbltlHhw3TnNgCfqawp` → Philippines — Information Environment → `schema/table-tbltlHhw3TnNgCfqawp.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltlHhw3TnNgCfqawp"`)
- `tblZrzwgjDNNAhRNyfg` → Slovakia — Information Environment → `schema/table-tblZrzwgjDNNAhRNyfg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZrzwgjDNNAhRNyfg"`)
- `tbljlJo8ggIqOoBtv7U` → Pitcairn — Information Environment → `schema/table-tbljlJo8ggIqOoBtv7U.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljlJo8ggIqOoBtv7U"`)
- `tblARP4jA7kWRusZBxg` → Poland — Information Environment → `schema/table-tblARP4jA7kWRusZBxg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblARP4jA7kWRusZBxg"`)
- `tbl9aO32GDin1pzaQs6` → Puerto Rico — Information Environment → `schema/table-tbl9aO32GDin1pzaQs6.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9aO32GDin1pzaQs6"`)
- `tblp4o8zTqTz8V6o0Um` → Qatar — Information Environment → `schema/table-tblp4o8zTqTz8V6o0Um.json` (SQL: `"bsefETWqluitbiLBUXL"."tblp4o8zTqTz8V6o0Um"`)
- `tblfnhaLIvlogh5A4XR` → Saint Lucia — Information Environment → `schema/table-tblfnhaLIvlogh5A4XR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfnhaLIvlogh5A4XR"`)
- `tblsqJ72BcgbuPZqML8` → Republic of the Congo — Information Environment → `schema/table-tblsqJ72BcgbuPZqML8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblsqJ72BcgbuPZqML8"`)
- `tblmjH2t3M3BZZhjXXb` → Serbia — Information Environment → `schema/table-tblmjH2t3M3BZZhjXXb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmjH2t3M3BZZhjXXb"`)
- `tblr4wn499is28yWoiF` → Saint Barthélemy — Information Environment → `schema/table-tblr4wn499is28yWoiF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblr4wn499is28yWoiF"`)
- `tblRZraKDBBMcd0JiFV` → Saint Martin (French part) — Information Environment → `schema/table-tblRZraKDBBMcd0JiFV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRZraKDBBMcd0JiFV"`)
- `tblcRgps9mz60k2Rt0n` → Samoa — Information Environment → `schema/table-tblcRgps9mz60k2Rt0n.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcRgps9mz60k2Rt0n"`)
- `tbloKVjXOQdMNAmESly` → Tokelau — Information Environment → `schema/table-tbloKVjXOQdMNAmESly.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloKVjXOQdMNAmESly"`)
- `tblzdNnPXJ2eO2Z1Clz` → Trinidad and Tobago — Information Environment → `schema/table-tblzdNnPXJ2eO2Z1Clz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzdNnPXJ2eO2Z1Clz"`)
- `tblzN2KQZEeWA8n28Xb` → Réunion — Information Environment → `schema/table-tblzN2KQZEeWA8n28Xb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzN2KQZEeWA8n28Xb"`)
- `tblEtOzQUBa0wBUCg5H` → Svalbard and Jan Mayen — Information Environment → `schema/table-tblEtOzQUBa0wBUCg5H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEtOzQUBa0wBUCg5H"`)
- `tbllnPGzzRlpruwCZDz` → Saint Helena, Ascension and Tristan da Cunha — Information Environment → `schema/table-tbllnPGzzRlpruwCZDz.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllnPGzzRlpruwCZDz"`)
- `tblNKNL1ReyJUspcMIr` → South Korea — Information Environment → `schema/table-tblNKNL1ReyJUspcMIr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNKNL1ReyJUspcMIr"`)
- `tbl1xFESaZFj2aSUWBm` → Saint Kitts and Nevis — Information Environment → `schema/table-tbl1xFESaZFj2aSUWBm.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1xFESaZFj2aSUWBm"`)
- `tblbQzIbTZySiEz2HN5` → Saint Pierre and Miquelon — Information Environment → `schema/table-tblbQzIbTZySiEz2HN5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbQzIbTZySiEz2HN5"`)
- `tblawyGU8eDvqVT1K5Z` → San Marino — Information Environment → `schema/table-tblawyGU8eDvqVT1K5Z.json` (SQL: `"bsefETWqluitbiLBUXL"."tblawyGU8eDvqVT1K5Z"`)
- `tblHLGPLNWe7PK7IYAh` → Singapore — Information Environment → `schema/table-tblHLGPLNWe7PK7IYAh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHLGPLNWe7PK7IYAh"`)
- `tblQOjqmKkF7k2r6l8W` → Switzerland — Information Environment → `schema/table-tblQOjqmKkF7k2r6l8W.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQOjqmKkF7k2r6l8W"`)
- `tblIQSck1idZ8KPCTdB` → Saudi Arabia — Information Environment → `schema/table-tblIQSck1idZ8KPCTdB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIQSck1idZ8KPCTdB"`)
- `tbluEsQxEFdbCYNGxUQ` → Senegal — Information Environment → `schema/table-tbluEsQxEFdbCYNGxUQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluEsQxEFdbCYNGxUQ"`)
- `tbla0hzZmxQlGtW4XXY` → Sierra Leone — Information Environment → `schema/table-tbla0hzZmxQlGtW4XXY.json` (SQL: `"bsefETWqluitbiLBUXL"."tbla0hzZmxQlGtW4XXY"`)
- `tblLtS9WSeHNALiiMlf` → South Africa — Information Environment → `schema/table-tblLtS9WSeHNALiiMlf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLtS9WSeHNALiiMlf"`)
- `tblRFRkQUBBu0KfP0AX` → Seychelles — Information Environment → `schema/table-tblRFRkQUBBu0KfP0AX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRFRkQUBBu0KfP0AX"`)
- `tbllaRjFIPPxTGktZJv` → United States Minor Outlying Islands — Information Environment → `schema/table-tbllaRjFIPPxTGktZJv.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllaRjFIPPxTGktZJv"`)
- `tbl31qNWk9PM6LY8Meo` → Sint Maarten (Dutch part) — Information Environment → `schema/table-tbl31qNWk9PM6LY8Meo.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl31qNWk9PM6LY8Meo"`)
- `tbl2R9T4HZf1H89mBZl` → Slovenia — Information Environment → `schema/table-tbl2R9T4HZf1H89mBZl.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2R9T4HZf1H89mBZl"`)
- `tblpo3DWdk70BureNpN` → South Sudan — Information Environment → `schema/table-tblpo3DWdk70BureNpN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpo3DWdk70BureNpN"`)
- `tblRJMw0k46skkIXUJN` → Sri Lanka — Information Environment → `schema/table-tblRJMw0k46skkIXUJN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRJMw0k46skkIXUJN"`)
- `tbla5zyFv8VzWIxe1La` → Sudan — Information Environment → `schema/table-tbla5zyFv8VzWIxe1La.json` (SQL: `"bsefETWqluitbiLBUXL"."tbla5zyFv8VzWIxe1La"`)
- `tblM8kNoek5nJqsYpn8` → Sweden — Information Environment → `schema/table-tblM8kNoek5nJqsYpn8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM8kNoek5nJqsYpn8"`)
- `tblL9j0FfDNLfZiscwC` → Syria — Information Environment → `schema/table-tblL9j0FfDNLfZiscwC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblL9j0FfDNLfZiscwC"`)
- `tblSqaefB4aiWKUzXLZ` → Tajikistan — Information Environment → `schema/table-tblSqaefB4aiWKUzXLZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSqaefB4aiWKUzXLZ"`)
- `tbl6JlCDAtuZlbMN1f1` → Taiwan — Information Environment → `schema/table-tbl6JlCDAtuZlbMN1f1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6JlCDAtuZlbMN1f1"`)
- `tblhVoRPLLP4xqEGvYC` → Tonga — Information Environment → `schema/table-tblhVoRPLLP4xqEGvYC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhVoRPLLP4xqEGvYC"`)
- `tbl4esBnkvkCtaohxpn` → Thailand — Information Environment → `schema/table-tbl4esBnkvkCtaohxpn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4esBnkvkCtaohxpn"`)
- `tbluofCHbE5GPNjmnh2` → Tanzania — Information Environment → `schema/table-tbluofCHbE5GPNjmnh2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluofCHbE5GPNjmnh2"`)
- `tblzxybTTrjJNYS1zpY` → Togo — Information Environment → `schema/table-tblzxybTTrjJNYS1zpY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzxybTTrjJNYS1zpY"`)
- `tbl6Iylmtq6R2ykvjrT` → Turkmenistan — Information Environment → `schema/table-tbl6Iylmtq6R2ykvjrT.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6Iylmtq6R2ykvjrT"`)
- `tblKmn6v7pCf74TjPKT` → Turks and Caicos Islands — Information Environment → `schema/table-tblKmn6v7pCf74TjPKT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKmn6v7pCf74TjPKT"`)
- `tblqpGY0PefpHmstPxt` → United Kingdom — Information Environment → `schema/table-tblqpGY0PefpHmstPxt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqpGY0PefpHmstPxt"`)
- `tbl3tt0e3V4Y3a4U7K2` → Tuvalu — Information Environment → `schema/table-tbl3tt0e3V4Y3a4U7K2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3tt0e3V4Y3a4U7K2"`)
- `tblUSkEmTDEnLsvEnnl` → Türkiye — Information Environment → `schema/table-tblUSkEmTDEnLsvEnnl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUSkEmTDEnLsvEnnl"`)
- `tbloxvCB3egs1YUitJL` → Uganda — Information Environment → `schema/table-tbloxvCB3egs1YUitJL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloxvCB3egs1YUitJL"`)
- `tbljXRqKzsJi7lk8quL` → Uzbekistan — Information Environment → `schema/table-tbljXRqKzsJi7lk8quL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljXRqKzsJi7lk8quL"`)
- `tblLNBXWt67hpjasIaG` → Ukraine — Information Environment → `schema/table-tblLNBXWt67hpjasIaG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLNBXWt67hpjasIaG"`)
- `tbloMM557gG6F2qjyKr` → United Arab Emirates — Information Environment → `schema/table-tbloMM557gG6F2qjyKr.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloMM557gG6F2qjyKr"`)
- `tbl4zYdGN3IzWAjoyKn` → Zambia — Information Environment → `schema/table-tbl4zYdGN3IzWAjoyKn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4zYdGN3IzWAjoyKn"`)
- `tblK9qy6kainn0Apm20` → United States — Information Environment → `schema/table-tblK9qy6kainn0Apm20.json` (SQL: `"bsefETWqluitbiLBUXL"."tblK9qy6kainn0Apm20"`)
- `tblfvZp4LklygfI2dR2` → Venezuela — Information Environment → `schema/table-tblfvZp4LklygfI2dR2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfvZp4LklygfI2dR2"`)
- `tblYAeqX90PmpC1ckIv` → Vanuatu — Information Environment → `schema/table-tblYAeqX90PmpC1ckIv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYAeqX90PmpC1ckIv"`)
- `tblQhI1gFiot94Vqf3V` → Vietnam — Information Environment → `schema/table-tblQhI1gFiot94Vqf3V.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQhI1gFiot94Vqf3V"`)
- `tblBEfdrdbPijAwvCsD` → Virgin Islands, British — Information Environment → `schema/table-tblBEfdrdbPijAwvCsD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBEfdrdbPijAwvCsD"`)
- `tblbQBV7oXSGeQQo1lh` → Virgin Islands, U.S. — Information Environment → `schema/table-tblbQBV7oXSGeQQo1lh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbQBV7oXSGeQQo1lh"`)
- `tbll1iN5vAgJydr9AED` → Wallis and Futuna — Information Environment → `schema/table-tbll1iN5vAgJydr9AED.json` (SQL: `"bsefETWqluitbiLBUXL"."tbll1iN5vAgJydr9AED"`)
- `tblDoq1cL939rSG0nf5` → Western Sahara — Information Environment → `schema/table-tblDoq1cL939rSG0nf5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDoq1cL939rSG0nf5"`)
- `tblIS4JXgThhPL5DeVy` → Yemen — Information Environment → `schema/table-tblIS4JXgThhPL5DeVy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIS4JXgThhPL5DeVy"`)
- `tbllNaIf71xF65yQXUQ` → Zimbabwe — Information Environment → `schema/table-tbllNaIf71xF65yQXUQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllNaIf71xF65yQXUQ"`)
- `tblGHUGUNVp8NKgWHAr` → Åland Islands — Information Environment → `schema/table-tblGHUGUNVp8NKgWHAr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGHUGUNVp8NKgWHAr"`)
- `tbl6izOkXQIFh59D58F` → Uruguay — Information Environment → `schema/table-tbl6izOkXQIFh59D58F.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6izOkXQIFh59D58F"`)
- `tblmCKmnJltTtymbnSb` → Information Environment — Indicator Dictionary → `schema/table-tblmCKmnJltTtymbnSb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmCKmnJltTtymbnSb"`)
- `tblO4DJWNTtUbpsFXV1` → 01_Core_Socio_Economics → `schema/table-tblO4DJWNTtUbpsFXV1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO4DJWNTtUbpsFXV1"`)
- `tbldkvN5glazjERDful` → 02_Digital_Hardware_and_Grid → `schema/table-tbldkvN5glazjERDful.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldkvN5glazjERDful"`)
- `tblaUgBMZbrAGPAkIHH` → Austria — Information Environment → `schema/table-tblaUgBMZbrAGPAkIHH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaUgBMZbrAGPAkIHH"`)
- `tblNFImQysE4JK8rlZn` → Bulgaria — Information Environment → `schema/table-tblNFImQysE4JK8rlZn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNFImQysE4JK8rlZn"`)
- `tbl7xztIOuWZJNqtZSk` → Albania — Information Environment → `schema/table-tbl7xztIOuWZJNqtZSk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7xztIOuWZJNqtZSk"`)
- `tblIbJ30UpSjMMPNFIU` → American Samoa — Information Environment → `schema/table-tblIbJ30UpSjMMPNFIU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIbJ30UpSjMMPNFIU"`)
- `tblMr0WHJ9IvX00IR44` → Algeria — Information Environment → `schema/table-tblMr0WHJ9IvX00IR44.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMr0WHJ9IvX00IR44"`)
- `tblb27BhTBe2p6eihxX` → Australia — Information Environment → `schema/table-tblb27BhTBe2p6eihxX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblb27BhTBe2p6eihxX"`)
- `tbllBxKA7WLrtWzBrN0` → Andorra — Information Environment → `schema/table-tbllBxKA7WLrtWzBrN0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllBxKA7WLrtWzBrN0"`)
- `tblwRY4wgb4jmOSEsPO` → Angola — Information Environment → `schema/table-tblwRY4wgb4jmOSEsPO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwRY4wgb4jmOSEsPO"`)
- `tblPasMZGt0VCk1iRbP` → Cabo Verde — Information Environment → `schema/table-tblPasMZGt0VCk1iRbP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPasMZGt0VCk1iRbP"`)
- `tbllHM0oEV4bqQhCfdk` → Anguilla — Information Environment → `schema/table-tbllHM0oEV4bqQhCfdk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllHM0oEV4bqQhCfdk"`)
- `tbl0smjxIg43BgkvvKj` → Antigua and Barbuda — Information Environment → `schema/table-tbl0smjxIg43BgkvvKj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0smjxIg43BgkvvKj"`)
- `tblGYeL2mDGY6t4rZ3T` → Argentina — Information Environment → `schema/table-tblGYeL2mDGY6t4rZ3T.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGYeL2mDGY6t4rZ3T"`)
- `tblBF11IH1ajru9whGs` → Antarctica — Information Environment → `schema/table-tblBF11IH1ajru9whGs.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBF11IH1ajru9whGs"`)
- `tblqf6ArFTwZ8VyDcZv` → Armenia — Information Environment → `schema/table-tblqf6ArFTwZ8VyDcZv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqf6ArFTwZ8VyDcZv"`)
- `tblBxCKiCEAfgsTdu43` → Barbados — Information Environment → `schema/table-tblBxCKiCEAfgsTdu43.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBxCKiCEAfgsTdu43"`)
- `tblTLl3apwfGtb6PwKP` → Belarus — Information Environment → `schema/table-tblTLl3apwfGtb6PwKP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTLl3apwfGtb6PwKP"`)
- `tblZI2qjGK7WDYrlJjb` → Benin — Information Environment → `schema/table-tblZI2qjGK7WDYrlJjb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZI2qjGK7WDYrlJjb"`)
- `tblNy4bxmjv2DF8unmy` → Bhutan — Information Environment → `schema/table-tblNy4bxmjv2DF8unmy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNy4bxmjv2DF8unmy"`)
- `tblgRnH0wlv8feynLaB` → Bermuda — Information Environment → `schema/table-tblgRnH0wlv8feynLaB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgRnH0wlv8feynLaB"`)
- `tbl5M6UriX3uMIer8d6` → Bosnia and Herzegovina — Information Environment → `schema/table-tbl5M6UriX3uMIer8d6.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5M6UriX3uMIer8d6"`)
- `tblFJcNqO8zi589GGSE` → Bolivia — Information Environment → `schema/table-tblFJcNqO8zi589GGSE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFJcNqO8zi589GGSE"`)
- `tbl2OrXQOpjhiboY4ob` → Cameroon — Information Environment → `schema/table-tbl2OrXQOpjhiboY4ob.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2OrXQOpjhiboY4ob"`)
- `tbl94TzTClpyAOtAtlI` → Cyprus — Information Environment → `schema/table-tbl94TzTClpyAOtAtlI.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl94TzTClpyAOtAtlI"`)
- `tblZm6a50UfoNetcL73` → Brazil — Information Environment → `schema/table-tblZm6a50UfoNetcL73.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZm6a50UfoNetcL73"`)
- `tblpiFkyR0RSxw5zs1E` → Burundi — Information Environment → `schema/table-tblpiFkyR0RSxw5zs1E.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpiFkyR0RSxw5zs1E"`)
- `tblTdOnKVBXLA1qI5TS` → Cambodia — Information Environment → `schema/table-tblTdOnKVBXLA1qI5TS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTdOnKVBXLA1qI5TS"`)
- `tbl5ZHk95lT0kztpYRe` → Canada — Information Environment → `schema/table-tbl5ZHk95lT0kztpYRe.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5ZHk95lT0kztpYRe"`)
- `tblybJhcaPlzgYEP7nh` → Cayman Islands — Information Environment → `schema/table-tblybJhcaPlzgYEP7nh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblybJhcaPlzgYEP7nh"`)
- `tbl9OpTEGCJ1HI6MI9t` → Chile — Information Environment → `schema/table-tbl9OpTEGCJ1HI6MI9t.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9OpTEGCJ1HI6MI9t"`)
- `tblSp77xayI5StZv5Qo` → Central African Republic — Information Environment → `schema/table-tblSp77xayI5StZv5Qo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSp77xayI5StZv5Qo"`)
- `tbl3pHGR8LgcY06eLjf` → China — Information Environment → `schema/table-tbl3pHGR8LgcY06eLjf.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3pHGR8LgcY06eLjf"`)
- `tbl8lkLQoz4BwEitx6f` → Czechia — Information Environment → `schema/table-tbl8lkLQoz4BwEitx6f.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8lkLQoz4BwEitx6f"`)
- `tblCz7qV6Y928wlEElK` → Comoros — Information Environment → `schema/table-tblCz7qV6Y928wlEElK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCz7qV6Y928wlEElK"`)
- `tblK7DdqWuGFPmxlygv` → Colombia — Information Environment → `schema/table-tblK7DdqWuGFPmxlygv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblK7DdqWuGFPmxlygv"`)
- `tblxvWF7F79OEK6bjqD` → Croatia — Information Environment → `schema/table-tblxvWF7F79OEK6bjqD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxvWF7F79OEK6bjqD"`)
- `tblc3RNBpFhgELheHah` → Germany — Information Environment → `schema/table-tblc3RNBpFhgELheHah.json` (SQL: `"bsefETWqluitbiLBUXL"."tblc3RNBpFhgELheHah"`)
- `tblXeeSkZTXSf35mnZS` → Information Environment — Country Index → `schema/table-tblXeeSkZTXSf35mnZS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXeeSkZTXSf35mnZS"`)
- `tblEPIp65ctHGFW44Qz` → Information Environment — Review Log → `schema/table-tblEPIp65ctHGFW44Qz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEPIp65ctHGFW44Qz"`)
- `tblvKiRRkaK21qO8u7z` → Information Environment — Research Review → `schema/table-tblvKiRRkaK21qO8u7z.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvKiRRkaK21qO8u7z"`)
- `tblZzKSpHJ81XSZyywT` → 03_Media_and_Social_Ecosystem → `schema/table-tblZzKSpHJ81XSZyywT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZzKSpHJ81XSZyywT"`)
- `tblvnddU8lOXhNoetW4` → 05_Mobility_and_Demographics → `schema/table-tblvnddU8lOXhNoetW4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvnddU8lOXhNoetW4"`)
- `tblFGmEnpC8SB53A9hP` → Official_Media_Outlets → `schema/table-tblFGmEnpC8SB53A9hP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFGmEnpC8SB53A9hP"`)
- `tblpHDbQfFrRgVE83Zv` → Official_Publication_Archive → `schema/table-tblpHDbQfFrRgVE83Zv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpHDbQfFrRgVE83Zv"`)
- `tblxJ17aow4CuFJ7xCT` → Command Source Reference → `schema/table-tblxJ17aow4CuFJ7xCT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxJ17aow4CuFJ7xCT"`)
- `tblCIeMuDN17d1JUwHS` → 07_Global_Illicit_Actors → `schema/table-tblCIeMuDN17d1JUwHS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCIeMuDN17d1JUwHS"`)
- `tblcrgK1sk5tjJEqxLN` → Combatant Media → `schema/table-tblcrgK1sk5tjJEqxLN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcrgK1sk5tjJEqxLN"`)
- `tblXUbv1nuRZxla9LFy` → Country PMESII → `schema/table-tblXUbv1nuRZxla9LFy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXUbv1nuRZxla9LFy"`)
- `tblwn9gEpQxHecmYbDo` → NATO — Doctrinal References → `schema/table-tblwn9gEpQxHecmYbDo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwn9gEpQxHecmYbDo"`)
- `tbluM6kh089ADTWqrz0` → Foreign Intelligence & Policy — Documents → `schema/table-tbluM6kh089ADTWqrz0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluM6kh089ADTWqrz0"`)
- `tblF1CfiBrJs5eITWb9` → Foreign Intelligence & Policy — Source Audit → `schema/table-tblF1CfiBrJs5eITWb9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblF1CfiBrJs5eITWb9"`)
- `tbl10wmGqYeSoXUQGqi` → Foreign Intelligence & Policy — Country Coverage → `schema/table-tbl10wmGqYeSoXUQGqi.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl10wmGqYeSoXUQGqi"`)
- `tblzkdPG5Ng9zSklyLS` → Doctrinal References → `schema/table-tblzkdPG5Ng9zSklyLS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzkdPG5Ng9zSklyLS"`)
- `tbl3c8a3k41BMaEbwzD` → Deliverable Format Standards → `schema/table-tbl3c8a3k41BMaEbwzD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3c8a3k41BMaEbwzD"`)
- `tblULfC68BmLpUAd4bZ` → Foreign Intelligence & Policy — Coverage → `schema/table-tblULfC68BmLpUAd4bZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblULfC68BmLpUAd4bZ"`)
- `tbl9BPfWO89y1HxMvIj` → Collected Source Material → `schema/table-tbl9BPfWO89y1HxMvIj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9BPfWO89y1HxMvIj"`)
- `tblXRKE2RtsTUgqyALK` → Rival Ads Media → `schema/table-tblXRKE2RtsTUgqyALK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXRKE2RtsTUgqyALK"`)
- `tblMD41i9RNhNFuIi9o` → Doctrinal Country Index → `schema/table-tblMD41i9RNhNFuIi9o.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMD41i9RNhNFuIi9o"`)
- `tblW1FIoMO14k9vSuQk` → Algeria — Doctrinal References → `schema/table-tblW1FIoMO14k9vSuQk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblW1FIoMO14k9vSuQk"`)
- `tblxv4InGbHHqfpbTVc` → American Samoa — Doctrinal References → `schema/table-tblxv4InGbHHqfpbTVc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxv4InGbHHqfpbTVc"`)
- `tblICuLR55hjDWT0Vkd` → Azerbaijan — Doctrinal References → `schema/table-tblICuLR55hjDWT0Vkd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblICuLR55hjDWT0Vkd"`)
- `tblfQsM9IMu1TE5Z2zg` → Afghanistan — Doctrinal References → `schema/table-tblfQsM9IMu1TE5Z2zg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfQsM9IMu1TE5Z2zg"`)
- `tblRV9izZtWpLxHR5fx` → Ethiopia — Doctrinal References → `schema/table-tblRV9izZtWpLxHR5fx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRV9izZtWpLxHR5fx"`)
- `tblJcvCGhESaKmo0Vdy` → Greece — Doctrinal References → `schema/table-tblJcvCGhESaKmo0Vdy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJcvCGhESaKmo0Vdy"`)
- `tblIyDHc8x34vzzzhMX` → Indonesia — Doctrinal References → `schema/table-tblIyDHc8x34vzzzhMX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIyDHc8x34vzzzhMX"`)
- `tblDAwDqVZ9rARm7Y01` → Moldova — Doctrinal References → `schema/table-tblDAwDqVZ9rARm7Y01.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDAwDqVZ9rARm7Y01"`)
- `tblUKOE1UiYXQGSzBTa` → Albania — Doctrinal References → `schema/table-tblUKOE1UiYXQGSzBTa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUKOE1UiYXQGSzBTa"`)
- `tblf8f1bUFs9HzsiWU6` → Andorra — Doctrinal References → `schema/table-tblf8f1bUFs9HzsiWU6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblf8f1bUFs9HzsiWU6"`)
- `tblVrwnlCGz1Ew4Bo99` → Angola — Doctrinal References → `schema/table-tblVrwnlCGz1Ew4Bo99.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVrwnlCGz1Ew4Bo99"`)
- `tbldLm7FPW0s4gj0Qeg` → Cocos (Keeling) Islands — Doctrinal References → `schema/table-tbldLm7FPW0s4gj0Qeg.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldLm7FPW0s4gj0Qeg"`)
- `tblzapefGTvA2g8orzm` → Haiti — Doctrinal References → `schema/table-tblzapefGTvA2g8orzm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzapefGTvA2g8orzm"`)
- `tblovSgHLMsnwIMp8SM` → Anguilla — Doctrinal References → `schema/table-tblovSgHLMsnwIMp8SM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblovSgHLMsnwIMp8SM"`)
- `tblulCbi9QGXWxnFehD` → Antarctica — Doctrinal References → `schema/table-tblulCbi9QGXWxnFehD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblulCbi9QGXWxnFehD"`)
- `tbllSf1Mb3Z2mkc3q06` → Armenia — Doctrinal References → `schema/table-tbllSf1Mb3Z2mkc3q06.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllSf1Mb3Z2mkc3q06"`)
- `tblswPw0dWc5ORn2dfp` → Belarus — Doctrinal References → `schema/table-tblswPw0dWc5ORn2dfp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblswPw0dWc5ORn2dfp"`)
- `tblCjwy6sCNiFfwaYf3` → Belgium — Doctrinal References → `schema/table-tblCjwy6sCNiFfwaYf3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCjwy6sCNiFfwaYf3"`)
- `tbl8nXtZTJlHgoCXgk1` → Belize — Doctrinal References → `schema/table-tbl8nXtZTJlHgoCXgk1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8nXtZTJlHgoCXgk1"`)
- `tblHvYr8kladKoL7SEB` → Antigua and Barbuda — Doctrinal References → `schema/table-tblHvYr8kladKoL7SEB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHvYr8kladKoL7SEB"`)
- `tbl2vi0X8mUQkPFrEKo` → Argentina — Doctrinal References → `schema/table-tbl2vi0X8mUQkPFrEKo.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2vi0X8mUQkPFrEKo"`)
- `tblhFn84FxkhFRSvvux` → Benin — Doctrinal References → `schema/table-tblhFn84FxkhFRSvvux.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhFn84FxkhFRSvvux"`)
- `tblf0SSX846TfuOIefO` → Botswana — Doctrinal References → `schema/table-tblf0SSX846TfuOIefO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblf0SSX846TfuOIefO"`)
- `tbl0niGQjYOjHwFVtVa` → Bouvet Island — Doctrinal References → `schema/table-tbl0niGQjYOjHwFVtVa.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0niGQjYOjHwFVtVa"`)
- `tblGQkngxiBV2S7v8SR` → Brazil — Doctrinal References → `schema/table-tblGQkngxiBV2S7v8SR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGQkngxiBV2S7v8SR"`)
- `tblzZOmaE8uJkhK5Vb5` → Aruba — Doctrinal References → `schema/table-tblzZOmaE8uJkhK5Vb5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzZOmaE8uJkhK5Vb5"`)
- `tblvITatEF3FzcmIwHH` → Bolivia — Doctrinal References → `schema/table-tblvITatEF3FzcmIwHH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvITatEF3FzcmIwHH"`)
- `tblW0o2oyw55sqsDyF4` → Falkland Islands (Malvinas) — Doctrinal References → `schema/table-tblW0o2oyw55sqsDyF4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblW0o2oyw55sqsDyF4"`)
- `tblMurRUFyraBEyEuKb` → Germany — Doctrinal References → `schema/table-tblMurRUFyraBEyEuKb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMurRUFyraBEyEuKb"`)
- `tbl1pUSnX0O6umhhQDT` → Guinea — Doctrinal References → `schema/table-tbl1pUSnX0O6umhhQDT.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1pUSnX0O6umhhQDT"`)
- `tblfldyHzA9fJCtYgLP` → Honduras — Doctrinal References → `schema/table-tblfldyHzA9fJCtYgLP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfldyHzA9fJCtYgLP"`)
- `tblKIIcDKiXQ4QrRfjE` → Austria — Doctrinal References → `schema/table-tblKIIcDKiXQ4QrRfjE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKIIcDKiXQ4QrRfjE"`)
- `tblDINSUkzqFTN1wedM` → Bangladesh — Doctrinal References → `schema/table-tblDINSUkzqFTN1wedM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDINSUkzqFTN1wedM"`)
- `tblFW0YsTcWbfW7rGj3` → China — Doctrinal References → `schema/table-tblFW0YsTcWbfW7rGj3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFW0YsTcWbfW7rGj3"`)
- `tblzas5xV9czM8yY9tc` → Australia — Doctrinal References → `schema/table-tblzas5xV9czM8yY9tc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzas5xV9czM8yY9tc"`)
- `tbln7gj0yWRvuOehjvb` → Bahamas — Doctrinal References → `schema/table-tbln7gj0yWRvuOehjvb.json` (SQL: `"bsefETWqluitbiLBUXL"."tbln7gj0yWRvuOehjvb"`)
- `tbljn9TB6jqaNogAvpV` → Bermuda — Doctrinal References → `schema/table-tbljn9TB6jqaNogAvpV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljn9TB6jqaNogAvpV"`)
- `tbl0WNdkllyJ0p5rnZi` → Bosnia and Herzegovina — Doctrinal References → `schema/table-tbl0WNdkllyJ0p5rnZi.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0WNdkllyJ0p5rnZi"`)
- `tbl9nABZoxR9QHMyW1h` → Bahrain — Doctrinal References → `schema/table-tbl9nABZoxR9QHMyW1h.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9nABZoxR9QHMyW1h"`)
- `tblBrAfr2B8o7GnkOn1` → Barbados — Doctrinal References → `schema/table-tblBrAfr2B8o7GnkOn1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBrAfr2B8o7GnkOn1"`)
- `tblGUIRrM3puHJiii8e` → Cabo Verde — Doctrinal References → `schema/table-tblGUIRrM3puHJiii8e.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGUIRrM3puHJiii8e"`)
- `tbltrFm7GbbPI4MVgBw` → Christmas Island — Doctrinal References → `schema/table-tbltrFm7GbbPI4MVgBw.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltrFm7GbbPI4MVgBw"`)
- `tblX1GFHm9y9TnCKt7p` → Gabon — Doctrinal References → `schema/table-tblX1GFHm9y9TnCKt7p.json` (SQL: `"bsefETWqluitbiLBUXL"."tblX1GFHm9y9TnCKt7p"`)
- `tblOzHUuSdGQcwy2Svp` → Heard Island and McDonald Islands — Doctrinal References → `schema/table-tblOzHUuSdGQcwy2Svp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOzHUuSdGQcwy2Svp"`)
- `tblmY8P1lyXUBO7heBJ` → Myanmar — Doctrinal References → `schema/table-tblmY8P1lyXUBO7heBJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmY8P1lyXUBO7heBJ"`)
- `tblb7TCYNeK5Z8RfgIH` → Nepal — Doctrinal References → `schema/table-tblb7TCYNeK5Z8RfgIH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblb7TCYNeK5Z8RfgIH"`)
- `tblLrh7SqZYeQUoiRld` → Bhutan — Doctrinal References → `schema/table-tblLrh7SqZYeQUoiRld.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLrh7SqZYeQUoiRld"`)
- `tbl3pKLxsEEi8LAk3TZ` → Guadeloupe — Doctrinal References → `schema/table-tbl3pKLxsEEi8LAk3TZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3pKLxsEEi8LAk3TZ"`)
- `tbl5ysy8IQkCbhSW7Ni` → Israel — Doctrinal References → `schema/table-tbl5ysy8IQkCbhSW7Ni.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5ysy8IQkCbhSW7Ni"`)
- `tblK4hCK6EMjYFDlOOL` → Montserrat — Doctrinal References → `schema/table-tblK4hCK6EMjYFDlOOL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblK4hCK6EMjYFDlOOL"`)
- `tblddlKak7eBwX9iglh` → Bonaire, Sint Eustatius and Saba — Doctrinal References → `schema/table-tblddlKak7eBwX9iglh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblddlKak7eBwX9iglh"`)
- `tblpqBgfGkzh8xsrYfh` → British Indian Ocean Territory — Doctrinal References → `schema/table-tblpqBgfGkzh8xsrYfh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpqBgfGkzh8xsrYfh"`)
- `tbltUUgMmPaNnsYoO8t` → Kiribati — Doctrinal References → `schema/table-tbltUUgMmPaNnsYoO8t.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltUUgMmPaNnsYoO8t"`)
- `tblLRbwrkPPxFNNiyOc` → Philippines — Doctrinal References → `schema/table-tblLRbwrkPPxFNNiyOc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLRbwrkPPxFNNiyOc"`)
- `tbluhGDTDzi4boQutFv` → Brunei — Doctrinal References → `schema/table-tbluhGDTDzi4boQutFv.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluhGDTDzi4boQutFv"`)
- `tbluCDbYON4Pim061cE` → Bulgaria — Doctrinal References → `schema/table-tbluCDbYON4Pim061cE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluCDbYON4Pim061cE"`)
- `tblSybeMSuCgc1jClGa` → Luxembourg — Doctrinal References → `schema/table-tblSybeMSuCgc1jClGa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSybeMSuCgc1jClGa"`)
- `tblODQZx4kEQohIKNtW` → Papua New Guinea — Doctrinal References → `schema/table-tblODQZx4kEQohIKNtW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblODQZx4kEQohIKNtW"`)
- `tblhuB0aejpZBmy8VK3` → San Marino — Doctrinal References → `schema/table-tblhuB0aejpZBmy8VK3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhuB0aejpZBmy8VK3"`)
- `tblGvDgmO5MA2QqwjQw` → South Sudan — Doctrinal References → `schema/table-tblGvDgmO5MA2QqwjQw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGvDgmO5MA2QqwjQw"`)
- `tblWvth0w0oO3VMfFb6` → Burundi — Doctrinal References → `schema/table-tblWvth0w0oO3VMfFb6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWvth0w0oO3VMfFb6"`)
- `tblRDrh84dQylVVd8TA` → Burkina Faso — Doctrinal References → `schema/table-tblRDrh84dQylVVd8TA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRDrh84dQylVVd8TA"`)
- `tblJyaw1ZfSWCo3MHSO` → Cambodia — Doctrinal References → `schema/table-tblJyaw1ZfSWCo3MHSO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJyaw1ZfSWCo3MHSO"`)
- `tblSOrT3nus2H9sKl1N` → Cameroon — Doctrinal References → `schema/table-tblSOrT3nus2H9sKl1N.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSOrT3nus2H9sKl1N"`)
- `tbl4plFuiVB6rjF2xkQ` → Central African Republic — Doctrinal References → `schema/table-tbl4plFuiVB6rjF2xkQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4plFuiVB6rjF2xkQ"`)
- `tblxDn346xGVBWP2aqN` → Chad — Doctrinal References → `schema/table-tblxDn346xGVBWP2aqN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxDn346xGVBWP2aqN"`)
- `tblJP6HSoiQa140IbBL` → El Salvador — Doctrinal References → `schema/table-tblJP6HSoiQa140IbBL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJP6HSoiQa140IbBL"`)
- `tbl1j4NGhsqSkLWijHn` → Japan — Doctrinal References → `schema/table-tbl1j4NGhsqSkLWijHn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1j4NGhsqSkLWijHn"`)
- `tblR8YbDublIxGEL1DZ` → Libya — Doctrinal References → `schema/table-tblR8YbDublIxGEL1DZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR8YbDublIxGEL1DZ"`)
- `tblXCcHo57tKQyIUB5a` → Canada — Doctrinal References → `schema/table-tblXCcHo57tKQyIUB5a.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXCcHo57tKQyIUB5a"`)
- `tblh84flVmnHU8nkak2` → Croatia — Doctrinal References → `schema/table-tblh84flVmnHU8nkak2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblh84flVmnHU8nkak2"`)
- `tblRFk5BxBEKMFbuQ1H` → Holy See — Doctrinal References → `schema/table-tblRFk5BxBEKMFbuQ1H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRFk5BxBEKMFbuQ1H"`)
- `tblVg9IwINk4I0jaF3i` → Ireland — Doctrinal References → `schema/table-tblVg9IwINk4I0jaF3i.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVg9IwINk4I0jaF3i"`)
- `tblT6e2OtR5e8719j36` → Macao — Doctrinal References → `schema/table-tblT6e2OtR5e8719j36.json` (SQL: `"bsefETWqluitbiLBUXL"."tblT6e2OtR5e8719j36"`)
- `tblzOXIGprY974XrI4K` → Cayman Islands — Doctrinal References → `schema/table-tblzOXIGprY974XrI4K.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzOXIGprY974XrI4K"`)
- `tblNUCXeLqlOpjOLdk5` → Czechia — Doctrinal References → `schema/table-tblNUCXeLqlOpjOLdk5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNUCXeLqlOpjOLdk5"`)
- `tblCcO02bG2kMYWtRR6` → Côte d'Ivoire — Doctrinal References → `schema/table-tblCcO02bG2kMYWtRR6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCcO02bG2kMYWtRR6"`)
- `tblC9N3263qviZrsxV8` → Lesotho — Doctrinal References → `schema/table-tblC9N3263qviZrsxV8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblC9N3263qviZrsxV8"`)
- `tbl2ipiQ1FyTDDzERQV` → Chile — Doctrinal References → `schema/table-tbl2ipiQ1FyTDDzERQV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2ipiQ1FyTDDzERQV"`)
- `tblXX3uqotXF9JESexz` → Colombia — Doctrinal References → `schema/table-tblXX3uqotXF9JESexz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXX3uqotXF9JESexz"`)
- `tblqi2fKeZ4n6PljAHx` → Equatorial Guinea — Doctrinal References → `schema/table-tblqi2fKeZ4n6PljAHx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqi2fKeZ4n6PljAHx"`)
- `tblwWj1V66oM5rMW7EF` → Estonia — Doctrinal References → `schema/table-tblwWj1V66oM5rMW7EF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwWj1V66oM5rMW7EF"`)
- `tblBH2iCHn3cKv9vmaH` → Cook Islands — Doctrinal References → `schema/table-tblBH2iCHn3cKv9vmaH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBH2iCHn3cKv9vmaH"`)
- `tblQazmBQydMbhFtNfc` → Comoros — Doctrinal References → `schema/table-tblQazmBQydMbhFtNfc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQazmBQydMbhFtNfc"`)
- `tbl3yjeUaSpAjmTtkqX` → Costa Rica — Doctrinal References → `schema/table-tbl3yjeUaSpAjmTtkqX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3yjeUaSpAjmTtkqX"`)
- `tblfMTrTlMhVGSh0hNA` → Faroe Islands — Doctrinal References → `schema/table-tblfMTrTlMhVGSh0hNA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfMTrTlMhVGSh0hNA"`)
- `tbldJMqksOKcD7GUJ8s` → Cuba — Doctrinal References → `schema/table-tbldJMqksOKcD7GUJ8s.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldJMqksOKcD7GUJ8s"`)
- `tbllF3wQc1l9R2WVKJp` → French Guiana — Doctrinal References → `schema/table-tbllF3wQc1l9R2WVKJp.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllF3wQc1l9R2WVKJp"`)
- `tblg1PE07hUNP2pGfZI` → Martinique — Doctrinal References → `schema/table-tblg1PE07hUNP2pGfZI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblg1PE07hUNP2pGfZI"`)
- `tblRg0mNW9otIZ1EijX` → Mayotte — Doctrinal References → `schema/table-tblRg0mNW9otIZ1EijX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRg0mNW9otIZ1EijX"`)
- `tblDUtQLJqcvczSPXsa` → Poland — Doctrinal References → `schema/table-tblDUtQLJqcvczSPXsa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDUtQLJqcvczSPXsa"`)
- `tblE56cX6O3pdNDj3OU` → Curaçao — Doctrinal References → `schema/table-tblE56cX6O3pdNDj3OU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblE56cX6O3pdNDj3OU"`)
- `tblCPSIvTApkNOYpL9M` → Cyprus — Doctrinal References → `schema/table-tblCPSIvTApkNOYpL9M.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCPSIvTApkNOYpL9M"`)
- `tblQ7nFYslVZ9cydqql` → Ecuador — Doctrinal References → `schema/table-tblQ7nFYslVZ9cydqql.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ7nFYslVZ9cydqql"`)
- `tblnViorREBl21jiEb4` → Hong Kong — Doctrinal References → `schema/table-tblnViorREBl21jiEb4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnViorREBl21jiEb4"`)
- `tbl8NoWQWhMyYceAspD` → Denmark — Doctrinal References → `schema/table-tbl8NoWQWhMyYceAspD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8NoWQWhMyYceAspD"`)
- `tblyvJPsVq4NDq0LmCe` → Georgia — Doctrinal References → `schema/table-tblyvJPsVq4NDq0LmCe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyvJPsVq4NDq0LmCe"`)
- `tblphrbojdWzBEF5ESL` → Mozambique — Doctrinal References → `schema/table-tblphrbojdWzBEF5ESL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblphrbojdWzBEF5ESL"`)
- `tblWtuiSVg7mflp6mMM` → Democratic Republic of the Congo — Doctrinal References → `schema/table-tblWtuiSVg7mflp6mMM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWtuiSVg7mflp6mMM"`)
- `tblJUGdTiFHqztTgeHa` → Djibouti — Doctrinal References → `schema/table-tblJUGdTiFHqztTgeHa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJUGdTiFHqztTgeHa"`)
- `tblGC8T8Q5UjJqt6EUb` → Jersey — Doctrinal References → `schema/table-tblGC8T8Q5UjJqt6EUb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGC8T8Q5UjJqt6EUb"`)
- `tblwykvqnM5v1JENe1X` → Dominica — Doctrinal References → `schema/table-tblwykvqnM5v1JENe1X.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwykvqnM5v1JENe1X"`)
- `tblZkcs4PV9UUmUDWmd` → French Polynesia — Doctrinal References → `schema/table-tblZkcs4PV9UUmUDWmd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZkcs4PV9UUmUDWmd"`)
- `tbl7IqE8CzxRfNXSsdg` → Iran — Doctrinal References → `schema/table-tbl7IqE8CzxRfNXSsdg.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7IqE8CzxRfNXSsdg"`)
- `tblgqLbfk54p8ZAdicX` → Isle of Man — Doctrinal References → `schema/table-tblgqLbfk54p8ZAdicX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgqLbfk54p8ZAdicX"`)
- `tbl1gUdVt8gNhueLIVR` → Dominican Republic — Doctrinal References → `schema/table-tbl1gUdVt8gNhueLIVR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1gUdVt8gNhueLIVR"`)
- `tblQU8DSacMnlOnpAqP` → Egypt — Doctrinal References → `schema/table-tblQU8DSacMnlOnpAqP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQU8DSacMnlOnpAqP"`)
- `tblGtq3RsR5JQAUqTsE` → Eritrea — Doctrinal References → `schema/table-tblGtq3RsR5JQAUqTsE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGtq3RsR5JQAUqTsE"`)
- `tbltmMWqT0z1DmlpKg7` → Gambia — Doctrinal References → `schema/table-tbltmMWqT0z1DmlpKg7.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltmMWqT0z1DmlpKg7"`)
- `tbl4WQIQCsDKy4GrGMv` → Gibraltar — Doctrinal References → `schema/table-tbl4WQIQCsDKy4GrGMv.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4WQIQCsDKy4GrGMv"`)
- `tblL5QjORTliIbtZ8xt` → Eswatini — Doctrinal References → `schema/table-tblL5QjORTliIbtZ8xt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblL5QjORTliIbtZ8xt"`)
- `tblTRuuoqVP7FMCV1sp` → Finland — Doctrinal References → `schema/table-tblTRuuoqVP7FMCV1sp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTRuuoqVP7FMCV1sp"`)
- `tblHgvqNXss7Y3EfTMU` → Ghana — Doctrinal References → `schema/table-tblHgvqNXss7Y3EfTMU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHgvqNXss7Y3EfTMU"`)
- `tblQKpGjtbZAh3SwdG0` → Fiji — Doctrinal References → `schema/table-tblQKpGjtbZAh3SwdG0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQKpGjtbZAh3SwdG0"`)
- `tblUhAaWKOsE5GDS98c` → France — Doctrinal References → `schema/table-tblUhAaWKOsE5GDS98c.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUhAaWKOsE5GDS98c"`)
- `tblAMpN9tZFbHkr9ONt` → Guernsey — Doctrinal References → `schema/table-tblAMpN9tZFbHkr9ONt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAMpN9tZFbHkr9ONt"`)
- `tbl3ARhPlrVxUBPiXCj` → French Southern Territories — Doctrinal References → `schema/table-tbl3ARhPlrVxUBPiXCj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3ARhPlrVxUBPiXCj"`)
- `tblrQPIPfj7CnsPEiSq` → Grenada — Doctrinal References → `schema/table-tblrQPIPfj7CnsPEiSq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrQPIPfj7CnsPEiSq"`)
- `tblLL22vkaKmub09LhC` → Greenland — Doctrinal References → `schema/table-tblLL22vkaKmub09LhC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLL22vkaKmub09LhC"`)
- `tbl3W8GTQmZB1hD2O4H` → Guam — Doctrinal References → `schema/table-tbl3W8GTQmZB1hD2O4H.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3W8GTQmZB1hD2O4H"`)
- `tbl3mTRpBN237g5CX9j` → Guatemala — Doctrinal References → `schema/table-tbl3mTRpBN237g5CX9j.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3mTRpBN237g5CX9j"`)
- `tblCkObkcCLO2F6UR9C` → Marshall Islands — Doctrinal References → `schema/table-tblCkObkcCLO2F6UR9C.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCkObkcCLO2F6UR9C"`)
- `tblfRfKkEvvCGDuPWmA` → Nicaragua — Doctrinal References → `schema/table-tblfRfKkEvvCGDuPWmA.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfRfKkEvvCGDuPWmA"`)
- `tblPcDFVQAVoF02JVJQ` → Nigeria — Doctrinal References → `schema/table-tblPcDFVQAVoF02JVJQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPcDFVQAVoF02JVJQ"`)
- `tblw3VYGJ8Czeufp1PZ` → Guinea-Bissau — Doctrinal References → `schema/table-tblw3VYGJ8Czeufp1PZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblw3VYGJ8Czeufp1PZ"`)
- `tblPd21GyffbscPqlYs` → Guyana — Doctrinal References → `schema/table-tblPd21GyffbscPqlYs.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPd21GyffbscPqlYs"`)
- `tblqGtIqoh1aiU4LR2a` → Hungary — Doctrinal References → `schema/table-tblqGtIqoh1aiU4LR2a.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqGtIqoh1aiU4LR2a"`)
- `tblkKko6EwaOQVWP3vi` → Iraq — Doctrinal References → `schema/table-tblkKko6EwaOQVWP3vi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkKko6EwaOQVWP3vi"`)
- `tbl0HXzsEfHpQp0ApOq` → Kuwait — Doctrinal References → `schema/table-tbl0HXzsEfHpQp0ApOq.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0HXzsEfHpQp0ApOq"`)
- `tbl4YWNbi5JLiNQcG7A` → Latvia — Doctrinal References → `schema/table-tbl4YWNbi5JLiNQcG7A.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4YWNbi5JLiNQcG7A"`)
- `tblH18qjugysLI59rkl` → Iceland — Doctrinal References → `schema/table-tblH18qjugysLI59rkl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblH18qjugysLI59rkl"`)
- `tblZrQmooIao1MGtDsf` → India — Doctrinal References → `schema/table-tblZrQmooIao1MGtDsf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZrQmooIao1MGtDsf"`)
- `tblYyjsvaibXTMRMoH7` → Italy — Doctrinal References → `schema/table-tblYyjsvaibXTMRMoH7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYyjsvaibXTMRMoH7"`)
- `tblldcCuIn7yQGExTAZ` → Kosovo — Doctrinal References → `schema/table-tblldcCuIn7yQGExTAZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblldcCuIn7yQGExTAZ"`)
- `tblhv3kM7JWG3l0qzSh` → Liberia — Doctrinal References → `schema/table-tblhv3kM7JWG3l0qzSh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhv3kM7JWG3l0qzSh"`)
- `tblXfJTid0epV9qzzxZ` → Jamaica — Doctrinal References → `schema/table-tblXfJTid0epV9qzzxZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXfJTid0epV9qzzxZ"`)
- `tbl7by3hkuu10KvKkwi` → Jordan — Doctrinal References → `schema/table-tbl7by3hkuu10KvKkwi.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7by3hkuu10KvKkwi"`)
- `tblBqrSkmvX11EuPoku` → Palestine — Doctrinal References → `schema/table-tblBqrSkmvX11EuPoku.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBqrSkmvX11EuPoku"`)
- `tbls0HbLCFUIAwwCtlV` → Slovenia — Doctrinal References → `schema/table-tbls0HbLCFUIAwwCtlV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbls0HbLCFUIAwwCtlV"`)
- `tblHZg9bU9WDeEJ4KyP` → Kazakhstan — Doctrinal References → `schema/table-tblHZg9bU9WDeEJ4KyP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHZg9bU9WDeEJ4KyP"`)
- `tbl56vEMLviWLHaixc3` → Laos — Doctrinal References → `schema/table-tbl56vEMLviWLHaixc3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl56vEMLviWLHaixc3"`)
- `tblH8g0s0JkHbhlZlJv` → Kenya — Doctrinal References → `schema/table-tblH8g0s0JkHbhlZlJv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblH8g0s0JkHbhlZlJv"`)
- `tbltntZqc14u7d1ljOg` → Lebanon — Doctrinal References → `schema/table-tbltntZqc14u7d1ljOg.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltntZqc14u7d1ljOg"`)
- `tblMWbCNJMpVaFaEg02` → Kyrgyzstan — Doctrinal References → `schema/table-tblMWbCNJMpVaFaEg02.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMWbCNJMpVaFaEg02"`)
- `tbld14k5KMNtZwLvxkI` → Mauritius — Doctrinal References → `schema/table-tbld14k5KMNtZwLvxkI.json` (SQL: `"bsefETWqluitbiLBUXL"."tbld14k5KMNtZwLvxkI"`)
- `tblmiA5Qyvkkd3p6v1o` → Mongolia — Doctrinal References → `schema/table-tblmiA5Qyvkkd3p6v1o.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmiA5Qyvkkd3p6v1o"`)
- `tblPz8dNbYSWFzSnIbZ` → Liechtenstein — Doctrinal References → `schema/table-tblPz8dNbYSWFzSnIbZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPz8dNbYSWFzSnIbZ"`)
- `tblH2u7iwbC18fz1zXR` → Mexico — Doctrinal References → `schema/table-tblH2u7iwbC18fz1zXR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblH2u7iwbC18fz1zXR"`)
- `tblfKClIEYp7kxQpujG` → Peru — Doctrinal References → `schema/table-tblfKClIEYp7kxQpujG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfKClIEYp7kxQpujG"`)
- `tblcuzWLBT2jksH78le` → Lithuania — Doctrinal References → `schema/table-tblcuzWLBT2jksH78le.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcuzWLBT2jksH78le"`)
- `tblkCQDGsozlFYQsv1W` → Montenegro — Doctrinal References → `schema/table-tblkCQDGsozlFYQsv1W.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkCQDGsozlFYQsv1W"`)
- `tblKaT0c1kh0MrqOETx` → Madagascar — Doctrinal References → `schema/table-tblKaT0c1kh0MrqOETx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKaT0c1kh0MrqOETx"`)
- `tblzyBX0UNbjqClS6AQ` → Malaysia — Doctrinal References → `schema/table-tblzyBX0UNbjqClS6AQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzyBX0UNbjqClS6AQ"`)
- `tblL8t4WQ3dLEzAOkml` → Malawi — Doctrinal References → `schema/table-tblL8t4WQ3dLEzAOkml.json` (SQL: `"bsefETWqluitbiLBUXL"."tblL8t4WQ3dLEzAOkml"`)
- `tblnTmhzWIWGD5tb1an` → Malta — Doctrinal References → `schema/table-tblnTmhzWIWGD5tb1an.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnTmhzWIWGD5tb1an"`)
- `tblokbUicrYjpaqw3gP` → North Macedonia — Doctrinal References → `schema/table-tblokbUicrYjpaqw3gP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblokbUicrYjpaqw3gP"`)
- `tblfLOfN6rcIvh3wBZT` → Mali — Doctrinal References → `schema/table-tblfLOfN6rcIvh3wBZT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfLOfN6rcIvh3wBZT"`)
- `tbl82YieNPJ2yCNN6om` → Paraguay — Doctrinal References → `schema/table-tbl82YieNPJ2yCNN6om.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl82YieNPJ2yCNN6om"`)
- `tbll9w36xnHMC5e5396` → Maldives — Doctrinal References → `schema/table-tbll9w36xnHMC5e5396.json` (SQL: `"bsefETWqluitbiLBUXL"."tbll9w36xnHMC5e5396"`)
- `tblu1FslZm0ymAXseXr` → Monaco — Doctrinal References → `schema/table-tblu1FslZm0ymAXseXr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblu1FslZm0ymAXseXr"`)
- `tblOPmKqpbALTjutFXJ` → Namibia — Doctrinal References → `schema/table-tblOPmKqpbALTjutFXJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOPmKqpbALTjutFXJ"`)
- `tblosqk4OQmEqzS4456` → Mauritania — Doctrinal References → `schema/table-tblosqk4OQmEqzS4456.json` (SQL: `"bsefETWqluitbiLBUXL"."tblosqk4OQmEqzS4456"`)
- `tblfZX5gzrGaX0ByZyj` → Morocco — Doctrinal References → `schema/table-tblfZX5gzrGaX0ByZyj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfZX5gzrGaX0ByZyj"`)
- `tblYn26pfrNEsz7BHb7` → Micronesia, Federated States of — Doctrinal References → `schema/table-tblYn26pfrNEsz7BHb7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYn26pfrNEsz7BHb7"`)
- `tblKeqp9pWVruSHchJk` → Nauru — Doctrinal References → `schema/table-tblKeqp9pWVruSHchJk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKeqp9pWVruSHchJk"`)
- `tblHTLB07nB1FUnwAJE` → New Zealand — Doctrinal References → `schema/table-tblHTLB07nB1FUnwAJE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHTLB07nB1FUnwAJE"`)
- `tblv8QhFsQXt4PnxnKb` → Netherlands — Doctrinal References → `schema/table-tblv8QhFsQXt4PnxnKb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblv8QhFsQXt4PnxnKb"`)
- `tblkyf4spF5h7iO1YJu` → Northern Mariana Islands — Doctrinal References → `schema/table-tblkyf4spF5h7iO1YJu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkyf4spF5h7iO1YJu"`)
- `tbl760BnRCLu0ebgxPV` → Rwanda — Doctrinal References → `schema/table-tbl760BnRCLu0ebgxPV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl760BnRCLu0ebgxPV"`)
- `tblMm0J8Sm9dbMBeauH` → Seychelles — Doctrinal References → `schema/table-tblMm0J8Sm9dbMBeauH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMm0J8Sm9dbMBeauH"`)
- `tbl356o0FK4eBuCEUW9` → New Caledonia — Doctrinal References → `schema/table-tbl356o0FK4eBuCEUW9.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl356o0FK4eBuCEUW9"`)
- `tblR7COzI8zTgavLmiN` → Réunion — Doctrinal References → `schema/table-tblR7COzI8zTgavLmiN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR7COzI8zTgavLmiN"`)
- `tbl3F0c2goVGrF9rGgR` → Sri Lanka — Doctrinal References → `schema/table-tbl3F0c2goVGrF9rGgR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3F0c2goVGrF9rGgR"`)
- `tblPiRk6FOWxGSrPUit` → Niger — Doctrinal References → `schema/table-tblPiRk6FOWxGSrPUit.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPiRk6FOWxGSrPUit"`)
- `tblBt00nk2Nqdqz96PX` → Niue — Doctrinal References → `schema/table-tblBt00nk2Nqdqz96PX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBt00nk2Nqdqz96PX"`)
- `tblPLlyVzDmM122dWKu` → Norfolk Island — Doctrinal References → `schema/table-tblPLlyVzDmM122dWKu.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPLlyVzDmM122dWKu"`)
- `tbloI7Kqr2EOaoecTXr` → Panama — Doctrinal References → `schema/table-tbloI7Kqr2EOaoecTXr.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloI7Kqr2EOaoecTXr"`)
- `tblbLIJDL0eCTWa9wiZ` → North Korea — Doctrinal References → `schema/table-tblbLIJDL0eCTWa9wiZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbLIJDL0eCTWa9wiZ"`)
- `tbldPoVzkjIbHmbJU6W` → Norway — Doctrinal References → `schema/table-tbldPoVzkjIbHmbJU6W.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldPoVzkjIbHmbJU6W"`)
- `tbllO4NYSv5vovATBY6` → Oman — Doctrinal References → `schema/table-tbllO4NYSv5vovATBY6.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllO4NYSv5vovATBY6"`)
- `tblHkZJxfuZhErzTCdL` → Palau — Doctrinal References → `schema/table-tblHkZJxfuZhErzTCdL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHkZJxfuZhErzTCdL"`)
- `tblmkJrmtkYxV2LNjoP` → Saint Vincent and the Grenadines — Doctrinal References → `schema/table-tblmkJrmtkYxV2LNjoP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmkJrmtkYxV2LNjoP"`)
- `tbl0OLCA0K4tknBb1w2` → Sudan — Doctrinal References → `schema/table-tbl0OLCA0K4tknBb1w2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0OLCA0K4tknBb1w2"`)
- `tblZf5yXGXDLzY5eyvy` → Taiwan — Doctrinal References → `schema/table-tblZf5yXGXDLzY5eyvy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZf5yXGXDLzY5eyvy"`)
- `tblJ4Z7SDXMnOiQlzyw` → Togo — Doctrinal References → `schema/table-tblJ4Z7SDXMnOiQlzyw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJ4Z7SDXMnOiQlzyw"`)
- `tblretR6Ox3DRfHpVlw` → Pakistan — Doctrinal References → `schema/table-tblretR6Ox3DRfHpVlw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblretR6Ox3DRfHpVlw"`)
- `tblpody0peXnhhBpsG0` → Pitcairn — Doctrinal References → `schema/table-tblpody0peXnhhBpsG0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpody0peXnhhBpsG0"`)
- `tbl2xLlghGCtUc36InC` → Portugal — Doctrinal References → `schema/table-tbl2xLlghGCtUc36InC.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2xLlghGCtUc36InC"`)
- `tblg4sVL0G0emf4IN47` → Puerto Rico — Doctrinal References → `schema/table-tblg4sVL0G0emf4IN47.json` (SQL: `"bsefETWqluitbiLBUXL"."tblg4sVL0G0emf4IN47"`)
- `tblNgehRoXDR9qD4lX7` → Qatar — Doctrinal References → `schema/table-tblNgehRoXDR9qD4lX7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNgehRoXDR9qD4lX7"`)
- `tblAxeoyrFeNFZ18tcl` → Republic of the Congo — Doctrinal References → `schema/table-tblAxeoyrFeNFZ18tcl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAxeoyrFeNFZ18tcl"`)
- `tbl1zYRCcBOmIgu3ZTE` → Romania — Doctrinal References → `schema/table-tbl1zYRCcBOmIgu3ZTE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1zYRCcBOmIgu3ZTE"`)
- `tblMhuqkdrfdju430bJ` → Syria — Doctrinal References → `schema/table-tblMhuqkdrfdju430bJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMhuqkdrfdju430bJ"`)
- `tblptuNCBEXAaImLoSa` → Russia — Doctrinal References → `schema/table-tblptuNCBEXAaImLoSa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblptuNCBEXAaImLoSa"`)
- `tbltryE9vtPpWb3WfYB` → Saint Barthélemy — Doctrinal References → `schema/table-tbltryE9vtPpWb3WfYB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltryE9vtPpWb3WfYB"`)
- `tbliDRjDplJc7Mf3Axb` → Saint Helena, Ascension and Tristan da Cunha — Doctrinal References → `schema/table-tbliDRjDplJc7Mf3Axb.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliDRjDplJc7Mf3Axb"`)
- `tblWXbvEzEDcZchAsGS` → Saint Kitts and Nevis — Doctrinal References → `schema/table-tblWXbvEzEDcZchAsGS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWXbvEzEDcZchAsGS"`)
- `tblkwtXnkV0b37tommN` → Saudi Arabia — Doctrinal References → `schema/table-tblkwtXnkV0b37tommN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkwtXnkV0b37tommN"`)
- `tblaOEtE4ayqFhRdy3X` → Saint Lucia — Doctrinal References → `schema/table-tblaOEtE4ayqFhRdy3X.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaOEtE4ayqFhRdy3X"`)
- `tbl4WRgqtLdjugHKSeu` → Saint Martin (French part) — Doctrinal References → `schema/table-tbl4WRgqtLdjugHKSeu.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4WRgqtLdjugHKSeu"`)
- `tbldCfCEI2LCYmKlb5H` → Saint Pierre and Miquelon — Doctrinal References → `schema/table-tbldCfCEI2LCYmKlb5H.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldCfCEI2LCYmKlb5H"`)
- `tbluff8NolIBJCOzieE` → Samoa — Doctrinal References → `schema/table-tbluff8NolIBJCOzieE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluff8NolIBJCOzieE"`)
- `tblBz9lKbXG3rKeSEPk` → Sao Tome and Principe — Doctrinal References → `schema/table-tblBz9lKbXG3rKeSEPk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBz9lKbXG3rKeSEPk"`)
- `tblNPqjfrWZSsAlUPfx` → Senegal — Doctrinal References → `schema/table-tblNPqjfrWZSsAlUPfx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNPqjfrWZSsAlUPfx"`)
- `tblVISRkARbBYnPX9aD` → Serbia — Doctrinal References → `schema/table-tblVISRkARbBYnPX9aD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVISRkARbBYnPX9aD"`)
- `tblu2CadDizmijSDr9g` → Sierra Leone — Doctrinal References → `schema/table-tblu2CadDizmijSDr9g.json` (SQL: `"bsefETWqluitbiLBUXL"."tblu2CadDizmijSDr9g"`)
- `tblCQxvm6kM5fnbsFNl` → Singapore — Doctrinal References → `schema/table-tblCQxvm6kM5fnbsFNl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCQxvm6kM5fnbsFNl"`)
- `tblA3VWdAiEno9MBQZZ` → Sint Maarten (Dutch part) — Doctrinal References → `schema/table-tblA3VWdAiEno9MBQZZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblA3VWdAiEno9MBQZZ"`)
- `tblphpHF5DZsxVIe2DB` → Turks and Caicos Islands — Doctrinal References → `schema/table-tblphpHF5DZsxVIe2DB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblphpHF5DZsxVIe2DB"`)
- `tblvmTzOylQgho7V4GL` → United Arab Emirates — Doctrinal References → `schema/table-tblvmTzOylQgho7V4GL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvmTzOylQgho7V4GL"`)
- `tblRx7objXmsaN9or65` → Slovakia — Doctrinal References → `schema/table-tblRx7objXmsaN9or65.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRx7objXmsaN9or65"`)
- `tblB0K4MyHH04JKhyhK` → South Korea — Doctrinal References → `schema/table-tblB0K4MyHH04JKhyhK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblB0K4MyHH04JKhyhK"`)
- `tblN1vfwiQtRul4G6HN` → United States — Doctrinal References → `schema/table-tblN1vfwiQtRul4G6HN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblN1vfwiQtRul4G6HN"`)
- `tblLz6V8jjsgjJElqHR` → Åland Islands — Doctrinal References → `schema/table-tblLz6V8jjsgjJElqHR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLz6V8jjsgjJElqHR"`)
- `tbli2ScX5OHEiwLNbBb` → Somalia — Doctrinal References → `schema/table-tbli2ScX5OHEiwLNbBb.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli2ScX5OHEiwLNbBb"`)
- `tblEd9dKVy7bhdzawvt` → Spain — Doctrinal References → `schema/table-tblEd9dKVy7bhdzawvt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEd9dKVy7bhdzawvt"`)
- `tblFKdyipjxW7Uxuxnt` → Trinidad and Tobago — Doctrinal References → `schema/table-tblFKdyipjxW7Uxuxnt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFKdyipjxW7Uxuxnt"`)
- `tblnIynui5m1jzamlmh` → Solomon Islands — Doctrinal References → `schema/table-tblnIynui5m1jzamlmh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnIynui5m1jzamlmh"`)
- `tblFYs3co63IXb4o55s` → Tunisia — Doctrinal References → `schema/table-tblFYs3co63IXb4o55s.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFYs3co63IXb4o55s"`)
- `tblLewF9Lu29xG2VkbN` → South Africa — Doctrinal References → `schema/table-tblLewF9Lu29xG2VkbN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLewF9Lu29xG2VkbN"`)
- `tblw8jHn4TyOiozwiRI` → South Georgia and the South Sandwich Islands — Doctrinal References → `schema/table-tblw8jHn4TyOiozwiRI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblw8jHn4TyOiozwiRI"`)
- `tblVlWRg8kz0jzG2qsJ` → Zambia — Doctrinal References → `schema/table-tblVlWRg8kz0jzG2qsJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVlWRg8kz0jzG2qsJ"`)
- `tblCWIHh9NbfiHElKL7` → Suriname — Doctrinal References → `schema/table-tblCWIHh9NbfiHElKL7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCWIHh9NbfiHElKL7"`)
- `tbl1Dau36QyEvGzONTt` → Svalbard and Jan Mayen — Doctrinal References → `schema/table-tbl1Dau36QyEvGzONTt.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1Dau36QyEvGzONTt"`)
- `tbl5H0jr7fHF3BzVIEH` → Sweden — Doctrinal References → `schema/table-tbl5H0jr7fHF3BzVIEH.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5H0jr7fHF3BzVIEH"`)
- `tblPIbdlIM1NRmYl0St` → Vietnam — Doctrinal References → `schema/table-tblPIbdlIM1NRmYl0St.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPIbdlIM1NRmYl0St"`)
- `tblnJ13tK8KHyYemoKY` → Virgin Islands, British — Doctrinal References → `schema/table-tblnJ13tK8KHyYemoKY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnJ13tK8KHyYemoKY"`)
- `tblSBAMSdHnQiwV57Tc` → Switzerland — Doctrinal References → `schema/table-tblSBAMSdHnQiwV57Tc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSBAMSdHnQiwV57Tc"`)
- `tblWb2r31unxDtkLQfv` → Venezuela — Doctrinal References → `schema/table-tblWb2r31unxDtkLQfv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWb2r31unxDtkLQfv"`)
- `tblwbuuFQavWNkQ6Wby` → Tajikistan — Doctrinal References → `schema/table-tblwbuuFQavWNkQ6Wby.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwbuuFQavWNkQ6Wby"`)
- `tblehvIdyxqZE0Ykp8O` → Wallis and Futuna — Doctrinal References → `schema/table-tblehvIdyxqZE0Ykp8O.json` (SQL: `"bsefETWqluitbiLBUXL"."tblehvIdyxqZE0Ykp8O"`)
- `tblWO2qJteyx0GWmlHd` → Tanzania — Doctrinal References → `schema/table-tblWO2qJteyx0GWmlHd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWO2qJteyx0GWmlHd"`)
- `tblFihCdY2nlTEjKcCN` → Uruguay — Doctrinal References → `schema/table-tblFihCdY2nlTEjKcCN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFihCdY2nlTEjKcCN"`)
- `tblQipv5ACaH8dh8dcj` → Thailand — Doctrinal References → `schema/table-tblQipv5ACaH8dh8dcj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQipv5ACaH8dh8dcj"`)
- `tbl1QS3ITV6Mt0F3ZP5` → Yemen — Doctrinal References → `schema/table-tbl1QS3ITV6Mt0F3ZP5.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1QS3ITV6Mt0F3ZP5"`)
- `tblww2xACnwusMAuijS` → Timor-Leste — Doctrinal References → `schema/table-tblww2xACnwusMAuijS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblww2xACnwusMAuijS"`)
- `tbliK6fr2TadeHovFre` → Tokelau — Doctrinal References → `schema/table-tbliK6fr2TadeHovFre.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliK6fr2TadeHovFre"`)
- `tbl9zxem8i6Sb7MK0kn` → Türkiye — Doctrinal References → `schema/table-tbl9zxem8i6Sb7MK0kn.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9zxem8i6Sb7MK0kn"`)
- `tblwpvFuMq2DLoDpJHj` → Uzbekistan — Doctrinal References → `schema/table-tblwpvFuMq2DLoDpJHj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwpvFuMq2DLoDpJHj"`)
- `tblm29THsgnsiUrnSmq` → Tonga — Doctrinal References → `schema/table-tblm29THsgnsiUrnSmq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblm29THsgnsiUrnSmq"`)
- `tblQQXFVGXbEVUS7FXk` → Turkmenistan — Doctrinal References → `schema/table-tblQQXFVGXbEVUS7FXk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQQXFVGXbEVUS7FXk"`)
- `tblHHwH11kkx0YctIWE` → Tuvalu — Doctrinal References → `schema/table-tblHHwH11kkx0YctIWE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHHwH11kkx0YctIWE"`)
- `tbl0aGfXLBT3k7AbBgB` → Uganda — Doctrinal References → `schema/table-tbl0aGfXLBT3k7AbBgB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0aGfXLBT3k7AbBgB"`)
- `tbl2OcC3tmqlZTMAP8B` → United Kingdom — Doctrinal References → `schema/table-tbl2OcC3tmqlZTMAP8B.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2OcC3tmqlZTMAP8B"`)
- `tblPUGrCEur6T5yNsae` → Ukraine — Doctrinal References → `schema/table-tblPUGrCEur6T5yNsae.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPUGrCEur6T5yNsae"`)
- `tblTEDcxvGU9CGkxTyj` → United States Minor Outlying Islands — Doctrinal References → `schema/table-tblTEDcxvGU9CGkxTyj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTEDcxvGU9CGkxTyj"`)
- `tblSzIc4yoLjRreq8LX` → Vanuatu — Doctrinal References → `schema/table-tblSzIc4yoLjRreq8LX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSzIc4yoLjRreq8LX"`)
- `tbloqNXku6SREBI6FD3` → Virgin Islands, U.S. — Doctrinal References → `schema/table-tbloqNXku6SREBI6FD3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloqNXku6SREBI6FD3"`)
- `tbl9mJ12WG6MIemRyu0` → Western Sahara — Doctrinal References → `schema/table-tbl9mJ12WG6MIemRyu0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9mJ12WG6MIemRyu0"`)
- `tblYoiBE8MZ5p8sLlMQ` → Zimbabwe — Doctrinal References → `schema/table-tblYoiBE8MZ5p8sLlMQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYoiBE8MZ5p8sLlMQ"`)

