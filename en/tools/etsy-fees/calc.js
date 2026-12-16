/* Etsy fee & profit engine — December 2026 US seller rates.
   All amounts in USD. Pure functions, no DOM. */
(function (global) {
  "use strict";

  var ETSY = {
    listing: 0.20,            // per listing, renews every 4 months and on each sale
    transactionRate: 0.065,   // on item + shipping + gift wrap
    processingRate: 0.03,     // US card rate
    processingFixed: 0.25,
    offsiteHigh: 0.15,        // shops under $10k in the past 365 days
    offsiteLow: 0.12,         // shops at or above $10k (mandatory)
    offsiteCap: 100,          // per order
    currencyRate: 0.025,      // when listing and payout currencies differ
    setupFee: 15              // some new shops, one time
  };

  var DEFAULTS = {
    price: 32,
    shipCharged: 4,
    shipCost: 5,
    cogs: 9,
    taxRate: 7,
    offsiteShare: 20,
    bigShop: false,
    currency: false,
    monthlyOrders: 120,
    targetProfit: 10
  };

  function round2(n) { return Math.round(n * 100) / 100; }

  function fees(p) {
    var itemPlusShip = p.price + p.shipCharged;
    var tax = itemPlusShip * (p.taxRate / 100);
    var chargedTotal = itemPlusShip + tax;

    var listing = ETSY.listing;
    var transaction = itemPlusShip * ETSY.transactionRate;
    var processing = chargedTotal * ETSY.processingRate + ETSY.processingFixed;
    var offsiteRate = p.bigShop ? ETSY.offsiteLow : ETSY.offsiteHigh;
    var offsitePerOrder = Math.min(itemPlusShip * offsiteRate, ETSY.offsiteCap);
    var offsite = offsitePerOrder * (p.offsiteShare / 100);
    var conversion = p.currency ? itemPlusShip * ETSY.currencyRate : 0;

    var total = listing + transaction + processing + offsite + conversion;
    var net = itemPlusShip - p.shipCost - p.cogs - total;
    var takeRate = itemPlusShip > 0 ? total / itemPlusShip : 0;
    var margin = itemPlusShip > 0 ? net / itemPlusShip : 0;

    return {
      itemPlusShip: itemPlusShip,
      tax: tax,
      chargedTotal: chargedTotal,
      listing: listing,
      transaction: transaction,
      processing: processing,
      offsiteRate: offsiteRate,
      offsitePerOrder: offsitePerOrder,
      offsite: offsite,
      conversion: conversion,
      total: total,
      net: net,
      takeRate: takeRate,
      margin: margin
    };
  }

  /* Platforms compared with Etsy at the same volume.
     rate applies to (price + shipping); fixed is per order; monthly is the plan fee. */
  var PLATFORMS = [
    { id: "etsy", name: "Etsy", type: "Marketplace", rate: 0.065, fixed: 0.25, monthly: 0, note: "Transaction 6.5% + processing 3% + 30¢ + $0.20 listing; Offsite Ads added separately" },
    { id: "shopify", name: "Shopify Basic", type: "Own store", rate: 0.029, fixed: 0.30, monthly: 39, note: "$39/mo monthly plan ($29 if billed yearly) + 2.9% + 30¢ on Shopify Payments" },
    { id: "gumroad", name: "Gumroad", type: "Merchant of record", rate: 0.129, fixed: 0.80, monthly: 0, note: "10% + 50¢ platform fee on top of 2.9% + 30¢ card processing" }
  ];

  function platformFee(platform, p) {
    if (platform.id === "etsy") return fees(p).total;
    var itemPlusShip = p.price + p.shipCharged;
    var tax = itemPlusShip * (p.taxRate / 100);
    var basis = platform.id === "shopify" ? itemPlusShip + tax : itemPlusShip;
    return basis * platform.rate + platform.fixed;
  }

  function compare(p) {
    var e = fees(p);
    var rows = PLATFORMS.map(function (platform) {
      var perOrder = platformFee(platform, p);
      var monthly = platform.monthly + perOrder * p.monthlyOrders;
      var netPerOrder = e.itemPlusShip - p.shipCost - p.cogs - perOrder;
      return {
        id: platform.id,
        name: platform.name,
        type: platform.type,
        note: platform.note,
        perOrder: perOrder,
        monthly: monthly,
        netPerOrder: netPerOrder,
        effective: e.itemPlusShip > 0 ? perOrder / e.itemPlusShip : 0,
        fixedMonthly: platform.monthly
      };
    });
    rows.sort(function (a, b) { return a.monthly - b.monthly; });
    return { rows: rows, cheapest: rows[0], etsy: rows.filter(function (r) { return r.id === "etsy"; })[0] };
  }

  /* Orders per month above which the platform's total cost drops below Etsy's.
     Returns null when the platform is never cheaper at this order value. */
  function breakEvenOrders(platformId, p) {
    var platform = PLATFORMS.filter(function (x) { return x.id === platformId; })[0];
    if (!platform || platform.id === "etsy") return null;
    var etsyPer = platformFee(PLATFORMS[0], p);
    var otherPer = platformFee(platform, p);
    var gap = etsyPer - otherPer;
    if (gap <= 0) return null;
    return platform.monthly / gap;
  }

  /* Price to charge so one order nets the target after Etsy fees and costs. */
  function priceForNet(target, p) {
    var lo = 0, hi = 5000, mid;
    for (var i = 0; i < 60; i++) {
      mid = (lo + hi) / 2;
      var candidate = {
        price: mid, shipCharged: p.shipCharged, shipCost: p.shipCost, cogs: p.cogs,
        taxRate: p.taxRate, offsiteShare: p.offsiteShare, bigShop: p.bigShop,
        currency: p.currency, monthlyOrders: p.monthlyOrders, targetProfit: target
      };
      if (fees(candidate).net < target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  global.EtsyFees = {
    ETSY: ETSY,
    DEFAULTS: DEFAULTS,
    PLATFORMS: PLATFORMS,
    fees: fees,
    platformFee: platformFee,
    compare: compare,
    breakEvenOrders: breakEvenOrders,
    priceForNet: priceForNet,
    round2: round2
  };
})(typeof window !== "undefined" ? window : this);
