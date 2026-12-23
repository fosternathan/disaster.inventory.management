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
        RuleFor(d => d).Must(d => d.StartDate is null || d.CloseDate is null || d.CloseDate >= d.StartDate)
            .WithMessage("The close date cannot be before the start date.");
    }
}
