"""Publish FA status from recent club notices and verified announcement reports."""

from datetime import datetime, timedelta, timezone
from html import unescape
import json
import re
import urllib.parse
import urllib.request

from collect_news import DATA_PREFIX, KOREA, ROOT


KBO = "https://www.koreabaseball.com/MediaNews/News/"
SAMSUNG_NEWS = "https://www.samsunglions.com/intro/intro02.asp"
LISTS = [f"{KBO}{section}/List.aspx" for section in ("KboPhoto", "BreakingNews")]
TEAMS = {
    "samsung": r"삼성(?:\s*라이온즈)?",
    "kt": r"KT(?:\s*(?:위즈|WIZ))?",
    "kia": r"KIA(?:\s*타이거즈)?",
    "lg": r"LG(?:\s*트윈스)?",
    "doosan": r"두산(?:\s*베어스)?",
    "ssg": r"SSG(?:\s*랜더스)?",
    "lotte": r"롯데(?:\s*자이언츠)?",
    "nc": r"NC(?:\s*다이노스)?",
    "hanwha": r"한화(?:\s*이글스)?",
    "kiwoom": r"키움(?:\s*히어로즈)?",
}
LINK = re.compile(r'<a\b[^>]*href="(View\.aspx\?bdSe=\d+)"[^>]*>(.*?)</a>', re.S | re.I)
ANNOUNCER = re.compile(
    r"^(?:프로야구\s+)?" + "(?:" + "|".join(f"(?P<{key}>{name})" for key, name in TEAMS.items()) + ")"
    r'(?:\s*구단)?(?:은|는|이|가)\s+(?:(?P<day>\d{1,2})일\s+)?\s*(?:이날\s+)?(?P<claim>.+?)'
    r'\s*[”"]?\s*(?:라고|고)\s*(?:공식(?:적으로)?\s*)?(?:발표했다|밝혔다)(?=[.\s]|$)',
    re.I,
)
SIGNED = re.compile(r"(?:FA|자유계약선수(?:\(FA\))?)\s*계약(?:을)?\s*(?:체결했|맺었|마쳤|완료했)다", re.I)
NON_CONFIRMATION = re.compile(r"비\s*FA|예정|보류|부인|철회|알려졌|계약설", re.I)


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=12) as response:
        final = urllib.parse.urlsplit(response.geturl())
        if final.scheme != "https" or final.hostname != urllib.parse.urlsplit(url).hostname:
            raise ValueError("Unexpected source response origin")
        return response.read().decode(response.headers.get_content_charset() or "utf-8")


def plain(markup):
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", markup)).split())


def contract_terms(text):
    terms = {}
    term = re.search(r"계약\s*기간\s*(\d{1,2}\s*년(?:\s*\+\s*\d{1,2}\s*년?)?)", text)
    if not term:
        term = re.search(r"(?<!\d)(\d{1,2}\s*년(?:\s*\+\s*\d{1,2}\s*년?)?)", text)
    amount_patterns = {
        "total_won": r"총액\s*(\d{1,3})\s*억\s*원",
        "signing_bonus_won": r"계약금(?:은|이)?\s*(\d{1,3})\s*억\s*원",
        "salary_total_won": r"연봉(?:\s*(?:총액|합계))?\s*(\d{1,3})\s*억\s*원",
        "options_won": r"(?:옵션|인센티브)(?:은|는)?\s*(\d{1,3})\s*억\s*원|총\s*(\d{1,3})\s*억\s*원\s*규모의\s*인센티브",
    }
    if term:
        terms["term"] = re.sub(r"\s+", "", term[1])
    for key, pattern in amount_patterns.items():
        match = re.search(pattern, text)
        if match:
            terms[key] = int(next(value for value in match.groups() if value)) * 100_000_000
    salary = re.search(r"연봉은\s*([^.]*)", text)
    if salary and "salary_total_won" not in terms:
        rates = re.findall(r"(20\d{2})(?:\s*[~∼]\s*(20\d{2}))?년\s*(?:각\s*)?(\d{1,3})\s*억\s*원", salary[1])
        annual = {year: int(amount) for start, end, amount in rates for year in range(int(start), int(end or start) + 1)}
        if annual and terms.get("term") == f"{len(annual)}년" and max(annual) - min(annual) + 1 == len(annual):
            terms["salary_total_won"] = sum(annual.values()) * 100_000_000
    if re.search(r"최대\s*총액", text):
        terms["max_total"] = True
    return terms


