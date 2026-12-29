namespace Dims.Application.Documents;

/// <summary>
/// Code 128 (set B), the same barcode the web app prints on labels (web/src/components/code128.ts) and its scanner reads.
/// Each symbol is the widths of its bars and spaces in modules, starting with a bar; the index is the symbol's value.
/// </summary>
public static class Code128
{
    public static readonly IReadOnlyList<string> Patterns =
    [
        "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
        "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
        "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
        "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
        "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
        "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
        "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
        "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
        "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
        "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
        "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
    ];

    private const int StartB = 104, Stop = 106;

    /// <summary>Blank space, in modules, a scanner needs on each side.</summary>
    public const int QuietZone = 10;

    /// <summary>The black bars as start and width in modules, quiet zones included; null when the text has a character set B cannot hold.</summary>
    public static (List<(int Start, int Width)> Bars, int Width)? Encode(string text)
    {
        if (text.Length == 0 || text.Any(c => c is < ' ' or > '~')) return null;
        var values = text.Select(c => c - 32).ToList();
        var check = values.Select((value, i) => value * (i + 1)).Sum() + StartB;
        var bars = new List<(int, int)>();
        var at = QuietZone;
        foreach (var symbol in (int[])[StartB, .. values, check % 103, Stop])
        {
            for (var i = 0; i < Patterns[symbol].Length; i++)
            {
                var width = Patterns[symbol][i] - '0';
                if (i % 2 == 0) bars.Add((at, width));
                at += width;
            }
        }
        return (bars, at + QuietZone);
    }
}
