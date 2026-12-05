import { MARCA } from "@/lib/marca";
// PDF de la cotizacion que ve el cliente: reproduce el "diseño v2" que hoy
// sale del Excel. Pagina 1 = la cotizacion; pagina 2 = "Diseño propuesto",
// solo si se subieron imagenes. Nunca muestra costeo, margen ni proveedores.
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  type DocumentoCotizacion,
  type ResultadoCotizacion,
} from "@/lib/cotizaciones/calculo";

// Colores del logo: azul marino y naranja.
const OSCURO = "#0B2A4A";
const ACENTO = "#E8730C";
const CREMA = "#EEF3F9";
const GRIS = "#6B7076";

const s = StyleSheet.create({
  page: { padding: 28, fontFamily: "Helvetica", fontSize: 9, color: "#1b1e22" },
  header: { backgroundColor: OSCURO, flexDirection: "row", padding: 16, minHeight: 112 },
  headerIzq: { width: "42%" },
  headerDer: { width: "58%" },
  logo: { width: 110, marginBottom: 6 },
  emisorNombre: { color: "#fff", fontFamily: "Helvetica-Bold", fontSize: 9, marginTop: 4 },
  emisorLinea: { color: "#fff", fontSize: 8, marginTop: 3 },
  titulo: { color: "#fff", fontFamily: "Helvetica-Bold", fontSize: 22, textAlign: "right" },
  numero: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 12, textAlign: "right", marginTop: 4, marginBottom: 8 },
  metaFila: { flexDirection: "row", marginTop: 4 },
  metaEtiqueta: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 7.5, width: 70 },
  metaValor: { color: "#fff", fontSize: 8.5, flex: 1, textAlign: "right" },
  metaValorNegrita: { color: "#fff", fontFamily: "Helvetica-Bold", fontSize: 8.5, flex: 1, textAlign: "right" },
  regla: { height: 2, backgroundColor: ACENTO, marginTop: 14, marginBottom: 8 },
  seccion: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 8, marginTop: 6, marginBottom: 3 },
  descripcion: { fontSize: 10, lineHeight: 1.3 },
  filaDato: { fontSize: 8.5, marginBottom: 3 },
  tablaCabecera: { flexDirection: "row", backgroundColor: OSCURO, paddingVertical: 7, paddingHorizontal: 6, marginTop: 14 },
  th: { color: "#fff", fontFamily: "Helvetica-Bold", fontSize: 8 },
  fila: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: "#bbb", alignItems: "center" },
  filaCrema: { backgroundColor: CREMA },
  cDetalle: { width: "46%" },
  cCant: { width: "10%", textAlign: "center" },
  cUnidad: { width: "14%", textAlign: "center" },
  cPrecio: { width: "15%", textAlign: "right" },
  cTotal: { width: "15%", textAlign: "right" },
  bajo: { flexDirection: "row", marginTop: 0 },
  condiciones: { width: "52%", paddingTop: 8, paddingRight: 10 },
  condicionLinea: { color: GRIS, fontSize: 7.5, marginBottom: 2 },
  totales: { width: "48%" },
  totalFila: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: "#bbb" },
  totalFilaOscura: { backgroundColor: OSCURO },
  totalEtiqueta: { fontFamily: "Helvetica-Bold", fontSize: 9, textAlign: "right", flex: 1, paddingRight: 14 },
  totalValor: { fontFamily: "Helvetica-Bold", fontSize: 9, width: 80, textAlign: "right" },
  anticipoCaja: { borderWidth: 0.5, borderColor: "#222", marginTop: 12 },
  transferencia: { backgroundColor: CREMA, borderLeftWidth: 3, borderLeftColor: ACENTO, padding: 8, marginTop: 10 },
  transferenciaTitulo: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 8, marginBottom: 5 },
  transferenciaLinea: { fontSize: 9, marginBottom: 3 },
  firmas: { flexDirection: "row", justifyContent: "space-between", marginTop: 44 },
  firma: { width: "46%", borderTopWidth: 0.7, borderTopColor: "#222", paddingTop: 4, textAlign: "center", color: GRIS, fontSize: 8 },
  pie: { backgroundColor: OSCURO, paddingVertical: 8, marginTop: 14 },
  pieTexto: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center", letterSpacing: 0.5 },
  // pagina 2
  disenoHeader: { backgroundColor: OSCURO, flexDirection: "row", padding: 16, minHeight: 90 },
  disenoTitulo: { color: "#fff", fontFamily: "Helvetica-Bold", fontSize: 18, textAlign: "right" },
  disenoSub: { color: ACENTO, fontFamily: "Helvetica-Bold", fontSize: 10, textAlign: "right", marginTop: 4 },
  disenoCliente: { color: "#fff", fontSize: 8, textAlign: "right", marginTop: 6 },
  bloqueTitulo: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 18, marginBottom: 8 },
  // Altura fija: con solo un máximo, una imagen muy alta empujaba la barra inferior fuera de la página.
  // «contain» la ajusta dentro de la caja sin deformarla.
  imagen: { width: "100%", height: 240, objectFit: "contain" },
  // La página de diseño deja espacio abajo para la barra, que va fija al borde inferior.
  paginaDiseno: { paddingBottom: 64 },
  pieFijo: { position: "absolute", left: 28, right: 28, bottom: 24 },
  leyenda: { fontSize: 7.5, color: GRIS, fontStyle: "italic", textAlign: "center", marginTop: 6 },
});

