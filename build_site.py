#!/usr/bin/env python3
"""
Multi-Page Static Book Builder for 'やる夫で学ぶ CPU 回路【全10章】'
Generates from yaruo_cpu_circuit.md:
  - index.html        : Cover, Cast, Mermaid Evolution Roadmap, & 10-Chapter Card Grid
  - ch01.html..ch10.html : Dedicated page per chapter with Prev/Next navigation
  - appendix.html     : Full Generation Comparison Table + Q1-Q10 Drill + References
  - all.html          : Complete Single-Page Edition (for Ctrl+F search & printing)

Features:
  - Build-Time KaTeX SSR (Node.js + katex.min.js, throwOnError: true -> ZERO raw $ leaks!)
  - Multi-character Yaruo-thread dialogue cards (やる夫 / やらない夫 / 長門有希 / できる夫 / 涼宮ハルヒ)
  - Lightbox zooming with already KaTeX-rendered figcaption HTML
  - Responsive sticky sidebar TOC, reading progress bar, Dark/Light theme toggle
"""
import os, re, html, json, subprocess

SITE_DIR = os.path.dirname(os.path.abspath(__file__))
MD_PATH  = os.path.join(SITE_DIR, "yaruo_cpu_circuit.md")
KATEX_JS = os.environ.get("KATEX_JS", "katex")

DEMO_SPECS = {
    "sta_timing": {
        "title": "STA セットアップ＆ホールド時間・クロックスキュー体感シミュレータ",
        "hint": "（　´_ゝ`）「Hold 違反の罠」を押してからクロック周期を遅くしてみろ。Setup と違って絶対に直らないのが体感できるぞ。",
    },
    "adder_race": {
        "title": "Ripple-Carry vs Carry-Select vs Kogge-Stone 32-bit 加算器対決",
        "hint": "（　´_ゝ`）最悪連鎖 (0xFFFFFFFF + 1) で「伝播アニメ再生」を押してみろ。32 段直列と 5 段並列木の差が一発だ。",
    },
    "pipeline_hazard": {
        "title": "RISC-V 5 段パイプライン ＆ フォワーディング / Load-Use ストール体験",
        "hint": "（　´_ゝ`）フォワーディングを OFF→ON に切り替えてみろ。さらに「Load-Use の壁」でどうしても 1 サイクル止まる理由を見ろ。",
    },
    "cache_explorer": {
        "title": "ダイレクトマップ vs 2-Way セット連想 L1 キャッシュ ＆ スラッシング体験",
        "hint": "（　´_ゝ`）「スラッシング地獄」を 1-Way で回してから 2-Way へ切り替えてみろ。同じ容量なのにヒット率が激変するぞ。",
    },
    "ooo_tomasulo": {
        "title": "Out-of-Order 実行エンジン（Rename → CAM 発行 → ROB 順序コミット）",
        "hint": "（　´_ゝ`）「1サイクル進める」で追ってみろ。先頭の lw がミスで止まっている間に、後ろの命令がレジスタ名変更で追い越すぞ。",
    },
    "branch_pred": {
        "title": "分岐予測（1-bit vs 2-bit 飽和カウンタ vs 2-Level 履歴）＆ 洗浄ロス体験",
        "hint": "（　´_ゝ`）「4回ループ」と「交互パターン」で 3 方式を比べてみろ。1-bit が交互パターンで全滅する様子がよく分かるぞ。",
    },
}

_MATH_QUEUE = []

def queue_math(expr, display_mode=False):
    idx = len(_MATH_QUEUE)
    _MATH_QUEUE.append({"expr": expr, "display": display_mode})
    return f"\x01KATEX_{idx}\x01"

def batch_render_katex(html_map):
    if not _MATH_QUEUE:
        return html_map
    node_code = r"""
const fs = require('fs');
const katex = require(process.argv[1]);
const items = JSON.parse(fs.readFileSync(0, 'utf8'));
const rendered = items.map((it, i) => {
  try {
    return katex.renderToString(it.expr, {
      displayMode: !!it.display,
      throwOnError: true,
      strict: 'ignore',
      output: 'htmlAndMathml'
    });
  } catch (e) {
    console.error(`KaTeX ERROR at #${i} (display=${it.display}): ${e.message} | expr=${it.expr}`);
    process.exit(1);
  }
});
process.stdout.write(JSON.stringify(rendered));
"""
    proc = subprocess.run(
        ["node", "-e", node_code, KATEX_JS],
        input=json.dumps(_MATH_QUEUE).encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"KaTeX SSR failed:\n{proc.stderr.decode('utf-8', errors='replace')}")
    rendered_list = json.loads(proc.stdout.decode("utf-8"))

    # Replace placeholders across all pages cleanly using a single regex pass per page
    def repl(m):
        idx = int(m.group(1))
        khtml = rendered_list[idx]
        if _MATH_QUEUE[idx]["display"]:
            return f'<div class="math-display">{khtml}</div>'
        return f'<span class="math-inline">{khtml}</span>'

    pat = re.compile(r'\x01KATEX_(\d+)\x01')
    return {k: pat.sub(repl, v) for k, v in html_map.items()}

def format_inline(text):
    tokens = []
    def stash(s):
        idx = len(tokens)
        tokens.append(s)
        return f"\x00TOK{idx}\x00"

    text = re.sub(r'``\s*(.+?)\s*``', lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)
    text = re.sub(r'`([^`\n]+)`', lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)
    text = re.sub(r'(?<!\\)(?<!\$)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)',
                  lambda m: stash(queue_math(m.group(1), display_mode=False)), text)

    def repl_link(m):
        lbl = format_inline_simple(m.group(1))
        url = html.escape(m.group(2), quote=True)
        target = ' target="_blank" rel="noopener noreferrer"' if url.startswith("http") else ""
        return stash(f'<a href="{url}"{target}>{lbl}</a>')
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', repl_link, text)

    text = text.replace("<br>", "\x00BR\x00")
    text = html.escape(text)
    text = text.replace("\x00BR\x00", "<br>")

    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*\n]+)\*(?!\*)', r'<em>\1</em>', text)

    for i, val in enumerate(tokens):
        text = text.replace(f"\x00TOK{i}\x00", val)
    return text

def format_inline_simple(text):
    text = html.escape(text)
    text = re.sub(r'`([^`]+)`', lambda m: f"<code>{m.group(1)}</code>", text)
    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<em>\1</em>', text)
    return text

SV_KEYWORDS = {
    "module", "endmodule", "input", "output", "inout", "logic", "wire", "reg",
    "parameter", "localparam", "int", "integer", "signed", "unsigned", "assign",
    "always_comb", "always_ff", "always_latch", "always", "begin", "end",
    "if", "else", "unique", "priority", "case", "casez", "casex", "default",
    "endcase", "for", "genvar", "generate", "endgenerate", "posedge", "negedge",
    "or", "and", "not", "typedef", "enum", "struct", "packed", "package",
    "endpackage", "interface", "endinterface", "function", "endfunction", "return",
}
C_KEYWORDS = {
    "if", "else", "for", "while", "return", "int", "unsigned", "char", "void",
    "size_t", "uint8_t", "uint32_t", "uint64_t", "const", "static", "volatile",
}
ASM_OPCODES = {
    "add", "sub", "addi", "and", "or", "xor", "slt", "sll", "srl", "sra",
    "lw", "sw", "lb", "sb", "beq", "bne", "blt", "bge", "jal", "jalr",
    "lui", "auipc", "nop", "ret", "call", "mret", "vsetvl", "vle32.v",
    "vfmacc.vv", "vse32.v", "lfence",
}

