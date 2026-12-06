import { EventBus } from "./eventBus.js";

const ROUTE_KEY = "oneSourceRoute";

export class Router {
  constructor() {
    this.currentScreen = null;
    this.currentTopicId = null;
    this.screens = new Map();
    window.addEventListener("popstate", ({ state }) => {
      const route = state?.[ROUTE_KEY];
      if (!route || !this.screens.has(route.name)) {
        this.navigate("home", { record: false, restore: true });
        return;
      }

      this.display(route.name, route.topicId, true);
    });
  }

  register(name, element) {
    if (!element) {
      throw new Error(`Router cannot register missing screen "${name}"`);
    }

    this.screens.set(name, element);
  }

  navigate(name, { record = true, topicId = null, restore = false } = {}) {
    if (!this.screens.has(name)) {
      console.error(`Router screen "${name}" was not registered`);
      return false;
    }

    const changed = name !== this.currentScreen || topicId !== this.currentTopicId;
    const previous = window.history.state?.[ROUTE_KEY];
    const push = record && this.currentScreen && changed;
    const route = {
      name,
      topicId,
      depth: (previous?.depth ?? 0) + (push ? 1 : 0),
      previousScreen: push ? this.currentScreen : previous?.previousScreen ?? null,
    };

    if (changed || !previous) {
      const state = { ...window.history.state, [ROUTE_KEY]: route };
      if (push) {
        window.history.pushState(state, "");
      } else {
        window.history.replaceState(state, "");
      }
    }

    this.display(name, topicId, restore);
    return true;
  }

  display(name, topicId, restore) {
    if (restore && name === this.currentScreen && topicId === this.currentTopicId) {
      return;
    }

    this.screens.forEach((element, screenName) => {
      element.classList.toggle("active", screenName === name);
    });

    this.currentScreen = name;
    this.currentTopicId = topicId;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    EventBus.emit("route:change", { name, topicId, restore });
  }

  backToLibrary() {
    if (window.history.state?.[ROUTE_KEY]?.previousScreen === "library") {
      window.history.back();
      return true;
    }

    return false;
  }

  backToHome() {
    const depth = window.history.state?.[ROUTE_KEY]?.depth;
    if (depth > 0) {
      window.history.go(-depth);
      return true;
    }

    return false;
  }
}
