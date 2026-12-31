using Dims.Domain.Entities;

namespace Dims.Domain.Enums;

/// <summary>Which items may be packed in which cases.</summary>
public static class CaseFit
{
    /// <summary>The cardboard box: anything can be sent in one.</summary>
    public const string BoxTypeName = "CASE-BOX";

    /// <summary>
    /// An item type with a list of valid case types fits only those (legacy: ItemTypeValidCases); with no list it fits any case.
    /// Everything fits a box.
    /// </summary>
    public static bool Fits(string caseTypeName, int caseTypeId, IReadOnlyCollection<int> validCaseTypeIds) =>
        caseTypeName == BoxTypeName || validCaseTypeIds.Count == 0 || validCaseTypeIds.Contains(caseTypeId);

    /// <summary>
    /// Whether something of one size goes into a case of another, turned any way that keeps it square to the sides. Null when
    /// either has no size recorded. A suggestion only: it does not count what else is already in the case.
    /// </summary>
    public static bool? FitsSize(ISized item, ISized box)
    {
        if (item is not { LengthInches: { } l, WidthInches: { } w, HeightInches: { } h }) return null;
        if (box is not { LengthInches: { } bl, WidthInches: { } bw, HeightInches: { } bh }) return null;
        decimal[] thing = [l, w, h], room = [bl, bw, bh];
        Array.Sort(thing);
        Array.Sort(room);
        return thing[0] <= room[0] && thing[1] <= room[1] && thing[2] <= room[2];
    }

    /// <summary>A size as people read it, such as "20 x 16 x 8 in" (length, width, height); empty when it has none.</summary>
    public static string SizeText(ISized? sized) =>
        sized is { LengthInches: { } l, WidthInches: { } w, HeightInches: { } h } ? FormattableString.Invariant($"{l:0.##} x {w:0.##} x {h:0.##} in") : "";

    /// <summary>What is wrong with a size someone typed, or null. All three measurements, or none.</summary>
    public static string? SizeProblem(decimal? length, decimal? width, decimal? height)
    {
        decimal?[] size = [length, width, height];
        if (size.Any(v => v is null) && size.Any(v => v is not null)) return "Give all three measurements, or none.";
        return size.Any(v => v is <= 0 or > 500) ? "A measurement is more than 0 and at most 500 inches." : null;
    }
}