def highlight_code(code_body, lang):
    """Build-time zero-dependency syntax highlighter for SystemVerilog, C, and RISC-V ASM."""
    lang = (lang or "text").lower()
    if lang in ("systemverilog", "sv", "verilog"):
        # Tokenize comments, strings, sized/unsized SV literals, system funcs, identifiers, operators
        tok_re = re.compile(
            r'(?P<comment>//[^\n]*|/\*[\s\S]*?\*/)'
            r'|(?P<str>"(?:\\.|[^"\\])*")'
            r'|(?P<lit>\b\d+\s*\'[sS]?[bBdDhHoO][0-9a-fA-FxXzZ_]+|\'[01xXzZ]\b|\b0x[0-9a-fA-F_]+\b|\b\d+\b)'
            r'|(?P<sys>\$[A-Za-z_]\w*)'
            r'|(?P<ident>\b[A-Za-z_]\w*\b)'
            r'|(?P<op><=|>=|==|!=|&&|\|\||\+=|\|=|[?:~^&|<>])'
        )
        prev_kw = ""
        out = []
        pos = 0
        for m in tok_re.finditer(code_body):
            if m.start() > pos:
                out.append(html.escape(code_body[pos:m.start()]))
            kind = m.lastgroup
            val = m.group(0)
            esc = html.escape(val)
            if kind == "comment":
                out.append(f'<span class="tok-cmt">{esc}</span>')
            elif kind == "str":
                out.append(f'<span class="tok-str">{esc}</span>')
            elif kind == "lit":
                out.append(f'<span class="tok-num">{esc}</span>')
            elif kind == "sys":
                out.append(f'<span class="tok-sys">{esc}</span>')
            elif kind == "op":
                out.append(f'<span class="tok-op">{esc}</span>')
            elif kind == "ident":
                if prev_kw == "module":
                    out.append(f'<span class="tok-mod">{esc}</span>')
                elif val in SV_KEYWORDS:
                    out.append(f'<span class="tok-kw">{esc}</span>')
                elif val.isupper() and len(val) >= 2:
                    out.append(f'<span class="tok-const">{esc}</span>')
                else:
                    out.append(esc)
                prev_kw = val
            else:
                out.append(esc)
            pos = m.end()
        if pos < len(code_body):
            out.append(html.escape(code_body[pos:]))
        return "".join(out)

    if lang == "c":
        tok_re = re.compile(
            r'(?P<comment>//[^\n]*|/\*[\s\S]*?\*/)'
            r'|(?P<num>\b0x[0-9a-fA-F]+\b|\b\d+\b)'
            r'|(?P<ident>\b[A-Za-z_]\w*\b)'
        )
        out, pos = [], 0
        for m in tok_re.finditer(code_body):
            if m.start() > pos:
                out.append(html.escape(code_body[pos:m.start()]))
            k, v = m.lastgroup, html.escape(m.group(0))
            if k == "comment": out.append(f'<span class="tok-cmt">{v}</span>')
            elif k == "num": out.append(f'<span class="tok-num">{v}</span>')
            elif k == "ident" and m.group(0) in C_KEYWORDS: out.append(f'<span class="tok-kw">{v}</span>')
            else: out.append(v)
            pos = m.end()
        if pos < len(code_body): out.append(html.escape(code_body[pos:]))
        return "".join(out)

    if lang in ("asm", "text"):
        # Highlight RISC-V assembly snippets cleanly (comments #, opcodes, x0-x31 / p0-p99 regs)
        if re.search(r'\b(add|sub|addi|lw|sw|beq|and|or)\s+[xp]\d+', code_body):
            tok_re = re.compile(
                r'(?P<comment>#[^\n]*)'
                r'|(?P<reg>\b[xp]\d+\b)'
                r'|(?P<op>\b[a-z][a-z0-9.]*\b)'
                r'|(?P<num>\b\d+\b)'
            )
            out, pos = [], 0
            for m in tok_re.finditer(code_body):
                if m.start() > pos:
                    out.append(html.escape(code_body[pos:m.start()]))
                k, raw_v = m.lastgroup, m.group(0)
                v = html.escape(raw_v)
                if k == "comment": out.append(f'<span class="tok-cmt">{v}</span>')
                elif k == "reg": out.append(f'<span class="tok-sys">{v}</span>')
                elif k == "op" and raw_v in ASM_OPCODES: out.append(f'<span class="tok-kw">{v}</span>')
                elif k == "num": out.append(f'<span class="tok-num">{v}</span>')
                else: out.append(v)
                pos = m.end()
            if pos < len(code_body): out.append(html.escape(code_body[pos:]))
            return "".join(out)

    return html.escape(code_body)

