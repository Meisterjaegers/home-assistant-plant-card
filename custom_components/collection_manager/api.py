from copy import deepcopy
import re
from typing import Optional
from uuid import uuid4

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DOMAIN, STORAGE_VERSION

_COLLECTION_PATTERN = re.compile(r"^[a-z0-9_-]{1,40}$")


def _validate_collection_name(name):
    if not isinstance(name, str) or not _COLLECTION_PATTERN.fullmatch(name):
        raise ValueError(
            "Collection key must be 1-40 lowercase letters, numbers, underscores, or hyphens"
        )
    return name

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
    collection_store = data["collection_stores"].get(collection)
    if collection_store is None:
        collection_store = Store(
            hass,
            STORAGE_VERSION,
            f"{DOMAIN}_collection_{collection}",
        )
        collection_names = sorted([*data["collections"], collection])
        await data["index_store"].async_save({"collections": collection_names})
        data["collection_stores"][collection] = collection_store
        data["collections"][collection] = []

    await collection_store.async_save({"items": entries})
    data["collections"][collection] = entries


def _normalize_import_collection(entries, collection):
    if not isinstance(entries, list):
        raise ValueError(f"{collection} must be a list")

    normalized = []
    seen_ids = set()
    for payload in entries:
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            raise ValueError(f"Every {collection} entry must have an id")
        entry_id = payload["id"].strip()
        if not entry_id or entry_id in seen_ids:
            raise ValueError(f"{collection} contains an empty or duplicate id")
        entry = _normalize_entry(payload)
        entry["id"] = entry_id
        normalized.append(entry)
        seen_ids.add(entry_id)
    return normalized


class DatabaseView(HomeAssistantView):
    requires_auth = True

    def __init__(self, hass: HomeAssistant, api_domain: str = DOMAIN):
        self.hass = hass
        self.url = f"/api/{api_domain}/database"
        self.name = f"api:{api_domain}:database"

    def _collection(self, request, payload=None):
        try:
            collection = _validate_collection_name(request.query.get("collection"))
            if payload is not None:
                body_collection = _validate_collection_name(payload.get("collection"))
        except ValueError as err:
            raise ValueError("A valid collection key is required") from err
        if payload is not None and body_collection != collection:
            raise ValueError("The collection key does not match the request")
        return collection

    def _backup(self, collection):
        return {
            "version": 3,
            "collection": collection,
            "entries": deepcopy(
                self.hass.data[DOMAIN]["collections"].get(collection, [])
            ),
        }

    async def get(self, _request):
        try:
            collection = self._collection(_request)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)
        return self.json(self._backup(collection))

    async def post(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)

        if not isinstance(payload, dict) or type(payload.get("version")) is not int:
            return self.json_message("Unsupported backup format", status_code=400)
        try:
            collection = self._collection(request, payload)
            if payload["version"] == 1:
                entries = payload.get(collection)
            elif payload["version"] == 2 and isinstance(payload.get("collections"), dict):
                entries = payload["collections"].get(collection)
            elif (
                payload["version"] == 3
                and payload.get("collection") == collection
            ):
                entries = payload.get("entries")
            else:
                return self.json_message("Unsupported backup format", status_code=400)
            if entries is None:
                return self.json_message(
                    f"Backup does not contain collection {collection}",
                    status_code=400,
                )
            normalized = _normalize_import_collection(entries, collection)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        await _save_collection(self.hass, collection, normalized)
        return self.json({"success": True})


class CollectionManagerView(HomeAssistantView):
    requires_auth = True

    def __init__(
        self,
        hass: HomeAssistant,
        collection: Optional[str] = None,
        api_domain: str = DOMAIN,
    ):
        self.hass = hass
        self.collection = collection
        if collection is None:
            self.url = f"/api/{api_domain}/collection"
            self.name = f"api:{api_domain}:collection"
        else:
            self.url = f"/api/{api_domain}/{collection}"
            self.name = f"api:{api_domain}:{collection}"

    def _collection_for_request(self, request, payload=None):
        if self.collection is not None:
            return self.collection
        if payload is not None and not isinstance(payload, dict):
            raise ValueError("Request body must be an object")
        try:
            name = _validate_collection_name(request.query.get("collection"))
            if payload is not None:
                body_name = _validate_collection_name(payload.get("collection"))
        except ValueError as err:
            raise ValueError("A valid collection key is required") from err
        if payload is not None and body_name != name:
            raise ValueError("The collection key does not match the request")
        return name

    async def get(self, request):
        try:
            collection = self._collection_for_request(request)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)
        entries = self.hass.data[DOMAIN]["collections"].get(collection, [])
        return self.json({collection: deepcopy(entries)})

    async def post(self, request):
        try:
            payload = await request.json()
            collection = self._collection_for_request(request, payload)
            entry = _normalize_entry(payload)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        data = self.hass.data[DOMAIN]
        entries = [*data["collections"].get(collection, []), entry]
        await _save_collection(self.hass, collection, entries)
        return self.json(entry, status_code=201)

    async def put(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Entry id is required", status_code=400)
        try:
            collection = self._collection_for_request(request, payload)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        data = self.hass.data[DOMAIN]
        entries = data["collections"].get(collection, [])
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
        await _save_collection(self.hass, collection, updated_entries)
        return self.json(updated)

    async def delete(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Entry id is required", status_code=400)
        try:
            collection = self._collection_for_request(request, payload)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        data = self.hass.data[DOMAIN]
        entries = data["collections"].get(collection, [])
        remaining = [entry for entry in entries if entry["id"] != payload["id"]]
        if len(remaining) == len(entries):
            return self.json_message("Entry not found", status_code=404)
        await _save_collection(self.hass, collection, remaining)
        return self.json({"success": True})