def samsung_notices(pending_names, now):
    page = fetch(SAMSUNG_NEWS)
    rows = re.findall(r'<td class="tit">\s*<a href="([^"]+)"[^>]*>(.*?)</a>.*?<td class="dat">\s*(\d{4}-\d{2}-\d{2})', page, re.S)
    if not rows:
        raise ValueError("No dated rows found in Samsung club news")
    cutoff = (now.date() - timedelta(days=2)).isoformat()
    for path, markup, date in rows:
        title = plain(markup)
        route = urllib.parse.urlsplit(unescape(path))
        idx = urllib.parse.parse_qs(route.query).get("idx", [""])[0]
        names = [name for name in pending_names if name in title]
        if not cutoff <= date <= now.date().isoformat() or not idx.isdigit() or len(names) != 1:
            continue
        if not re.search(r"\bFA\b.*계약\s*(?:완료|체결)", title) or NON_CONFIRMATION.search(title):
            continue
        url = f"{SAMSUNG_NEWS}?act=view&idx={idx}"
        page = fetch(url)
        body = re.search(r'<div class="con" id="con">(.*?)</div>', page, re.S)
        if not body:
            continue
        paragraphs = [plain(block) for block in re.findall(r"<p\b[^>]*>(.*?)</p>", body[1], re.S)]
        paragraphs = [text for text in paragraphs if text][:2]
        lead = paragraphs[0] if paragraphs else ""
        signed = SIGNED.search(lead)
        if signed and names[0] in lead[:signed.start()] and not NON_CONFIRMATION.search(lead):
            yield names[0], (("samsung", date, contract_terms(" ".join(paragraphs))), url)


def club_announcement(markup, name, roster_names, now):
    body = re.search(r'<span id="[^"]*_lblContents">(.*?)</span>', markup, re.S)
    if not body:
        return None
    for block in re.findall(r"<p\b[^>]*>(.*?)</p>", body[1], re.S | re.I)[:5]:
        match = ANNOUNCER.match(re.sub(r"^\[[^\]]+\]\s*", "", plain(block)))
        if not match:
            continue
        claim = match["claim"]
        signed = SIGNED.search(claim)
        day = match["day"]
        # Require a recent explicit date and one named FA in the signing statement.
        recent = [now - timedelta(days=i) for i in range(3)]
        date = next((date for date in recent if str(date.day) == day), None)
        if not date or not signed or name not in claim[:signed.start()]:
            continue
        if any(other != name and other in claim for other in roster_names):
            continue
        if NON_CONFIRMATION.search(claim):
            continue
        team = next(key for key in TEAMS if match[key])
        return team, date.date().isoformat(), contract_terms(claim)
    return None


def update(board, now):
    pending = {player["name"]: player for player in board["players"] if player["contract_status"] == "pending"}
    roster_names = {player["name"] for player in board["players"]}
    matches = {name: [] for name in pending}
    try:
        for name, evidence in samsung_notices(pending, now):
            matches[name].append(evidence)
    except (OSError, ValueError) as error:
        print(f"Samsung club news unavailable: {error}")
    visited = set()
    for listing in LISTS:
        page = fetch(listing)
        links = LINK.findall(page)
        if not links:
            raise ValueError(f"No articles found in KBO listing: {listing}")
        for path, markup in links:
            title = plain(markup)
            names = [name for name in pending if name in title]
            url = urllib.parse.urljoin(listing, path)
            if len(names) != 1 or url in visited:
                continue
            visited.add(url)
            announcement = club_announcement(fetch(url), names[0], roster_names, now)
            if announcement:
                matches[names[0]].append((announcement, url))

    updated_ids = set()
    labels = {team["key"]: team["label"] for team in board["teams"]}
    for name, evidence in matches.items():
        if not evidence or len({(team, day) for (team, day, _), _ in evidence}) != 1:
            continue
        fields = {field for (_, _, contract), _ in evidence for field in contract}
        if any(len({contract[field] for (_, _, contract), _ in evidence if field in contract}) > 1
               for field in fields):
            continue
        (team, day, _), url = evidence[0]
        contract = {field: value for (_, _, terms), _ in evidence for field, value in terms.items()}
        player = pending[name]
        retained = team == player["team_key"]
        player.update(
            contract_status="retained" if retained else "moved",
            destination_team_key=None if retained else team,
            contract_source_url=url,
            current_contract=contract or None,
        )
        articles = board["fa_details"][player["id"]].setdefault("articles", [])
        articles.insert(0, {
            "title": f"{name}, {labels[team]} {'잔류' if retained else '이적'} 발표",
            "publisher": "삼성 라이온즈" if url.startswith(SAMSUNG_NEWS + "?") else "KBO 뉴스 · 구단 발표 인용",
            "date": day,
            "url": url,
            "tier": "official",
        })
        updated_ids.add(player["id"])
        print(f"Verified {name}: {team}, {day}")

    if updated_ids:
        watch = board["fa_watch"]
        watch["players"] = [player for player in watch["players"] if player["player_id"] not in updated_ids]
        board["fa_status"].update(
            checked_on=now.date().isoformat(),
            updated_at=now.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
        )
    return len(updated_ids)


def main():
    path = ROOT / "board-data.js"
    raw = path.read_text(encoding="utf-8").strip()
    if not raw.startswith(DATA_PREFIX) or not raw.endswith(";"):
        raise ValueError("Unexpected public board data format")
    board = json.loads(raw[len(DATA_PREFIX):-1])
    count = update(board, datetime.now(KOREA))
    if count:
        encoded = json.dumps(board, ensure_ascii=False, indent=2).replace("<", "\\u003c")
        path.write_text(f"{DATA_PREFIX}{encoded};\n", encoding="utf-8")
    print(f"{count} FA contracts met automatic publication criteria.")


if __name__ == "__main__":
    main()