def parse_markdown(md):
    lines = md.splitlines()
    out = []
    toc = []
    headings_meta = []
    i = 0
    n = len(lines)
    sec_counter = 0
    sub_counter = 0
    hist_counter = 0
    col_counter = 0

    def is_table_sep(line):
        return bool(re.match(r'^\s*\|?[\s:\-]+\|[\s:\-|]+\|?\s*$', line))

    def parse_table_row(line):
        s = line.strip()
        if s.startswith("|"): s = s[1:]
        if s.endswith("|"): s = s[:-1]
        return [c.strip() for c in s.split("|")]

    used_demos = []

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        m_demo = re.match(r'^<!--\s*DEMO:([a-z0-9_]+)(?:\s+(open|closed))?\s*-->$', stripped)
        if m_demo:
            demo_id = m_demo.group(1)
            is_open = (m_demo.group(2) != "closed")
            open_attr = " open" if is_open else ""
            cta_text = "閉じる ▲" if is_open else "開いて触る ▼"
            assert demo_id in DEMO_SPECS, f"Unknown demo directive: {demo_id}"
            spec = DEMO_SPECS[demo_id]
            used_demos.append(demo_id)
            demo_anchor = f"demo-{demo_id}"
            headings_meta.append(("demo", demo_anchor, f'🧪 体験デモ：{spec["title"]}'))
            out.append(
                f'<details id="{demo_anchor}" class="demo-card" data-demo="{demo_id}"{open_attr}>'
                f'<summary>'
                f'<span class="demo-badge">🧪 動かして体感</span>'
                f'<span class="demo-title">{html.escape(spec["title"])}</span>'
                f'<span class="demo-cta">{cta_text}</span>'
                f'</summary>'
                f'<div class="demo-body">'
                f'<p class="demo-hint">{format_inline(spec["hint"])}</p>'
                f'<div class="demo-mount"></div>'
                f'</div>'
                f'</details>'
            )
            i += 1
            continue

        if re.match(r'^---+$', stripped):
            out.append('<hr class="section-divider">')
            i += 1
            continue

        m_fence = re.match(r'^```(\w*)\s*$', stripped)
        if m_fence:
            lang = m_fence.group(1).lower()
            buf = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            code_body = "\n".join(buf)
            if lang == "mermaid":
                out.append(f'<div class="mermaid-card"><div class="mermaid">\n{html.escape(code_body)}\n</div></div>')
            else:
                lang_label_map = {
                    "systemverilog": "SystemVerilog (合成可能 RTL)",
                    "sv": "SystemVerilog",
                    "verilog": "Verilog",
                    "c": "C",
                    "asm": "RISC-V Assembly",
                }
                badge_lbl = lang_label_map.get(lang, "")
                if not badge_lbl and re.search(r'\b(add|sub|addi|lw|sw|beq|and|or)\s+[xp]\d+', code_body):
                    badge_lbl = "RISC-V Assembly"
                hdr_html = f'<div class="code-hdr"><span class="code-lang">{html.escape(badge_lbl)}</span></div>' if badge_lbl else ""
                hl_html = highlight_code(code_body, lang)
                out.append(f'<div class="code-block">{hdr_html}<pre class="diagram-pre"><code class="lang-{lang or "text"}">{hl_html}</code></pre></div>')
            continue

        if stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 4:
                math_body = stripped[2:-2].strip()
                i += 1
            else:
                buf = [stripped[2:]]
                i += 1
                while i < n and not lines[i].strip().endswith("$$"):
                    buf.append(lines[i])
                    i += 1
                if i < n:
                    buf.append(lines[i].strip()[:-2])
                    i += 1
                math_body = "\n".join(buf).strip()
            out.append(queue_math(math_body, display_mode=True))
            continue

        if stripped.startswith("<details>"):
            i += 1
            summary_html = "解答・解説を表示"
            inner_lines = []
            while i < n and not lines[i].strip().startswith("</details>"):
                ls = lines[i].strip()
                m_sum = re.match(r'^<summary>(.*)</summary>$', ls)
                if m_sum:
                    summary_html = m_sum.group(1)
                else:
                    inner_lines.append(lines[i])
                i += 1
            i += 1
            inner_html, _, inner_demos, _ = parse_markdown("\n".join(inner_lines))
            used_demos.extend(inner_demos)
            out.append(f'<details class="drill-details"><summary>{summary_html}</summary><div class="drill-body">{inner_html}</div></details>')
            continue

        if stripped.startswith(">"):
            q_lines = []
            while i < n and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r'^>\s?', '', lines[i].strip()))
                i += 1
            alert_type = "note"
            if q_lines and re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]):
                alert_type = re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]).group(1).lower()
                q_lines = q_lines[1:]
            inner_html, _, inner_demos, _ = parse_markdown("\n".join(q_lines))
            used_demos.extend(inner_demos)
            label_map = {"note": "NOTE", "tip": "HISTORY / 小話", "important": "IMPORTANT", "warning": "WARNING", "caution": "CAUTION"}
            badge_txt = label_map[alert_type]
            id_attr = ""
            first_q = q_lines[0].strip() if q_lines else ""
            if alert_type == "tip" and ("歴史" in first_q or "コラム" in first_q):
                hist_counter += 1
                hid = f"history-{hist_counter}"
                id_attr = f' id="{hid}"'
                htitle = re.sub(r'^\*\*|\*\*$', '', first_q)
                headings_meta.append(("history", hid, htitle))
                if "コラム" in first_q:
                    badge_txt = "COLUMN / 歴史＆比較コラム"
            elif alert_type == "note" and "コラム" in first_q:
                col_counter += 1
                cid = f"column-{col_counter}"
                id_attr = f' id="{cid}"'
                ctitle = re.sub(r'^\*\*|\*\*$', '', first_q)
                headings_meta.append(("column", cid, ctitle))
                badge_txt = "COLUMN / 深掘りコラム"
            out.append(f'<div{id_attr} class="callout callout-{alert_type}"><div class="callout-badge">{badge_txt}</div>{inner_html}</div>')
            continue

        m_h = re.match(r'^(#{1,4})\s+(.*)$', stripped)
        if m_h:
            lvl = len(m_h.group(1))
            raw_title = m_h.group(2).strip()
            if lvl == 1:
                out.append(f'<h1 class="doc-title">{format_inline(raw_title)}</h1>')
            elif lvl == 2:
                if raw_title.startswith("──"):
                    out.append(f'<p class="doc-subtitle">{format_inline(raw_title)}</p>')
                else:
                    sec_counter += 1
                    sid = f"sec-{sec_counter}"
                    clean_toc = re.sub(r'[`*]', '', raw_title)
                    toc.append((sid, clean_toc))
                    headings_meta.append((2, sid, raw_title))
                    out.append(f'<h2 id="{sid}" class="chapter-h2">{format_inline(raw_title)}</h2>')
            elif lvl == 3:
                if raw_title.startswith("──"):
                    out.append(f'<p class="chapter-tagline">{format_inline(raw_title)}</p>')
                else:
                    sub_counter += 1
                    hid = f"sub-{sub_counter}"
                    headings_meta.append((3, hid, raw_title))
                    out.append(f'<h3 id="{hid}" class="chapter-h3">{format_inline(raw_title)}</h3>')
            else:
                sub_counter += 1
                hid = f"sub-{sub_counter}"
                headings_meta.append((4, hid, raw_title))
                out.append(f'<h4 id="{hid}" class="chapter-h4">{format_inline(raw_title)}</h4>')
            i += 1
            continue

        m_img = re.match(r'^!\[([^\]]*)\]\(([^)]+)\)\s*$', stripped)
        if m_img:
            alt = html.escape(m_img.group(1), quote=True)
            src = html.escape(m_img.group(2), quote=True)
            cap = ""
            if i + 1 < n and lines[i+1].strip().startswith("*") and lines[i+1].strip().endswith("*"):
                cap = lines[i+1].strip()[1:-1]
                i += 2
            else:
                i += 1
            out.append(
                f'<figure class="fig-card">'
                f'<div class="fig-img-wrap" data-zoom-src="{src}">'
                f'<img src="{src}" alt="{alt}" loading="lazy">'
                f'<span class="zoom-hint">クリックで拡大</span>'
                f'</div>'
                f'<figcaption>{format_inline(cap) if cap else alt}</figcaption>'
                f'</figure>'
            )
            continue

        if "|" in stripped and i + 1 < n and is_table_sep(lines[i+1]):
            headers = parse_table_row(lines[i])
            aligns_raw = parse_table_row(lines[i+1])
            aligns = []
            for a in aligns_raw:
                a = a.strip()
                if a.startswith(":") and a.endswith(":"): aligns.append("center")
                elif a.endswith(":"): aligns.append("right")
                else: aligns.append("left")
            i += 2
            rows = []
            while i < n and "|" in lines[i] and lines[i].strip():
                rows.append(parse_table_row(lines[i]))
                i += 1
            th_html = "".join(f'<th style="text-align:{aligns[k] if k < len(aligns) else "left"}">{format_inline(h)}</th>' for k, h in enumerate(headers))
            tr_html = []
            for r in rows:
                tds = "".join(f'<td style="text-align:{aligns[k] if k < len(aligns) else "left"}">{format_inline(c)}</td>' for k, c in enumerate(r))
                tr_html.append(f"<tr>{tds}</tr>")
            out.append(f'<div class="table-wrap"><table><thead><tr>{th_html}</tr></thead><tbody>{"".join(tr_html)}</tbody></table></div>')
            continue

        # Speaker Dialogue Block (pure text + classic kaomoji badge, zero image icons)
        SPEAKER_RE = r'^`(.+)`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$'
        m_spk = re.match(SPEAKER_RE, stripped)
        if m_spk:
            kaomoji = m_spk.group(1)
            speaker = m_spk.group(2)
            spk_map = {
                "やる夫": ("yaruo", "やる夫"),
                "やらない夫": ("yaranaio", "やらない夫"),
                "長門": ("nagato", "長門有希"),
                "長門有希": ("nagato", "長門有希"),
                "できる夫": ("dekiruo", "できる夫"),
                "ハルヒ": ("haruhi", "涼宮ハルヒ"),
                "涼宮ハルヒ": ("haruhi", "涼宮ハルヒ"),
            }
            role, badge = spk_map[speaker]
            i += 1
            body_lines = []
            while i < n and lines[i].strip() and not re.match(r'^(#{1,4}\s|```|!\[|\$\$|>|---|\||<!--\s*DEMO:|`.+`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$|[-*]\s|\d+\.\s)', lines[i].strip()):
                body_lines.append(lines[i].strip())
                i += 1
            body_html = "<br>".join(format_inline(bl) for bl in body_lines)
            out.append(
                f'<div class="dialogue dialogue-{role}">'
                f'<div class="dlg-avatar"><span class="dlg-kaomoji">{html.escape(kaomoji)}</span><span class="dlg-name">{badge}</span></div>'
                f'<div class="dlg-bubble">{body_html}</div>'
                f'</div>'
            )
            continue

        if re.match(r'^([-*]|\d+\.)\s+', stripped):
            is_ol = bool(re.match(r'^\d+\.\s+', stripped))
            tag = "ol" if is_ol else "ul"
            items = []
            while i < n:
                lcur = lines[i]
                ls = lcur.strip()
                if not ls:
                    break
                indent = len(lcur) - len(lcur.lstrip(" "))
                m_top = re.match(r'^(?:\d+\.|[-*])\s+(.*)$', ls)
                if m_top and indent < 2:
                    items.append([m_top.group(1), []])
                    i += 1
                elif m_top and indent >= 2 and items:
                    items[-1][1].append(m_top.group(1))
                    i += 1
                elif indent >= 2 and items:
                    items[-1][0] += " " + ls
                    i += 1
                else:
                    break
            li_html = []
            for main_txt, sub_list in items:
                sub_html = ""
                if sub_list:
                    sub_html = "<ul>" + "".join(f"<li>{format_inline(s)}</li>" for s in sub_list) + "</ul>"
                li_html.append(f"<li>{format_inline(main_txt)}{sub_html}</li>")
            out.append(f'<{tag} class="md-list">{"".join(li_html)}</{tag}>')
            continue

        p_lines = []
        while i < n and lines[i].strip() and not re.match(r'^(#{1,4}\s|```|!\[|\$\$|>|---|\||<!--\s*DEMO:|`.+`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$|[-*]\s|\d+\.\s|<details>)', lines[i].strip()):
            p_lines.append(lines[i].strip())
            i += 1
        out.append(f'<p class="md-p">{"<br>".join(format_inline(pl) for pl in p_lines)}</p>')

    return "\n".join(out), toc, used_demos, headings_meta

def split_into_sections(raw_md):
    """Split markdown into logical sections by top-level H2 headers."""
    lines = raw_md.splitlines()
    preamble = []
    sections = []
    cur_title = None
    cur_lines = []
    for l in lines:
        m = re.match(r'^##\s+(?!──)(.*)$', l.strip())
        if m:
            if cur_title is not None:
                sections.append((cur_title, "\n".join(cur_lines).strip()))
            cur_title = m.group(1).strip()
            cur_lines = [l]
        else:
            if cur_title is None:
                preamble.append(l)
            else:
                cur_lines.append(l)
    if cur_title is not None:
        sections.append((cur_title, "\n".join(cur_lines).strip()))
    return "\n".join(preamble).strip(), sections

