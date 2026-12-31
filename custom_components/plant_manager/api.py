from copy import deepcopy
from uuid import uuid4

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN


def _normalize_plant(payload, existing=None):
    if not isinstance(payload, dict):
        raise ValueError("Request body must be an object")

    name = payload.get("name", existing["name"] if existing else "")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Plant name is required")

    plant = {
        "id": existing["id"] if existing else str(uuid4()),
        "name": name.strip(),
        "species": payload.get("species", existing.get("species", "") if existing else ""),
        "location": payload.get("location", existing.get("location", "") if existing else ""),
        "notes": payload.get("notes", existing.get("notes", "") if existing else ""),
        "tags": payload.get("tags", existing.get("tags", []) if existing else []),
    }
    for field in ("species", "location", "notes"):
        if not isinstance(plant[field], str):
            raise ValueError(f"{field} must be a string")
        plant[field] = plant[field].strip()

    if not isinstance(plant["tags"], list) or not all(
        isinstance(tag, str) for tag in plant["tags"]
    ):
        raise ValueError("tags must be a list of strings")
    plant["tags"] = list(dict.fromkeys(tag.strip() for tag in plant["tags"] if tag.strip()))
    return plant


class PlantManagerView(HomeAssistantView):
    url = "/api/plant_manager/plants"
    name = "api:plant_manager:plants"
    requires_auth = True

    def __init__(self, hass: HomeAssistant):
        self.hass = hass

    async def get(self, request):
        return self.json({"plants": deepcopy(self.hass.data[DOMAIN]["plants"])})

    async def post(self, request):
        try:
            plant = _normalize_plant(await request.json())
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        data = self.hass.data[DOMAIN]
        plants = [*data["plants"], plant]
        await data["store"].async_save({"plants": plants})
        data["plants"] = plants
        return self.json(plant, status_code=201)

    async def put(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Plant id is required", status_code=400)

        data = self.hass.data[DOMAIN]
        existing = next((plant for plant in data["plants"] if plant["id"] == payload["id"]), None)
        if existing is None:
            return self.json_message("Plant not found", status_code=404)
        try:
            updated = _normalize_plant(payload, existing)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        index = data["plants"].index(existing)
        plants = list(data["plants"])
        plants[index] = updated
        await data["store"].async_save({"plants": plants})
        data["plants"] = plants
        return self.json(updated)

    async def delete(self, request):
        try:
            payload = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", status_code=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("id"), str):
            return self.json_message("Plant id is required", status_code=400)

        data = self.hass.data[DOMAIN]
        remaining = [plant for plant in data["plants"] if plant["id"] != payload["id"]]
        if len(remaining) == len(data["plants"]):
            return self.json_message("Plant not found", status_code=404)
        await data["store"].async_save({"plants": remaining})
        data["plants"] = remaining
        return self.json({"success": True})
