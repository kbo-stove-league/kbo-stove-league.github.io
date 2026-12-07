"""Turn newly verified domestic FA contracts into Instagram review drafts."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageFont

from collect_news import DATA_PREFIX, ROOT


LINK = "https://kbo-stove-league.github.io/?utm_source=instagram&utm_medium=social&utm_campaign=stove_league#fa"
KINDS = {"retained": "잔류", "moved": "이적"}


def read_board(path):
    value = path.read_text(encoding="utf-8").strip()
    if not value.startswith(DATA_PREFIX) or not value.endswith(";"):
        raise ValueError(f"Unexpected board format: {path}")
    return json.loads(value[len(DATA_PREFIX):-1])


def won(value):
    billions, remainder = divmod(value, 100_000_000)
    if not remainder:
        return f"{billions}억 원"
    if remainder % 10_000 == 0:
        return f"{billions}억 {remainder // 10_000:,}만 원" if billions else f"{remainder // 10_000:,}만 원"
    return f"{value:,}원"


def make_draft(folder, player, teams, source, publisher, day, terms, font_path):
    folder.mkdir(parents=True, exist_ok=True)
    origin = teams[player["team_key"]]
    status = KINDS[player["contract_status"]]
    destination = teams[player.get("destination_team_key") or player["team_key"]]
    headline = f'{player["name"]}, {destination} {status}'
    route = f"{origin} → {destination}" if status == "이적" else destination
    total = terms.get("total_won")
    options = terms.get("options_won")
    amount = f'{"최대 " if terms.get("max_total") or options else ""}{won(total)}' if total else ""
    key_terms = " · ".join(filter(None, (terms.get("term"), amount)))
    breakdown = [
        f"{label} {won(terms[key])}"
        for label, key in (("계약금", "signing_bonus_won"), ("연봉 합계", "salary_total_won"), ("옵션", "options_won"))
        if key in terms
    ]
    byline = " · ".join(filter(None, (publisher, day)))
    lines = [f"⚾ {headline}", "", f"2027 FA | {route}"]
    if key_terms:
        lines.append(key_terms)
    if breakdown:
        lines.append(" · ".join(breakdown))
    lines += ["", "구단별 계약 현황과 선수 기록 비교는 프로필 링크에서 ↓", "", f"출처: {byline}", source,
              "", "#KBO #스토브리그 #FA"]
    (folder / "caption.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

    image = Image.new("RGB", (1080, 1350), "#202222")
    draw = ImageDraw.Draw(image)
    paper = "#F9F5EB"
    muted = "#C9CCCF"

    def line(text, y, size, color=paper, bold=False):
        font = ImageFont.truetype(str(font_path), size)
        while draw.textlength(text, font=font) > 916:
            size -= 2
            font = ImageFont.truetype(str(font_path), size)
        draw.text((82, y), text, font=font, fill=color, stroke_width=int(bold), stroke_fill=color)

    draw.rectangle((82, 104, 134, 116), fill="#F14046")
    line("KBO STOVE LEAGUE", 146, 44, bold=True)
    draw.line((82, 248, 998, 248), fill="#747777", width=2)
    line("2027 FA  /  계약 확정", 312, 42, muted)
    line(player["name"], 405, 149, bold=True)
    line(f"{destination} {status}", 606, 85, "#FF6366", bold=True)
    line(key_terms or route, 790, 67, bold=True)
    line(route if key_terms else "", 900, 37, muted)
    draw.line((82, 1061, 998, 1061), fill="#747777", width=2)
    line(f"출처  {byline}", 1090, 29, muted)
    line("구단별 계약과 선수 비교는 프로필 링크에서", 1182, 36)
    image.save(folder / "card.jpg", quality=94, subsampling=0)
    (folder / "bio-link.txt").write_text(LINK + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--board", type=Path, default=ROOT / "board-data.js")
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--before", type=Path)
    selection.add_argument("--samples", type=Path)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    board = read_board(args.board)
    if args.before:
        before = {player["id"]: player["contract_status"] for player in read_board(args.before)["players"]}
        samples = {}
    else:
        before = {}
        samples = json.loads(args.samples.read_text(encoding="utf-8"))
    teams = {team["key"]: team["label"] for team in board["teams"]}
    count = 0
    for player in board["players"]:
        player_id = player["id"]
        if player["contract_status"] not in KINDS or not (
            before.get(player_id) == "pending" or player_id in samples
        ):
            continue
        sample = samples.get(player_id, {})
        source = sample.get("url", player.get("contract_source_url"))
        if not source or urlsplit(source).scheme != "https":
            raise ValueError(f"Missing verified HTTPS source for {player_id}")
        evidence = next(
            (item for item in board["fa_details"][player_id].get("articles", []) if item["url"] == source),
            {},
        )
        publisher = sample.get("publisher") or evidence.get("publisher") or urlsplit(source).netloc
        day = sample.get("date") or evidence.get("date") or ""
        terms = sample.get("terms") or player.get("current_contract") or {}
        make_draft(args.output / player_id, player, teams, source, publisher, day, terms, args.font)
        count += 1
    print(f"Generated {count} Instagram drafts.")


if __name__ == "__main__":
    main()
