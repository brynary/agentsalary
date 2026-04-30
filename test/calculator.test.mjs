import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.match(/<script>\s*([\s\S]*?)\s*<\/script>\s*<\/body>/)[1];

const sliderDefaults = {
  agents: { min: "1", max: "100", value: "1" },
  "sub-agents": { min: "0", max: "10", value: "1" },
  tokens: { min: "10", max: "1000", value: "25" },
  "input-price": { min: "0", max: "30", value: "5" },
  "output-price": { min: "0", max: "100", value: "25" },
  ratio: { min: "1", max: "20", value: "10" },
  cached: { min: "0", max: "100", value: "50" },
  savings: { min: "0", max: "100", value: "90" },
};

const outputIds = [
  "cost-display",
  "agents-value",
  "sub-agents-value",
  "tokens-value",
  "input-price-value",
  "output-price-value",
  "ratio-value",
  "cached-value",
  "savings-value",
  "ctx-agents",
  "ctx-agent-word",
  "ctx-sub-agents",
  "ctx-sub-agent-word",
  "ctx-tokens",
  "bd-ratio-label",
  "bd-input-tokens",
  "bd-output-tokens",
  "bd-total-tokens",
  "bd-uncached-label",
  "bd-cached-label",
  "bd-uncached",
  "bd-cached",
  "bd-output-cost",
  "bd-per-agent",
  "bd-mult-label",
  "bd-annual",
  "reset",
];

function createElement(id, attrs = {}) {
  return {
    id,
    ...attrs,
    textContent: "",
    attributes: {},
    listeners: {},
    style: {
      values: {},
      setProperty(name, value) {
        this.values[name] = value;
      },
    },
    addEventListener(event, handler) {
      this.listeners[event] ||= [];
      this.listeners[event].push(handler);
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
}

function loadCalculator() {
  const elements = {};

  for (const [id, attrs] of Object.entries(sliderDefaults)) {
    elements[id] = createElement(id, attrs);
  }

  for (const id of outputIds) {
    elements[id] ||= createElement(id);
  }

  const presetButtons = ["opus", "sonnet", "gpt", "gemini", "kimi"].map((preset) =>
    createElement(`preset-${preset}`, { dataset: { preset } }),
  );

  const location = { search: "", pathname: "/index.html", hash: "" };
  const context = vm.createContext({
    console,
    Intl,
    URLSearchParams,
    document: {
      getElementById(id) {
        assert.ok(elements[id], `Missing test element for #${id}`);
        return elements[id];
      },
      querySelectorAll(selector) {
        assert.equal(selector, "[data-preset]");
        return presetButtons;
      },
    },
    history: {
      replaceState(_state, _title, url) {
        location.lastUrl = url;
      },
    },
    window: { location },
  });

  vm.runInContext(script, context, { filename: "index.html" });

  return { elements, presetButtons };
}

test("derives annual token volume from output tokens per second", () => {
  const { elements } = loadCalculator();

  assert.equal(elements["bd-output-tokens"].textContent, "788.4M");
  assert.equal(elements["bd-input-tokens"].textContent, "7,884.0M");
  assert.equal(elements["bd-total-tokens"].textContent, "8,672.4M");
  assert.equal(elements["cost-display"].textContent, "$82,782");
});

test("Kimi K2.5 preset applies its official cache-hit rate", () => {
  const { elements, presetButtons } = loadCalculator();
  const kimi = presetButtons.find((button) => button.dataset.preset === "kimi");

  kimi.listeners.click[0]();

  assert.equal(elements["input-price-value"].textContent, "$0.60");
  assert.equal(elements["output-price-value"].textContent, "$3.00");
  assert.equal(elements["savings-value"].textContent, "83.3%");
  assert.equal(elements["bd-cached-label"].textContent, "(50%, 83.3% off)");
  assert.equal(elements["cost-display"].textContent, "$20,498");
});
