// Genera el Excel del raconto de inventario (se carga solo cuando se usa,
// para no agrandar la app). Replica la planilla de inventario de las
// sucursales, con fórmulas vivas: TOTAL = cajas × ud x caja + paquetes × ud x paq. + sueltas.
import ExcelJS from "exceljs/dist/exceljs.min.js";

const C = {
  black: "FF1A1A1A",
  gold: "FFC9A45C",
  beige: "FFE6D3C2",
  beigeLight: "FFF6EEE6",
  grey: "FFE7E7E7",
  input: "FFFFF8DC",
  line: "FFBFB3A8",
  muted: "FF7A6F66",
  green: "FF2E7D32",
  red: "FFC62828",
};

const thin = { style: "thin", color: { argb: C.line } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const NUM = "#,##0.###;-#,##0.###;0";
const DIFF = "+#,##0.###;-#,##0.###;0";

function fmtDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fileDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
function periodText(p) { if (!p) return ""; const [y, m] = p.split("-").map(Number); return `${MES[m - 1]} ${y}`; }

export function stockExcelFileName(stockCount) {
  if (stockCount.type === "spot") return `Inventario aleatorio ${stockCount.sucursal} - ${fileDate(stockCount.date)}.xlsx`;
  if (stockCount.period) return `Inventario ${stockCount.sucursal} - ${periodText(stockCount.period)}.xlsx`;
  return `Inventario ${stockCount.sucursal} - ${fileDate(stockCount.date)}.xlsx`;
}

/**
 * @param stockCount  { sucursal, date, items: [{vendor,item,boxes,subs,units,total,unit}], prev?: {key: qty}, prevDate? }
 * @param catalog     [{ category, label, products: [{item, box, sub, unit}] }]  (todos los productos, en orden)
 */
export async function buildStockWorkbook(stockCount, catalog, lang = "es") {
  const es = lang !== "en";
  const wb = new ExcelJS.Workbook();
  wb.creator = "Lucciano's";
  wb.created = new Date(stockCount.date);

  const counted = {};
  stockCount.items.forEach((it) => { counted[it.vendor + "|" + it.item] = it; });
  const prev = stockCount.prev || {};
  const hasPrev = Object.keys(prev).length > 0;
  const isSpot = stockCount.type === "spot";
  const prevSpot = stockCount.prevSpot || {};
  const hasPrevSpot = Object.keys(prevSpot).length > 0;
  // x
  const opening = !!stockCount.openingMonthEnd && hasPrev;

  // ── Hoja 1: Inventario ────────────────────────────────────────────────
  const ws = wb.addWorksheet(es ? "Inventario" : "Inventory", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: `&L${stockCount.sucursal} · ${fmtDate(stockCount.date)}&R&P / &N` },
  });
  ws.columns = [
    { key: "n", width: 5 },
    { key: "item", width: 58 },
    { key: "box", width: 10 },
    { key: "sub", width: 10 },
    { key: "b", width: 9 },
    { key: "s", width: 10 },
    { key: "u", width: 10 },
    { key: "total", width: 12 },
    { key: "unit", width: 7 },
    { key: "prev", width: 12 },
    { key: "diff", width: 12 },
    { key: "cost", width: 12 },
    { key: "value", width: 14 },
  ];
  const lastCol = "M";
  const USD = '"US$" #,##0.00;-"US$" #,##0.00;"-"';
  const USD4 = '"US$" #,##0.00##;-"US$" #,##0.00##;"-"';

  // Título
  ws.mergeCells(`A1:${lastCol}1`);
  const title = ws.getCell("A1");
  const kindTxt = stockCount.type === "spot" ? (es ? "INVENTARIO ALEATORIO" : "SPOT CHECK")
    : stockCount.period ? `${es ? "INVENTARIO MENSUAL" : "MONTHLY INVENTORY"} · ${periodText(stockCount.period).toUpperCase()}`
    : (es ? "RACONTO DE INVENTARIO" : "INVENTORY COUNT");
  title.value = `LUCCIANO'S · ${kindTxt}`;
  title.font = { name: "Arial", size: 16, bold: true, color: { argb: C.gold } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
  title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 30;

  const totalProducts = catalog.reduce((a, c) => a + c.products.length, 0);
  const info = [
    [es ? "Sucursal" : "Store", stockCount.sucursal],
    [es ? "Fecha" : "Date", fmtDate(stockCount.date)],
    [es ? "Productos contados" : "Products counted", `${stockCount.items.length} ${es ? "de" : "of"} ${totalProducts}`],
  ];
  if (hasPrev && stockCount.prevDate) {
    if (opening) info.push([es ? "Inventario inicial" : "Opening inventory", `${es ? "cierre " : "close of "}${periodText(stockCount.prevPeriod)} · ${fmtDate(stockCount.prevDate)}`]);
    else info.push([es ? "Conteo anterior" : "Previous count", fmtDate(stockCount.prevDate)]);
  }
  ws.mergeCells(`A2:${lastCol}2`);
  ws.mergeCells(`A3:${lastCol}3`);
  const infoCell = ws.getCell("A2");
  infoCell.value = {
    richText: info.flatMap(([k, v], i) => [
      { text: (i ? "     " : "") + k + ": ", font: { name: "Arial", size: 10, color: { argb: C.muted } } },
      { text: String(v), font: { name: "Arial", size: 10, bold: true } },
    ]),
  };
  infoCell.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(2).height = 22;
  const note = ws.getCell("A3");
  note.value = es
    ? "Cargar solo las celdas amarillas (Cajas, Paquetes, Sueltas). Las grises y el Total se calculan solos."
    : "Fill in only the yellow cells (Boxes, Packs, Loose). Grey cells and Total are calculated.";
  note.font = { name: "Arial", size: 9, italic: true, color: { argb: C.muted } };
  note.alignment = { indent: 1 };

  // Encabezado
  const headers = es
    ? ["#", "Producto", "Ud x caja", "Ud x paq.", "Cajas", "Paquetes", "Sueltas", "TOTAL", "Unidad", "Anterior", "Diferencia", "Costo unit.", "Valor"]
    : ["#", "Product", "Units/box", "Units/pack", "Boxes", "Packs", "Loose", "TOTAL", "Unit", "Previous", "Difference", "Unit cost", "Value"];
  if (opening) headers[9] = es ? "Inventario inicial" : "Opening inventory";
  const hr = ws.getRow(5);
  hr.values = headers;
  hr.height = 22;
  hr.eachCell((cell, col) => {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
    cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center", wrapText: true };
    cell.border = border;
  });

  const rowOf = {};
  let r = 6;
  const firstDataRow = r;
  const catStats = [];
  catalog.forEach((cat) => {
    // Fila de categoría
    ws.mergeCells(`A${r}:${lastCol}${r}`);
    const cc = ws.getCell(`A${r}`);
    cc.value = cat.label.toUpperCase();
    cc.font = { name: "Arial", size: 11, bold: true, color: { argb: C.black } };
    cc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.beige } };
    cc.alignment = { vertical: "middle", indent: 1 };
    cc.border = border;
    ws.getRow(r).height = 20;
    r++;

    let nCounted = 0;
    let catValue = 0;
    const catFirst = r;
    cat.products.forEach((p, i) => {
      const it = counted[cat.category + "|" + p.item];
      if (it) nCounted++;
      const row = ws.getRow(r);
      rowOf[cat.category + "|" + p.item] = r;
      const unit = p.unit || "u";
      const b = it && it.boxes ? it.boxes : null;
      // Ice pops: cajas de distintos tamaños en un mismo sabor (boxMix = {tamaño: cantidad}).
      const mix = it && it.boxMix ? Object.entries(it.boxMix).map(([n, c]) => [Number(n), Number(c)]).filter(([n, c]) => n && c) : [];
      const isMix = mix.length > 1;
      const s = it && it.subs ? it.subs : null;
      const u = it && (it.units || (!it.boxes && !it.subs)) ? (it.units || 0) : null;
      const totalVal = it ? Number(it.total ?? it.quantity) : null;
      const pv = prev[cat.category + "|" + p.item];
      const prevVal = pv !== undefined && pv !== "" ? Number(pv) : null;

      row.getCell(1).value = i + 1;
      row.getCell(2).value = p.item;
      row.getCell(3).value = isMix ? (es ? "mixta" : "mixed") : (it && it.perBox) || p.box || null;
      row.getCell(4).value = p.sub || null;
      row.getCell(5).value = isMix ? { formula: mix.map(([n, c]) => `${c}*${n}`).join("+"), result: mix.reduce((a, [n, c]) => a + n * c, 0) } : b;
      if (isMix) row.getCell(5).note = (es ? "Cajas de distinto tamaño (cantidad×unidades): " : "Mixed box sizes (count×units): ") + mix.map(([n, c]) => `${c}×${n}`).join(" + ");
      row.getCell(6).value = s;
      row.getCell(7).value = u;
      row.getCell(8).value = {
        formula: isMix ? `IF(COUNT(E${r}:G${r})=0,"",N(E${r})+N(F${r})*N(D${r})+N(G${r}))` : `IF(COUNT(E${r}:G${r})=0,"",N(E${r})*N(C${r})+N(F${r})*N(D${r})+N(G${r}))`,
        result: totalVal === null ? "" : totalVal,
      };
      row.getCell(9).value = unit;
      row.getCell(10).value = prevVal;
      row.getCell(11).value = {
        formula: `IF(OR(H${r}="",J${r}=""),"",H${r}-J${r})`,
        result: totalVal !== null && prevVal !== null ? totalVal - prevVal : "",
      };
      // Costo guardado en el conteo (precio de esa fecha); si no lo tiene, el actual.
      const cost = (it && it.cost != null && it.cost !== "" ? Number(it.cost) : Number(p.cost)) || null;
      row.getCell(12).value = cost;
      const val = totalVal !== null && cost ? totalVal * cost : null;
      if (val) catValue += val;
      row.getCell(13).value = { formula: `IF(OR(H${r}="",L${r}=""),"",H${r}*L${r})`, result: val === null ? "" : val };

      const zebra = i % 2 === 1;
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        if (col > 13) return;
        cell.border = border;
        cell.font = { name: "Arial", size: 10, color: { argb: it ? "FF000000" : C.muted } };
        cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center" };
        if (col >= 3) cell.numFmt = col === 11 ? DIFF : col === 12 ? USD4 : col === 13 ? USD : NUM;
        let fill = zebra ? C.beigeLight : null;
        if (col === 3 || col === 4) fill = C.grey;
        if (col >= 5 && col <= 7) fill = C.input;
        if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
      });
      row.getCell(1).font = { name: "Arial", size: 9, color: { argb: C.muted } };
      row.getCell(8).font = { name: "Arial", size: 10, bold: true };
      row.getCell(9).font = { name: "Arial", size: 9, color: { argb: C.muted } };
      if (it) row.getCell(2).font = { name: "Arial", size: 10, bold: true };
      if (it && it.pans && it.pans.length) {
        const note = `${it.pans.length} vaschetta${it.pans.length === 1 ? "" : "s"}: ${it.pans.join(" + ")} kg` + (it.tare ? `\nTara: ${it.tare} kg c/u` : "");
        row.getCell(7).note = note;
        row.getCell(2).value = `${p.item}  (${it.pans.length} vasch.)`;
      }
      r++;
    });
    catStats.push({ label: cat.label, total: cat.products.length, counted: nCounted, value: catValue, from: catFirst, to: r - 1 });
  });
  const lastDataRow = r - 1;
  const grandValue = catStats.reduce((a, c) => a + c.value, 0);
  {
    const tr = ws.getRow(r);
    ws.mergeCells(`A${r}:L${r}`);
    tr.getCell(1).value = es ? "VALOR TOTAL DEL INVENTARIO" : "TOTAL INVENTORY VALUE";
    tr.getCell(13).value = { formula: `SUM(M${firstDataRow}:M${lastDataRow})`, result: grandValue };
    tr.height = 22;
    [1, 13].forEach((col) => {
      const cell = tr.getCell(col);
      cell.font = { name: "Arial", size: 11, bold: true, color: { argb: C.gold } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
      cell.alignment = { vertical: "middle", horizontal: col === 1 ? "right" : "center", indent: col === 1 ? 1 : 0 };
    });
    tr.getCell(13).numFmt = USD;
  }

  // Diferencias en color (verde sube, rojo baja)
  ws.addConditionalFormatting({
    ref: `K${firstDataRow}:K${lastDataRow}`,
    rules: [
      { type: "cellIs", operator: "lessThan", formulae: ["0"], style: { font: { color: { argb: C.red }, bold: true } } },
      { type: "cellIs", operator: "greaterThan", formulae: ["0"], style: { font: { color: { argb: C.green }, bold: true } } },
    ],
  });
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: lastDataRow, column: 13 } };
  if (!hasPrev) {
    ws.getColumn(10).hidden = true;
    ws.getColumn(11).hidden = true;
  }

  // ── Hojas de consumo (solo inventario mensual) ────────────────────────
  // Replica la hoja FOOD COST CALC de las planillas de Weston:
  //   USO = inicial + compras (por semana) − desperdicio ± transferencias − empleados − final
  // Las celdas amarillas se completan a mano (las compras que se recibieron por la app
  // vienen precargadas). Una hoja en cantidades y otra en US$ con el food cost %.
  const weeks = isSpot && !(stockCount.weeks || []).length ? [{ n: 1, from: "", to: "" }] : (stockCount.weeks || []);
  if ((isSpot && (hasPrev || hasPrevSpot)) || (!isSpot && stockCount.period && weeks.length)) {
    const nW = weeks.length;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const colName = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    const qName = es ? "Consumo - Cantidades" : "Use - Quantities";
    const uName = es ? "Consumo - USD" : "Use - USD";
    const qRef = `'${qName}'!`;
    const invRef = `'${es ? "Inventario" : "Inventory"}'!`;
    const cIni = 4, cTotC = 5 + nW, cDesp = cTotC + 1, cTrans = cTotC + 2, cEmp = cTotC + 3, cFin = cTotC + 4, cUso = cTotC + 5;
    const L = { ini: colName(cIni), w0: colName(5), wN: colName(4 + nW), totC: colName(cTotC), desp: colName(cDesp), trans: colName(cTrans), emp: colName(cEmp), fin: colName(cFin), uso: colName(cUso) };
    const lastQ = L.uso;
    const period = isSpot ? fmtDate(stockCount.date) : periodText(stockCount.period);
    const useLbl = isSpot ? (es ? "USO DEL PERÍODO" : "PERIOD USE") : (es ? "USO DEL MES" : "MONTHLY USE");
    const optM = es ? "Último mensual" : "Last monthly";
    const optS = es ? "Último aleatorio" : "Last spot check";
    const cRefM = cUso + 1, cRefS = cUso + 2;
    const LRM = colName(cRefM), LRS = colName(cRefS);
    const iniSrc = isSpot && !hasPrev ? prevSpot : prev;
    const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

    const wasteQ = {};
    (stockCount.waste || []).forEach((w) => { const k = w.vendor + "|" + w.item; wasteQ[k] = (wasteQ[k] || 0) + (Number(w.total ?? w.quantity) || 0); });
    const entryQ = {};
    (isSpot && !hasPrev ? [] : (stockCount.entries || [])).forEach((e) => {
      const k = e.vendor + "|" + e.item;
      if (!entryQ[k]) entryQ[k] = Array(nW).fill(0);
      entryQ[k][Math.min(Math.max(1, e.week || 1), nW) - 1] += Number(e.qty) || 0;
    });

    // ── Hoja de cantidades ──
    const wq = wb.addWorksheet(qName, {
      views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 },
    });
    wq.columns = [{ width: 5 }, { width: 58 }, { width: 8 }, { width: 12 }, ...weeks.map(() => ({ width: 11 })), { width: 12 }, { width: 14 }, { width: 14 }, { width: 13 }, { width: 12 }, { width: 13 }, ...(isSpot ? [{ width: 15 }, { width: 15 }] : [])];
    wq.mergeCells(`A1:${lastQ}1`);
    const tq = wq.getCell("A1");
    tq.value = `LUCCIANO'S · ${es ? "CONSUMO (CANTIDADES)" : "USE (QUANTITIES)"} · ${stockCount.sucursal} · ${period.toUpperCase()}`;
    tq.font = { name: "Arial", size: 14, bold: true, color: { argb: C.gold } };
    tq.fill = fill(C.black);
    tq.alignment = { vertical: "middle", indent: 1 };
    wq.getRow(1).height = 28;
    wq.mergeCells(`A2:${lastQ}2`);
    const nq = wq.getCell("A2");
    nq.value = isSpot
      ? (es
        ? "Elegir en la celda amarilla de arriba de dónde se toma el inventario inicial (último mensual o último aleatorio). Completar solo las celdas amarillas: compras recibidas por semana (en unidades o kg totales, no en cajas; las de la app vienen precargadas y son las de todo el mes: si elegís el último aleatorio, borrá las semanas anteriores a esa fecha), desperdicio / devoluciones, transferencias (+ si se recibe, − si se envía) y consumo de empleados."
        : "Choose in the yellow cell above where the opening inventory comes from (last monthly or last spot check). Fill in only the yellow cells: purchases received each week (in total units or kg, not boxes; those recorded in the app are pre-filled for the whole month: if you pick the last spot check, clear the weeks before that date), waste / returns, transfers (+ received, − sent) and staff consumption.")
      : es
      ? "Completar solo las celdas amarillas: compras recibidas de cada semana (en unidades o kg totales, no en cajas), desperdicio / devoluciones, transferencias (+ si se recibe, − si se envía) y consumo de empleados. Las compras cargadas en la app ya vienen precargadas."
      : "Fill in only the yellow cells: purchases received each week (in total units or kg, not boxes), waste / returns, transfers (+ received, − sent) and staff consumption. Purchases recorded in the app are pre-filled.";
    nq.font = { name: "Arial", size: 9, italic: true, color: { argb: C.muted } };
    nq.alignment = { indent: 1, wrapText: true, vertical: "middle" };
    wq.getRow(2).height = 34;
    wq.mergeCells(`A3:${lastQ}3`);
    const fq = wq.getCell("A3");
    fq.value = es
      ? `${useLbl} = Inventario inicial + Compras − Desperdicio ± Transferencias − Empleados − Inventario final`
      : `${useLbl} = Opening inventory + Purchases − Waste ± Transfers − Staff − Closing inventory`;
    fq.font = { name: "Arial", size: 10, bold: true };
    fq.alignment = { indent: 1 };
    if (isSpot) {
      const defSel = hasPrev ? optM : optS;
      const lb = wq.getCell("B4");
      lb.value = es ? "Tomar inventario inicial de:" : "Take opening inventory from:";
      lb.font = { name: "Arial", size: 10, bold: true };
      lb.alignment = { horizontal: "right", vertical: "middle" };
      wq.mergeCells("C4:E4");
      const sel = wq.getCell("C4");
      sel.value = defSel;
      sel.dataValidation = { type: "list", allowBlank: false, formulae: [`"${optM},${optS}"`], showErrorMessage: true, errorTitle: "Opción", error: `${optM} / ${optS}` };
      sel.fill = fill(C.input);
      sel.border = border;
      sel.font = { name: "Arial", size: 10, bold: true };
      sel.alignment = { horizontal: "center", vertical: "middle" };
      wq.getRow(4).height = 22;
    }
    const hq = wq.getRow(5);
    hq.values = [
      "#", es ? "Producto" : "Product", es ? "Unidad" : "Unit", es ? "Inventario inicial" : "Opening inventory",
      ...weeks.map((w) => (w.from ? `${es ? "Compras Sem" : "Purchases Wk"} ${w.n}\n${w.from}–${w.to}` : (es ? "Compras del período" : "Purchases in period"))),
      es ? "Total compras" : "Total purchases", es ? "Desperdicio / devoluciones" : "Waste / returns", es ? "Transferencias (+/−)" : "Transfers (+/−)",
      es ? "Consumo empleados" : "Staff consumption", es ? "Inventario final" : "Closing inventory", useLbl,
      ...(isSpot ? [
        `${es ? "Ref: último mensual" : "Ref: last monthly"}\n${hasPrev && stockCount.prevDate ? fmtDate(stockCount.prevDate).slice(0, 10) : "—"}`,
        `${es ? "Ref: último aleatorio" : "Ref: last spot check"}\n${hasPrevSpot && stockCount.prevSpotDate ? fmtDate(stockCount.prevSpotDate).slice(0, 10) : "—"}`,
      ] : []),
    ];
    hq.height = 44;
    hq.eachCell((cell, col) => {
      cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = fill(col === cUso ? "FF2E5E3A" : col > cUso ? "FF6B6B6B" : C.black);
      cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center", wrapText: true };
      cell.border = border;
    });

    const rowQ = {};
    const vals = {}; // valores calculados (para el cache de las fórmulas y la hoja US$)
    let rq = 6;
    const firstQ = rq;
    catalog.forEach((cat) => {
      wq.mergeCells(`A${rq}:${lastQ}${rq}`);
      const cc = wq.getCell(`A${rq}`);
      cc.value = cat.label.toUpperCase();
      cc.font = { name: "Arial", size: 11, bold: true };
      cc.fill = fill(C.beige);
      cc.alignment = { vertical: "middle", indent: 1 };
      cc.border = border;
      wq.getRow(rq).height = 20;
      rq++;
      cat.products.forEach((p, i) => {
        const key = cat.category + "|" + p.item;
        const ri = rowOf[key];
        rowQ[key] = rq;
        const row = wq.getRow(rq);
        const it = counted[key];
        const pv = iniSrc[key];
        const ini = pv !== undefined && pv !== "" ? Number(pv) : null;
        const fin = it ? Number(it.total ?? it.quantity) : null;
        const wk = entryQ[key] || Array(nW).fill(0);
        const totC = wk.reduce((a, b) => a + b, 0);
        const hasWk = !!entryQ[key];
        const desp = wasteQ[key] || 0;
        const uso = fin === null && (ini || 0) + totC === 0 ? "" : r3((ini || 0) + totC - desp - (fin || 0));
        vals[key] = { ini, totC, desp, fin, uso };
        row.getCell(1).value = i + 1;
        row.getCell(2).value = p.item;
        row.getCell(3).value = p.unit === "kg" ? "kg" : "u";
        row.getCell(cIni).value = isSpot
          ? { formula: `IF($C$4="${optS}",IF(${LRS}${rq}="","",${LRS}${rq}),IF(${LRM}${rq}="","",${LRM}${rq}))`, result: ini === null ? "" : ini }
          : hasPrev ? { formula: `IF(${invRef}J${ri}="","",${invRef}J${ri})`, result: ini === null ? "" : ini } : null;
        for (let j = 0; j < nW; j++) row.getCell(5 + j).value = wk[j] ? r3(wk[j]) : null;
        row.getCell(cTotC).value = { formula: `IF(COUNT(${L.w0}${rq}:${L.wN}${rq})=0,"",SUM(${L.w0}${rq}:${L.wN}${rq}))`, result: hasWk ? r3(totC) : "" };
        row.getCell(cDesp).value = desp ? r3(desp) : null;
        row.getCell(cFin).value = { formula: `IF(${invRef}H${ri}="","",${invRef}H${ri})`, result: fin === null ? "" : fin };
        row.getCell(cUso).value = {
          formula: `IF(AND(${L.fin}${rq}="",N(${L.ini}${rq})+N(${L.totC}${rq})=0),"",N(${L.ini}${rq})+N(${L.totC}${rq})-N(${L.desp}${rq})+N(${L.trans}${rq})-N(${L.emp}${rq})-N(${L.fin}${rq}))`,
          result: uso,
        };
        const zebra = i % 2 === 1;
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (col > cUso) return;
          cell.border = border;
          cell.font = { name: "Arial", size: 10, color: { argb: it ? "FF000000" : C.muted } };
          cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center" };
          if (col >= 4) cell.numFmt = NUM;
          let f = zebra ? C.beigeLight : null;
          const isInput = (col >= 5 && col <= 4 + nW) || col === cDesp || col === cTrans || col === cEmp || (col === cIni && !hasPrev && !isSpot);
          if (isInput) f = C.input;
          else if (col === cIni || col === cFin) f = C.grey;
          if (f) cell.fill = fill(f);
        });
        row.getCell(1).font = { name: "Arial", size: 9, color: { argb: C.muted } };
        if (it) row.getCell(2).font = { name: "Arial", size: 10, bold: true };
        row.getCell(3).font = { name: "Arial", size: 9, color: { argb: C.muted } };
        if (isSpot) {
          const pm = prev[key], ps = prevSpot[key];
          [[cRefM, pm], [cRefS, ps]].forEach(([c, v]) => {
            const cell = row.getCell(c);
            cell.value = v !== undefined && v !== "" ? Number(v) : null;
            cell.border = border; cell.numFmt = NUM; cell.fill = fill(C.grey);
            cell.font = { name: "Arial", size: 10, color: { argb: C.muted } };
            cell.alignment = { vertical: "middle", horizontal: "center" };
          });
        }
        [cTotC, cUso].forEach((c) => { row.getCell(c).font = { name: "Arial", size: 10, bold: true }; });
        rq++;
      });
    });
    wq.addConditionalFormatting({
      ref: `${L.uso}${firstQ}:${L.uso}${rq - 1}`,
      rules: [{ type: "cellIs", operator: "lessThan", formulae: ["0"], style: { font: { color: { argb: C.red }, bold: true } } }],
    });
    wq.autoFilter = { from: { row: 5, column: 1 }, to: { row: rq - 1, column: cUso } };

    // ── Hoja en US$ ──
    const wu = wb.addWorksheet(uName, {
      views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 },
    });
    wu.columns = [{ width: 5 }, { width: 58 }, { width: 8 }, { width: 13 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 16 }];
    wu.mergeCells("A1:I1");
    const tu = wu.getCell("A1");
    tu.value = `LUCCIANO'S · ${es ? "CONSUMO EN US$" : "USE IN US$"} · ${stockCount.sucursal} · ${period.toUpperCase()}`;
    tu.font = { name: "Arial", size: 14, bold: true, color: { argb: C.gold } };
    tu.fill = fill(C.black);
    tu.alignment = { vertical: "middle", indent: 1 };
    wu.getRow(1).height = 28;
    wu.mergeCells("A2:I2");
    const nu = wu.getCell("A2");
    nu.value = es
      ? "Todo se calcula solo a partir de la hoja de cantidades y del costo unitario de la hoja Inventario. Cargar solo las ventas netas del mes (celda amarilla). Los productos sin costo no suman."
      : "Everything is calculated from the quantities sheet and the unit cost on the Inventory sheet. Fill in only the month's net sales (yellow cell). Products without cost are not counted.";
    nu.font = { name: "Arial", size: 9, italic: true, color: { argb: C.muted } };
    nu.alignment = { indent: 1, wrapText: true, vertical: "middle" };
    wu.getRow(2).height = 28;
    const hu = wu.getRow(5);
    hu.values = [
      "#", es ? "Producto" : "Product", es ? "Unidad" : "Unit", es ? "Costo unit." : "Unit cost",
      es ? "Inventario inicial $" : "Opening inventory $", es ? "Compras $" : "Purchases $", es ? "Ajustes $ (desp. + emp. − transf.)" : "Adjustments $ (waste + staff − transfers)",
      es ? "Inventario final $" : "Closing inventory $", es ? "USO $" : "USE $",
    ];
    hu.height = 44;
    hu.eachCell((cell, col) => {
      cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = fill(col === 9 ? "FF2E5E3A" : C.black);
      cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center", wrapText: true };
      cell.border = border;
    });
    let ru = 6;
    const subRows = [];
    const sums = { e: 0, f: 0, g: 0, h: 0, i: 0 };
    catalog.forEach((cat) => {
      wu.mergeCells(`A${ru}:I${ru}`);
      const cc = wu.getCell(`A${ru}`);
      cc.value = cat.label.toUpperCase();
      cc.font = { name: "Arial", size: 11, bold: true };
      cc.fill = fill(C.beige);
      cc.alignment = { vertical: "middle", indent: 1 };
      cc.border = border;
      wu.getRow(ru).height = 20;
      ru++;
      const first = ru;
      const cs = { e: 0, f: 0, g: 0, h: 0, i: 0 };
      cat.products.forEach((p, i) => {
        const key = cat.category + "|" + p.item;
        const ri = rowOf[key];
        const q = rowQ[key];
        const v = vals[key];
        const it = counted[key];
        const cost = (it && it.cost != null && it.cost !== "" ? Number(it.cost) : Number(p.cost)) || null;
        const row = wu.getRow(ru);
        row.getCell(1).value = i + 1;
        row.getCell(2).value = p.item;
        row.getCell(3).value = p.unit === "kg" ? "kg" : "u";
        row.getCell(4).value = { formula: `IF(${invRef}L${ri}="","",${invRef}L${ri})`, result: cost === null ? "" : cost };
        const qi = `${qRef}${L.ini}${q}`, qc = `${qRef}${L.totC}${q}`, qf = `${qRef}${L.fin}${q}`, qu = `${qRef}${L.uso}${q}`;
        const res = (x) => (cost === null || x === null || x === "" ? "" : x * cost);
        const eV = res(v.ini), fV = res(v.totC && v.totC !== "" ? v.totC : null), gV = cost === null || !v.desp ? "" : v.desp * cost, hV = res(v.fin), iV = res(v.uso);
        row.getCell(5).value = { formula: `IF(OR(D${ru}="",${qi}=""),"",${qi}*D${ru})`, result: eV };
        row.getCell(6).value = { formula: `IF(OR(D${ru}="",${qc}=""),"",${qc}*D${ru})`, result: fV };
        row.getCell(7).value = { formula: `IF(OR(D${ru}="",COUNT(${qRef}${L.desp}${q}:${qRef}${L.emp}${q})=0),"",(N(${qRef}${L.desp}${q})-N(${qRef}${L.trans}${q})+N(${qRef}${L.emp}${q}))*D${ru})`, result: gV };
        row.getCell(8).value = { formula: `IF(OR(D${ru}="",${qf}=""),"",${qf}*D${ru})`, result: hV };
        row.getCell(9).value = { formula: `IF(OR(D${ru}="",${qu}=""),"",${qu}*D${ru})`, result: iV };
        [[eV, "e"], [fV, "f"], [gV, "g"], [hV, "h"], [iV, "i"]].forEach(([x, k]) => { if (x !== "") cs[k] += x; });
        const zebra = i % 2 === 1;
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (col > 9) return;
          cell.border = border;
          cell.font = { name: "Arial", size: 10, color: { argb: it ? "FF000000" : C.muted } };
          cell.alignment = { vertical: "middle", horizontal: col === 2 ? "left" : "center" };
          if (col === 4) cell.numFmt = USD4;
          if (col >= 5) cell.numFmt = USD;
          if (zebra) cell.fill = fill(C.beigeLight);
        });
        row.getCell(1).font = { name: "Arial", size: 9, color: { argb: C.muted } };
        row.getCell(3).font = { name: "Arial", size: 9, color: { argb: C.muted } };
        if (it) row.getCell(2).font = { name: "Arial", size: 10, bold: true };
        row.getCell(9).font = { name: "Arial", size: 10, bold: true };
        ru++;
      });
      // Subtotal de la categoría
      const sr = wu.getRow(ru);
      wu.mergeCells(`A${ru}:D${ru}`);
      sr.getCell(1).value = `${es ? "TOTAL" : "TOTAL"} ${cat.label.toUpperCase()}`;
      ["E", "F", "G", "H", "I"].forEach((c, n) => {
        const k = ["e", "f", "g", "h", "i"][n];
        sr.getCell(5 + n).value = { formula: `SUM(${c}${first}:${c}${ru - 1})`, result: cs[k] };
        sums[k] += cs[k];
      });
      sr.eachCell({ includeEmpty: true }, (cell, col) => {
        if (col > 9) return;
        cell.border = border;
        cell.font = { name: "Arial", size: 10, bold: true };
        cell.fill = fill(C.beige);
        cell.alignment = { vertical: "middle", horizontal: col === 1 ? "right" : "center", indent: col === 1 ? 1 : 0 };
        if (col >= 5) cell.numFmt = USD;
      });
      subRows.push(ru);
      ru++;
    });
    // Total general
    const gr = wu.getRow(ru);
    wu.mergeCells(`A${ru}:D${ru}`);
    gr.getCell(1).value = es ? "TOTAL USO US$" : "TOTAL USE US$";
    ["E", "F", "G", "H", "I"].forEach((c, n) => {
      gr.getCell(5 + n).value = { formula: `SUM(${subRows.map((s) => `${c}${s}`).join(",")})`, result: sums[["e", "f", "g", "h", "i"][n]] };
    });
    gr.height = 22;
    gr.eachCell({ includeEmpty: true }, (cell, col) => {
      if (col > 9) return;
      cell.font = { name: "Arial", size: 11, bold: true, color: { argb: C.gold } };
      cell.fill = fill(C.black);
      cell.alignment = { vertical: "middle", horizontal: col === 1 ? "right" : "center", indent: col === 1 ? 1 : 0 };
      if (col >= 5) cell.numFmt = USD;
    });
    // Ventas netas y food cost % (arriba)
    wu.mergeCells("A3:C3");
    wu.mergeCells("A4:C4");
    wu.mergeCells("E3:H3");
    wu.getCell("A3").value = es ? "Ventas netas del mes (US$)" : "Net sales for the month (US$)";
    wu.getCell("D3").value = null;
    wu.getCell("E3").value = es ? "TOTAL USO US$" : "TOTAL USE US$";
    wu.getCell("I3").value = { formula: `I${ru}`, result: sums.i };
    wu.getCell("A4").value = "FOOD COST %";
    wu.getCell("D4").value = { formula: `IF(N(D3)=0,"",I3/D3)`, result: "" };
    ["A3", "A4", "E3"].forEach((a) => { wu.getCell(a).font = { name: "Arial", size: 10, bold: true }; wu.getCell(a).alignment = { horizontal: a === "E3" ? "right" : "left", indent: 1, vertical: "middle" }; });
    wu.getCell("D3").fill = fill(C.input);
    [["D3", USD], ["D4", "0.0%"], ["I3", USD]].forEach(([a, f]) => {
      const c = wu.getCell(a);
      c.numFmt = f; c.border = border; c.alignment = { horizontal: "center", vertical: "middle" };
      c.font = { name: "Arial", size: 11, bold: true };
    });
    wu.getRow(3).height = 22;
    wu.getRow(4).height = 22;
    // Food cost en rojo si supera el 35% (solo cuando hay ventas cargadas)
    wu.addConditionalFormatting({
      ref: "D4",
      rules: [{ type: "expression", formulae: ["AND(ISNUMBER($D$4),$D$4>0.35)"], style: { font: { bold: true, color: { argb: "FF9C0006" } }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFFC7CE" } } } }],
    });
    // Nómina de laboratorio (dato informativo, solo Florida Mall): no entra en el consumo ni en el food cost.
    if (stockCount.sucursal === "Florida Mall") {
      wu.mergeCells("E4:H4");
      wu.getCell("E4").value = es ? "Nómina de laboratorio (US$)" : "Lab payroll (US$)";
      wu.getCell("E4").font = { name: "Arial", size: 10, bold: true };
      wu.getCell("E4").alignment = { horizontal: "right", indent: 1, vertical: "middle" };
      const pc = wu.getCell("I4");
      pc.fill = fill(C.input); pc.numFmt = USD; pc.border = border;
      pc.alignment = { horizontal: "center", vertical: "middle" };
      pc.font = { name: "Arial", size: 11, bold: true };
    }
  }

  // ── Hoja Desperdicio (solo si se cargó) ───────────────────────────────
  const waste = stockCount.waste || [];
  if (waste.length) {
    const wsW = wb.addWorksheet(es ? "Desperdicio" : "Waste", {
      views: [{ state: "frozen", ySplit: 3, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    wsW.columns = [{ width: 16 }, { width: 50 }, { width: 12 }, { width: 9 }, { width: 12 }, { width: 13 }, { width: 44 }];
    wsW.mergeCells("A1:G1");
    const tw = wsW.getCell("A1");
    tw.value = es ? `DESPERDICIO · ${stockCount.sucursal} · ${fmtDate(stockCount.date)}` : `WASTE · ${stockCount.sucursal} · ${fmtDate(stockCount.date)}`;
    tw.font = { name: "Arial", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
    tw.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB3261E" } };
    tw.alignment = { vertical: "middle", indent: 1 };
    wsW.getRow(1).height = 28;
    const hw = wsW.getRow(3);
    hw.values = es ? ["Categoría", "Producto", "Cantidad", "Unidad", "Costo unit.", "Valor", "Motivo"] : ["Category", "Product", "Quantity", "Unit", "Unit cost", "Value", "Reason"];
    hw.eachCell((cell, col) => {
      cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
      cell.alignment = { horizontal: col >= 3 && col <= 6 ? "center" : "left", vertical: "middle" };
      cell.border = border;
    });
    const labelOf = {};
    const costOf = {};
    catalog.forEach((c) => { labelOf[c.category] = c.label; c.products.forEach((p) => { if (p.cost) costOf[c.category + "|" + p.item] = Number(p.cost); }); });
    let wasteValue = 0;
    waste.forEach((it, i) => {
      const rw = 4 + i;
      const row = wsW.getRow(rw);
      const q = Number(it.total ?? it.quantity);
      const cost = (it.cost != null && it.cost !== "" ? Number(it.cost) : costOf[it.vendor + "|" + it.item]) || null;
      if (cost) wasteValue += q * cost;
      row.values = [labelOf[it.vendor] || it.vendor, it.item, q, it.unit === "kg" ? "kg" : "u", cost,
        { formula: `IF(E${rw}="","",C${rw}*E${rw})`, result: cost ? q * cost : "" }, it.reason || ""];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        if (col > 7) return;
        cell.border = border;
        cell.font = { name: "Arial", size: 10, bold: col === 3 || col === 6 };
        cell.alignment = { vertical: "middle", horizontal: col >= 3 && col <= 6 ? "center" : "left", wrapText: col === 7 };
        if (col === 3) cell.numFmt = NUM;
        if (col === 5) cell.numFmt = USD4;
        if (col === 6) cell.numFmt = USD;
        if (i % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.beigeLight } };
      });
    });
    const wt = wsW.getRow(4 + waste.length);
    wsW.mergeCells(`A${4 + waste.length}:E${4 + waste.length}`);
    wt.getCell(1).value = es ? "VALOR TOTAL DEL DESPERDICIO" : "TOTAL WASTE VALUE";
    wt.getCell(6).value = { formula: `SUM(F4:F${3 + waste.length})`, result: wasteValue };
    [1, 6].forEach((col) => {
      const cell = wt.getCell(col);
      cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB3261E" } };
      cell.alignment = { vertical: "middle", horizontal: col === 1 ? "right" : "center", indent: col === 1 ? 1 : 0 };
    });
    wt.getCell(6).numFmt = USD;
    stockCount._wasteValue = wasteValue;
  }

  // ── Hoja 2: Resumen ───────────────────────────────────────────────────
  const rs = wb.addWorksheet(es ? "Resumen" : "Summary", { views: [{ showGridLines: false }] });
  rs.columns = [{ width: 28 }, { width: 14 }, { width: 14 }, { width: 16 }];
  rs.mergeCells("A1:D1");
  const t2 = rs.getCell("A1");
  t2.value = `${stockCount.sucursal} · ${fmtDate(stockCount.date)}`;
  t2.font = { name: "Arial", size: 14, bold: true, color: { argb: C.gold } };
  t2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
  t2.alignment = { vertical: "middle", indent: 1 };
  rs.getRow(1).height = 28;
  const h2 = rs.getRow(3);
  h2.values = es ? ["Categoría", "Productos", "Contados", "Valor"] : ["Category", "Products", "Counted", "Value"];
  h2.eachCell((cell) => {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.black } };
    cell.alignment = { horizontal: "center" };
    cell.border = border;
  });
  let rr = 4;
  catStats.forEach((c) => {
    const row = rs.getRow(rr);
    row.values = [c.label, c.total, c.counted,
      { formula: `SUM('${es ? "Inventario" : "Inventory"}'!M${c.from}:M${c.to})`, result: c.value }];
    row.eachCell((cell, col) => {
      cell.border = border;
      cell.font = { name: "Arial", size: 10 };
      cell.alignment = { horizontal: col === 1 ? "left" : "center", indent: col === 1 ? 1 : 0 };
    });
    row.getCell(4).numFmt = USD;
    rr++;
  });
  const tot = rs.getRow(rr);
  const sumT = catStats.reduce((a, c) => a + c.total, 0);
  const sumC = catStats.reduce((a, c) => a + c.counted, 0);
  tot.values = [
    "TOTAL",
    { formula: `SUM(B4:B${rr - 1})`, result: sumT },
    { formula: `SUM(C4:C${rr - 1})`, result: sumC },
    { formula: `SUM(D4:D${rr - 1})`, result: grandValue },
  ];
  tot.eachCell((cell, col) => {
    cell.border = border;
    cell.font = { name: "Arial", size: 10, bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.beige } };
    cell.alignment = { horizontal: col === 1 ? "left" : "center", indent: col === 1 ? 1 : 0 };
  });
  tot.getCell(4).numFmt = USD;
  {
    const nPans = (stockCount.items || []).reduce((acc, it) => acc + ((it.pans && it.pans.length) || 0), 0);
    if (nPans) {
      const pr = rs.getRow(rr + 1);
      pr.values = [es ? "Vaschettas contadas (gelato)" : "Gelato pans counted", null, nPans];
      pr.eachCell({ includeEmpty: true }, (cell, col) => {
        if (col > 4) return;
        cell.border = border;
        cell.font = { name: "Arial", size: 10, bold: true };
        cell.alignment = { horizontal: col === 1 ? "left" : "center", indent: col === 1 ? 1 : 0 };
      });
    }
  }
  if (waste.length) {
    const wr = rs.getRow(rr + 2);
    wr.values = [es ? "Desperdicio (productos / valor)" : "Waste (products / value)", waste.length, null, stockCount._wasteValue || 0];
    wr.getCell(4).numFmt = USD;
    wr.getCell(4).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFB3261E" } };
    wr.getCell(4).alignment = { horizontal: "center" };
    wr.getCell(1).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFB3261E" } };
    wr.getCell(2).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFB3261E" } };
    wr.getCell(2).alignment = { horizontal: "center" };
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