SHARED_CSS = """
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --text: #0f172a;
      --text-muted: #475569;
      --border: #e2e8f0;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --yaruo-bg: #fffbeb;
      --yaruo-border: #f59e0b;
      --yaruo-badge: #b45309;
      --yaranaio-bg: #eef2ff;
      --yaranaio-border: #4f46e5;
      --yaranaio-badge: #3730a3;
      --nagato-bg: #f5f3ff;
      --nagato-border: #8b5cf6;
      --nagato-badge: #6d28d9;
      --dekiruo-bg: #ecfdf5;
      --dekiruo-border: #10b981;
      --dekiruo-badge: #047857;
      --haruhi-bg: #fff1f2;
      --haruhi-border: #f43f5e;
      --haruhi-badge: #be123c;
      --code-bg: #0f172a;
      --code-fg: #e2e8f0;
      --inline-code-bg: #e2e8f0;
      --inline-code-fg: #b91c1c;
      --shadow: 0 4px 20px rgba(15, 23, 42, 0.06);
    }
    [data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --surface-2: #1e293b;
      --text: #f1f5f9;
      --text-muted: #94a3b8;
      --border: #334155;
      --accent: #60a5fa;
      --accent-soft: #172554;
      --yaruo-bg: #292013;
      --yaruo-border: #d97706;
      --yaruo-badge: #fbbf24;
      --yaranaio-bg: #171d36;
      --yaranaio-border: #6366f1;
      --yaranaio-badge: #a5b4fc;
      --nagato-bg: #1f1735;
      --nagato-border: #8b5cf6;
      --nagato-badge: #c4b5fd;
      --dekiruo-bg: #0e241d;
      --dekiruo-border: #10b981;
      --dekiruo-badge: #6ee7b7;
      --haruhi-bg: #2b1319;
      --haruhi-border: #f43f5e;
      --haruhi-badge: #fda4af;
      --code-bg: #020617;
      --code-fg: #e2e8f0;
      --inline-code-bg: #1e293b;
      --inline-code-fg: #fca5a5;
      --shadow: 0 4px 24px rgba(0, 0, 0, 0.45);
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.78;
      font-size: 15.5px;
    }
    #progress-bar {
      position: fixed; top: 0; left: 0; height: 3px; width: 0%;
      background: linear-gradient(90deg, #2563eb, #06b6d4, #10b981);
      z-index: 1000; transition: width 0.08s linear;
    }
    .topbar {
      position: sticky; top: 0; z-index: 500;
      height: 54px; padding: 0 18px;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .topbar-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .brand-link {
      display: flex; align-items: center; gap: 9px;
      text-decoration: none; color: var(--text); min-width: 0;
    }
    .brand-link:hover { text-decoration: none; opacity: 0.88; }
    .brand {
      font-weight: 800; font-size: 14.5px; color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .edition-pill {
      font-size: 10.5px; font-weight: 700; padding: 2.5px 8px; border-radius: 999px;
      background: #dcfce7; color: #166534; border: 1px solid #86efac;
      white-space: nowrap;
    }
    [data-theme="dark"] .edition-pill { background: #052e16; color: #86efac; border-color: #166534; }
    .topbar-actions { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
    .btn {
      background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 5.5px 10px; font-size: 12px; font-weight: 600;
      cursor: pointer; transition: all 0.15s; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
    }
    .btn:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
    .btn-primary {
      background: var(--accent); color: #fff; border-color: var(--accent);
    }
    .btn-primary:hover { opacity: 0.92; color: #fff; }
    #menu-toggle { display: none; }

    .layout {
      max-width: 1380px; margin: 0 auto;
      display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 28px;
      padding: 24px 24px 80px;
    }
    .sidebar {
      position: sticky; top: 74px; max-height: calc(100vh - 94px);
      overflow-y: auto; padding: 16px 14px;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 14px; box-shadow: var(--shadow);
    }
    .sidebar-title {
      font-size: 11px; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.06em; color: var(--text-muted); margin: 0 0 8px 8px;
    }
    .sidebar-sep { border: none; border-top: 1px solid var(--border); margin: 10px 4px; }
    .toc-link {
      display: block; padding: 6px 10px; margin: 2px 0;
      border-radius: 8px; text-decoration: none;
      color: var(--text-muted); font-size: 12.6px; line-height: 1.4;
      border-left: 3px solid transparent; transition: all 0.15s;
    }
    .toc-link:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
    .toc-link.active {
      background: var(--accent-soft); color: var(--accent);
      border-left-color: var(--accent); font-weight: 700;
    }

    .content {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 16px; padding: 34px 44px 52px;
      box-shadow: var(--shadow); min-width: 0;
    }
    .breadcrumb {
      font-size: 12.5px; color: var(--text-muted); margin-bottom: 14px;
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    }
    .doc-title {
      font-size: 27px; line-height: 1.3; margin: 0 0 8px;
      background: linear-gradient(120deg, #1d4ed8, #0f766e);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }
    [data-theme="dark"] .doc-title {
      background: linear-gradient(120deg, #60a5fa, #34d399);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }
    .doc-subtitle { font-size: 15px; color: var(--text-muted); font-weight: 600; margin: 0 0 22px; }
    .chapter-h2 {
      font-size: 23px; margin: 6px 0 8px; padding-bottom: 8px;
      border-bottom: 2px solid var(--accent); scroll-margin-top: 72px;
    }
    .all-page .chapter-h2 { margin-top: 42px; }
    .chapter-tagline {
      font-size: 14px; font-weight: 700; color: var(--accent);
      margin: -2px 0 18px;
    }
    .chapter-h3 { font-size: 17.5px; margin: 28px 0 10px; color: var(--text); scroll-margin-top: 72px; }
    .chapter-h4 {
      font-size: 15.2px; margin: 22px 0 8px; padding-left: 10px;
      border-left: 3px solid var(--accent); color: var(--text); scroll-margin-top: 72px;
    }
    .chapter-toc {
      margin: 14px 0 24px; padding: 14px 18px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
      border-left: 4px solid var(--accent);
    }
    .chapter-toc-title {
      font-size: 12px; font-weight: 800; letter-spacing: 0.05em;
      color: var(--accent); margin: 0 0 8px; display: flex; align-items: center; gap: 6px;
    }
    .chapter-toc-list {
      list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px;
    }
    .chapter-toc-item a {
      display: inline-block; font-size: 13.5px; font-weight: 600; color: var(--text);
      line-height: 1.5; padding: 2px 4px; border-radius: 5px;
    }
    .chapter-toc-item a:hover { color: var(--accent); background: var(--accent-soft); text-decoration: none; }
    .chapter-toc-item.lvl-4 { padding-left: 18px; }
    .chapter-toc-item.lvl-4 a { font-size: 12.6px; font-weight: 500; color: var(--text-muted); }
    .chapter-toc-item.lvl-4 a:hover { color: var(--accent); }
    .chapter-toc-extras {
      display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; padding-top: 9px;
      border-top: 1px dashed var(--border);
    }
    .chapter-toc-chip {
      display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700;
      padding: 3px 10px; border-radius: 999px; background: var(--surface);
      border: 1px solid var(--border); color: var(--accent);
    }
    .chapter-toc-chip:hover { border-color: var(--accent); background: var(--accent-soft); text-decoration: none; }
    .demo-card, .callout { scroll-margin-top: 72px; }
    .section-divider { border: none; border-top: 1px solid var(--border); margin: 32px 0; }
    .md-p { margin: 12px 0; }
    .md-list { margin: 10px 0 16px; padding-left: 24px; }
    .md-list li { margin: 6px 0; }
    .md-list ul { margin: 6px 0; padding-left: 20px; }
    code {
      background: var(--inline-code-bg); color: var(--inline-code-fg);
      padding: 1.5px 5.5px; border-radius: 5px; font-size: 0.89em;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }

    /* Cover Cast & Chapter Cards */
    .cast-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px; margin: 18px 0 24px;
    }
    .cast-card {
      padding: 13px 15px;
      border-radius: 12px; border: 1px solid var(--border);
    }
    .cast-card.yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .cast-card.yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .cast-card.nagato { background: var(--nagato-bg); border-color: var(--nagato-border); }
    .cast-card.dekiruo { background: var(--dekiruo-bg); border-color: var(--dekiruo-border); }
    .cast-card.haruhi { background: var(--haruhi-bg); border-color: var(--haruhi-border); }
    .cast-title { font-weight: 800; font-size: 13.8px; margin-bottom: 4px; }
    .cast-desc { font-size: 12.5px; color: var(--text-muted); line-height: 1.55; }

    .hero-actions {
      display: flex; gap: 12px; flex-wrap: wrap; margin: 18px 0 26px;
    }
    .hero-actions .btn { padding: 10px 18px; font-size: 14px; border-radius: 10px; }

    .part-heading {
      font-size: 16.5px; font-weight: 800; margin: 22px 0 10px;
      padding: 8px 14px; border-radius: 9px;
      background: var(--accent-soft); color: var(--accent);
      border-left: 4px solid var(--accent);
    }
    .sidebar-part {
      font-size: 10.5px; font-weight: 800; letter-spacing: 0.04em;
      color: var(--accent); margin: 10px 6px 4px; padding-top: 6px;
      border-top: 1px dashed var(--border);
    }
    .chap-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 14px; margin: 16px 0 24px;
    }
    .chap-card {
      display: block; padding: 16px 18px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
      text-decoration: none; color: var(--text); transition: all 0.16s ease;
    }
    .chap-card:hover {
      border-color: var(--accent); transform: translateY(-2px);
      box-shadow: var(--shadow); text-decoration: none;
    }
    .chap-num {
      font-size: 11px; font-weight: 800; color: var(--accent);
      letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 4px;
    }
    .chap-name { font-size: 14.5px; font-weight: 800; line-height: 1.4; margin-bottom: 6px; }
    .chap-sub { font-size: 12.2px; color: var(--text-muted); line-height: 1.5; }

    /* Prev / Next Chapter Footer */
    .pager {
      display: grid; grid-template-columns: 1fr auto 1fr; gap: 12px;
      margin-top: 42px; padding-top: 24px; border-top: 1px solid var(--border);
      align-items: stretch;
    }
    .pager-card {
      display: flex; flex-direction: column; justify-content: center;
      padding: 13px 16px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
      text-decoration: none; color: var(--text); transition: all 0.15s;
    }
    .pager-card:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
    .pager-next { text-align: right; }
    .pager-home { align-items: center; padding: 13px 18px; font-weight: 700; font-size: 13px; }
    .pager-dir { font-size: 11px; font-weight: 800; color: var(--text-muted); margin-bottom: 3px; }
    .pager-title { font-size: 13.5px; font-weight: 700; line-height: 1.35; }

    /* Speech Cards: 5-character Yaruo-thread style */
    .dialogue {
      margin: 12px 0; border-radius: 11px; padding: 11px 16px;
      border-left: 4px solid; box-shadow: 0 1px 8px rgba(0,0,0,0.03);
    }
    .dialogue-yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .dialogue-yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .dialogue-nagato { background: var(--nagato-bg); border-color: var(--nagato-border); }
    .dialogue-dekiruo { background: var(--dekiruo-bg); border-color: var(--dekiruo-border); }
    .dialogue-haruhi { background: var(--haruhi-bg); border-color: var(--haruhi-border); }
    .dlg-avatar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 4px; }
    .dlg-kaomoji {
      font-family: "MS PGothic", "ＭＳ Ｐゴシック", ui-monospace, Menlo, Consolas, monospace;
      font-weight: 700; font-size: 13px; padding: 1px 7px;
      border-radius: 6px; background: var(--surface); border: 1px solid var(--border);
    }
    .dlg-name { font-size: 12.5px; font-weight: 800; }
    .dialogue-yaruo .dlg-name { color: var(--yaruo-badge); }
    .dialogue-yaranaio .dlg-name { color: var(--yaranaio-badge); }
    .dialogue-nagato .dlg-name { color: var(--nagato-badge); }
    .dialogue-dekiruo .dlg-name { color: var(--dekiruo-badge); }
    .dialogue-haruhi .dlg-name { color: var(--haruhi-badge); }
    .dlg-bubble { font-size: 15px; line-height: 1.72; }

    .callout {
      margin: 18px 0; padding: 14px 18px; border-radius: 10px;
      border: 1px solid var(--border); border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }
    .callout-badge {
      font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
      color: var(--accent); margin-bottom: 6px;
    }
    .callout-tip { border-left-color: #0d9488; background: #f0fdfa; }
    .callout-tip .callout-badge { color: #0f766e; }
    [data-theme="dark"] .callout-tip { background: #042f2e; border-left-color: #2dd4bf; }
    [data-theme="dark"] .callout-tip .callout-badge { color: #5eead4; }

    .code-block {
      margin: 16px 0; border-radius: 10px; overflow: hidden;
      background: var(--code-bg); border: 1px solid #1e293b;
      box-shadow: 0 3px 14px rgba(2, 6, 23, 0.16);
    }
    .code-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 14px; background: #1e293b; border-bottom: 1px solid #334155;
    }
    .code-lang {
      font-size: 11px; font-weight: 800; letter-spacing: 0.04em;
      color: #93c5fd; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .diagram-pre {
      background: var(--code-bg); color: var(--code-fg);
      padding: 15px 18px; border-radius: 10px; overflow-x: auto;
      font-size: 13px; line-height: 1.58; margin: 0;
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .code-block .diagram-pre { border-radius: 0; }
    .diagram-pre code { background: none; color: inherit; padding: 0; font-size: inherit; }
    .tok-kw    { color: #c084fc; font-weight: 700; }
    .tok-mod   { color: #34d399; font-weight: 700; }
    .tok-num   { color: #fbbf24; }
    .tok-sys   { color: #38bdf8; font-weight: 600; }
    .tok-const { color: #f472b6; }
    .tok-str   { color: #a3e635; }
    .tok-op    { color: #67e8f9; }
    .tok-cmt   { color: #94a3b8; font-style: italic; }
    .mermaid-card {
      background: #ffffff; border: 1px solid var(--border);
      border-radius: 12px; padding: 18px; margin: 20px 0; overflow-x: auto; text-align: center;
    }

    .math-display {
      overflow-x: auto; padding: 12px 16px; margin: 16px 0;
      background: var(--surface-2); border-radius: 10px; text-align: center;
    }
    .katex { font-size: 1.04em; }

    .fig-card {
      margin: 24px 0; padding: 14px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
    }
    .fig-img-wrap {
      position: relative; cursor: zoom-in; background: #ffffff;
      border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0;
      text-align: center;
    }
    .fig-img-wrap img {
      max-width: 100%; height: auto; display: block; margin: 0 auto;
      transition: transform 0.2s ease;
    }
    .fig-img-wrap:hover img { transform: scale(1.008); }
    .zoom-hint {
      position: absolute; right: 10px; bottom: 10px;
      background: rgba(15, 23, 42, 0.78); color: #fff;
      font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
      opacity: 0; transition: opacity 0.15s;
    }
    .fig-img-wrap:hover .zoom-hint { opacity: 1; }
    .fig-card figcaption {
      margin-top: 10px; font-size: 13px; color: var(--text-muted); line-height: 1.65;
    }

    .table-wrap { overflow-x: auto; margin: 18px 0; border-radius: 10px; border: 1px solid var(--border); }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th { background: var(--surface-2); font-weight: 700; padding: 10px 12px; border-bottom: 2px solid var(--border); }
    td { padding: 9px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
    tr:last-child td { border-bottom: none; }

    .drill-details {
      margin: 8px 0 22px; border: 1px solid var(--border); border-radius: 10px;
      background: var(--surface-2); overflow: hidden;
    }
    .drill-details summary {
      padding: 10px 16px; cursor: pointer; font-weight: 700; font-size: 13.5px;
      background: var(--accent-soft); color: var(--accent); user-select: none;
    }
    .drill-details summary:hover { opacity: 0.9; }
    .drill-body { padding: 12px 18px 14px; background: var(--surface); border-top: 1px solid var(--border); }

    /* Interactive Toggleable Demo Cards */
    .demo-card {
      margin: 22px 0; border: 1.5px solid var(--accent); border-radius: 12px;
      background: var(--surface); overflow: hidden; box-shadow: var(--shadow);
    }
    .demo-card summary {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      padding: 12px 16px; cursor: pointer; user-select: none; list-style: none;
      background: var(--accent-soft); transition: filter 0.15s;
    }
    .demo-card summary::-webkit-details-marker { display: none; }
    .demo-card summary:hover { filter: brightness(0.97); }
    .demo-badge {
      display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 0.04em;
      padding: 3px 9px; border-radius: 999px; background: var(--accent); color: #ffffff;
      flex-shrink: 0;
    }
    .demo-title { font-weight: 800; font-size: 14.5px; color: var(--text); flex: 1; min-width: 180px; }
    .demo-cta {
      font-size: 12px; font-weight: 700; color: var(--accent);
      padding: 3px 10px; border-radius: 999px; border: 1px solid var(--accent);
      background: var(--surface); flex-shrink: 0;
    }
    .demo-body { padding: 14px 16px 16px; border-top: 1px solid var(--border); background: var(--surface); }
    .demo-hint {
      margin: 0 0 12px; font-size: 13px; color: var(--text-muted);
      background: var(--surface-2); padding: 8px 12px; border-radius: 8px;
      border-left: 3px solid var(--accent);
    }
    .demo-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px;
    }
    .demo-group {
      display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px;
      padding: 5px 8px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border);
    }
    .demo-group-label { font-size: 11.5px; font-weight: 700; color: var(--text-muted); margin-right: 2px; }
    .demo-btn {
      font-family: inherit; font-size: 12.5px; font-weight: 700;
      padding: 5px 10px; border-radius: 7px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer;
      transition: background 0.12s, border-color 0.12s, color 0.12s;
    }
    .demo-btn:hover { border-color: var(--accent); }
    .demo-btn.is-active { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    .demo-btn.is-danger { background: #dc2626; color: #ffffff; border-color: #dc2626; }
    .demo-btn.is-success { background: #15803d; color: #ffffff; border-color: #15803d; }
    .demo-slider-wrap {
      display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700;
      padding: 5px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border);
      color: var(--text);
    }
    .demo-slider-wrap input[type="range"] { width: 125px; accent-color: var(--accent); cursor: pointer; }
    .demo-val {
      font-family: "JetBrains Mono", monospace; font-size: 12px; font-weight: 800;
      color: var(--accent); min-width: 58px; text-align: right;
    }
    .demo-bit-row { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .demo-bit-btn {
      width: 38px; height: 40px; border-radius: 8px; border: 1.5px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      font-family: "JetBrains Mono", monospace; font-weight: 800; line-height: 1.1;
    }
    .demo-bit-btn small { font-size: 9px; font-weight: 600; opacity: 0.75; }
    .demo-bit-btn.bit-1 { background: #dbeafe; border-color: #2563eb; color: #1e3a8a; }
    .demo-bit-btn.bit-0 { background: #fee2e2; border-color: #dc2626; color: #991b1b; }
    [data-theme="dark"] .demo-bit-btn.bit-1 { background: #1e3a8a; border-color: #60a5fa; color: #dbeafe; }
    [data-theme="dark"] .demo-bit-btn.bit-0 { background: #7f1d1d; border-color: #f87171; color: #fee2e2; }
    .demo-canvas-wrap {
      width: 100%; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--border); background: var(--surface-2);
    }
    .demo-canvas { display: block; width: 100%; }
    .demo-split {
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: stretch;
    }
    .demo-metrics {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px; margin-top: 10px;
    }
    .demo-metric {
      padding: 8px 11px; border-radius: 8px; background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .demo-metric-label { font-size: 11px; font-weight: 700; color: var(--text-muted); }
    .demo-metric-val {
      font-family: "JetBrains Mono", monospace; font-size: 14.5px; font-weight: 800;
      color: var(--text); margin-top: 2px;
    }
    .demo-metric.is-pass { border-color: #16a34a; background: rgba(22,163,74,0.10); }
    .demo-metric.is-pass .demo-metric-val { color: #15803d; }
    [data-theme="dark"] .demo-metric.is-pass .demo-metric-val { color: #4ade80; }
    .demo-metric.is-fail { border-color: #dc2626; background: rgba(220,38,38,0.10); }
    .demo-metric.is-fail .demo-metric-val { color: #dc2626; }
    [data-theme="dark"] .demo-metric.is-fail .demo-metric-val { color: #f87171; }
    .demo-metric.is-warn { border-color: #ea580c; background: rgba(234,88,12,0.10); }
    .demo-metric.is-warn .demo-metric-val { color: #c2410c; }
    [data-theme="dark"] .demo-metric.is-warn .demo-metric-val { color: #fb923c; }
    .demo-note {
      margin-top: 10px; padding: 9px 12px; border-radius: 8px; font-size: 12.8px; line-height: 1.55;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--text);
    }
    .demo-note.is-pass { border-left: 4px solid #16a34a; }
    .demo-note.is-fail { border-left: 4px solid #dc2626; }
    .demo-note.is-warn { border-left: 4px solid #ea580c; }
    @media (max-width: 680px) {
      .demo-split { grid-template-columns: 1fr; }
      .demo-slider-wrap input[type="range"] { width: 100px; }
    }

    #lightbox {
      display: none; position: fixed; inset: 0; z-index: 2000;
      background: rgba(2, 6, 23, 0.92); padding: 28px;
      flex-direction: column; align-items: center; justify-content: center; gap: 14px;
      cursor: zoom-out;
    }
    #lightbox.open { display: flex; }
    #lightbox img {
      max-width: 96vw; max-height: 82vh; border-radius: 8px;
      background: #fff; box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    }
    #lightbox-cap {
      color: #e2e8f0; font-size: 13.5px; max-width: 980px; text-align: center; line-height: 1.6;
    }
    #lightbox-cap a { color: #93c5fd; }
    #lightbox-cap code { background: #1e293b; color: #fca5a5; }

    @media (max-width: 960px) {
      .layout { grid-template-columns: 1fr; padding: 14px 12px 60px; }
      .content { padding: 22px 16px 40px; }
      #menu-toggle { display: inline-flex; }
      .sidebar {
        display: none; position: fixed; top: 54px; left: 0; right: 0;
        max-height: 70vh; z-index: 490; border-radius: 0 0 14px 14px;
      }
      .sidebar.open { display: block; }
      .edition-pill, .hide-sm { display: none !important; }
      .dialogue { padding: 12px 14px; }
      .pager { grid-template-columns: 1fr; }
      .pager-next { text-align: left; }
    }
"""

