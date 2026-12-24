using Dims.Application.Dtos;
using FluentValidation;

namespace Dims.Application.Validation;

public class CreateVendorReturnValidator : AbstractValidator<CreateVendorReturnDto>
{
    public CreateVendorReturnValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(r => r.VendorId).GreaterThan(0).WithMessage("Choose the vendor.");
        RuleFor(r => r.MethodCode).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Choose how it is being returned.");
        RuleFor(r => r.Lines).Must(l => l is { Count: > 0 }).WithMessage("Choose at least one item to return.");
        RuleFor(r => r.Lines).Must(l => l.Count <= 500).WithMessage("Return at most 500 items at a time.");
        RuleFor(r => r.Lines).Must(l => l.All(x => (x.TrackingNumber?.Trim().Length ?? 0) <= 60)).WithMessage("A tracking number can be at most 60 characters.");
        RuleFor(r => r.Reason).MaximumLength(500).WithMessage("The reason can be at most 500 characters.");
    }
}
