---
trigger: glob
globs: "app/[locale]/form/**, app/admin/**/forms/**, app/admin/**/lodge/**, components/public/form/**, components/admin/forms/**, components/admin/lodge/**, lib/form-engine-utils.ts, lib/status-inquiry.ts, lib/lodge.ts"
description: "Apply when modifying dynamic forms, two-tier date rules, applicant tokens, public status inquiry, CSV exports, or the /admin/lodge workspace."
---

# Dynamic Forms, Status Inquiry & Lodge Domain Rules

1. **Two-Tier Date Rules (`lib/form-engine-utils.ts`):**
   * **Type 1 (`dateAvailability`):** Controls selectable dates in `<DatePickerInput/>` (`min`, `max`, `excludedRanges`, `excludedWeekdays`).
   * **Type 2 (`dateValidation`):** Evaluates structured `AND`/`OR` cross-field clauses (e.g., `dep_date > arr_date`), shows live inline errors, and disables the form Submit button on failure.
   * Both tiers must execute identically on the client and inside `submitPublicForm`.
2. **Test-Mode Environment Isolation (`?test=true`):**
   * Inline token verification (`verifyApplicantToken`), identity recovery (`recoverApplicantToken`), form submission (`submitPublicForm`), and status inquiry (`inquireApplicantStatus`) must strictly filter `.eq('is_test', isTest)` so test mode only matches test records and never real records.
3. **Atomic `status_data` Initialization:** On `submissions` `INSERT`, initialize `status_data` via `buildInitialStatusData()` (`lib/status-inquiry.ts`), copying `initFromResponseKey` answers (e.g., requested dates) and `select` `defaultValue`s while keeping `submissions.response` immutable.
4. **CSV Export Date Standard (`components/admin/forms/submissions/submission-table-utils.ts`):**
   * Format `created_at` / `Submitted At` using `formatCsvDateTime()` as `yyyy-mm-dd hh:mm:ss` (24-hour, pinned to `events.timezone`).
   * Format all `status_data` date fields and schema `date` answers using `formatCsvDate()` as `yyyy-mm-dd`.
5. **Lodge Anchor Hydration (`lib/lodge.ts`):**
   * Partition real and test rows when resolving `GuestAnchorProfile` (`applicant_name IS NOT NULL AND is_archived = false`) so test submissions never pollute real guest profiles.
   * Flag duplicate active anchors (`hasDuplicateAnchors`) when `> 1` active anchor shares an `applicant_token` or canonical `(applicant_name, applicant_phone_suffix)`.
6. **Exact Per-Day Occupancy Math (`computeDailyOccupancy`):**
   * **Arrivals (`D`):** `actualCheckIn === D`
   * **Staying (`D`):** `actualCheckIn <= D && actualCheckOut > D` *(includes arrivals, excludes same-day departures)*
   * **Departures (`D`):** `actualCheckOut === D`
   * Primary headcounts sum `countedStatuses`; `pendingStatuses` render as muted `(+N)` indicators; archived/excluded rows are omitted.