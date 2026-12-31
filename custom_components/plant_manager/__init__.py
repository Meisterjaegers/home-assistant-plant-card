from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .api import PlantManagerView
from .const import DOMAIN, STORAGE_VERSION


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    store = Store(hass, STORAGE_VERSION, DOMAIN)
    data = await store.async_load()
    hass.data[DOMAIN] = {
        "store": store,
        "plants": data.get("plants", []) if data else [],
    }
    hass.http.register_view(PlantManagerView(hass))
    return True


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    return True
