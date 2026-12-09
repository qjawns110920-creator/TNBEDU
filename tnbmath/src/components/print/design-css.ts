// 학습지 인쇄 디자인 모양(D 교재형 · J 라인형 · O 상자형). 인쇄 화면의 <style>에 그대로 넣는다.
// 색은 종이(.pd)에 붙인 CSS 변수(--ac, --act, --on, --tint…)로 바뀐다 — lib/print-design.ts colorVars.
// 새 디자인을 더할 때: lib/print-design.ts DESIGNS에 한 줄 + 여기 .pd-<id> 모양 + WorksheetDesign.tsx의 분기.
export const DESIGN_CSS = `
.pd{position:relative;color:#151515}
.pd .pd-fit{overflow:hidden}
.pd .pd-crumb{font-size:8.5pt;font-weight:700;color:var(--act);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd .pd-title{font-size:17pt;font-weight:900;letter-spacing:-.02em;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd .pd-logo{display:flex;align-items:center;gap:2mm;flex:none}
.pd .pd-logo b{display:block;font-size:9.5pt;font-weight:900;line-height:1.1;color:#151515}
.pd .pd-logo small{display:block;font-size:5.5pt;letter-spacing:.18em;color:#888;font-weight:500}
.pd .pd-fields{display:flex;gap:6mm;font-size:8.5pt;color:#555;align-items:flex-end}
.pd .pd-fields span{display:flex;align-items:flex-end;gap:1.5mm;white-space:nowrap}
.pd .pd-fields i{display:inline-block;width:28mm;border-bottom:.25mm solid #999;height:4mm}
.pd .pd-fields i.s{width:18mm}
.pd .pd-foot{position:absolute;left:12mm;right:12mm;bottom:0;height:6mm;display:flex;justify-content:space-between;align-items:center;font-size:7.5pt;color:#888}
.pd .pd-foot-l{flex-direction:row-reverse}
.pd .pd-pg{background:var(--ac);color:var(--on);font-weight:700;border-radius:99px;padding:0 3mm;font-size:8pt;line-height:1.6}
.pd .pd-q{display:flow-root}
.pd .pd-qh{display:flex;align-items:center;gap:2mm;margin-bottom:1mm;min-height:6mm}
.pd .pd-no{font-weight:900;color:var(--act);white-space:nowrap}
.pd .pd-typ{font-size:7.5pt;background:var(--tint);color:var(--act);border-radius:.8mm;padding:0 1.8mm;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55mm;line-height:1.7}
.pd .pd-chk{margin-left:auto;display:flex;gap:.8mm;flex:none}
.pd .pd-chk span{width:4.2mm;height:4.2mm;border:.25mm solid #bbb;border-radius:.6mm;font-size:6.5pt;color:#aaa;display:grid;place-items:center;line-height:1}
.pd .pd-pt{font-size:8.5pt;color:#888;margin-left:1mm;white-space:nowrap}
.pd .pd-sect{font-size:13pt;font-weight:900;margin:0 0 4mm}
.pd .pd-ans{font-size:8pt;font-weight:900;border-radius:.8mm;padding:0 2mm;white-space:nowrap}
.pd .pd-sols{column-count:2;column-gap:8mm;font-size:10pt;line-height:1.75}
.pd .pd-sol{break-inside:avoid;margin-bottom:4mm}
.pd .pd-solh{display:flex;align-items:center;gap:2mm;margin-bottom:1mm}

/* ── D 교재형 ── */
.pd-D .pd-head{display:grid;grid-template-columns:17mm 1fr auto;gap:4mm;align-items:center;height:18mm}
.pd-D .pd-badge{width:17mm;height:17mm;background:var(--ac);color:var(--on);display:grid;place-items:center;border-radius:1mm 4.5mm 1mm 1mm;font-weight:900;font-size:21pt;letter-spacing:-.03em}
.pd-D .pd-badge.sm{font-size:12pt}
.pd-D .pd-strip{margin-top:3mm;height:8mm;background:var(--tint2);border-top:.6mm solid var(--ac);display:grid;grid-template-columns:repeat(3,1fr);font-size:8.5pt;align-items:center}
.pd-D .pd-strip div{padding:0 3.5mm;border-right:.25mm solid var(--tint);height:100%;display:flex;align-items:center;gap:3mm}
.pd-D .pd-strip div:last-child{border:0;justify-content:flex-end}
.pd-D .pd-strip b{color:var(--act)}
.pd-D .pd-strip em{font-style:normal;color:#999}
.pd-D .pd-next{height:9mm;border-bottom:.6mm solid var(--ac);display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:1mm;font-size:8.5pt;color:#555}
.pd-D .pd-next b{background:var(--ac);color:var(--on);border-radius:.6mm 2mm .6mm .6mm;padding:0 2mm;margin-right:2mm;font-weight:900}
.pd-D .pd-thumb{position:absolute;right:0;top:45mm;width:6.5mm;padding:3.5mm 0;background:var(--ac);color:var(--on);writing-mode:vertical-rl;font-size:8pt;font-weight:700;letter-spacing:.12em;text-align:center;border-radius:2mm 0 0 2mm}
.pd-D .pd-thumb-l{right:auto;left:0;border-radius:0 2mm 2mm 0}
.pd-D .pd-q{border-top:.25mm solid #cfcfcf;padding-top:2mm}
.pd-D .pd-no{font-size:15pt;border-bottom:.8mm solid var(--ac);line-height:1.05}
.pd-D .pd-ans{border:.35mm solid var(--ac);color:var(--act)}
.pd-D table.pd-qa th{background:var(--ac);color:var(--on)}

/* ── J 라인형 ── */
.pd-J .pd-head{display:grid;grid-template-columns:1fr auto;align-items:end;height:22mm;border-bottom:.25mm solid var(--ac);box-shadow:0 .7mm 0 -.45mm #fff,0 .95mm 0 -.45mm var(--ac)}
.pd-J .pd-title{font-size:19pt}
.pd-J .pd-badge{font-size:56pt;font-weight:900;line-height:.82;color:transparent;-webkit-text-stroke:.5mm var(--ac);letter-spacing:-.04em;padding-bottom:1mm}
.pd-J .pd-badge.sm{font-size:30pt;line-height:1}
.pd-J .pd-row{display:flex;justify-content:space-between;align-items:center;height:10mm;margin-top:2mm}
.pd-J .pd-next{height:9mm;border-bottom:.25mm solid var(--ac);box-shadow:0 .7mm 0 -.45mm #fff,0 .95mm 0 -.45mm var(--ac);display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:1mm;font-size:8.5pt;color:#555}
.pd-J .pd-next b{color:var(--act);margin-right:2mm}
.pd-J .pd-q{border-top:.25mm solid var(--tint3);padding-top:2mm}
.pd-J .pd-no{font-size:14pt}
.pd-J .pd-no small{font-size:8.5pt;font-weight:700;margin-right:.3mm}
.pd-J .pd-pg{background:none;color:var(--act);border:.3mm solid var(--ac)}
.pd-J .pd-ans{color:var(--act);border-bottom:.4mm solid var(--ac);border-radius:0;padding:0 .5mm}
.pd-J table.pd-qa th{color:var(--act);border-bottom:.5mm solid var(--ac);background:none}
.pd-J .pd-sols{column-rule:.25mm solid var(--tint3)}

/* ── O 상자형 ── */
.pd-O .pd-head{display:flex;justify-content:space-between;align-items:center;height:19mm;border:.4mm solid var(--ac);border-radius:3.5mm;padding:0 5mm}
.pd-O .pd-row{margin-top:2.5mm;height:9mm;border:.3mm solid var(--tint3);border-radius:2.5mm;padding:0 4mm;display:flex;align-items:center}
.pd-O .pd-next{height:9mm;background:var(--tint2);border:.3mm solid var(--tint3);border-radius:2.5mm;display:flex;align-items:center;justify-content:space-between;padding:0 4mm;font-size:8.5pt;color:#555}
.pd-O .pd-next b{color:var(--act);margin-right:2mm}
.pd-O .pd-qbox{border:.4mm solid var(--tint3);border-radius:3mm;padding:2mm 3.5mm}
.pd-O .pd-no{font-size:8.5pt;background:var(--ac);color:var(--on);padding:0 2.5mm;border-radius:99px;line-height:1.7}
.pd-O .pd-typ{background:none;border:.3mm solid var(--tint3)}
.pd-O .pd-ans{background:var(--ac);color:var(--on);border-radius:99px;padding:0 2.5mm}
.pd-O .pd-sol{border:.3mm solid var(--tint3);border-radius:3mm;padding:2.5mm 3.5mm}
.pd-O .pd-qa-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:2mm}
.pd-O .pd-qa-grid div{background:var(--tint2);border-radius:2.5mm;padding:1.5mm 2.5mm;display:flex;gap:2mm;align-items:center;font-size:10pt;min-width:0}
.pd-O .pd-qa-grid i{font-style:normal;flex:none;min-width:5.5mm;height:5.5mm;border-radius:99px;background:var(--ac);color:var(--on);display:grid;place-items:center;font-weight:900;font-size:7.5pt;padding:0 1mm}

/* 빠른답지 표(D·J) */
.pd table.pd-qa{width:100%;border-collapse:collapse;font-size:10pt;text-align:center;margin-bottom:3.5mm;table-layout:fixed}
.pd table.pd-qa th{font-weight:700;padding:1mm 0;font-size:9pt}
.pd table.pd-qa td{border:.25mm solid #d5d5d5;padding:1.5mm .5mm;overflow-wrap:anywhere}
.pd .pd-qa-more{font-size:8pt;color:#888;white-space:nowrap}
.pd .pd-qa-long{margin-top:2mm;display:flex;flex-direction:column;gap:2.5mm;font-size:10pt}
.pd .pd-qa-long div{display:flex;align-items:center;gap:3mm;break-inside:avoid}
.pd .pd-qa-long b{color:var(--act);font-weight:900;white-space:nowrap;min-width:9mm}
`;
