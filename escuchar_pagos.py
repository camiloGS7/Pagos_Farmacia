"""
Vigilancia permanente: mantiene una conexion IMAP abierta contra Gmail, mira
cada 2 segundos si entro un correo y registra el pago en Neon enseguida, en vez
de esperar el proximo ciclo programado.

Que cambia frente a procesar_pagos.py:

    procesar_pagos.py   corre, pregunta "hay algo nuevo?", guarda y se muere.
                        Lo lanza GitHub Actions cada 5-10 minutos.
    escuchar_pagos.py   no se muere: se queda conectado y mirando la bandeja.
                        Pensado para Railway.

Por que pregunta en vez de usar IDLE (el "avisame cuando llegue algo" de IMAP):
asi funcionaba antes, y Gmail avisaba tarde. El correo de Nequi llega a Gmail 1
segundo despues del pago; medido con correos de prueba en diciembre de 2026,
IDLE lo avisa a los 17 segundos (y hasta 46) y volver a abrir la bandeja lo ve
a los 3. Cada pago deja en el log cuanto tardo desde que llego a Gmail, para
poder comprobarlo.

Y por que le avisa a la app antes de guardar: Neon se duerme entre pago y pago,
y despertarlo toma cerca de un segundo. El que esta esperando el pago en el
mostrador lo ve apenas se lee el correo; guardarlo viene despues y es igual que
siempre (avisos.py).

Toda la logica de parseo y de guardado se reutiliza de procesar_pagos.py por
import: aqui no hay una segunda copia del parser que se pueda quedar atras el
dia que Nequi cambie la plantilla del correo.

Los dos pueden convivir, y de hecho conviene: este reacciona rapido, y el de
GitHub Actions queda como red de seguridad para lo que este se pierda mientras
estuvo caido o reiniciandose. Correr los dos no duplica nada -- el UNIQUE en
numero_transaccion lo impide.

Igual que ellos, este script mira TODOS los correos de la ventana, leidos y no
leidos: que alguien abra la notificacion en el celular antes de que el pago
quede guardado no lo deja afuera. Lo unico que decide si un pago ya se
registro es el UNIQUE en numero_transaccion, nunca la bandera de leido.

Requiere las mismas tres variables que procesar_pagos.py (GMAIL_ACCOUNT,
GMAIL_APP_PASSWORD, NEON_CONEXION_STR). En Railway se configuran como
variables del servicio; en tu computador salen del .env de esta carpeta.
La cuarta, APP_URL (la direccion de la app), prende los avisos directos; sin
ella el lector solo guarda y la app se entera por la base.

Uso:
    pip install -r requirements.txt
    python escuchar_pagos.py       # queda corriendo hasta que lo pares con Ctrl-C
"""

import email
import logging
import os
import signal
import sys
import time
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone

import psycopg2
from imapclient import SEEN, IMAPClient
from imapclient.exceptions import LoginError

import bold
from avisos import Avisador
from procesar_pagos import (
    APP_PASSWORD,
    CONEXION_STR,
    DIAS_DE_MARGEN,
    EMAIL_ACCOUNT,
    IMAP_PORT,
    IMAP_SERVER,
    REMITENTE_BOLD,
    REMITENTE_NEQUI,
    asunto_de,
    crear_tabla,
    es_notificacion_ignorable,
    extraer_datos,
    extraer_html,
    guardar_transaccion,
    numeros_ya_guardados,
)

# Cada cuanto se mira si entro un correo. De noche no hay ventas y se mira con
# calma: no tiene sentido gastarle consultas a Gmail.
SEGUNDOS_ENTRE_MIRADAS = 2
SEGUNDOS_ENTRE_MIRADAS_NOCHE = 15
HORA_ABRE, HORA_CIERRA = 6, 23  # hora de Colombia, con margen sobre el horario

# Cada cuanto se repasa la ventana completa aunque no haya nada nuevo. Es la
# red de seguridad: reintenta lo que no se pudo guardar y recoge cualquier
# correo que la mirada rapida se hubiera saltado.
SEGUNDOS_REPASO = 2 * 60

# El motivo de la tanda que trae la mirada rapida (los otros: "al conectar" y "repaso").
CORREO_NUEVO = "correo nuevo"

# Timeout de socket. Un comando contra un servidor que dejo de responder falla
# a los 15 segundos y entra al camino de reconexion, en vez de quedarse
# colgado. Lo normal es que Gmail conteste en menos de uno.
SEGUNDOS_TIMEOUT_SOCKET = 15

