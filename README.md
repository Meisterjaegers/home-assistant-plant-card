# Home Assistant Plant Manager

A Home Assistant custom integration and Lovelace card for managing houseplants.
Plants can have multiple tags and can be filtered by name, location, and tags.

## Data storage

The integration persists its data with Home Assistant's `Store` helper in its
`.storage` directory. Home Assistant manages persistence and backups; do not edit
the storage file by hand. The data is JSON internally:

```json
{
  "plants": [
    {
      "id": "a-unique-id",
      "name": "Monstera",
      "species": "Monstera deliciosa",
      "location": "Living room",
      "tags": ["tropical", "bright-indirect-light"],
      "notes": ""
    }
  ]
}
```

JSON is a widely supported format for structured data with nested lists, such
as a plant with multiple tags. YAML is convenient for human-edited static
configuration but is less suitable for frequent UI updates. CSV is useful for
spreadsheets and exports, but does not naturally represent lists of tags.
There is no single universally best data format: choose based on how the data
will be edited, queried, backed up, and exchanged. For this single-instance
Home Assistant use case, the built-in Store API is preferable to a separate
database. For large collections or complex reports, use a real database rather
than Home Assistant's Recorder database.

## Install

1. In HACS, open **⋮ → Custom repositories**.
2. Add `https://github.com/Meisterjaegers/home-assistant-plant-card` with the
   category **Integration**, then download **Plant Manager**.
3. Restart Home Assistant and add **Plant Manager** from
   **Settings → Devices & services → Add integration**.
4. Add `/plant_manager/plant-manager-card.js` as a JavaScript module Lovelace
   resource, then add a manual card:

   ```yaml
   type: custom:plant-manager-card
   title: My plants
   ```

The integration and card are installed together by HACS. The Lovelace resource
is a one-time dashboard setup step. The card calls the integration's
authenticated Home Assistant API and does not store plant data in browser
storage.

## API

- `GET /api/plant_manager/plants` — list plants
- `POST /api/plant_manager/plants` — create a plant
- `PUT /api/plant_manager/plants` — update an existing plant (include `id`)
- `DELETE /api/plant_manager/plants` — delete a plant (include `id`)

A plant requires a non-empty `name`. `species`, `location`, `notes`, and `tags`
are optional. Tags are stored as unique, trimmed strings.

## Preview

Open `preview.html` in a browser to preview the card with sample plants. The
page loads the same JavaScript file used by the integration and mocks its API,
so card UI changes appear in the preview without maintaining a separate copy.
Changes made in the preview only affect its in-memory sample data.

## Development

The integration is implemented using Home Assistant's custom integration APIs.
Install Home Assistant in a development environment to run its integration
tests and validate against the Home Assistant version you use.