const $ = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

function fechaCorta(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}-${m}-${a}`;
}

export type DatosPdfCotizacion = {
  numero: string;
  fecha: string;
  validezDias: number;
  descripcion: string;
  documento: DocumentoCotizacion;
  ivaPct: number;
  anticipoPct: number;
  // false = no se cobra ni se muestra esa línea.
  incluyeMateriales?: boolean;
  incluyeManoDeObra?: boolean;
  melamina: string | null;
  espesorMelaminaMm: number;
  plazo: string | null;
  cliente: {
    nombre: string;
    razonSocial: string | null;
    rut: string | null;
    giro: string | null;
    direccion: string | null;
    telefono: string | null;
    email: string | null;
  } | null;
  resultado: ResultadoCotizacion;
  negocio: {
    nombre: string;
    rut: string | null;
    fono: string | null;
    correo: string | null;
    transferenciaTitular: string | null;
    transferenciaRut: string | null;
    transferenciaBanco: string | null;
    transferenciaTipoCuenta: string | null;
    transferenciaNumero: string | null;
  };
  logo: Buffer;
  // En el orden en que se ven en la pantalla; cada una con su pie de foto.
  // Otros ítems cobrados tal cual (una fila cada uno en la tabla).
  otros: { detalle: string; cantidad: number; unidad: string | null; valorUnitario: number }[];
  imagenes: { tipo: "vista" | "ambientacion"; data: Buffer; format: "jpg" | "png"; pie: string }[];
};

function Encabezado({ d }: { d: DatosPdfCotizacion }) {
  const nombreCliente = d.cliente?.razonSocial || d.cliente?.nombre || "—";
  // Solo los datos que tiene el cliente, para no llenar el encabezado de guiones.
  const datosCliente: [string, string][] = [];
  for (const [etiqueta, valor] of [
    ["GIRO", d.cliente?.giro],
    ["DIRECCIÓN", d.cliente?.direccion],
    ["FONO", d.cliente?.telefono],
    ["CORREO", d.cliente?.email],
  ] as const) {
    if (valor) datosCliente.push([etiqueta, valor]);
  }
  return (
    <View style={s.header}>
      <View style={s.headerIzq}>
        <Image src={d.logo} style={s.logo} />
        <Text style={s.emisorNombre}>{d.negocio.transferenciaTitular || d.negocio.nombre}</Text>
        {(d.negocio.rut || d.negocio.fono) && (
          <Text style={s.emisorLinea}>
            {[d.negocio.rut && `RUT ${d.negocio.rut}`, d.negocio.fono].filter(Boolean).join("  ·  ")}
          </Text>
        )}
        {d.negocio.correo && <Text style={s.emisorLinea}>{d.negocio.correo}</Text>}
      </View>
      <View style={s.headerDer}>
        <Text style={s.titulo}>COTIZACIÓN</Text>
        <Text style={s.numero}>N° {d.numero}</Text>
        <View style={s.metaFila}>
          <Text style={s.metaEtiqueta}>FECHA</Text>
          <Text style={s.metaValor}>{fechaCorta(d.fecha)}</Text>
        </View>
        <View style={s.metaFila}>
          <Text style={s.metaEtiqueta}>CLIENTE</Text>
          <Text style={s.metaValorNegrita}>{nombreCliente}</Text>
        </View>
        <View style={s.metaFila}>
          <Text style={s.metaEtiqueta}>RUT</Text>
          <Text style={s.metaValor}>{d.cliente?.rut || "—"}</Text>
        </View>
        {datosCliente.map(([etiqueta, valor]) => (
          <View key={etiqueta} style={s.metaFila}>
            <Text style={s.metaEtiqueta}>{etiqueta}</Text>
            <Text style={s.metaValor}>{valor}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Pie() {
  return (
    <View style={s.pie}>
      <Text style={s.pieTexto}>{MARCA.tagline}</Text>
    </View>
  );
}

export function CotizacionPdf({ d }: { d: DatosPdfCotizacion }) {
  const r = d.resultado;
  const conIva = d.documento !== "no_aplica";

  const lineas: { detalle: string; valor: number; cantidad?: number; unidad?: string | null; precio?: number }[] = [];
  if (d.incluyeMateriales !== false) {
    lineas.push({
      detalle: "Materiales e insumos según descripción",
      valor: r.materiales,
    });
  }
  if (d.incluyeManoDeObra !== false) lineas.push({ detalle: "Mano de obra según descripción", valor: r.manoDeObra });
  if (r.flete > 0) lineas.push({ detalle: "Flete", valor: r.flete });
  for (const o of d.otros) {
    lineas.push({ detalle: o.detalle, cantidad: o.cantidad, unidad: o.unidad, precio: o.valorUnitario, valor: o.cantidad * o.valorUnitario });
  }

  const condiciones = [
    `Cotización válida por ${d.validezDias} días desde su emisión.`,
    `Anticipo del ${d.anticipoPct}% para iniciar el trabajo; saldo al entregar.`,
    ...(d.plazo ? [`Plazo estimado de trabajo: ${d.plazo} desde el pago del anticipo.`] : []),
  ];

  const transferencia = d.negocio;
  const hayTransferencia =
    transferencia.transferenciaTitular ||
    transferencia.transferenciaBanco ||
    transferencia.transferenciaNumero;
  const cuenta = [transferencia.transferenciaBanco, transferencia.transferenciaTipoCuenta, transferencia.transferenciaNumero]
    .filter(Boolean)
    .join(" | ");

  const hayDiseno = d.imagenes.length > 0;
  const vistas = d.imagenes.filter((i) => i.tipo === "vista");
  const ambientaciones = d.imagenes.filter((i) => i.tipo === "ambientacion");

  return (
    <Document title={`Cotización ${d.numero}`} author={d.negocio.nombre}>
      <Page size="A4" style={s.page}>
        <Encabezado d={d} />
        <View style={s.regla} />

        <Text style={s.seccion}>DESCRIPCIÓN DEL PROYECTO</Text>
        <Text style={s.descripcion}>{d.descripcion}</Text>

        <View style={s.tablaCabecera}>
          <Text style={[s.th, s.cDetalle]}>DETALLE</Text>
          <Text style={[s.th, s.cCant]}>CANT.</Text>
          <Text style={[s.th, s.cUnidad]}>UNIDAD</Text>
          <Text style={[s.th, s.cPrecio]}>PRECIO</Text>
          <Text style={[s.th, s.cTotal]}>TOTAL</Text>
        </View>
        {lineas.map((l, i) => (
          <View key={`${l.detalle}-${i}`} style={i % 2 === 1 ? [s.fila, s.filaCrema] : s.fila} wrap={false}>
            <Text style={s.cDetalle}>{l.detalle}</Text>
            <Text style={s.cCant}>{l.cantidad ?? 1}</Text>
            <Text style={s.cUnidad}>{l.cantidad === undefined ? "global" : l.unidad || ""}</Text>
            <Text style={s.cPrecio}>{$(l.precio ?? l.valor)}</Text>
            <Text style={[s.cTotal, { fontFamily: "Helvetica-Bold" }]}>{$(l.valor)}</Text>
          </View>
        ))}

        <View style={s.bajo} wrap={false}>
          <View style={s.condiciones}>
            <Text style={s.seccion}>CONDICIONES</Text>
            {condiciones.map((c) => (
              <Text key={c} style={s.condicionLinea}>
                • {c}
              </Text>
            ))}
            {hayTransferencia && (
              <View style={s.transferencia} wrap={false}>
                <Text style={s.transferenciaTitulo}>DATOS DE TRANSFERENCIA</Text>
                {(transferencia.transferenciaTitular || transferencia.transferenciaRut) && (
                  <Text style={[s.transferenciaLinea, { fontFamily: "Helvetica-Bold" }]}>
                    {[transferencia.transferenciaTitular, transferencia.transferenciaRut && `RUT ${transferencia.transferenciaRut}`]
                      .filter(Boolean)
                      .join("  ·  ")}
                  </Text>
                )}
                {cuenta && <Text style={s.transferenciaLinea}>{cuenta}</Text>}
                {transferencia.correo && (
                  <Text style={[s.transferenciaLinea, { color: GRIS, fontSize: 8 }]}>
                    Enviar comprobante a {transferencia.correo}
                  </Text>
                )}
              </View>
            )}
          </View>
          <View style={s.totales}>
            {conIva && (
              <>
                <View style={s.totalFila}>
                  <Text style={s.totalEtiqueta}>NETO</Text>
                  <Text style={s.totalValor}>{$(r.neto)}</Text>
                </View>
                <View style={s.totalFila}>
                  <Text style={s.totalEtiqueta}>IVA {d.ivaPct}%</Text>
                  <Text style={s.totalValor}>{$(r.iva)}</Text>
                </View>
              </>
            )}
            <View style={[s.totalFila, s.totalFilaOscura]}>
              <Text style={[s.totalEtiqueta, { color: "#fff", fontSize: 10 }]}>TOTAL</Text>
              <Text style={[s.totalValor, { color: "#fff", fontSize: 11 }]}>{$(r.total)}</Text>
            </View>
            <View style={s.anticipoCaja}>
              <View style={s.totalFila}>
                <Text style={[s.totalEtiqueta, { color: ACENTO }]}>Anticipo {d.anticipoPct}%</Text>
                <Text style={[s.totalValor, { color: ACENTO }]}>{$(r.anticipo)}</Text>
              </View>
              <View style={[s.totalFila, { borderBottomWidth: 0 }]}>
                <Text style={s.totalEtiqueta}>Saldo a la entrega</Text>
                <Text style={s.totalValor}>{$(r.saldo)}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={s.firmas} wrap={false}>
          <Text style={s.firma}>Firma cliente</Text>
          <Text style={s.firma}>
            {[d.negocio.nombre, d.negocio.transferenciaTitular].filter(Boolean).join(" · ")}
          </Text>
        </View>

        <Pie />
      </Page>

      {hayDiseno && (
        <Page size="A4" style={[s.page, s.paginaDiseno]}>
          <View style={s.disenoHeader}>
            <View style={s.headerIzq}>
              <Image src={d.logo} style={s.logo} />
            </View>
            <View style={s.headerDer}>
              <Text style={s.disenoTitulo}>DISEÑO PROPUESTO</Text>
              <Text style={s.disenoSub}>Cotización N° {d.numero}</Text>
              <Text style={s.disenoCliente}>
                {[d.cliente?.razonSocial || d.cliente?.nombre, fechaCorta(d.fecha)].filter(Boolean).join("  ·  ")}
              </Text>
            </View>
          </View>

          {vistas.map((im, i) => (
            <View key={`v${i}`} wrap={false}>
              {i === 0 && <Text style={s.bloqueTitulo}>{vistas.length > 1 ? "VISTAS CON MEDIDAS" : "VISTA CON MEDIDAS"}</Text>}
              <Image src={{ data: im.data, format: im.format }} style={s.imagen} />
              {im.pie ? <Text style={s.leyenda}>{im.pie}</Text> : null}
            </View>
          ))}
          {ambientaciones.map((im, i) => (
            <View key={`a${i}`} wrap={false}>
              {i === 0 && <Text style={s.bloqueTitulo}>AMBIENTACIÓN</Text>}
              <Image src={{ data: im.data, format: im.format }} style={s.imagen} />
              {im.pie ? <Text style={s.leyenda}>{im.pie}</Text> : null}
            </View>
          ))}

          <View fixed style={s.pieFijo}>
            <Pie />
          </View>
        </Page>
      )}
    </Document>
  );
}
