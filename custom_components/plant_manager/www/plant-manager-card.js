class PlantManagerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.plants = [];
    this.filter = "";
    this.tagFilter = "";
    this.loading = false;
    this.loaded = false;
  }

  setConfig(config) {
    this.title = config.title || "Pflanzen";
    this.render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.loaded) {
      this.loaded = true;
      this.loadPlants();
    }
  }

  async loadPlants() {
    if (this.loading) return;
    this.loading = true;
    try {
      const result = await this._hass.callApi("GET", "plant_manager/plants");
      this.plants = result.plants || [];
      this.error = "";
    } catch (error) {
      this.error = "Pflanzen konnten nicht geladen werden. Prüfe die Integration.";
    } finally {
      this.loading = false;
      this.render();
    }
  }

  async savePlant(form) {
    const data = new FormData(form);
    const tags = String(data.get("tags") || "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const plant = {
      name: data.get("name"),
      species: data.get("species"),
      location: data.get("location"),
      tags,
      notes: "",
    };
    try {
      await this._hass.callApi("POST", "plant_manager/plants", plant);
      form.reset();
      await this.loadPlants();
    } catch (error) {
      this.error = "Pflanze konnte nicht gespeichert werden. Prüfe die Eingaben.";
      this.render();
    }
  }

  async deletePlant(id) {
    try {
      await this._hass.callApi("DELETE", "plant_manager/plants", { id });
      await this.loadPlants();
    } catch (error) {
      this.error = "Pflanze konnte nicht gelöscht werden.";
      this.render();
    }
  }

  render() {
    if (!this.shadowRoot || !this.title) return;
    const activeElement = this.shadowRoot.activeElement;
    const activeControl = activeElement && activeElement.getAttribute("aria-label");
    const selectionStart = activeControl === "Pflanzen suchen" ? activeElement.selectionStart : null;
    const selectionEnd = activeControl === "Pflanzen suchen" ? activeElement.selectionEnd : null;
    const tags = [...new Set(this.plants.flatMap((plant) => plant.tags || []))].sort();
    if (!tags.includes(this.tagFilter)) this.tagFilter = "";
    const filtered = this.plants.filter((plant) => {
      const query = this.filter.toLocaleLowerCase();
      const matchesText = [plant.name, plant.species, plant.location]
        .some((value) => (value || "").toLocaleLowerCase().includes(query));
      return matchesText && (!this.tagFilter || (plant.tags || []).includes(this.tagFilter));
    });

    this.shadowRoot.replaceChildren();
    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; }
      ha-card { padding: 16px; }
      h2 { margin: 0 0 16px; }
      form, .filters { display: grid; gap: 8px; margin-bottom: 16px; }
      input, button, select { box-sizing: border-box; font: inherit; padding: 8px; }
      .plant { border-top: 1px solid var(--divider-color); padding: 12px 0; }
      .meta, .tags { color: var(--secondary-text-color); }
      .tag { display: inline-block; margin: 4px 4px 0 0; padding: 2px 8px;
        border-radius: 12px; background: var(--secondary-background-color); }
      .error { color: var(--error-color); }
    `;
    this.shadowRoot.append(style);

    const card = document.createElement("ha-card");
    const heading = document.createElement("h2");
    heading.textContent = this.title;
    card.append(heading);

    const form = document.createElement("form");
    form.innerHTML = `
      <input name="name" aria-label="Pflanzenname" placeholder="Pflanzenname" required>
      <input name="species" aria-label="Art" placeholder="Art (optional)">
      <input name="location" aria-label="Standort" placeholder="Standort (optional)">
      <input name="tags" aria-label="Tags" placeholder="Tags, durch Kommas getrennt">
      <button type="submit">Pflanze hinzufügen</button>
    `;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.savePlant(form);
    });
    card.append(form);

    const filters = document.createElement("div");
    filters.className = "filters";
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Aktualisieren";
    refresh.addEventListener("click", () => this.loadPlants());
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Name, Art oder Standort suchen";
    search.setAttribute("aria-label", "Pflanzen suchen");
    search.value = this.filter;
    search.addEventListener("input", () => {
      this.filter = search.value;
      this.render();
    });
    const tagSelect = document.createElement("select");
    tagSelect.setAttribute("aria-label", "Nach Tag filtern");
    tagSelect.add(new Option("Alle Tags", ""));
    tags.forEach((tag) => tagSelect.add(new Option(tag, tag)));
    tagSelect.value = this.tagFilter;
    tagSelect.addEventListener("change", () => {
      this.tagFilter = tagSelect.value;
      this.render();
    });
    filters.append(refresh, search, tagSelect);
    card.append(filters);

    if (this.error) {
      const error = document.createElement("p");
      error.className = "error";
      error.textContent = this.error;
      card.append(error);
    }
    if (this.loading && this.plants.length === 0) {
      const loading = document.createElement("p");
      loading.textContent = "Pflanzen werden geladen…";
      card.append(loading);
    }
    if (filtered.length === 0 && !this.loading) {
      const empty = document.createElement("p");
      empty.textContent = "Keine Pflanzen für diesen Filter gefunden.";
      card.append(empty);
    }
    filtered.forEach((plant) => {
      const item = document.createElement("section");
      item.className = "plant";
      const name = document.createElement("strong");
      name.textContent = plant.name;
      item.append(name);
      const details = [plant.species, plant.location].filter(Boolean).join(" · ");
      if (details) {
        const meta = document.createElement("div");
        meta.className = "meta";
        meta.textContent = details;
        item.append(meta);
      }
      const tagList = document.createElement("div");
      tagList.className = "tags";
      (plant.tags || []).forEach((tag) => {
        const label = document.createElement("span");
        label.className = "tag";
        label.textContent = tag;
        tagList.append(label);
      });
      item.append(tagList);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Löschen";
      remove.setAttribute("aria-label", `${plant.name} löschen`);
      remove.addEventListener("click", () => this.deletePlant(plant.id));
      item.append(remove);
      card.append(item);
    });
    this.shadowRoot.append(card);
    if (activeControl === "Pflanzen suchen") {
      const nextSearch = this.shadowRoot.querySelector('[aria-label="Pflanzen suchen"]');
      nextSearch.focus();
      nextSearch.setSelectionRange(selectionStart, selectionEnd);
    } else if (activeControl === "Nach Tag filtern") {
      this.shadowRoot.querySelector('[aria-label="Nach Tag filtern"]').focus();
    }
  }

  getCardSize() {
    return 4;
  }
}

customElements.define("plant-manager-card", PlantManagerCard);
