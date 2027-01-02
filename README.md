# Home Assistant Plant & Coral Manager

A Home Assistant custom integration with Lovelace cards for managing houseplants
and corals. Entries can have multiple tags and be filtered by name, location,
and tags.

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
  ],
  "corals": []
}
```

JSON is a widely supported format for structured data with nested lists, such
as an entry with multiple tags. YAML is convenient for human-edited static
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
   - Enter `/plant_manager/plant-manager-card.js?v=0.8.0` as the URL and select
     **JavaScript module** as the resource type. Save.
   - If **Resources** is not shown, enable **Advanced Mode** in your user
     profile and check again.
5. Add a card to a dashboard:
   - Open the dashboard and choose **⋮ → Edit dashboard → Add card**.
   - Search for **Plant Manager** or **Coral Manager**, select the card, and save.
   - Alternatively, choose **Manual** and use one of these configurations:

   ```yaml
   type: custom:plant-manager-card
   ```

   ```yaml
   type: custom:coral-manager-card
   ```

   For a dashboard configured in YAML mode, add this under the top-level
   `lovelace:` key in `configuration.yaml` instead of using the Resources UI:

   ```yaml
   lovelace:
     mode: yaml
     resources:
       - url: /plant_manager/plant-manager-card.js?v=0.8.0
         type: module
   ```

   Then add the card YAML to the dashboard's YAML configuration.

The same JavaScript resource provides both cards. To add the coral card, use
this card configuration instead:

```yaml
type: custom:coral-manager-card
```

Plants and corals use the same fields and editing controls, but are stored in
separate collections.

The integration and both cards are installed together by HACS. The Lovelace
resource is a one-time dashboard setup step. The cards call the integration's
authenticated Home Assistant API and do not store entries in browser storage.
Each card has no heading. Its **Bearbeiten** switch shows the add button and
pencil/trash icons; turn it off to hide those controls. The form uses the card's
full width, with the switch staying at the top right. The pencil opens the same
form prefilled with the selected entry's values. Styling uses rounded,
iOS-inspired controls and follows Home Assistant's active theme.

## API

- `GET /api/plant_manager/plants` — list plants
- `POST /api/plant_manager/plants` — create a plant
- `PUT /api/plant_manager/plants` — update an existing plant (include `id`)
- `DELETE /api/plant_manager/plants` — delete a plant (include `id`)
- `GET /api/plant_manager/corals` — list corals
- `POST /api/plant_manager/corals` — create a coral
- `PUT /api/plant_manager/corals` — update a coral (include `id`)
- `DELETE /api/plant_manager/corals` — delete a coral (include `id`)

Each entry requires a non-empty `name`. `species`, `location`, `notes`, and
`tags` are optional. Tags are stored as unique, trimmed strings.

## Preview

Open `preview.html` in a browser to preview both cards with sample data. The
page loads the same JavaScript file used by the integration and mocks its API,
so card UI changes appear in the preview without maintaining a separate copy.
Changes made in the preview only affect its in-memory sample data.

After updating the integration, restart Home Assistant. If an existing
dashboard still shows an older design, update its resource URL to include the
current `?v=` version and hard-refresh the browser.

When **Bearbeiten** is enabled, use **Exportieren** to download a JSON backup
of both collections. **Importieren** restores both collections from a version 1
backup and replaces the current data after confirmation. The import is
rejected without changing stored data if the file format or entries are invalid.

## Development

The integration is implemented using Home Assistant's custom integration APIs.
Install Home Assistant in a development environment to run its integration
tests and validate against the Home Assistant version you use.
