from copy import deepcopy
from uuid import uuid4

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN


def _normalize_entry(payload, existing=None):
    if not isinstance(payload, dict):
        raise ValueError("Request body must be an object")

    name = payload.get("name", existing["name"] if existing else "")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Name is required")

    entry = {
        "id": existing["id"] if existing else str(uuid4()),
        "name": name.strip(),
        "species": payload.get("species", existing.get("species", "") if existing else ""),
        "location": payload.get("location", existing.get("location", "") if existing else ""),
        "notes": payload.get("notes", existing.get("notes", "") if existing else ""),
        "tags": payload.get("tags", existing.get("tags", []) if existing else []),
    }
    for field in ("species", "location", "notes"):
        if not isinstance(entry[field], str):
            raise ValueError(f"{field} must be a string")
        entry[field] = entry[field].strip()

    if not isinstance(entry["tags"], list) or not all(
        isinstance(tag, str) for tag in entry["tags"]
    ):
        raise ValueError("tags must be a list of strings")
    entry["tags"] = list(
        dict.fromkeys(tag.strip() for tag in entry["tags"] if tag.strip())
    )
    return entry


async def _save_collection(hass, collection, entries):
    data = hass.data[DOMAIN]
    stored = {name: data[name] for name in ("plants", "corals")}
    stored[collection] = entries
    await data["store"].async_save(stored)
    data[collection] = entries


class CollectionManagerView(HomeAssistantView):
    requires_auth = True

    def __init__(self, hass: HomeAssistant, collection: str):
        self.hass = hass
        self.collection = collection
        self.url = f"/api/plant_manager/{collection}"
        self.name = f"api:plant_manager:{collection}"

    async def get(self, request):
        return self.json(
            {self.collection: deepcopy(self.hass.data[DOMAIN][self.collection])}
        )

    async def post(self, request):
        try:
            entry = _normalize_entry(await request.json())
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        data = self.hass.data[DOMAIN]
        entries = [*data[self.collection], entry]
        await _save_collection(self.hass, self.collection, entries)
        return self.json(entry, status_code=201)

    async def put(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Entry id is required", status_code=400)

        data = self.hass.data[DOMAIN]
        entries = data[self.collection]
        existing = next(
            (entry for entry in entries if entry["id"] == payload["id"]),
            None,
        )
        if existing is None:
            return self.json_message("Entry not found", status_code=404)
        try:
            updated = _normalize_entry(payload, existing)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        index = entries.index(existing)
        updated_entries = list(entries)
        updated_entries[index] = updated
        await _save_collection(self.hass, self.collection, updated_entries)
        return self.json(updated)

    async def delete(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Entry id is required", status_code=400)

        data = self.hass.data[DOMAIN]
        entries = data[self.collection]
        remaining = [entry for entry in entries if entry["id"] != payload["id"]]
        if len(remaining) == len(entries):
            return self.json_message("Entry not found", status_code=404)
        await _save_collection(self.hass, self.collection, remaining)
        return self.json({"success": True})