SHARED_JS = """
  <script>
    const root = document.documentElement;
    // Theme toggle
    const themeBtn = document.getElementById('theme-toggle');
    const savedTheme = localStorage.getItem('cpu-theme') || 'light';
    root.setAttribute('data-theme', savedTheme);
    themeBtn.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('cpu-theme', next);
      themeBtn.textContent = next === 'dark' ? '☀️' : '🌙';
      window.dispatchEvent(new CustomEvent('cpu-theme-change', { detail: { theme: next } }));
    });

    // Mobile TOC toggle
    const sidebar = document.getElementById('sidebar');
    document.getElementById('menu-toggle').addEventListener('click', () => sidebar.classList.toggle('open'));
    sidebar.querySelectorAll('a').forEach(a => a.addEventListener('click', () => sidebar.classList.remove('open')));

    // Reading progress (& ScrollSpy on all.html)
    const bar = document.getElementById('progress-bar');
    const isAllPage = document.body.classList.contains('all-page');
    const headings = isAllPage ? Array.from(document.querySelectorAll('h2.chapter-h2')) : [];
    const tocLinks = isAllPage ? Array.from(document.querySelectorAll('.toc-link[href^="#"]')) : [];
    window.addEventListener('scroll', () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (maxScroll > 0 ? (window.scrollY / maxScroll) * 100 : 0) + '%';
      if (isAllPage && headings.length) {
        let cur = headings[0]?.id;
        for (const h of headings) {
          if (h.getBoundingClientRect().top <= 110) cur = h.id;
        }
        tocLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + cur));
      }
    }, { passive: true });

    // Lightbox (copies already KaTeX-rendered figcaption HTML!)
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbCap = document.getElementById('lightbox-cap');
    document.querySelectorAll('.fig-img-wrap').forEach(wrap => {
      wrap.addEventListener('click', () => {
        lbImg.src = wrap.dataset.zoomSrc;
        const figcap = wrap.closest('figure')?.querySelector('figcaption');
        lbCap.innerHTML = figcap ? figcap.innerHTML : '';
        lb.classList.add('open');
      });
    });
    lb.addEventListener('click', e => { if (e.target.tagName !== 'A') lb.classList.remove('open'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.classList.remove('open'); });
  </script>
"""

