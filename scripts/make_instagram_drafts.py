"""Turn newly verified domestic FA and non-FA extensions into review drafts."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageFont

from collect_news import DATA_PREFIX, ROOT


LINK = "https://kbo-stove-league.github.io/?utm_source=instagram&utm_medium=social&utm_campaign=stove_league#fa"
KINDS = {"retained": "잔류", "moved": "이적"}
PROFILE_CTA = ("⚾ 프로필 링크에서 관심 있는 FA 선수의 시즌별 스탯과 시장 평가, "
               "운영자 전망을 확인하고 팬 댓글에 내 의견을 남겨보세요.")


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


def make_draft(folder, player, teams, source, publisher, day, terms, font_path, evaluation):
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
    lines = [f"⚾ {headline}"]
    if evaluation:
        lines.extend(("", evaluation.rstrip(".") + "."))
    lines.append("")
    if key_terms:
        lines.append(f"💰 계약 규모는 {key_terms.replace(' · ', ' ')}입니다.")
    if breakdown:
        lines.append(" · ".join(breakdown))
    lines += ["", PROFILE_CTA, "", f"📄 계약 발표 | {byline}", source,
              "", f"#{player['name']} #{destination.replace(' ', '')} #KBO #프로야구 #스토브리그 #FA"]
    write_draft(folder, player["name"], f"{destination} {status}", "2027 FA  /  계약 확정",
                key_terms or route, route if key_terms else "", byline, "#fa", lines, font_path)


def make_extension_draft(folder, event, team, font_path):
    source = event["source_url"]
    if urlsplit(source).scheme != "https":
        raise ValueError(f"Missing verified HTTPS source for {event['id']}")
    byline = " · ".join(filter(None, (event.get("source_title"), event.get("announced_on"))))
    name = event["name"]
    amount = event.get("amount", "")
    summary = event.get("summary", "")
    lines = [f"⚾ {name}, {team}와 비FA 다년계약", "",
             f"💰 계약 규모는 {amount}입니다." if amount else "💰 비FA 다년계약이 확정됐습니다.",
             summary, "", "⚾ 프로필 링크의 ‘비FA 계약’ 탭에서 다년계약과 영입을 모아볼 수 있습니다.",
             "", f"📄 계약 발표 | {byline}", source, "",
             f"#{name} #{team.replace(' ', '')} #비FA #다년계약 #KBO #프로야구 #스토브리그"]
    write_draft(folder, name, f"{team} 잔류", "비FA 다년계약", amount, "", byline, "#non-fa", lines, font_path)


def write_draft(folder, name, outcome, label, amount, note, byline, tab, lines, font_path):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "caption.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (folder / "review.txt").write_text(
        "검토용 초안입니다. 사진 출처와 원본 윤곽을 검수한 4:5 카드로 교체하세요.\n"
        "사이트의 시장 평가, 확인된 경기 기록과 실제 운영자 전망으로 문안을 검수하고, "
        "최종 카드와 캡션을 함께 보여 준 뒤 사용자 승인 시에만 게시하세요.\n",
        encoding="utf-8",
    )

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
    line(label, 312, 42, muted)
    line(name, 405, 149, bold=True)
    line(outcome, 606, 85, "#FF6366", bold=True)
    line(amount, 790, 67, bold=True)
    line(note, 900, 37, muted)
    draw.line((82, 1061, 998, 1061), fill="#747777", width=2)
    line(f"출처  {byline}", 1090, 29, muted)
    line("구단별 계약과 선수 비교는 프로필 링크에서", 1182, 36)
    image.save(folder / "card.jpg", quality=94, subsampling=0)
    (folder / "bio-link.txt").write_text(LINK.replace("#fa", tab) + "\n", encoding="utf-8")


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
        previous_board = read_board(args.before)
        before = {player["id"]: player["contract_status"] for player in previous_board["players"]}
        previous_extensions = {event["id"] for event in previous_board.get("events", [])
                               if event.get("status") == "confirmed"}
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
        detail = board.get("fa_details", {}).get(player_id, {})
        evidence = next(
            (item for item in detail.get("articles", []) if item["url"] == source),
            {},
        )
        publisher = sample.get("publisher") or evidence.get("publisher") or urlsplit(source).netloc
        day = sample.get("date") or evidence.get("date") or ""
        terms = sample.get("terms") or player.get("current_contract") or {}
        make_draft(args.output / player_id, player, teams, source, publisher, day, terms, args.font,
                   detail.get("headline"))
        count += 1
    if args.before:
        for event in board.get("events", []):
            if (event.get("category"), event.get("type"), event.get("status")) != ("non_fa", "extension", "confirmed"):
                continue
            if event["id"] not in previous_extensions:
                make_extension_draft(args.output / event["id"], event, teams[event["team_key"]], args.font)
                count += 1
    print(f"Generated {count} Instagram drafts.")


if __name__ == "__main__":
    main()
