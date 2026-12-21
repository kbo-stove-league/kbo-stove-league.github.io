(() => {
  "use strict";
  const data = window.STOVE_DATA;
  const panel = document.getElementById("tab-panel");
  const tabs = document.getElementById("tabs");
  const siteHeader = tabs.closest(".site-header");
  const dialog = document.getElementById("player-dialog");
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--site-header-height", siteHeader.offsetHeight + "px");
  }).observe(siteHeader, { box: "border-box" });
  const labels = Object.fromEntries(data.tabs.map(tab => [tab.id, tab.label]));
  const faTabs = new Set(["fa", "fa-roster"]);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const collator = new Intl.Collator("ko-KR");
  let dialogPlayerId = null;
  let rosterTeam = null;
  const safeUrl = value => /^https:\/\//.test(value || "") ? esc(value) : "#";
  function route() {
    const [rawTab, query] = location.hash.slice(1).split("?");
    const params = new URLSearchParams(query || "");
    const team = params.get("team");
    return {tab: data.tabs.some(t => t.id === rawTab) ? rawTab : "fa", player: params.get("player"), trade: params.get("trade"),
      team: rawTab === "fa-roster" && data.teams.some(item => item.key === team) ? team : null};
  }
  function setRoute(change, replace = false) {
    const next = {...route(), ...change};
    const query = new URLSearchParams();
    if (next.player && (faTabs.has(next.tab) || next.tab === "foreign")) query.set("player", next.player);
    if (next.tab === "trade" && next.trade) query.set("trade", next.trade);
    if (next.tab === "fa-roster" && next.team) query.set("team", next.team);
    const hash = "#" + next.tab + (query.size ? "?" + query.toString() : "");
    history[replace ? "replaceState" : "pushState"](null, "", hash);
    render();
  }
  function photo(player, extra = "") {
    const kind = player.photo_kind === "ai_uniform_composite" ? "AI 합성 사진"
      : player.photo_kind === "club_provided_press_portrait" ? "사진" : "프로필";
    if (player.photo && player.photo_display) {
      const display = player.photo_display;
      const scale = Math.min(5, Math.max(1, Number(display.scale) || 1));
      const x = Math.min(100, Math.max(0, Number(display.x) || 50));
      const y = Math.min(100, Math.max(0, Number(display.y) || 50));
      return `<span class="player-photo photo-frame ${extra}" style="--portrait-width:${scale * 100}%;--portrait-x:${x}%;--portrait-y:${y}%"><img src="${esc(player.photo)}" alt="${esc(player.name)} ${kind}" decoding="async"></span>`;
    }
    return player.photo
      ? `<img class="player-photo ${extra}" src="${esc(player.photo)}" alt="${esc(player.name)} ${kind}" width="80" height="80" decoding="async">`
      : `<span class="photo-fallback" role="img" aria-label="${esc(player.name)} 사진 확인 중"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="16" cy="10" r="5"/><path d="M6 28v-4a10 10 0 0 1 20 0v4"/></svg></span>`;
  }
  const teamShort = {samsung: "삼성", kt: "KT", kia: "KIA", lg: "LG", doosan: "두산", ssg: "SSG", lotte: "롯데", nc: "NC", hanwha: "한화", kiwoom: "키움"};
  const positionCodes = {
    투수: "P", 포수: "C", "1루수": "1B", "2루수": "2B", "3루수": "3B",
    유격수: "SS", 좌익수: "LF", 중견수: "CF", 우익수: "RF",
    내야수: "IF", 외야수: "OF", 지명타자: "DH"
  };
  function playerName(player) {
    const position = positionCodes[player.position] || "—";
    return `<span class="player-name-line"><span class="player-position" title="${esc(player.position || "포지션 확인 필요")}">${position}</span><span class="player-name">${esc(player.name)}</span></span>`;
  }
  function teamLogo(team) {
    return team.logo
      ? `<img class="team-logo" src="${esc(team.logo)}" alt="${esc(team.label)}" width="80" height="80">`
      : `<span class="team-logo-fallback">${esc(team.label)}</span>`;
  }
  function tradeItem(item) {
    if (item.kind === "player") {
      return `<li class="trade-player">${photo(item)}${playerName(item)}</li>`;
    }
    const label = {draft_pick: "지명권", cash: "현금", condition: "추가 조건"}[item.kind];
    return `<li class="trade-term"><span>${label}</span><strong>${esc(item.label)}</strong></li>`;
  }
  function tradeMatchup(event) {
    return event.sides.map(side => teamShort[side.team_key]).join(" ↔ ");
  }
  function tradeKind(event) {
    return event.type === "sign_and_trade" ? "사인 앤 트레이드" : "트레이드";
  }
  function tradeCard(event) {
      const playerCounts = event.sides.map((_, index) => event.sides[1 - index].received.filter(item => item.kind === "player").length);
      const kind = tradeKind(event);
      const countLabel = playerCounts.every(Boolean) ? `${playerCounts.join("대")} ${kind}` : kind;
      const title = `${tradeMatchup(event)} ${countLabel}`;
      return `<article class="trade-deal">
        <header class="trade-deal-heading">
          <time datetime="${esc(event.announced_on)}">${esc(event.announced_on.replaceAll("-", "."))}</time>
          <h3>${esc(tradeMatchup(event))} <span>${esc(countLabel)}</span></h3>
        </header>
        <div class="trade-sides">${event.sides.map((side, index) => {
          const team = data.teams.find(item => item.key === side.team_key);
          const outgoing = event.sides[1 - index].received;
          return `<section class="trade-side" data-team="${esc(team.key)}" aria-label="${esc(team.label)} 출발">
            <header>${teamLogo(team)}<h4>${esc(team.label)}</h4></header>
            <ul class="trade-items">${outgoing.map(tradeItem).join("")}</ul>
          </section>`;
        }).join("")}
          <span class="trade-board-exchange" aria-hidden="true"></span>
          <button type="button" class="trade-open" data-trade="${esc(event.id)}" aria-label="${esc(title)} 상세 보기">상세 보기 <span aria-hidden="true">›</span></button>
        </div>
      </article>`;
  }
  function tradeBoard() {
    const dates = new Map();
    for (const event of data.events) {
      if (event.category !== "trade") continue;
      if (!dates.has(event.announced_on)) dates.set(event.announced_on, []);
      dates.get(event.announced_on).push(event);
    }
    const groups = [...dates].sort(([a], [b]) => b.localeCompare(a));
    return `<h1 class="sr-only">트레이드</h1>${groups.length ? `<div class="trade-timeline">${groups.map(([date, events]) =>
      `<section aria-labelledby="trades-${esc(date)}"><h2 class="sr-only" id="trades-${esc(date)}">${esc(date.replaceAll("-", "."))} 발표</h2><div class="trade-grid">${events.map(tradeCard).join("")}</div></section>`).join("")}</div>` : '<p class="board-empty-message">공식 발표 자료 확인 중</p>'}`;
  }
  function faStatus(player, includeMethod = false) {
    if (player.contract_status === "retained") return "잔류";
    const destination = teamShort[player.destination_team_key];
    if (player.contract_status === "moved" && destination) {
      return `${destination} 이적${includeMethod && player.sign_and_trade ? " · 사인 앤 트레이드" : ""}`;
    }
    return "미정";
  }
  function approvalCard(player, showOriginalTeam = false) {
    const status = showOriginalTeam ? player.original_team : faStatus(player);
    const destination = teamShort[player.destination_team_key];
    const shortStatus = player.sign_and_trade && destination ? `${destination}행` : status;
    const accessibleStatus = showOriginalTeam ? status : faStatus(player, true);
    const grade = player.grade || "?";
    const badge = `<span class="fa-grade" data-grade="${esc(grade)}" aria-hidden="true">${esc(grade)}</span>`;
    const tag = showOriginalTeam
      ? `<span class="approval-status status-chip watch-original-team" aria-hidden="true">${esc(status)}</span>`
      : `<span class="approval-status status-chip" data-status="${esc(player.contract_status)}" aria-hidden="true">${esc(shortStatus)}</span>`;
    return `<button type="button" class="player-card approval-card${showOriginalTeam ? " watch-profile" : ""}" data-player="${esc(player.id)}" data-status="${esc(player.contract_status)}" aria-label="${esc(player.name)} · ${esc(player.position || "포지션 확인 필요")} · ${player.grade ? esc(grade) + "등급" : "등급 확인 필요"} · ${esc(accessibleStatus)} · 상세 확인">
      <span class="player-card-meta">${badge}${tag}</span>
      <span class="fa-photo" aria-hidden="true">${photo(player)}</span>
      ${cardLabel(player)}
    </button>`;
  }
  function cardLabel(player) {
    return `<span class="player-card-label">${playerName(player)}<span class="player-profile-arrow" aria-hidden="true"></span></span>`;
  }
  const portraitMasks = new Map();
  function showPortraitCutout(image) {
    if (!image.naturalWidth) return;
    if (!portraitMasks.has(image.src)) {
      const scale = Math.min(1, 400 / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, width, height);
      let pixels;
      try { pixels = context.getImageData(0, 0, width, height).data; }
      catch { return; }
      const topRight = (width - 1) * 4;
      const cornerColor = [0, 1, 2].map(channel => (pixels[channel] + pixels[topRight + channel]) / 2);
      const tintedBackdrop = image.closest(".composite-photo") && Math.min(...cornerColor) < 237;
      // Reyes's white jersey reaches the left edge and is close in color to the backdrop.
      const minimumBackdropLight = image.closest('[data-player="f-lotte-01"]') ? 251 : 237;
      const background = new Uint8Array(width * height);
      const queue = [];
      // Only remove pale pixels connected to the image boundary. Keep the
      // lower center so white uniforms that reach the edge stay opaque.
      function add(x, y) {
        if (x < 0 || x >= width || y < 0 || y >= height) return;
        const index = y * width + x;
        if (background[index]) return;
        const lower = y / height - .68;
        if (lower > 0 && Math.abs(x / width - .5) < .16 + lower * 1.15) return;
        const offset = index * 4;
        const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
        const isBackdrop = tintedBackdrop
          ? Math.max(Math.abs(r - cornerColor[0]), Math.abs(g - cornerColor[1]), Math.abs(b - cornerColor[2])) <= 12
          : Math.min(r, g, b) >= minimumBackdropLight && Math.max(r, g, b) - Math.min(r, g, b) <= 17;
        if (!isBackdrop) return;
        background[index] = 1;
        queue.push(index);
      }
      for (let x = 0; x < width; x++) { add(x, 0); add(x, height - 1); }
      for (let y = 1; y < height - 1; y++) { add(0, y); add(width - 1, y); }
      for (let i = 0; i < queue.length; i++) {
        const x = queue[i] % width, y = Math.floor(queue[i] / width);
        add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1);
      }
      const mask = context.createImageData(width, height);
      for (let i = 0; i < background.length; i++) {
        if (background[i]) continue;
        const offset = i * 4;
        const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
        const light = Math.min(r, g, b);
        const neutral = Math.max(r, g, b) - light < 46;
        const x = i % width;
        const atEdge = (x > 0 && background[i - 1]) || (x < width - 1 && background[i + 1])
          || background[i - width] || background[i + width];
        // Soften the pale rim at the outer contour without touching bright interiors.
        mask.data[offset + 3] = atEdge && neutral && light > 150
          ? Math.round(255 * Math.max(.04, 1 - (light - 150) / 88)) : 255;
      }
      context.putImageData(mask, 0, 0);
      portraitMasks.set(image.src, canvas.toDataURL());
    }
    image.style.maskImage = `url("${portraitMasks.get(image.src)}")`;
  }
  function cutOutBoardPortraits() {
    panel.querySelectorAll('.approval-card img.player-photo, .foreign-portrait img:not(.foreign-flag), .trade-player img.player-photo').forEach(image => {
      if (image.complete) showPortraitCutout(image);
      else image.addEventListener("load", () => showPortraitCutout(image), {once: true});
    });
  }
  function approvalBoard() {
    const teams = data.teams.map(team => ({
      ...team, players: data.players.filter(player => player.team_key === team.key)
        .sort((a, b) => collator.compare(a.name, b.name)),
    })).filter(team => team.players.length);
    return `<h1 class="sr-only">${data.fa_year} FA 승인선수 명단</h1>
      <div class="approval-grid">${teams.map(team => `<section class="approval-team" data-team="${esc(team.key)}" data-count="${team.players.length}" style="--approval-count:${team.players.length}" tabindex="-1" aria-label="${esc(team.label)} 승인 선수 ${team.players.length}명"><h2>${teamLogo(team)}</h2><div class="approval-players">${team.players.map(player => approvalCard(player)).join("")}</div></section>`).join("")}</div>`;
  }
  const evidenceLabels = {official: "공식 발표", reported: "취재 보도", video: "영상 전언", community: "썰"};
  const evidenceChip = (tier, label = evidenceLabels[tier] || "출처") => `<span class="evidence-kind" data-tier="${esc(tier)}">${esc(label)}</span>`;
  function articleTitle(title) {
    return `<span class="article-title"><span class="article-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11v10a2 2 0 0 1-2 2H5m0-12v12m0 0H4a2 2 0 0 1-2-2V7h3m3 0h5m-5 3h5m-5 3h4"/></svg></span><span class="article-title-text">${esc(title)}</span></span>`;
  }
  const watchTierPriority = {official: 3, reported: 2, video: 1, community: 0};
  const watchHover = matchMedia("(hover: hover) and (pointer: fine)");
  let watchSwitchTimer;
  let watchHoverTarget;
  let watchCloseTimer;
  let watchClosingCard;
  let watchPointer;
  let watchAnchorPoint;
  const watchTeam = source => data.teams.find(team => source.team_key === team.key || source.team === teamShort[team.key]);
  function watchCard(item) {
    const player = data.players.find(candidate => candidate.id === item.player_id);
    if (!player || player.contract_status !== "pending" || !item.sources.length) return null;
    const groups = new Map(Object.keys(item.team_labels || {}).map(key => [key, []]));
    const sources = item.sources.filter(source => safeUrl(source.url) !== "#" && source.tier in watchTierPriority);
    const storyTime = source => source.published_at || source.verified_public_at || source.published_on;
    const cutoff = data.fa_watch?.recent_since;
    const isCommunity = source => source.tier === "community";
    const isRecentReport = source => watchTierPriority[source.tier] >= watchTierPriority.reported
      && (!cutoff || storyTime(source) >= cutoff);
    const freshReports = sources.filter(isRecentReport);
    const latestReport = sources.filter(source => !isCommunity(source)).map(storyTime).filter(Boolean).sort().at(-1) || "";
    sources.sort((a, b) => Number(isRecentReport(b)) - Number(isRecentReport(a))
      || watchTierPriority[b.tier] - watchTierPriority[a.tier]
      || storyTime(b).localeCompare(storyTime(a)));
    for (const source of sources) {
      const team = watchTeam(source);
      if (!team) continue;
      if (!groups.has(team.key)) groups.set(team.key, []);
      const stories = groups.get(team.key);
      if (!stories.some(story => story.url === source.url)) stories.push(source);
    }
    const links = [...groups].map(([key, stories]) => {
      const coverage = stories.filter(story => !isCommunity(story));
      const recent = coverage.filter(isRecentReport).slice(0, 2);
      const rumor = stories.find(story => isCommunity(story) && (!cutoff || storyTime(story) >= cutoff));
      const visible = recent.length ? recent : coverage.slice(0, 1);
      const lead = visible[0] || rumor;
      if (!lead) return null;
      const teamLabel = item.team_labels?.[key];
      const label = (recent.length ? teamLabel : undefined)
        || lead.team_context || (visible.length ? teamLabel : undefined) || lead.title;
      return {
        team: data.teams.find(team => team.key === key),
        id: `watch-${player.id}-${key}`,
        label,
        showArticle: visible.some(story => story.tier === "reported"),
        showRumor: Boolean(rumor),
        stories: rumor ? [...visible, rumor] : visible,
      };
    }).filter(Boolean);
    if (!links.length) return null;
    const contactCount = links.filter(({team}) => item.contact_team_keys?.includes(team.key)).length;
    const html = `<article class="watch-card${links.length < 3 ? " watch-card-compact" : ""}" data-team="${esc(player.team_key)}">
      ${approvalCard(player, true)}
      <div class="watch-team-content">
        <div class="watch-team-list" role="group" aria-label="${esc(player.name)} 관련 구단">
          ${links.map(({team, id, label, showArticle, showRumor}) => `<button type="button" class="watch-team" aria-label="${esc(team.label)} · ${esc(label)}${showArticle ? " · 기사" : ""}${showRumor ? " · 썰" : ""}" aria-expanded="false" aria-controls="${id}">
            <span class="watch-team-badges" aria-hidden="true">${showArticle ? evidenceChip("reported", "기사") : ""}${showRumor ? evidenceChip("community") : ""}</span>
            <span class="watch-team-logo" aria-hidden="true">${teamLogo(team)}</span><strong>${esc(label)}</strong>
          </button>`).join("")}
        </div>
        ${links.map(({team, id, stories}) => `<ul class="watch-team-stories" id="${id}" data-team="${esc(team.key)}" aria-label="${esc(team.label)} 관련 소식" hidden>${stories.map(story => `<li class="watch-evidence">
          ${evidenceChip(story.tier, story.tier === "reported" ? story.team_context : undefined)}<small>${esc(story.source_name)}${story.reporter ? ` ${esc(story.reporter)} 기자` : ""} · ${esc(story.published_on)}${story.published_at ? ` ${esc(story.published_at.slice(11, 16))}` : ""}</small>
          <a href="${safeUrl(story.url)}" target="_blank" rel="noopener noreferrer">${articleTitle(story.title)}</a>
          ${story.summary ? `<p>${esc(story.summary)}</p>` : ""}
          ${isCommunity(story) ? `<p class="watch-rumor-warning">신뢰도 낮음 · 커뮤니티에서 나온 미확인 정보입니다.</p>` : ""}
        </li>`).join("")}</ul>`).join("")}
      </div></article>`;
    return {contactCount, teamCount: links.length, hasRecentReport: freshReports.length > 0, latestReport, html};
  }
  function showWatchTeam(card, active, selected = false) {
    for (const button of card.querySelectorAll(".watch-team")) {
      const expanded = button === active;
      button.setAttribute("aria-expanded", String(expanded));
      button.toggleAttribute("data-watch-selected", expanded && selected);
      document.getElementById(button.getAttribute("aria-controls")).hidden = !expanded;
    }
  }
  function cancelWatchHover() {
    clearTimeout(watchSwitchTimer);
    watchHoverTarget = null;
  }
  function cancelWatchClose() {
    clearTimeout(watchCloseTimer);
    watchClosingCard = null;
  }
  function preserveWatchPosition(anchor, previousTop, pointer) {
    if (!anchor) return;
    const shift = anchor.getBoundingClientRect().top - previousTop;
    if (Math.abs(shift) > 1) {
      window.scrollBy({top: shift, behavior: "instant"});
      if (pointer) watchAnchorPoint = pointer;
    }
  }
  function selectWatchTeam(button, selected = false, pointer = null) {
    cancelWatchHover();
    cancelWatchClose();
    const card = button.closest(".watch-card");
    const previousTop = button.getBoundingClientRect().top;
    const close = selected && button.hasAttribute("data-watch-selected");
    for (const expanded of panel.querySelectorAll('.watch-team[aria-expanded="true"]')) {
      const otherCard = expanded.closest(".watch-card");
      if (otherCard !== card) showWatchTeam(otherCard, null);
    }
    showWatchTeam(card, close ? null : button, selected && !close);
    preserveWatchPosition(button, previousTop, pointer);
  }
  function confirmedCardContent(player, club, status, label) {
    return `${photo(player)}<strong>${esc(player.name)}</strong><small>${esc(club)}</small>
      <span class="status-chip" data-status="${status}">${label}</span>`;
  }
  function confirmedPlayer(player) {
    const moved = player.contract_status === "moved";
    const club = moved ? `${player.original_team} → ${teamShort[player.destination_team_key]}` : player.original_team;
    return `<button type="button" class="confirmed-player" data-player="${esc(player.id)}" data-status="${esc(player.contract_status)}" aria-label="${esc(player.name)} · ${esc(faStatus(player, true))} · 상세 확인">${confirmedCardContent(player, club, player.contract_status, moved ? "이적" : "잔류")}</button>`;
  }
  const nonFaLabels = {extension: "비FA 다년계약", signing: "영입"};
  function nonFaContracts() {
    return data.events.filter(event => event.category === "non_fa" && event.status === "confirmed")
      .sort((a, b) => b.announced_on.localeCompare(a.announced_on) || collator.compare(a.name, b.name));
  }
  function nonFaCards(events) {
    const clubName = name => `<b lang="${/[가-힣]/u.test(name) ? "ko" : "en"}">${esc(name)}</b>`;
    return `<ul class="non-fa-list">${events.map(event => {
      const team = data.teams.find(item => item.key === event.team_key);
      const club = teamShort[event.team_key];
      const previous = teamShort[event.previous_team_key];
      const clubRoute = previous && previous !== club
        ? `${clubName(previous)}<span class="non-fa-route-arrow">→</span>`
        : "";
      return `<li class="non-fa-card" data-team="${esc(team.key)}"><a href="${safeUrl(event.source_url)}" target="_blank" rel="noopener noreferrer">
        <span class="non-fa-portrait">${event.photo
          ? `<img src="${esc(event.photo)}" alt="${esc(event.name)} ${esc(event.photo_club)} 시절 KBO 프로필" width="94" height="118" decoding="async">`
          : `<span aria-hidden="true">${teamLogo(team)}</span>`}</span>
        <span class="non-fa-card-text"><span class="non-fa-card-meta"><time datetime="${esc(event.announced_on)}">${esc(event.announced_on.slice(5).replace("-", "."))}</time></span>
        <span class="non-fa-identity"><strong>${esc(event.name)}</strong><small class="non-fa-clubs">${clubRoute}${clubName(club)}</small></span>
        ${event.summary ? `<span>${esc(event.summary)}</span>` : ""}
        ${event.amount ? `<span class="non-fa-amount">${esc(event.amount)}</span>` : '<span>계약 조건 미공개</span>'}
        <span class="non-fa-source">${esc(event.source_title)}</span>
        </span><span class="non-fa-arrow" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg></span></a></li>`;
    }).join("")}</ul>`;
  }
  function nonFaBoard() {
    const contracts = nonFaContracts();
    return `<section class="non-fa-board" aria-labelledby="non-fa-heading"><header><h1 id="non-fa-heading">비FA 계약</h1>
      </header><div class="non-fa-columns">${Object.entries(nonFaLabels).map(([kind, label]) => {
        const events = contracts.filter(event => event.type === kind);
        return `<section class="non-fa-column" aria-labelledby="non-fa-${kind}-heading">
          <h2 id="non-fa-${kind}-heading">${esc(label)}</h2>
          ${events.length ? nonFaCards(events) : '<p class="non-fa-empty">확인된 계약이 없습니다.</p>'}</section>`;
      }).join("")}</div></section>`;
  }
  const updateLabel = timestamp => `UPDATE: ${timestamp.slice(0, 16).replace("T", " ")}`;
  function movementBoard() {
    const confirmed = data.players.filter(player => ["retained", "moved"].includes(player.contract_status));
    const pending = data.players.length - confirmed.length;
    const watched = (data.fa_watch?.players || []).map(watchCard).filter(Boolean)
      .sort((a, b) => b.teamCount - a.teamCount || b.contactCount - a.contactCount
        || Number(b.hasRecentReport) - Number(a.hasRecentReport)
        || b.latestReport.localeCompare(a.latestReport));
    const updatedAt = data.fa_watch?.updated_at || data.fa_watch?.as_of || data.fa_watch?.checked_on;
    const snapshot = updatedAt ? `<time class="board-update" datetime="${esc(updatedAt)}">${esc(updateLabel(updatedAt))}</time>` : "";
    return `<div class="fa-screen"><h1 class="sr-only">${data.fa_year} FA 이적 현황</h1>
      <div class="movement-grid"><section class="movement-panel watch-panel" aria-labelledby="watch-heading"><header><h2 id="watch-heading">계약 전 소식</h2>${snapshot}</header>
      <div class="watch-list">${watched.map(item => item.html).join("") || '<p class="watch-empty">관련 소식 확인 중</p>'}</div>${pending > watched.length ? '<a class="watch-roster-link" href="#fa-roster">승인선수 전체 보기</a>' : ""}</section>
      <section class="movement-panel confirmed-panel" aria-labelledby="confirmed-heading" tabindex="0"><header><h2 id="confirmed-heading">FA 확정 <span class="confirmed-count"><strong>${confirmed.length}</strong>명</span></h2></header>
      <ol class="confirmed-list" aria-label="2026 시즌 최종 순위 · 최종 소속 구단 기준">${data.teams.map((team, index) => {
        const players = confirmed.filter(player => (player.contract_status === "moved" ? player.destination_team_key : player.team_key) === team.key)
          .sort((a, b) => collator.compare(a.name, b.name));
        return `<li class="confirmed-team${players.length ? " has-contracts" : ""}" data-team="${esc(team.key)}"><div class="confirmed-team-label"><span>${index + 1}</span>${teamLogo(team)}</div>
          <div class="confirmed-players">${players.length ? players.map(confirmedPlayer).join("") : '<span class="no-confirmed" aria-label="확정 선수 없음">—</span>'}</div></li>`;
      }).join("")}</ol></section></div></div>`;
  }
  function showTabOverflow() {
    tabs.parentElement.classList.toggle("has-more", tabs.scrollWidth - tabs.clientWidth - tabs.scrollLeft > 2);
  }
  function sourceGroup(title, entries) {
    const links = new Map();
    for (const [label, url] of entries) {
      const href = safeUrl(url);
      if (href !== "#" && !links.has(href)) links.set(href, label);
    }
    if (!links.size) return "";
    return `<details class="source-group"><summary>${esc(title)}</summary><ul class="credit-list">${[...links].map(([href, label]) =>
      `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></li>`
    ).join("")}</ul></details>`;
  }
  function sourceGroups() {
    const foreignDetails = Object.entries(data.foreign.details || {});
    const faDetails = Object.values(data.fa_details || {});
    return [
      sourceGroup("KBO 공시와 시즌 기록", [
        ["FA 승인 선수 명단", data.fa_source?.url],
        ["FA 등급 및 보상 기준", data.fa_status?.grade_source_url],
        ...faDetails.map(detail => [`${detail.name} · 정규시즌 기록`, detail.source]),
        ...foreignDetails.map(([id, detail]) => [`${data.foreign.players.find(player => player.id === id)?.name || detail.native_name} · 시즌 기록`, detail.stats_source]),
      ]),
      sourceGroup("FA 계약과 관련 보도", [
        ...data.players.map(player => [`${player.name} · 계약 근거`, player.contract_source_url]),
        ...(data.fa_watch?.players || []).flatMap(player => player.sources.map(story => [`${story.source_name} · ${story.title}`, story.url])),
        ...faDetails.flatMap(detail => (detail.articles || []).map(article => [`${article.publisher} · ${article.title}`, article.url])),
      ]),
      sourceGroup("외국인선수 계약과 트레이드", [
        ...data.foreign.players.map(player => [`${player.name} · ${player.source_title || "계약 근거"}`, player.source_url]),
        ...data.events.filter(event => event.category === "trade").map(event => [event.source_title, event.source_url]),
      ]),
      sourceGroup("비FA 계약과 영입", nonFaContracts().map(event => [`${event.name} · ${event.source_title}`, event.source_url])),
      sourceGroup("선수 사진과 구단 로고", [
        ...data.teams.flatMap(team => [[`${team.label} · 로고`, team.source_url], [`${team.label} · 워드마크`, team.wordmark_source_url]]),
        ...nonFaContracts().map(event => [`${event.name} · KBO 프로필 사진`, event.photo_source_url]),
        ...data.players.map(player => [`${player.name} · 프로필 사진`, player.profile_url]),
        ...data.foreign.players.map(player => [`${player.name} · ${player.photo_kind === "ai_uniform_composite" ? "AI 합성에 사용한 프로필 원본" : "프로필 사진"}`, player.photo_source_url]),
      ]),
      sourceGroup("선수 영상", foreignDetails.flatMap(([, detail]) => (detail.videos || [])
        .map(foreignVideo).filter(Boolean).map(video => [`${video.channel || "YouTube"} · ${video.title}`, video.href]))),
    ].join("");
  }
  const sourcesDialog = document.getElementById("sources-dialog");
  document.getElementById("show-sources").addEventListener("click", () => {
    document.getElementById("sources-content").innerHTML = sourceGroups();
    sourcesDialog.showModal();
    sourcesDialog.scrollTop = 0;
  });
  sourcesDialog.addEventListener("click", event => {
    if (event.target === sourcesDialog) sourcesDialog.close();
  });
  function render() {
    cancelWatchHover();
    cancelWatchClose();
    watchAnchorPoint = null;
    const state = route();
    tabs.innerHTML = data.tabs.map(t => `<a id="tab-${t.id}" class="tab" role="tab" aria-controls="tab-panel" aria-selected="${t.id === state.tab}" tabindex="${t.id === state.tab ? 0 : -1}" href="#${t.id}" data-tab="${t.id}">${esc(labels[t.id])}</a>`).join("");
    const selectedTab = tabs.querySelector('[aria-selected="true"]');
    tabs.scrollLeft = selectedTab.offsetLeft - (tabs.clientWidth - selectedTab.offsetWidth) / 2;
    showTabOverflow();
    const tabChanged = panel.getAttribute("aria-labelledby") !== selectedTab.id;
    if (tabChanged) foreignScrollObserver.disconnect();
    panel.setAttribute("aria-labelledby", `tab-${state.tab}`);
    document.title = `${labels[state.tab]} | ${data.brand}`;
    if (state.tab === "fa") {
      panel.innerHTML = movementBoard();
      cutOutBoardPortraits();
    } else if (state.tab === "fa-roster") {
      panel.innerHTML = approvalBoard();
      cutOutBoardPortraits();
    } else if (state.tab === "foreign") {
      if (tabChanged || renderedForeign !== data.foreign) {
        const scrollLeft = panel.querySelector("#foreign-teams")?.scrollLeft || 0;
        panel.innerHTML = foreignBoard();
        panel.querySelector("#foreign-teams").scrollLeft = scrollLeft;
        trackForeignScroll();
        renderedForeign = data.foreign;
        cutOutBoardPortraits();
      }
    } else if (state.tab === "non-fa") {
      panel.innerHTML = nonFaBoard();
    } else {
      panel.innerHTML = tradeBoard();
      cutOutBoardPortraits();
    }
    document.querySelector(".site-footer").hidden = state.tab === "trade" || state.tab === "non-fa";
    document.getElementById("fa-grade-guide").hidden = state.tab !== "fa-roster";
    document.getElementById("foreign-source-guide").hidden = state.tab !== "foreign";
    const foreignUpdate = document.getElementById("foreign-update");
    const updatedAt = data.foreign.updated_at || data.foreign.checked_on;
    foreignUpdate.dateTime = updatedAt;
    foreignUpdate.textContent = updateLabel(updatedAt);
    document.getElementById("foreign-photo-note").hidden = !data.foreign.players.some(player => player.photo_kind === "ai_uniform_composite");
    if (tabChanged) panel.closest("main").scrollTop = 0;
    syncDialog(state);
    if (state.team && state.team !== rosterTeam && !state.player) {
      const team = panel.querySelector(`.approval-team[data-team="${state.team}"]`);
      team?.scrollIntoView({block: "start"});
      team?.focus({preventScroll: true});
    }
    rosterTeam = state.team;
  }
  let renderedForeign;
  const foreignScrollObserver = new ResizeObserver(() => {
    const board = panel.querySelector("#foreign-teams");
    if (board) updateForeignScrollIndicator(board);
  });
  function updateForeignScrollIndicator(board) {
    const indicator = board.nextElementSibling;
    const width = board.scrollWidth;
    indicator.hidden = width <= board.clientWidth;
    if (width) {
      indicator.style.setProperty("--scroll-width", `${100 * board.clientWidth / width}%`);
      indicator.style.setProperty("--scroll-offset", `${100 * Math.max(0, board.scrollLeft) / width}%`);
    }
  }
  function trackForeignScroll() {
    const board = panel.querySelector("#foreign-teams");
    foreignScrollObserver.disconnect();
    foreignScrollObserver.observe(board);
    updateForeignScrollIndicator(board);
    board.addEventListener("scroll", () => updateForeignScrollIndicator(board), {passive: true});
  }
  function foreignBoard() {
    function slots(team, group, count) {
      const players = data.foreign.players.filter(p => p.team_key === team.key && p.slot_group === group).sort((a, b) => collator.compare(a.name, b.name));
      return Array.from({length: count}, (_, index) => {
        const player = players[index];
        if (player) {
          const composite = player.photo_kind === "ai_uniform_composite";
          const flag = player.flag ? `<img class="foreign-flag" src="${esc(player.flag)}" alt="" decoding="async">` : "";
          const country = player.country ? ` · ${esc(player.country)}` : "";
          return `<div class="foreign-slot" data-slot-group="${group}"><button type="button" class="player-card" data-player="${esc(player.id)}" aria-label="${esc(player.name)}${country} · ${esc(player.position || "포지션 확인 필요")}${player.new_signing ? " · 신규 영입" : ""} · 선수 프로필 보기${composite ? " · AI 합성 사진" : ""}"><span class="foreign-portrait">${flag}${photo(player, composite ? "composite-photo" : "")}${player.new_signing ? '<span class="new-signing" aria-hidden="true">NEW</span>' : ""}</span>${cardLabel(player)}</button></div>`;
        }
        return `<div class="foreign-slot" data-slot-group="${group}"><div class="unknown-slot" title="계약 확정 발표 미확인"><span>발표 전</span></div></div>`;
      }).join("");
    }
    return `<h1 class="sr-only">${data.foreign.season}년 외국인선수 계약 현황</h1>
    <div class="board-scroll" id="foreign-teams" tabindex="0" aria-label="구단별 외국인선수 3자리와 아시아쿼터 1자리. 좁은 화면에서는 가로로 이동할 수 있습니다."><div class="team-board foreign-board">${data.teams.map(team => `<section class="team-column" data-team="${team.key}" aria-label="${esc(team.label)} 외국인선수 계약">
      <h2 class="team-heading">${teamLogo(team)}</h2>
      <div class="foreign-group" role="group" aria-label="외국인선수">${slots(team, "foreign", 3)}</div>
      <div class="foreign-group asia-group" role="group" aria-label="아시아쿼터">
        ${team.key === "doosan" ? '<span class="quota-label" aria-hidden="true">아시아쿼터</span>' : ""}
        ${slots(team, "asia", 1)}
      </div>
    </section>`).join("")}</div></div>
    <div class="foreign-scroll-indicator" aria-hidden="true" hidden></div>`;
  }
  async function refreshContractBoards() {
    const isContractTab = tab => faTabs.has(tab) || tab === "foreign";
    if (document.hidden || location.protocol === "file:" || !isContractTab(route().tab) || dialog.open) return;
    try {
      // Read the exported local snapshot. Source checks run on their own schedule.
      const response = await fetch("board-data.js", {cache: "no-store"});
      if (!response.ok) return;
      const text = (await response.text()).trim();
      const prefix = "window.STOVE_DATA = ";
      if (!text.startsWith(prefix) || !text.endsWith(";")) return;
      const {foreign, fa_status, players, fa_watch, fa_details, fa_contract_announcements, events} = JSON.parse(text.slice(prefix.length, -1));
      const tab = route().tab;
      if (!isContractTab(tab) || dialog.open) return;
      const isNewer = (next, current) => next?.updated_at && next.updated_at > (current?.updated_at || "");
      const faChanged = isNewer(fa_status, data.fa_status);
      const foreignChanged = isNewer(foreign, data.foreign);
      const watchChanged = isNewer(fa_watch, data.fa_watch)
        || (fa_watch?.as_of && fa_watch.as_of > (data.fa_watch?.as_of || ""));
      if (faChanged) Object.assign(data, {fa_status, players, fa_contract_announcements, events});
      if (faChanged || watchChanged) Object.assign(data, {fa_watch, fa_details});
      if (foreignChanged) data.foreign = foreign;
      if (faTabs.has(tab) ? faChanged || watchChanged : foreignChanged) render();
    } catch {
      // Keep the last displayed snapshot if the local file is unavailable.
    }
  }
  const seasonMetrics = {
    hitter: [["G", "경기"], ["PA", "타석"], ["AVG", "타율"], ["OBP", "출루율"], ["SLG", "장타율"], ["HR", "홈런"], ["SB", "도루"], ["wrc", "wRC+"], ["war", "WAR"]],
    pitcher: [["G", "등판"], ["IP", "이닝"], ["ERA", "평균자책"], ["WHIP", "WHIP"], ["SV", "세이브"], ["HLD", "홀드"], ["fip", "FIP"], ["k", "K%"], ["bb", "BB%"], ["war", "WAR"]],
  };
  const profileYears = [2026, 2025, 2024, 2023];
  const tradeMetrics = {
    hitter: [["G", "경기"], ["PA", "타석"], ["AVG", "타율"], ["OBP", "출루율"], ["SLG", "장타율"], ["OPS", "OPS"], ["H", "안타"], ["2B", "2루타"], ["HR", "홈런"], ["RBI", "타점"], ["SB", "도루"], ["BB", "볼넷"], ["SO", "삼진"], ["wrc", "wRC+"], ["war", "WAR"]],
    pitcher: [["G", "등판"], ["IP", "이닝"], ["ERA", "평균자책"], ["WHIP", "WHIP"], ["W", "승"], ["L", "패"], ["SV", "세이브"], ["HLD", "홀드"], ["HR", "피홈런"], ["SO", "탈삼진"], ["BB", "볼넷"], ["k", "K%"], ["bb", "BB%"], ["fip", "FIP"], ["war", "WAR"]],
  };
  const metricDescriptions = {
    OPS: "출루율과 장타율을 합한 타격 지표",
    wrc: "리그 평균을 100으로 둔 조정 득점 생산력",
    war: "대체 선수 대비 승리 기여",
    fip: "삼진·볼넷·홈런 등을 바탕으로 본 투구 지표",
    k: "상대 타석당 탈삼진 비율",
    bb: "상대 타석당 볼넷 비율",
  };
  const foreignMetrics = {
    hitter: [["G", "경기"], ["PA", "타석"], ["AVG", "타율"], ["OBP", "출루율"], ["SLG", "장타율"], ["OPS", "OPS"], ["HR", "홈런"], ["RBI", "타점"], ["SB", "도루"], ["wrc", "wRC+"], ["war", "WAR"]],
    pitcher: [["G", "등판"], ["IP", "이닝"], ["ERA", "평균자책"], ["WHIP", "WHIP"], ["W", "승"], ["L", "패"], ["SO", "탈삼진"], ["BB", "볼넷"], ["SV", "세이브"], ["HLD", "홀드"], ["fip", "FIP"], ["k", "K%"], ["bb", "BB%"], ["war", "WAR"]],
  };
  function metricHeading([key, label]) {
    return `<th scope="col">${metricDescriptions[key] ? `<abbr title="${metricDescriptions[key]}">${esc(label)}</abbr>` : esc(label)}</th>`;
  }
  function kboSeason(detail, year) {
    const basic = detail.seasons?.[year];
    const advanced = detail.advanced?.rows.find(row => String(row.season) === String(year) && row.league === "KBO");
    return basic || advanced ? {...basic, ...advanced} : null;
  }
  function foreignSeasons(detail) {
    const records = (detail.records || []).map(row => ({...row, stats: {...row.stats}}));
    for (const advanced of detail.advanced?.rows || []) {
      const row = records.find(item => item.season === String(advanced.season) && item.league === advanced.league);
      if (row) Object.assign(row.stats, advanced);
      else records.push({season: String(advanced.season), league: advanced.league === "MiLB" ? "MiLB 합계" : advanced.league, stats: advanced});
    }
    return records.sort((a, b) => Number(b.season) - Number(a.season));
  }
  function metricsFor(kind, seasons) {
    return seasonMetrics[kind].filter(([key]) => !["SB", "SV", "HLD"].includes(key)
      || seasons.some(stats => Number(stats?.[key]) > 0));
  }
  function statsTable(detail, kind, years, label, columns) {
    const seasons = profileYears.map(year => kboSeason(detail, year));
    const metrics = columns
      ? columns.filter(([key]) => seasons.some(season => season?.[key] != null))
      : metricsFor(kind, seasons);
    return `<div class="profile-table-scroll" role="region" aria-label="${esc(label)}" tabindex="0"><table class="profile-table" aria-label="${esc(label)}">
      <thead><tr><th scope="col">시즌</th>${metrics.map(metricHeading).join("")}</tr></thead>
      <tbody>${years.map(year => {
        const season = kboSeason(detail, year);
        return `<tr><th scope="row">${year}</th>${season ? metrics.map(([key]) => `<td>${esc(season[key] ?? "—")}</td>`).join("") : `<td class="profile-muted" colspan="${metrics.length}">확인된 시즌 기록 없음</td>`}</tr>`;
      }).join("")}</tbody></table></div>`;
  }
  function tradePlayerProfile(item, team, to) {
    const detail = item.details || {};
    return `<article class="trade-player-profile">
      <div class="trade-player-top">
        <header class="profile-identity">${photo(item)}<div><p class="profile-meta">${teamLogo(team)}<span>${esc(teamShort[team.key])} → ${esc(teamShort[to.team_key])} · ${esc(item.position)}</span></p><h4>${esc(item.name)}</h4></div></header>
        <dl class="profile-facts trade-player-facts">
          ${[
            ["투타", detail.throw_bat || detail.hand],
            ["키 · 몸무게", detail.size],
            ["출신 학교", detail.schools?.join(" · ")],
            ["소속팀", detail.history],
            ["2026년 연봉", detail.salary],
            ["수상", detail.awards?.join(" · ")],
          ].filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}
        </dl>
      </div>
      ${detail.seasons ? `<div class="trade-player-stats"><h5>2023–2026 정규시즌</h5><p class="compare-scroll-hint">표를 좌우로 밀면 나머지 지표를 볼 수 있어요.</p>${statsTable(detail, detail.kind, profileYears, item.name + " 정규시즌 기록", tradeMetrics[detail.kind])}</div>` : ""}
      ${detail.futures_seasons ? `<div class="trade-player-stats"><h5>퓨처스리그</h5>${statsTable({...detail, seasons: detail.futures_seasons}, detail.kind, Object.keys(detail.futures_seasons), item.name + " 퓨처스리그 기록", tradeMetrics[detail.kind])}</div>` : ""}
    </article>`;
  }
  function tradeProfile(event) {
    return `<div class="profile-header trade-profile-header"><div class="profile-heading"><div><p class="profile-meta">${esc(event.announced_on.replaceAll("-", "."))}</p><h2 id="dialog-title" tabindex="-1" autofocus>${esc(tradeMatchup(event))} ${tradeKind(event)}</h2></div>${profileCloseButton()}</div></div>
      <div class="trade-profile-body">
        ${event.impact ? `<section class="profile-scouting" aria-label="트레이드의 의미"><p class="profile-scouting-label">트레이드의 의미</p><p class="profile-headline">${esc(event.impact)}</p></section>` : ""}
        <div class="trade-profile-sides">${event.sides.map((side, index) => {
          const team = data.teams.find(item => item.key === side.team_key);
          const other = event.sides[1 - index];
          const players = other.received.filter(item => item.kind === "player");
          return `<section class="trade-profile-side" data-team="${esc(team.key)}"><h3${players.length ? ' class="sr-only"' : ""}>${esc(team.label)}</h3>
            ${players.map(item => tradePlayerProfile(item, team, other)).join("")}
            <ul class="trade-items">${other.received.filter(item => item.kind !== "player").map(tradeItem).join("")}</ul></section>`;
        }).join('<span class="trade-profile-exchange" aria-hidden="true">↕</span>')}</div>
        <div class="trade-profile-sources"><a href="${safeUrl(event.source_url)}" target="_blank" rel="noopener noreferrer">${articleTitle(event.source_title)}</a>${event.impact_source_url ? `<a href="${safeUrl(event.impact_source_url)}" target="_blank" rel="noopener noreferrer">${articleTitle("트레이드 배경 보도")}</a>` : ""}</div>
      </div>`;
  }
  function profileHandedness(detail, kind) {
    if (!detail.hand) return "";
    const isPitcher = kind === "pitcher";
    const hand = `<div class="profile-trait"><dt>${isPitcher ? "투구" : "투타"}</dt><dd>${esc(isPitcher ? detail.hand : detail.throw_bat || detail.hand)}</dd></div>`;
    if (!isPitcher) return `<dl class="profile-handedness">${hand}</dl>`;

    const slot = `<dd>${esc(detail.arm_slot || "오버핸드")}</dd>`;
    return `<dl class="profile-handedness">${hand}<div class="profile-trait"><dt>투구폼</dt>${slot}</div></dl>`;
  }
  function profileCloseButton() {
    return '<button type="button" class="profile-close" data-close aria-label="선수 상세 닫기" title="선수 상세 닫기 (Esc)"><span aria-hidden="true">×</span></button>';
  }
  function profileSectionNav(sections) {
    return `<nav class="profile-section-nav" aria-label="상세 정보 바로가기">
      ${sections.map(([id, label]) => `<button type="button" data-profile-section="${id}" aria-controls="${id}"><span>${label}</span><svg class="profile-jump-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10m-4-4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join("")}</nav>`;
  }
  function renderOutlook(paragraph, text) {
    const highlights = /\*\*([^*\n]+)\*\*|(잔류 가능성(?:이|을)?(?: 매우 높(?:다고|게|다))?|잔류에 (?:근소하게 )?무게|근소하게 우세|이적 가능성|연평균 금액|AAV|보장 기간|보상선수 없이|보상 부담|출전 기회|[\d,.]+\s*억\s*원)/g;
    const content = document.createDocumentFragment();
    let offset = 0;
    let automatic = 0;
    for (const match of text.matchAll(highlights)) {
      if (!match[1] && automatic >= 4) continue;
      content.append(text.slice(offset, match.index));
      const emphasis = document.createElement("strong");
      emphasis.textContent = match[1] || match[2];
      content.append(emphasis);
      offset = match.index + match[0].length;
      if (!match[1]) automatic++;
    }
    content.append(text.slice(offset));
    paragraph.replaceChildren(content);
  }
  const discussionApi = document.querySelector('meta[name="fan-discussion-api"]')?.content;
  function discussionPanel(player) {
    if (!discussionApi) return "";
    return `<section class="profile-section profile-wide fan-discussion" data-discussion-player="${esc(player.id)}">
      <h3 id="profile-fan-discussion" tabindex="-1">운영자 전망</h3>
      <div class="discussion-opinion" hidden><p></p></div>
      <p class="discussion-status profile-muted" role="status">운영자 전망을 불러오는 중이에요.</p>
      <form class="discussion-form" aria-labelledby="discussion-comments-heading" hidden>
        <h3 id="discussion-comments-heading">팬 댓글</h3>
        <fieldset class="discussion-teams"><legend>응원 구단</legend>
          ${data.teams.map(team => `<label aria-label="${esc(team.label)}"><input type="radio" name="fan-team" value="${esc(team.key)}" required><span>${teamLogo(team)}<small>${esc(teamShort[team.key] || team.label)}</small></span></label>`).join("")}
        </fieldset>
        <label class="discussion-comment-label" for="discussion-comment">전망에 대한 내 의견</label>
        <textarea id="discussion-comment" maxlength="500" required rows="3" placeholder="이 전망을 어떻게 보나요?"></textarea>
        <div class="discussion-actions"><small>이 선수에게 처음 댓글을 남긴 순서대로 팀마다 1번부터 번호가 붙어요.</small><button type="submit">댓글 등록</button></div>
      </form>
      <ul class="discussion-comments" aria-label="팬 댓글"></ul>
    </section>`;
  }
  function storedDiscussionGuest() {
    try { return JSON.parse(localStorage.getItem("stove-discussion-fan"))?.guest; }
    catch { return undefined; }
  }
  async function initDiscussion(section) {
    const endpoint = new URL(`/v1/players/${section.dataset.discussionPlayer}`, discussionApi);
    const opinion = section.querySelector(".discussion-opinion");
    const status = section.querySelector(".discussion-status");
    const form = section.querySelector(".discussion-form");
    const list = section.querySelector(".discussion-comments");
    const textarea = form.querySelector("textarea");
    const submit = form.querySelector("button[type=submit]");
    const roster = new Map(data.teams.map(team => [team.key, team]));
    const dateText = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });
    let guest = storedDiscussionGuest();
    let fan = {};
    let draftId;
    const markTeam = () => {
      const radio = [...form.querySelectorAll('input[name="fan-team"]')].find(item => item.value === fan.team);
      if (radio) radio.checked = true;
      form.querySelector("fieldset").hidden = Boolean(fan.number);
      if (fan.number) form.querySelector(".discussion-actions small").textContent = `${teamShort[fan.team] || roster.get(fan.team)?.label}팬${fan.number}으로 댓글을 남겨요.`;
    };
    const request = async (url, options) => {
      const result = await fetch(url, options);
      const payload = await result.json();
      if (!result.ok) throw new Error(payload.error || "잠시 뒤 다시 시도해 주세요.");
      return payload;
    };
    const fetchThread = async () => {
      const thread = await request(endpoint, guest ? {headers: {"X-Discussion-Guest": guest}} : undefined);
      if (!section.isConnected) return;
      if (!thread.opinion) { status.textContent = "아직 운영자 전망이 올라오지 않았어요."; return; }
      renderOutlook(opinion.querySelector("p"), thread.opinion.body);
      fan = thread.identity || {};
      opinion.hidden = false;
      form.hidden = false;
      markTeam();
      status.textContent = thread.comments.length ? "" : "아직 댓글이 없어요.";
      list.replaceChildren(...thread.comments.map(item => {
        const row = document.createElement("li");
        const identity = document.createElement("header");
        const label = document.createElement("strong");
        const time = document.createElement("time");
        const body = document.createElement("p");
        const team = roster.get(item.team);
        if (team) identity.insertAdjacentHTML("beforeend", teamLogo(team));
        label.textContent = `${teamShort[item.team] || team?.label || ""}팬${item.number}`;
        time.dateTime = new Date(item.created_at).toISOString();
        time.textContent = dateText.format(item.created_at);
        body.textContent = item.body;
        identity.append(label, time);
        row.append(identity, body);
        return row;
      }));
    };
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const team = fan.team || new FormData(form).get("fan-team");
      if (!textarea.value.trim() || !team) return;
      if (!guest) {
        guest = crypto.randomUUID();
        try { localStorage.setItem("stove-discussion-fan", JSON.stringify({guest})); } catch {}
      }
      draftId ||= crypto.randomUUID();
      submit.disabled = true;
      try {
        const result = await request(endpoint.href + "/comments", {method: "POST", headers: {"Content-Type": "application/json"},
          body: JSON.stringify({id: draftId, guest, team, body: textarea.value})});
        fan = result.fan;
        textarea.value = "";
        draftId = null;
        markTeam();
        try { await fetchThread(); }
        catch { status.textContent = "댓글은 등록됐어요. 목록은 잠시 뒤 다시 열어 주세요."; }
      } catch (error) {
        status.textContent = error.message || "댓글을 등록하지 못했어요.";
      } finally { submit.disabled = false; }
    });
    await fetchThread().catch(() => { status.textContent = "팬 댓글을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요."; });
  }
  function profileScouting(detail, title) {
    return detail.headline ? `<section class="profile-scouting" aria-label="${esc(title)}"><p class="profile-scouting-label">${esc(title)}</p><p class="profile-headline">${esc(detail.headline)}</p></section>` : "";
  }
  function profileEvaluation(detail) {
    const evaluation = detail.scouting;
    if (!evaluation) return "";
    return `<section class="profile-evaluation" aria-label="선수 장단점">
      <dl class="scouting-pair">
        <div class="scouting-strength"><dt>강점</dt><dd>${esc(evaluation.strength)}</dd></div>
        <div class="scouting-risk"><dt>관건</dt><dd>${esc(evaluation.risk)}</dd></div>
      </dl>
    </section>`;
  }
  function foreignContract(player, team) {
    const contract = player.contract || {};
    const usd = amount => {
      if (amount == null) return "공개 금액 확인 안 됨";
      const thousands = amount % 10000;
      return amount >= 10000
        ? `${Math.floor(amount / 10000).toLocaleString("ko-KR")}만${thousands ? " " + thousands.toLocaleString("ko-KR") : ""} 달러`
        : `${amount.toLocaleString("ko-KR")} 달러`;
    };
    const singleGuarantee = contract.guaranteed != null && (contract.total == null || contract.guaranteed === contract.total);
    const amountLabel = singleGuarantee ? "보장액"
      : contract.max_total || contract.options > 0 ? "최대 총액"
      : contract.total == null && contract.salary != null ? "연봉" : "총액";
    return `<section class="profile-section profile-side-card foreign-contract">
      <h3>KBO 계약</h3>
      <dl class="profile-facts">
        <dt>구단</dt><dd>${esc(team.label)}</dd>
        <dt>계약 기간</dt><dd>${esc(contract.term || data.foreign.season + "시즌")}</dd>
        <dt>${amountLabel}</dt><dd>${esc(usd(contract.total ?? contract.guaranteed ?? contract.salary))}</dd>
        ${contract.guaranteed != null && !singleGuarantee ? `<dt>보장액</dt><dd>${esc(usd(contract.guaranteed))}</dd>` : ""}
        <dt>계약금</dt><dd>${esc(usd(contract.signing_bonus))}</dd>
        ${contract.salary != null && contract.total != null ? `<dt>연봉</dt><dd>${esc(usd(contract.salary))}</dd>` : ""}
        ${contract.options != null ? `<dt>인센티브</dt><dd>${esc(usd(contract.options))}</dd>` : ""}
      </dl>
    </section>`;
  }
  function profilePitchMix(detail) {
    const mix = detail.pitch_mix;
    return `<section class="profile-section"><div class="profile-section-heading"><h3 id="profile-pitch-mix" tabindex="-1">구종 구성</h3></div>
      ${mix?.rows.length ? `<p class="profile-muted profile-coverage">${esc(mix.scope)}</p><div class="profile-table-scroll pitch-mix-scroll" tabindex="0" role="region" aria-label="구종별 기록 표"><table class="profile-table">
        <thead><tr><th scope="col">구종</th><th scope="col">사용률</th><th scope="col">평균 구속</th><th scope="col">구종가치</th></tr></thead>
        <tbody>${mix.rows.map(row => `<tr><th scope="row">${esc(row.pitch)}</th><td>${esc(row.usage ?? "—")}</td><td>${row.velocity == null ? "—" : `${esc(row.velocity)} km/h`}</td><td>${esc(row.value ?? "—")}</td></tr>`).join("")}</tbody></table></div>` : '<p class="profile-muted">확인된 구종별 기록 없음</p>'}
      ${mix?.note ? `<p class="profile-muted profile-coverage">${esc(mix.note)}</p>` : ""}</section>`;
  }
  function comparisonCard(id, candidate) {
    const portrait = data.players.find(player => player.id === id) || candidate;
    return `<button type="button" class="profile-compare" data-compare="${esc(id)}" aria-pressed="false" aria-controls="profile-comparison-result">
      <span class="comparison-portrait" aria-hidden="true">${photo(portrait)}</span>
      <span class="comparison-identity"><strong>${esc(candidate.name)}</strong><span>${esc(candidate.team)} · ${esc(candidate.comparison_position || candidate.position)}</span></span>
      <span class="comparison-action">+ 비교</span></button>`;
  }
  function faContractHistory(detail, player) {
    const history = detail.contracts || [];
    const contract = player?.current_contract;
    if (!contract) return history;
    const formatAmount = won => `${(won / 100_000_000).toLocaleString("ko-KR", {maximumFractionDigits: 4})}억 원`;
    const breakdown = [["계약금", contract.signing_bonus_won], ["연봉 합계", contract.salary_total_won], ["옵션", contract.options_won]]
      .filter(([, amount]) => amount != null).map(([label, amount]) => `${label} ${formatAmount(amount)}`).join(" · ");
    const label = `${data.fa_year}년 FA · `;
    return [{
      label: label + faStatus(player, true),
      value: [contract.term, contract.total_won == null ? null : `${contract.options_won > 0 ? "최대" : "총액"} ${formatAmount(contract.total_won)}`].filter(Boolean).join(" · ") || "계약 조건 미공개",
      breakdown,
    }, ...history.filter(entry => !entry.label.startsWith(label))];
  }
  function profileContractList(contracts) {
    return `<dl class="profile-contracts">${contracts.map(contract => `<div><dt>${esc(contract.label)}</dt><dd><strong>${esc(contract.value)}</strong>${contract.breakdown ? `<small>${esc(contract.breakdown)}</small>` : ""}</dd></div>`).join("")}</dl>`;
  }
  function faAnnouncement(player) {
    if (!["retained", "moved"].includes(player.contract_status)) return "";
    const announcement = data.fa_contract_announcements?.[player.id];
    const source = safeUrl(announcement?.url || player.contract_source_url);
    if (source === "#") return "";
    const trade = player.sign_and_trade;
    return profileAnnouncement(player, "FA 계약 확정", source, announcement?.headline || `${player.name} ${faStatus(player)} 발표`, announcement, trade);
  }
  function profileAnnouncement(player, label, source, headline, announcement, trade) {
    return `<section class="profile-announcement" aria-label="${label}">
      ${announcement?.image ? `<figure><img src="${esc(announcement.image)}" alt="${esc(player.name)} 계약 발표 사진" decoding="async"><figcaption>${esc(announcement.credit)}</figcaption></figure>` : ""}
      <div><p class="profile-announcement-label">${label}</p>
        <a href="${source}" target="_blank" rel="noopener noreferrer">${articleTitle(headline)}</a>
        ${trade ? `<p class="profile-trade-link">${esc(teamShort[trade.contract_team_key])}와 FA 계약 후 ${esc(teamShort[player.destination_team_key])}이 계약 승계 · <a href="#trade?trade=${encodeURIComponent(trade.trade_id)}">거래 상세 보기</a></p>` : ""}
      </div>
    </section>`;
  }
  function faRosterProfile(player) {
    const details = data.fa_details || {};
    const detail = details[player.id] || {};
    const kind = detail.kind || (player.position === "투수" ? "pitcher" : "hitter");
    const records = kind === "pitcher" ? "투수 기록" : "타자 기록";
    const candidates = (detail.comparisons || []).map(id => [id, details[id]]).filter(([, candidate]) => candidate?.kind === kind);
    const history = faContractHistory(detail, player);
    const contracts = history.length || !detail.salary ? history : [{label: "2026년 연봉", value: detail.salary}];
    const announcement = faAnnouncement(player);
    const [latest, ...otherArticles] = (detail.articles || []).filter(article => safeUrl(article.url) !== "#" && article.publisher !== "KBO" && !["video", "community"].includes(article.tier)
        && (!announcement || ![player.contract_source_url, data.fa_contract_announcements?.[player.id]?.url].includes(article.url)))
      .sort((a, b) => (b.published_at || b.date || "").localeCompare(a.published_at || a.date || "")).slice(0, 2);
    const articles = announcement && latest ? [latest, ...otherArticles] : otherArticles;
    return `<div class="profile-header">
      <div class="profile-heading">
      <div class="profile-identity">${photo(player)}<div>
        <p class="profile-meta">${esc(player.original_team)} · ${esc(player.position || "포지션 확인 중")}${detail.number ? ` · No. ${esc(detail.number)}` : ""}${player.grade ? ` · FA ${esc(player.grade)}등급` : ""}</p>
        <div class="profile-title"><h2 id="dialog-title" tabindex="-1" autofocus>${esc(player.name)}</h2><span class="status-chip" data-status="${esc(player.contract_status)}">${esc(faStatus(player))}</span></div>
        ${profileHandedness(detail, kind)}
      </div></div>
      ${profileCloseButton()}</div>
      ${profileSectionNav([
        ["profile-season-records", kind === "pitcher" ? "2026 투수 기록" : "2026 타격 기록"],
        ...(kind === "pitcher" ? [["profile-pitch-mix", "구종 구성"]] : []),
        ["profile-comparison", "비교 선수"],
        ...(articles.length ? [["profile-related-articles", "관련 기사"]] : []),
        ...(discussionApi ? [["profile-fan-discussion", "운영자 전망"]] : []),
      ])}
    </div>
      ${announcement || (latest ? `<div class="profile-latest">${evidenceChip(latest.tier || "reported")}<small>최신 · ${esc(latest.publisher)} · ${esc(latest.date)}</small><a href="${safeUrl(latest.url)}" target="_blank" rel="noopener noreferrer">${articleTitle(latest.title)}</a></div>` : "")}
    <div class="profile-grid">
      <div class="profile-stats">
        ${profileScouting(detail, "FA 시장 평가")}
        ${profileEvaluation(detail)}
        <section class="profile-section"><div class="profile-section-heading"><h3 id="profile-season-records" tabindex="-1">2026 정규시즌 ${records}</h3></div>${statsTable(detail, kind, [2026], `2026 정규시즌 ${records}`)}</section>
        <section class="profile-section"><h3>2023–2025 정규시즌</h3>${statsTable(detail, kind, profileYears.slice(1), `2023년부터 2025년 정규시즌 ${records}`)}</section>
        ${kind === "pitcher" ? profilePitchMix(detail) : ""}
        <section class="profile-section profile-comparison"><h3 id="profile-comparison" tabindex="-1">비교 가능한 선수</h3>
          <p class="profile-muted profile-compare-help">${kind === "pitcher" ? "비슷한 보직과 여러 시즌의 성적, 시장 가치를 기준으로 선정" : "비슷한 수비 포지션과 여러 시즌의 타격, 시장 가치를 기준으로 선정"}</p>
          ${candidates.length ? `<div class="profile-comparisons">${candidates.map(([id, candidate]) => comparisonCard(id, candidate)).join("")}</div>` : '<p class="profile-muted">확인한 비교 후보 없음</p>'}
        </section>
      </div>
      <aside class="profile-background" aria-label="선수 정보와 계약">
        <section class="profile-section profile-side-card"><h3>선수 정보</h3><dl class="profile-facts">
          <dt>키 · 몸무게</dt><dd>${esc(detail.size || "확인 중")}</dd>
          <dt>출신 학교</dt><dd>${esc(detail.schools?.join(" · ") || "확인 중")}</dd>
          <dt>역대 소속팀</dt><dd>${esc(detail.teams?.join(" → ") || player.original_team)}</dd>
        </dl></section>
        <section class="profile-section profile-side-card"><h3>FA 계약 · 연봉</h3>${contracts.length ? profileContractList(contracts) : '<p class="profile-muted">공개 금액 확인 중</p>'}</section>
        <section class="profile-section profile-side-card"><h3>수상 내역</h3>${detail.awards?.length ? `<ul class="profile-list">${detail.awards.map(award => `<li>${esc(award)}</li>`).join("")}</ul>` : '<p class="profile-muted">확인한 수상 내역 없음</p>'}</section>
      </aside>
    </div>
    <section id="profile-comparison-result" class="profile-section profile-wide" aria-labelledby="comparison-title" hidden><h3 id="comparison-title">시즌 기록 비교</h3><div class="compare-year" role="group" aria-label="비교 시즌"><span>시즌</span>${[...profileYears].reverse().map(value => `<button type="button" data-compare-year="${value}" aria-pressed="${value === 2026}">${value}</button>`).join("")}</div><p class="compare-scroll-hint">표를 좌우로 밀면 나머지 지표를 볼 수 있어요.</p><div class="profile-table-scroll" data-comparison-table role="region" aria-label="선수 비교표" tabindex="0" aria-live="polite"></div><section class="comparison-contracts" aria-labelledby="comparison-contract-title"><h4 id="comparison-contract-title">계약 규모 비교</h4><div class="comparison-contract-grid" data-comparison-contracts></div></section></section>
    ${articles.length ? `<section class="profile-section profile-wide"><h3 id="profile-related-articles" tabindex="-1">관련 기사</h3><ul class="profile-articles">${articles.map(article => `<li><a href="${safeUrl(article.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(article.publisher)} · ${esc(article.date)}</span><strong>${articleTitle(article.title)}</strong></a></li>`).join("")}</ul></section>` : ""}
    ${discussionPanel(player)}`;
  }
  function foreignVideo(video) {
    const id = video.id;
    if (typeof id === "string" && /^[\w-]{11}$/.test(id)) {
      return {...video, href: `https://www.youtube.com/watch?v=${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`};
    }
    if (/^https:\/\/www\.tving\.com\/(?:sports\/contents|contents\/sports)\/SB\d+$/.test(video.url)
        && /^https:\/\/image\.tving\.com\/ntgs\/sports\/kbo\/clip\/\d+\/thumbnail\/SB\d+\.jpg$/.test(video.thumbnail)) {
      return {...video, href: video.url};
    }
    if (/^https:\/\/www\.mlb\.com\/(?:[a-z0-9-]+\/)?video\/[a-z0-9-]+$/.test(video.url)
        && /^https:\/\/img\.mlbstatic\.com\/mlb-images\/image\/(?:upload|private)\/[\w:.,-]+\/mlb\/[\w-]+$/.test(video.thumbnail)) {
      return {...video, href: video.url};
    }
    return null;
  }
  function foreignProfile(player) {
    const team = data.teams.find(team => team.key === player.team_key);
    const detail = data.foreign.details?.[player.id] || {};
    const kind = player.position === "투수" ? "pitcher" : "hitter";
    const rows = foreignSeasons(detail);
    const scope = rows[0]?.league === "KBO" ? "KBO 정규시즌 기록" : "해외 정규시즌 기록";
    const metrics = foreignMetrics[kind].filter(([key]) => rows.some(({stats}) =>
      stats[key] != null && stats[key] !== "" && stats[key] !== "—"));
    const videos = (detail.videos || []).map(foreignVideo).filter(Boolean).slice(0, 2);
    const source = safeUrl(player.contract?.source_url || player.source_url);
    const announcement = player.contract_status === "confirmed" && source !== "#"
      ? profileAnnouncement(player, "계약 확정", source, player.source_title || `${player.full_name} 계약 발표`)
      : "";
    const list = items => items?.length
      ? `<ul class="profile-list">${items.map(item => `<li>${esc(item)}</li>`).join("")}</ul>`
      : '<p class="profile-muted">확인된 자료 없음</p>';
    return `<div class="profile-header"><div class="profile-heading">
      <div class="profile-identity">${photo(player)}<div>
        <p class="profile-meta">${esc(team.label)} · ${esc(player.position || "포지션 확인 중")} · ${player.slot_group === "asia" ? "아시아쿼터" : "외국인선수"}</p>
        <h2 id="dialog-title" tabindex="-1" autofocus>${esc(player.full_name)}</h2>
        ${detail.native_name ? `<p class="profile-native-name">${esc(detail.native_name)}</p>` : ""}
        ${profileHandedness(detail, kind)}
      </div></div>
      ${profileCloseButton()}
    </div>
      ${profileSectionNav([
        ["profile-season-records", kind === "pitcher" ? "투수 기록" : "타격 기록"],
        ...(kind === "pitcher" ? [["profile-pitch-mix", "구종 구성"]] : []),
        ...(videos.length ? [["profile-videos", kind === "pitcher" ? "투구 영상" : "타격 영상"]] : []),
      ])}
    </div>
    ${announcement}
    <div class="profile-grid">
      <div class="profile-stats">
        ${profileScouting(detail, "선수 유형")}
        ${profileEvaluation(detail)}
        <section class="profile-section">
          <div class="profile-section-heading"><h3 id="profile-season-records" tabindex="-1">${scope}</h3></div>
          ${rows.length ? `<p class="compare-scroll-hint">표를 좌우로 밀면 나머지 지표를 볼 수 있어요.</p><div class="profile-table-scroll" tabindex="0" role="region" aria-label="${scope}"><table class="profile-table foreign-stat-table" aria-label="${scope}">
            <thead><tr><th scope="col">시즌</th><th scope="col">리그 · 팀</th>${metrics.map(metricHeading).join("")}</tr></thead>
            <tbody>${rows.map(row => `<tr><th scope="row">${esc(row.season)}</th><td>${esc([row.league, row.team].filter(Boolean).join(" · "))}</td>${metrics.map(([key]) => `<td>${esc(row.stats[key] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
            : '<p class="profile-muted">확인된 시즌별 기록 없음</p>'}
          ${detail.coverage_note ? `<p class="profile-muted profile-coverage">${esc(detail.coverage_note)}</p>` : ""}
          ${detail.advanced?.note ? `<p class="profile-muted profile-coverage">${esc(detail.advanced.note)}</p>` : ""}
        </section>
        ${kind === "pitcher" ? profilePitchMix(detail) : ""}
        <section class="profile-section"><h3 id="profile-videos" tabindex="-1">${kind === "pitcher" ? "투구 영상" : "타격 영상"}</h3>
          ${videos.length ? `<ul class="profile-videos">${videos.map(video => `<li><a href="${esc(video.href)}" target="_blank" rel="noopener noreferrer"><span class="profile-video-thumb"><img src="${esc(video.thumbnail)}" loading="lazy" alt=""><span aria-hidden="true">▶</span></span><strong>${esc(video.title)}</strong><small>${esc(video.channel || "YouTube")}</small></a></li>`).join("")}</ul>`
            : '<p class="profile-muted">확인된 하이라이트 영상 없음</p>'}
        </section>
      </div>
      <aside class="profile-background" aria-label="선수 경력">
        <section class="profile-section profile-side-card"><h3>선수 정보</h3><dl class="profile-facts">
          <dt>키 · 몸무게</dt><dd>${esc(detail.size || "확인된 자료 없음")}</dd>
          <dt>학교</dt><dd>${detail.schools?.length ? `<ul class="profile-school-list">${detail.schools.map(school => `<li>${esc(school)}</li>`).join("")}</ul>` : "확인된 자료 없음"}</dd>
        </dl></section>
        ${foreignContract(player, team)}
        <section class="profile-section profile-side-card"><h3>선수 경력</h3>
          <h4>해외</h4>${list(detail.career)}<h4>KBO</h4>${list(detail.kbo_teams)}
        </section>
        <section class="profile-section profile-side-card"><h3>수상 경력</h3>${list(detail.awards)}</section>
      </aside>
    </div>`;
  }
  const lowerIsBetter = new Set(["ERA", "WHIP", "fip", "bb"]);
  const higherIsBetter = new Set(["AVG", "OBP", "SLG", "HR", "SB", "SV", "HLD", "wrc", "war", "k"]);
  function comparableNumber(value) {
    return value == null || value === "" ? NaN : Number(String(value).replace(/%$/, ""));
  }
  function comparisonContracts(id, detail) {
    const rosterPlayer = data.players.find(player => player.id === id);
    const contracts = faContractHistory(detail, rosterPlayer).filter(entry =>
      entry.label.includes("년 FA · ") || entry.label.includes("비FA 다년계약"));
    return `<section class="profile-side-card comparison-contract-player"><h5>${esc(detail.name)}</h5>
      ${contracts.length ? profileContractList(contracts) : '<p class="profile-muted">확인된 FA·다년계약 없음</p>'}</section>`;
  }
  function compareProfiles(button, year = 2026) {
    const details = data.fa_details || {};
    const player = details[dialogPlayerId];
    const candidate = details[button?.dataset.compare];
    if (!player || !candidate || candidate.kind !== player.kind) return;
    const result = dialog.querySelector("#profile-comparison-result");
    result.querySelector("#comparison-title").textContent = `${player.name} · ${candidate.name} 기록 비교`;
    dialog.querySelectorAll("[data-compare]").forEach(item => {
      item.setAttribute("aria-pressed", String(item === button));
      item.querySelector(".comparison-action").textContent = item === button ? "비교 중" : "+ 비교";
    });
    result.hidden = false;
    result.querySelectorAll("[data-compare-year]").forEach(item => item.setAttribute("aria-pressed", String(Number(item.dataset.compareYear) === year)));
    const first = kboSeason(player, year);
    const second = kboSeason(candidate, year);
    const metrics = metricsFor(player.kind, [first, second]);
    result.querySelector("[data-comparison-table]").innerHTML = `<table class="profile-table compare-table" aria-label="${esc(year)} 정규시즌 비교">
      <thead><tr><th scope="col">선수</th>${metrics.map(metricHeading).join("")}</tr></thead>
      <tbody>${[[player, first, second], [candidate, second, first]].map(([subject, season, rival]) => `<tr><th scope="row">${esc(subject.name)}</th>${metrics.map(([key]) => {
        const value = season?.[key];
        const number = comparableNumber(value);
        const other = comparableNumber(rival?.[key]);
        const leading = Number.isFinite(number) && Number.isFinite(other)
          && (lowerIsBetter.has(key) ? number < other : higherIsBetter.has(key) && number > other);
        return `<td${leading ? ' class="stat-leader"' : ""}>${esc(value ?? "—")}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table>`;
    const contractComparison = result.querySelector("[data-comparison-contracts]");
    if (contractComparison.dataset.candidate !== button.dataset.compare) {
      contractComparison.innerHTML = comparisonContracts(dialogPlayerId, player) + comparisonContracts(button.dataset.compare, candidate);
      contractComparison.dataset.candidate = button.dataset.compare;
    }
    return true;
  }
  function syncDialog(state) {
    const pool = faTabs.has(state.tab) ? data.players : state.tab === "foreign" ? data.foreign.players : [];
    const player = pool.find(p => p.id === state.player);
    const trade = state.tab === "trade" && data.events.find(event => event.category === "trade" && event.id === state.trade);
    if (!player && !trade) {
      if (dialog.open) {
        dialog.close();
        panel.querySelector(".foreign-board .is-selected")?.classList.remove("is-selected");
        panel.querySelector(`[data-player="${dialogPlayerId}"], [data-trade="${dialogPlayerId}"]`)?.focus({preventScroll: state.tab === "foreign"});
      }
      dialogPlayerId = null;
      return;
    }
    const isNewProfile = !dialog.open || dialogPlayerId !== player?.id;
    dialogPlayerId = trade ? trade.id : player.id;
    const isForeign = state.tab === "foreign";
    if (isForeign) panel.querySelector(`[data-player="${player.id}"]`)?.closest(".team-column")?.classList.add("is-selected");
    document.getElementById("dialog-content").innerHTML = trade ? tradeProfile(trade) : isForeign ? foreignProfile(player) : faRosterProfile(player);
    const discussion = dialog.querySelector("[data-discussion-player]");
    if (discussion) initDiscussion(discussion);
    if (!dialog.open) dialog.showModal();
    if (player && isNewProfile) window.trackStoveEvent?.("player_detail_open", {player_id: player.id, board_tab: state.tab});
    dialog.scrollTop = 0;
    profileJumpTarget = null;
    syncProfileSection();
  }
  tabs.addEventListener("click", event => {
    const target = event.target.closest("[data-tab]");
    if (!target) return;
    event.preventDefault();
    setRoute({tab: target.dataset.tab, player: null, team: null, trade: null});
    document.getElementById(`tab-${target.dataset.tab}`)?.focus({preventScroll: true});
  });
  tabs.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let index = data.tabs.findIndex(t => t.id === route().tab);
    index = event.key === "Home" ? 0 : event.key === "End" ? data.tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + data.tabs.length) % data.tabs.length;
    setRoute({tab: data.tabs[index].id, player: null, team: null, trade: null}, true);
    document.getElementById(`tab-${data.tabs[index].id}`)?.focus({preventScroll: true});
  });
  tabs.addEventListener("scroll", showTabOverflow, {passive: true});
  window.addEventListener("resize", showTabOverflow);
  panel.addEventListener("click", event => {
    const player = event.target.closest("[data-player]");
    const trade = event.target.closest("[data-trade]");
    const watch = event.target.closest(".watch-team");
    if (player) setRoute({player: player.dataset.player});
    if (trade) setRoute({trade: trade.dataset.trade});
    if (watch) selectWatchTeam(watch, true, event.pointerType === "mouse" ? watchPointer : null);
  });
  panel.addEventListener("pointermove", event => {
    if (!watchHover.matches || event.pointerType !== "mouse") return;
    watchPointer = {x: event.clientX, y: event.clientY};
    if (watchAnchorPoint) {
      // The old story collapsing can move another logo underneath a stationary pointer.
      if (Math.hypot(watchPointer.x - watchAnchorPoint.x, watchPointer.y - watchAnchorPoint.y) < 14) return;
      watchAnchorPoint = null;
    }
    const button = event.target.closest(".watch-team");
    if (button === watchHoverTarget) return;
    cancelWatchHover();
    if (!button || button.getAttribute("aria-expanded") === "true") return;
    watchHoverTarget = button;
    watchSwitchTimer = setTimeout(() => selectWatchTeam(button, false, watchPointer), 160);
  });
  panel.addEventListener("pointerover", event => {
    if (event.pointerType === "mouse" && watchClosingCard?.contains(event.target)) cancelWatchClose();
  });
  panel.addEventListener("pointerout", event => {
    if (!watchHover.matches || event.pointerType !== "mouse") return;
    const card = event.target.closest(".watch-card");
    if (!card || card.contains(event.relatedTarget) || !card.querySelector('.watch-team[aria-expanded="true"]')) return;
    cancelWatchClose();
    watchPointer = {x: event.clientX, y: event.clientY};
    watchClosingCard = card;
    watchCloseTimer = setTimeout(() => {
      const pointer = watchPointer;
      const nextCard = document.elementFromPoint(pointer.x, pointer.y)?.closest(".watch-card");
      const previousTop = nextCard?.getBoundingClientRect().top;
      cancelWatchClose();
      if (nextCard === card) return;
      showWatchTeam(card, null);
      preserveWatchPosition(nextCard, previousTop, pointer);
    }, 220);
  });
  panel.addEventListener("pointerleave", cancelWatchHover);
  panel.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const card = event.target.closest(".watch-card");
    const active = card?.querySelector('.watch-team[aria-expanded="true"]');
    if (!active) return;
    event.preventDefault();
    cancelWatchHover();
    cancelWatchClose();
    showWatchTeam(card, null);
    active.focus();
  });
  function outsideDialog(event) {
    if (event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom;
  }
  let backdropPressed = false;
  let profileJumpTarget = null;
  function syncProfileSection() {
    const nav = dialog.querySelector(".profile-section-nav");
    if (!dialog.open || !nav) return;
    const buttons = [...nav.querySelectorAll("[data-profile-section]")];
    const boundary = nav.closest(".profile-header").getBoundingClientRect().bottom + 18;
    const atBottom = dialog.scrollTop > 2 && dialog.scrollHeight - dialog.scrollTop - dialog.clientHeight <= 2;
    const current = profileJumpTarget || buttons.findLast(button => {
      const heading = document.getElementById(button.dataset.profileSection);
      return heading && heading.getBoundingClientRect().top < (atBottom ? dialog.getBoundingClientRect().bottom : boundary);
    })?.dataset.profileSection;
    for (const button of buttons) {
      if (button.dataset.profileSection === current) button.setAttribute("aria-current", "location");
      else button.removeAttribute("aria-current");
    }
  }
  dialog.addEventListener("scroll", syncProfileSection, {passive: true});
  for (const event of ["wheel", "touchmove", "pointerdown"]) {
    dialog.addEventListener(event, () => { profileJumpTarget = null; }, {passive: true});
  }
  dialog.addEventListener("keydown", event => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) profileJumpTarget = null;
  });
  function scrollToProfileSection(target) {
    const header = dialog.querySelector(".profile-header");
    dialog.scrollTo({
      top: dialog.scrollTop + target.getBoundingClientRect().top - dialog.getBoundingClientRect().top - header.offsetHeight - 14,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  dialog.addEventListener("pointerdown", event => { backdropPressed = outsideDialog(event); });
  dialog.addEventListener("click", event => {
    if (event.target.closest("[data-close]") || (backdropPressed && outsideDialog(event))) {
      setRoute({player: null, trade: null});
      return;
    }
    const sectionId = event.target.closest("[data-profile-section]")?.dataset.profileSection;
    if (sectionId) {
      const heading = dialog.querySelector(`#${sectionId}`);
      if (heading) {
        profileJumpTarget = sectionId;
        syncProfileSection();
        heading.focus({preventScroll: true});
        scrollToProfileSection(heading);
      }
      return;
    }
    const button = event.target.closest("[data-compare]");
    const year = event.target.closest("[data-compare-year]")?.dataset.compareYear;
    const comparisonYear = Number(year || dialog.querySelector('[data-compare-year][aria-pressed="true"]')?.dataset.compareYear || 2026);
    if ((button || year) && compareProfiles(button || dialog.querySelector('[data-compare][aria-pressed="true"]'), comparisonYear) && button) {
      window.trackStoveEvent?.("player_compare", {player_id: dialogPlayerId, compared_player_id: button.dataset.compare, season: comparisonYear});
    }
    if (button) scrollToProfileSection(dialog.querySelector("#profile-comparison-result"));
  });
  dialog.addEventListener("cancel", event => { event.preventDefault(); setRoute({player: null, trade: null}); });
  function trackArticleClick(event) {
    const article = event.target.closest(".watch-evidence a, .profile-articles a, .profile-latest a, .profile-announcement a, .trade-profile-sources a");
    if (!article || !/^https:\/\//.test(article.getAttribute("href"))) return;
    const playerId = article.closest(".watch-card")?.querySelector("[data-player]")?.dataset.player
      || (dialog.contains(article) && route().player);
    window.trackStoveEvent?.("article_click", {
      board_tab: route().tab,
      link_domain: article.hostname,
      ...(playerId ? {player_id: playerId} : {})
    });
  }
  document.addEventListener("click", trackArticleClick);
  document.addEventListener("auxclick", event => { if (event.button === 1) trackArticleClick(event); });
  dialog.addEventListener("error", event => {
    if (event.target.matches(".profile-video-thumb img")) event.target.hidden = true;
  }, true);
  window.addEventListener("hashchange", render);
  document.addEventListener("visibilitychange", refreshContractBoards);
  window.setInterval(refreshContractBoards, 60_000);
  render();
})();
