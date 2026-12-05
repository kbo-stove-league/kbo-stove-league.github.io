"""Publish FA status only from a recent, unambiguous club announcement in KBO news."""

from datetime import datetime, timedelta, timezone
from html import unescape
import json
import re
import urllib.parse
import urllib.request

from collect_news import DATA_PREFIX, KOREA, ROOT


KBO = "https://www.koreabaseball.com/MediaNews/News/"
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
SIGNED = re.compile(r"(?<!비)\s*(?:FA|자유계약선수(?:\(FA\))?)\s*계약(?:을)?\s*(?:체결했|맺었)다", re.I)


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=12) as response:
        final = urllib.parse.urlsplit(response.geturl())
        if final.scheme != "https" or final.hostname != "www.koreabaseball.com":
            raise ValueError("Unexpected KBO response origin")
        return response.read().decode(response.headers.get_content_charset() or "utf-8")


def plain(markup):
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", markup)).split())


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
        if re.search(r"비\s*FA|예정|보류|부인|철회|알려졌|계약설", claim, re.I):
            continue
        contract = {}
        term = re.search(r"(?<!\d)(\d{1,2}\s*년(?:\s*\+\s*\d{1,2}\s*년?)?)", claim)
        total = re.search(r"총액\s*(\d{1,3})\s*억\s*(?:원|(?=\())", claim)
        if term:
            contract["term"] = re.sub(r"\s+", "", term[1])
        if total:
            contract["total_won"] = int(total[1]) * 100_000_000
        team = next(key for key in TEAMS if match[key])
        return team, date.date().isoformat(), contract
    return None


def update(board, now):
    pending = {player["name"]: player for player in board["players"] if player["contract_status"] == "pending"}
    roster_names = {player["name"] for player in board["players"]}
    matches = {name: [] for name in pending}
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
        if any(len({contract[field] for (_, _, contract), _ in evidence if field in contract}) > 1
               for field in ("term", "total_won")):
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
            "publisher": "KBO 뉴스 · 구단 발표 인용",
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
