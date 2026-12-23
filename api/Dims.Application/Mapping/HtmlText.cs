using System.Net;
using System.Text.RegularExpressions;

namespace Dims.Application.Mapping;

/// <summary>
/// Turns HTML into plain text. Used for text that has to leave the app as plain text (a signing document) and for reading
/// inbound email, which comes from outside and is untrusted: every pattern has a timeout and the input is capped, so a
/// hostile message cannot tie up the importer.
/// </summary>
public static class HtmlText
{
    /// <summary>Input longer than this is cut off before it is processed.</summary>
    public const int MaxLength = 500_000;

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(2);
    private const RegexOptions Options = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

    private static readonly Regex Markup = new(@"<\/?[a-z][^>]*>", Options, Timeout);
    private static readonly Regex StyleOrScript = new(@"<(style|script)\b[^>]*>.*?</\1>", Options | RegexOptions.Singleline, Timeout);
    private static readonly Regex LineBreaks = new(@"<br\s*/?>|</(p|div|tr|li|h\d)>", Options, Timeout);
    private static readonly Regex CellEnds = new(@"</(td|th)>", Options, Timeout);
    private static readonly Regex AnyTag = new("<[^>]+>", RegexOptions.CultureInvariant, Timeout);

    /// <summary>True when the text contains markup (otherwise it is plain text and should be left alone).</summary>
    public static bool LooksLikeHtml(string? value) => !string.IsNullOrEmpty(value) && Markup.IsMatch(Cap(value));

    /// <summary>
    /// Block ends become line breaks, table cells are separated by a tab, other tags are dropped and entities decoded.
    /// Throws <see cref="RegexMatchTimeoutException"/> if the input is pathological.
    /// </summary>
    public static string ToPlainText(string html)
    {
        var s = StyleOrScript.Replace(Cap(html), string.Empty);
        s = LineBreaks.Replace(s, "\n");
        s = CellEnds.Replace(s, "\t");
        s = AnyTag.Replace(s, string.Empty);
        return Normalize(WebUtility.HtmlDecode(s));
    }

    /// <summary>Plain text for a field that may hold rich-text HTML or legacy plain text; null stays empty.</summary>
    public static string FromRichText(string? value) =>
        LooksLikeHtml(value) ? ToPlainText(value!).Trim() : value?.Trim() ?? string.Empty;

    /// <summary>Line endings become \n and non-breaking spaces become plain spaces.</summary>
    public static string Normalize(string s) => s.Replace("\r\n", "\n").Replace('\r', '\n').Replace(' ', ' ');

    private static string Cap(string value) => value.Length <= MaxLength ? value : value[..MaxLength];
}
