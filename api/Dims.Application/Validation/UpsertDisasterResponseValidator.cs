using FluentValidation;
using Dims.Application.Dtos;

namespace Dims.Application.Validation;

public class UpsertDisasterResponseValidator : AbstractValidator<UpsertDisasterResponseDto>
{
    public UpsertDisasterResponseValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;

        // Legacy: `DR Information`.`DR Number`, written as a number and a two-digit fiscal year (466-22).
        RuleFor(d => d.DrNumber).Must(n => System.Text.RegularExpressions.Regex.IsMatch((n ?? string.Empty).Trim(), @"^\d{1,4}-\d{2}$"))
            .WithMessage("DR Number must be a number and two-digit fiscal year, for example 466-22.");
        RuleFor(d => d.Name).Must(name => !string.IsNullOrWhiteSpace(name)).WithMessage("Name is required.");
        RuleFor(d => d.Name).MaximumLength(255).WithMessage("Name can be at most 255 characters.");
        RuleFor(d => d.Email).Must(e => string.IsNullOrWhiteSpace(e) || System.Text.RegularExpressions.Regex.IsMatch(e.Trim(), @"^[^\s@]+@[^\s@]+\.[^\s@]+$"))
            .WithMessage("Enter a valid email address for the Disaster Response.");
        RuleFor(d => d.Email).MaximumLength(256).WithMessage("The email address can be at most 256 characters.");
        RuleFor(d => d.SitRepEmails).Must(list => SitRepAddresses(list).All(e => System.Text.RegularExpressions.Regex.IsMatch(e, @"^[^\s@]+@[^\s@]+\.[^\s@]+$")) && SitRepAddresses(list).Count <= 20)
            .WithMessage("Enter up to 20 SitRep email addresses, separated by commas.");
        RuleFor(d => d.SitRepEmails).MaximumLength(1000).WithMessage("The SitRep addresses can be at most 1000 characters.");
        RuleFor(d => d.RestockStopDays).InclusiveBetween(0, 365).WithMessage("Restock warnings stop between 0 and 365 days before the close date.");
        RuleFor(d => d).Must(d => d.StartDate is null || d.CloseDate is null || d.CloseDate >= d.StartDate)
            .WithMessage("The close date cannot be before the start date.");
    }

    /// <summary>The separate addresses in a comma or semicolon separated list.</summary>
    public static List<string> SitRepAddresses(string? list) =>
        (list ?? string.Empty).Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
}
