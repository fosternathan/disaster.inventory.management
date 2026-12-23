---
name: ef-migration-standard
description: Use when changing entities, DbContext configuration or lookup/seed data in the DIMS API and a database migration is needed.
---

# EF Core migration standard

1. Change the entity in `Dims.Domain/Entities` and its mapping in `Dims.Infrastructure/Persistence/Configurations`.
2. **Stop `Dims.Api` first if it is running** (kill it by PID); it locks the build output. Build/migrate with `--configuration Release`.
3. Create the migration from the repo root:
   ```powershell
   dotnet ef migrations add <PascalCaseDescription> --project api/Dims.Infrastructure --startup-project api/Dims.Api --configuration Release
   ```
   Name it for the change (`AddShipmentCases`), never `Update1`.
4. **Read the generated `Up`/`Down`** and the snapshot diff. Hand-fix: data-preserving renames (not drop/add), defaults for new NOT NULL columns, backfill SQL for existing rows, indexes for new foreign keys and unique business keys.
5. Seed data goes in the idempotent seeders (`LookupSeeder`, `RoleSeeder`, `AppSettingsSeeder`), which never overwrite existing rows — not in migrations.
6. Add a test: the in-memory provider cannot prove constraints, so test seeders and mapping with `TestDbContextFactory`, and note any SQL-only behaviour (unique index, cascade) in the summary.
7. Update `docs/architecture.md` (data model) and the relevant feature page.
8. Never edit or delete a migration that has been pushed; add a new one.
