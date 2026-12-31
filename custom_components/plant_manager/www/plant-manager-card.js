class PlantManagerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.plants = [];
    this.filter = "";
    this.tagFilter = "";
    this.loading = false;
    this.loaded = false;
    this.editingPlant = null;
    this.editMode = false;
  }

  setConfig() {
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
    };
    try {
      if (this.editingPlant) {
        await this._hass.callApi("PUT", "plant_manager/plants", {
          ...plant,
          id: this.editingPlant.id,
        });
        this.editingPlant = null;
      } else {
        await this._hass.callApi("POST", "plant_manager/plants", plant);
      }
      await this.loadPlants();
    } catch (error) {
      this.error = "Pflanze konnte nicht gespeichert werden. Prüfe die Eingaben.";
      this.render();
    }
  }

  editPlant(plant) {
    this.editingPlant = { ...plant, tags: [...(plant.tags || [])] };
    this.render();
    this.shadowRoot.querySelector('[name="name"]').focus();
  }

  cancelEdit() {
    this.editingPlant = null;
    this.render();
  }

  async deletePlant(id) {
    try {
      await this._hass.callApi("DELETE", "plant_manager/plants", { id });
      if (this.editingPlant && this.editingPlant.id === id) {
        this.editingPlant = null;
      }
      await this.loadPlants();
    } catch (error) {
      this.error = "Pflanze konnte nicht gelöscht werden.";
      this.render();
    }
  }

  render() {
    if (!this.shadowRoot) return;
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
      .toolbar { display: flex; align-items: center; justify-content: space-between;
        gap: 12px; margin-bottom: 16px; }
      .toolbar details { margin: 0; }
      details { margin-bottom: 16px; }
      summary { cursor: pointer; font-weight: 500; padding: 8px 0; }
      .edit-toggle { display: inline-flex; align-items: center; gap: 6px;
        cursor: pointer; white-space: nowrap; }
      .edit-toggle input {
        appearance: none;
        position: relative;
        width: 38px;
        height: 22px;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 999px;
        background: var(--secondary-text-color);
        cursor: pointer;
        transition: background 150ms ease;
      }
      .edit-toggle input::before {
        position: absolute;
        top: 3px;
        left: 3px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: white;
        content: "";
        transition: transform 150ms ease;
      }
      .edit-toggle input:checked { background: var(--primary-color, #03a9f4); }
      .edit-toggle input:checked::before { transform: translateX(16px); }
      .edit-toggle input:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); }
      form, .filters { display: grid; gap: 8px; }
      input, button, select { box-sizing: border-box; font: inherit; padding: 8px; }
      .plant { border-top: 1px solid var(--divider-color); padding: 12px 0; }
      .actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
      .icon-button { display: inline-grid; place-items: center; min-width: 36px;
        padding: 8px; border: 0; border-radius: 50%; background: transparent;
        color: var(--primary-text-color); cursor: pointer; }
      .icon-button svg { width: 20px; height: 20px; fill: currentColor; }
      .meta, .tags { color: var(--secondary-text-color); }
      .tag { display: inline-block; margin: 4px 4px 0 0; padding: 2px 8px;
        border-radius: 12px; background: var(--secondary-background-color); }
      .error { color: var(--error-color); }
    `;
    this.shadowRoot.append(style);

    const card = document.createElement("ha-card");

    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    if (this.editMode) {
      const formDetails = document.createElement("details");
      formDetails.open = Boolean(this.editingPlant);
      const formSummary = document.createElement("summary");
      formSummary.textContent = this.editingPlant ? "Pflanze bearbeiten" : "Pflanze hinzufügen";
      formDetails.append(formSummary);
      const form = document.createElement("form");
      form.innerHTML = `
        <input name="name" aria-label="Pflanzenname" placeholder="Pflanzenname" required>
        <input name="species" aria-label="Art" placeholder="Art (optional)">
        <input name="location" aria-label="Standort" placeholder="Standort (optional)">
        <input name="tags" aria-label="Tags" placeholder="Tags, durch Kommas getrennt">
        <button type="submit">${this.editingPlant ? "Änderungen speichern" : "Pflanze hinzufügen"}</button>
      `;
      if (this.editingPlant) {
        form.elements.namedItem("name").value = this.editingPlant.name;
        form.elements.namedItem("species").value = this.editingPlant.species || "";
        form.elements.namedItem("location").value = this.editingPlant.location || "";
        form.elements.namedItem("tags").value = (this.editingPlant.tags || []).join(", ");
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Abbrechen";
        cancel.addEventListener("click", () => this.cancelEdit());
        form.append(cancel);
      }
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        this.savePlant(form);
      });
      formDetails.append(form);
      toolbar.append(formDetails);
    }
    const editLabel = document.createElement("label");
    editLabel.className = "edit-toggle";
    const editToggle = document.createElement("input");
    editToggle.type = "checkbox";
    editToggle.setAttribute("role", "switch");
    editToggle.checked = this.editMode;
    editToggle.setAttribute("aria-label", "Bearbeiten");
    editToggle.addEventListener("change", () => {
      this.editMode = editToggle.checked;
      if (!this.editMode) this.editingPlant = null;
      this.render();
    });
    const editText = document.createElement("span");
    editText.textContent = "Bearbeiten";
    editLabel.append(editToggle, editText);
    toolbar.append(editLabel);
    card.append(toolbar);

    const filters = document.createElement("div");
    filters.className = "filters";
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
    filters.append(search, tagSelect);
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
      if (this.editMode) {
        const actions = document.createElement("div");
        actions.className = "actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "icon-button";
        edit.setAttribute("aria-label", `${plant.name} bearbeiten`);
        edit.title = "Bearbeiten";
        const pencil = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        pencil.setAttribute("viewBox", "0 0 24 24");
        pencil.setAttribute("aria-hidden", "true");
        const pencilPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        pencilPath.setAttribute(
          "d",
          "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1 1 0 0 0 0-1.42l-2.5-2.5a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 2-1.66z",
        );
        pencil.append(pencilPath);
        edit.append(pencil);
        edit.addEventListener("click", () => this.editPlant(plant));
        actions.append(edit);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "icon-button";
        remove.setAttribute("aria-label", `${plant.name} löschen`);
        remove.title = "Löschen";
        const trash = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        trash.setAttribute("viewBox", "0 0 24 24");
        trash.setAttribute("aria-hidden", "true");
        const trashPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        trashPath.setAttribute(
          "d",
          "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
        );
        trash.append(trashPath);
        remove.append(trash);
        remove.addEventListener("click", () => this.deletePlant(plant.id));
        actions.append(remove);
        item.append(actions);
      }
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
