# Ticket 28: Simplistic Lodge Management Module (`/admin/lodge`) [COMPLETED]

## 1. Overview & Goals
Introduce a lightweight, isolated **Lodge Management Module** for Maggapaṭipadā Meditation Centre (道跡禪院) built directly on top of Daoji Platform's existing Dynamic Form, Application Code, and Stateless Status Inquiry engines—without creating a separate Property Management System (PMS) or duplicating guest stay tables.

### Operational Model
* **Spaces:** No room or bed assignment. Strictly **1 Male Space** and **1 Female Space** (with optional soft capacity warnings).
* **Single Public Intake Form:** One designated form handles both **First-time Guests** (Personal Info + Stay Info) and **Returning Guests** (Identity Verification via Application Code or Name + Mobile + Stay Info only), sharing one public URL, one QR code, and one `status_config`.
* **Immutable Submissions, Editable Operational Dates:** `submissions.response` remains an immutable record of what the guest originally requested. Operational stay fields (`approval` status, `actual_check_in`, `actual_check_out`) live in `submissions.status_data`, initialized automatically from the submitted dates and editable by staff with full audit logging.
* **Single Source of Truth for Guest Attributes:** Profile management CRUD is deferred to a future phase. Guest display name, mobile number, and sex are resolved at read time from each `applicant_token`'s single active anchor submission (`applicant_name IS NOT NULL AND is_archived = false`) and are **not** duplicated into `status_data`.
* **Strict Admin Isolation:** The designated lodge form is pinned via `forms.module_scope = 'lodge'`, hidden from `/admin/forms` and `components/admin/events/FormPickerModal.tsx`, and governed exclusively by a dedicated `lodge:*` RBAC namespace inside `/admin/lodge`.

---

## 2. Database Schema & Migrations

Applied as a Supabase migration and mirrored in `00_init_schema.sql` & `types.ts`.

### 2.1 `forms` Table Extensions
```sql
-- 1. Designate module scope ('general' vs 'lodge') and store lodge field mappings
ALTER TABLE forms
  ADD COLUMN IF NOT EXISTS module_scope TEXT NOT NULL DEFAULT 'general';

ALTER TABLE forms
  DROP CONSTRAINT IF EXISTS forms_module_scope_check;

ALTER TABLE forms
  ADD CONSTRAINT forms_module_scope_check
  CHECK (module_scope IN ('general', 'lodge'));

ALTER TABLE forms
  ADD COLUMN IF NOT EXISTS lodge_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Guarantee at most one designated lodge form at the database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_forms_single_lodge
  ON forms (module_scope)
  WHERE module_scope = 'lodge';
```

### 2.2 `submissions` Indexes for Fast Per-Guest & Multi-Stay Lookups
```sql
-- Accelerates both public multi-stay status inquiry (last N stays) and /admin/lodge queries
CREATE INDEX IF NOT EXISTS idx_submissions_form_token_created
  ON submissions (form_id, applicant_token, created_at DESC)
  WHERE is_archived = FALSE;

-- Accelerates anchor-row profile resolution per form
CREATE INDEX IF NOT EXISTS idx_submissions_form_anchors
  ON submissions (form_id, applicant_token)
  WHERE applicant_name IS NOT NULL AND is_archived = FALSE;
```

