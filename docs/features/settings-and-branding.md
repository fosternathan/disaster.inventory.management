# Settings and the header logo

Administration > Settings (Admin only; everyone else sees "Admin access required").

## Header logo

**Header logo** in the settings grid opens its own page (`/settings/logo`), which sets the logo shown at the left of the header, for everyone.

- **Upload logo** (or **Replace logo**) takes a PNG, JPEG or WebP image under 256 KB. A square or wide image about 100 px tall looks best. SVG is refused because it can carry script.
- **Use the default logo** goes back to the built-in generic logo (`web/public/logo.svg`, stocked shelving with a barcode label on red). The browser tab icon (`favicon.svg`) and the installed app icons use the same mark; an uploaded logo replaces only the header. An app already installed on a phone may keep its old icon until it is added again.
- The browser checks the type and size first and shows the reason. The API checks again, including that the bytes really are that type of image.
- The image is stored as the `HeaderLogo` setting and sent to every signed-in user (`GET /api/branding`, open to every role including DR users and Logistics Fulfillment staff). Changing it (`PUT` and `DELETE /api/branding/logo`) needs the Admin policy.
- The audit log records that the logo changed but never the image itself.

If the chosen image fails to load, the header shows a neutral icon.

## Dashboard and SitRep tiles

Which kinds of equipment have a tile, and their stock levels and colors, on their own page (`/settings/tiles`), opened from its line in the settings grid: see [Home](home.md#tiles).

## Cases and seals

Its own page (`/settings/cases`), opened from its line in the settings grid. It applies to everyone, on every Disaster Response.

- **Use seals on cases**: see [Seals and their history](shipping-and-receiving.md#seals-and-their-history).
- **Colors on the Inventory list** for sealed cases, cases that are not sealed, and anything that needs maintenance: one of nine colors, or none. Two cannot be the same. They are names, not codes, because each has a light and a dark shade that text can be read on in both themes. With seals off there is one color for every case.
- **Font of cases** on that list: regular, semibold or bold, and italic.
- The page shows how the list will look before it is saved. **Use the built-in colors and font** fills in green, blue, yellow and semibold.
- API: `GET /api/case-options` (signed in), `PUT /api/case-options` (Admin). Stored as the `CaseOptions` setting; changes are in the audit log.

Tests: `CaseSealTests`, `CaseOptionsCard.test.tsx`, `e2e/seals.spec.ts`. Scenarios 276 to 278.

## Hotels from Disaster Lodging Management

The card has a switch, the **API address** of Disaster Lodging Management, and **Test connection**, which calls the saved address and says whether Lodging accepted this app. See [Staffing](staffing.md#hotels-from-disaster-lodging-management) for what it adds.

- The address must be `https://` (plain `http://` only for `localhost`). `/api` is added if it is left off.
- This app's **server** makes the call, so no CORS origin is needed in Lodging and nothing reaches Lodging from the browser.
- What lets it in is a shared key, sent in the `X-Api-Key` header. It is the `LodgingApi--Key` secret in **each** app's Key Vault, with the same value of 32 or more characters; `scripts/Set-AppSecrets.ps1` prompts for it. Restart both apps after setting it. The card says only whether this app has a key.
- Redirects are not followed and a call is given up after 8 seconds, so the key goes only to the address an Admin saved.
- Lodging must include its `api/integrations` endpoints.
- API: `GET` and `PUT /api/settings/lodging`, `POST /api/settings/lodging/test` (all Admin). The switch and address are the settings `LodgingHotelsEnabled` and `LodgingApiUrl`; changes are in the audit log.

Locally, both apps read one secrets store (see [Running](../running.md)), so set the key once and restart both APIs. Lodging's local address is `https://localhost:7133/api`:

```powershell
dotnet user-secrets set "LodgingApi:Key" "<32 or more characters>" --project api/Dims.Api
```

Tests: `LodgingHotelsTests`, `LodgingCard.test.tsx`, `staffing.test.tsx`, `e2e/lodging.spec.ts` (its stand-in for Lodging needs `E2E_LODGING_KEY`, the key the API was started with). Scenarios 220 to 227.

## Other settings

The grid lists the key/value settings (Email From), edited below it, and a line for each setting with a page of its own, showing what it is set to now. Add a setting in `AppSettingKeys` and it appears there. Mail credentials are not here: see [Running](../running.md#email-sign-in-codes).

Tests: `BrandingControllerTests`, `HeaderLogoCard.test.tsx`, `brandMark.files.test.ts`, `e2e/branding.spec.ts`. `AppSettingsCard.test.tsx`. Scenarios 68, 113 and 215.
