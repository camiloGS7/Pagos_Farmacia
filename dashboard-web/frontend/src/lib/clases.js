/** unir("btn", activo && "activo") -> "btn activo" (o "btn"). */
export const unir = (...clases) => clases.filter(Boolean).join(" ");
