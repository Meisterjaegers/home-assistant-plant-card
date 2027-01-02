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
                "/plant_manager/plant-manager-card.js",
                str(Path(__file__).parent / "www" / "plant-manager-card.js"),
                cache_headers=False,
            )
        ]
    )
    store = Store(hass, STORAGE_VERSION, DOMAIN)
    data = await store.async_load()
    hass.data[DOMAIN] = {
        "store": store,
        "plants": data.get("plants", []) if data else [],
        "corals": data.get("corals", []) if data else [],
    }
    hass.http.register_view(DatabaseView(hass))
    hass.http.register_view(CollectionManagerView(hass, "plants"))
    hass.http.register_view(CollectionManagerView(hass, "corals"))
    return True


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    return True
