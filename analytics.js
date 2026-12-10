(() => {
  "use strict";
  const measurementId = document.querySelector('meta[name="ga4-measurement-id"]')?.content;
  if (location.hostname !== "kbo-stove-league.github.io" || !/^G-[A-Z0-9]{8,}$/.test(measurementId || "")) return;

  const params = new URLSearchParams(location.search);
  const fromInstagram = params.get("utm_source") === "instagram"
    && params.get("utm_medium") === "social"
    && ["stove_league", "stove_league#fa"].includes(params.get("utm_campaign"));
  const landing = new URL("/", location.origin);
  const campaign = fromInstagram
    ? {campaign_source: "instagram", campaign_medium: "social", campaign_name: "stove_league"}
    : {};
  if (fromInstagram) {
    landing.searchParams.set("utm_source", "instagram");
    landing.searchParams.set("utm_medium", "social");
    landing.searchParams.set("utm_campaign", "stove_league");
    if (params.get("utm_content") === "link_in_bio") landing.searchParams.set("utm_content", "link_in_bio");
  }
  const context = {
    ...campaign,
    page_location: landing.href,
    page_referrer: "",
    ...(params.get("ga_debug") === "1" ? {debug_mode: true} : {})
  };

  window.dataLayer ||= [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  const tag = document.createElement("script");
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  tag.referrerPolicy = "no-referrer";
  document.head.appendChild(tag);
  gtag("js", new Date());
  gtag("config", measurementId, {
    ...context,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: false
  });
  gtag("event", "page_view", context);
  window.trackStoveEvent = (name, details) => gtag("event", name, {...context, ...details});
})();
