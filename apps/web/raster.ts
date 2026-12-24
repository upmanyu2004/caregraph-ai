export async function raster(file: File) {
  if (
    !file?.size ||
    file.size > 4000000 ||
    !["image/jpeg", "image/png"].includes(file.type)
  )
    throw Error("Choose a PNG or JPEG up to 4 MB.");
  const source = await createImageBitmap(file);
  try {
    if (source.width * source.height > 16000000)
      throw Error("Choose a smaller image.");
    const scale = Math.min(
      1,
      400 / source.width,
      400 / source.height,
      Math.sqrt(30000 / (source.width * source.height)),
    );
    const canvas = document.createElement("canvas"),
      width = (canvas.width = Math.max(1, Math.floor(source.width * scale))),
      height = (canvas.height = Math.max(1, Math.floor(source.height * scale)));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    let bytes = "";
    for (let i = 0; i < rgba.length; i += 4)
      bytes += String.fromCharCode(rgba[i], rgba[i + 1], rgba[i + 2]);
    return { width, height, pixels: btoa(bytes) };
  } finally {
    source.close();
  }
}
