import { VistaAnualGastosFijos } from "./vista-anual";

export default async function GastosFijosAnualPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string }>;
}) {
  const { anio } = await searchParams;
  return <VistaAnualGastosFijos anioParam={anio} ambito="negocio" base="/flujos/gastos-fijos" />;
}