def build_shell(page_title, sidebar_html, main_html, active_file, include_mermaid=False, include_demos=False, body_class=""):
    mermaid_tag = ""
    if include_mermaid:
        mermaid_tag = """  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
    mermaid.initialize({ startOnLoad: true, theme: 'default', securityLevel: 'loose' });
  </script>\n"""
    demos_tag = '  <script defer src="demos.js"></script>\n' if include_demos else ""

    all_btn = (
        '<a class="btn hide-sm" href="index.html">📚 章別表示</a>'
        if active_file == "all.html"
        else '<a class="btn hide-sm" href="all.html">📄 全章表示</a>'
    )

    return f"""<!DOCTYPE html>
<html lang="ja" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(page_title)} | やる夫で学ぶ CPU 回路</title>
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-VQHZ99LZFJ"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){{dataLayer.push(arguments);}}
    gtag('js', new Date());
    gtag('config', 'G-VQHZ99LZFJ');
  </script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <style>{SHARED_CSS}</style>
</head>
<body class="{body_class}">
  <div id="progress-bar"></div>
  <header class="topbar">
    <div class="topbar-left">
      <button id="menu-toggle" class="btn">☰ 目次</button>
      <a class="brand-link" href="index.html">
        <span class="brand">やる夫で学ぶ CPU 回路【全11章】</span>
      </a>
    </div>
    <div class="topbar-actions">
      {all_btn}
      <a class="btn hide-sm" href="yaruo_cpu_circuit.md" download>MD</a>
      <button id="theme-toggle" class="btn" title="ダーク／ライト切替">🌙</button>
    </div>
  </header>

  <div class="layout">
    <nav class="sidebar" id="sidebar" aria-label="目次">
      {sidebar_html}
    </nav>
    <main class="content">
      {main_html}
    </main>
  </div>

  <div id="lightbox" role="dialog" aria-modal="true">
    <img id="lightbox-img" src="" alt="">
    <div id="lightbox-cap"></div>
  </div>
{mermaid_tag}{SHARED_JS}{demos_tag}</body>
</html>
"""

