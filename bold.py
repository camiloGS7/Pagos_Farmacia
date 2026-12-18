"""
Ventas del datafono (Bold): lee sus correos y las guarda en Neon.

Bold manda a la misma cuenta de Gmail dos clases de correo que importan,
siempre desde no-responder@bold.co:

  * El comprobante de cada venta: "Compra por $6.000 en Glosar". Ojo: algunos
    llegan SIN asunto, asi que se reconocen por el contenido ("Comprobante de
    pago" o "ID de transacción Bold"), nunca por el asunto. Va a la tabla
    `ventas_tarjeta`. Hay dos plantillas: la del datafono (tarjeta, con
    "Transacción aprobada") y la de los cobros con el QR de Bold ("Método de
    cobro: QR Online"), que no dice "aprobada" porque Bold solo manda ese
    correo cuando el pago entro. Las dos cuentan en el cierre de turno de
    Bold, asi que las dos son ventas del datafono.
  * El cierre de turno: "¡Tienes un nuevo cierre de ventas!", con el total y
    el numero de ventas del turno. Va a `cierres_bold`.

Todo lo demas que manda Bold (dinero en tramite, certificados, publicidad,
reportes) se ignora sin ruido.

Por que se guardan las dos cosas: Bold no manda todos los comprobantes (desde
julio de 2026 conto 742 ventas y llegaron ~700) y algunos llegan dias tarde.
El cierre de turno si cuadra siempre. La vista v_tarjeta_diaria (migracion
003) arma el total del dia con los dos.

Igual que con Nequi, lo desconocido da la cara: si un correo dice ser un
comprobante o un cierre y no se le pueden sacar los datos, se reporta como
problema (Bold cambio la plantilla) en vez de saltarlo en silencio.

Este modulo no abre conexiones: lo usan procesar_pagos.py, escuchar_pagos.py y
reconciliar.py con las suyas. Las funciones de lectura (leer_*) no tocan la
base, asi que se prueban sin conexion (test_bold.py).
"""

import re
import unicodedata
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr, parsedate_to_datetime

import psycopg2
import psycopg2.errors
from bs4 import BeautifulSoup

REMITENTE_BOLD = "no-responder@bold.co"

ZONA_COLOMBIA = timezone(timedelta(hours=-5))

MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10,
    "noviembre": 11, "diciembre": 12,
}


class PlantillaDesconocida(ValueError):
    """El correo dice ser un comprobante o un cierre, pero no trae lo esperado."""


# ---------------------------------------------------------------------------
# Utilidades de texto
# ---------------------------------------------------------------------------

def sin_tildes(texto):
    descompuesto = unicodedata.normalize("NFD", texto or "")
    return "".join(c for c in descompuesto if unicodedata.category(c) != "Mn").lower()


def html_del_correo(mensaje):
    """La parte HTML ya decodificada con su propio charset.

    No se usa el extraer_html de procesar_pagos.py porque ese decodifica
    siempre como UTF-8 ignorando errores: con un correo en latin-1 se perderian
    las tildes de "Código único" y no se encontraria ninguna etiqueta.
    """
    for parte in mensaje.walk() if mensaje.is_multipart() else [mensaje]:
        if parte.get_content_type() == "text/html":
            crudo = parte.get_payload(decode=True) or b""
            charset = parte.get_content_charset() or "utf-8"
            try:
                return crudo.decode(charset, errors="replace")
            except LookupError:
                return crudo.decode("utf-8", errors="replace")
    return None


def lineas_de(html):
    texto = BeautifulSoup(html, "html.parser").get_text("\n")
    return [l.strip() for l in texto.split("\n") if l.strip()]


def pesos(texto):
    """"$ 6.000" -> 6000. Bold no usa centavos; si algun dia los manda se truncan."""
    limpio = re.sub(r"[^\d,\.]", "", texto or "")
    if not limpio:
        raise PlantillaDesconocida(f"monto ilegible: {texto!r}")
    limpio = re.sub(r",\d{1,2}$", "", limpio)  # ",00" de centavos
    return int(limpio.replace(".", "").replace(",", ""))


def es_de_bold(mensaje):
    _, direccion = parseaddr(mensaje.get("From", ""))
    return direccion.lower().endswith("bold.co")


def fecha_del_correo(mensaje):
    """Cuando se envio el correo, en hora de Colombia (o None si no se sabe)."""
    try:
        return parsedate_to_datetime(mensaje.get("Date")).astimezone(ZONA_COLOMBIA)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Comprobante de una venta
# ---------------------------------------------------------------------------

