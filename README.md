# やる夫で学ぶ CPU 回路設計【全10章】

ハードウェアセントリックな視点で、**クロック同期・STA（Setup / Hold）・FO4 予算** から **RISC-V（RV32I）単一サイクル CPU → 高速加算器＆Wallace Tree → 6T/8T SRAM＆無ヒゲ ICG → 5 段パイプライン（フォワーディング・Load-Use・分岐フラッシュ）→ 正確な例外＆AXI4 スキッドバッファ → L1 キャッシュ（VIPT/MSHR/MESI）→ Out-of-Order（RAT/PRF/IQ CAM/ROB/LSQ）→ TAGE 分岐予測＆Spectre → SIMD/RVV・AI シストリックアレイ → 電力の壁・物理サインオフ・チップレット** までを一気通貫で学ぶ対話型ハードウェア教科書です。

- **Web 版（GitHub Pages）**: https://kentaroy47.github.io/yaruo-cpu-circuit/
- **姉妹編（やる夫で学ぶ高速メモリ I/O）**: https://kentaroy47.github.io/yaruo-highspeedio/

## 特徴
- **合成可能 SystemVerilog モジュール 10 本**（安全な RTL 作法、RV32I 骨格、Kogge-Stone 加算器、無ヒゲ ICG、フォワーディング、ハザード検出、AXI4 スキッドバッファ、L1 並列 Tag 照合＆ワンホット MUX、`gshare` 予測器、Weight-Stationary 1-PE MAC）
- **フル日本語カスタム回路図 11 枚**（第 0 章〜第 10 章）
- **常時展開のインタラクティブ体感デモ 6 本**（STA・加算器対決・5 段パイプライン・キャッシュスラッシング・OoO Tomasulo・分岐予測）
- **歴史小話コラム 10 本**（各章末尾）＋ **CPU アーキテクチャ完全比較表** ＋ **卒業実戦ドリル全 20 問**（個別トグル解答付き）
