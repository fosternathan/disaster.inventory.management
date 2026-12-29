# Customizing an installation

Each organization has its own installation. On **Settings > Names and color** (a line in the settings grid that opens its own page, `/settings/names`), an Admin sets the name and short name, a main color, new names for menu entries (which also head their pages), and words to say differently.

Words are replaced, with their plurals, in the menu, page headings, window titles and grid headings. Sentences, field labels and buttons keep the built-in words, and nothing anyone has typed is changed. The name also prints on packing lists. The sign-in page shows the name and color once that browser has signed in before. An installed phone app keeps the icon name it was installed with.

Nothing is seeded: sample names would rename the whole app for every other scenario.

## API

`GET /api/branding` (signed in), `PUT /api/branding/customization` (Admin).
