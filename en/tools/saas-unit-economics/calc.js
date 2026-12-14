/* =========================================================
   SaaS ROI, CAC Payback & LTV Calculator — engine
   Pure functions, unit-tested headlessly.
   Benchmarks: Benchmarkit 2026 SaaS & AI Metrics (CY2025 data),
   medians and top quartile. Verified 2026-12-14.
   ========================================================= */
(function (root) {
  "use strict";

  var BENCHMARKS = {
    cacPaybackMedian: 16,      // months, all B2B SaaS
    cacPaybackTopQuartile: 6,
    cacPaybackBottomQuartile: 24,
    ltvCacMedian: 4.1,
    ltvCacTopQuartile: 7.8,
    ltvCacBottomQuartile: 1.1,
    nrrMedian: 102,
    nrrTopQuartile: 110,
    grrMedian: 84,
    grrTopQuartile: 91,
    grossMarginMedian: 76,
    grossMarginTopQuartile: 84,
    blendedCacRatioMedian: 1.3,
    magicNumberMedian: 1.37,
    acvLowPayback: 11,         // ACV under $5K
    acvMidPayback: 22,         // ACV $50K-$100K
    acvLowNrr: 98
  };

  function clampNumber(value, min, max, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) n = fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function safeDiv(a, b) {
    if (!b || !isFinite(b)) return null;
    return a / b;
  }

  /**
   * input: {
   *   mrr, customers, grossMargin (%), monthlyChurn (%), monthlyExpansion (%),
   *   cac, smSpend, newCustomersPerMonth, monthlyOpex,
   *   arrGrowth (%), fcfMargin (%)
   * }
   */
  function compute(input) {
    input = input || {};
    var mrr = clampNumber(input.mrr, 0, 1e9, 0);
    var customers = clampNumber(input.customers, 0, 1e9, 0);
    var grossMarginPct = clampNumber(input.grossMargin, 1, 99, 80);
    var churnPct = clampNumber(input.monthlyChurn, 0.1, 20, 2);
    var expansionPct = clampNumber(input.monthlyExpansion, 0, 20, 0);
    var cacInput = clampNumber(input.cac, 0, 1e8, 0);
    var smSpend = clampNumber(input.smSpend, 0, 1e9, 0);
    var newCustomers = clampNumber(input.newCustomersPerMonth, 0, 1e7, 0);
    var opex = clampNumber(input.monthlyOpex, 0, 1e9, 0);
    var arrGrowth = clampNumber(input.arrGrowth, -100, 300, 0);
    var fcfMargin = clampNumber(input.fcfMargin, -100, 100, 0);

    var gm = grossMarginPct / 100;
    var churn = churnPct / 100;
    var expansion = expansionPct / 100;
    var netChurn = churn - expansion;

    var arpa = customers > 0 ? mrr / customers : 0;
    var grossProfitPerAccount = arpa * gm;
    var monthlyGrossProfit = mrr * gm;
    var arr = mrr * 12;

    // CAC: a spend / new-customer entry overrides the direct CAC field when both are filled.
    var cacFromSpend = smSpend > 0 && newCustomers > 0 ? smSpend / newCustomers : null;
    var cac = cacFromSpend !== null ? cacFromSpend : cacInput;

    // Average customer lifetime (months). Expansion slows revenue churn.
    var lifetimeMonths = null;
    var ltvBasis = "gross-margin LTV on logo churn";
    if (netChurn > 0.0001) {
      lifetimeMonths = 1 / netChurn;
      if (expansion > 0) ltvBasis = "gross-margin LTV on net revenue churn (churn − expansion)";
    } else if (churn > 0.0001) {
      lifetimeMonths = 1 / churn;
      ltvBasis = "expansion fully offsets churn — lifetime shown on logo churn";
    }

    var ltv = lifetimeMonths !== null ? grossProfitPerAccount * lifetimeMonths : null;
    var ltvCac = ltv !== null && cac > 0 ? ltv / cac : null;
    var paybackMonths = grossProfitPerAccount > 0 && cac > 0 ? cac / grossProfitPerAccount : null;
    var revenuePaybackMonths = arpa > 0 && cac > 0 ? cac / arpa : null;
    var cacRoiMultiple = ltv !== null && cac > 0 ? (ltv - cac) / cac : null;

    var churnedMrrPerMonth = mrr * churn;
    var expansionMrrPerMonth = mrr * expansion;
    var netMrrChurn = churnedMrrPerMonth - expansionMrrPerMonth;
    var netRevenueRetention = 100 * (1 - churn + expansion);

    var breakEvenCustomers = opex > 0 && grossProfitPerAccount > 0 ? opex / grossProfitPerAccount : null;
    var breakEvenMonths = null;
    if (breakEvenCustomers !== null && customers > 0 && newCustomers > 0) {
      var gap = breakEvenCustomers - customers;
      breakEvenMonths = gap > 0 ? gap / newCustomers : 0;
    }

    var blendedCacRatio = smSpend > 0 && newCustomers > 0 && arpa > 0 ? smSpend / (newCustomers * arpa * 12) : null;
    var magicNumber = smSpend > 0 && newCustomers > 0 && arpa > 0 ? (newCustomers * arpa * 12) / smSpend : null;
    var ruleOf40 = arrGrowth + fcfMargin;

    // ---- verdicts ----
    var paybackVerdict = "unknown";
    if (paybackMonths !== null) {
      if (paybackMonths <= 6) paybackVerdict = "top";
      else if (paybackMonths <= 12) paybackVerdict = "strong";
      else if (paybackMonths <= 18) paybackVerdict = "ok";
      else if (paybackMonths <= 24) paybackVerdict = "watch";
      else paybackVerdict = "poor";
    }
    var ltvCacVerdict = "unknown";
    if (ltvCac !== null) {
      if (ltvCac >= 3) ltvCacVerdict = "healthy";
      else if (ltvCac >= 1) ltvCacVerdict = "watch";
      else ltvCacVerdict = "losing";
    }

    // ---- sensitivity: LTV:CAC by churn row and CAC multiple column ----
    var churnRows = [0.5, 1, 2, 3, 5];
    var cacMultiples = [0.5, 1, 1.5, 2];
    var sensitivity = churnRows.map(function (rowChurnPct) {
      var rowChurn = rowChurnPct / 100;
      var rowNet = rowChurn - expansion;
      var rowLifetime = rowNet > 0.0001 ? 1 / rowNet : null;
      var cells = cacMultiples.map(function (m) {
        var c = cac * m;
        if (c <= 0 || grossProfitPerAccount <= 0 || rowLifetime === null) return null;
        return (grossProfitPerAccount * rowLifetime) / c;
      });
      return { churn: rowChurnPct, cells: cells };
    });

    return {
      mrr: mrr,
      arr: arr,
      customers: customers,
      arpa: arpa,
      grossMarginPct: grossMarginPct,
      grossProfitPerAccount: grossProfitPerAccount,
      monthlyGrossProfit: monthlyGrossProfit,
      cac: cac,
      cacFromSpend: cacFromSpend,
      cacInput: cacInput,
      monthlyChurnPct: churnPct,
      monthlyExpansionPct: expansionPct,
      netRevenueRetention: netRevenueRetention,
      churnedMrrPerMonth: churnedMrrPerMonth,
      expansionMrrPerMonth: expansionMrrPerMonth,
      netMrrChurn: netMrrChurn,
      lifetimeMonths: lifetimeMonths,
      ltvBasis: ltvBasis,
      ltv: ltv,
      ltvCac: ltvCac,
      ltvCacVerdict: ltvCacVerdict,
      paybackMonths: paybackMonths,
      revenuePaybackMonths: revenuePaybackMonths,
      paybackVerdict: paybackVerdict,
      cacRoiMultiple: cacRoiMultiple,
      monthlyOpex: opex,
      breakEvenCustomers: breakEvenCustomers,
      breakEvenMonths: breakEvenMonths,
      blendedCacRatio: blendedCacRatio,
      magicNumber: magicNumber,
      arrGrowth: arrGrowth,
      fcfMargin: fcfMargin,
      ruleOf40: ruleOf40,
      sensitivity: sensitivity,
      cacMultiples: cacMultiples,
      benchmarks: BENCHMARKS
    };
  }

  var api = { compute: compute, BENCHMARKS: BENCHMARKS, clampNumber: clampNumber };

  root.SaaSUnitEconomics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
