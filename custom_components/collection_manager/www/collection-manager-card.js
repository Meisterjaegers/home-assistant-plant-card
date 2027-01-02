const compareAlphabetically = (first, second) =>
  first.localeCompare(second, "de", { numeric: true, sensitivity: "base" });

class CollectionManagerCard extends HTMLElement {
  static getStubConfig() {
    return {
      collection: "collection",
      entity: "Eintrag",
    };
  }

  static getConfigElement() {
    return document.createElement("collection-manager-card-editor");
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.items = [];
    this.filter = "";
    this.tagFilter = "";
    this.loading = false;
    this.loadRequest = 0;
    this.loaded = false;
    this.editingItem = null;
    this.editMode = false;
    this.addFormOpen = false;
    this.handleDatabaseUpdated = (event) => {
      if (!event.detail || event.detail.collection === this.collection) this.loadItems();
    };
  }

  connectedCallback() {
    window.addEventListener("collection-manager-database-updated", this.handleDatabaseUpdated);
  }

  disconnectedCallback() {
    window.removeEventListener("collection-manager-database-updated", this.handleDatabaseUpdated);
  }

  setConfig(config) {
    const previousCollection = this.config && this.config.collection;
    const defaults = this.constructor.defaultConfig || CollectionManagerCard.getStubConfig();
    const { collection = defaults.collection, entity = defaults.entity } = config || {};
    this.config = { collection, entity };
    if (
      !/^[a-z0-9_-]{1,40}$/.test(this.config.collection) ||
      typeof this.config.entity !== "string" ||
      !this.config.entity.trim()
    ) {
      throw new Error("Bitte Sammlungsschlüssel und Einzahl gültig ausfüllen.");
    }
    this.config.entity = this.config.entity.trim();
    this.render();
    if (this.loaded && previousCollection !== this.collection) this.loadItems();
  }

  get collection() {
    return this.config.collection;
  }

  get entity() {
    return this.config.entity;
  }

  get nameLabel() {
    return `Name der ${this.entity}`;
  }

  get collectionPath() {
    return `collection_manager/collection?collection=${encodeURIComponent(this.collection)}`;
  }