# Etiqueta (sin tildes, en minusculas) -> campo. La plantilla de 2025 decia
# "ID Transacción Bold", "APP Label" y "Cuenta"; la de 2026 "ID de
# transacción Bold", "App label" y "Tipo de cuenta". Se aceptan las dos.
ETIQUETAS = {
    "id de transaccion bold": "id_bold",
    "id transaccion bold": "id_bold",
    "terminal": "terminal",
    "codigo de autorizacion": "autorizacion",
    "metodo de pago": "metodo",
    "medio de pago": "metodo",
    "tipo de cuenta": "tipo_cuenta",
    "cuenta": "tipo_cuenta",
    "cuotas": "cuotas",
    "app label": "franquicia",
    "app": "app",  # plantilla "VP Receipt": "App" y "label" en dos lineas
    "metodo de captura": "captura",
    "metodo de cobro": "cobro",
    "referencia de pago": "referencia",
    "propina": "propina",
    "total": "total",
}

MARCAS = (
    ("american express", "American Express"),
    ("amex", "American Express"),
    ("mastercard", "Mastercard"),
    ("maestro", "Maestro"),
    ("visa", "Visa"),
    ("diners", "Diners"),
)


def describir_tarjeta(franquicia, tipo_cuenta, cobro=None):
    """("Debit Mastercard", "Ahorros") -> "Mastercard débito".

    Sin franquicia pero con metodo de cobro (QR de Bold, link de pago) se
    describe el cobro: "QR Bold", "Link de pago".
    """
    if not franquicia and cobro:
        c = sin_tildes(cobro)
        if "bre" in c and "qr" in c:
            return "QR Bre-B (Bold)"
        if "qr" in c:
            return "QR Bold"
        if "link" in c or "enlace" in c:
            return "Link de pago"
        return cobro.strip()
    f = sin_tildes(franquicia)
    t = sin_tildes(tipo_cuenta)
    marca = next((nombre for clave, nombre in MARCAS if clave in f), (franquicia or "").strip() or "Tarjeta")
    if "credit" in t or "credit" in f:
        return f"{marca} crédito"
    if any(p in t for p in ("ahorro", "corriente", "debit")) or "debit" in f:
        return f"{marca} débito"
    return marca


def leer_comprobante(html):
    """Los datos de un comprobante de venta, o PlantillaDesconocida.

    Devuelve un dict con las columnas de `ventas_tarjeta`.
    """
    lineas = lineas_de(html)
    normales = [sin_tildes(l).rstrip(":").strip() for l in lineas]

    datos = {}
    for i, clave in enumerate(normales[:-1]):
        campo = ETIQUETAS.get(clave)
        if campo == "app":
            if normales[i + 1] == "label" and i + 2 < len(lineas) and "franquicia" not in datos:
                datos["franquicia"] = lineas[i + 2]
            continue
        if campo and campo not in datos:
            datos[campo] = lineas[i + 1]
    # "Método de pago: QR Bre-B" (pagos Bre-B que entran por Bold) no es una
    # tarjeta enmascarada: es la forma de cobro.
    if datos.get("metodo") and not re.search(r"\d", datos["metodo"]) and not datos.get("cobro"):
        datos["cobro"] = datos.pop("metodo")
    # "Total" sale dos veces en algunas plantillas (subtotal arriba, total
    # abajo): vale el ultimo.
    for i in range(len(normales) - 2, -1, -1):
        if normales[i] == "total":
            datos["total"] = lineas[i + 1]
            break

    estado = None
    texto = " ".join(normales)
    for n in normales:
        if "transaccion aprobada" in n:
            estado = "Aprobada"
            break
        if "anulad" in n or "reversad" in n:
            estado = "Anulada"
            break
        if "rechazad" in n or "declinad" in n:
            estado = "Rechazada"
            break
    # La plantilla del QR de Bold no dice "aprobada": Bold solo la manda
    # cuando el pago entro. Se da por aprobada si no hay nada que diga lo
    # contrario en todo el correo.
    if estado is None and datos.get("cobro") and not re.search(r"anulad|reversad|rechazad|declinad|fallid", texto):
        estado = "Aprobada"

    fecha = None
    for l in lineas:
        m = re.search(r"(\d{4})/(\d{2})/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})", l)
        if m:
            fecha = datetime(*map(int, m.groups()))
            break

    faltan = [n for n, v in (("ID de transacción", datos.get("id_bold")), ("total", datos.get("total")),
                             ("fecha", fecha), ("estado", estado)) if not v]
    if faltan:
        raise PlantillaDesconocida(f"comprobante de Bold sin {', '.join(faltan)}")

    # En la plantilla vieja la captura no tiene etiqueta: es una linea suelta.
    captura = datos.get("captura") or datos.get("cobro")
    if not captura and any(n == "pago sin contacto" for n in normales):
        captura = "Sin contacto"

    digitos = re.sub(r"\D", "", datos.get("metodo", ""))
    cuotas = re.sub(r"\D", "", datos.get("cuotas", ""))
    return {
        "id_bold": datos["id_bold"].strip(),
        "monto": pesos(datos["total"]),
        "propina": pesos(datos["propina"]) if datos.get("propina") else 0,
        "estado": estado,
        "fecha_hora": fecha,
        "terminal": datos.get("terminal"),
        "autorizacion": datos.get("autorizacion") or datos.get("referencia"),
        "ultimos4": digitos[-4:] if len(digitos) >= 4 else None,
        "descripcion": describir_tarjeta(datos.get("franquicia"), datos.get("tipo_cuenta"), datos.get("cobro")),
        "franquicia": datos.get("franquicia"),
        "tipo_cuenta": datos.get("tipo_cuenta"),
        "captura": captura,
        "cuotas": int(cuotas) if cuotas and len(cuotas) <= 3 else None,
    }