# Reconexion: el primer intento es casi inmediato, porque mientras no hay
# conexion nadie ve los pagos. Si sigue fallando se va doblando hasta el tope:
# insistirle a un Gmail que esta rechazando conexiones solo sirve para que nos
# bloquee. La cuenta vuelve a empezar cuando una conexion aguanta un minuto, y
# no apenas conecta: asi una falla que se repita no se vuelve un bucle.
SEGUNDOS_REINTENTO = 1
SEGUNDOS_REINTENTO_MAX = 5 * 60
SEGUNDOS_ESTABLE = 60

# Colombia no usa horario de verano desde 1993, asi que el desfase es fijo. Se
# pone explicito porque Railway corre en UTC: sin esto los logs irian cinco
# horas adelante de la hora de la farmacia y comparar un log con un pago seria
# un ejercicio de aritmetica mental.
ZONA_COLOMBIA = timezone(timedelta(hours=-5))


# Por aqui se le cuenta a la app en que va el lector. Sin APP_URL no hace nada.
app = Avisador(os.environ.get("APP_URL"), CONEXION_STR)


class ParadaSolicitada(Exception):
    """Nos pidieron parar: un Ctrl-C, o el SIGTERM de Railway al redesplegar."""


def _pedir_parada(numero_de_senal, _marco):
    """Convierte la senal en una excepcion para cortar la espera entre miradas.

    Lanzar desde el manejador interrumpe la espera al instante y deja que el
    cierre ordenado (logout) alcance a correr antes de que Railway mate el
    proceso a lo bruto.
    """
    raise ParadaSolicitada(signal.Signals(numero_de_senal).name)


class FormatoConHoraLocal(logging.Formatter):
    def formatTime(self, registro, datefmt=None):
        momento = datetime.fromtimestamp(registro.created, ZONA_COLOMBIA)
        return momento.strftime("%Y-%m-%d %H:%M:%S")


