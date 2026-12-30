# Translating the site

The rules and word lists the Russian, Japanese, Chinese and Korean translations were made with (2026-12-26).
Give them to whoever translates a new text, person or model, so the same English word keeps the same translation.
The tool is `scripts/site/i18n.py`; it checks rule 1 and that no text is missing.

Tlonix is a Linux distribution built on NixOS with an AI guide called Virgil. You translate the website's texts
from English. The readers are ordinary people and Linux people; the English is plain, short and exact, and the
translation must be the same: natural, idiomatic, the way a careful native writer would say it. Never word for word,
never marketing gloss, never longer than it needs to be. Do not add or leave out facts.

## Hard rules

1. Numbered tags such as `<0>…</0>`, `<1/>`, `<12>…</12>` stand for links, emphasis and other elements. Keep every
   tag of the English, with the same numbers, each exactly as often as in the English. You may reorder them when the
   grammar needs it, and the words between a pair are translated like the rest.
2. Placeholders in braces such as `{count}`, `{shown}`, `{names}`, `{when}` stay exactly as they are.
3. Real HTML in a text (`<p>`, `<a href="…">`, `<code>`, `<strong>`, `&amp;`, `&nbsp;`) stays as it is; translate only
   the words. Never change an `href`.
4. Never translate: product and project names (Tlonix, Virgil, Loki, OrangeCat, Klangy, Catbot, NixOS, Nix, KDE
   Plasma, GitHub, Bitcoin, Lightning, arXiv, OpenAlex and the like), commands, code, file names, paths, addresses,
   option names, key names (Meta, Ctrl, Shift, Alt, Space, Enter, Esc), version numbers, licence names.
5. Titles of books, papers, films and music, names of people, publishers, journals and conferences stay in their
   original form. A text that is only such a title, a name, a citation, code or a number is returned unchanged.
6. Numbers and dates keep their facts; write them the way your language does.
7. A Log entry (`site/log/*.json`) follows the same rules; its links carry the language's folder (`ru/install.html`).

## Style

- Typography of your language: its own quotation marks and punctuation.
- Headlines stay short. Buttons and menu names stay one to three words.
- Where the English is a fragment (a label, a table cell), the translation is one too.
- The same English term gets the same translation everywhere: the lists below.

## Russian

Address the reader as «вы» (lower case). Quotation marks «…». Use the letter ё only where a word would otherwise be misread.

Terms: World / Worlds (a living scene on the desktop, capitalised in English) → Мир / Миры; Today's World → Мир дня; the sky → небо; the spiral → спираль; Library → Библиотека; Log → Журнал; Frontier → Фронтир; Overview → Обзор; Getting started → Первые шаги; Install → Установка; Manual → Руководство; Virgil, the guide → Virgil, проводник; guide (Virgil) → проводник; Hardware → Оборудование; Mission → Миссия; Privacy → Приватность; desktop → рабочий стол; Settings → Настройки; Sign in → Войти; Menu → Меню; preprint, not peer reviewed → препринт, не рецензирован; works today → работает сегодня; rollback → откат; generation (of the system) → поколение; flake → flake.

## Japanese

Polite です・ます style for sentences; labels and headings in noun form. Use Japanese punctuation (、。「」). No space between Japanese and Latin words unless needed for reading.

Terms: World / Worlds (a living scene on the desktop) → ワールド; Today's World → 今日のワールド; the sky → 空; the spiral → スパイラル; Library → ライブラリ; Log → ログ; Frontier → フロンティア; Overview → 概要; Getting started → はじめに; Install → インストール; Manual → マニュアル; Virgil, the guide → 案内役のVirgil; guide (Virgil) → 案内役; Hardware → ハードウェア; Mission → ミッション; Privacy → プライバシー; desktop → デスクトップ; Settings → 設定; Sign in → サインイン; Menu → メニュー; preprint, not peer reviewed → プレプリント（査読前）; works today → 現在動作; rollback → ロールバック; generation (of the system) → 世代; flake → flake.

## Simplified Chinese (Mainland usage)

Address the reader as 你. Use full-width Chinese punctuation (，。：；“”). Put a space between Chinese and Latin words or numbers.

Terms: World / Worlds (a living scene on the desktop) → 世界; Today's World → 今日世界; the sky → 天空; the spiral → 螺旋; Library → 文库; Log → 日志; Frontier → 前沿; Overview → 概览; Getting started → 快速上手; Install → 安装; Manual → 手册; Virgil, the guide → 向导 Virgil; guide (Virgil) → 向导; Hardware → 硬件; Mission → 使命; Privacy → 隐私; desktop → 桌面; Settings → 设置; Sign in → 登录; Menu → 菜单; preprint, not peer reviewed → 预印本，未经同行评审; works today → 现已可用; rollback → 回滚; generation (of the system) → 世代; flake → flake.

## Korean

Formal polite 합니다 style for sentences; labels and headings in noun form. Korean spacing rules; loanwords by the National Institute of Korean Language spelling.

Terms: World / Worlds (a living scene on the desktop) → 월드; Today's World → 오늘의 월드; the sky → 하늘; the spiral → 나선; Library → 라이브러리; Log → 로그; Frontier → 프런티어; Overview → 개요; Getting started → 시작하기; Install → 설치; Manual → 매뉴얼; Virgil, the guide → 안내자 Virgil; guide (Virgil) → 안내자; Hardware → 하드웨어; Mission → 미션; Privacy → 개인정보 보호; desktop → 데스크톱; Settings → 설정; Sign in → 로그인; Menu → 메뉴; preprint, not peer reviewed → 프리프린트(동료 심사 전); works today → 현재 작동; rollback → 롤백; generation (of the system) → 세대; flake → flake.

Borges's titles take the form each language knows them by: «Сад расходящихся тропок», 八岐の園, 小径分岔的花园, 두 갈래로 갈라지는 오솔길들의 정원, and so on.
Status words stay short: they stand in narrow columns on a phone (Russian planned → в планах).