# ---------------------------------------------------------------------------
# Cierre de turno
# ---------------------------------------------------------------------------

PATRON_MOMENTO = r"(\d{1,2})\s+de\s+([a-z]+)\s*-\s*(\d{1,2}):(\d{2})\s*([ap])\.?\s*m"


def _momento(texto, etiqueta, enviado):
    m = re.search(etiqueta + r"\s*:?\s*" + PATRON_MOMENTO, texto)
    if not m:
        raise PlantillaDesconocida(f"cierre de Bold sin '{etiqueta}'")
    dia, mes_nombre, hora, minuto, ampm = m.groups()
    mes = MESES.get(mes_nombre)
    if not mes:
        raise PlantillaDesconocida(f"mes desconocido en el cierre de Bold: {mes_nombre!r}")
    hora = int(hora) % 12 + (12 if ampm == "p" else 0)
    # El cierre no trae el año: se toma el del correo. Un cierre de diciembre
    # que llega en enero es del año anterior.
    anio = enviado.year if enviado else datetime.now(ZONA_COLOMBIA).year
    if enviado and mes > enviado.month:
        anio -= 1
    return datetime(anio, mes, int(dia), hora, int(minuto))


def leer_cierre(html, enviado):
    """Los datos de un cierre de turno, o PlantillaDesconocida.

    `enviado` es la fecha del correo (de ahi sale el año).
    """
    texto = re.sub(r"\s+", " ", sin_tildes(" ".join(lineas_de(html))))

    def monto_y_cantidad(etiqueta):
        m = re.search(etiqueta + r"\s*:?\s*\$\s*([\d\.,]+)\s*(\d+)\s*transacci", texto)
        if not m:
            raise PlantillaDesconocida(f"cierre de Bold sin '{etiqueta}'")
        return pesos(m.group(1)), int(m.group(2))

    ventas_total, ventas_cantidad = monto_y_cantidad("ventas exitosas")
    try:
        anulaciones_total, anulaciones_cantidad = monto_y_cantidad("anulaciones")
    except PlantillaDesconocida:
        anulaciones_total, anulaciones_cantidad = 0, 0

    m = re.search(r"valor de tu cierre\s*:?\s*\$\s*([\d\.,]+)", texto)
    valor = pesos(m.group(1)) if m else max(0, ventas_total - anulaciones_total)

    desde = _momento(texto, "desde", enviado)
    hasta = _momento(texto, "hasta", enviado)
    if hasta < desde:  # turno que cruza el fin de año
        hasta = hasta.replace(year=hasta.year + 1)

    return {
        "fecha": desde.date(),
        "desde": desde,
        "hasta": hasta,
        "valor": valor,
        "ventas_total": ventas_total,
        "ventas_cantidad": ventas_cantidad,
        "anulaciones_total": anulaciones_total,
        "anulaciones_cantidad": anulaciones_cantidad,
    }


# ---------------------------------------------------------------------------
# Clasificar un correo
# ---------------------------------------------------------------------------

