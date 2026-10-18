# Trident Cafe — Presentation Improvement Build

This build preserves the existing Node.js + Express + MySQL + Socket.IO stack and tab-isolated authentication.

## Changes in this build

1. **Chef history isolation:** Kitchen history now shows orders on which the signed-in Chef account recorded a `preparing` or `ready` status change. The live Kitchen ticket queue remains shared so Chefs can collaborate on active orders.
2. **Table status control:** Admin Tables now uses a three-option segmented slider: Available, Occupied, Unavailable. The backend rejects setting a table to Available or Unavailable while it has an active order. New orders are blocked for unavailable tables.
3. **Staff account status control:** Admin Staff now uses a segmented slider: Active, On Leave, Inactive. On Leave and Inactive accounts cannot sign in; account records and historical orders are retained.
4. **Payment method UI:** Staff can select Cash or UPI in a styled confirmation dialog instead of typing a method. Payment is only submitted after confirmation; UPI instructions remind staff to verify payment first. Duplicate payment protection remains on the server.
5. **Database migration:** Added `database/migrate-operational-statuses.sql` for existing databases.

## Upgrade an existing database

1. Back up the database first:
   ```bash
   mysqldump -u root -p trident_cafe > trident_cafe_backup.sql
   ```
2. Run the migration once:
   ```bash
   mysql -u root -p < database/migrate-operational-statuses.sql
   ```
3. Do not run `database/seed.js` against your existing database.
4. Install dependencies if needed and start the app:
   ```bash
   npm install
   npm start
   ```

## Important behavior notes

- Each Chef's history is based on kitchen status changes recorded by that account. This avoids incorrectly making the shared active ticket queue private.
- Table availability is enforced server-side as well as in the UI.
- Staff status `on_leave` is stored as an account state and is blocked by the existing active-status authentication checks.
- Cash/UPI selection records the chosen method but does not itself verify an external UPI transaction. Staff must verify UPI payment before confirming.

## Validation performed

All JavaScript files in `backend/` and `frontend/js/` passed `node --check`. A live database integration test has not been run in this environment; test the migration on a backup before using the build with real café data.


## Kitchen ownership and staff-ready notifications (UI/functionality review build)

This build adds exclusive Chef claiming for active kitchen tickets. All Chefs see new, unclaimed orders. The first Chef to select **Claim & Start** becomes the recorded owner; only that Chef can mark the ticket Ready. The server locks the order row during claiming and status transitions to prevent simultaneous claims. Once Ready, the Staff account that placed the order receives an in-app notification on any Staff page, with optional browser desktop alerts. Sales Reports include the assigned Chef name. Print styles hide the Staff History date filter and report filter controls.

### Existing database migration

Back up the database first, then run this migration **once** from PowerShell in the project folder:

```powershell
Get-Content .\database\migrate-kitchen-ownership.sql -Raw | mysql -u root -p trident_cafe
```

Do not run the seed script. This migration adds the Chef assignment columns and attributes existing in-progress/finished orders to the first Chef recorded as starting preparation, where that history is available.
