"""Publish individual foreign-player signings verified against announcement sources."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
import re
from urllib.parse import urljoin

from collect_news import DATA_PREFIX, KOREA, ROOT
from update_fa import LINK, LISTS, TEAMS, fetch, plain


LG_NEWS = "https://www.lg.co.kr/media/release"
MARKET = re.compile(r"외국인|아시아\s*쿼터")
SIGNED = re.compile(r"재계약(?:에\s*합의했|했|을\s*체결했|\s*완료했)다|(?:계약(?:을)?\s*(?:체결했|맺었|완료했)|영입했)다")
RUMOR = re.compile(r"계약설|협상\s*중|(?:재)?계약\s*불발|결별|보류권|재계약\s*불가|FA\s*계약")
AMOUNT = r"(\d+(?:\.\d+)?)\s*만\s*(?:US\s*)?달러"


def extract(claim, title, category, date, url, known):
    if RUMOR.search(title) or not (MARKET.search(title) or MARKET.search(claim)):
        return None
    for sentence in re.split(r"(?<=다)[.]\s*|\n+", claim):
        signed = SIGNED.search(sentence)
        if not signed or RUMOR.search(sentence):
            continue
        primary = sentence[:signed.end()]
        if re.search(r"등\s*(?:외국인)?\s*\d+명|\d+명\s*전원|각각", primary):
            continue
        person = re.search(
            r"(?:외국인|아시아\s*쿼터)\s*(?:(?:우완|좌완|우타|좌타)\s*)?"
            r"(?:(?:투수|타자|선수|내야수|외야수|포수)\s*)?"
            r"([가-힣][가-힣 ]{1,24}?)(?:\s*\([^)]{1,90}\))*\s*(?:과|와)(?=[\s“\"])",
            primary,
        )
        if person:
            name = person[1].strip()
        else:
            names = [name for name in known if name in primary and name in title]
            if len(names) != 1:
                continue
            name = names[0]
        if name.split()[-1] not in title or re.search(r"전원|\d+명|을|를", name):
            continue
        total = re.search(r"(?:최대\s*)?총액\s*" + AMOUNT, primary)
        if not total:
            total = re.search(r"\d+\s*년\s*" + AMOUNT, primary)
        if not total:
            continue
        contract = {"currency": "USD", "total": int(float(total[1]) * 10_000), "source_url": url}
        duration = re.search(r"(?<!\d)([12]\s*년(?:\s*\+\s*1\s*년)?)", primary)
        if duration:
            contract["term"] = re.sub(r"\s+", "", duration[1])
        for key, label in [("signing_bonus", "계약금"), ("salary", "연봉"), ("options", "(?:인센티브|옵션)")]:
            amount = re.search(label + r"\s*" + AMOUNT, primary)
            if amount:
                contract[key] = int(float(amount[1]) * 10_000)
        breakdown = ("signing_bonus", "salary", "options")
        if all(key in contract for key in breakdown) and sum(contract[key] for key in breakdown) != contract["total"]:
            continue
        role = re.search(r"(?:외국인|아시아\s*쿼터)\s*(?:우완\s*|좌완\s*)?(투수|외야수|내야수|포수|타자)", claim)
        hand = re.search(r"(우완|좌완)", primary)
        position = role[1] if role else "투수" if hand else None
        return {
            "team_key": category, "name": name.split()[-1], "full_name": name,
            "slot_group": "asia" if re.search(r"아시아\s*쿼터", title + " " + primary) else "foreign",
            "position": position, "contract": contract, "announcement_date": date,
            "source_url": url, "source_title": title, "new_signing": "재계약" not in signed[0],
        }
    return None


def lg_items(now, known):
    page = fetch(LG_NEWS)
    for card in re.findall(r'<li class="list-item">(.*?)</li>', page, re.S):
        source = re.search(r'href="release/(\d+)"', card)
        values = dict((key, plain(value)) for key, value in re.findall(
            r'<(?:span|em) class="(category|tit|txt|day)">(.*?)</(?:span|em)>', card, re.S))
        if not source or values.get("category") != "LG트윈스" or not {"tit", "txt", "day"} <= values.keys():
            continue
        date = values["day"].replace(".", "-")
        if not (now.date() - timedelta(days=2)).isoformat() <= date <= now.date().isoformat():
            continue
        url = f"{LG_NEWS}/{source[1]}"
        result = extract(values["txt"], values["tit"], "lg", date, url, known)
        if result and result["position"] is None:
            article = plain(fetch(url))
            if re.search(r"선발진|선발\s*투수|평균자책점", article):
                result["position"] = "투수"
        if result:
            yield result


def kbo_items(now, known):
    visited = set()
    for listing in LISTS:
        for path, markup in LINK.findall(fetch(listing)):
            title = plain(markup)
            url = urljoin(listing, path)
            if url in visited or RUMOR.search(title) or not MARKET.search(title) or not re.search(r"계약|영입", title):
                continue
            visited.add(url)
            body = re.search(r'<span id="[^"]*_lblContents">(.*?)</span>', fetch(url), re.S)
            if not body:
                continue
            for block in re.findall(r"<p\b[^>]*>(.*?)</p>", body[1], re.S)[:8]:
                paragraph = re.sub(r"^\[[^\]]+\]\s*", "", plain(block))
                announcement = re.match(
                    r"^(?:프로야구\s+)?" + "(?:" + "|".join(f"(?P<{key}>{team})" for key, team in TEAMS.items()) + ")"
                    r'(?:\s*구단)?(?:은|는|이|가)\s*(?:(?P<before>\d{1,2})일\s*)?(?P<claim>.+?)'
                    r'\s*[”"]?\s*(?:라고|고)\s*(?:(?P<after>\d{1,2})일\s*)?(?:공식\s*)?(?:발표했다|밝혔다)',
                    paragraph, re.I)
                if not announcement:
                    continue
                day = announcement["before"] or announcement["after"]
                date = next((now.date() - timedelta(days=i) for i in range(3)
                             if str((now.date() - timedelta(days=i)).day) == day), None)
                if not date:
                    continue
                team = next(key for key in TEAMS if announcement[key])
                claim = announcement["claim"].strip(' “"') + "고"
                claim = re.sub(r"(했|맺었|마쳤)다?고$", r"\1다", claim)
                result = extract(claim, title, team, date.isoformat(), url, known)
                if result:
                    yield result
                    break


def update(board, now):
    foreign = board["foreign"]
    known = {p["name"] for p in foreign["players"]}
    evidence = defaultdict(list)
    for read in (lg_items, kbo_items):
        try:
            for item in read(now, known):
                evidence[item["team_key"], item["name"]].append(item)
        except (OSError, ValueError) as error:
            print(f"{read.__name__}: {error}")
    changed = 0
    for (team, name), items in evidence.items():
        if len({i["announcement_date"] for i in items}) != 1 or len({i["contract"]["total"] for i in items}) != 1:
            continue
        item = items[0]
        for key in ("term", "signing_bonus", "salary", "options"):
            values = {i["contract"][key] for i in items if key in i["contract"]}
            if len(values) > 1:
                break
            if values:
                item["contract"][key] = values.pop()
        else:
            for existing in foreign["players"]:
                if existing["team_key"] == team and existing["name"] == name:
                    # Already verified for this season. Keep curated profile and evidence.
                    break
            else:
                group = item["slot_group"]
                if not item["position"] or sum(p["team_key"] == team and p["slot_group"] == group
                                                for p in foreign["players"]) >= (1 if group == "asia" else 3):
                    print(f"Needs profile or slot review: {team} {name}")
                    continue
                ids = {p["id"] for p in foreign["players"]}
                player_id = next(f"f-{team}-{i:02d}" for i in range(1, 100) if f"f-{team}-{i:02d}" not in ids)
                foreign["players"].append({"id": player_id, "contract_status": "confirmed", **item})
                changed += 1
                print(f"Verified foreign signing: {team} {name} {item['announcement_date']}")
    if changed:
        foreign["checked_on"] = now.date().isoformat()
        foreign["updated_at"] = now.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    return changed


def main():
    path = ROOT / "board-data.js"
    raw = path.read_text(encoding="utf-8").strip()
    if not raw.startswith(DATA_PREFIX) or not raw.endswith(";"):
        raise ValueError("Unexpected public board data format")
    board = json.loads(raw[len(DATA_PREFIX):-1])
    changes = update(board, datetime.now(KOREA))
    if changes:
        encoded = json.dumps(board, ensure_ascii=False, indent=2).replace("<", "\\u003c")
        path.write_text(f"{DATA_PREFIX}{encoded};\n", encoding="utf-8")
    print(f"{changes} foreign contracts met automatic publication criteria.")


if __name__ == "__main__":
    main()