  get databasePath() {
    return `collection_manager/database?collection=${encodeURIComponent(this.collection)}`;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.loaded) {
      this.loaded = true;
      this.loadItems();
    }
  }

  async loadItems() {
    const collection = this.collection;
    if (this.loading && this.loadingCollection === collection) return;
    this.loading = true;
    this.loadingCollection = collection;
    const requestId = ++this.loadRequest;
    try {
      const path = `collection_manager/collection?collection=${encodeURIComponent(collection)}`;
      const result = await this._hass.callApi("GET", path);
      if (this.collection === collection && this.loadRequest === requestId) {
        this.items = result[collection] || [];
        this.error = "";
      }
    } catch (error) {
      if (this.collection === collection && this.loadRequest === requestId) {
        this.error = "Einträge konnten nicht geladen werden. Prüfe die Integration.";
      }
    } finally {
      if (this.loadRequest === requestId) {
        this.loading = false;
        this.loadingCollection = null;
        this.render();
      }
    }
  }

  async saveItem(form) {
    const data = new FormData(form);
    const tags = String(data.get("tags") || "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const item = {
      name: data.get("name"),
      species: data.get("species"),
      location: data.get("location"),
      tags,
    };
    try {
      if (this.editingItem) {
        await this._hass.callApi("PUT", this.collectionPath, {
          ...item,
          id: this.editingItem.id,
          collection: this.collection,
        });
        this.editingItem = null;
        this.addFormOpen = false;
      } else {
        await this._hass.callApi("POST", this.collectionPath, {
          ...item,
          collection: this.collection,
        });
        this.addFormOpen = false;
      }
      await this.loadItems();
    } catch (error) {
      this.error = `${this.entity} konnte nicht gespeichert werden. Prüfe die Eingaben.`;
      this.render();
    }
  }

  matchesFilters(item) {
    const query = this.filter.toLocaleLowerCase();
    const matchesText = [item.name, item.species, item.location]
      .some((value) => (value || "").toLocaleLowerCase().includes(query));
    return matchesText && (!this.tagFilter || (item.tags || []).includes(this.tagFilter));
  }

  updateFilteredEntries() {
    let visibleCount = 0;
    this.shadowRoot.querySelectorAll(".entry").forEach((element) => {
      const item = this.items[Number(element.dataset.index)];
      const visible = Boolean(item && this.matchesFilters(item));
      element.hidden = !visible;
      if (visible) visibleCount += 1;
    });
    const empty = this.shadowRoot.querySelector(".empty");
    if (empty) empty.hidden = visibleCount > 0 || (this.loading && this.items.length === 0);
  }

  editItem(item) {
    this.editingItem = { ...item, tags: [...(item.tags || [])] };
    this.addFormOpen = true;
    this.render();
    this.shadowRoot.querySelector('[name="name"]').focus();
  }

  cancelEdit() {
    this.editingItem = null;
    this.addFormOpen = false;
    this.render();
  }

  async deleteItem(id) {
    try {
      await this._hass.callApi("DELETE", this.collectionPath, {
        id,
        collection: this.collection,
      });
      if (this.editingItem && this.editingItem.id === id) {
        this.editingItem = null;
        this.addFormOpen = false;
      }
      await this.loadItems();
    } catch (error) {
      this.error = `${this.entity} konnte nicht gelöscht werden.`;
      this.render();
    }
  }

  async exportDatabase() {
    try {
      const backup = await this._hass.callApi("GET", this.databasePath);
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `collection-manager-${this.collection}-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      this.error = "";
    } catch (error) {
      this.error = "Die Datenbank konnte nicht exportiert werden.";
      this.render();
    }
  }

  async importDatabase(file) {
    try {
      const backup = JSON.parse(await file.text());
      let entries;
      if (backup && backup.version === 3 && backup.collection === this.collection) {
        entries = backup.entries;
      } else if (
        backup &&
        backup.version === 2 &&
        backup.collections &&
        !Array.isArray(backup.collections)
      ) {
        entries = backup.collections[this.collection];
      } else if (backup && backup.version === 1 && this.collection === "plants") {
        entries = backup.plants;
      } else if (backup && backup.version === 1 && this.collection === "corals") {
        entries = backup.corals;
      }
      if (!Array.isArray(entries)) {
        throw new Error("Backup does not contain this collection");
      }

      const collectionBackup = {
        version: 3,
        collection: this.collection,
        entries,
      };
      const confirmed = window.confirm(
        `Der Import ersetzt nur die Sammlung „${this.collection}“ (${entries.length} Einträge). Andere Sammlungen bleiben unverändert. Fortfahren?`,
      );
      if (!confirmed) return;

      await this._hass.callApi("POST", this.databasePath, collectionBackup);
      this.editingItem = null;
      this.addFormOpen = false;
      this.error = "";
      window.dispatchEvent(
        new CustomEvent("collection-manager-database-updated", {
          detail: { collection: this.collection },
        }),
      );
      await this.loadItems();
    } catch (error) {
      this.error = "Import fehlgeschlagen. Prüfe die Sicherungsdatei und versuche es erneut.";
      this.render();
    }
  }

  render() {
    if (!this.shadowRoot) return;
    const activeElement = this.shadowRoot.activeElement;
    const activeControl = activeElement && activeElement.getAttribute("aria-label");
    const searchLabel = `${this.entity} suchen`;
    const selectionStart = activeControl === searchLabel ? activeElement.selectionStart : null;
    const selectionEnd = activeControl === searchLabel ? activeElement.selectionEnd : null;
    const tags = [...new Set(this.items.flatMap((item) => item.tags || []))]
      .sort(compareAlphabetically);
    if (!tags.includes(this.tagFilter)) this.tagFilter = "";
    const filtered = this.items.filter((item) => this.matchesFilters(item));

    this.shadowRoot.replaceChildren();
    const style = document.createElement("style");
    style.textContent = `
      :host {
        display: block;
        color: var(--primary-text-color, #1c1c1e);
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      ha-card {
        display: block;
        width: 100%;
        padding: 18px;
        overflow: hidden;
        border-radius: var(--ha-card-border-radius, 24px);
        background: var(--card-background-color, #fff);
        color: var(--primary-text-color, #1c1c1e);
        box-shadow: var(--ha-card-box-shadow, 0 4px 18px rgba(0, 0, 0, 0.08));
      }
      .toolbar {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: start;
        gap: 12px;
        margin-bottom: 20px;
      }
      .database-actions {
        display: flex;
        flex-wrap: wrap;
        grid-column: 1;
        grid-row: 2;
        gap: 8px;
      }
      .database-button {
        min-height: 36px;
        padding: 8px 12px;
        border: 0;
        border-radius: 999px;
        background: var(--secondary-background-color, #f2f2f7);
        color: var(--primary-color, #007aff);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .file-input { display: none; }
      .add-toggle {
        display: inline-flex;
        align-items: center;
        grid-column: 1;
        grid-row: 1;
        gap: 8px;
        min-width: 0;
        justify-self: start;
        padding: 8px 0;
        border: 0;
        background: transparent;
        color: var(--primary-color, #007aff);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
      }
      .add-toggle::before {
        display: inline-grid;
        width: 28px;
        height: 28px;
        place-items: center;
        border-radius: 50%;
        background: var(--secondary-background-color, #f2f2f7);
        content: "+";
        font-size: 20px;
        font-weight: 400;
      }
      .add-toggle[aria-expanded="true"]::before { content: "−"; }
      .edit-toggle { position: relative; display: inline-flex; align-items: center;
        grid-column: 2; grid-row: 1; justify-self: end;
        width: 38px; height: 22px; cursor: pointer; }
      .edit-toggle input {
        appearance: none;
        position: relative;
        width: 38px;
        height: 22px;
        min-height: 22px;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 999px;
        background: var(--secondary-text-color, #8e8e93);
        cursor: pointer;
        transition: background 180ms ease;
      }
      .edit-toggle input::before {
        position: absolute;
        top: 3px;
        left: 3px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
        content: "";
        transition: transform 180ms ease;
      }
      .edit-toggle input:checked { background: var(--primary-color, #007aff); }
      .edit-toggle input:checked::before { transform: translateX(16px); }
      .edit-toggle input:focus-visible { outline: 2px solid var(--primary-color, #007aff); }
      .edit-toggle svg {
        position: absolute;
        top: 6px;
        left: 6px;
        width: 10px;
        height: 10px;
        fill: var(--secondary-text-color, #8e8e93);
        pointer-events: none;
        transition: transform 180ms ease, fill 180ms ease;
      }
      .edit-toggle input:checked + svg {
        transform: translateX(16px);
        fill: var(--primary-color, #007aff);
      }
      form, .filters { display: grid; gap: 10px; }
      .filters { margin-top: 16px; }
      input, button, select {
        box-sizing: border-box;
        min-height: 44px;
        padding: 10px 12px;
        border: 1px solid transparent;
        border-radius: 12px;
        background: var(--secondary-background-color, #f2f2f7);
        color: var(--primary-text-color, #1c1c1e);
        font: inherit;
        font-size: 15px;
      }
      input:focus, select:focus {
        border-color: var(--primary-color, #007aff);
        outline: 2px solid color-mix(in srgb, var(--primary-color, #007aff) 22%, transparent);
      }
      .entry {
        margin-top: 12px;
        padding: 14px;
        border: 1px solid var(--divider-color, rgba(60, 60, 67, 0.12));
        border-radius: 16px;
        background: var(--secondary-background-color, #f2f2f7);
      }
      .entry, .entry * {
        -webkit-user-select: text;
        user-select: text;
      }
      .entry[hidden], .empty[hidden] { display: none; }
      .entry strong { font-size: 16px; font-weight: 600; }
      .actions { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
      .icon-button {
        display: inline-grid;
        width: 40px;
        min-width: 40px;
        min-height: 40px;
        padding: 9px;
        place-items: center;
        border: 0;
        border-radius: 50%;
        background: var(--card-background-color, #fff);
        color: var(--primary-color, #007aff);
        cursor: pointer;
      }
      .icon-button.delete-button { color: var(--error-color, #ff3b30); }
      .icon-button svg { width: 20px; height: 20px; fill: currentColor; }
      .meta, .tags { color: var(--secondary-text-color, #8e8e93); font-size: 14px; }
      .tag {
        display: inline-block;
        margin: 6px 6px 0 0;
        padding: 5px 10px;
        border-radius: 999px;
        background: var(--card-background-color, #fff);
        color: var(--secondary-text-color, #8e8e93);
        font-size: 12px;
      }
      .plant-form button[type="submit"] {
        border: 0;
        background: var(--primary-color, #007aff);
        color: #fff;
        font-weight: 600;
      }
      .plant-form button[type="button"] {
        border: 0;
        background: transparent;
        color: var(--primary-color, #007aff);
      }
      .error {
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--secondary-background-color, #f2f2f7);
        color: var(--error-color, #ff3b30);
      }
    `;
    this.shadowRoot.append(style);

    const card = document.createElement("ha-card");

    const toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    if (this.editMode) {
      const addToggle = document.createElement("button");
      addToggle.type = "button";
      addToggle.className = "add-toggle";
      addToggle.textContent = this.editingItem
        ? "Bearbeitung abbrechen"
        : `${this.entity} hinzufügen`;
      addToggle.setAttribute("aria-expanded", String(this.addFormOpen));
      addToggle.addEventListener("click", () => {
        if (this.editingItem) {
          this.cancelEdit();
          return;
        }
        this.addFormOpen = !this.addFormOpen;
        this.render();
      });
      toolbar.append(addToggle);

      const databaseActions = document.createElement("div");
      databaseActions.className = "database-actions";
      const exportButton = document.createElement("button");
      exportButton.type = "button";
      exportButton.className = "database-button";
      exportButton.textContent = "Exportieren";
      exportButton.setAttribute("aria-label", "Datenbank exportieren");
      exportButton.addEventListener("click", () => this.exportDatabase());

      const importButton = document.createElement("button");
      importButton.type = "button";
      importButton.className = "database-button";
      importButton.textContent = "Importieren";
      importButton.setAttribute("aria-label", "Datenbank importieren");
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = ".json,application/json";
      fileInput.className = "file-input";
      fileInput.setAttribute("aria-label", "Sicherungsdatei auswählen");
      fileInput.addEventListener("change", () => {
        const [file] = fileInput.files;
        fileInput.value = "";
        if (file) this.importDatabase(file);
      });
      importButton.addEventListener("click", () => fileInput.click());
      databaseActions.append(exportButton, importButton, fileInput);
      toolbar.append(databaseActions);
    }
    const editLabel = document.createElement("label");
    editLabel.className = "edit-toggle";
    const editToggle = document.createElement("input");
    editToggle.type = "checkbox";
    editToggle.setAttribute("role", "switch");
    editToggle.checked = this.editMode;
    editToggle.setAttribute("aria-label", "Bearbeiten");
    editToggle.title = "Bearbeiten";
    editToggle.addEventListener("change", () => {
      this.editMode = editToggle.checked;
      if (!this.editMode) {
        this.editingItem = null;
        this.addFormOpen = false;
      }
      this.render();
    });
    const editIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    editIcon.setAttribute("viewBox", "0 0 24 24");
    editIcon.setAttribute("aria-hidden", "true");
    const editPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    editPath.setAttribute(
      "d",
      "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1 1 0 0 0 0-1.42l-2.5-2.5a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 2-1.66z",
    );
    editIcon.append(editPath);
    editLabel.append(editToggle, editIcon);
    toolbar.append(editLabel);
    card.append(toolbar);

    if (this.editMode && this.addFormOpen) {
      const form = document.createElement("form");
      form.className = "plant-form";
      form.innerHTML = `
        <input name="name" aria-label="${this.nameLabel}" placeholder="${this.nameLabel}" required>
        <input name="species" aria-label="Art" placeholder="Art (optional)">
        <input name="location" aria-label="Standort" placeholder="Standort (optional)">
        <input name="tags" aria-label="Tags" placeholder="Tags, durch Kommas getrennt">
        <button type="submit">${this.editingItem ? "Änderungen speichern" : `${this.entity} hinzufügen`}</button>
      `;
      if (this.editingItem) {
        form.elements.namedItem("name").value = this.editingItem.name;
        form.elements.namedItem("species").value = this.editingItem.species || "";
        form.elements.namedItem("location").value = this.editingItem.location || "";
        form.elements.namedItem("tags").value = [...(this.editingItem.tags || [])]
          .sort(compareAlphabetically)
          .join(", ");
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Abbrechen";
        cancel.addEventListener("click", () => this.cancelEdit());
        form.append(cancel);
      }
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        this.saveItem(form);
      });
      card.append(form);
    }

    const filters = document.createElement("div");
    filters.className = "filters";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = `Name, Art oder Standort suchen`;
    search.setAttribute("aria-label", searchLabel);
    search.value = this.filter;
    search.addEventListener("input", () => {
      this.filter = search.value;
      this.updateFilteredEntries();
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
    if (this.loading && this.items.length === 0) {
      const loading = document.createElement("p");
      loading.textContent = "Einträge werden geladen…";
      card.append(loading);
    }
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Keine Einträge für diesen Filter gefunden.";
    empty.hidden = filtered.length > 0 || (this.loading && this.items.length === 0);
    card.append(empty);
    this.items
      .map((entry, index) => ({ entry, index }))
      .sort((first, second) => compareAlphabetically(first.entry.name, second.entry.name))
      .forEach(({ entry, index }) => {
      const item = document.createElement("section");
      item.className = "entry";
      item.dataset.index = String(index);
      item.hidden = !this.matchesFilters(entry);
      const name = document.createElement("strong");
      name.textContent = entry.name;
      item.append(name);
      const details = [entry.species, entry.location].filter(Boolean).join(" · ");
      if (details) {
        const meta = document.createElement("div");
        meta.className = "meta";
        meta.textContent = details;
        item.append(meta);
      }
      const tagList = document.createElement("div");
      tagList.className = "tags";
      [...(entry.tags || [])].sort(compareAlphabetically).forEach((tag) => {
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
        edit.setAttribute("aria-label", `${entry.name} bearbeiten`);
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
        edit.addEventListener("click", () => this.editItem(entry));
        actions.append(edit);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "icon-button";
        remove.setAttribute("aria-label", `${entry.name} löschen`);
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
        remove.addEventListener("click", () => this.deleteItem(entry.id));
        actions.append(remove);
        item.append(actions);
      }
      card.append(item);
      });
    this.shadowRoot.append(card);
    if (activeControl === searchLabel) {
      const nextSearch = this.shadowRoot.querySelector(`[aria-label="${searchLabel}"]`);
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

class CollectionManagerCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.config = CollectionManagerCard.getStubConfig();
  }

  setConfig(config) {
    const defaults = CollectionManagerCard.getStubConfig();
    const { collection = defaults.collection, entity = defaults.entity } = config || {};
    this.config = { collection, entity };
    this.render();
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; color: var(--primary-text-color); }
        label { display: grid; gap: 6px; margin: 12px 0; font-size: 14px; }
        input { box-sizing: border-box; min-height: 42px; padding: 8px 10px;
          border: 1px solid var(--divider-color); border-radius: 8px;
          background: var(--card-background-color); color: var(--primary-text-color);
          font: inherit; }
        p { color: var(--secondary-text-color); font-size: 13px; }
        .error { color: var(--error-color); }
      </style>
      <p>Der Sammlungsschlüssel speichert die Einträge getrennt. Derselbe Schlüssel
        in mehreren Karten zeigt dieselbe Sammlung.</p>
      <label>Sammlungsschlüssel
        <input name="collection" autocomplete="off" required>
      </label>
      <label>Eintrag (Einzahl)
        <input name="entity" autocomplete="off" required>
      </label>
      <p class="error" aria-live="polite"></p>
    `;

    for (const field of ["collection", "entity"]) {
      const input = this.shadowRoot.querySelector(`[name="${field}"]`);
      input.value = this.config[field] || "";
      input.addEventListener("input", () => {
        this.config[field] = input.value.trim();
        this.updateConfig(false);
      });
      input.addEventListener("change", () => this.updateConfig(true));
    }
  }

  updateConfig(dispatch) {
    const collectionIsValid = /^[a-z0-9_-]{1,40}$/.test(this.config.collection);
    const entityIsValid = Boolean(this.config.entity);
    const error = this.shadowRoot.querySelector(".error");
    error.textContent = collectionIsValid
      ? entityIsValid ? "" : "Die Einzahl muss ausgefüllt sein."
      : "Der Schlüssel darf 1–40 Kleinbuchstaben, Zahlen, _ oder - enthalten.";

    if (dispatch && collectionIsValid && entityIsValid) {
      this.dispatchEvent(new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: { ...this.config } },
      }));
    }
  }
}

class PlantManagerCard extends CollectionManagerCard {}
PlantManagerCard.defaultConfig = {
  collection: "plants",
  entity: "Pflanze",
};

class CoralManagerCard extends CollectionManagerCard {}
CoralManagerCard.defaultConfig = {
  collection: "corals",
  entity: "Koralle",
};

customElements.define("collection-manager-card-editor", CollectionManagerCardEditor);
customElements.define("collection-manager-card", CollectionManagerCard);
customElements.define("plant-manager-card", PlantManagerCard);
customElements.define("coral-manager-card", CoralManagerCard);

window.customCards = window.customCards || [];
window.customCards.push(
  {
    type: "collection-manager-card",
    name: "Collection Manager",
    description: "Manage a configurable collection with tags and filters.",
  },
);