def leer_correo(mensaje, asunto):
    """Que es este correo de Bold y sus datos.

    Devuelve ("venta", datos), ("cierre", datos) o ("otro", None).
    Lanza PlantillaDesconocida si parece venta o cierre pero no se puede leer.
    """
    html = html_del_correo(mensaje)
    texto = sin_tildes(" ".join(lineas_de(html))) if html else ""
    asunto_n = sin_tildes(asunto)

    if "comprobante de pago" in texto or re.search(r"id (de )?transaccion bold", texto):
        return "venta", leer_comprobante(html)
    if asunto_n.startswith("compra por"):
        # Un comprobante que ya no dice "Comprobante de pago": Bold cambio la
        # plantilla. Mejor avisar que perder ventas.
        raise PlantillaDesconocida(f"'{asunto}' no trae el comprobante esperado")
    if "cierre de ventas" in asunto_n or "tu cierre de ventas" in texto:
        return "cierre", leer_cierre(html, fecha_del_correo(mensaje))
    return "otro", None


# ---------------------------------------------------------------------------
# Base de datos
# ---------------------------------------------------------------------------

def tablas_listas(conexion_db):
    """True si la migracion 003 ya creo las tablas de Bold."""
    with conexion_db.cursor() as cur:
        cur.execute("SELECT to_regclass('ventas_tarjeta') IS NOT NULL AND to_regclass('cierres_bold') IS NOT NULL")
        return bool(cur.fetchone()[0])


def ids_ya_guardados(conexion_db):
    """Los ID de Bold que ya estan en la base (una sola consulta por tanda)."""
    with conexion_db.cursor() as cur:
        cur.execute("SELECT id_bold FROM ventas_tarjeta")
        return {fila[0] for fila in cur.fetchall()}


def guardar_venta(conexion_db, d):
    """Guarda una venta. True si quedo en la base (nueva o ya estaba)."""
    try:
        with conexion_db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO ventas_tarjeta
                    (id_bold, monto, propina, estado, fecha_hora, terminal, autorizacion,
                     ultimos4, descripcion, franquicia, tipo_cuenta, captura, cuotas)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (id_bold) DO NOTHING
                """,
                (d["id_bold"], d["monto"], d["propina"], d["estado"], d["fecha_hora"],
                 d["terminal"], d["autorizacion"], d["ultimos4"], d["descripcion"],
                 d["franquicia"], d["tipo_cuenta"], d["captura"], d["cuotas"]),
            )
            nueva = cur.rowcount == 1
        conexion_db.commit()
        if nueva:
            print(f"Datafono: guardada venta de {d['monto']} ({d['fecha_hora']:%Y-%m-%d %H:%M})")
        return True
    except Exception as e:
        conexion_db.rollback()
        print(f"No se pudo guardar la venta de Bold {d.get('id_bold')} ({e}).")
        return False


def guardar_cierre(conexion_db, d):
    """Guarda un cierre de turno. Uno repetido (mismo desde/hasta) se ignora."""
    try:
        with conexion_db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO cierres_bold
                    (fecha, desde, hasta, valor, ventas_total, ventas_cantidad,
                     anulaciones_total, anulaciones_cantidad)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (desde, hasta) DO NOTHING
                """,
                (d["fecha"], d["desde"], d["hasta"], d["valor"], d["ventas_total"],
                 d["ventas_cantidad"], d["anulaciones_total"], d["anulaciones_cantidad"]),
            )
            nuevo = cur.rowcount == 1
        conexion_db.commit()
        if nuevo:
            print(f"Datafono: guardado cierre de Bold del {d['fecha']} por {d['valor']} ({d['ventas_cantidad']} ventas)")
        return True
    except Exception as e:
        conexion_db.rollback()
        print(f"No se pudo guardar el cierre de Bold del {d.get('fecha')} ({e}).")
        return False


def procesar_mensaje(conexion_db, mensaje, asunto, ya_guardados):
    """Guarda lo que traiga un correo de Bold.

    Devuelve (resuelto, guardado_ahora), igual que el procesar_correo de
    procesar_pagos.py: resuelto=False solo cuando algo merece que alguien lo
    mire (y entonces el correo no se marca como leido).
    """
    try:
        tipo, datos = leer_correo(mensaje, asunto)
    except PlantillaDesconocida as e:
        print(f"ATENCION: correo de Bold {asunto!r} que no se pudo leer: {e}. "
              f"Puede que Bold haya cambiado la plantilla.")
        return False, False

    if tipo == "otro":
        return True, False
    if tipo == "venta":
        if datos["id_bold"] in ya_guardados:
            return True, False
        if guardar_venta(conexion_db, datos):
            ya_guardados.add(datos["id_bold"])
            return True, True
        return False, False
    return (True, True) if guardar_cierre(conexion_db, datos) else (False, False)
