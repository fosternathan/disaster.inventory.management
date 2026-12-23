using Dims.Api.Services;
using Dims.Application.Mapping;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Http;

namespace Dims.Tests;

public class AuditingTests
{
    [Fact]
    public async Task Saving_stamps_created_and_modified_by_the_current_user()
    {
        await using var db = TestDbContextFactory.Create();

        var dr = Seed.DisasterResponse(db);

        Assert.Equal("unit-test", dr.CreatedBy);
        Assert.Equal("unit-test", dr.ModifiedBy);
        Assert.NotEqual(default, dr.CreatedAtUtc);
    }

    [Fact]
    public async Task Adds_and_field_changes_are_written_to_the_audit_log()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, name: "Old Name");

        dr.Name = "New Name";
        await db.SaveChangesAsync();

        var entries = db.AuditLog.Where(a => a.EntityName == nameof(DisasterResponse) && a.EntityId == dr.Id && a.FieldName == nameof(DisasterResponse.Name)).ToList();
        Assert.Contains(entries, e => e.ChangeType == "Added" && e.NewValue == "Old Name");
        Assert.Contains(entries, e => e.ChangeType == "Modified" && e.OldValue == "Old Name" && e.NewValue == "New Name" && e.ChangedBy == "unit-test");
        Assert.DoesNotContain(db.AuditLog, e => e.FieldName == nameof(DisasterResponse.ModifiedBy));
    }

    [Fact]
    public async Task Deletes_are_audited_with_old_values()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, name: "Gone");

        db.DisasterResponses.Remove(dr);
        await db.SaveChangesAsync();

        Assert.Contains(db.AuditLog, e => e.ChangeType == "Deleted" && e.FieldName == nameof(DisasterResponse.Name) && e.OldValue == "Gone");
    }
}
