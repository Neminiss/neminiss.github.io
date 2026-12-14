/* =========================================================
   US Freelancer & 1099 Self-Employment Tax Calculator — engine
   Tax years 2026 and 2027. Pure functions, unit-tested.
   Sources: IRS Rev. Proc. 2025-32 (TY2026), Rev. Proc. 2026-35
   (TY2027), SSA contribution & benefit base, Form 1040-ES (2026),
   Form 1040 Schedule SE (2026). Verified 2026-12-14.
   ========================================================= */
(function (root) {
  "use strict";

  var YEARS = {
    2026: {
      standard: { single: 16100, mfj: 32200, mfs: 16100, hoh: 24150 },
      brackets: {
        single: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]],
        mfs:    [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [384350, 0.35], [Infinity, 0.37]],
        mfj:    [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]],
        hoh:    [[17700, 0.10], [67450, 0.12], [105700, 0.22], [201750, 0.24], [256200, 0.32], [640600, 0.35], [Infinity, 0.37]]
      },
      ssWageBase: 184500,
      ssRate: 0.124,
      medicareRate: 0.029,
      qbi: { mfj: [403500, 553500], mfs: [201775, 276775], other: [201750, 276750] },
      qbiMinQbi: 1000,
      qbiMinDeduction: 400,
      addlMedicare: { single: 200000, mfj: 250000, mfs: 125000, hoh: 200000 },
      // Estimated-tax due dates (Form 1040-ES), already shifted off weekends/holidays.
      dueDates: ["April 15, 2026", "June 15, 2026", "September 15, 2026", "January 15, 2027"]
    },
    2027: {
      standard: { single: 16600, mfj: 33200, mfs: 16600, hoh: 24925 },
      brackets: {
        single: [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [661375, 0.35], [Infinity, 0.37]],
        mfs:    [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [396825, 0.35], [Infinity, 0.37]],
        mfj:    [[25600, 0.10], [104050, 0.12], [218250, 0.22], [416650, 0.24], [529100, 0.32], [793650, 0.35], [Infinity, 0.37]],
        hoh:    [[18250, 0.10], [69650, 0.12], [109100, 0.22], [208300, 0.24], [264550, 0.32], [661350, 0.35], [Infinity, 0.37]]
      },
      ssWageBase: 192300,
      ssRate: 0.124,
      medicareRate: 0.029,
      qbi: { mfj: [416600, 566600], mfs: [208325, 283325], other: [208300, 283300] },
      qbiMinQbi: 1030,
      qbiMinDeduction: 415,
      addlMedicare: { single: 200000, mfj: 250000, mfs: 125000, hoh: 200000 },
      dueDates: ["April 15, 2027", "June 15, 2027", "September 15, 2027", "January 18, 2028"]
    }
  };

  var FILING_LABEL = {
    single: "Single",
    mfj: "Married filing jointly",
    mfs: "Married filing separately",
    hoh: "Head of household"
  };

  function clampNumber(value, min, max, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) n = fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function qbiThresholds(year, filing) {
    var y = YEARS[year];
    if (filing === "mfj") return y.qbi.mfj;
    if (filing === "mfs") return y.qbi.mfs;
    return y.qbi.other;
  }

  /* Federal income tax on ordinary taxable income for the given year/status. */
  function incomeTax(taxableIncome, year, filing) {
    var brackets = YEARS[year].brackets[filing] || YEARS[year].brackets.single;
    var ti = Math.max(0, taxableIncome);
    var tax = 0;
    var lower = 0;
    for (var i = 0; i < brackets.length; i++) {
      var upper = brackets[i][0];
      var rate = brackets[i][1];
      if (ti > lower) {
        tax += (Math.min(ti, upper) - lower) * rate;
      }
      if (ti <= upper) break;
      lower = upper;
    }
    return tax;
  }

  function marginalRate(taxableIncome, year, filing) {
    var brackets = YEARS[year].brackets[filing] || YEARS[year].brackets.single;
    var ti = Math.max(0, taxableIncome);
    for (var i = 0; i < brackets.length; i++) {
      if (ti <= brackets[i][0]) return brackets[i][1];
    }
    return 0.37;
  }

  /* Schedule SE: self-employment tax on net profit, sharing the wage base with W-2 wages. */
  function selfEmploymentTax(netProfit, w2Wages, year) {
    var y = YEARS[year];
    var profit = Math.max(0, netProfit);
    var wages = Math.max(0, w2Wages);
    var netEarnings = profit * 0.9235;            // line 4a of Schedule SE
    var owesSETax = netEarnings >= 400;
    var ssRoom = Math.max(0, y.ssWageBase - wages);
    var ssBase = owesSETax ? Math.min(netEarnings, ssRoom) : 0;
    var ssTax = ssBase * y.ssRate;
    var medicareTax = owesSETax ? netEarnings * y.medicareRate : 0;
    var total = ssTax + medicareTax;
    return {
      netEarnings: owesSETax ? netEarnings : 0,
      ssBase: ssBase,
      ssTax: ssTax,
      medicareTax: medicareTax,
      total: total,
      halfDeduction: total * 0.5,
      owes: owesSETax
    };
  }

  function additionalMedicare(seNetEarnings, w2Wages, year, filing) {
    var threshold = (YEARS[year].addlMedicare || {})[filing] || 200000;
    var earned = Math.max(0, seNetEarnings) + Math.max(0, w2Wages);
    var excess = Math.max(0, earned - threshold);
    return { threshold: threshold, excess: excess, tax: excess * 0.009 };
  }

  /**
   * Full estimate.
   * input: {
   *   taxYear: 2026|2027, filingStatus: 'single'|'mfj'|'mfs'|'hoh',
   *   grossReceipts, expenses, w2Wages, otherIncome,
   *   seHealthInsurance, retirementContributions, otherAdjustments,
   *   itemizedDeduction (0 = standard deduction),
   *   priorYearTax, priorYearAgi, taxPaid, stateRate
   * }
   */
  function estimate(input) {
    input = input || {};
    var year = input.taxYear === 2027 ? 2027 : 2026;
    var y = YEARS[year];
    var filing = y.brackets[input.filingStatus] ? input.filingStatus : "single";

    var gross = clampNumber(input.grossReceipts, 0, 1e9, 0);
    var expenses = clampNumber(input.expenses, 0, 1e9, 0);
    var w2 = clampNumber(input.w2Wages, 0, 1e9, 0);
    var otherIncome = clampNumber(input.otherIncome, 0, 1e9, 0);
    var health = clampNumber(input.seHealthInsurance, 0, 1e9, 0);
    var retirement = clampNumber(input.retirementContributions, 0, 1e9, 0);
    var otherAdj = clampNumber(input.otherAdjustments, 0, 1e9, 0);
    var itemized = clampNumber(input.itemizedDeduction, 0, 1e9, 0);
    var priorTax = clampNumber(input.priorYearTax, 0, 1e9, 0);
    var priorAgi = clampNumber(input.priorYearAgi, 0, 1e9, 0);
    var paid = clampNumber(input.taxPaid, 0, 1e9, 0);
    var stateRate = clampNumber(input.stateRate, 0, 20, 0);

    var netProfit = Math.max(0, gross - expenses);

    // --- self-employment tax ---
    var se = selfEmploymentTax(netProfit, w2, year);

    // --- additional Medicare tax (Form 8959) ---
    var addl = additionalMedicare(se.netEarnings, Math.max(w2, 0), year, filing);

    // --- AGI ---
    // The deduction for one-half of SE tax plus the self-employed items reduce AGI.
    var aboveTheLine = se.halfDeduction + health + retirement + otherAdj;
    var agi = Math.max(0, netProfit + w2 + otherIncome - aboveTheLine);

    // --- deduction: standard vs itemized ---
    var standard = y.standard[filing];
    var useItemized = itemized > standard;
    var deduction = useItemized ? itemized : standard;

    // --- QBI (Section 199A) ---
    var qbi = Math.max(0, netProfit - se.halfDeduction - health - retirement);
    var tiBeforeQbi = Math.max(0, agi - deduction);
    var qbiLimitByIncome = 0.2 * tiBeforeQbi;
    var qbiRaw = Math.min(0.2 * qbi, qbiLimitByIncome);
    var qbiDeduction = qbiRaw;
    var qbiMinApplied = false;
    if (qbi >= y.qbiMinQbi && qbiRaw > 0 && qbiRaw < y.qbiMinDeduction) {
      qbiDeduction = Math.min(y.qbiMinDeduction, tiBeforeQbi);
      qbiMinApplied = true;
    }

    var thresholds = qbiThresholds(year, filing);
    var qbiStatus = "below";
    if (tiBeforeQbi > thresholds[1]) qbiStatus = "above";
    else if (tiBeforeQbi > thresholds[0]) qbiStatus = "phasein";

    // --- taxable income & income tax ---
    var taxableIncome = Math.max(0, tiBeforeQbi - qbiDeduction);
    var fedTax = incomeTax(taxableIncome, year, filing);
    var marg = marginalRate(taxableIncome, year, filing);

    // --- totals ---
    var federalTotal = fedTax + se.total + addl.tax;
    var stateTax = stateRate > 0 ? (agi * stateRate) / 100 : 0;
    var totalTax = federalTotal + stateTax;
    var balanceDue = totalTax - paid;
    var quarterly = balanceDue > 0 ? balanceDue / 4 : 0;
    var effectiveRate = netProfit > 0 ? totalTax / netProfit : 0;
    var takeHome = netProfit + w2 + otherIncome - totalTax;

    // --- safe harbor (federal) ---
    var safeHarbor = null;
    if (priorTax > 0) {
      var multiplier = priorAgi > 150000 || (filing === "mfs" && priorAgi > 75000) ? 1.1 : 1.0;
      var required = Math.min(0.9 * federalTotal, multiplier * priorTax);
      safeHarbor = {
        required: required,
        percentOfCurrent: federalTotal > 0 ? required / federalTotal : 0,
        priorMultiplier: multiplier,
        perQuarter: Math.max(0, required - paid) / 4,
        note: multiplier === 1.1
          ? "Prior-year AGI over $150,000 ($75,000 MFS): 110% of last year's tax is the safe harbor."
          : "100% of last year's tax is the safe harbor (90% of this year's tax also works)."
      };
    }

    return {
      taxYear: year,
      filingStatus: filing,
      filingLabel: FILING_LABEL[filing],
      netProfit: netProfit,
      grossReceipts: gross,
      expenses: expenses,
      w2Wages: w2,
      seNetEarnings: se.netEarnings,
      seSSBase: se.ssBase,
      seSSTax: se.ssTax,
      seMedicareTax: se.medicareTax,
      seTax: se.total,
      halfSETax: se.halfDeduction,
      owesSETax: se.owes,
      ssWageBase: y.ssWageBase,
      seHealthInsurance: health,
      retirementContributions: retirement,
      otherAdjustments: otherAdj,
      additionalMedicare: addl.tax,
      additionalMedicareThreshold: addl.threshold,
      agi: agi,
      standardDeduction: standard,
      itemizedDeduction: itemized,
      deductionUsed: deduction,
      usedItemized: useItemized,
      qbi: qbi,
      qbiDeduction: qbiDeduction,
      qbiRaw: qbiRaw,
      qbiMinApplied: qbiMinApplied,
      qbiThreshold: thresholds[0],
      qbiPhaseoutEnd: thresholds[1],
      qbiStatus: qbiStatus,
      tiBeforeQbi: tiBeforeQbi,
      taxableIncome: taxableIncome,
      federalIncomeTax: fedTax,
      marginalRate: marg,
      federalTotal: federalTotal,
      stateTax: stateTax,
      stateRate: stateRate,
      totalTax: totalTax,
      effectiveRate: effectiveRate,
      takeHome: takeHome,
      balanceDue: balanceDue,
      quarterly: quarterly,
      dueDates: y.dueDates,
      safeHarbor: safeHarbor,
      paid: paid
    };
  }

  var api = {
    YEARS: YEARS,
    FILING_LABEL: FILING_LABEL,
    estimate: estimate,
    incomeTax: incomeTax,
    selfEmploymentTax: selfEmploymentTax,
    marginalRate: marginalRate,
    qbiThresholds: qbiThresholds,
    round2: round2
  };

  root.FreelanceTax = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