### 2.3 Umbrella Event & Bootstrap Convention
* Link the designated lodge form (`module_scope = 'lodge'`, `is_followup = false`) to one `unlisted` umbrella event with a short `code` (e.g., `STAY`) and `timezone = 'Asia/Hong_Kong'`.
* The linked event supplies both the `event_code` namespace and the authoritative `timezone` used for all date-rule evaluations (disregarding the user's browser or local timezone completely).
* Existing `trigger_set_applicant_seq` on `submissions` requires **no changes**: when a returning guest's submission reuses an existing `(event_code, applicant_token)`, the trigger automatically retains the guest's `applicant_seq_num`.
* **Do NOT attach `log_cdc_mutation()` to `submissions`** (see Section 5 for scoped `status_data` audit logging).

---

## 3. TypeScript Contracts

### 3.1 Two-Tier Date Rules (`lib/form-engine-utils.ts`)
Extend the `date` field definition inside `forms.schema` with two cleanly separated rule layers—both pinned strictly to the linked event's timezone:

```ts
// Type 1: Picker Availability (controls selectable dates in custom <DatePickerInput/>)
export type DateAvailabilityBound =
  | { kind: 'today'; offsetDays?: number } // e.g. today + 3 (pinned to event timezone)
  | { kind: 'fixed'; date: string };       // ISO YYYY-MM-DD

export interface DateExclusionRange {
  id: string;
  start: string; // ISO YYYY-MM-DD (inclusive)
  end: string;   // ISO YYYY-MM-DD (inclusive; equals start for single-day blackout)
}

export interface DateAvailabilityConfig {
  min?: DateAvailabilityBound;
  max?: DateAvailabilityBound;
  excludedRanges?: DateExclusionRange[]; // single blackout dates or closed date ranges
  excludedWeekdays?: number[];           // 0 = Sun .. 6 = Sat
}

// Type 2: Structured Parameter Validation (cross-field clauses; disables Submit on failure)
export type DateBoundRef =
  | { kind: 'today'; offsetDays?: number }
  | { kind: 'fixed'; date: string }
  | { kind: 'field'; dataKey: string; offsetDays?: number }; // e.g. arr_date + 8

export interface DatePredicate {
  op: '>' | '>=' | '<' | '<=';
  ref: DateBoundRef;
}

export interface DateRuleGroup {
  id: string;
  match: 'all' | 'any'; // 'all' = AND, 'any' = OR
  predicates: DatePredicate[];
  errorZh?: string;
  errorEn?: string;
}

// Attached to date field schema:
// dateAvailability?: DateAvailabilityConfig;
// dateValidation?: DateRuleGroup[];
```

### 3.2 Typed `forms.status_config` Extension (`lib/status-inquiry.ts`)
Backward-compatible with all existing forms (`type` defaults to `'select'`; `historyLimit` defaults to `1`):

```ts
export type StatusFieldType = 'select' | 'date' | 'text';

export interface StatusFieldConfig {
  id: string;
  key: string;                   // e.g. 'approval', 'actual_check_in', 'actual_check_out'
  type?: StatusFieldType;        // default: 'select'
  labelZh: string;
  labelEn: string;
  defaultValue?: string;
  initFromResponseKey?: string;  // e.g. 'arr_date' — copied atomically to status_data on INSERT
  options: StatusOptionConfig[]; // required when type === 'select'
}

export interface FormStatusConfig {
  enabled: boolean;
  historyLimit?: number;         // default: 1; set to 3 for lodge form
  introZh?: string;
  introEn?: string;
  fields: StatusFieldConfig[];
}
```

### 3.3 Designated Lodge Mapping (`forms.lodge_config`)
Cleanly separates **stay-level** `status_data` keys from **guest-level** anchor `response` keys:

```ts
export interface LodgeConfig {
  // Stay-level keys (read/written on each submission's status_data)
  statusKey: string;             // e.g. 'approval'
  checkInKey: string;            // e.g. 'actual_check_in'
  checkOutKey: string;           // e.g. 'actual_check_out'
  countedStatuses: string[];     // e.g. ['approved', 'checked_in'] — counted in primary headcount
  pendingStatuses: string[];     // e.g. ['pending'] — shown as muted (+N) indicator

  // Guest-level keys (read from the guest's single active anchor row's response)
  sexResponseKey: string;        // e.g. 'sex'
  maleOptionValue: string;       // e.g. 'male'
  femaleOptionValue: string;     // e.g. 'female'

  // Optional soft warning thresholds in Per Day view
  maleCapacity?: number;
  femaleCapacity?: number;
}
```

---

## 4. Core Engine Upgrades (Form, Identity & Status Inquiry)

### 4.1 Single-Form Returning Guest Token Reuse & Anchor Discipline
1. **Form Authoring Pattern:** Start the lodge form with a required radio question (*"Have you stayed before?"* — First-time / Returning).
   * *First-time* shows Personal Info (`is_identity_name`, `is_identity_phone`, `sex`, etc.) + Stay Info (`arr_date`, `dep_date`) and hides the inline `applicant_token` question.
   * *Returning* shows the required inline `applicant_token` question + Stay Info (`arr_date`, `dep_date`) + optional *"Any personal info updates?"* textarea, and hides Personal Info.
2. **Inline Token Recovery & Auto-Verification (`<TokenRecoveryModal/>` & `FormEngine.tsx`):**
   * Resolves challenge recovery (Full Name + Mobile Suffix-8) scoped to the form's `event_code` on non-followup forms (matching active anchor rows where `applicant_name IS NOT NULL AND is_archived = false AND is_test = <isTest>`).
   * Automatically re-verifies 8-digit inline tokens restored from `sessionStorage` (e.g., after `/zh` ↔ `/en` switches or reloads) and auto-verifies unverified 8-digit tokens on submit against matching `is_test` records.
3. **Server-Side Token Reuse in `submitPublicForm` (`app/[locale]/form/[slug]/actions.ts`):**
   * If a non-followup form contains a visible, non-empty `applicant_token` field:
     * Validate that the submitted token exists as an active, non-archived anchor row within the same `event_code` (and matching `is_test` mode). Reject with a localized validation error if invalid.
     * **Reuse** that verified `applicant_token` on the new `submissions` row instead of generating a new 8-digit code.
     * **Force `applicant_name = NULL` and `applicant_phone_suffix = NULL`** on that returning submission so each `applicant_token` keeps **exactly one** active identity anchor row (protecting `<ApplicantIdentityGate/>` from duplicate-match lockout).
   * If the inline `applicant_token` field is empty/hidden (first-time guest):
     * Mint a fresh `[EVENT_CODE]-DDDD-DDDD` token and populate `applicant_name` and `applicant_phone_suffix` from the designated anchor fields as normal.
4. **No Retroactive Anchor Backfill & Follow-Up Guard on Schema Save:**
   * `saveFormSchema` (`app/admin/(dashboard)/forms/builder/actions.ts`) no longer recalculates `applicant_name` / `applicant_phone_suffix` across existing submissions, keeping historical and returning-guest rows immutable, and rejects `is_followup = true` on `module_scope === 'lodge'` forms.
5. **Atomic `status_data` Initialization on `INSERT`:**
   * Before executing the `submissions` `INSERT`, `buildInitialStatusData` inspects `form.status_config.fields`:
     * For any field with `initFromResponseKey` set, copies the validated submitted value from `response[initFromResponseKey]` into `initialStatusData[field.key]` (e.g., `actual_check_in`, `actual_check_out`).
     * For any `'select'` field with `defaultValue` set (e.g., `approval: 'pending'`), initializes it into `initialStatusData[field.key]` if not already populated.
   * Stores `status_data: initialStatusData` directly in the `INSERT` so `status_data` is the single source of truth for operational dates from creation onward.

### 4.2 Two-Tier Timezone-Pinned Date Rules (`lib/form-engine-utils.ts`)
1. **Timezone-Pinned `"today"` Helper (`getTodayIsoInTimeZone`):**
   * Computes `todayIso` (`YYYY-MM-DD`) strictly using `Intl.DateTimeFormat('en-CA', { timeZone: event.timezone || 'Asia/Hong_Kong' })`. Completely disregards the user's browser timezone and server UTC clock. All date offsets use UTC-midnight calendar math to avoid DST drift.
2. **Type 1 — Picker Availability (`dateAvailability` & Custom `<DatePickerInput/>`):**
   * `isDateAvailable(isoDate, availability, todayIso)` checks `min` (`today ± N` or fixed date), `max` (`today ± N` or fixed date), `excludedRanges` (single dates or closed date ranges), and `excludedWeekdays` (0–6).
   * Rendered via a lightweight, zero-dependency bilingual (`zh`/`en`) calendar popover (`components/public/form/DatePickerInput.tsx`) that highlights `todayIso` and visibly greys out / blocks selection of unavailable dates. Blocking direct selection of excluded dates suffices (no spanning-stay check required).
   * Re-validated identically server-side in `submitPublicForm` so raw POSTs cannot bypass picker blocks.
3. **Type 2 — Structured Parameter Validation (`dateValidation` — Option B):**
   * `evaluateDateValidation(value, rules, allValues, todayIso)` evaluates `AND`-ed rule groups, each with `Match ALL (AND)` or `Match ANY (OR)` dropdown clauses comparing the field's value (`>`, `>=`, `<`, `<=`) against `Today ± N days`, `Fixed Date`, or `Another Date Field (dataKey) ± N days` (e.g., `dep_date > arr_date` AND `dep_date < arr_date + 8`).
   * Runs live as the guest changes this field or any referenced date field, displays the bilingual custom error message (`errorZh` / `errorEn`) directly under the field, and **disables the form's Submit button** while any visible date field has a validation failure.
   * Skips `kind: 'field'` predicates gracefully while the referenced field is blank (requiredness is enforced separately).
   * Runs identically server-side in `submitPublicForm`.
4. **Form Builder UI (`DateRulesInspector.tsx`):**
   * Two clearly separated panels inside the Date field inspector:
     * **1. Selectable Dates (Picker Availability):** Min bound, Max bound, Excluded Date / Range list, and Excluded Weekdays toggles.
     * **2. Parameter Validation Rules:** Structured dropdown clause groups (`AND`/`OR`) with bilingual custom error messages.

### 4.3 Multi-Stay Public Status Inquiry (`/[locale]/form/[slug]/status`)
1. **Two-Step Zero-PII Lookup in `inquireApplicantStatus`:**
   * **Step 1 (Identity Resolution):**
     * *By Application Code:* Validate `[EVENT_CODE]-DDDD-DDDD` exists as a non-archived, non-test submission for `form_id`.
     * *By Name + Mobile Suffix-8:* Match strictly against anchor rows (`applicant_name = canonicalName AND applicant_phone_suffix = suffix8 AND is_archived = false AND is_test = false`), requiring **exactly one** matching `applicant_token`.
   * **Step 2 (Multi-Stay Fetch):**
     * Reads `limit = Math.max(1, form.status_config.historyLimit ?? 1)`.
     * Queries `SELECT applicant_token, created_at, status_data FROM submissions WHERE form_id = $1 AND applicant_token = $2 AND is_archived = false AND is_test = false ORDER BY created_at DESC LIMIT $limit`.
     * **Zero-PII Guarantee:** `submissions.response` is **never** queried or returned.
2. **Public UI (`StatusInquiryClient.tsx`):**
   * When `records.length <= 1` (standard retreat forms), preserves the existing single-card layout.
   * When `records.length > 1` (lodge form, up to 3 stays):
     * Renders stacked stay cards ordered newest-first, with the latest stay visually emphasized and earlier stays in a clean compact layout showing submission date (`created_at`, formatted in `events.timezone` as date only), confirmed stay dates (`type: 'date'` status fields), status badge (`type: 'select'`), and bilingual Markdown instructions (supporting `{{TOKEN}}` interpolation).

### 4.4 Supporting Hardening & Modular Refactors
* **Standalone Audio Mini-Player Suppression:** `GlobalAudioBar.tsx` (wrapped in `<Suspense>` with `data-global-audio-bar="true"`), `StandaloneNotifier.tsx`, and `PublicShell.tsx` hide both the persistent audio bar and its bottom clearance padding on standalone pages (`isStandalone` or `?standalone=true`).
* **Modular Admin Form Builder & Submissions Clients:** Refactored `BuilderClient.tsx` into `FormSettingsInspector`, `SuccessConfigInspector`, `FieldInspector`, and `FormBuilderCanvas` (supporting `embeddedFormId` and `hideFollowUpToggle`), and refactored `SubmissionsClient.tsx` into `components/admin/forms/submissions/` (`submission-table-utils.ts`, `SubmissionStatusCell.tsx`, `SubmissionToolbarExtras.tsx`, `SubmissionsTable.tsx`).
* **Uniform ISO CSV Dates:** Added `formatCsvDateTime()` (`yyyy-mm-dd hh:mm:ss`, 24-hour) for `created_at` / `Submitted At` and `formatCsvDate()` (`yyyy-mm-dd`) for `status_data` date fields and schema `date` answers in `submission-table-utils.ts` (pinned to `events.timezone`) across both General Forms and Lodge CSV exports.

---

## 5. Scoped Audit Logging for `submissions.status_data`

Because `submissions.response` contains sensitive applicant PII and public inserts occur anonymously, do **not** attach the generic `log_cdc_mutation()` trigger to `submissions`.

Instead, use the server-only helper `logSubmissionStatusAudit` (`lib/audit.ts`):
* Invoked inside `updateSubmissionStatusField`, `bulkUpdateSubmissionStatusField`, `toggleSubmissionArchivedStatus`, and `/admin/lodge` stay mutation actions **only when `status_data` or `is_archived` actually changes**.
* Computes a minimal key-level delta for `old_values` and `new_values`:
  ```ts
  // Example audit_logs payload (ZERO submissions.response PII)
  {
    table_name: 'submissions',
    record_id: submission.id,
    record_label: submission.applicant_token,
    operation: isArchiveOnly ? 'ARCHIVE' : 'UPDATE',
    old_values: { form_id, applicant_token, ...changedOldFields },
    new_values: { form_id, applicant_token, ...changedNewFields },
    actor_id: staffUser.id,
    actor_name: teamMember.display_name,
    actor_email: teamMember.email,
  }
  ```
* Surfaces automatically in the existing Admin Audit Logs Explorer with visual diffing, and powers a per-stay **Change History** timeline inside the Lodge submission detail drawer (`WHERE table_name = 'submissions' AND record_id = $submissionId ORDER BY created_at DESC`).

---

## 6. RBAC & Strict Module Isolation (`lib/permissions.ts`)

### 6.1 Dedicated Lodge Roles & Permissions
Two dedicated roles isolate Lodge operations from general event/form staff:

| Role | Granted Permissions | Assignable By |
| :--- | :--- | :--- |
| `lodge_admin` | `lodge:read`, `lodge:process`, `lodge:archive`, `lodge:manage`, `assets:view`, `assets:upload` | `super_admin`, `team_manager` |
| `lodge_viewer` | `lodge:read` (strictly read-only) | `super_admin`, `team_manager` |

*(Note: `team_manager` can assign/revoke `lodge_admin` and `lodge_viewer` via `ROLE_ASSIGNMENT_AUTHORITY`, enforced both in `TeamClient.tsx` and server-side in `app/admin/(dashboard)/team/actions.ts`, without gaining any `lodge:*` data access itself. `super_admin` inherits all permissions automatically.)*

| Permission | Scope & Capabilities |
| :--- | :--- |
| `lodge:read` | Reveals **Lodge** in `<AdminSidebar/>`; read access to `Latest`, `Per Day`, `Per Guest`, stay detail drawer, and per-stay audit timeline. |
| `lodge:process` | Update `submissions.status_data` (approval status, `actual_check_in`, `actual_check_out`), toggle `is_processed`, and export CSV. |
| `lodge:archive` | Toggle `submissions.is_archived` (`<Trash2/>`) to de-index duplicate or invalid stay/anchor submissions. |
| `lodge:manage` | Edit the designated lodge form schema (`draft`/`open`/`closed`), `status_config`, `lodge_config` mappings & capacities, and access `<ShareQrModal/>`. |

### 6.2 Enforcement & Isolation Checklist
1. **Shared Action Guard (`lib/auth-guards.ts`):** `assertFormPermission(formId, generalPerm, lodgePerm)` loads `forms.module_scope` first and checks `lodgePerm` when `module_scope === 'lodge'` (strictly rejecting `forms:*` / `submissions:*`), and `generalPerm` when `module_scope === 'general'`.
2. **`/admin/forms` List:** Filters `.eq('module_scope', 'general')`.
3. **`/admin/forms/builder` & `/admin/forms/[form_id]/submissions` Route Guards:** If the target form has `module_scope === 'lodge'`, redirects users with `lodge:read` to `/admin/lodge` and returns `notFound()` to users without `lodge:read`.
4. **`components/admin/events/FormPickerModal.tsx`:** Uses `getForms()` (filtered to `module_scope = 'general'`) so event editors cannot attach the lodge form to other events.
5. **Silent Denial UI:** Unauthorized tabs/buttons (`Settings & Form`, status editors, archive bin) are cleanly omitted/disabled in the DOM per Architectural Quirk #11.

---

## 7. Admin Workspace UI (`/admin/lodge`)

Built with Daoji's Indigo admin design system primitives (`<AdminPageHeader/>`, `<AdminTableToolbar/>`, `<AdminTableCard/>`, `<AdminColumnHeaderFilter/>`, `useAdminTableFilters`, `<SubmissionStatusCell/>`, `<ShareQrModal/>`, `<StatusConfigModal/>`).

### 7.1 Shared Guest Profile Hydration (`lib/lodge.ts`)
* Partitioned strictly by environment (`real` vs `test`) so test records never pollute real guests.
* Extracts a `Map<applicant_token, GuestAnchorProfile>` from active anchor rows (`applicant_name IS NOT NULL AND is_archived = false`):
  * `displayName`: raw answer from the form's `is_identity_name` field
  * `mobile`: raw answer from the form's `is_identity_phone` field
  * `sex`: `'male' | 'female' | 'unknown'` mapped via `lodge_config.sexResponseKey` / `maleOptionValue` / `femaleOptionValue`
  * `anchorSubmissionId`: UUID of the anchor row
  * `hasDuplicateAnchors`: boolean flag if `> 1` active anchor rows share the same canonical `(applicant_name, applicant_phone_suffix)` or `applicant_token`
* Projects `GuestAnchorProfile` onto every stay row in memory (zero extra DB round-trips).

### 7.2 Navigation & Top-Level Tabs
**Lodge** (`<BedDouble/>`) appears in `<AdminSidebar/>` when `lodge:read` is granted. Inside `/admin/lodge`:

1. **Tab 1: Latest Submissions (`LodgeLatestTab.tsx`)**
   * Chronological feed (`created_at DESC`) with toggles for Archived (`<Trash2/>`) and Test (`<Beaker/>`) submissions.
   * Uses `<AdminTableToolbar/>` (search by name, token, phone, date) + `<AdminColumnHeaderFilter/>` (Status, Sex, Guest Type).
   * Inline `<SubmissionStatusCell/>` (editable with `lodge:process`), requested-vs-actual date diff indicators, and warning-only confirmation when archiving an active anchor row with active returning stays.
   * **Stay Detail Slide-Over Drawer (`LodgeStayDrawer.tsx`):**
     * Editable operational fields from `status_config` (`approval` select, `actual_check_in` / `actual_check_out` date inputs with muted strikethrough original requested date whenever modified).
     * Collapsible Guest Anchor Info card + this stay's immutable submitted `response` answers.
     * Per-stay **Change History** timeline read from `audit_logs`.

2. **Tab 2: Per Day (`LodgePerDayTab.tsx`)**
   * **Interval Math (Exact):**
     * **Arrivals (`D`):** `actual_check_in === D`
     * **Staying (`D`):** `actual_check_in <= D && actual_check_out > D` *(includes arrivals, excludes departures)*
     * **Departures (`D`):** `actual_check_out === D`
     * Primary counts include statuses in `lodge_config.countedStatuses`; statuses in `lodge_config.pendingStatuses` display as muted `(+N)` demand indicators; canceled/rejected/archived rows are excluded.
   * **Two-Pane Split Layout:** Scrollable daily agenda (`14d` / `30d` / `60d`, `"Jump to Today"` pinned to `events.timezone`, Male/Female overnight pills with optional soft capacity highlights, and 3 clickable movement pills) paired with the Selected Day Inspector grouped into **Male Space**, **Female Space**, and **Unassigned** (if any).

3. **Tab 3: Per Guest (`LodgePerGuestTab.tsx`)**
   * Grouped by `applicant_token` (1 row per unique guest), searchable by Name, Phone, or Application Code, with duplicate-anchor warning badges and expandable read-only anchor profile + chronological stay history.

4. **Tab 4: Settings & Form (`LodgeSettingsTab.tsx`)** *(visible only with `lodge:manage`)*
   * Form lifecycle control (`draft` / `open` / `closed`), `<StatusConfigModal/>`, `/zh` ↔ `/en` public links & `<ShareQrModal/>` PNG downloads for both the application form and status inquiry portal, `lodge_config` mapper & optional Male/Female soft capacities, embedded `<BuilderClient/>` (with `hideFollowUpToggle` and schema lock when `open`/`closed`), and one-time bootstrap flow (designate existing form or create new Lodge form).

---

## 8. Implementation Phases

### Phase 1: Schema, RBAC & Audit Foundation *(Completed)*
* [x] Update `00_init_schema.sql` with `forms.module_scope`, `forms.lodge_config`, `idx_forms_single_lodge`, and `submissions` composite indexes; apply migration & regenerate `types.ts`.
* [x] Add `lodge_admin` and `lodge_viewer` roles + `lodge:read`, `lodge:process`, `lodge:archive`, `lodge:manage` permissions in `lib/permissions.ts`, Team Role UI (`TeamClient.tsx`), and server-side `canAssignRole` guards (`team/actions.ts`).
* [x] Implement `assertFormPermission` isolation guard (`lib/auth-guards.ts`), exclude `module_scope = 'lodge'` from `/admin/forms`, `/admin/forms/builder`, `/admin/forms/[form_id]/submissions`, and `FormPickerModal.tsx`, and remove retroactive anchor backfill from `saveFormSchema`.
* [x] Implement `logSubmissionStatusAudit` in `lib/audit.ts` and wire it into `status_data` and `is_archived` mutations; add `Lodge` entry to `<AdminSidebar/>` (`layout.tsx`).

### Phase 2: Form Engine, Two-Tier Date Rules & Multi-Stay Status Inquiry *(Completed)*
* [x] Upgrade `lib/status-inquiry.ts` (`StatusFieldType`, `initFromResponseKey`, `historyLimit`, `buildInitialStatusData`), `submitPublicForm` (returning-guest inline token reuse keeping anchor columns `NULL` + atomic `status_data` init), and `inquireApplicantStatus` (multi-stay Zero-PII lookup).
* [x] Implement Two-Tier Date Rules in `lib/form-engine-utils.ts`: Type 1 `dateAvailability` (`isDateAvailable`, `getTodayIsoInTimeZone`) and Type 2 `dateValidation` (`evaluateDateValidation` — Option B structured clauses).
* [x] Build custom zero-dependency bilingual `<DatePickerInput/>` (`components/public/form/DatePickerInput.tsx`) blocking unavailable/excluded dates, wire Type 2 live validation & disabled Submit button in `<FormFieldCard/>` and `FormEngine.tsx` (with inline token auto-verification), and enforce both Type 1 and Type 2 server-side in `submitPublicForm`.
* [x] Build split Two-Tier `DateRulesInspector.tsx` (Picker Availability panel + Parameter Validation Rules panel) inside refactored Form Builder (`BuilderClient.tsx`, `FieldInspector.tsx`, `FormSettingsInspector.tsx`, `SuccessConfigInspector.tsx`, `FormBuilderCanvas.tsx`, `QuestionCanvasItem.tsx`).
* [x] Upgrade `<StatusConfigModal/>` UI (`type`, `initFromResponseKey`, `historyLimit`), `StatusInquiryClient.tsx` (multi-stay stacked card view), `messages/en.json` & `messages/zh.json`, and refactored `SubmissionsClient.tsx` (`components/admin/forms/submissions/` with `SubmissionStatusCell` & uniform ISO CSV dates: `formatCsvDateTime` `yyyy-mm-dd hh:mm:ss` for `created_at` / `Submitted At` in `events.timezone` and `formatCsvDate` `yyyy-mm-dd` for date-only columns).
* [x] Verify `<TokenRecoveryModal/>` self-form challenge recovery, standalone mini-player suppression, and two-tier date rules end-to-end.

### Phase 3: `/admin/lodge` Workspace *(Completed)*
* [x] Build `lib/lodge.ts` (anchor profile hydration, duplicate anchor detection, guest directory aggregation, and daily `Arrivals` / `Staying` / `Departures` occupancy aggregator) + Server Actions in `app/admin/(dashboard)/lodge/actions.ts`.
* [x] Build `/admin/lodge` shell (`page.tsx`, `LodgeWorkspaceClient.tsx`) and **Latest Submissions** tab (`LodgeLatestTab.tsx`) + **Stay Detail Drawer** (`LodgeStayDrawer.tsx`: editable `status_data` dates with requested-date diff cue, warning-only anchor archive confirmation, and per-stay audit timeline).
* [x] Build **Per Day** Master–Detail Occupancy Calendar tab (`LodgePerDayTab.tsx`: 3 clickable movement/stay counts, Male/Female groups, soft capacity indicators, live inline status updates).
* [x] Build **Per Guest** directory & stay timeline tab (`LodgePerGuestTab.tsx`).
* [x] Build **Settings & Form** tab (`LodgeSettingsTab.tsx`, gated by `lodge:manage`) embedding Form Builder (hardened `forms/builder/actions.ts`), `<StatusConfigModal/>`, `lodge_config` mapper, `<ShareQrModal/>` (`/zh` & `/en`), and one-time bootstrap flow (bind existing or create new).

---

## 9. Acceptance Criteria & Verification Checklist
1. **First-time Guest Flow:** Guest selects *First-time*, fills Personal Info + Stay Info, passes date rules (both client & server in event timezone), receives `STAY-DDDD-DDDD`, and `submissions.status_data` is initialized with `actual_check_in`, `actual_check_out`, and default `approval` status.
2. **Returning Guest Flow:** Guest selects *Returning*, enters `STAY-DDDD-DDDD` or recovers it via Full Name + Mobile Suffix-8, fills Stay Info only, and submits. The new submission reuses `applicant_token` and `applicant_seq_num`, leaves `applicant_name` / `applicant_phone_suffix` as `NULL`, and initializes `status_data`.
3. **Two-Tier Date Rule Parity:**
   * *Type 1 (Availability):* Dates outside `today + 3d` .. `max` or inside excluded blackout dates/ranges/weekdays are visibly disabled in `<DatePickerInput/>` (evaluated strictly in `events.timezone`) and rejected on direct Server Action POSTs.
   * *Type 2 (Validation):* Selecting `dep_date <= arr_date` or `dep_date >= arr_date + 8d` immediately displays the bilingual inline error, disables the Submit button until resolved, and is rejected on direct Server Action POSTs.
4. **Operational Date Override & Audit Trail:** Staff edits `actual_check_in` / `actual_check_out` and `approval` in `/admin/lodge`. `submissions.response` remains untouched; the drawer displays the original requested date with strikethrough; `audit_logs` records only the changed `status_data` diff (zero PII) with the staff actor's identity.
5. **Per-Day Math Accuracy:** For an approved stay `Dec 10` -> `Dec 13`, the guest appears in **Arrivals** on Dec 10, **Staying** on Dec 10/11/12, and **Departures** on Dec 13 (excluded from Staying on Dec 13). Pending stays appear only in `(+N)` indicators; canceled/archived stays are excluded.
6. **Public Status Inquiry (Last 3 Stays, Zero-PII):** Visiting `/[locale]/form/[lodge-slug]/status` and authenticating by Application Code or Name + Mobile renders up to the last 3 stays with confirmed dates and status instructions, without querying or transmitting `submissions.response` or `sex`.
7. **Strict RBAC & Isolation:**
   * A staff member with `forms:*` and `submissions:*` (or `team_manager` without a lodge role) cannot see **Lodge** in the sidebar, cannot see the lodge form in `/admin/forms` or `FormPickerModal.tsx`, and receives redirect / `notFound()` on direct `/admin/forms/[lodge_id]` navigation.
   * A `lodge_viewer` can inspect `Latest`, `Per Day`, `Per Guest`, and audit timelines in read-only mode, cannot mutate statuses/dates/archive flags, and cannot see the **Settings & Form** tab.
   * A `lodge_admin` can manage stays, settings, and form schema; archiving an active anchor row shows a warning confirmation and allows proceeding anyway.

---

## 10. Documentation Sync & Deferred Follow-Ups
* `28-lodge-management-module.md` moved to **Completed** in `map.md`.
* `CONTEXT.md` updated with `/admin/lodge` workspace routes, `lib/lodge.ts`, refactored `BuilderClient` / `SubmissionsClient` primitives, standalone audio bar suppression, and uniform ISO CSV dates (`formatCsvDateTime` `yyyy-mm-dd hh:mm:ss` for `created_at` / `Submitted At` in `events.timezone`; `formatCsvDate` `yyyy-mm-dd` for date-only columns).
* Deferred minor UI follow-ups tracked in `map.md` Backlog: label standardization across `/admin/lodge` (uniform English keys vs. single-language human labels) and a guarded **Decouple Designated Form** button in `LodgeSettingsTab.tsx`.