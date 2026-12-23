namespace Dims.Application.Mapping;

/// <summary>Accessories are kept as one comma-separated text on an item and on an issue record.</summary>
public static class Accessories
{
    public static string Join(IEnumerable<string> names) =>
        string.Join(", ", names.SelectMany(n => (n ?? "").Split(',')).Select(n => n.Trim()).Where(n => n.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase));
}
