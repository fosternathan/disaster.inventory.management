# Test scenarios: settings, branding and wording

What it does: [settings-and-branding.md](../features/settings-and-branding.md) and [customizing.md](../features/customizing.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Scenarios

| # | Scenario | Test |
|---|---|---|
| 68 | Header logo: an admin uploads a PNG, JPEG or WebP, replaces it or goes back to the default; SVG, wrong types and over 256 KB are refused; the audit log never holds the image | `BrandingControllerTests`, `HeaderLogoCard.test.tsx` |
| 113 | The header logo, tab icon and installed app icons are the stocked-shelving inventory mark (no sample data needed) | `brandMark.files.test.ts`, `HeaderLogoCard.test.tsx`, `e2e/branding.spec.ts` |
| 196 | An Admin renames the app, its menus and words, and sets its color; others cannot | `CustomizationTests`, `customize.test.tsx`, `customize.spec.ts` |
| 197 | A color too light to read, or not a color, is refused | `CustomizationTests` |
| 215 | The tile settings, the logo, and the names and color each have their own page, opened from a line in the settings grid that says what is set; Admin only | `AppSettingsCard.test.tsx`, `home.spec.ts`, `branding.spec.ts` |
