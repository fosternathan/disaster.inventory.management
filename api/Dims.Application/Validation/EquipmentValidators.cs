using FluentValidation;
using Dims.Application.Dtos;
using Dims.Domain.Enums;

namespace Dims.Application.Validation;

public class UpsertLocationValidator : AbstractValidator<UpsertLocationDto>
{
    public UpsertLocationValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(l => l.Code).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Code is required.");
        RuleFor(l => l.Code).MaximumLength(8).WithMessage("Code can be at most 8 characters.");
        RuleFor(l => l.Name).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Name is required.");
        RuleFor(l => l.Name).MaximumLength(200).WithMessage("Name can be at most 200 characters.");
        RuleFor(l => l.ContactEmail).Must(e => string.IsNullOrWhiteSpace(e) || (e.Trim().Length <= 320 && System.Net.Mail.MailAddress.TryCreate(e.Trim(), out _)))
            .WithMessage("Enter a valid contact email address.");
        RuleFor(l => l).Must(l => l.DateOpened is null || l.DateClosed is null || l.DateClosed >= l.DateOpened)
            .WithMessage("The closed date cannot be before the opened date.");
    }
}

public class UpsertVendorValidator : AbstractValidator<UpsertVendorDto>
{
    public UpsertVendorValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(v => v.Code).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Code is required.");
        RuleFor(v => v.Code).MaximumLength(20).WithMessage("Code can be at most 20 characters.");
        RuleFor(v => v.CompanyName).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Company name is required.");
        RuleFor(v => v.CompanyName).MaximumLength(200).WithMessage("Company name can be at most 200 characters.");
        RuleFor(v => v.AddressLine1).Must(a => (a?.Trim().Length ?? 0) <= 255).WithMessage("Address can be at most 255 characters.");
        RuleFor(v => v.City).Must(c => (c?.Trim().Length ?? 0) <= 100).WithMessage("City can be at most 100 characters.");
        RuleFor(v => v.State).Must(s => (s?.Trim().Length ?? 0) <= 2).WithMessage("Use two letters for the state.");
        RuleFor(v => v.ZipCode).Must(z => (z?.Trim().Length ?? 0) <= 10).WithMessage("ZIP code can be at most 10 characters.");
        RuleFor(v => v.ContactName).Must(n => (n?.Trim().Length ?? 0) <= 100).WithMessage("Contact name can be at most 100 characters.");
        RuleFor(v => v.Phone).Must(p => (p?.Trim().Length ?? 0) <= 30).WithMessage("Phone can be at most 30 characters.");
        RuleFor(v => v.Email).Must(e => string.IsNullOrWhiteSpace(e) || (e.Trim().Length <= 320 && System.Text.RegularExpressions.Regex.IsMatch(e.Trim(), @"^[^\s@]+@[^\s@]+\.[^\s@]+$")))
            .WithMessage("Enter a valid email address.");
    }
}

public class UpsertInventoryItemValidator : AbstractValidator<UpsertInventoryItemDto>
{
    public UpsertInventoryItemValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(i => i.ItemNumber).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Item number is required.");
        RuleFor(i => i.ItemNumber).MaximumLength(50).WithMessage("Item number can be at most 50 characters.");
        RuleFor(i => i.ItemTypeId).GreaterThan(0).WithMessage("Item type is required.");
        RuleFor(i => i.PurchasePrice).Must(p => p is null or >= 0).WithMessage("Purchase price cannot be negative.");
        RuleFor(i => i.SerialNumber).MaximumLength(200).WithMessage("Serial number can be at most 200 characters.");
        RuleFor(i => i.Description).MaximumLength(100).WithMessage("Description can be at most 100 characters.");
        RuleFor(i => i.AssetNumber).MaximumLength(50).WithMessage("Asset number can be at most 50 characters.");
        RuleFor(i => i.Accessories).MaximumLength(500).WithMessage("Accessories can be at most 500 characters.");
        RuleFor(i => i.CaseSize).Custom((size, context) =>
        {
            if (size is not null && CaseFit.SizeProblem(size.LengthInches, size.WidthInches, size.HeightInches) is { } problem) context.AddFailure(problem);
        });
    }
}

public class StartCountValidator : AbstractValidator<StartCountDto>
{
    public StartCountValidator()
    {
        RuleFor(c => c.LocationId).GreaterThan(0).WithMessage("Choose the location to count.");
        RuleFor(c => c.Name).MaximumLength(255).WithMessage("Name can be at most 255 characters.");
    }
}