def build_pager(prev_item, next_item):
    if prev_item:
        prev_html = (
            f'<a class="pager-card pager-prev" href="{prev_item[0]}">'
            f'<span class="pager-dir">← 前のページ</span>'
            f'<span class="pager-title">{html.escape(prev_item[1])}</span></a>'
        )
    else:
        prev_html = '<div></div>'
    home_html = '<a class="pager-card pager-home" href="index.html">📚 表紙・目次</a>'
    if next_item:
        next_html = (
            f'<a class="pager-card pager-next" href="{next_item[0]}">'
            f'<span class="pager-dir">次のページ →</span>'
            f'<span class="pager-title">{html.escape(next_item[1])}</span></a>'
        )
    else:
        next_html = '<div></div>'
    return f'<nav class="pager" aria-label="章ナビゲーション">{prev_html}{home_html}{next_html}</nav>'

def build_chapter_toc_html(headings_meta, include_h2=False):
    """Build an in-page TOC box with anchor links for a chapter or appendix page."""
    main_items = []
    extras = []
    for kind, anchor_id, raw_title in headings_meta:
        if kind in ("demo", "history", "column"):
            extras.append((anchor_id, raw_title))
        elif (include_h2 and kind == 2) or (not include_h2 and kind in (3, 4)):
            main_items.append((kind, anchor_id, raw_title))
    if not main_items and not extras:
        return ""
    lis = []
    for kind, anchor_id, raw_title in main_items:
        cls = "chapter-toc-item lvl-4" if kind == 4 else "chapter-toc-item"
        prefix = "↳ " if kind == 4 else "• "
        lis.append(f'<li class="{cls}"><a href="#{anchor_id}">{prefix}{format_inline(raw_title)}</a></li>')
    extras_html = ""
    if extras:
        chips = "".join(
            f'<a class="chapter-toc-chip" href="#{aid}">{format_inline(title)}</a>'
            for aid, title in extras
        )
        extras_html = f'<div class="chapter-toc-extras">{chips}</div>'
    return (
        '<nav class="chapter-toc" aria-label="この章の目次">'
        '<div class="chapter-toc-title">📑 この章の目次（クリックで各節へジャンプ）</div>'
        f'<ul class="chapter-toc-list">{"".join(lis)}</ul>'
        f'{extras_html}'
        '</nav>'
    )

def inject_chapter_toc(body_html, toc_html):
    """Insert chapter TOC right after chapter-tagline (or chapter-h2 if no tagline)."""
    if not toc_html:
        return body_html
    m = re.search(r'<p class="chapter-tagline">.*?</p>', body_html, re.S)
    if m:
        return body_html[:m.end()] + "\n" + toc_html + body_html[m.end():]
    m2 = re.search(r'<h2\b[^>]*class="chapter-h2"[^>]*>.*?</h2>', body_html, re.S)
    if m2:
        return body_html[:m2.end()] + "\n" + toc_html + body_html[m2.end():]
    return toc_html + "\n" + body_html

def clean_plain(s):
    return re.sub(r'[`*]', '', s)

