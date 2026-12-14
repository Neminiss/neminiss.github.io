/* =========================================================
   AI API Token Cost Calculator — calculation engine
   Pure functions, no DOM. Unit-tested headlessly.
   Prices: provider public pricing pages, verified 2026-12-14.
   All prices are USD per 1,000,000 tokens (standard tier,
   prompts within the base context window).
   ========================================================= */
(function (root) {
  "use strict";

  var PRICES_VERIFIED = "2026-12-14";

  var CATALOG = [
    // ---------- OpenAI ----------
    {
      id: "gpt-6.3-astra", provider: "OpenAI", name: "GPT-6.3 Astra",
      input: 8.0, cached: 0.4, output: 40.0, cacheWrite: 10.0,
      context: "400K", note: "Flagship reasoning model. Reasoning tokens bill as output.", badge: "current"
    },
    {
      id: "gpt-6.2-sol", provider: "OpenAI", name: "GPT-6.2 Sol",
      input: 2.0, cached: 0.1, output: 10.0, cacheWrite: 2.5,
      context: "400K", note: "Balanced flagship: frontier quality at mid-tier price.", badge: "current"
    },
    {
      id: "gpt-6.1-terra", provider: "OpenAI", name: "GPT-6.1 Terra",
      input: 1.0, cached: 0.05, output: 5.0, cacheWrite: 1.25,
      context: "400K", note: "High-volume workhorse for agents and chat.", badge: "current"
    },
    {
      id: "gpt-6-luna", provider: "OpenAI", name: "GPT-6 Luna",
      input: 0.1, cached: 0.01, output: 0.5, cacheWrite: 0.125,
      context: "400K", note: "Cheapest GPT-6 model: classification, extraction, routing.", badge: "current"
    },
    {
      id: "gpt-4.1", provider: "OpenAI", name: "GPT-4.1",
      input: 2.0, cached: 0.5, output: 8.0, cacheWrite: null,
      context: "1M", note: "Legacy model, retiring January 14, 2027.", badge: "legacy"
    },
    {
      id: "gpt-4o", provider: "OpenAI", name: "GPT-4o",
      input: 2.5, cached: 1.25, output: 10.0, cacheWrite: null,
      context: "128K", note: "Legacy multimodal model, retiring January 14, 2027.", badge: "legacy"
    },
    {
      id: "gpt-4o-mini", provider: "OpenAI", name: "GPT-4o mini",
      input: 0.15, cached: 0.075, output: 0.6, cacheWrite: null,
      context: "128K", note: "Legacy small model still widely used in production.", badge: "legacy"
    },

    // ---------- Anthropic ----------
    {
      id: "claude-fable-5.2", provider: "Anthropic", name: "Claude Fable 5.2",
      input: 8.0, cached: 0.2, output: 40.0, cacheWrite: 10.0,
      context: "200K", note: "Top-end reasoning and long-horizon agentic work.", badge: "current"
    },
    {
      id: "claude-opus-5.5", provider: "Anthropic", name: "Claude Opus 5.5",
      input: 4.0, cached: 0.2, output: 20.0, cacheWrite: 5.0,
      context: "200K", note: "Long-running agentic coding and knowledge work.", badge: "current"
    },
    {
      id: "claude-sonnet-5.5", provider: "Anthropic", name: "Claude Sonnet 5.5",
      input: 2.0, cached: 0.1, output: 10.0, cacheWrite: 2.5,
      context: "200K", note: "Best mix of speed and intelligence for most products.", badge: "current"
    },
    {
      id: "claude-haiku-5.5", provider: "Anthropic", name: "Claude Haiku 5.5",
      input: 0.1, cached: 0.01, output: 0.5, cacheWrite: 0.125,
      context: "200K", note: "Cheapest Claude. Prompts over 100K tokens cost 5× more.",
      badge: "current",
      tiers: { threshold: 100000, input: 0.5, cached: 0.05, output: 2.5, cacheWrite: 0.625 }
    },
    {
      id: "claude-opus-4.8", provider: "Anthropic", name: "Claude Opus 4.8",
      input: 5.0, cached: 0.5, output: 25.0, cacheWrite: 6.25,
      context: "200K", note: "Previous-generation Opus, still available.", badge: "current"
    },
    {
      id: "claude-sonnet-4.5", provider: "Anthropic", name: "Claude Sonnet 4.5",
      input: 3.0, cached: 0.3, output: 15.0, cacheWrite: 3.75,
      context: "200K", note: "Older tokenizer bills ~30% fewer tokens than Claude 4.7+.", badge: "legacy"
    },
    {
      id: "claude-haiku-4.5", provider: "Anthropic", name: "Claude Haiku 4.5",
      input: 1.0, cached: 0.1, output: 5.0, cacheWrite: 1.25,
      context: "200K", note: "Legacy high-volume model.", badge: "legacy"
    },

    // ---------- Google ----------
    {
      id: "gemini-4-carbon", provider: "Google", name: "Gemini 4 Carbon",
      input: 4.0, cached: 0.2, output: 20.0, cacheWrite: null,
      context: "1M", note: "Most capable Gemini reasoning model. Implicit caching only.", badge: "current"
    },
    {
      id: "gemini-4-neon", provider: "Google", name: "Gemini 4 Neon",
      input: 3.0, cached: 0.15, output: 15.0, cacheWrite: null,
      context: "1M", note: "Frontier intelligence with 1M-token context.", badge: "current"
    },
    {
      id: "gemini-4-hydrogen", provider: "Google", name: "Gemini 4 Hydrogen",
      input: 1.5, cached: 0.075, output: 7.5, cacheWrite: null,
      context: "1M", note: "Everyday coding and agentic workflows at mid price.", badge: "current"
    },
    {
      id: "gemini-3.8-flash", provider: "Google", name: "Gemini 3.8 Flash",
      input: 0.75, cached: 0.075, output: 3.75, cacheWrite: null,
      context: "1M", note: "Introductory price through Dec 31, 2026 — doubles to $1.50 / $7.50 on Jan 1, 2027.",
      badge: "current", priceChange: "2× from 2027-01-01"
    },
    {
      id: "gemini-3.1-pro", provider: "Google", name: "Gemini 3.1 Pro (preview)",
      input: 2.0, cached: 0.2, output: 12.0, cacheWrite: null,
      context: "2M", note: "Prompts over 200K tokens are billed at $4.00 in / $18.00 out.", badge: "current"
    },
    {
      id: "gemini-3.5-flash-lite", provider: "Google", name: "Gemini 3.5 Flash Lite",
      input: 0.3, cached: 0.03, output: 2.5, cacheWrite: null,
      context: "1M", note: "Low-cost Flash tier for high-volume tasks.", badge: "current"
    },
    {
      id: "gemini-3-flash", provider: "Google", name: "Gemini 3 Flash (preview)",
      input: 0.5, cached: 0.05, output: 3.0, cacheWrite: null,
      context: "1M", note: "Legacy preview Flash model.", badge: "legacy"
    }
  ];

  function clampNumber(value, min, max, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) n = fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function getModel(id) {
    for (var i = 0; i < CATALOG.length; i++) {
      if (CATALOG[i].id === id) return CATALOG[i];
    }
    return null;
  }

  /* Prices that apply to one request, given its input size (tiered models). */
  function shortCount(n) {
    if (n >= 1000000) return Math.round(n / 100000) / 10 + "M";
    if (n >= 1000) return Math.round(n / 1000) + "K";
    return String(n);
  }

  function priceFor(model, inputTokens) {
    if (model.tiers && inputTokens > model.tiers.threshold) {
      return {
        input: model.tiers.input,
        cached: model.tiers.cached,
        output: model.tiers.output,
        cacheWrite: model.tiers.cacheWrite,
        tier: "over " + shortCount(model.tiers.threshold) + " input tokens"
      };
    }
    return { input: model.input, cached: model.cached, output: model.output, cacheWrite: model.cacheWrite, tier: "standard" };
  }

  /**
   * Cost of a single request.
   * opts: { inputTokens, outputTokens, cacheHitRate (0-1), batch (bool) }
   */
  function requestCost(model, opts) {
    opts = opts || {};
    var inputTokens = clampNumber(opts.inputTokens, 0, 1e9, 1000);
    var outputTokens = clampNumber(opts.outputTokens, 0, 1e9, 500);
    var hitRate = clampNumber(opts.cacheHitRate, 0, 1, 0);
    var batch = !!opts.batch;
    var p = priceFor(model, inputTokens);

    var cachedTokens = inputTokens * hitRate;
    var freshTokens = inputTokens - cachedTokens;

    var discount = batch ? 0.5 : 1;
    var freshCost = (freshTokens * p.input * discount) / 1e6;
    var cachedCost = (cachedTokens * p.cached * discount) / 1e6;
    var outputCost = (outputTokens * p.output * discount) / 1e6;
    var total = freshCost + cachedCost + outputCost;

    var noCacheTotal = (inputTokens * p.input * discount) / 1e6 + outputCost;
    var cacheSavings = noCacheTotal - total;

    return {
      total: total,
      freshCost: freshCost,
      cachedCost: cachedCost,
      outputCost: outputCost,
      noCacheTotal: noCacheTotal,
      cacheSavings: cacheSavings,
      cachedTokens: cachedTokens,
      freshTokens: freshTokens,
      prices: p
    };
  }

  /**
   * Full scenario: per-request, monthly, annual, and a comparison across models.
   * opts: { inputTokens, outputTokens, cacheHitRate, requestsPerDay, daysPerMonth, batch }
   */
  function scenario(opts) {
    opts = opts || {};
    var requestsPerDay = clampNumber(opts.requestsPerDay, 0, 1e8, 1000);
    var daysPerMonth = clampNumber(opts.daysPerMonth, 1, 31, 30);
    var monthlyRequests = requestsPerDay * daysPerMonth;
    var base = {
      inputTokens: clampNumber(opts.inputTokens, 0, 1e9, 1000),
      outputTokens: clampNumber(opts.outputTokens, 0, 1e9, 500),
      cacheHitRate: clampNumber(opts.cacheHitRate, 0, 1, 0),
      batch: !!opts.batch
    };

    var rows = CATALOG.map(function (model) {
      var rc = requestCost(model, base);
      var monthly = rc.total * monthlyRequests;
      return {
        id: model.id,
        provider: model.provider,
        name: model.name,
        input: model.input,
        output: model.output,
        badge: model.badge,
        perRequest: rc.total,
        monthly: monthly,
        annual: monthly * 12,
        monthlyNoCache: rc.noCacheTotal * monthlyRequests,
        cacheSavingsMonthly: rc.cacheSavings * monthlyRequests,
        tier: rc.prices.tier
      };
    });

    rows.sort(function (a, b) { return a.monthly - b.monthly; });

    var cheapest = rows[0];
    var mostExpensive = rows[rows.length - 1];

    return {
      monthlyRequests: monthlyRequests,
      rows: rows,
      cheapest: cheapest,
      mostExpensive: mostExpensive
    };
  }

  var api = {
    PRICES_VERIFIED: PRICES_VERIFIED,
    CATALOG: CATALOG,
    getModel: getModel,
    priceFor: priceFor,
    requestCost: requestCost,
    scenario: scenario,
    clampNumber: clampNumber
  };

  root.AITokenCost = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
