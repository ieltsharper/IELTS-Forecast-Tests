# One-shot guides – progress (Forecast Tests)

2026-11-25: all 30 Reading passages have a "Hướng dẫn One-Shot" (`strategy`).

## Tooling
- `python _generator/oneshot-dump.py reading <slug>` prints passage, questions and key (`--list` lists slugs).
- Guide source: `_generator/strategy/reading/<slug>.json`.
- `node _generator/oneshot-apply.mjs reading --check` validates; without `--check` it writes `strategy` into `data/reading.json`; then `node _generator/build-site.mjs`.
- IMPORTANT: `build_data.py` from `src/` sets `strategy: []`; after any data rebuild re-run the apply script, then build-site.
- Questions without an official key (paternity Q20–21, plants Q37–40) are not covered. Paternity heading for paragraph E is doubtful (flagged in a note); key kept.

## Tổng hợp theo topic

Guide mới nằm ở `_generator/strategy/<topic>/<slug>.json`, `study.mjs` đưa vào trang khi build.

| Topic | Xong | Còn lại |
|---|---|---|
| reading | 30/30 | xong |
