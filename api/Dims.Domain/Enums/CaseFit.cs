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
}
