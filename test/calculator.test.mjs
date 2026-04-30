import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.match(/<script>\s*([\s\S]*?)\s*<\/script>\s*<\/body>/)[1];

const secondsPerYear = 86400 * 365;
const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const percent = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});

const sliderDefaults = {
  agents: { min: "1", max: "100", value: "1" },
  "sub-agents": { min: "0", max: "10", value: "1" },
  tokens: { min: "10", max: "1000", step: "0.1", value: "47" },
  "input-price": { min: "0", max: "30", step: "0.01", value: "5" },
  "output-price": { min: "0", max: "100", step: "0.01", value: "25" },
  ratio: { min: "1", max: "20", value: "10" },
  cached: { min: "0", max: "100", value: "50" },
  savings: { min: "0", max: "100", step: "0.1", value: "90" },
};

const expectedPresetKeys = ["opus", "sonnet", "gpt", "gemini", "kimi", "qwen", "deepseek"];
const renderedPresetKeys = [...html.matchAll(/data-preset="([^"]+)"/g)].map((match) => match[1]);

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
  let textContent = "";
  let value = attrs.value;

  function coerceValue(nextValue) {
    if (!attrs.step || attrs.step === "any") return String(nextValue);

    const step = Number(attrs.step);
    const min = Number(attrs.min ?? 0);
    const numericValue = Number(nextValue);
    if (!Number.isFinite(step) || !Number.isFinite(numericValue)) return String(nextValue);

    const rounded = min + Math.round((numericValue - min) / step) * step;
    return String(Number(rounded.toFixed(12)));
  }

  return {
    id,
    ...attrs,
    get value() {
      return value;
    },
    set value(nextValue) {
      value = coerceValue(nextValue);
    },
    get textContent() {
      return textContent;
    },
    set textContent(value) {
      textContent = String(value);
    },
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

  const presetButtons = renderedPresetKeys.map((preset) =>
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

function formatTokens(millions) {
  return `${decimal.format(millions)}M`;
}

function formatPercent(value) {
  return `${percent.format(value)}%`;
}

function expectedValues({
  agents,
  subAgents,
  tokens,
  inPrice,
  outPrice,
  ratio,
  cachedPct,
  savingsPct,
}) {
  const outputM = (tokens * secondsPerYear) / 1_000_000;
  const inputM = outputM * ratio;
  const totalM = inputM + outputM;
  const cached = cachedPct / 100;
  const savings = savingsPct / 100;

  const uncachedInputCost = inputM * (1 - cached) * inPrice;
  const cachedInputCost = inputM * cached * inPrice * (1 - savings);
  const outputCost = outputM * outPrice;
  const perAgent = uncachedInputCost + cachedInputCost + outputCost;
  const teamFactor = 1 + subAgents;
  const annualCost = perAgent * agents * teamFactor;

  return {
    costDisplay:
      annualCost >= 1_000_000 ? compactCurrency.format(annualCost) : currency.format(annualCost),
    ratioLabel: `(${ratio} : 1)`,
    inputTokens: formatTokens(inputM),
    outputTokens: formatTokens(outputM),
    totalTokens: formatTokens(totalM),
    uncachedLabel: cachedPct < 100 ? `(${formatPercent(100 - cachedPct)})` : "",
    cachedLabel:
      cachedPct > 0 ? `(${formatPercent(cachedPct)}, ${formatPercent(savingsPct)} off)` : "",
    uncachedCost: compactCurrency.format(uncachedInputCost),
    cachedCost: compactCurrency.format(cachedInputCost),
    outputCost: compactCurrency.format(outputCost),
    perAgent: compactCurrency.format(perAgent),
    annual: compactCurrency.format(annualCost),
    multiplier:
      `${compactCurrency.format(perAgent)} × ${agents} agent${agents === 1 ? "" : "s"} × ${teamFactor}` +
      ` (1 + ${subAgents} sub-agent${subAgents === 1 ? "" : "s"})`,
  };
}

function assertMath(elements, inputs) {
  const expected = expectedValues(inputs);

  assert.equal(elements["cost-display"].textContent, expected.costDisplay);
  assert.equal(elements["bd-ratio-label"].textContent, expected.ratioLabel);
  assert.equal(elements["bd-input-tokens"].textContent, expected.inputTokens);
  assert.equal(elements["bd-output-tokens"].textContent, expected.outputTokens);
  assert.equal(elements["bd-total-tokens"].textContent, expected.totalTokens);
  assert.equal(elements["bd-uncached-label"].textContent, expected.uncachedLabel);
  assert.equal(elements["bd-cached-label"].textContent, expected.cachedLabel);
  assert.equal(elements["bd-uncached"].textContent, expected.uncachedCost);
  assert.equal(elements["bd-cached"].textContent, expected.cachedCost);
  assert.equal(elements["bd-output-cost"].textContent, expected.outputCost);
  assert.equal(elements["bd-per-agent"].textContent, expected.perAgent);
  assert.equal(elements["bd-mult-label"].textContent, expected.multiplier);
  assert.equal(elements["bd-annual"].textContent, expected.annual);
}

function updateCalculator(elements, values) {
  for (const [id, value] of Object.entries(values)) {
    elements[id].value = String(value);
  }
  elements.agents.listeners.input[0]();
}

test("derives default annual cost from output tokens per second", () => {
  const { elements } = loadCalculator();

  assertMath(elements, {
    agents: 1,
    subAgents: 1,
    tokens: 47,
    inPrice: 5,
    outPrice: 25,
    ratio: 10,
    cachedPct: 50,
    savingsPct: 90,
  });
});

test("calculates every breakdown row for a non-default scenario", () => {
  const { elements } = loadCalculator();
  const inputs = {
    agents: 7,
    subAgents: 3,
    tokens: 123,
    inPrice: 4.2,
    outPrice: 17.5,
    ratio: 6,
    cachedPct: 35,
    savingsPct: 62.5,
  };

  updateCalculator(elements, {
    agents: inputs.agents,
    "sub-agents": inputs.subAgents,
    tokens: inputs.tokens,
    "input-price": inputs.inPrice,
    "output-price": inputs.outPrice,
    ratio: inputs.ratio,
    cached: inputs.cachedPct,
    savings: inputs.savingsPct,
  });

  assertMath(elements, inputs);
});

test("calculates cache boundary cases", () => {
  const { elements } = loadCalculator();

  updateCalculator(elements, {
    agents: 2,
    "sub-agents": 0,
    tokens: 40,
    "input-price": 8,
    "output-price": 20,
    ratio: 4,
    cached: 0,
    savings: 90,
  });
  assertMath(elements, {
    agents: 2,
    subAgents: 0,
    tokens: 40,
    inPrice: 8,
    outPrice: 20,
    ratio: 4,
    cachedPct: 0,
    savingsPct: 90,
  });

  updateCalculator(elements, {
    cached: 100,
    savings: 100,
  });
  assertMath(elements, {
    agents: 2,
    subAgents: 0,
    tokens: 40,
    inPrice: 8,
    outPrice: 20,
    ratio: 4,
    cachedPct: 100,
    savingsPct: 100,
  });
});

test("renders a model button for every supported preset", () => {
  assert.deepEqual(renderedPresetKeys, expectedPresetKeys);
});

test("presets apply their pricing and recalculate annual cost", () => {
  const { elements, presetButtons } = loadCalculator();
  const presets = {
    opus: { inPrice: 5, outPrice: 25, tokens: 47, savingsPct: 90 },
    sonnet: { inPrice: 3, outPrice: 15, tokens: 51.5, savingsPct: 90 },
    gpt: { inPrice: 2.5, outPrice: 15, tokens: 76.6, savingsPct: 90 },
    gemini: { inPrice: 2, outPrice: 12, tokens: 121.4, savingsPct: 90 },
    kimi: { inPrice: 0.6, outPrice: 3, tokens: 35.7, savingsPct: 83.3 },
    qwen: { inPrice: 0.3, outPrice: 1.5, tokens: 147.9, savingsPct: 0 },
    deepseek: { inPrice: 0.14, outPrice: 0.28, tokens: 83.6, savingsPct: 98 },
  };

  for (const [preset, values] of Object.entries(presets)) {
    const button = presetButtons.find((candidate) => candidate.dataset.preset === preset);
    assert.ok(button, `Missing button for ${preset}`);

    button.listeners.click[0]();

    assertMath(elements, {
      agents: 1,
      subAgents: 1,
      tokens: values.tokens,
      inPrice: values.inPrice,
      outPrice: values.outPrice,
      ratio: 10,
      cachedPct: 50,
      savingsPct: values.savingsPct,
    });
    assert.equal(elements["input-price-value"].textContent, `$${values.inPrice.toFixed(2)}`);
    assert.equal(elements["output-price-value"].textContent, `$${values.outPrice.toFixed(2)}`);
    assert.equal(elements["tokens-value"].textContent, String(values.tokens));
    assert.equal(elements["savings-value"].textContent, formatPercent(values.savingsPct));
    assert.equal(button.attributes["aria-pressed"], "true");
  }
});
