# Home Assistant Collection Manager

A Home Assistant custom integration with a configurable Lovelace card for
managing collections such as plants, corals, or any other user-defined type.
Entries can have multiple tags and be filtered by name, location, and tags.

## Data storage

The integration persists data with Home Assistant's `Store` helper in its
`.storage` directory. Each configured collection key gets its own storage
record, so importing, exporting, or changing one collection does not affect the
others. A small index tracks the collection keys. Home Assistant manages
persistence and backups; do not edit the storage files by hand. A collection
record contains:

```json
{
  "items": [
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
2. Add `https://github.com/Meisterjaegers/home-assistant-collection-manager` with the
   category **Integration**, then download **Collection Manager**.
3. Restart Home Assistant and add **Collection Manager** from
   **Settings → Devices & services → Add integration**.
4. Register the card JavaScript as a dashboard resource:
   - Open **Settings → Dashboards** and select **Resources** (in some Home
     Assistant versions, open the top-right **⋮** menu and choose **Resources**).
   - Choose **Add resource**.
   - Enter `/collection_manager/collection-manager-card.js?v=0.11.0` as the URL and select
     **JavaScript module** as the resource type. Save.
   - If **Resources** is not shown, enable **Advanced Mode** in your user
     profile and check again.
5. Add a card to a dashboard:
   - Open the dashboard and choose **⋮ → Edit dashboard → Add card**.
   - Search for **Collection Manager**, select it, and set its collection key,
     singular label, and plural label in the card options. For example, use
     `orchids`, `Orchidee`, and `Orchideen`.
   - Alternatively, choose **Manual** and use this YAML:

   ```yaml
   type: custom:collection-manager-card
   collection: orchids
   entity: Orchidee
   plural: Orchideen
   ```

   For a dashboard configured in YAML mode, add this under the top-level
   `lovelace:` key in `configuration.yaml` instead of using the Resources UI:

   ```yaml
   lovelace:
     mode: yaml
     resources:
       - url: /collection_manager/collection-manager-card.js?v=0.11.0
         type: module
   ```

   Then add the card YAML to the dashboard's YAML configuration.

Each collection key is stored independently. Cards using the same `collection`
key share that collection; different keys have separate data and backups. Keys
must contain 1–40 lowercase letters, numbers, underscores, or hyphens.
Existing dashboards using
`custom:plant-manager-card` or `custom:coral-manager-card` continue to work.

### Upgrading from Plant Manager

The integration domain changed from `plant_manager` to `collection_manager`.
Remove the old **Plant Manager** integration entry in Home Assistant, update
the HACS repository to the new `home-assistant-collection-manager` URL, restart
Home Assistant, then add **Collection Manager**. On first setup, the integration
migrates the old combined or per-collection storage into the new collection
storage. The saved plant and coral data is retained. Update the Lovelace resource
to the new URL above.

The integration and card are installed together by HACS. The Lovelace
resource is a one-time dashboard setup step. The cards call the integration's
authenticated Home Assistant API and do not store entries in browser storage.
Each card has no heading. Its **Bearbeiten** switch shows the add button and
pencil/trash icons; turn it off to hide those controls. The form uses the card's
full width, with the switch staying at the top right. The pencil opens the same
form prefilled with the selected entry's values. Styling uses rounded,
iOS-inspired controls and follows Home Assistant's active theme.

## API

- `GET /api/collection_manager/collection?collection=<key>` — list entries
- `POST /api/collection_manager/collection` — create an entry (include `collection`)
- `PUT /api/collection_manager/collection` — update an entry (include `collection` and `id`)
- `DELETE /api/collection_manager/collection` — delete an entry (include `collection` and `id`)
- `GET /api/collection_manager/database?collection=<key>` — export one collection
- `POST /api/collection_manager/database?collection=<key>` — replace one collection
  from a backup containing the same collection key
- Previous `/api/plant_manager/...` endpoints remain available for compatibility.

Each entry requires a non-empty `name`. `species`, `location`, `notes`, and
`tags` are optional. Tags are stored as unique, trimmed strings.

## Preview

Open `preview.html` in a browser to preview plant and coral collections with
sample data. The page loads the same JavaScript file used by the integration
and mocks its API, so card UI changes appear in the preview without maintaining
a separate copy.
Changes made in the preview only affect its in-memory sample data.

After updating the integration, restart Home Assistant. If an existing
dashboard still shows an older design, update its resource URL to include the
current `?v=` version and hard-refresh the browser.

When **Bearbeiten** is enabled, use **Exportieren** to download a JSON backup of
the card's current collection. **Importieren** replaces only that collection
after confirmation; other collections remain unchanged. Version 1 and 2
combined backups remain importable for their matching collection. New backups
use version 3 and contain only the selected collection. Invalid or mismatched
backups are rejected without changing stored data.

## Development

The integration is implemented using Home Assistant's custom integration APIs.
Install Home Assistant in a development environment to run its integration
tests and validate against the Home Assistant version you use.