def configurar_log():
    """Logs por stdout, con hora de Colombia.

    Este proceso vive en un servidor sin pantalla: los logs son la unica forma
    de saber que esta pasando. line_buffering fuerza que cada linea salga en el
    momento: cuando stdout no es una terminal, Python acumula hasta llenar un
    buffer de 8 KB, y en Railway eso se ve como un proceso mudo durante horas.

    Las funciones que se reutilizan de procesar_pagos.py imprimen con print en
    vez de logging, asi que sus lineas salen sin hora. Es a proposito: no vale
    la pena tocar el script que ya funciona en produccion por un detalle de
    formato, y aparecen igual en el log de Railway.
    """
    sys.stdout.reconfigure(line_buffering=True)
    salida = logging.StreamHandler(sys.stdout)
    salida.setFormatter(FormatoConHoraLocal("%(asctime)s  %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[salida])


@contextmanager
def base_de_datos():
    """Una conexion a Neon de un solo uso, abierta solo mientras se necesita.

    A proposito no se guarda una conexion abierta durante toda la vida del
    proceso: entre pago y pago pueden pasar horas, y el pooler de Neon cierra
    las conexiones ociosas. La conexion guardada estaria muerta justo cuando
    llega el pago que hay que registrar. Abrir una por tanda cuesta unos
    milisegundos y nunca esta rancia.
    """
    conexion = psycopg2.connect(CONEXION_STR)
    try:
        yield conexion
    finally:
        conexion.close()


def conectar():
    cliente = IMAPClient(
        IMAP_SERVER, port=IMAP_PORT, ssl=True, timeout=SEGUNDOS_TIMEOUT_SOCKET
    )
    cliente.login(EMAIL_ACCOUNT, APP_PASSWORD)

    cliente.select_folder("INBOX")
    logging.info(
        "Conectado a %s como %s; bandeja INBOX seleccionada.", IMAP_SERVER, EMAIL_ACCOUNT
    )
    return cliente


def cerrar(cliente, despedirse=True):
    """Cierra la sesion sin estorbar: si ya estaba caida, da igual.

    Tras un error va con despedirse=False: suelta el socket de una vez. El
    logout espera la respuesta de un servidor que quizas ya no esta, y ese rato
    se le suma a la demora del proximo pago.
    """
    if cliente is None:
        return
    if despedirse:
        try:
            cliente.logout()
            return
        except Exception:
            pass
    try:
        cliente.shutdown()
    except Exception:
        pass


def buscar_recientes(cliente):
    """UIDs de los correos de Nequi de los ultimos dias, leidos y no leidos.

    A proposito NO se filtra por UNSEEN, igual que en procesar_pagos.py y
    reconciliar.py. La bandera de leido no es nuestra: la cambias tu cada vez
    que abres una notificacion en el celular, o Gmail en el navegador al
    mostrarte la bandeja. Un correo que alguien alcanzo a abrir antes de que
    este script lo procesara dejaba de ser UNSEEN y se volvia invisible para
    siempre, aunque el pago nunca hubiera llegado a Neon. Rapido no es lo
    mismo que inmediato: la ventana era de segundos, pero existia.

    Lo que decide si un pago ya se registro es el UNIQUE en numero_transaccion.
    Eso si es nuestro y nadie mas lo toca.

    El SINCE no es un filtro de duplicados, es solo un tope: sin el, cada ciclo
    volveria a escanear la bandeja entera, y la corrida se iria
    alargando sola para siempre. Con DIAS_DE_MARGEN=1 la ventana son entre 24
    y 48 horas (SINCE trabaja por dias, no por horas), de sobra para cubrir el
    desfase UTC vs Colombia; los barridos mas amplios los hace reconciliar.py.

    La fecha va como objeto date y la convierte imapclient, que trae su propia
    tabla de meses en ingles: no depende del idioma del sistema.
    """
    desde = date.today() - timedelta(days=DIAS_DE_MARGEN)
    # Nequi (Bre-B) y Bold (datafono) en la misma busqueda.
    return cliente.search(["SINCE", desde, "OR", "FROM", REMITENTE_NEQUI, "FROM", REMITENTE_BOLD])


def cuerpo_crudo(respuesta):
    """El correo completo en bytes, dentro de la respuesta de un fetch.

    Se pide BODY.PEEK[] pero el servidor contesta bajo la llave BODY[] (el
    PEEK solo le dice "no me lo marques como leido"). Se miran las dos llaves,
    y RFC822 por si algun dia el servidor contesta a la antigua.
    """
    for llave in (b"BODY[]", b"BODY.PEEK[]", b"RFC822"):
        if llave in respuesta:
            return respuesta[llave]
    return None


def leer_correo(cliente, uid):
    """Baja un correo sin marcarlo como leido: (respuesta, mensaje), o None si
    el servidor no lo entrego."""
    respuesta = cliente.fetch([uid], ["BODY.PEEK[]", "INTERNALDATE"]).get(uid)
    crudo = cuerpo_crudo(respuesta) if respuesta else None
    return None if crudo is None else (respuesta, email.message_from_bytes(crudo))


def anotar_demora(uid, respuesta, donde):
    """Deja en el log cuantos segundos pasaron entre que el correo llego a
    Gmail (INTERNALDATE) y que quedo en la app o en la base."""
    llego = respuesta.get(b"INTERNALDATE")
    if llego:
        logging.info("UID %s en la %s %.0f s despues de llegar a Gmail.", uid, donde, time.time() - llego.timestamp())


def leer_y_avisar(cliente, uids):
    """Lee los correos que acaban de llegar y le cuenta a la app los pagos que
    traen, ANTES de abrir la base: si Neon estaba dormido, despertarlo toma
    cerca de un segundo que nadie en el mostrador tiene por que esperar.

    Devuelve lo que leyo, para no volver a bajarlo. Si algo falla aqui no se
    pierde nada: ese correo se vuelve a leer al guardarlo, que es lo que cuenta.
    """
    leidos = {}
    for uid in uids:
        try:
            leidos[uid] = leido = leer_correo(cliente, uid)
            if leido is None or bold.es_de_bold(leido[1]):
                continue
            html = extraer_html(leido[1])
            if html and app.llego(extraer_datos(html)):
                anotar_demora(uid, leido[0], "app")
        except Exception:
            logging.exception("No se pudo avisar del correo UID %s; sigue el camino de siempre.", uid)
    return leidos


def procesar_correo(cliente, conexion_db, uid, ya_guardados, ya_bold=None, leido=None):
    """Guarda el pago de un correo y lo marca como leido. Devuelve True si ya
    no hay nada mas que hacer con el; False si vale la pena reintentarlo en el
    proximo repaso.

    Un correo que no se reconoce tambien devuelve True: no va a cambiar, asi
    que volver a leerlo da lo mismo. Se queda sin leer en Gmail para que
    alguien lo mire. Reintentarlo abria la base cada dos minutos, hasta por dos
    dias, y Neon no alcanzaba a dormirse. Si lo que hace falta es que el parser
    aprenda una plantilla nueva, publicar ese cambio reinicia el proceso y ahi
    se vuelve a leer.

    Es la misma secuencia de procesar_pagos.py, traducida a imapclient: traer
    con PEEK, guardar, y marcar como leido unicamente si el guardado salio
    bien.

    Marcar como leido ya no decide nada -- la busqueda ignora esa bandera --,
    pero se sigue haciendo por dos razones: te deja la bandeja limpia de lo que
    ya quedo cobrado, y mantiene el mismo comportamiento de procesar_pagos.py.
    El orden (marcar solo despues de guardar) tambien se mantiene: asi lo que
    ves sin leer en el telefono es de verdad lo que nadie pudo registrar.

    'leido' es el correo si leer_y_avisar ya lo bajo.
    """
    leido = leido or leer_correo(cliente, uid)
    if leido is None:
        logging.warning("No se pudo traer el correo UID %s; queda sin leer.", uid)
        return False

    respuesta, mensaje = leido
    asunto = asunto_de(mensaje)

    # Datafono. ya_bold es None si la base aun no tiene las tablas de Bold
    # (migracion 003): el correo queda quieto y se reintenta en el proximo
    # ciclo, sin marcarlo como leido.
    if bold.es_de_bold(mensaje):
        if ya_bold is None:
            return False
        resuelto, guardado = bold.procesar_mensaje(conexion_db, mensaje, asunto, ya_bold)
        if guardado:
            app.guardado()
            anotar_demora(uid, respuesta, "base")
        if resuelto:
            cliente.add_flags([uid], [SEEN])
        else:
            logging.warning("UID %s (Bold, %r) no se pudo procesar; queda sin leer.", uid, asunto)
        return resuelto

    html = extraer_html(mensaje)
    if not html:
        logging.warning("El correo UID %s (%r) no tiene parte HTML; queda sin leer.", uid, asunto)
        return True

    datos = extraer_datos(html)
    if not datos:
        # Sin tabla de detalle no hay nada que guardar. Puede ser una
        # notificacion que no es una venta (normal, se descarta) o una venta
        # cuya plantilla cambio (grave, hay que mirarla).
        if es_notificacion_ignorable(asunto):
            cliente.add_flags([uid], [SEEN])
            logging.info("UID %s: %r no es una venta; marcado como leido.", uid, asunto)
            return True

        logging.error(
            "ATENCION: correo de Nequi sin tabla de detalle y con asunto desconocido: %r. "
            "Puede que hayan cambiado la plantilla; corre obtener_correo_nequi.py para ver "
            "el HTML nuevo. Lo dejo sin leer para que no se pierda.",
            asunto,
        )
        return True

    # Atajo: ya lo tenemos, no hay que volver a escribir en la base. Mismo
    # criterio que procesar_pagos.py. Ahora que la busqueda trae los correos
    # leidos tambien, sin este atajo cada ciclo intentaria reinsertar todos los
    # pagos del dia para que el UNIQUE los rebote uno por uno: cientos de
    # escrituras fallidas por hora contra Neon, para nada.
    numero = datos.get("Número de transacción")
    if numero in ya_guardados:
        app.ya_estaba(numero)
        cliente.add_flags([uid], [SEEN])
        return True

    # guardar_transaccion devuelve True tambien cuando el pago ya estaba en la
    # base (choca contra el UNIQUE): ya quedo procesado, se puede marcar igual.
    if guardar_transaccion(conexion_db, datos):
        app.guardado(numero)
        anotar_demora(uid, respuesta, "base")
        cliente.add_flags([uid], [SEEN])
        return True

    logging.warning("UID %s no se pudo guardar; queda sin leer para revisarlo.", uid)
    return False


def revisar_bandeja(cliente, motivo, resueltos):
    """Procesa los correos de la ventana que no se hayan resuelto ya en esta
    conexion. Nunca deja subir el error de un correo suelto: el proceso tiene
    que seguir escuchando los que vienen.

    'resueltos' es el conjunto de UIDs que ya se dieron por terminados desde
    que arranco el proceso. Es solo una optimizacion para no volver a bajar de
    Gmail los mismos correos en cada repaso: sin el, en estado estable cada
    repaso descargaria todos los correos del dia completos (unos 16 KB cada
    uno) para terminar descubriendo que ya estaban todos.

    No es un mecanismo de "ya procesado" -- ese sigue siendo el UNIQUE en la
    base. La diferencia con la bandera de leido, que es justo lo que acabamos
    de dejar de usar, es que esto es nuestro: solo entra aqui un UID que esta
    funcion dio por resuelto y nadie lo cambia desde un celular. Al arrancar el
    proceso esta vacio y se verifica todo otra vez contra Neon.
    """
    uids = buscar_recientes(cliente)
    procesar_tanda(cliente, uids, motivo, resueltos)


def procesar_tanda(cliente, uids, motivo, resueltos):
    """Procesa los correos de esa lista que no esten ya resueltos. Sin ninguno
    pendiente no toca la base: asi Neon se puede dormir entre pago y pago."""
    # Del mas nuevo al mas viejo: el que alguien esta esperando es el ultimo.
    nuevos = sorted((uid for uid in uids if uid not in resueltos), reverse=True)
    if not nuevos:
        return

    logging.info(
        "%d correo(s) por revisar (%s).", len(nuevos), motivo
    )
    # Solo con los que acaban de llegar. Al conectar puede haber decenas, casi
    # todos ya guardados: ahi es mejor preguntarle primero a la base.
    leidos = leer_y_avisar(cliente, nuevos) if app.activo and motivo == CORREO_NUEVO else {}

    with base_de_datos() as conexion_db:
        # Una sola consulta para saber que pagos ya estan en Neon, en vez de un
        # INSERT por correo que el UNIQUE tenga que rebotar.
        ya_guardados = numeros_ya_guardados(conexion_db)
        ya_bold = bold.ids_ya_guardados(conexion_db) if bold.tablas_listas(conexion_db) else None
        if ya_bold is None:
            logging.warning("Faltan las tablas del datafono (npm run migrar); los correos de Bold esperan.")
        for uid in nuevos:
            try:
                if procesar_correo(cliente, conexion_db, uid, ya_guardados, ya_bold, leidos.get(uid)):
                    resueltos.add(uid)
            except Exception:
                # Un correo raro no puede tumbar el proceso. Queda el detalle
                # completo en el log, el correo sin resolver (asi se reintenta
                # en el proximo ciclo), y seguimos.
                logging.exception(
                    "Error inesperado con el correo UID %s; sigo escuchando.", uid
                )


def siguiente_uid(cliente):
    """El numero que Gmail le pondra al proximo correo (UIDNEXT). Si subio
    desde la ultima vez, entro algo.

    Se vuelve a abrir la carpeta en cada mirada a proposito: dentro de una
    sesion abierta Gmail muestra una foto de la bandeja que puede ir atrasada,
    y abrirla de nuevo obliga a tomar otra.
    """
    return cliente.select_folder("INBOX")[b"UIDNEXT"]


def de_pagos(cliente, desde, hasta):
    """De los correos con UID entre desde y hasta (sin incluirlo), cuales son
    de Nequi o de Bold.

    Se piden por numero y no con una busqueda por remitente: el buscador de
    Gmail puede tardar en enterarse de un correo que ya esta en la bandeja.

    OJO: los numeros van en una lista. Un rango en texto ("10:12") es IMAP
    valido, pero fetch de imapclient lo rechaza con ValueError al recibir la
    respuesta. Asi estuvo el 23 de diciembre de 2026: cada pago tumbaba la
    vigilancia y se demoraba 53 segundos en vez de 3.
    """
    llave = "BODY.PEEK[HEADER.FIELDS (FROM)]"
    encontrados = []
    for uid, datos in cliente.fetch(list(range(desde, hasta)), [llave]).items():
        cabecera = b"".join(v for k, v in datos.items() if k.startswith(b"BODY[HEADER")).lower()
        if REMITENTE_NEQUI.lower().encode() in cabecera or REMITENTE_BOLD.lower().encode() in cabecera:
            encontrados.append(uid)
    return sorted(encontrados)


def pausa_entre_miradas():
    hora = datetime.now(ZONA_COLOMBIA).hour
    return SEGUNDOS_ENTRE_MIRADAS if HORA_ABRE <= hora < HORA_CIERRA else SEGUNDOS_ENTRE_MIRADAS_NOCHE


def vigilar(cliente, memoria):
    """Bucle de vigilancia. Solo sale lanzando: o se cayo la conexion, o nos
    pidieron parar.

    'memoria' la guarda quien llama y sobrevive a las reconexiones: si no, cada
    corte obligaria a releer todos los correos del dia antes de volver a
    vigilar (unos 10 segundos un dia movido).
    """
    # Un UID solo identifica un correo mientras no cambie UIDVALIDITY. Si Gmail
    # la cambia, los numeros empiezan de nuevo y lo recordado no sirve: podria
    # hacer pasar por resuelto un pago que nadie ha visto.
    numeracion = cliente.select_folder("INBOX")[b"UIDVALIDITY"]
    resueltos = memoria.setdefault(numeracion, set())

    # El numero se toma ANTES del primer repaso: lo que entre mientras tanto
    # queda por encima y lo ve la primera mirada.
    proximo = siguiente_uid(cliente)

    # Recupera lo que llego mientras no habia nadie vigilando (un redeploy de
    # Railway, un corte de red, la primera vez que arranca).
    revisar_bandeja(cliente, "al conectar", resueltos)
    ultimo_repaso = time.monotonic()
    logging.info("Vigilando la bandeja cada %d s.", pausa_entre_miradas())

    while True:
        time.sleep(pausa_entre_miradas())

        ahora_va = siguiente_uid(cliente)
        if ahora_va > proximo:
            procesar_tanda(cliente, de_pagos(cliente, proximo, ahora_va), CORREO_NUEVO, resueltos)
            proximo = ahora_va

        if time.monotonic() - ultimo_repaso >= SEGUNDOS_REPASO:
            revisar_bandeja(cliente, "repaso", resueltos)
            ultimo_repaso = time.monotonic()

        app.sigo_aqui()


def pide_calma(error):
    """True si Gmail corto por exceso de uso: insistir pronto lo empeora."""
    texto = str(error).upper()
    return any(p in texto for p in ("OVERQUOTA", "THROTTLED", "BANDWIDTH", "TOO MANY"))


def clave_mala(error):
    """True si Gmail rechazo la clave. Un "error temporal" o un "demasiadas
    conexiones" tambien llegan como LoginError, y esos si se reintentan: antes
    apagaban el lector."""
    texto = str(error).upper()
    return any(p in texto for p in ("AUTHENTICATIONFAILED", "INVALID CREDENTIALS", "WEB BROWSER", "APPLICATION-SPECIFIC"))


def bucle_principal():
    espera = SEGUNDOS_REINTENTO
    memoria = {}  # numeracion de la bandeja -> UIDs ya resueltos
    while True:
        cliente = None
        inicio = time.monotonic()
        try:
            cliente = conectar()
            vigilar(cliente, memoria)

        except ParadaSolicitada:
            cerrar(cliente)
            raise

        except Exception as error:
            if isinstance(error, LoginError) and clave_mala(error):
                # Credenciales malas: reintentar no las va a arreglar, y Google
                # empieza a bloquear la cuenta por los intentos fallidos. Mejor
                # morir con el motivo claro en el log.
                cerrar(cliente)
                raise SystemExit(
                    f"Gmail rechazo el login ({error}). Revisa GMAIL_ACCOUNT y "
                    f"GMAIL_APP_PASSWORD: la contrasena de aplicacion se revoca sola "
                    f"si cambias la clave de la cuenta."
                )
            # Cae aqui cualquier cosa que corte la vigilancia: Gmail cerro la
            # conexion, se fue la red, o Neon no contesto. El traceback
            # completo queda en el log; el camino a seguir es el mismo en
            # todos los casos, reconectar de cero.
            logging.exception("Se corto la vigilancia.")
            cerrar(cliente, despedirse=False)
            if time.monotonic() - inicio >= SEGUNDOS_ESTABLE:
                espera = SEGUNDOS_REINTENTO
            if pide_calma(error):
                espera = SEGUNDOS_REINTENTO_MAX
            logging.info("Reconecto en %d segundo(s).", espera)
            time.sleep(espera)
            espera = min(espera * 2, SEGUNDOS_REINTENTO_MAX)


def main():
    configurar_log()
    signal.signal(signal.SIGINT, _pedir_parada)
    signal.signal(signal.SIGTERM, _pedir_parada)

    logging.info("Arrancando el escucha de pagos de Nequi.")
    with base_de_datos() as conexion_db:
        crear_tabla(conexion_db)
    logging.info("Tabla transacciones lista en Neon.")

    try:
        bucle_principal()
    except ParadaSolicitada as senal:
        logging.info("Recibi %s: cierro la conexion y salgo.", senal)


if __name__ == "__main__":
    main()
