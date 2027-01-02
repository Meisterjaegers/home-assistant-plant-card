from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .api import CollectionManagerView, DatabaseView
from .const import DOMAIN, STORAGE_VERSION


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                "/plant_manager/collection-manager-card.js",
                str(Path(__file__).parent / "www" / "plant-manager-card.js"),
                cache_headers=False,
            ),
            StaticPathConfig(
                "/plant_manager/plant-manager-card.js",
                str(Path(__file__).parent / "www" / "plant-manager-card.js"),
                cache_headers=False,
            ),
        ]
    )
    store = Store(hass, STORAGE_VERSION, DOMAIN)
    data = await store.async_load()
    collections = (
        dict(data.get("collections", {}))
        if data and isinstance(data.get("collections"), dict)
        else {}
    )
    for collection in ("plants", "corals"):
        if collection not in collections:
            legacy_entries = data.get(collection, []) if data else []
            collections[collection] = legacy_entries if isinstance(legacy_entries, list) else []
    hass.data[DOMAIN] = {
        "store": store,
        "collections": collections,
    }
    hass.http.register_view(DatabaseView(hass))
    hass.http.register_view(CollectionManagerView(hass))
    hass.http.register_view(CollectionManagerView(hass, "plants"))
    hass.http.register_view(CollectionManagerView(hass, "corals"))
    return True


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    if entry.title != "Collection Manager":
        hass.config_entries.async_update_entry(entry, title="Collection Manager")
    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    return True
