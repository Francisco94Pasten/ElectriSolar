import { VistaAnualGastosFijos } from "../../../flujos/gastos-fijos/anual/vista-anual";

export default async function GastosFijosPersonalesAnualPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string }>;
}) {
  const { anio } = await searchParams;
  return <VistaAnualGastosFijos anioParam={anio} ambito="personal" base="/personal/fijos" />;
}