def main():
    _MATH_QUEUE.clear()
    raw_md = open(MD_PATH, encoding="utf-8").read()
    preamble_md, sections = split_into_sections(raw_md)

    # Identify sections by title:
    # 0: 目次（全 10 章）, 1: 全体ロードマップ, 2..11: 第1章..第10章, 12..14: 比較表 / ドリル / 参考文献
    toc_sec = None
    roadmap_sec = None
    chapters = []
    appendix_secs = []

    for title, sec_md in sections:
        if title.startswith("目次"):
            toc_sec = (title, sec_md)
        elif title.startswith("全体ロードマップ"):
            roadmap_sec = (title, sec_md)
        elif re.match(r'^第(\d+)章', title):
            cnum = int(re.match(r'^第(\d+)章', title).group(1))
            chapters.append((cnum, title, sec_md))
        else:
            appendix_secs.append((title, sec_md))

    assert len(chapters) >= 10, f"Expected >=10 chapters, got {len(chapters)}"

    # Extract concise summary line for each chapter from the TOC list in toc_sec
    chap_summaries = {}
    if toc_sec:
        for line in toc_sec[1].splitlines():
            m = re.match(r'^(\d+)\.\s+\*\*([^*]+)\*\*\s*──\s*(.*)$', line.strip())
            if m:
                chap_summaries[int(m.group(1))] = m.group(3).strip()

    # Build canonical page list for sidebar & pager
    # (filename, short_label, full_title)
    nav_pages = [("index.html", "🏠 表紙・全体ロードマップ", "表紙・全体ロードマップ")]
    for cnum, ctitle, _ in chapters:
        fname = f"ch{cnum:02d}.html"
        nav_pages.append((fname, clean_plain(ctitle), clean_plain(ctitle)))
    nav_pages.append(("appendix.html", "📊 比較表・卒業ドリル(20問)・参考文献", "全世代比較表・卒業ドリル(20問)・参考文献"))

    def make_multipage_sidebar(active_file):
        parts = ['<div class="sidebar-title">Chapters / 章別目次</div>']
        for fn, lbl, _ in nav_pages:
            if fn == "ch00.html":
                parts.append('<div class="sidebar-part">第 1 部：アーキテクチャ編（仕組み）</div>')
            elif fn == "ch08.html":
                parts.append('<div class="sidebar-part">第 2 部：回路・タイミング実装編</div>')
            elif fn == "appendix.html":
                parts.append('<div class="sidebar-part">付録・演習</div>')
            cls = "toc-link active" if fn == active_file else "toc-link"
            parts.append(f'<a class="{cls}" href="{fn}">{html.escape(lbl)}</a>')
        parts.append('<hr class="sidebar-sep">')
        parts.append('<a class="toc-link" href="all.html">📄 全章まとめ表示（検索用）</a>')
        parts.append('<hr class="sidebar-sep">')
        parts.append('<div class="sidebar-title">Series / 姉妹編（全5冊）</div>')
        parts.append('<a class="toc-link" href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路 ↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/yaruo-highspeedio/" target="_blank" rel="noopener">⚡ 高速メモリ I/O 編【全10章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/">← kentaroy47.github.io</a>')
        return "\n".join(parts)

    pages_raw = {}

    # 1. Cover page: index.html
    pre_html, _, _, _ = parse_markdown(preamble_md)
    road_html, _, _, _ = parse_markdown(roadmap_sec[1]) if roadmap_sec else ("", [], [], [])

    cast_html = """
    <div class="cast-grid">
      <div class="cast-card yaruo">
        <div class="cast-title"><code>（　＾ω＾）</code> やる夫</div>
        <div class="cast-desc">C 言語など基本のプログラムは少し分かるが、CPU の中身やハードウェア回路は完全初心者。素朴な疑問をそのままぶつける。</div>
      </div>
      <div class="cast-card yaranaio">
        <div class="cast-title"><code>（　´_ゝ`）</code> やらない夫</div>
        <div class="cast-desc">現役の CPU アーキテクチャ＆物理設計エンジニア。前半は仕組みを噛み砕き、後半はゲート・タイミング・配線の現実を解説する。</div>
      </div>
      <div class="cast-card nagato">
        <div class="cast-title"><code>川 ﾟ -ﾟ)</code> 長門有希</div>
        <div class="cast-desc">RISC-V 命令仕様・性能見積り・STA / 配線 RC 数式・一次論文＆歴史データの係。</div>
      </div>
      <div class="cast-card dekiruo">
        <div class="cast-title"><code>（　･∀･）</code> できる夫</div>
        <div class="cast-desc">ちょい自信家なソフト寄り若手。「1 クロックで全部やればよくね？」とハードの罠を踏む役。</div>
      </div>
      <div class="cast-card haruhi">
        <div class="cast-title"><code>ﾘ*´∀｀)</code> 涼宮ハルヒ</div>
        <div class="cast-desc">細かい理屈より「で、結局どうすりゃ速いのよ」と話を前に転がす突撃隊長。</div>
      </div>
    </div>
    <div class="hero-actions">
      <a class="btn btn-primary" href="ch00.html">🚀 第 0 章（そもそも CPU とは？）から始める →</a>
      <a class="btn" href="ch08.html">⚡ 第 8 章（STA・配線 RC・RTL 実装編）へ</a>
      <a class="btn" href="appendix.html">📊 全世代比較表 ＆ 卒業ドリル（20問）</a>
      <a class="btn" href="all.html">📄 全章 1 ページで開く（Ctrl+F 検索）</a>
    </div>
    <div class="callout callout-note" style="margin-top:16px">
      <div class="callout-badge">SERIES / 回路教科書シリーズ（全5冊）</div>
      <p class="md-p">姉妹編の <a href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路</a>・<a href="https://kentaroy47.github.io/yaruo-highspeedio/" target="_blank" rel="noopener">⚡ 高速メモリ I/O 編【全10章】</a>・<a href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】</a>・<a href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】</a> もあわせてどうぞ！</p>
    </div>
    """

    cards = ['<h2 class="chapter-h2">各章メニュー（第 1 部：アーキテクチャ編 → 第 2 部：回路・タイミング実装編）</h2>']
    cards.append('<div class="part-heading">📘 第 1 部：アーキテクチャ編（第 0〜7 章）── まず CPU の仕組みをゼロから掴む</div><div class="chap-grid">')
    for cnum, ctitle, _ in chapters:
        if cnum == 8:
            cards.append('</div><div class="part-heading">🔧 第 2 部：回路実装（インプリ）＆タイミング物理編（第 8〜10 章）── シリコン上で GHz 動作させる</div><div class="chap-grid">')
        fname = f"ch{cnum:02d}.html"
        sub = format_inline(chap_summaries.get(cnum, ""))
        num_lbl = "Chapter 00 · 完全初心者向け入門" if cnum == 0 else f"Chapter {cnum:02d}"
        cards.append(
            f'<a class="chap-card" href="{fname}">'
            f'<div class="chap-num">{num_lbl}</div>'
            f'<div class="chap-name">{format_inline(ctitle)}</div>'
            f'<div class="chap-sub">{sub}</div>'
            f'</a>'
        )
    cards.append(
        '<a class="chap-card" href="appendix.html">'
        '<div class="chap-num">Appendix</div>'
        '<div class="chap-name">CPU 完全比較表・卒業実戦ドリル（全20問）・参考文献</div>'
        '<div class="chap-sub">単一サイクル RV32I〜Apple M4 / Zen 5 / AI 行列演算器の一覧、1 問ずつ開閉できる演習 20 問、定番教科書＆一次論文リスト</div>'
        '</a></div>'
    )

    index_main = pre_html + cast_html + road_html + "\n".join(cards)
    pages_raw["index.html"] = build_shell(
        "表紙・目次", make_multipage_sidebar("index.html"), index_main, "index.html", include_mermaid=True
    )

    # 2. Chapter pages: ch00.html .. ch10.html
    for pos, (cnum, ctitle, sec_md) in enumerate(chapters, 1):
        fname = f"ch{cnum:02d}.html"
        ch_body, _, ch_demos, ch_meta = parse_markdown(sec_md)
        ch_toc_html = build_chapter_toc_html(ch_meta, include_h2=False)
        ch_body = inject_chapter_toc(ch_body, ch_toc_html)
        crumb = f'<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>第 {cnum} 章</span></div>'
        prev_item = nav_pages[pos - 1]
        next_item = nav_pages[pos + 1]
        pager = build_pager(prev_item, next_item)
        pages_raw[fname] = build_shell(
            clean_plain(ctitle), make_multipage_sidebar(fname), crumb + ch_body + pager, fname,
            include_mermaid=False, include_demos=bool(ch_demos)
        )

    # 3. Appendix page: appendix.html
    app_md = "\n\n---\n\n".join(sec_md for _, sec_md in appendix_secs)
    app_body, _, app_demos, app_meta = parse_markdown(app_md)
    app_toc_html = build_chapter_toc_html(app_meta, include_h2=True)
    app_crumb = '<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>付録（比較表・演習・参考文献）</span></div>'
    app_pager = build_pager(nav_pages[-2], None)
    pages_raw["appendix.html"] = build_shell(
        "比較表・卒業ドリル・参考文献", make_multipage_sidebar("appendix.html"), app_crumb + app_toc_html + app_body + app_pager,
        "appendix.html", include_mermaid=False, include_demos=bool(app_demos)
    )

    # 4. Single-page complete edition: all.html
    all_body, all_toc, all_demos, _ = parse_markdown(raw_md)
    all_sidebar_parts = [
        '<div class="sidebar-title">All-in-One / 全章目次</div>',
        '<a class="toc-link" href="index.html">📚 章別ページ版へ戻る</a>',
        '<hr class="sidebar-sep">',
    ]
    for sid, t in all_toc:
        all_sidebar_parts.append(f'<a class="toc-link" href="#{sid}">{html.escape(t)}</a>')
    all_sidebar_parts.extend([
        '<hr class="sidebar-sep">',
        '<div class="sidebar-title">Series / 姉妹編（全5冊）</div>',
        '<a class="toc-link" href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路 ↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/yaruo-highspeedio/" target="_blank" rel="noopener">⚡ 高速メモリ I/O 編【全10章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/">← kentaroy47.github.io</a>',
    ])
    pages_raw["all.html"] = build_shell(
        "全章まとめ表示", "\n".join(all_sidebar_parts), all_body, "all.html",
        include_mermaid=True, include_demos=bool(all_demos), body_class="all-page"
    )

    # Batch-render EVERY math expression across ALL 14 pages in ONE real KaTeX call!
    pages_rendered = batch_render_katex(pages_raw)

    # Verify every referenced local image & demo exists
    all_imgs = set()
    for fn, content in pages_rendered.items():
        for im in re.findall(r'(?:src|href)="(images/[^"]+)"', content):
            all_imgs.add(im)
        open(os.path.join(SITE_DIR, fn), "w", encoding="utf-8").write(content)

    for im in sorted(all_imgs):
        full = os.path.join(SITE_DIR, im)
        assert os.path.exists(full), f"Missing image: {full}"

    if all_demos:
        demos_js_path = os.path.join(SITE_DIR, "demos.js")
        assert os.path.exists(demos_js_path), f"Missing demos.js: {demos_js_path}"
        demos_src = open(demos_js_path, encoding="utf-8").read()
        for did in sorted(set(all_demos)):
            assert f'"{did}"' in demos_src or f"'{did}'" in demos_src, f"Demo '{did}' not registered in demos.js!"

    print(f"Built {len(pages_rendered)} HTML pages, verified {len(all_imgs)} images, {len(set(all_demos))} interactive demos & {len(_MATH_QUEUE)} SSR KaTeX expressions (0 errors)!")
    for fn in sorted(pages_rendered):
        print(f"  - {fn:15s}: {len(pages_rendered[fn])//1024:3d} KB")

if __name__ == "__main__":
    main()
