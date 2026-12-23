using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;

namespace Dims.Tests;

public class ValidatorAndLookupConstantTests
{
    [Fact]
    public void Every_lookup_value_the_app_depends_on_is_seeded()
    {
        var seeded = LookupDefaults.All.Select(d => (d.Category, d.Code)).ToHashSet();

        foreach (var category in Enum.GetValues<LookupCategory>())
            foreach (var (c, code, _) in LookupDefaults.All.Where(d => d.Category == category))
                Assert.Contains((c, code), seeded);

        Assert.Contains((LookupCategory.ReturnMethod, "FedExShipManager"), seeded);
        Assert.Contains((LookupCategory.ReturnMethod, "Transferred"), seeded);
    }

    [Fact]
    public void Lookup_codes_are_unique_within_a_category()
    {
        var duplicates = LookupDefaults.All.GroupBy(d => (d.Category, d.Code)).Where(g => g.Count() > 1).Select(g => g.Key).ToList();

        Assert.Empty(duplicates);
    }

    [Fact]
    public void The_disaster_response_rules_name_the_missing_field()
    {
        var validator = new UpsertDisasterResponseValidator();

        Assert.True(validator.Validate(new UpsertDisasterResponseDto("466-22", "Tornado", DisasterResponseStatus.Open, null, null)).IsValid);
        Assert.Equal("Name is required.", validator.Validate(new UpsertDisasterResponseDto("466-22", " ", DisasterResponseStatus.Open, null, null)).Errors[0].ErrorMessage);
        Assert.StartsWith("DR Number must be", validator.Validate(new UpsertDisasterResponseDto("466", "Tornado", DisasterResponseStatus.Open, null, null)).Errors[0].ErrorMessage);
    }
}
