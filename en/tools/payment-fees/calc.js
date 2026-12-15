/* =========================================================
   Payment Processor Fee Calculator — calculation engine
   Pure functions, no DOM. Unit-tested headlessly.
   Rates: provider pricing pages + fee guides, verified 2026-12-15.
   All rates are US-account, USD, standard published pricing.
   ========================================================= */
(function (root) {
  "use strict";

  var RATES_VERIFIED = "2026-12-15";

  /* Each platform is a function of the workload shares:
     intl   — share of sales paid with a card issued outside the US
     wallet — share of sales paid from a PayPal wallet (PayPal/Venmo)
     subs   — share of sales that are recurring subscriptions */
  var PLATFORMS = [
    {
      id: "stripe",
      name: "Stripe",
      provider: "Stripe",
      kind: "Processor",
      tax: "You register and file",
      headline: "2.9% + 30¢",
      note: "+1.5% international cards; Billing 0.7% of subscription volume; Tax 0.5% per transaction (both off by default).",
      badge: "current",
      rate: function (p) {
        return 0.029 + 0.015 * p.intl + (p.billing ? 0.007 * p.subs : 0) + (p.tax ? 0.005 : 0);
      },
      fixed: function () { return 0.30; }
    },
    {
      id: "paypal",
      name: "PayPal Checkout",
      provider: "PayPal",
      kind: "Processor",
      tax: "You register and file",
      headline: "2.99%–3.49% + 49¢",
      note: "2.99% + 49¢ for cards, 3.49% + 49¢ for PayPal/Venmo balances, blended by your wallet share; +1.5% international.",
      badge: "current",
      rate: function (p) {
        return 0.0299 + 0.0050 * p.wallet + 0.015 * p.intl;
      },
      fixed: function () { return 0.49; }
    },
    {
      id: "paddle",
      name: "Paddle",
      provider: "Paddle",
      kind: "Merchant of record",
      tax: "Paddle collects and files",
      headline: "5% + 50¢",
      note: "All-inclusive merchant of record: processing, sales tax/VAT remittance, fraud and chargebacks are inside the fee.",
      badge: "current",
      rate: function () { return 0.05; },
      fixed: function () { return 0.50; }
    },
    {
      id: "lemonsqueezy",
      name: "Lemon Squeezy",
      provider: "Lemon Squeezy",
      kind: "Merchant of record",
      tax: "Included (existing stores)",
      headline: "5% + 50¢",
      note: "+1.5% international, +1.5% PayPal, +0.5% subscriptions. Closed to new stores since 16 Nov 2026; winding down 31 Mar 2027.",
      badge: "legacy",
      rate: function (p) {
        return 0.05 + 0.015 * p.intl + 0.015 * p.wallet + 0.005 * p.subs;
      },
      fixed: function () { return 0.50; }
    },
    {
      id: "gumroad",
      name: "Gumroad",
      provider: "Gumroad",
      kind: "Merchant of record",
      tax: "Gumroad collects and files",
      headline: "10% + 50¢ + processing",
      note: "10% platform + 50¢ plus card processing 2.9% + 30¢ — about 12.9% + 80¢ all in. 30% for Discover marketplace sales; 5% + 50¢ above $20K a month.",
      badge: "current",
      rate: function () { return 0.129; },
      fixed: function () { return 0.80; }
    }
  ];

  function clampNumber(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) return lo;
    return Math.min(hi, Math.max(lo, v));
  }

  function normalise(params) {
    return {
      orderValue: Math.max(0, Number(params.orderValue) || 0),
      salesPerMonth: Math.max(0, Number(params.salesPerMonth) || 0),
      intl: clampNumber(params.intl, 0, 1),
      wallet: clampNumber(params.wallet, 0, 1),
      subs: clampNumber(params.subs, 0, 1),
      billing: !!params.billing,
      tax: !!params.tax,
      targetNet: Math.max(0, Number(params.targetNet) || 0)
    };
  }

  function getPlatform(id) {
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i].id === id) return PLATFORMS[i];
    }
    return PLATFORMS[0];
  }

  /* Fee for one order of a given value. Providers round to the cent, so do we. */
  function orderFee(platform, orderValue, p) {
    var rate = platform.rate(p);
    var fixed = platform.fixed(p);
    return Math.round((orderValue * rate + fixed) * 100) / 100;
  }

  function row(platform, p) {
    var rate = platform.rate(p);
    var fixed = platform.fixed(p);
    var perOrder = orderFee(platform, p.orderValue, p);
    var monthly = perOrder * p.salesPerMonth;
    var gross = p.orderValue * p.salesPerMonth;
    return {
      id: platform.id,
      name: platform.name,
      provider: platform.provider,
      kind: platform.kind,
      tax: platform.tax,
      headline: platform.headline,
      note: platform.note,
      badge: platform.badge,
      rate: rate,
      fixed: fixed,
      perOrder: perOrder,
      effective: p.orderValue > 0 ? perOrder / p.orderValue : 0,
      monthly: monthly,
      annual: monthly * 12,
      net: gross - monthly,
      netPct: gross > 0 ? (gross - monthly) / gross : 0
    };
  }

  function compare(params) {
    var p = normalise(params);
    var rows = PLATFORMS.map(function (platform) { return row(platform, p); });
    rows.sort(function (a, b) { return a.monthly - b.monthly; });
    return {
      params: p,
      rows: rows,
      cheapest: rows[0],
      mostExpensive: rows[rows.length - 1],
      gross: p.orderValue * p.salesPerMonth
    };
  }

  /* Price you must charge so that the payout equals the target net per order. */
  function priceForNet(platform, targetNet, p) {
    var rate = platform.rate(p);
    var fixed = platform.fixed(p);
    if (targetNet <= 0 || rate >= 1) return 0;
    return Math.round(((targetNet + fixed) / (1 - rate)) * 100) / 100;
  }

  /* Order value at which two platforms cost the same. null when they never cross
     at a positive order value (equal percentage, or the gap only widens). */
  function crossover(idA, idB, params) {
    var p = normalise(params);
    var a = getPlatform(idA);
    var b = getPlatform(idB);
    var ra = a.rate(p), rb = b.rate(p);
    var fa = a.fixed(p), fb = b.fixed(p);
    if (Math.abs(ra - rb) < 1e-9) return null;
    var value = (fb - fa) / (ra - rb);
    if (!isFinite(value) || value <= 0) return null;
    return Math.round(value * 100) / 100;
  }

  var api = {
    RATES_VERIFIED: RATES_VERIFIED,
    PLATFORMS: PLATFORMS,
    getPlatform: getPlatform,
    orderFee: orderFee,
    compare: compare,
    priceForNet: priceForNet,
    crossover: crossover,
    normalise: normalise,
    clampNumber: clampNumber
  };

  root.PaymentFees = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
