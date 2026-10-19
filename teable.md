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

- `tblKkYlTVV0RIKWr8Cz` → Turkmenistan — Country File → `schema/table-tblKkYlTVV0RIKWr8Cz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKkYlTVV0RIKWr8Cz"`)
- `tblkmQLJkiGJphCHuMU` → Turks and Caicos Islands — Country File → `schema/table-tblkmQLJkiGJphCHuMU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkmQLJkiGJphCHuMU"`)
- `tbllJz6tCnOy8qZgkO3` → Türkiye — Country File → `schema/table-tbllJz6tCnOy8qZgkO3.json` (SQL: `"bsefETWqluitbiLBUXL"."tbllJz6tCnOy8qZgkO3"`)
- `tbl8GNsrceXr6nTtGWL` → Uganda — Country File → `schema/table-tbl8GNsrceXr6nTtGWL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8GNsrceXr6nTtGWL"`)
- `tblgKQ1HbtXNqgkkd2U` → Ukraine — Country File → `schema/table-tblgKQ1HbtXNqgkkd2U.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgKQ1HbtXNqgkkd2U"`)
- `tbl2ERdBdcn63K79250` → United Arab Emirates — Country File → `schema/table-tbl2ERdBdcn63K79250.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2ERdBdcn63K79250"`)
- `tblNWuC9m2GxH1I7C01` → United Kingdom — Country File → `schema/table-tblNWuC9m2GxH1I7C01.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNWuC9m2GxH1I7C01"`)
- `tbl4csL5BF54CykHbBB` → United Nations — Country File → `schema/table-tbl4csL5BF54CykHbBB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4csL5BF54CykHbBB"`)
- `tbl6iN6GPqAjEW3HZSZ` → United States — Country File → `schema/table-tbl6iN6GPqAjEW3HZSZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6iN6GPqAjEW3HZSZ"`)
- `tblc3bawCpowH6A5Xfj` → United States Minor Outlying Islands — Country File → `schema/table-tblc3bawCpowH6A5Xfj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblc3bawCpowH6A5Xfj"`)
- `tblORMi1V47RPSanRkj` → Uruguay — Country File → `schema/table-tblORMi1V47RPSanRkj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblORMi1V47RPSanRkj"`)
- `tblljGSnMHJN6O9CauT` → Uzbekistan — Country File → `schema/table-tblljGSnMHJN6O9CauT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblljGSnMHJN6O9CauT"`)
- `tblk8zBQiDP2wJhNUQO` → Vanuatu — Country File → `schema/table-tblk8zBQiDP2wJhNUQO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblk8zBQiDP2wJhNUQO"`)
- `tbl5B06uTCj1286e4th` → Venezuela — Country File → `schema/table-tbl5B06uTCj1286e4th.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5B06uTCj1286e4th"`)
- `tblBHAVJDp292H40zaQ` → Vietnam — Country File → `schema/table-tblBHAVJDp292H40zaQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBHAVJDp292H40zaQ"`)
- `tblbNlLuba5GwWNU6LF` → Virgin Islands, British — Country File → `schema/table-tblbNlLuba5GwWNU6LF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbNlLuba5GwWNU6LF"`)
- `tblBCeN4nErgIY0Oa8H` → Virgin Islands, U.S. — Country File → `schema/table-tblBCeN4nErgIY0Oa8H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBCeN4nErgIY0Oa8H"`)
- `tbljmWyHdFURUJyZkXf` → Wallis and Futuna — Country File → `schema/table-tbljmWyHdFURUJyZkXf.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljmWyHdFURUJyZkXf"`)
- `tblAxTP8aXXSThDHsaT` → Western Sahara — Country File → `schema/table-tblAxTP8aXXSThDHsaT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAxTP8aXXSThDHsaT"`)
- `tblUHEctqUOJS5hfYd7` → Yemen — Country File → `schema/table-tblUHEctqUOJS5hfYd7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUHEctqUOJS5hfYd7"`)
- `tbleOE11JXsQghhRq6j` → Zambia — Country File → `schema/table-tbleOE11JXsQghhRq6j.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleOE11JXsQghhRq6j"`)
- `tblgJ0uFZD4ykz9yDdF` → Zimbabwe — Country File → `schema/table-tblgJ0uFZD4ykz9yDdF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgJ0uFZD4ykz9yDdF"`)
- `tblUV6Cn1yPwOASpF7p` → Åland Islands — Country File → `schema/table-tblUV6Cn1yPwOASpF7p.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUV6Cn1yPwOASpF7p"`)
- `tblWOL2ANagY18ok33J` → ATT&CK Tactics → `schema/table-tblWOL2ANagY18ok33J.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWOL2ANagY18ok33J"`)
- `tblSWYvCE9xRsGCawME` → DISARM Phases → `schema/table-tblSWYvCE9xRsGCawME.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSWYvCE9xRsGCawME"`)
- `tbl8AwoT3Khob4oEhiJ` → DISARM Tactics → `schema/table-tbl8AwoT3Khob4oEhiJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8AwoT3Khob4oEhiJ"`)
- `tblWtYhhfm0IH8ctH7I` → DISARM Techniques (Red) → `schema/table-tblWtYhhfm0IH8ctH7I.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWtYhhfm0IH8ctH7I"`)
- `tblYSi2WIqAasC8nPTz` → DISARM Countermeasures (Blue) → `schema/table-tblYSi2WIqAasC8nPTz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYSi2WIqAasC8nPTz"`)
- `tblDYKAg4v3iWBagWRw` → GRIDICON Maintenance Artifacts → `schema/table-tblDYKAg4v3iWBagWRw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDYKAg4v3iWBagWRw"`)
- `tblNfsQgboig5wNAgDW` → ATT&CK Mitigations → `schema/table-tblNfsQgboig5wNAgDW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNfsQgboig5wNAgDW"`)
- `tblenkirEYdUtfnfnvx` → Operational Contradictions → `schema/table-tblenkirEYdUtfnfnvx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblenkirEYdUtfnfnvx"`)
- `tblcZ5JjMcMn2H2aXBS` → Doctrinal Reference Directory → `schema/table-tblcZ5JjMcMn2H2aXBS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcZ5JjMcMn2H2aXBS"`)
- `tbljTqetf44n1QZ2auM` → Information Environment — Source Catalog → `schema/table-tbljTqetf44n1QZ2auM.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljTqetf44n1QZ2auM"`)
- `tbl7UPZ3eDYbk8wZr2T` → Information Environment — Agent Guide → `schema/table-tbl7UPZ3eDYbk8wZr2T.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7UPZ3eDYbk8wZr2T"`)
- `tbl6mujgyd2fwWj2qja` → 04_State_Controls_and_Space → `schema/table-tbl6mujgyd2fwWj2qja.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6mujgyd2fwWj2qja"`)
- `tblxoLPeQMQt0CYUwoF` → TraceGrid Runtime → `schema/table-tblxoLPeQMQt0CYUwoF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxoLPeQMQt0CYUwoF"`)
- `tbl2UkXT1dekxKTaeJw` → Doctrinal Multinational Index → `schema/table-tbl2UkXT1dekxKTaeJw.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2UkXT1dekxKTaeJw"`)
- `tblAZ3kiy9z5nZammqU` → Mission Tool Map → `schema/table-tblAZ3kiy9z5nZammqU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAZ3kiy9z5nZammqU"`)
- `tblPmw8lH6I0avPJ8uX` → TraceGrid Users → `schema/table-tblPmw8lH6I0avPJ8uX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPmw8lH6I0avPJ8uX"`)
- `tble94fROeKDSeuBvtH` → Agent Contracts → `schema/table-tble94fROeKDSeuBvtH.json` (SQL: `"bsefETWqluitbiLBUXL"."tble94fROeKDSeuBvtH"`)
- `tblGypZCq1UmEppkb7m` → Mission Repository → `schema/table-tblGypZCq1UmEppkb7m.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGypZCq1UmEppkb7m"`)
- `tblmSAwuJRigFwl8xws` → TraceGrid Technique Mapping → `schema/table-tblmSAwuJRigFwl8xws.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmSAwuJRigFwl8xws"`)
- `tbljc94WfxKQW1NHjsp` → Reference Framework Versions → `schema/table-tbljc94WfxKQW1NHjsp.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljc94WfxKQW1NHjsp"`)
- `tblxnMkmTceH94aBVYb` → ATT&CK Techniques → `schema/table-tblxnMkmTceH94aBVYb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxnMkmTceH94aBVYb"`)
- `tblmCKmnJltTtymbnSb` → Information Environment — Indicator Dictionary → `schema/table-tblmCKmnJltTtymbnSb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmCKmnJltTtymbnSb"`)
- `tblO4DJWNTtUbpsFXV1` → 01_Core_Socio_Economics → `schema/table-tblO4DJWNTtUbpsFXV1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO4DJWNTtUbpsFXV1"`)
- `tbldkvN5glazjERDful` → 02_Digital_Hardware_and_Grid → `schema/table-tbldkvN5glazjERDful.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldkvN5glazjERDful"`)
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
- `tblmhh3QjQqHG5voS2H` → GRIDLOCK → `schema/table-tblmhh3QjQqHG5voS2H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmhh3QjQqHG5voS2H"`)
- `tblk6EW2pWkfdz7z3s8` → GRIDLOCK Agents → `schema/table-tblk6EW2pWkfdz7z3s8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblk6EW2pWkfdz7z3s8"`)
- `tblnGUVP1PQktnzppC5` → GRIDLOCK Tools → `schema/table-tblnGUVP1PQktnzppC5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnGUVP1PQktnzppC5"`)
- `tblkgxwAjvNRh1tCrOd` → Afghanistan — Country File → `schema/table-tblkgxwAjvNRh1tCrOd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkgxwAjvNRh1tCrOd"`)
- `tblJOY3bo365AZ7O19I` → Andorra — Country File → `schema/table-tblJOY3bo365AZ7O19I.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJOY3bo365AZ7O19I"`)
- `tblgaCmX8BPmchQfkwt` → Tuvalu — Country File → `schema/table-tblgaCmX8BPmchQfkwt.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgaCmX8BPmchQfkwt"`)
- `tbl3LITNPl08Xlrb0nS` → APEC — Country File → `schema/table-tbl3LITNPl08Xlrb0nS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3LITNPl08Xlrb0nS"`)
- `tblLBmVpaZieZA2SPz6` → ASEAN — Country File → `schema/table-tblLBmVpaZieZA2SPz6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLBmVpaZieZA2SPz6"`)
- `tbl1Ky7NgqnAeEHL99V` → AUKUS — Country File → `schema/table-tbl1Ky7NgqnAeEHL99V.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl1Ky7NgqnAeEHL99V"`)
- `tblo6VAuOOEQNuE5aqa` → African Union — Country File → `schema/table-tblo6VAuOOEQNuE5aqa.json` (SQL: `"bsefETWqluitbiLBUXL"."tblo6VAuOOEQNuE5aqa"`)
- `tblIOpO8w1r3V8ynewg` → Albania — Country File → `schema/table-tblIOpO8w1r3V8ynewg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIOpO8w1r3V8ynewg"`)
- `tblTJCqRGPqjuc6gMw9` → Algeria — Country File → `schema/table-tblTJCqRGPqjuc6gMw9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTJCqRGPqjuc6gMw9"`)
- `tbluM6kh089ADTWqrz0` → Foreign Intelligence & Policy — Documents → `schema/table-tbluM6kh089ADTWqrz0.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluM6kh089ADTWqrz0"`)
- `tblF1CfiBrJs5eITWb9` → Foreign Intelligence & Policy — Source Audit → `schema/table-tblF1CfiBrJs5eITWb9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblF1CfiBrJs5eITWb9"`)
- `tbl10wmGqYeSoXUQGqi` → Foreign Intelligence & Policy — Country Coverage → `schema/table-tbl10wmGqYeSoXUQGqi.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl10wmGqYeSoXUQGqi"`)
- `tblilDzMzwmiiASz0jF` → Alliance of Sahel States — Country File → `schema/table-tblilDzMzwmiiASz0jF.json` (SQL: `"bsefETWqluitbiLBUXL"."tblilDzMzwmiiASz0jF"`)
- `tblREdEGyfEEEF3Aypd` → American Samoa — Country File → `schema/table-tblREdEGyfEEEF3Aypd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblREdEGyfEEEF3Aypd"`)
- `tblIcjiwk0x7cVAN5Vk` → Angola — Country File → `schema/table-tblIcjiwk0x7cVAN5Vk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIcjiwk0x7cVAN5Vk"`)
- `tbl3nKbGDfibZrERrp1` → Anguilla — Country File → `schema/table-tbl3nKbGDfibZrERrp1.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3nKbGDfibZrERrp1"`)
- `tblLcPSgXyP8bS7J3YT` → Antarctica — Country File → `schema/table-tblLcPSgXyP8bS7J3YT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLcPSgXyP8bS7J3YT"`)
- `tblWOh9CANugYU5htOR` → Argentina — Country File → `schema/table-tblWOh9CANugYU5htOR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWOh9CANugYU5htOR"`)
- `tblgRjW5UIr1v92eaYz` → Antigua and Barbuda — Country File → `schema/table-tblgRjW5UIr1v92eaYz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgRjW5UIr1v92eaYz"`)
- `tbl2hY1x1VVZ5t6WcsV` → Bahamas — Country File → `schema/table-tbl2hY1x1VVZ5t6WcsV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2hY1x1VVZ5t6WcsV"`)
- `tbl31sTLzicOSIqOeKu` → Aruba — Country File → `schema/table-tbl31sTLzicOSIqOeKu.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl31sTLzicOSIqOeKu"`)
- `tblgFCF51faXmYAgIzw` → Austria — Country File → `schema/table-tblgFCF51faXmYAgIzw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgFCF51faXmYAgIzw"`)
- `tblrjtVQx2DbEARQcfT` → Arab League — Country File → `schema/table-tblrjtVQx2DbEARQcfT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrjtVQx2DbEARQcfT"`)
- `tblhsjxelnti7RPoqzs` → Armenia — Country File → `schema/table-tblhsjxelnti7RPoqzs.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhsjxelnti7RPoqzs"`)
- `tbl5SSVIQhFefhUpoMV` → Australia — Country File → `schema/table-tbl5SSVIQhFefhUpoMV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5SSVIQhFefhUpoMV"`)
- `tblYHG8UYa1DMn7AePn` → Azerbaijan — Country File → `schema/table-tblYHG8UYa1DMn7AePn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYHG8UYa1DMn7AePn"`)
- `tblE0JqSGupQoiXAYSG` → BIMSTEC — Country File → `schema/table-tblE0JqSGupQoiXAYSG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblE0JqSGupQoiXAYSG"`)
- `tblw9V6hJT7blrZwA8V` → Bangladesh — Country File → `schema/table-tblw9V6hJT7blrZwA8V.json` (SQL: `"bsefETWqluitbiLBUXL"."tblw9V6hJT7blrZwA8V"`)
- `tblqb68gwsqluJhheNN` → Barbados — Country File → `schema/table-tblqb68gwsqluJhheNN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqb68gwsqluJhheNN"`)
- `tblgR4kbL86S4soAIzY` → BRICS — Country File → `schema/table-tblgR4kbL86S4soAIzY.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgR4kbL86S4soAIzY"`)
- `tblCb8Cjedb7sC4Y735` → Bahrain — Country File → `schema/table-tblCb8Cjedb7sC4Y735.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCb8Cjedb7sC4Y735"`)
- `tblYyPXdc6abRb57Iye` → Belarus — Country File → `schema/table-tblYyPXdc6abRb57Iye.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYyPXdc6abRb57Iye"`)
- `tblYGTmBc5tA6CMztuM` → Benin — Country File → `schema/table-tblYGTmBc5tA6CMztuM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYGTmBc5tA6CMztuM"`)
- `tblFpOUp1ZpRO4BLbeo` → Belgium — Country File → `schema/table-tblFpOUp1ZpRO4BLbeo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFpOUp1ZpRO4BLbeo"`)
- `tblwZ0ilNsidSqIzlKc` → Belize — Country File → `schema/table-tblwZ0ilNsidSqIzlKc.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwZ0ilNsidSqIzlKc"`)
- `tbl6trV65W61iUzx6qv` → Bermuda — Country File → `schema/table-tbl6trV65W61iUzx6qv.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6trV65W61iUzx6qv"`)
- `tbl70QmffjRvLlzFqP2` → Bhutan — Country File → `schema/table-tbl70QmffjRvLlzFqP2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl70QmffjRvLlzFqP2"`)
- `tblvANxHuc3XdLoCJxT` → Bolivia — Country File → `schema/table-tblvANxHuc3XdLoCJxT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvANxHuc3XdLoCJxT"`)
- `tbl3s6LrQU5rTG70SUk` → Bonaire, Sint Eustatius and Saba — Country File → `schema/table-tbl3s6LrQU5rTG70SUk.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3s6LrQU5rTG70SUk"`)
- `tblzkdPG5Ng9zSklyLS` → Doctrinal References → `schema/table-tblzkdPG5Ng9zSklyLS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzkdPG5Ng9zSklyLS"`)
- `tbl3c8a3k41BMaEbwzD` → Deliverable Format Standards → `schema/table-tbl3c8a3k41BMaEbwzD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3c8a3k41BMaEbwzD"`)
- `tblbqEjZ3svcOOj5jpo` → Bosnia and Herzegovina — Country File → `schema/table-tblbqEjZ3svcOOj5jpo.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbqEjZ3svcOOj5jpo"`)
- `tblULfC68BmLpUAd4bZ` → Foreign Intelligence & Policy — Coverage → `schema/table-tblULfC68BmLpUAd4bZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblULfC68BmLpUAd4bZ"`)
- `tblR13WGusq8sbK3Jmq` → Botswana — Country File → `schema/table-tblR13WGusq8sbK3Jmq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR13WGusq8sbK3Jmq"`)
- `tblXCV4ZEvlBOveMhNd` → Bouvet Island — Country File → `schema/table-tblXCV4ZEvlBOveMhNd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXCV4ZEvlBOveMhNd"`)
- `tblOdHi6xH8v5uDbEqC` → Brazil — Country File → `schema/table-tblOdHi6xH8v5uDbEqC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOdHi6xH8v5uDbEqC"`)
- `tblmN3lLF81nTzGGOiD` → Bulgaria — Country File → `schema/table-tblmN3lLF81nTzGGOiD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmN3lLF81nTzGGOiD"`)
- `tblwA1647ixVhBYzz4v` → CICA — Country File → `schema/table-tblwA1647ixVhBYzz4v.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwA1647ixVhBYzz4v"`)
- `tblS0y9q1mGnmHgRi7r` → COMESA — Country File → `schema/table-tblS0y9q1mGnmHgRi7r.json` (SQL: `"bsefETWqluitbiLBUXL"."tblS0y9q1mGnmHgRi7r"`)
- `tblyxFXVi8CXsfkTvzk` → British Indian Ocean Territory — Country File → `schema/table-tblyxFXVi8CXsfkTvzk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyxFXVi8CXsfkTvzk"`)
- `tblDxMRaUGzpFnEyAoj` → CARICOM — Country File → `schema/table-tblDxMRaUGzpFnEyAoj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDxMRaUGzpFnEyAoj"`)
- `tblcVkORKv3p6KON8Xw` → Brunei — Country File → `schema/table-tblcVkORKv3p6KON8Xw.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcVkORKv3p6KON8Xw"`)
- `tblu7tuLx6zJqC52pgK` → Burkina Faso — Country File → `schema/table-tblu7tuLx6zJqC52pgK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblu7tuLx6zJqC52pgK"`)
- `tblO7NRFA49nFEDwssX` → Burundi — Country File → `schema/table-tblO7NRFA49nFEDwssX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO7NRFA49nFEDwssX"`)
- `tblthBJVzfrncxEgw31` → CPTPP — Country File → `schema/table-tblthBJVzfrncxEgw31.json` (SQL: `"bsefETWqluitbiLBUXL"."tblthBJVzfrncxEgw31"`)
- `tblIQAVrau91b8IrJA8` → CELAC — Country File → `schema/table-tblIQAVrau91b8IrJA8.json` (SQL: `"bsefETWqluitbiLBUXL"."tblIQAVrau91b8IrJA8"`)
- `tblvFTGBv3SWjcXhH6B` → CSTO — Country File → `schema/table-tblvFTGBv3SWjcXhH6B.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvFTGBv3SWjcXhH6B"`)
- `tbl3H7HKCogVQn732ME` → Cabo Verde — Country File → `schema/table-tbl3H7HKCogVQn732ME.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3H7HKCogVQn732ME"`)
- `tblA8KWa0uxMSmVsYAO` → Colombia — Country File → `schema/table-tblA8KWa0uxMSmVsYAO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblA8KWa0uxMSmVsYAO"`)
- `tbl3EbSKTro6vOnnU4W` → Cambodia — Country File → `schema/table-tbl3EbSKTro6vOnnU4W.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3EbSKTro6vOnnU4W"`)
- `tblcNf4NsZ2ShutHedK` → Cameroon — Country File → `schema/table-tblcNf4NsZ2ShutHedK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcNf4NsZ2ShutHedK"`)
- `tblCHn2cw59VJq5grRb` → Canada — Country File → `schema/table-tblCHn2cw59VJq5grRb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCHn2cw59VJq5grRb"`)
- `tbliubCtL6Uy0YJhMpY` → Central African Republic — Country File → `schema/table-tbliubCtL6Uy0YJhMpY.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliubCtL6Uy0YJhMpY"`)
- `tbl2d2ua2zr8u0Imvk9` → Cayman Islands — Country File → `schema/table-tbl2d2ua2zr8u0Imvk9.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2d2ua2zr8u0Imvk9"`)
- `tblUDY14X52zKybMYg9` → Chad — Country File → `schema/table-tblUDY14X52zKybMYg9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUDY14X52zKybMYg9"`)
- `tblX5L5qaR0SIZPM2Wm` → Chile — Country File → `schema/table-tblX5L5qaR0SIZPM2Wm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblX5L5qaR0SIZPM2Wm"`)
- `tblvYhFVm8Z6L29mCZb` → China — Country File → `schema/table-tblvYhFVm8Z6L29mCZb.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvYhFVm8Z6L29mCZb"`)
- `tblfUipkYk6hh4neova` → Christmas Island — Country File → `schema/table-tblfUipkYk6hh4neova.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfUipkYk6hh4neova"`)
- `tblJCHUI4xChgtmklBp` → Cocos (Keeling) Islands — Country File → `schema/table-tblJCHUI4xChgtmklBp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJCHUI4xChgtmklBp"`)
- `tblgoQfkiDtciGYi4VQ` → Comoros — Country File → `schema/table-tblgoQfkiDtciGYi4VQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgoQfkiDtciGYi4VQ"`)
- `tblI4qA9Lf7XqXItXup` → Commonwealth of Nations — Country File → `schema/table-tblI4qA9Lf7XqXItXup.json` (SQL: `"bsefETWqluitbiLBUXL"."tblI4qA9Lf7XqXItXup"`)
- `tblqGc1b8hcZVoyXxz9` → Cuba — Country File → `schema/table-tblqGc1b8hcZVoyXxz9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqGc1b8hcZVoyXxz9"`)
- `tblDk5Ufr6voXS6Rcmr` → Cook Islands — Country File → `schema/table-tblDk5Ufr6voXS6Rcmr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDk5Ufr6voXS6Rcmr"`)
- `tblVOXhG1YGhHWdcy7A` → Costa Rica — Country File → `schema/table-tblVOXhG1YGhHWdcy7A.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVOXhG1YGhHWdcy7A"`)
- `tblSJ39vUAhAhocoLGS` → Council of Europe — Country File → `schema/table-tblSJ39vUAhAhocoLGS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblSJ39vUAhAhocoLGS"`)
- `tblhF7M479QYnMjS7xB` → Croatia — Country File → `schema/table-tblhF7M479QYnMjS7xB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhF7M479QYnMjS7xB"`)
- `tblhCOCkFOv57lqgaNf` → Curaçao — Country File → `schema/table-tblhCOCkFOv57lqgaNf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhCOCkFOv57lqgaNf"`)
- `tblb6ZrJ2CULdRTaicS` → Czechia — Country File → `schema/table-tblb6ZrJ2CULdRTaicS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblb6ZrJ2CULdRTaicS"`)
- `tblp4L1JdxGgXqKdioL` → Cyprus — Country File → `schema/table-tblp4L1JdxGgXqKdioL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblp4L1JdxGgXqKdioL"`)
- `tblvVLqAHkepYkyYBft` → Côte d'Ivoire — Country File → `schema/table-tblvVLqAHkepYkyYBft.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvVLqAHkepYkyYBft"`)
- `tblC7lSmPLqNMrstWjO` → Democratic Republic of the Congo — Country File → `schema/table-tblC7lSmPLqNMrstWjO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblC7lSmPLqNMrstWjO"`)
- `tblI7zahAeb0phzTBHx` → ECCAS — Country File → `schema/table-tblI7zahAeb0phzTBHx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblI7zahAeb0phzTBHx"`)
- `tblUWzJgzLug6hZr67O` → Dominica — Country File → `schema/table-tblUWzJgzLug6hZr67O.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUWzJgzLug6hZr67O"`)
- `tblEulgECoEiUtwLgkz` → Denmark — Country File → `schema/table-tblEulgECoEiUtwLgkz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEulgECoEiUtwLgkz"`)
- `tbly0mK5xl42oEm6b2J` → Djibouti — Country File → `schema/table-tbly0mK5xl42oEm6b2J.json` (SQL: `"bsefETWqluitbiLBUXL"."tbly0mK5xl42oEm6b2J"`)
- `tblzGvbH09ZW1sDFfQ9` → Ecuador — Country File → `schema/table-tblzGvbH09ZW1sDFfQ9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzGvbH09ZW1sDFfQ9"`)
- `tblyKfODcCPx7qf0Hvf` → Dominican Republic — Country File → `schema/table-tblyKfODcCPx7qf0Hvf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyKfODcCPx7qf0Hvf"`)
- `tblEoaMloWIeEO1W0vP` → El Salvador — Country File → `schema/table-tblEoaMloWIeEO1W0vP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEoaMloWIeEO1W0vP"`)
- `tblt7quVjJ79pH4DfFU` → ECOWAS — Country File → `schema/table-tblt7quVjJ79pH4DfFU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblt7quVjJ79pH4DfFU"`)
- `tbl9BPfWO89y1HxMvIj` → Collected Source Material → `schema/table-tbl9BPfWO89y1HxMvIj.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl9BPfWO89y1HxMvIj"`)
- `tblwvCkUZ4it7lb6nUT` → East African Community — Country File → `schema/table-tblwvCkUZ4it7lb6nUT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwvCkUZ4it7lb6nUT"`)
- `tblJc01Ci3rFEwz5pyl` → Egypt — Country File → `schema/table-tblJc01Ci3rFEwz5pyl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJc01Ci3rFEwz5pyl"`)
- `tbld75PHw4J52DbZLuC` → Fiji — Country File → `schema/table-tbld75PHw4J52DbZLuC.json` (SQL: `"bsefETWqluitbiLBUXL"."tbld75PHw4J52DbZLuC"`)
- `tblbkITummtZ3i4YbSe` → Equatorial Guinea — Country File → `schema/table-tblbkITummtZ3i4YbSe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblbkITummtZ3i4YbSe"`)
- `tblKELLcJMYEwkzV0lP` → Eritrea — Country File → `schema/table-tblKELLcJMYEwkzV0lP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblKELLcJMYEwkzV0lP"`)
- `tblAe931FF5OoKM988A` → FPDA — Country File → `schema/table-tblAe931FF5OoKM988A.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAe931FF5OoKM988A"`)
- `tblvoHLrMRXLFMOROjT` → Estonia — Country File → `schema/table-tblvoHLrMRXLFMOROjT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvoHLrMRXLFMOROjT"`)
- `tblrl7jpiTZWS68RoLK` → Eswatini — Country File → `schema/table-tblrl7jpiTZWS68RoLK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrl7jpiTZWS68RoLK"`)
- `tblaSllPHE9XbQKUC2Z` → Ethiopia — Country File → `schema/table-tblaSllPHE9XbQKUC2Z.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaSllPHE9XbQKUC2Z"`)
- `tblzJmIl8BXnWoztn8y` → Falkland Islands (Malvinas) — Country File → `schema/table-tblzJmIl8BXnWoztn8y.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzJmIl8BXnWoztn8y"`)
- `tbl7W4dc5vN6jw78ARL` → G7 — Country File → `schema/table-tbl7W4dc5vN6jw78ARL.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl7W4dc5vN6jw78ARL"`)
- `tbliGfv5qAb1hM1S4ce` → Greece — Country File → `schema/table-tbliGfv5qAb1hM1S4ce.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliGfv5qAb1hM1S4ce"`)
- `tblM66bCwZSHInDqzbr` → Signal Monitor — Manifest → `schema/table-tblM66bCwZSHInDqzbr.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM66bCwZSHInDqzbr"`)
- `tbli4942LKA7yJ58XOD` → Entity Research Agent — Manifest → `schema/table-tbli4942LKA7yJ58XOD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli4942LKA7yJ58XOD"`)
- `tblrUZO3Re7tecRoTLd` → Guyana — Country File → `schema/table-tblrUZO3Re7tecRoTLd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrUZO3Re7tecRoTLd"`)
- `tblL87WRXtXPfg5wRGH` → Eurasian Economic Union — Country File → `schema/table-tblL87WRXtXPfg5wRGH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblL87WRXtXPfg5wRGH"`)
- `tblWYb1DEx59jgZdik7` → Faroe Islands — Country File → `schema/table-tblWYb1DEx59jgZdik7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWYb1DEx59jgZdik7"`)
- `tbliFzd1YGRKnQZTO2M` → European Union — Country File → `schema/table-tbliFzd1YGRKnQZTO2M.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliFzd1YGRKnQZTO2M"`)
- `tblwqg10wsZR1N5F6LJ` → Finland — Country File → `schema/table-tblwqg10wsZR1N5F6LJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwqg10wsZR1N5F6LJ"`)
- `tblXRKE2RtsTUgqyALK` → Rival Ads Media → `schema/table-tblXRKE2RtsTUgqyALK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXRKE2RtsTUgqyALK"`)
- `tblTtHX5ggyPiCBZsWx` → Five Eyes — Country File → `schema/table-tblTtHX5ggyPiCBZsWx.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTtHX5ggyPiCBZsWx"`)
- `tblTnkgTyQ8ZFdBxlEe` → French Polynesia — Country File → `schema/table-tblTnkgTyQ8ZFdBxlEe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTnkgTyQ8ZFdBxlEe"`)
- `tblAbivHhMWS6m1FQip` → France — Country File → `schema/table-tblAbivHhMWS6m1FQip.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAbivHhMWS6m1FQip"`)
- `tbl8LL4OqqAlNzp5Rrw` → French Guiana — Country File → `schema/table-tbl8LL4OqqAlNzp5Rrw.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8LL4OqqAlNzp5Rrw"`)
- `tblJH0PfTw6UImftjiL` → French Southern Territories — Country File → `schema/table-tblJH0PfTw6UImftjiL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJH0PfTw6UImftjiL"`)
- `tblk1DcEwVn1jeLD80q` → G20 — Country File → `schema/table-tblk1DcEwVn1jeLD80q.json` (SQL: `"bsefETWqluitbiLBUXL"."tblk1DcEwVn1jeLD80q"`)
- `tblOpjOJCoojolNzHTR` → GCC — Country File → `schema/table-tblOpjOJCoojolNzHTR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOpjOJCoojolNzHTR"`)
- `tblhSOChVZ1Udwlhc9u` → Germany — Country File → `schema/table-tblhSOChVZ1Udwlhc9u.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhSOChVZ1Udwlhc9u"`)
- `tblQPssem1yv7a46V80` → Mission Conductor — Manifest → `schema/table-tblQPssem1yv7a46V80.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQPssem1yv7a46V80"`)
- `tblfOno59a0CHhmwx7d` → Greenland — Country File → `schema/table-tblfOno59a0CHhmwx7d.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfOno59a0CHhmwx7d"`)
- `tbl3UzvBDv0RG53hIy2` → Gabon — Country File → `schema/table-tbl3UzvBDv0RG53hIy2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3UzvBDv0RG53hIy2"`)
- `tblhCvty4KCmsDg8Qdj` → Gambia — Country File → `schema/table-tblhCvty4KCmsDg8Qdj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhCvty4KCmsDg8Qdj"`)
- `tblCsifpiZZeNNV2AWK` → Grenada — Country File → `schema/table-tblCsifpiZZeNNV2AWK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCsifpiZZeNNV2AWK"`)
- `tblXwPfbX9csPtfEhdq` → Georgia — Country File → `schema/table-tblXwPfbX9csPtfEhdq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXwPfbX9csPtfEhdq"`)
- `tblB1A9bf4KDPAeEsQC` → Ghana — Country File → `schema/table-tblB1A9bf4KDPAeEsQC.json` (SQL: `"bsefETWqluitbiLBUXL"."tblB1A9bf4KDPAeEsQC"`)
- `tbldYCnIVYJjFGd0Eeh` → Gibraltar — Country File → `schema/table-tbldYCnIVYJjFGd0Eeh.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldYCnIVYJjFGd0Eeh"`)
- `tblQpzt3dkbDKHtq65j` → Planning Agent — Manifest → `schema/table-tblQpzt3dkbDKHtq65j.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQpzt3dkbDKHtq65j"`)
- `tbljagn7wtEcRkRc0oc` → Entity Discovery — Manifest → `schema/table-tbljagn7wtEcRkRc0oc.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljagn7wtEcRkRc0oc"`)
- `tbl0hzahmFtPeFTicN2` → Browser Collector — Manifest → `schema/table-tbl0hzahmFtPeFTicN2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0hzahmFtPeFTicN2"`)
- `tblZGSKvFOfEwiMJ096` → Technical Analysis Agent — Manifest → `schema/table-tblZGSKvFOfEwiMJ096.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZGSKvFOfEwiMJ096"`)
- `tblpi3BJ3eq1d2whee0` → QA-QC Agent — Manifest → `schema/table-tblpi3BJ3eq1d2whee0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpi3BJ3eq1d2whee0"`)
- `tblaRKxAZaYIYpFF9ty` → Validation Agent — Manifest → `schema/table-tblaRKxAZaYIYpFF9ty.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaRKxAZaYIYpFF9ty"`)
- `tblysxITzCN15sb5cy3` → Guadeloupe — Country File → `schema/table-tblysxITzCN15sb5cy3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblysxITzCN15sb5cy3"`)
- `tblcJIHGoYmjJKd6vYg` → Artifact Extraction Agent — Manifest → `schema/table-tblcJIHGoYmjJKd6vYg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcJIHGoYmjJKd6vYg"`)
- `tblriJWBt1GbFTNocJp` → Sentiment Agent — Manifest → `schema/table-tblriJWBt1GbFTNocJp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblriJWBt1GbFTNocJp"`)
- `tblfFuEyCR0xtGl1876` → Local Context Agent — Manifest → `schema/table-tblfFuEyCR0xtGl1876.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfFuEyCR0xtGl1876"`)
- `tblgntJMtuqLZcxReie` → Guam — Country File → `schema/table-tblgntJMtuqLZcxReie.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgntJMtuqLZcxReie"`)
- `tblyujrUsMq9h71cddv` → Guatemala — Country File → `schema/table-tblyujrUsMq9h71cddv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyujrUsMq9h71cddv"`)
- `tblYja9t4BIN1Er3LWH` → Haiti — Country File → `schema/table-tblYja9t4BIN1Er3LWH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYja9t4BIN1Er3LWH"`)
- `tblrGjCD4ZmXnugF5Ey` → Guinea-Bissau — Country File → `schema/table-tblrGjCD4ZmXnugF5Ey.json` (SQL: `"bsefETWqluitbiLBUXL"."tblrGjCD4ZmXnugF5Ey"`)
- `tblBhKKs6rVc8NO5S6p` → Guernsey — Country File → `schema/table-tblBhKKs6rVc8NO5S6p.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBhKKs6rVc8NO5S6p"`)
- `tblwLrI0K6DtBLbPSNp` → Guinea — Country File → `schema/table-tblwLrI0K6DtBLbPSNp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwLrI0K6DtBLbPSNp"`)
- `tblujNXGNKRS1i8Ld2G` → Heard Island and McDonald Islands — Country File → `schema/table-tblujNXGNKRS1i8Ld2G.json` (SQL: `"bsefETWqluitbiLBUXL"."tblujNXGNKRS1i8Ld2G"`)
- `tblThTesKxHU9p1Sq4J` → Holy See — Country File → `schema/table-tblThTesKxHU9p1Sq4J.json` (SQL: `"bsefETWqluitbiLBUXL"."tblThTesKxHU9p1Sq4J"`)
- `tblVtF6ykh3nn5uXuMh` → Honduras — Country File → `schema/table-tblVtF6ykh3nn5uXuMh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVtF6ykh3nn5uXuMh"`)
- `tblGWfi1WR4MCLCKxlQ` → Hong Kong — Country File → `schema/table-tblGWfi1WR4MCLCKxlQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGWfi1WR4MCLCKxlQ"`)
- `tbljVVu3z7gOS9ZowMT` → Hungary — Country File → `schema/table-tbljVVu3z7gOS9ZowMT.json` (SQL: `"bsefETWqluitbiLBUXL"."tbljVVu3z7gOS9ZowMT"`)
- `tblEDdz18xdMlVnxXen` → IGAD — Country File → `schema/table-tblEDdz18xdMlVnxXen.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEDdz18xdMlVnxXen"`)
- `tblQV5oZCUT4QQP17S9` → India — Country File → `schema/table-tblQV5oZCUT4QQP17S9.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQV5oZCUT4QQP17S9"`)
- `tbltjtO22yjA5guz34c` → IORA — Country File → `schema/table-tbltjtO22yjA5guz34c.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltjtO22yjA5guz34c"`)
- `tblQNXo0e9u1PqTPEhV` → Iceland — Country File → `schema/table-tblQNXo0e9u1PqTPEhV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQNXo0e9u1PqTPEhV"`)
- `tbl4xI8PGMhMx5LzKg2` → Indonesia — Country File → `schema/table-tbl4xI8PGMhMx5LzKg2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl4xI8PGMhMx5LzKg2"`)
- `tblouOt8kTIKL9RTGvj` → Iran — Country File → `schema/table-tblouOt8kTIKL9RTGvj.json` (SQL: `"bsefETWqluitbiLBUXL"."tblouOt8kTIKL9RTGvj"`)
- `tblHgp95IKyCWT8UJwv` → Iraq — Country File → `schema/table-tblHgp95IKyCWT8UJwv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHgp95IKyCWT8UJwv"`)
- `tblpBJh1ZG9szswjkRV` → Ireland — Country File → `schema/table-tblpBJh1ZG9szswjkRV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblpBJh1ZG9szswjkRV"`)
- `tbl0YLZLh1k1FcCGecm` → Isle of Man — Country File → `schema/table-tbl0YLZLh1k1FcCGecm.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0YLZLh1k1FcCGecm"`)
- `tbl56NER6FQrwl1RsVu` → Kuwait — Country File → `schema/table-tbl56NER6FQrwl1RsVu.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl56NER6FQrwl1RsVu"`)
- `tblk6DHdys9NVi7R7d5` → Israel — Country File → `schema/table-tblk6DHdys9NVi7R7d5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblk6DHdys9NVi7R7d5"`)
- `tbl6xZMxAO3kEzNcnty` → Italy — Country File → `schema/table-tbl6xZMxAO3kEzNcnty.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6xZMxAO3kEzNcnty"`)
- `tbl13FTlekxNw98qIsx` → Jamaica — Country File → `schema/table-tbl13FTlekxNw98qIsx.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl13FTlekxNw98qIsx"`)
- `tblNDIZY598oIq1USC3` → Japan — Country File → `schema/table-tblNDIZY598oIq1USC3.json` (SQL: `"bsefETWqluitbiLBUXL"."tblNDIZY598oIq1USC3"`)
- `tblcHRBGWqd6vucOgvi` → Jersey — Country File → `schema/table-tblcHRBGWqd6vucOgvi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblcHRBGWqd6vucOgvi"`)
- `tblZ3uopojNr4SHyczz` → Jordan — Country File → `schema/table-tblZ3uopojNr4SHyczz.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZ3uopojNr4SHyczz"`)
- `tblEpRhNASJbi4QqvzI` → Joint Expeditionary Force — Country File → `schema/table-tblEpRhNASJbi4QqvzI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEpRhNASJbi4QqvzI"`)
- `tblhtwmoTQ7SK56re8H` → Kazakhstan — Country File → `schema/table-tblhtwmoTQ7SK56re8H.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhtwmoTQ7SK56re8H"`)
- `tblWzI9qEXxJYklxl5r` → Kenya — Country File → `schema/table-tblWzI9qEXxJYklxl5r.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWzI9qEXxJYklxl5r"`)
- `tblncz2BWPCDoB7JaS4` → Kiribati — Country File → `schema/table-tblncz2BWPCDoB7JaS4.json` (SQL: `"bsefETWqluitbiLBUXL"."tblncz2BWPCDoB7JaS4"`)
- `tbl2tPavCELv3iXsW2F` → Lebanon — Country File → `schema/table-tbl2tPavCELv3iXsW2F.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2tPavCELv3iXsW2F"`)
- `tblO9Fjs9NQxu8JQbd5` → Kosovo — Country File → `schema/table-tblO9Fjs9NQxu8JQbd5.json` (SQL: `"bsefETWqluitbiLBUXL"."tblO9Fjs9NQxu8JQbd5"`)
- `tbloiJSg7zDuyn57xQB` → Kyrgyzstan — Country File → `schema/table-tbloiJSg7zDuyn57xQB.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloiJSg7zDuyn57xQB"`)
- `tblaBpxcsoVJVj63mBy` → Laos — Country File → `schema/table-tblaBpxcsoVJVj63mBy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblaBpxcsoVJVj63mBy"`)
- `tblsPjiNNaHUSUhyyXq` → Latvia — Country File → `schema/table-tblsPjiNNaHUSUhyyXq.json` (SQL: `"bsefETWqluitbiLBUXL"."tblsPjiNNaHUSUhyyXq"`)
- `tblUGcdahSgxXELHFFf` → Malawi — Country File → `schema/table-tblUGcdahSgxXELHFFf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUGcdahSgxXELHFFf"`)
- `tbl6VDYQgdWphuLzqpR` → Lesotho — Country File → `schema/table-tbl6VDYQgdWphuLzqpR.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6VDYQgdWphuLzqpR"`)
- `tblEvV7t1gdvwa47FIf` → Liberia — Country File → `schema/table-tblEvV7t1gdvwa47FIf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblEvV7t1gdvwa47FIf"`)
- `tblerNZGhJJQMcP1Y1d` → Luxembourg — Country File → `schema/table-tblerNZGhJJQMcP1Y1d.json` (SQL: `"bsefETWqluitbiLBUXL"."tblerNZGhJJQMcP1Y1d"`)
- `tbloElk00GH3Ni6vCFX` → Libya — Country File → `schema/table-tbloElk00GH3Ni6vCFX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloElk00GH3Ni6vCFX"`)
- `tbln04pGYAEMzegXL05` → Liechtenstein — Country File → `schema/table-tbln04pGYAEMzegXL05.json` (SQL: `"bsefETWqluitbiLBUXL"."tbln04pGYAEMzegXL05"`)
- `tblPjVLaIlNFPTXsj8c` → Lithuania — Country File → `schema/table-tblPjVLaIlNFPTXsj8c.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPjVLaIlNFPTXsj8c"`)
- `tblnPznLrm4zFCm1stM` → MERCOSUR — Country File → `schema/table-tblnPznLrm4zFCm1stM.json` (SQL: `"bsefETWqluitbiLBUXL"."tblnPznLrm4zFCm1stM"`)
- `tblkCWwxkFfuDBYI26D` → Macao — Country File → `schema/table-tblkCWwxkFfuDBYI26D.json` (SQL: `"bsefETWqluitbiLBUXL"."tblkCWwxkFfuDBYI26D"`)
- `tblF9nFNlkxM2LvJOeU` → Madagascar — Country File → `schema/table-tblF9nFNlkxM2LvJOeU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblF9nFNlkxM2LvJOeU"`)
- `tblZxOgXNZCKVWgNfpH` → Malaysia — Country File → `schema/table-tblZxOgXNZCKVWgNfpH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZxOgXNZCKVWgNfpH"`)
- `tblojZO2WbAWguouzdV` → Maldives — Country File → `schema/table-tblojZO2WbAWguouzdV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblojZO2WbAWguouzdV"`)
- `tbl76EDOTzzCG7ephwS` → Mali — Country File → `schema/table-tbl76EDOTzzCG7ephwS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl76EDOTzzCG7ephwS"`)
- `tblqatqN3k0Za53Q56A` → Mexico — Country File → `schema/table-tblqatqN3k0Za53Q56A.json` (SQL: `"bsefETWqluitbiLBUXL"."tblqatqN3k0Za53Q56A"`)
- `tblXMrBUJeoZN4LH9b6` → Malta — Country File → `schema/table-tblXMrBUJeoZN4LH9b6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXMrBUJeoZN4LH9b6"`)
- `tblPQEzrwoS9g1SErYE` → Marshall Islands — Country File → `schema/table-tblPQEzrwoS9g1SErYE.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPQEzrwoS9g1SErYE"`)
- `tbl5UWxjjVGKmiUNYeS` → Mauritius — Country File → `schema/table-tbl5UWxjjVGKmiUNYeS.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5UWxjjVGKmiUNYeS"`)
- `tbluJeclXo7vaY2qLyh` → Montserrat — Country File → `schema/table-tbluJeclXo7vaY2qLyh.json` (SQL: `"bsefETWqluitbiLBUXL"."tbluJeclXo7vaY2qLyh"`)
- `tblb5BMcrWbRYalLVz0` → Mauritania — Country File → `schema/table-tblb5BMcrWbRYalLVz0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblb5BMcrWbRYalLVz0"`)
- `tblLzNEqrwh3RdVjJWG` → Martinique — Country File → `schema/table-tblLzNEqrwh3RdVjJWG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLzNEqrwh3RdVjJWG"`)
- `tblDUxSohtxWwvuAqVD` → Mayotte — Country File → `schema/table-tblDUxSohtxWwvuAqVD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDUxSohtxWwvuAqVD"`)
- `tbl11eLIrhtry3vbkDC` → Micronesia, Federated States of — Country File → `schema/table-tbl11eLIrhtry3vbkDC.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl11eLIrhtry3vbkDC"`)
- `tbloIMmVC7tf5UPQMuJ` → Moldova — Country File → `schema/table-tbloIMmVC7tf5UPQMuJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloIMmVC7tf5UPQMuJ"`)
- `tblr92xBDxwTdBnbWjk` → Monaco — Country File → `schema/table-tblr92xBDxwTdBnbWjk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblr92xBDxwTdBnbWjk"`)
- `tbl5jVV3Ycor50SnI38` → Mongolia — Country File → `schema/table-tbl5jVV3Ycor50SnI38.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5jVV3Ycor50SnI38"`)
- `tblvT0r9NDbMOx54Vuk` → Montenegro — Country File → `schema/table-tblvT0r9NDbMOx54Vuk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvT0r9NDbMOx54Vuk"`)
- `tbl5HeU1bDmRdDuA1Vm` → Morocco — Country File → `schema/table-tbl5HeU1bDmRdDuA1Vm.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5HeU1bDmRdDuA1Vm"`)
- `tblWcZxTKAyhTuJwnvl` → Mozambique — Country File → `schema/table-tblWcZxTKAyhTuJwnvl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblWcZxTKAyhTuJwnvl"`)
- `tblDJMv2swabnYe8W8Q` → Myanmar — Country File → `schema/table-tblDJMv2swabnYe8W8Q.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDJMv2swabnYe8W8Q"`)
- `tblmjLzzDUZwbHJFvjI` → NATO — Country File → `schema/table-tblmjLzzDUZwbHJFvjI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmjLzzDUZwbHJFvjI"`)
- `tblwKDn7Ky3eOZsXwEf` → NORDEFCO — Country File → `schema/table-tblwKDn7Ky3eOZsXwEf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwKDn7Ky3eOZsXwEf"`)
- `tblgKxFjUWAEg75tIwO` → Namibia — Country File → `schema/table-tblgKxFjUWAEg75tIwO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblgKxFjUWAEg75tIwO"`)
- `tbltQt0qkStKOJS6t47` → Nauru — Country File → `schema/table-tbltQt0qkStKOJS6t47.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltQt0qkStKOJS6t47"`)
- `tblngOFBkIgaM8IhqP2` → Nepal — Country File → `schema/table-tblngOFBkIgaM8IhqP2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblngOFBkIgaM8IhqP2"`)
- `tblGq3nn3DmRT0jPdiO` → Netherlands — Country File → `schema/table-tblGq3nn3DmRT0jPdiO.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGq3nn3DmRT0jPdiO"`)
- `tblOVWn5KckPsseysVU` → New Caledonia — Country File → `schema/table-tblOVWn5KckPsseysVU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOVWn5KckPsseysVU"`)
- `tblRHl63cB5zgUMNB8W` → New Zealand — Country File → `schema/table-tblRHl63cB5zgUMNB8W.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRHl63cB5zgUMNB8W"`)
- `tbliS79Nioq76W5kaFp` → Pacific Alliance — Country File → `schema/table-tbliS79Nioq76W5kaFp.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliS79Nioq76W5kaFp"`)
- `tblLjLDvdjvPAiO4mH2` → Nicaragua — Country File → `schema/table-tblLjLDvdjvPAiO4mH2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLjLDvdjvPAiO4mH2"`)
- `tblQ4U3HjJRUkwDMIMS` → Niger — Country File → `schema/table-tblQ4U3HjJRUkwDMIMS.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ4U3HjJRUkwDMIMS"`)
- `tbleoK4Ux5KsNzgt839` → Nigeria — Country File → `schema/table-tbleoK4Ux5KsNzgt839.json` (SQL: `"bsefETWqluitbiLBUXL"."tbleoK4Ux5KsNzgt839"`)
- `tblLVNWkPinG6oOmUrk` → Niue — Country File → `schema/table-tblLVNWkPinG6oOmUrk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblLVNWkPinG6oOmUrk"`)
- `tblHQeSErTVgMyYZjlT` → Norfolk Island — Country File → `schema/table-tblHQeSErTVgMyYZjlT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHQeSErTVgMyYZjlT"`)
- `tblCRfg2vN49fxRvORT` → North Korea — Country File → `schema/table-tblCRfg2vN49fxRvORT.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCRfg2vN49fxRvORT"`)
- `tblmkitz1tFywteBVUU` → North Macedonia — Country File → `schema/table-tblmkitz1tFywteBVUU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmkitz1tFywteBVUU"`)
- `tblMXGvUKQU3ELcITsH` → Pacific Islands Forum — Country File → `schema/table-tblMXGvUKQU3ELcITsH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMXGvUKQU3ELcITsH"`)
- `tblV3CnawTZNAS1B8VL` → Northern Mariana Islands — Country File → `schema/table-tblV3CnawTZNAS1B8VL.json` (SQL: `"bsefETWqluitbiLBUXL"."tblV3CnawTZNAS1B8VL"`)
- `tblGg5wuRi4wm9CXind` → Norway — Country File → `schema/table-tblGg5wuRi4wm9CXind.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGg5wuRi4wm9CXind"`)
- `tblhI31DyrY7xg8uBn7` → OAS — Country File → `schema/table-tblhI31DyrY7xg8uBn7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhI31DyrY7xg8uBn7"`)
- `tblF1cdnNkQysxtnGKK` → OECS — Country File → `schema/table-tblF1cdnNkQysxtnGKK.json` (SQL: `"bsefETWqluitbiLBUXL"."tblF1cdnNkQysxtnGKK"`)
- `tblZLAKhKJabjvHWYEi` → OIC — Country File → `schema/table-tblZLAKhKJabjvHWYEi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZLAKhKJabjvHWYEi"`)
- `tblFgS0fnJl4Rj7Cb4r` → OSCE — Country File → `schema/table-tblFgS0fnJl4Rj7Cb4r.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFgS0fnJl4Rj7Cb4r"`)
- `tblTQTmcmFhjVy0eDIU` → Panama — Country File → `schema/table-tblTQTmcmFhjVy0eDIU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTQTmcmFhjVy0eDIU"`)
- `tblfw98nJti8SwLHAAW` → Oman — Country File → `schema/table-tblfw98nJti8SwLHAAW.json` (SQL: `"bsefETWqluitbiLBUXL"."tblfw98nJti8SwLHAAW"`)
- `tblXAHg1O1z5NpcLQeG` → Organization of Turkic States — Country File → `schema/table-tblXAHg1O1z5NpcLQeG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblXAHg1O1z5NpcLQeG"`)
- `tbli21bQ86LP18NwYJX` → Pakistan — Country File → `schema/table-tbli21bQ86LP18NwYJX.json` (SQL: `"bsefETWqluitbiLBUXL"."tbli21bQ86LP18NwYJX"`)
- `tblQ3go4b8tYJCQ8wjB` → Palau — Country File → `schema/table-tblQ3go4b8tYJCQ8wjB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblQ3go4b8tYJCQ8wjB"`)
- `tblC7B2AL1TChERwWHg` → Pitcairn — Country File → `schema/table-tblC7B2AL1TChERwWHg.json` (SQL: `"bsefETWqluitbiLBUXL"."tblC7B2AL1TChERwWHg"`)
- `tblCb8OdOhFVjReQDSR` → Palestine — Country File → `schema/table-tblCb8OdOhFVjReQDSR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCb8OdOhFVjReQDSR"`)
- `tblTC0OmHBForYxen63` → Papua New Guinea — Country File → `schema/table-tblTC0OmHBForYxen63.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTC0OmHBForYxen63"`)
- `tbl2m0HeGS7TdYkQ0nM` → Paraguay — Country File → `schema/table-tbl2m0HeGS7TdYkQ0nM.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2m0HeGS7TdYkQ0nM"`)
- `tbl5nQP3iKZTNt6CnrZ` → Peru — Country File → `schema/table-tbl5nQP3iKZTNt6CnrZ.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5nQP3iKZTNt6CnrZ"`)
- `tbl0mHF8PYWD7cvkjlm` → Philippines — Country File → `schema/table-tbl0mHF8PYWD7cvkjlm.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0mHF8PYWD7cvkjlm"`)
- `tblBJAWa1S3xrdsi5dH` → Poland — Country File → `schema/table-tblBJAWa1S3xrdsi5dH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblBJAWa1S3xrdsi5dH"`)
- `tbltW0iW4UBz1eyO7ui` → Portugal — Country File → `schema/table-tbltW0iW4UBz1eyO7ui.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltW0iW4UBz1eyO7ui"`)
- `tblwEnO1NC0mQSkls0j` → Puerto Rico — Country File → `schema/table-tblwEnO1NC0mQSkls0j.json` (SQL: `"bsefETWqluitbiLBUXL"."tblwEnO1NC0mQSkls0j"`)
- `tblhBZykXk1RpwoQVSI` → Russia — Country File → `schema/table-tblhBZykXk1RpwoQVSI.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhBZykXk1RpwoQVSI"`)
- `tblyFLIGWzujFdn6Ujm` → RCEP — Country File → `schema/table-tblyFLIGWzujFdn6Ujm.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyFLIGWzujFdn6Ujm"`)
- `tblhtRmOJmmqmybETix` → Qatar — Country File → `schema/table-tblhtRmOJmmqmybETix.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhtRmOJmmqmybETix"`)
- `tblYEG3eDK218uja696` → Quad — Country File → `schema/table-tblYEG3eDK218uja696.json` (SQL: `"bsefETWqluitbiLBUXL"."tblYEG3eDK218uja696"`)
- `tblmuHiPyq6ABjum1Yk` → Republic of the Congo — Country File → `schema/table-tblmuHiPyq6ABjum1Yk.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmuHiPyq6ABjum1Yk"`)
- `tblGSnrkqU67Y16DD8C` → Romania — Country File → `schema/table-tblGSnrkqU67Y16DD8C.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGSnrkqU67Y16DD8C"`)
- `tblAmOALs23zqYrAvfp` → Rwanda — Country File → `schema/table-tblAmOALs23zqYrAvfp.json` (SQL: `"bsefETWqluitbiLBUXL"."tblAmOALs23zqYrAvfp"`)
- `tbl0h8pDBhEhqRXjeYH` → SADC — Country File → `schema/table-tbl0h8pDBhEhqRXjeYH.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0h8pDBhEhqRXjeYH"`)
- `tblvMMzBzxEKIbuy1I1` → Réunion — Country File → `schema/table-tblvMMzBzxEKIbuy1I1.json` (SQL: `"bsefETWqluitbiLBUXL"."tblvMMzBzxEKIbuy1I1"`)
- `tblr6CBz8nyujWH60gU` → SAARC — Country File → `schema/table-tblr6CBz8nyujWH60gU.json` (SQL: `"bsefETWqluitbiLBUXL"."tblr6CBz8nyujWH60gU"`)
- `tblVCjGv4SWjUIaKj1J` → SCO — Country File → `schema/table-tblVCjGv4SWjUIaKj1J.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVCjGv4SWjUIaKj1J"`)
- `tbl3goxpe7xQp65wPsD` → Saint Barthélemy — Country File → `schema/table-tbl3goxpe7xQp65wPsD.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl3goxpe7xQp65wPsD"`)
- `tblyxNUeUx6mdRcgIH0` → Saint Helena, Ascension and Tristan da Cunha — Country File → `schema/table-tblyxNUeUx6mdRcgIH0.json` (SQL: `"bsefETWqluitbiLBUXL"."tblyxNUeUx6mdRcgIH0"`)
- `tblGTa0nslxyh3OcIUn` → Saint Kitts and Nevis — Country File → `schema/table-tblGTa0nslxyh3OcIUn.json` (SQL: `"bsefETWqluitbiLBUXL"."tblGTa0nslxyh3OcIUn"`)
- `tblDe4AWficAYeQOyHi` → Saint Lucia — Country File → `schema/table-tblDe4AWficAYeQOyHi.json` (SQL: `"bsefETWqluitbiLBUXL"."tblDe4AWficAYeQOyHi"`)
- `tblzCXl5UgSURrMn0AR` → Saint Martin (French part) — Country File → `schema/table-tblzCXl5UgSURrMn0AR.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzCXl5UgSURrMn0AR"`)
- `tblUWLQ5QDsniuzauof` → Saint Pierre and Miquelon — Country File → `schema/table-tblUWLQ5QDsniuzauof.json` (SQL: `"bsefETWqluitbiLBUXL"."tblUWLQ5QDsniuzauof"`)
- `tblJx6gujPkaxuWuYLy` → Saint Vincent and the Grenadines — Country File → `schema/table-tblJx6gujPkaxuWuYLy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblJx6gujPkaxuWuYLy"`)
- `tblzx8acTKeXE7pfepJ` → Samoa — Country File → `schema/table-tblzx8acTKeXE7pfepJ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzx8acTKeXE7pfepJ"`)
- `tblZDQnStEkNXjORLvP` → Sao Tome and Principe — Country File → `schema/table-tblZDQnStEkNXjORLvP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblZDQnStEkNXjORLvP"`)
- `tbl6poaqDdip6AHynYE` → San Marino — Country File → `schema/table-tbl6poaqDdip6AHynYE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl6poaqDdip6AHynYE"`)
- `tblTWIKJwlmkPvc7FKv` → Saudi Arabia — Country File → `schema/table-tblTWIKJwlmkPvc7FKv.json` (SQL: `"bsefETWqluitbiLBUXL"."tblTWIKJwlmkPvc7FKv"`)
- `tblz0bVwXvUJQZ3wqjH` → Senegal — Country File → `schema/table-tblz0bVwXvUJQZ3wqjH.json` (SQL: `"bsefETWqluitbiLBUXL"."tblz0bVwXvUJQZ3wqjH"`)
- `tblD5ksEUgUacXmXSgd` → Serbia — Country File → `schema/table-tblD5ksEUgUacXmXSgd.json` (SQL: `"bsefETWqluitbiLBUXL"."tblD5ksEUgUacXmXSgd"`)
- `tblPyGDyIEU1cbcSQQy` → Seychelles — Country File → `schema/table-tblPyGDyIEU1cbcSQQy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPyGDyIEU1cbcSQQy"`)
- `tblzokv70tYhSFilLAG` → Spain — Country File → `schema/table-tblzokv70tYhSFilLAG.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzokv70tYhSFilLAG"`)
- `tblOF5OOczCM1s4fC31` → Sierra Leone — Country File → `schema/table-tblOF5OOczCM1s4fC31.json` (SQL: `"bsefETWqluitbiLBUXL"."tblOF5OOczCM1s4fC31"`)
- `tbldu36ayS9p9xe8YUE` → Slovenia — Country File → `schema/table-tbldu36ayS9p9xe8YUE.json` (SQL: `"bsefETWqluitbiLBUXL"."tbldu36ayS9p9xe8YUE"`)
- `tblhXsvtofXCgRHwbsQ` → Singapore — Country File → `schema/table-tblhXsvtofXCgRHwbsQ.json` (SQL: `"bsefETWqluitbiLBUXL"."tblhXsvtofXCgRHwbsQ"`)
- `tblM8ie3xCbFeLcyDZD` → Sint Maarten (Dutch part) — Country File → `schema/table-tblM8ie3xCbFeLcyDZD.json` (SQL: `"bsefETWqluitbiLBUXL"."tblM8ie3xCbFeLcyDZD"`)
- `tblB0qtaYlGDiZOsF9Z` → Slovakia — Country File → `schema/table-tblB0qtaYlGDiZOsF9Z.json` (SQL: `"bsefETWqluitbiLBUXL"."tblB0qtaYlGDiZOsF9Z"`)
- `tblVdjzdrgBF9LzU3Az` → Solomon Islands — Country File → `schema/table-tblVdjzdrgBF9LzU3Az.json` (SQL: `"bsefETWqluitbiLBUXL"."tblVdjzdrgBF9LzU3Az"`)
- `tblPzKiQ9hkYaMEtp7B` → Somalia — Country File → `schema/table-tblPzKiQ9hkYaMEtp7B.json` (SQL: `"bsefETWqluitbiLBUXL"."tblPzKiQ9hkYaMEtp7B"`)
- `tbl0vA9I7jfEpTaLPrr` → South Africa — Country File → `schema/table-tbl0vA9I7jfEpTaLPrr.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl0vA9I7jfEpTaLPrr"`)
- `tblh2VkQEIt6dxCE6O2` → South Georgia and the South Sandwich Islands — Country File → `schema/table-tblh2VkQEIt6dxCE6O2.json` (SQL: `"bsefETWqluitbiLBUXL"."tblh2VkQEIt6dxCE6O2"`)
- `tbl8U1aL49DmEsBszX2` → South Korea — Country File → `schema/table-tbl8U1aL49DmEsBszX2.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl8U1aL49DmEsBszX2"`)
- `tblR1YskxE4V2NoUBJ7` → South Sudan — Country File → `schema/table-tblR1YskxE4V2NoUBJ7.json` (SQL: `"bsefETWqluitbiLBUXL"."tblR1YskxE4V2NoUBJ7"`)
- `tblRqT1Rf7OahLxvnLy` → Sri Lanka — Country File → `schema/table-tblRqT1Rf7OahLxvnLy.json` (SQL: `"bsefETWqluitbiLBUXL"."tblRqT1Rf7OahLxvnLy"`)
- `tbltRoJd9eI12kOP1GU` → Sudan — Country File → `schema/table-tbltRoJd9eI12kOP1GU.json` (SQL: `"bsefETWqluitbiLBUXL"."tbltRoJd9eI12kOP1GU"`)
- `tblxmvOmDq7OEin8dTX` → Suriname — Country File → `schema/table-tblxmvOmDq7OEin8dTX.json` (SQL: `"bsefETWqluitbiLBUXL"."tblxmvOmDq7OEin8dTX"`)
- `tblHcXjfY7GRfY8b4kB` → Thailand — Country File → `schema/table-tblHcXjfY7GRfY8b4kB.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHcXjfY7GRfY8b4kB"`)
- `tbl5jyhPCNO4Lnb0y6X` → Svalbard and Jan Mayen — Country File → `schema/table-tbl5jyhPCNO4Lnb0y6X.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl5jyhPCNO4Lnb0y6X"`)
- `tbloKdIjcKVtP8NIome` → Sweden — Country File → `schema/table-tbloKdIjcKVtP8NIome.json` (SQL: `"bsefETWqluitbiLBUXL"."tbloKdIjcKVtP8NIome"`)
- `tbln3UqKdNPKoGpfMpM` → Switzerland — Country File → `schema/table-tbln3UqKdNPKoGpfMpM.json` (SQL: `"bsefETWqluitbiLBUXL"."tbln3UqKdNPKoGpfMpM"`)
- `tblCzDAxK6RmvD5shyV` → Syria — Country File → `schema/table-tblCzDAxK6RmvD5shyV.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCzDAxK6RmvD5shyV"`)
- `tblmZLrc6upDzKr0cE6` → Taiwan — Country File → `schema/table-tblmZLrc6upDzKr0cE6.json` (SQL: `"bsefETWqluitbiLBUXL"."tblmZLrc6upDzKr0cE6"`)
- `tbl2NwrAmAPTSQEZ5lV` → Tajikistan — Country File → `schema/table-tbl2NwrAmAPTSQEZ5lV.json` (SQL: `"bsefETWqluitbiLBUXL"."tbl2NwrAmAPTSQEZ5lV"`)
- `tblzH1e8fY1YMBO4hDN` → Tanzania — Country File → `schema/table-tblzH1e8fY1YMBO4hDN.json` (SQL: `"bsefETWqluitbiLBUXL"."tblzH1e8fY1YMBO4hDN"`)
- `tblz1zzW408nnKglxRh` → Timor-Leste — Country File → `schema/table-tblz1zzW408nnKglxRh.json` (SQL: `"bsefETWqluitbiLBUXL"."tblz1zzW408nnKglxRh"`)
- `tblFdk86BgEztdKtkhf` → Togo — Country File → `schema/table-tblFdk86BgEztdKtkhf.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFdk86BgEztdKtkhf"`)
- `tbliNDOchSKzAKVtmv4` → Tokelau — Country File → `schema/table-tbliNDOchSKzAKVtmv4.json` (SQL: `"bsefETWqluitbiLBUXL"."tbliNDOchSKzAKVtmv4"`)
- `tblHDfl5eqaVnM8rhHP` → Tonga — Country File → `schema/table-tblHDfl5eqaVnM8rhHP.json` (SQL: `"bsefETWqluitbiLBUXL"."tblHDfl5eqaVnM8rhHP"`)
- `tblCLSrxABlvfFmEvJl` → Trinidad and Tobago — Country File → `schema/table-tblCLSrxABlvfFmEvJl.json` (SQL: `"bsefETWqluitbiLBUXL"."tblCLSrxABlvfFmEvJl"`)
- `tblFwsFmPsrfMrT9Gwe` → Tunisia — Country File → `schema/table-tblFwsFmPsrfMrT9Gwe.json` (SQL: `"bsefETWqluitbiLBUXL"."tblFwsFmPsrfMrT9Gwe"`)
- `tblMD41i9RNhNFuIi9o` → Doctrinal Country Index → `schema/table-tblMD41i9RNhNFuIi9o.json` (SQL: `"bsefETWqluitbiLBUXL"."tblMD41i9RNhNFuIi9o"`)

