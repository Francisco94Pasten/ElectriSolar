// Las fotos del celular pesan varios MB; se achican en el navegador antes de enviarlas.
export async function achicar(foto: File, maxLado = 2200): Promise<File> {
  try {
    const bmp = await createImageBitmap(foto);
    const k = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(bmp.width * k);
    lienzo.height = Math.round(bmp.height * k);
    lienzo.getContext("2d")?.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : foto;
  } catch {
    return foto;
  }
}
