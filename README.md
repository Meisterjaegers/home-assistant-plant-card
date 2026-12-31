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
4. Register the card JavaScript as a dashboard resource:
   - Open **Settings → Dashboards** and select **Resources** (in some Home
     Assistant versions, open the top-right **⋮** menu and choose **Resources**).
   - Choose **Add resource**.
   - Enter `/plant_manager/plant-manager-card.js` as the URL and select
     **JavaScript module** as the resource type. Save.
   - If **Resources** is not shown, enable **Advanced Mode** in your user
     profile and check again.
5. Add the card to a dashboard:
   - Open the dashboard, choose **⋮ → Edit dashboard → Add card → Manual**.
   - Paste this YAML, then save:

   ```yaml
   type: custom:plant-manager-card
   ```

   For a dashboard configured in YAML mode, add this under the top-level
   `lovelace:` key in `configuration.yaml` instead of using the Resources UI:

   ```yaml
   lovelace:
     mode: yaml
     resources:
       - url: /plant_manager/plant-manager-card.js
         type: module
   ```

   Then add the card YAML to the dashboard's YAML configuration.

The integration and card are installed together by HACS. The Lovelace resource
is a one-time dashboard setup step. The card calls the integration's
authenticated Home Assistant API and does not store plant data in browser
storage. The card has no heading. The **Bearbeiten** switch shows the add-plant
button and pencil/trash icons; turn it off to hide those controls. Opening the
form uses the card's full width, with the switch staying at the top right. The
pencil opens the same form prefilled with that plant's values. Styling uses
rounded, iOS-inspired controls and follows Home Assistant's active theme.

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
