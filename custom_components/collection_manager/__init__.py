from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .api import CollectionManagerView, DatabaseView, _validate_collection_name
from .const import DOMAIN, LEGACY_DOMAIN, STORAGE_VERSION


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                "/collection_manager/collection-manager-card.js",
                str(Path(__file__).parent / "www" / "collection-manager-card.js"),
                cache_headers=False,
            ),
            StaticPathConfig(
                "/plant_manager/collection-manager-card.js",
                str(Path(__file__).parent / "www" / "collection-manager-card.js"),
                cache_headers=False,
            ),
            StaticPathConfig(
                "/plant_manager/plant-manager-card.js",
                str(Path(__file__).parent / "www" / "collection-manager-card.js"),
                cache_headers=False,
            ),
        ]
    )
    legacy_store = Store(hass, STORAGE_VERSION, LEGACY_DOMAIN)
    legacy_data = await legacy_store.async_load()
    if legacy_data is not None and not isinstance(legacy_data, dict):
        raise ValueError("Invalid legacy plant manager data in Home Assistant storage")
    legacy_collections = (
        legacy_data.get("collections", {})
        if legacy_data and isinstance(legacy_data.get("collections"), dict)
        else {}
    )
    if not legacy_collections and legacy_data:
        legacy_collections = {
            name: legacy_data.get(name, [])
            for name in ("plants", "corals")
            if isinstance(legacy_data.get(name, []), list)
        }

    legacy_index_store = Store(hass, STORAGE_VERSION, f"{LEGACY_DOMAIN}_index")
    legacy_index_data = await legacy_index_store.async_load()
    if legacy_index_data is not None and not isinstance(legacy_index_data, dict):
        raise ValueError("Invalid legacy collection index in Home Assistant storage")
    legacy_indexed_names = (
        legacy_index_data.get("collections", []) if legacy_index_data else []
    )
    if not isinstance(legacy_indexed_names, list) or not all(
        isinstance(name, str) for name in legacy_indexed_names
    ):
        raise ValueError("Invalid legacy collection index in Home Assistant storage")

    index_store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_index")
    index_data = await index_store.async_load()
    if index_data is not None and not isinstance(index_data, dict):
        raise ValueError("Invalid collection index in Home Assistant storage")
    indexed_names = index_data.get("collections", []) if index_data else []
    if not isinstance(indexed_names, list) or not all(
        isinstance(name, str) for name in indexed_names
    ):
        raise ValueError("Invalid collection index in Home Assistant storage")

    collection_names = (
        set(indexed_names)
        | set(legacy_indexed_names)
        | set(legacy_collections)
        | {"plants", "corals"}
    )
    for collection in collection_names:
        _validate_collection_name(collection)
    if any(not isinstance(entries, list) for entries in legacy_collections.values()):
        raise ValueError("Invalid legacy collection data in Home Assistant storage")

    collection_stores = {}
    collections = {}
    for collection in collection_names:
        collection_store = Store(
            hass,
            STORAGE_VERSION,
            f"{DOMAIN}_collection_{collection}",
        )
        stored_collection = await collection_store.async_load()
        if stored_collection is None:
            old_collection_store = Store(
                hass,
                STORAGE_VERSION,
                f"{LEGACY_DOMAIN}_collection_{collection}",
            )
            old_stored_collection = await old_collection_store.async_load()
            if old_stored_collection is not None:
                if not isinstance(old_stored_collection, dict) or not isinstance(
                    old_stored_collection.get("items"), list
                ):
                    raise ValueError(f"Invalid stored entries for collection {collection}")
                entries = old_stored_collection["items"]
            else:
                entries = legacy_collections.get(collection, [])
            await collection_store.async_save({"items": entries})
        elif not isinstance(stored_collection, dict) or not isinstance(
            stored_collection.get("items"), list
        ):
            raise ValueError(f"Invalid stored entries for collection {collection}")
        else:
            entries = stored_collection["items"]
        collection_stores[collection] = collection_store
        collections[collection] = entries

    await index_store.async_save({"collections": sorted(collection_names)})
    if legacy_data is not None:
        await legacy_store.async_remove()
    if legacy_index_data is not None:
        await legacy_index_store.async_remove()
    for collection in collection_names:
        await Store(
            hass,
            STORAGE_VERSION,
            f"{LEGACY_DOMAIN}_collection_{collection}",
        ).async_remove()

    hass.data[DOMAIN] = {
        "index_store": index_store,
        "collection_stores": collection_stores,
        "collections": collections,
    }
    hass.http.register_view(DatabaseView(hass))
    hass.http.register_view(DatabaseView(hass, LEGACY_DOMAIN))
    hass.http.register_view(CollectionManagerView(hass))
    hass.http.register_view(CollectionManagerView(hass, api_domain=LEGACY_DOMAIN))
    hass.http.register_view(CollectionManagerView(hass, "plants"))
    hass.http.register_view(CollectionManagerView(hass, "corals"))
    hass.http.register_view(
        CollectionManagerView(hass, "plants", api_domain=LEGACY_DOMAIN)
    )
    hass.http.register_view(
        CollectionManagerView(hass, "corals", api_domain=LEGACY_DOMAIN)
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    if entry.title != "Collection Manager":
        hass.config_entries.async_update_entry(entry, title="Collection Manager")
    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    return True
