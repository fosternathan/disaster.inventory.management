# Settings and the header logo

Administration > Settings (Admin only; everyone else sees "Admin access required").

## Header logo

The **Header logo** card at the top of Settings sets the logo shown at the left of the header, for everyone.

- **Upload logo** (or **Replace logo**) takes a PNG, JPEG or WebP image under 256 KB. A square or wide image about 100 px tall looks best. SVG is refused because it can carry script.
- **Use the default logo** goes back to the built-in generic logo (`web/public/logo.svg`, stocked shelving with a barcode label on red). The browser tab icon (`favicon.svg`) and the installed app icons use the same mark; an uploaded logo replaces only the header. An app already installed on a phone may keep its old icon until it is added again.
- The browser checks the type and size first and shows the reason. The API checks again, including that the bytes really are that type of image.
- The image is stored as the `HeaderLogo` setting and sent to every signed-in user (`GET /api/branding`, open to every role including DR users and Logistics Fulfillment staff). Changing it (`PUT` and `DELETE /api/branding/logo`) needs the Admin policy.
- The audit log records that the logo changed but never the image itself.

If the chosen image fails to load, the header shows a neutral icon.

## Dashboard and SitRep tiles

Which kinds of equipment have a tile, and their stock levels and colours: see [Home](home.md#tiles).

## Other settings

The grid below the card lists the key/value settings (Email From). Add a setting in `AppSettingKeys` and it appears there. Mail credentials are not here: see [Running](../running.md#email-sign-in-codes).

Tests: `BrandingControllerTests`, `HeaderLogoCard.test.tsx`, `brandMark.files.test.ts`, `e2e/branding.spec.ts`. Scenarios 68 and 113.
