import JSZip from "jszip";

// Lector simple de Excel (.xlsx) que devuelve el texto de cada hoja, con el
// resultado ya calculado de las fórmulas. Existe porque exceljs se cae con
// libros que traen dibujos o imágenes (como los costeos de el negocio), y para
// el asistente solo hace falta leer valores.

export type HojaPlana = { nombre: string; visible: boolean; filas: string[][] };

const entidades = (t: string) =>
  t
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const letrasAIndice = (l: string) => [...l].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

function textosDe(xml: string): string[] {
  return (xml.match(/<si>[\s\S]*?<\/si>/g) ?? []).map((si) =>
    entidades([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join("")),
  );
}

export async function leerXlsxPlano(bytes: Buffer | Uint8Array): Promise<HojaPlana[]> {
  const zip = await JSZip.loadAsync(bytes);
  const leer = async (ruta: string) => (await zip.file(ruta)?.async("string")) ?? "";

  const compartidos = textosDe(await leer("xl/sharedStrings.xml"));
  const libro = await leer("xl/workbook.xml");
  const rels = await leer("xl/_rels/workbook.xml.rels");
  const destino = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) destino.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }

  const hojas: HojaPlana[] = [];
  for (const m of libro.matchAll(/<sheet\b[^>]*>/g)) {
    const nombre = entidades(/\bname="([^"]*)"/.exec(m[0])?.[1] ?? "");
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1] ?? "";
    const visible = !/state="(hidden|veryHidden)"/.test(m[0]);
    const xml = await leer(destino.get(rid) ?? "");
    const filas: string[][] = [];
    for (const fila of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const celdas: string[] = [];
      for (const c of fila[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
        if (!ref || c[2] === undefined) continue;
        const tipo = /\bt="([^"]+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
        let valor = "";
        if (tipo === "inlineStr") valor = entidades([...c[2].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
        else if (tipo === "s") valor = compartidos[Number(v)] ?? "";
        else if (v !== undefined) valor = entidades(v);
        celdas[letrasAIndice(ref)] = valor;
      }
      if (celdas.some((x) => x)) filas.push(Array.from(celdas, (x) => x ?? ""));
    }
    hojas.push({ nombre, visible, filas });
  }
  return hojas;
}
